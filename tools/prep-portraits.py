"""Cut the painted portrait sheet into one web sprite sheet.

    python tools/prep-portraits.py

Reads art/src/hd2/portraits-hd.jpg (4x4 grid) and art/src/hd2/title-hd.jpg and writes
  art/ui/portraits-hd.webp   4x4 sprite sheet, 160 px cells, row-major (index = row*4 + col)
  art/ui/title-hd.jpg        title screen backdrop, 900 px wide

Sprite index -> category (keep in sync with PORTRAIT_POOLS in js/ui.js):
   0-3   kids with bike helmets / cap (girl, boy, girl, boy with glasses)
   4-7   teens in race suits (girl, boy, girl, boy)
   8-11  adult drivers (bearded man in retro helmet, woman with visor, man, woman with visor)
  12-13  older staff (engineer with headset, grease-stained mechanic)
  14     sci-fi pilot (top class only)
  15     woman team principal
"""
import os
from PIL import Image, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art', 'src', 'hd2')
OUT = os.path.join(ROOT, 'art', 'ui')
CELL = 160
SIDE = 470  # source square, a little wider than the widest figure so no neighbour leaks in


def portraits():
    im = Image.open(os.path.join(SRC, 'portraits-hd.jpg')).convert('RGB')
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
            left = round(cx - SIDE / 2)
            top = bottom - SIDE
            left = max(0, min(w - SIDE, left)); top = max(0, top)
            tile = im.crop((left, top, left + SIDE, top + SIDE)).resize((CELL, CELL), Image.LANCZOS)
            sheet.paste(tile, (c * CELL, r * CELL))
    p = os.path.join(OUT, 'portraits-hd.webp')
    sheet.save(p, 'WEBP', quality=90, method=6)
    print(p, os.path.getsize(p) // 1024, 'KB')


def title():
    im = Image.open(os.path.join(SRC, 'title-hd.jpg')).convert('RGB')
    w = 900
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    p = os.path.join(OUT, 'title-hd.jpg')
    im.save(p, 'JPEG', quality=80, optimize=True, progressive=True)
    print(p, im.size, os.path.getsize(p) // 1024, 'KB')


if __name__ == '__main__':
    portraits()
    title()
