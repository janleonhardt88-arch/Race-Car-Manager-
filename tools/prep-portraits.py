"""Cut the painted portrait sheet into one web sprite sheet.

    python tools/prep-portraits.py

Reads art/src/hd2/portraits-hd.jpg (4x4 grid) and art/src/hd2/title-hd.jpg and writes
  art/ui/portraits-hd.webp   4x4 sprite sheet, 160 px cells, row-major (index = row*4 + col)
  art/ui/title-hd.jpg        title screen backdrop, 900 px wide

Also cuts portraits-f.jpg (16 female faces) and portraits-m.jpg (16 male faces) into
art/ui/portraits-f.webp / portraits-m.webp. Both use the same layout: row 0 children, row 1 teens,
row 2 adults, row 3 older staff (index = row*4 + col). Sheets are generated art, not in git (art/src).

Sprite index -> category of the original mixed sheet (keep in sync with FACE_TAGS in js/ui.js):
   0-3   kids with bike helmets / cap (girl, boy, girl, boy with glasses)
   4-7   teens in race suits (girl, boy, girl, boy)
   8-11  adult drivers (bearded man in retro helmet, woman with visor, man, woman with visor)
  12-13  older staff (engineer with headset, grease-stained mechanic)
  14     sci-fi pilot (top class only)
  15     woman team principal
"""
import os
from PIL import Image, ImageChops, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art', 'src', 'hd2')
OUT = os.path.join(ROOT, 'art', 'ui')
CELL = 160
SIDE = 470  # source square, a little wider than the widest figure so no neighbour leaks in
SIDE_F = 450  # the female sheet has faint cell panels, a slightly tighter crop keeps their edges out


def flatten(tile, bg):
    """Paint the faint panel behind a portrait in the flat background colour (flood fill from the border)."""
    w, h = tile.size
    for seed in [(0, 0), (w - 1, 0), (w // 2, 0), (0, h // 2), (w - 1, h // 2), (w // 4, 0), (3 * w // 4, 0), (0, h - 1), (w - 1, h - 1)]:
        ImageDraw.floodfill(tile, seed, bg, thresh=22)
    return tile


def cut(src, dst, side, flat=False):
    im = Image.open(os.path.join(SRC, src)).convert('RGB')
    w, h = im.size
    pitch = w // 4
    bg = Image.new('RGB', im.size, im.getpixel((5, 5)))
    mask = ImageChops.difference(im, bg).convert('L').point(lambda v: 255 if v > 28 else 0)
    sheet = Image.new('RGB', (CELL * 4, CELL * 4), im.getpixel((5, 5)))
    for r in range(4):
        for c in range(4):
            # only look inside the grid cell, so a neighbour can never widen the box
            x0, y0 = c * pitch, r * pitch
            bb = mask.crop((x0, y0, x0 + pitch, y0 + pitch)).getbbox()
            cx = x0 + (bb[0] + bb[2]) / 2
            bottom = y0 + bb[3]
            left = round(cx - side / 2)
            top = bottom - side
            left = max(0, min(w - side, left)); top = max(0, top)
            tile = im.crop((left, top, left + side, top + side)).resize((CELL, CELL), Image.LANCZOS)
            if flat:
                tile = flatten(tile, im.getpixel((5, 5)))
            sheet.paste(tile, (c * CELL, r * CELL))
    p = os.path.join(OUT, dst)
    sheet.save(p, 'WEBP', quality=90, method=6)
    print(p, os.path.getsize(p) // 1024, 'KB')


def title():
    im = Image.open(os.path.join(SRC, 'title-hd.jpg')).convert('RGB')
    w = 900
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    p = os.path.join(OUT, 'title-hd.jpg')
    im.save(p, 'JPEG', quality=80, optimize=True, progressive=True)
    print(p, im.size, os.path.getsize(p) // 1024, 'KB')


def portraits():
    cut('portraits-hd.jpg', 'portraits-hd.webp', SIDE)
    cut('portraits-f.jpg', 'portraits-f.webp', SIDE_F, flat=True)
    cut('portraits-m.jpg', 'portraits-m.webp', SIDE)


if __name__ == '__main__':
    portraits()
    title()
