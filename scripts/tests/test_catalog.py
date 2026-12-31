from pathlib import Path
import hashlib
import json
import shutil
import sys
import tempfile
import unittest
import zipfile
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts'))
from build_catalog import CURATED_PLUGIN_IDS, build, entry, check_change
from pack_plugin import PluginValidationError, init_plugin_scaffold, validate_ddplugin_archive
from sign_catalog import sign, verify


class CatalogTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.temp = Path(tmp.name)
        self.src = ROOT / 'plugins/com.dirdeck.community.image-compare'
        self.plugin = self.temp / self.src.name
        shutil.copytree(self.src, self.plugin)
        self.manifest = self.plugin / 'manifest.json'
        self.stage = self.temp / 'stage'
        self.stage.mkdir()

    def test_round_trip(self):
        payload = build(ROOT, self.stage, 1, '2026-01-01T00:00:00Z')
        key = Ed25519PrivateKey.generate()
        data = sign(payload, key)
        self.assertEqual(verify(data, key.public_key()), payload)
        corrupt = json.loads(data)
        corrupt['payload'] = 'e30='
        with self.assertRaises(InvalidSignature):
            verify(json.dumps(corrupt).encode(), key.public_key())
        retired = {r['id'] for r in payload['revoked'] if not r.get('minSafeVersion')}
        self.assertLessEqual(CURATED_PLUGIN_IDS, {p['id'] for p in payload['plugins']} | retired)
        for item in payload['plugins']:
            contents = (self.stage / item['packagePath']).read_bytes()
            self.assertEqual(item['packageSize'], len(contents))
            self.assertEqual(item['packageSHA256'], hashlib.sha256(contents).hexdigest())
            if item['id'] in CURATED_PLUGIN_IDS:
                icon = ROOT / 'plugins' / item['id'] / 'menu-icon.svg'
                with zipfile.ZipFile(self.stage / item['packagePath']) as z:
                    self.assertEqual(json.loads(z.read('manifest.json'))['menuIconFile'], icon.name)
                    self.assertEqual(z.read(icon.name), icon.read_bytes())

    def test_unsafe_manifest_and_reserved_id(self):
        original = json.loads(self.manifest.read_bytes())
        for change in [dict(entry='../main.js'), dict(schemaVersion=0), dict(version='1.0'),
                       dict(permissions=['network'], allowedDomains=['demo.local']), dict(id='mismatch')]:
            self.manifest.write_text(json.dumps(original | change))
            with self.assertRaises((PluginValidationError, ValueError)):
                entry(self.plugin, self.stage, 'now')
        reserved = self.plugin.rename(self.temp / 'com.dirdeck.plugin.ai-context-pack')
        with self.assertRaisesRegex(ValueError, 'Reserved'):
            entry(reserved, self.stage, 'now')

    def test_reject_symlink_binary_and_zip_traversal(self):
        evil = self.plugin / 'bad'
        evil.symlink_to('main.js')
        with self.assertRaises(PluginValidationError):
            entry(self.plugin, self.stage, 'now')
        evil.unlink()
        evil.write_bytes(bytes.fromhex('cffaedfe') + bytes(16))
        with self.assertRaises(PluginValidationError):
            entry(self.plugin, self.stage, 'now')
        with zipfile.ZipFile(self.temp / 'bad.ddplugin', 'w') as archive:
            archive.writestr('../manifest.json', '{}')
        with self.assertRaises(PluginValidationError):
            validate_ddplugin_archive(self.temp / 'bad.ddplugin')

    def test_artwork_paths_integrity_privacy_and_bounds(self):
        from artwork import read_png
        import struct
        import zlib

        path = self.plugin / 'preview.png'
        good = read_png(path, 320)
        def chunk(kind, raw):
            return struct.pack('>I', len(raw)) + kind + raw + struct.pack('>I', zlib.crc32(kind + raw))

        for bad in [
            good[:16], good + b'junk', good[:-3] + b'abc', b'X' * 524289,
            good[:33] + chunk(b'tEXt', b'Author\x00Test') + good[33:],
            good[:33] + chunk(b'acTL', bytes(8)) + good[33:],
            good[:8] + chunk(b'IHDR', struct.pack('>II', 65535, 65535) + good[24:29]) + good[33:],
            good[:33] + chunk(b'IDAT', zlib.compress(bytes(4_200_000))) + good[-12:]
        ]:
            path.write_bytes(bad)
            with self.assertRaises(ValueError):
                read_png(path, 320)
        path.write_bytes(good)
        original = json.loads(self.manifest.read_bytes())
        for invalid in ['../preview.png', 'https://example.invalid/test.png', 'icon.png']:
            self.manifest.write_text(json.dumps(original | dict(previewFile=invalid)))
            with self.assertRaises(ValueError):
                entry(self.plugin, self.stage, 'now')

    def test_package_exclusions_and_immutability(self):
        before = entry(self.plugin, self.stage, 'now')
        for name in ['tests/case.js', '.data/item', '.DS_Store', 'README.md']:
            path = self.plugin / name
            path.parent.mkdir(exist_ok=True)
            path.write_text('ignored')
        self.assertEqual(before, entry(self.plugin, self.stage, 'now'))
        with zipfile.ZipFile(self.stage / before['packagePath']) as z:
            self.assertTrue({'main.js','manifest.json','icon.png'} <= set(z.namelist()))
            self.assertNotIn('preview.png', z.namelist())
            for kind in ('icon', 'preview'):
                self.assertEqual(hashlib.sha256((self.stage / before[kind+'Path']).read_bytes()).hexdigest(),
                                 before[kind+'SHA256'])
            self.assertFalse(any(n.startswith(('.', 'README', 'tests/')) for n in z.namelist()))
        with (self.plugin / 'main.js').open('a') as script:
            script.write('\n// change\n')
        with self.assertRaises(ValueError):
            check_change(before, entry(self.plugin, self.stage, 'now'))
        with self.assertRaises(ValueError):
            check_change(before, before | dict(version='0.9.0'))
        major = int(before['version'].split('.')[0])
        check_change(before, before | dict(version=f'{major + 1}.0.0', packageSHA256='0' * 64))

    def test_add_plugin_without_menu_icon(self):
        root = self.temp / 'candidate'
        shutil.copytree(ROOT / 'registry', root / 'registry')
        shutil.copytree(ROOT / 'plugins', root / 'plugins', symlinks=True)
        plugin_id = 'org.example.' + self.temp.name
        init_plugin_scaffold(root / 'plugins' / plugin_id, plugin_id=plugin_id)
        payload = build(root, self.stage, 1, 'now', baseline=ROOT)
        added = next(item for item in payload['plugins'] if item['id'] == plugin_id)
        with zipfile.ZipFile(self.stage / added['packagePath']) as z:
            self.assertNotIn('menu-icon.svg', z.namelist())
            self.assertNotIn('menuIconFile', json.loads(z.read('manifest.json')))

    def test_curated_menu_icon_cannot_disappear(self):
        manifest = json.loads(self.manifest.read_bytes())
        del manifest['menuIconFile']
        self.manifest.write_text(json.dumps(manifest))
        (self.plugin / 'menu-icon.svg').unlink()
        with self.assertRaisesRegex(ValueError, 'must declare menu-icon.svg'):
            entry(self.plugin, self.stage, 'now')

    def test_community_svg_declarations(self):
        plugin = init_plugin_scaffold(self.temp / 'org.example.icons', plugin_id='org.example.icons')
        manifest_path = plugin / 'manifest.json'
        manifest = json.loads(manifest_path.read_bytes())
        menu = plugin / 'menu-icon.svg'
        valid_svg = (self.plugin / menu.name).read_bytes()
        menu.write_bytes(valid_svg)
        with self.assertRaisesRegex(ValueError, 'Declare menu-icon.svg'):
            entry(plugin, self.stage, 'now')
        menu.unlink()
        icon = plugin / 'icons' / 'inspect.svg'
        icon.parent.mkdir()
        icon.write_bytes(valid_svg)
        with self.assertRaisesRegex(ValueError, 'Declare icons/inspect.svg'):
            entry(plugin, self.stage, 'now')
        manifest['commands'][0]['iconFile'] = 'icons/inspect.svg'
        manifest_path.write_text(json.dumps(manifest))
        packed = entry(plugin, self.stage, 'now')
        with zipfile.ZipFile(self.stage / packed['packagePath']) as z:
            self.assertEqual(z.read('icons/inspect.svg'), icon.read_bytes())
            self.assertNotIn('menu-icon.svg', z.namelist())
        icon.write_bytes(b'<svg/>')
        with self.assertRaisesRegex(PluginValidationError, 'icons/inspect.svg'):
            entry(plugin, self.stage, 'now')
        icon.write_bytes(valid_svg)
        manifest['menuIconFile'] = 'menu-icon.svg'
        manifest_path.write_text(json.dumps(manifest))
        with self.assertRaisesRegex(PluginValidationError, 'menuIconFile.*not found'):
            entry(plugin, self.stage, 'now')

    def test_menu_svg_icon_validation(self):
        from artwork import validate_svg
        # Reject unsafe SVG payloads
        bad_svgs = [
            b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><circle cx="10" cy="10" r="5"/></svg>',
            b'<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>',
            b'<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="5"/></svg>',
            b'<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" onload="x()"/></svg>',
            b'<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0" fill="url(#x)"/></svg>',
            b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 nan nan"><circle cx="10" cy="10" r="5"/></svg>',
            b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="2"/></svg></svg>',
            b'<svg xmlns="http://www.w3.org/2000/svg">' + b' ' * 33000 + b'</svg>',
        ]
        bad_path = self.plugin / 'menu-icon.svg'
        for raw in bad_svgs:
            with self.assertRaises(ValueError):
                validate_svg(raw)
            bad_path.write_bytes(raw)
            with self.assertRaises((PluginValidationError, ValueError)):
                entry(self.plugin, self.stage, 'now')

    def test_v25_open_platform_manifest_and_offline_test_harness(self):
        from pack_plugin import test_plugin_offline, validate_manifest_dict

        # 2.5 permissions, networkPolicy, contributions.previews, markerFiles, group, acceptsDroppedFiles, 300s timeout
        manifest = json.loads(self.manifest.read_bytes())
        manifest['permissions'] = ['files.read', 'files.organize', 'files.modify', 'workspace.pick', 'network', 'secrets']
        manifest['allowedDomains'] = []
        manifest['networkPolicy'] = {'allowUserConfiguredEndpoint': True, 'allowUserLoopback': True}
        manifest['timeoutSeconds'] = 300
        manifest['settingsSchema'] = {
            'sections': [{
                'id': 'ai',
                'title': 'AI',
                'fields': [
                    {'id': 'endpoint', 'kind': 'endpoint', 'label': 'Endpoint', 'allowsLoopback': True},
                    {'id': 'apiKey', 'kind': 'password', 'label': 'API Key', 'bindSecretKey': 'api_key'},
                    {'id': 'outDir', 'kind': 'pathPicker', 'label': 'Folder', 'pickerMode': 'directory'},
                    {'id': 'tags', 'kind': 'chips', 'label': 'Tags'},
                    {'id': 'testBtn', 'kind': 'button', 'label': 'Test', 'actionId': 'ping'},
                ],
            }]
        }
        manifest['contributions'] = {
            'previews': [{'id': 'ofd-preview', 'extensions': ['ofd'], 'priority': 10, 'maxFileMb': 32}]
        }
        manifest['commands'][0]['group'] = 'batch-ops'
        manifest['commands'][0]['acceptsDroppedFiles'] = True
        manifest['commands'][0]['match']['markerFiles'] = ['package.json']
        manifest['commands'][0]['match']['markerDirectories'] = ['.git']
        self.assertEqual(validate_manifest_dict(manifest), [])

        # Forward networkPolicy into catalog entry when present
        self.manifest.write_text(json.dumps(manifest))
        cat_entry = entry(self.plugin, self.stage, 'now')
        self.assertEqual(cat_entry['networkPolicy'], {'allowUserConfiguredEndpoint': True, 'allowUserLoopback': True})

        # Reject preview provider out-of-bounds limits matching PluginManifest.swift
        bad = json.loads(json.dumps(manifest))
        bad['contributions']['previews'][0]['maxFileMb'] = 128
        self.assertTrue(validate_manifest_dict(bad))

        # Scaffold + offline --test harness
        scaffold = init_plugin_scaffold(self.temp / 'starter-demo', plugin_id='org.example.starter', name='Starter')
        summary = test_plugin_offline(scaffold)
        self.assertTrue(summary['ok'])
        self.assertEqual(summary['pluginId'], 'org.example.starter')
        self.assertTrue(summary['actionOk'])
