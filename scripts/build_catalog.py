"""Validate community packages and construct the static v1 catalog."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from pack_plugin import PLUGIN_ID_RE, SEMVER_RE, pack_plugin, validate_plugin_directory
from sign_catalog import canonical
from artwork import read_png

RESERVED = {'com.dirdeck.plugin.screenshot-beautifier', 'com.dirdeck.plugin.ai-context-pack'}
# Only the original collection promises a shared menu icon. New plugins may use SF Symbols.
CURATED_PLUGIN_IDS = {'com.dirdeck.community.' + slug for slug in (
    'batch-folders', 'file-diff', 'folder-diff', 'folder-tree', 'hash-list',
    'image-compare', 'image-inventory', 'search-inside-files',
)}
SOURCE = 'https://github.com/fuxiaoai/dirdeck-plugins/tree/main/plugins/'
FORBIDDEN = re.compile(r'\b(?:eval|Function|require|import|fetch|XMLHttpRequest|WebSocket)\s*\(|\b(?:process|Deno|Bun)\s*\.')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def version(value):
    require(isinstance(value, str) and SEMVER_RE.fullmatch(value) and value.isascii()
            and all(len(x) <= 9 for x in value.split('.')), 'Invalid version')
    return tuple(map(int, value.split('.')))


def check_change(before, after):
    if before:
        require(version(after['version']) > version(before['version']) or
                (after['version'] == before['version'] and after['packageSHA256'] == before['packageSHA256']),
                'Changed packages require a strictly higher version')


def entry(folder, output, timestamp):
    require(not folder.is_symlink() and folder.is_dir(), 'Expected a plugin directory')
    require(folder.name.lower() not in RESERVED and '..' not in folder.name, 'Reserved plugin ID')
    report = validate_plugin_directory(folder)
    require(report.plugin_id == folder.name, 'Folder must equal plugin id')
    version(report.version)
    manifest = json.loads((folder / 'manifest.json').read_bytes())
    require(manifest.get('entry') == 'main.js', 'Entry must be main.js')
    require(len(manifest['name']) <= 80 and len(manifest['summary']) <= 240, 'Shorten name or summary')
    if report.plugin_id in CURATED_PLUGIN_IDS:
        require(manifest.get('menuIconFile') == 'menu-icon.svg', f'{folder.name} must declare menu-icon.svg')
    # The packager validates every declared SVG. Do not ship unreferenced files outside that check.
    declared_svg = {command.get('iconFile') for command in manifest.get('commands', [])}
    declared_svg.add(manifest.get('menuIconFile'))
    for path in folder.rglob('*'):
        require(not path.is_symlink(), 'Symlink denied')
        if not path.is_file():
            continue
        name = path.relative_to(folder).as_posix()
        if any(part.startswith('.') for part in Path(name).parts) or name.startswith('tests/') or name == 'README.md':
            continue
        require(re.fullmatch(r'manifest\.json|main\.js|locales/[a-zA-Z0-9-]+\.json|(?:icon|preview)\.png|menu-icon\.svg|icons/[a-zA-Z0-9._-]+\.svg', name),
                'Package contains an unsupported file')
        if name.endswith('.svg'):
            require(name in declared_svg, f'Declare {name} in menuIconFile or a command iconFile')
    js = (folder / 'main.js').read_text(encoding='utf-8')
    require(len(js.encode()) <= 1024 * 1024 and not FORBIDDEN.search(js), 'Unsupported script API or size')
    subprocess.run(['node', '--check', '-'], input=js.encode(), timeout=8, check=True)
    archive, _ = pack_plugin(folder, output / 'packages')
    data = archive.read_bytes()
    require(0 < len(data) <= 32 * 1024 * 1024, 'Package size limit exceeded')
    result = {k: manifest.get(k, {}) if k.startswith('localized') else manifest[k] for k in
              ('id', 'version', 'name', 'localizedName', 'summary', 'localizedSummary', 'author',
               'category', 'icon', 'permissions', 'allowedDomains')}
    if manifest.get('networkPolicy'):
        result['networkPolicy'] = manifest['networkPolicy']
    tags = manifest.get('tags', [])
    require(isinstance(tags, list) and len(tags) <= 12 and all(isinstance(x, str) and len(x) <= 40 for x in tags),
            'Invalid tags')
    result.update(packagePath='packages/' + archive.name, packageSize=len(data), packageSHA256=sha(data),
                  minAppVersion='2.5', homepageURL=SOURCE + report.plugin_id, updatedAt=timestamp, tags=tags)
    for kind, minimum in [('icon', 128), ('preview', 320)]:
        filename = manifest.get(kind + 'File')
        if filename is None:
            require(not (folder / (kind + '.png')).exists(), 'Declare ' + kind + 'File in manifest')
            continue
        require(filename == kind + '.png', 'Unexpected artwork path')
        image = read_png(folder / filename, minimum)
        digest = sha(image)
        require(digest != result.get('iconSHA256'), 'Provide an example distinct from the icon')
        path = f"icons/{folder.name}-{digest[:8]}.png"
        (output / 'icons').mkdir(exist_ok=True)
        target = output / path
        require(not target.exists() or target.read_bytes() == image, 'Image filename collision')
        target.write_bytes(image)
        result.update({kind + 'Path': path, kind + 'SHA256': digest, kind + 'Size': len(image)})
    return result


def build(root, output, sequence, timestamp, baseline=None):
    plugins = root / 'plugins'
    require(sequence > 0 and plugins.is_dir() and not plugins.is_symlink(), 'Invalid catalog root')
    output.mkdir(exist_ok=True, parents=True)
    rows = []
    seen = set()
    for folder in sorted(plugins.iterdir()):
        if folder.name.startswith('.'):
            continue
        require(folder.name.lower() not in seen, 'Duplicate plugin ID')
        seen.add(folder.name.lower())
        item = entry(folder, output, timestamp)
        if baseline and (baseline / 'plugins' / folder.name).exists():
            with TemporaryDirectory() as temp:
                check_change(entry(baseline / 'plugins' / folder.name, Path(temp), timestamp), item)
        rows.append(item)
    ids = {r['id'] for r in rows}
    require(len(rows) <= 500 and sum(x['packageSize'] + x.get('iconSize', 0) + x.get('previewSize', 0) for x in rows) <= 128 << 20,
            'Catalog budget exceeded')
    featured = json.loads((root / 'registry/featured.json').read_bytes())
    revoked = json.loads((root / 'registry/revoked.json').read_bytes())
    require(isinstance(featured, list) and len(set(featured)) == len(featured) and set(featured) <= ids,
            'Invalid featured list')
    require(isinstance(revoked, list) and len({x['id'] for x in revoked}) == len(revoked), 'Invalid revocations')
    for rule in revoked:
        require(PLUGIN_ID_RE.fullmatch(rule['id']) and isinstance(rule['reason'], str) and rule['reason'].strip()
                and all(isinstance(v, str) for v in rule.get('localizedReason', {}).values()), 'Invalid revocation')
        if 'minSafeVersion' in rule:
            version(rule['minSafeVersion'])
    if baseline:
        previous = {p.name for p in (baseline / 'plugins').iterdir() if p.is_dir()}
        require(previous <= ids | {r['id'] for r in revoked}, 'Removal requires revocation')
    return dict(schemaVersion=1, catalogSequence=sequence, generatedAt=timestamp, minPluginSchemaVersion=1,
                maxPluginSchemaVersion=1, featured=featured, revoked=revoked, plugins=rows)


def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--candidate', type=Path)
    args = parser.parse_args()
    if args.candidate:
        base = git('rev-parse', 'HEAD')
        names = subprocess.check_output(['git', '-C', str(args.candidate), 'diff', '--no-renames',
                                         '--name-only', '-z', base, 'HEAD']).decode().split('\0')[:-1]
        require(names and all(re.fullmatch(r'plugins/[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}/[^\n]+', n)
                              for n in names), 'Contributions may only change plugins/<id>/')
        build(args.candidate, Path('dist/check'), 1, git('log', '-1', '--format=%cI'), Path('.'))
    else:
        sequence = int(git('rev-list', '--first-parent', '--count', 'HEAD'))
        timestamp = git('log', '-1', '--format=%cI')
        with TemporaryDirectory() as temp:
            base = None
            if sequence > 1 and 'plugins' in git('ls-tree', '--name-only', 'HEAD^').splitlines():
                subprocess.run(['git', 'worktree', 'add', '--detach', temp, 'HEAD^'], check=True)
                base = Path(temp)
            payload = build(Path('.'), Path('dist/pages/v1'), sequence, timestamp, base)
            Path('dist/payload.json').write_bytes(canonical(payload))
