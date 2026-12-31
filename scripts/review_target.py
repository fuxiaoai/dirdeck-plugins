"""Match a validated workflow run to its still-open pull request."""
from urllib.parse import urlencode


def matches_run(pr, repo, run):
    head, base = pr['head'], pr['base']
    return (pr['state'] == 'open' and base['ref'] == 'main'
            and base['repo']['full_name'] == repo
            and head['sha'] == run['head_sha'] and head['ref'] == run['head_branch']
            and (head.get('repo') or {}).get('full_name') == run['head_repository']['full_name'])


def find_pull_request(api, repo, run):
    # GitHub can return no commit associations for a PR from a fork.
    source = run.get('head_repository') or {}
    owner = (source.get('owner') or {}).get('login')
    branch = run.get('head_branch')
    if not owner or not branch or not source.get('full_name'):
        raise SystemExit('Missing validation source')
    query = urlencode({'state': 'open', 'base': 'main', 'head': f'{owner}:{branch}'})
    matches = [pr for pr in api(f'pulls?{query}') if matches_run(pr, repo, run)]
    if len(matches) != 1:
        raise SystemExit('Expected a single current pull request')
    return int(matches[0]['number'])
