"""Draws the PWA icons in dist/icons: a dark hole with a mint rim."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / 'dist' / 'icons'
BG = (16, 13, 29, 255)
MINT = (164, 249, 210, 255)
RIM = (39, 32, 56, 255)
VOID = (9, 7, 19, 255)


def icon(size, safe):
    scale = 4
    big = size * scale
    image = Image.new('RGBA', (big, big), BG)
    draw = ImageDraw.Draw(image)
    # Maskable icons keep the art inside the central 80% safe zone.
    extent = big * (0.62 if safe else 0.8)
    cx = cy = big / 2
    rx, ry = extent / 2, extent / 2 * 0.72
    box = lambda grow: (cx - rx - grow, cy - ry - grow, cx + rx + grow, cy + ry + grow)
    draw.ellipse(box(big * 0.025), fill=MINT)
    draw.ellipse(box(0), fill=RIM)
    draw.ellipse(box(-big * 0.03), fill=VOID)
    return image.resize((size, size), Image.LANCZOS)


OUT.mkdir(parents=True, exist_ok=True)
for size in (192, 512):
    icon(size, False).save(OUT / f'icon-{size}.png')
    icon(size, True).save(OUT / f'maskable-{size}.png')
icon(180, True).save(OUT / 'apple-touch-icon.png')
