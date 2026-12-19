"""Sign the canonical payload. Only the publication process receives signing material."""
import base64
import json
import os
from pathlib import Path
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey


def encode(data):
    return base64.b64encode(data).decode('ascii')


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def sign(payload, key):
    data = canonical(payload)
    envelope = canonical({'payload': encode(data), 'signature': encode(key.sign(data))})
    if len(envelope) > 2 * 1024 * 1024:
        raise ValueError('Catalog size limit exceeded')
    return envelope


def verify(data, public):
    if len(data) > 2 * 1024 * 1024:
        raise ValueError('Catalog size limit exceeded')
    envelope = json.loads(data)
    payload = base64.b64decode(envelope['payload'], validate=True)
    public.verify(base64.b64decode(envelope['signature'], validate=True), payload)
    return json.loads(payload)


if __name__ == '__main__':
    key = Ed25519PrivateKey.from_private_bytes(base64.b64decode(os.environ.pop('SIGNING_KEY'), validate=True))
    public = Ed25519PublicKey.from_public_bytes(base64.b64decode(os.environ['CATALOG_PIN'], validate=True))
    data = sign(json.loads(Path('dist/payload.json').read_bytes()), key)
    verify(data, public)
    Path('dist/pages/v1/catalog.json').write_bytes(data)
