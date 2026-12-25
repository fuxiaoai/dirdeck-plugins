"""Compute review notes from GitHub JSON. Never load contributor scripts."""
import base64
import json
import os
import re
import subprocess

repo = os.environ['GITHUB_REPOSITORY']
event = json.load(open(os.environ['GITHUB_EVENT_PATH']))
run = event['workflow_run']
sha = run['head_sha']
if not re.fullmatch('[0-9a-f]{40}', sha) or run['path'] != '.github/workflows/validate-pr.yml':
    raise SystemExit('Unexpected validation run')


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


matches = [p for p in api(f'commits/{sha}/pulls') if p['state'] == 'open' and p['head']['sha'] == sha
           and p['base']['repo']['full_name'] == repo and p['base']['ref'] == 'main']
if len(matches) != 1:
    raise SystemExit('Expected a single current pull request')
number = int(matches[0]['number'])
pr = api(f'pulls/{number}')
if pr['head']['sha'] != sha:
    raise SystemExit('Contribution changed during review')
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
    for key in ('iconFile', 'previewFile'):
        lines.append('- ' + key + (' — included' if after.get(key) else ' — missing, please add an example'))
    for key in ('permissions', 'allowedDomains'):
        old, new = values(before, key), values(after, key)
        def show(items):
            return ', '.join(sorted(items)) or 'none'
        lines.append(f'- {key} — added {show(new-old)} · removed {show(old-new)} · current {show(new)}')
    np = after.get('networkPolicy')
    if isinstance(np, dict) and (np.get('allowUserConfiguredEndpoint') or np.get('allowUserLoopback')):
        flags = [k for k in ('allowUserConfiguredEndpoint', 'allowUserLoopback') if np.get(k)]
        lines.append('- networkPolicy — ' + ', '.join(flags))
    previews = (after.get('contributions') or {}).get('previews')
    if isinstance(previews, list) and previews:
        exts = sorted({str(e) for p in previews if isinstance(p, dict) for e in (p.get('extensions') or [])})
        lines.append(f'- previewProviders — {len(previews)} ({", ".join(exts) or "none"})')
body = '\n'.join(lines)
if len(body) > 25000:
    raise SystemExit('Review too large')
subprocess.run(['gh', 'api', f'repos/{repo}/issues/{number}/comments', '-f', 'body=' + body, '--silent'], check=True)

subprocess.run(['gh', 'api', f'repos/{repo}/statuses/{sha}', '-f', 'state=success', '-f',
                'context=permissions', '-f', 'description=Permission and domain changes listed', '--silent'], check=True)
