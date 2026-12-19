"""Compute review notes from GitHub JSON. Never load contributor scripts."""
import base64
import json
import os
import re
import subprocess

repo = os.environ['GITHUB_REPOSITORY']
event = json.load(open(os.environ['GITHUB_EVENT_PATH']))
pr = event['pull_request']
number = int(pr['number'])


def api(path):
    return json.loads(subprocess.check_output(['gh', 'api', f'repos/{repo}/' + path]))


def manifest(ref, plugin):
    path = f'plugins/{plugin}/manifest.json'
    try:
        item = api(f'contents/{path}?ref={ref}')
    except subprocess.CalledProcessError:
        tree = api(f'git/trees/{ref}?recursive=1')
        if not tree['truncated'] and not any(i['path'] == path for i in tree['tree']):
            return {}
        raise
    if item['size'] > 524288 or item['type'] != 'file':
        raise ValueError('Invalid manifest')
    return json.loads(base64.b64decode(item['content']))


def values(m, key):
    data = m.get(key, [])
    if not isinstance(data, list) or not all(re.fullmatch(r'[A-Za-z0-9._-]{1,253}', v) for v in data):
        raise ValueError('Malformed permission or domain')
    return set(data)


files = api(f'pulls/{number}/files?per_page=100')
if len(files) != pr['changed_files']:
    raise SystemExit('Please split this change into smaller reviews')
ids = set()
for file in files:
    match = re.fullmatch(r'plugins/([a-zA-Z0-9][a-zA-Z0-9._-]{0,127})/.+', file['filename'])
    if not match or (file.get('previous_filename') and not file['previous_filename'].startswith('plugins/')):
        raise SystemExit('Only plugin contributions are accepted')
    ids.add(match[1])
lines = ['### Plugin review', 'Revision ' + pr['head']['sha'][:12]]
for plugin in sorted(ids):
    before, after = (manifest(pr[side]['sha'], plugin) for side in ('base', 'head'))
    lines.append(f'\n**{plugin}**')
    for key in ('permissions', 'allowedDomains'):
        old, new = values(before, key), values(after, key)
        def show(items):
            return ', '.join(sorted(items)) or 'none'
        lines.append(f'- {key} — added {show(new-old)} · removed {show(old-new)} · current {show(new)}')
body = '\n'.join(lines)
if len(body) > 25000:
    raise SystemExit('Review too large')
subprocess.run(['gh', 'api', f'repos/{repo}/issues/{number}/comments', '-f', 'body=' + body, '--silent'], check=True)
