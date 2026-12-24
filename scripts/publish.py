"""Stream a signed release to a restricted receiver and verify every byte over HTTPS."""
import base64
import hashlib
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import time
import urllib.request

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from sign_catalog import verify


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def assets(catalog):
    for item in catalog['plugins']:
        for kind in ('package', 'icon', 'preview'):
            if kind + 'Path' in item:
                yield item[kind+'Path'], item[kind+'Size'], item[kind+'SHA256']


def upload(root, data, payload):
    with tempfile.TemporaryDirectory() as temp:
        key, hosts = Path(temp, 'identity'), Path(temp, 'known_hosts')
        key.write_text(os.environ.pop('SYNC_DEPLOY_KEY').strip() + '\n')
        key.chmod(0o600)
        hosts.write_text(os.environ.pop('SYNC_KNOWN_HOSTS').strip() + '\n')
        host = os.environ.pop('SYNC_HOST', '').strip() or 'www.dirdeck.com'
        command = ['ssh', '-F', '/dev/null', '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes',
                   '-o', 'ConnectTimeout=12', '-o', 'StrictHostKeyChecking=yes',
                   '-o', 'HostKeyAlias=dirdeck.com',
                   '-o', 'UserKnownHostsFile=' + str(hosts), '-i', str(key),
                   '-l', os.environ.pop('SYNC_USER'), host, 'publish-v1']
        with tempfile.TemporaryFile() as stream:
            stream.write(struct.pack('>I', len(data)))
            stream.write(data)
            for name, size, digest in assets(payload):
                blob = (root / name).read_bytes()
                if len(blob) != size or hashlib.sha256(blob).hexdigest() != digest:
                    raise ValueError('Asset mismatch')
                stream.write(blob)
            stream.seek(0)
            subprocess.run(command, stdin=stream, timeout=150, check=True, env={'PATH': os.environ['PATH']})


def smoke(origin, data, public, audit=None):
    if not origin.startswith('https://') or not origin.endswith('/'):
        raise ValueError('HTTPS origin required')
    opener = urllib.request.build_opener(NoRedirect())
    headers = {'X-Catalog-Audit': audit} if audit else {}
    # Stay below the shared preview IP budget, including large catalogs.
    next_request = 0.0
    def get(name, size):
        nonlocal next_request
        time.sleep(max(0, next_request - time.monotonic()))
        next_request = time.monotonic() + 0.15
        request = urllib.request.Request(origin + name, headers=headers)
        with opener.open(request, timeout=12) as response:
            if response.status != 200:
                raise ValueError('Unexpected status')
            return response.read(size + 1)
    actual = get('catalog.json', len(data))
    catalog = verify(actual, public)
    if data != actual:
        raise ValueError('Wrong catalog')
    for name, size, digest in assets(catalog):
        blob = get(name, size)
        if len(blob) != size or hashlib.sha256(blob).hexdigest() != digest:
            raise ValueError('Wrong asset bytes')
    print('Verified catalog', catalog['catalogSequence'], 'and all assets:', len(catalog['plugins']), 'plugins')


if __name__ == '__main__':
    root = Path('dist/pages/v1')
    data = (root / 'catalog.json').read_bytes()
    public = Ed25519PublicKey.from_public_bytes(base64.b64decode(os.environ['CATALOG_PIN'], validate=True))
    payload = verify(data, public)
    upload(root, data, payload)
    for delay in (0, 5, 15, 30, 60):
        time.sleep(delay)
        try:
            smoke(os.environ['CATALOG_ORIGIN'], data, public, os.getenv('AUDIT_ACCESS'))
            break
        except Exception as exc:
            print('Readback failed:', type(exc).__name__, getattr(exc, 'code', None))
    else:
        raise SystemExit('Readback failed after retries')
