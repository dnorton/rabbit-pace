"""Draws the web app's icons into web/icons from rabbit's mark: a
lowercase r whose arm is an ear, in amber on near-black.

Run from the repo root with `python3 scripts/make-icons.py` (needs Pillow).
The PNGs are committed, so this only needs running to change the design.
The geometry matches web/icons/mark.svg; change both together.
"""

import math
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "web" / "icons"
BG_TOP, BG_BOTTOM = (30, 30, 33), (14, 14, 16)
AMBER_TOP, AMBER_BOTTOM = (255, 201, 74), (255, 159, 10)
S = 2048  # drawn large, then scaled down for smooth edges


def gradient(top, bottom):
    img = Image.new("RGB", (S, S))
    d = ImageDraw.Draw(img)
    for y in range(S):
        t = y / (S - 1)
        d.line([(0, y), (S, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))
    return img


def bezier(p0, p1, p2, p3, n=60):
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        yield tuple(u**3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t**3 * d for a, b, c, d in zip(p0, p1, p2, p3))


def mark_mask(scale):
    """The mark in a 100x100 design space (as in mark.svg), drawn white on
    black at `scale` of its usual size around the centre."""
    k = S / 100

    def place(x, y):
        # mark.svg: translate(50 50) scale(0.8) translate(-53.5 -50), then
        # this function's own scale around the centre.
        x, y = (x - 53.5) * 0.8 * scale + 50, (y - 50) * 0.8 * scale + 50
        return x * k, y * k

    mask = Image.new("L", (S, S))
    d = ImageDraw.Draw(mask)

    # Stem: a capsule from (30, 44) to (46, 86).
    (x0, y0), (x1, y1) = place(30, 44), place(46, 86)
    d.rounded_rectangle((x0, y0, x1, y1), radius=(x1 - x0) / 2, fill=255)

    # Ear: a leaf pointing up, rotated 46 degrees about its base at (40.5, 55).
    w, length = 10.5, 52
    outline = list(bezier((0, 0), (-w, -18), (-w, -45), (0, -length))) + list(
        bezier((0, -length), (w, -45), (w, -18), (0, 0))
    )
    a = math.radians(46)
    pts = [place(40.5 + x * math.cos(a) - y * math.sin(a), 55 + x * math.sin(a) + y * math.cos(a)) for x, y in outline]
    d.polygon(pts, fill=255)
    return mask


def draw(scale):
    img = gradient(BG_TOP, BG_BOTTOM)
    img.paste(gradient(AMBER_TOP, AMBER_BOTTOM), mask=mark_mask(scale))
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    full, padded = draw(1), draw(0.8)  # maskable icons need a safe zone
    for name, img, size in (
        ("apple-touch-icon.png", full, 180),
        ("icon-192.png", full, 192),
        ("icon-512.png", full, 512),
        ("icon-maskable-512.png", padded, 512),
    ):
        img.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)
        print("wrote", OUT / name)


if __name__ == "__main__":
    main()
