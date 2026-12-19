"""Check small, metadata-free, non-animated marketplace PNGs without decoding arbitrary media."""
import struct
import zlib

LIMIT = 512 * 1024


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
