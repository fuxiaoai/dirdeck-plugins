"""Check small, metadata-free, non-animated marketplace PNGs and strict monochrome SVG icons."""
import math
import struct
import xml.etree.ElementTree as ET
import zlib

LIMIT = 512 * 1024
SVG_LIMIT = 32 * 1024
ALLOWED_SVG_TAGS = frozenset({'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'})
ALLOWED_SVG_ATTRS = frozenset({
    'xmlns', 'viewbox', 'width', 'height', 'd',
    'x', 'y', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'points',
    'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
    'stroke-miterlimit', 'stroke-dasharray', 'fill-rule', 'opacity', 'transform',
})
FORBIDDEN_SVG_TOKENS = (
    '<!doctype', '<!entity', '<?xml-stylesheet', '<script', '<foreignobject',
    '<iframe', 'javascript:', 'url(', 'xlink:href',
)


def validate_svg(data: bytes) -> None:
    if not data or len(data) > SVG_LIMIT:
        raise ValueError('SVG icon must be non-empty and at most 32 KiB')
    try:
        text = data.decode('utf-8')
    except UnicodeDecodeError as error:
        raise ValueError('SVG icon must be valid UTF-8') from error
    lower = text.lower()
    for token in FORBIDDEN_SVG_TOKENS:
        if token in lower:
            raise ValueError(f'SVG icon contains disallowed construct: {token}')
    try:
        root = ET.fromstring(text)
    except ET.ParseError as error:
        raise ValueError(f'SVG icon is not valid XML: {error}') from error

    def local(tag: str) -> str:
        return tag.rsplit('}', 1)[-1].lower()

    if local(root.tag) != 'svg':
        raise ValueError('SVG root element must be <svg>')
    attrs_lower = {k.lower(): v for k, v in root.attrib.items()}
    vb = attrs_lower.get('viewbox', '')
    parts = [p for p in vb.replace(',', ' ').split() if p]
    if len(parts) != 4:
        raise ValueError('SVG root must declare a 4-number viewBox')
    try:
        nums = [float(p) for p in parts]
    except ValueError as error:
        raise ValueError('SVG viewBox must contain valid numbers') from error
    if not all(math.isfinite(x) for x in nums) or abs(nums[0]) > 65536 or abs(nums[1]) > 65536 or nums[2] <= 0 or nums[3] <= 0 or nums[2] > 4096 or nums[3] > 4096:
        raise ValueError('SVG viewBox dimensions must be finite and in (0, 4096]')

    count = 0
    shapes = 0

    def walk(elem: ET.Element, depth: int) -> None:
        nonlocal count, shapes
        if depth > 16:
            raise ValueError('SVG nesting exceeds depth 16')
        tag = local(elem.tag)
        if tag not in ALLOWED_SVG_TAGS:
            raise ValueError(f'SVG element <{tag}> is not allowed')
        if depth > 1 and tag == 'svg':
            raise ValueError('Nested <svg> elements are not allowed')
        count += 1
        if count > 256:
            raise ValueError('SVG exceeds 256 elements')
        if tag not in ('svg', 'g'):
            shapes += 1
        for k, v in elem.attrib.items():
            kl = k.rsplit('}', 1)[-1].lower()
            if kl.startswith('on') or kl not in ALLOWED_SVG_ATTRS:
                raise ValueError(f'SVG attribute {k!r} is not allowed')
            vl = v.lower()
            if 'url(' in vl or 'javascript:' in vl:
                raise ValueError(f'SVG attribute {k!r} contains disallowed reference')
        for child in elem:
            walk(child, depth + 1)

    walk(root, 1)
    if shapes == 0:
        raise ValueError('SVG icon must contain at least one drawable shape')


def check(ok):
    if not ok:
        raise ValueError('Use a square 128–1024 px RGB/RGBA PNG without metadata, at most 512 KiB')


def read_png(path, minimum):
    check(not path.is_symlink() and path.is_file() and 0 < path.stat().st_size <= LIMIT)
    data = path.read_bytes()
    check(data.startswith(b'\x89PNG\r\n\x1a\n') and len(data) <= LIMIT)
    pos = 8
    chunks = []
    compressed = bytearray()
    while pos < len(data):
        check(pos + 12 <= len(data) and len(chunks) < 1024)
        length, kind = struct.unpack_from('>I4s', data, pos)
        end = pos + 8 + length
        check(end + 4 <= len(data))
        check(zlib.crc32(data[pos + 4:end]) == struct.unpack_from('>I', data, end)[0])
        content = data[pos + 8:end]
        if not chunks:
            check(kind == b'IHDR' and length == 13)
            width, height, depth, color, compression, filtering, interlace = struct.unpack('>IIBBBBB', content)
            check(minimum <= width == height <= 1024 and depth == 8 and color in (2, 6))
            check(compression == filtering == interlace == 0)
        elif kind == b'IDAT':
            compressed.extend(content)
        elif kind == b'IEND':
            check(length == 0 and end + 4 == len(data))
        elif kind == b'sRGB':
            check(length == 1 and content[0] <= 3 and chunks == [b'IHDR'])
        else:
            raise ValueError('Remove metadata and animation from the PNG before uploading')
        chunks.append(kind)
        pos = end + 4
    check(chunks and chunks[-1] == b'IEND' and compressed)
    stride = 1 + width * (4 if color == 6 else 3)
    target = stride * height
    stream = zlib.decompressobj()
    try:
        pixels = stream.decompress(compressed, target + 1)
    except zlib.error as error:
        raise ValueError('Invalid PNG stream') from error
    check(len(pixels) == target and stream.eof and not stream.unused_data)
    check(all(value <= 4 for value in pixels[::stride]))
    return data
