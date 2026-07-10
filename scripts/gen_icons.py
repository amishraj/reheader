#!/usr/bin/env python3
"""Generate ReHeader icons: rounded square with three 'header bars'."""
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'icons')
os.makedirs(OUT, exist_ok=True)

ACCENT = (109, 94, 242, 255)      # #6d5ef2
GRAY = (148, 152, 160, 255)


def draw_icon(size, base_color, scale=8):
    s = size * scale
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    radius = int(s * 0.22)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=radius, fill=base_color)

    # three white bars of decreasing width, like stacked header lines
    bar_h = int(s * 0.13)
    bar_r = bar_h // 2
    x0 = int(s * 0.20)
    widths = [0.60, 0.44, 0.28]
    ys = [0.24, 0.435, 0.63]
    alphas = [255, 200, 140]
    for w, y, a in zip(widths, ys, alphas):
        y0 = int(s * y)
        d.rounded_rectangle(
            [x0, y0, x0 + int(s * w), y0 + bar_h],
            radius=bar_r, fill=(255, 255, 255, a),
        )
    return img.resize((size, size), Image.LANCZOS)


for size in (16, 32, 48, 128):
    draw_icon(size, ACCENT).save(os.path.join(OUT, f'icon{size}.png'))
    draw_icon(size, GRAY).save(os.path.join(OUT, f'icon{size}-gray.png'))

print('icons written to', os.path.abspath(OUT))
