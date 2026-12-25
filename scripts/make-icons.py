#!/usr/bin/env python3
"""Generate original 绿茵盯盘 PWA icons without third-party image libraries."""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)


def png(width: int, height: int, rgba: bytes) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + rgba[y * width * 4 : (y + 1) * width * 4] for y in range(height))
    return b"".join(
        [
            b"\x89PNG\r\n\x1a\n",
            chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)),
            chunk(b"IDAT", zlib.compress(raw, 9)),
            chunk(b"IEND", b""),
        ]
    )


def lerp(a, b, t):
    return int(a + (b - a) * t)


def draw(size: int) -> bytes:
    px = bytearray(size * size * 4)
    cx = cy = size / 2
    r_outer = size * 0.46
    r_ball = size * 0.30

    def setp(x, y, color):
        if 0 <= x < size and 0 <= y < size:
            i = (y * size + x) * 4
            px[i : i + 4] = bytes(color)

    for y in range(size):
        for x in range(size):
            # rounded square background
            m = size * 0.08
            inside = m <= x <= size - m and m <= y <= size - m
            # corner radius
            rad = size * 0.18
            corners = [
                (m + rad, m + rad),
                (size - m - rad, m + rad),
                (m + rad, size - m - rad),
                (size - m - rad, size - m - rad),
            ]
            in_corner_box = (x < m + rad or x > size - m - rad) and (y < m + rad or y > size - m - rad)
            ok = inside
            if in_corner_box:
                ok = any((x - cx0) ** 2 + (y - cy0) ** 2 <= rad ** 2 for cx0, cy0 in corners) and inside
            if not ok:
                setp(x, y, (0, 0, 0, 0))
                continue
            t = y / size
            bg = (lerp(8, 12, t), lerp(28, 48, t), lerp(22, 32, t), 255)
            dx, dy = x - cx, y - cy
            dist = (dx * dx + dy * dy) ** 0.5
            if dist <= r_ball:
                # ball
                shade = 230 - int(40 * (dist / r_ball))
                setp(x, y, (shade, shade, shade - 8, 255))
                # pentagon-like patches
                if abs(dx) < size * 0.06 and abs(dy) < size * 0.06:
                    setp(x, y, (18, 28, 24, 255))
                elif abs(dx) > size * 0.16 and abs(dy) < size * 0.05:
                    setp(x, y, (18, 28, 24, 255))
            elif dist <= r_outer:
                setp(x, y, (34, 197, 94, 255))
            else:
                setp(x, y, bg)
    return png(size, size, bytes(px))


for size, name in [(180, "apple-touch-icon.png"), (192, "icon-192.png"), (512, "icon-512.png"), (32, "favicon-32.png")]:
    (OUT / name).write_bytes(draw(size))
    print("wrote", name)
