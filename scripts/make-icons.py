"""Draws the web app's icons into web/icons: a stopwatch with rabbit ears.

Run from the repo root with `python3 scripts/make-icons.py` (needs Pillow).
The PNGs are committed, so this only needs running to change the design.
"""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "web" / "icons"
TOP, BOTTOM = (18, 160, 170), (6, 92, 104)  # teal gradient
WHITE = (255, 255, 255)
S = 2048  # drawn large, then scaled down for smooth edges


def ear(cx, cy, w, h, angle):
    """A rabbit ear: a white ellipse with a teal inner, rotated about its base."""
    layer = Image.new("RGBA", (S, S))
    d = ImageDraw.Draw(layer)
    d.ellipse((cx - w / 2, cy - h, cx + w / 2, cy), fill=WHITE)
    iw, ih = w * 0.42, h * 0.72
    d.ellipse((cx - iw / 2, cy - h * 0.86, cx + iw / 2, cy - h * 0.86 + ih), fill=BOTTOM)
    return layer.rotate(angle, center=(cx, cy), resample=Image.BICUBIC)


def draw(scale):
    """The artwork, shrunk to `scale` of the canvas around its centre."""
    img = Image.new("RGBA", (S, S))
    grad = ImageDraw.Draw(img)
    for y in range(S):
        t = y / (S - 1)
        grad.line([(0, y), (S, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(TOP, BOTTOM)))

    art = Image.new("RGBA", (S, S))
    c, r = S / 2, S * 0.26
    cy = S * 0.62
    art.alpha_composite(ear(c - r * 0.38, cy - r * 0.78, r * 0.42, r * 1.15, 14))
    art.alpha_composite(ear(c + r * 0.38, cy - r * 0.78, r * 0.42, r * 1.15, -14))
    d = ImageDraw.Draw(art)
    d.ellipse((c - r, cy - r, c + r, cy + r), fill=WHITE)
    face = r * 0.82
    d.ellipse((c - face, cy - face, c + face, cy + face), fill=BOTTOM)
    # Tick marks at 12, 3, 6 and 9, and a hand pointing to about 2 o'clock.
    tick, tw = r * 0.16, r * 0.07
    for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0)):
        x0, y0 = c + dx * (face - tick), cy + dy * (face - tick)
        x1, y1 = c + dx * face * 0.97, cy + dy * face * 0.97
        d.line([(x0, y0), (x1, y1)], fill=WHITE, width=round(tw))
    d.line([(c, cy), (c + face * 0.5, cy - face * 0.45)], fill=WHITE, width=round(r * 0.09))
    d.line([(c, cy), (c, cy - face * 0.62)], fill=WHITE, width=round(r * 0.09))
    hub = r * 0.1
    d.ellipse((c - hub, cy - hub, c + hub, cy + hub), fill=WHITE)

    if scale != 1:
        size = round(S * scale)
        small = art.resize((size, size), Image.LANCZOS)
        art = Image.new("RGBA", (S, S))
        art.alpha_composite(small, ((S - size) // 2, (S - size) // 2))
    img.alpha_composite(art)
    return img.convert("RGB")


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
