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
from build_catalog import build, entry, check_change
from pack_plugin import PluginValidationError, validate_ddplugin_archive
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
        for item in payload['plugins']:
            contents = (self.stage / item['packagePath']).read_bytes()
            self.assertEqual(item['packageSize'], len(contents))
            self.assertEqual(item['packageSHA256'], hashlib.sha256(contents).hexdigest())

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

    def test_package_exclusions_and_immutability(self):
        before = entry(self.plugin, self.stage, 'now')
        for name in ['tests/case.js', '.data/item', '.DS_Store', 'README.md']:
            path = self.plugin / name
            path.parent.mkdir(exist_ok=True)
            path.write_text('ignored')
        self.assertEqual(before, entry(self.plugin, self.stage, 'now'))
        with zipfile.ZipFile(self.stage / before['packagePath']) as z:
            self.assertTrue({'main.js','manifest.json'} <= set(z.namelist()))
            self.assertFalse(any(n.startswith(('.', 'README', 'tests/')) for n in z.namelist()))
        with (self.plugin / 'main.js').open('a') as script:
            script.write('\n// change\n')
        with self.assertRaises(ValueError):
            check_change(before, entry(self.plugin, self.stage, 'now'))
        with self.assertRaises(ValueError):
            check_change(before, before | dict(version='0.9.0'))
        check_change(before, before | dict(version='1.0.1'))
