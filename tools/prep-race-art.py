#!/usr/bin/env python
"""One-off prep for the race art: slices the Gemini sheets in art/src/race/ into
small game-ready PNG atlases in art/race/.   Usage:  python tools/prep-race-art.py
(pixel atlases from art/src/race)   or   python tools/prep-race-art.py hd   (HD painted art from art/src/hd, see main_hd).
Needs only Pillow.  Re-run after replacing a source sheet.

Outputs (all consumed by js/sprites.js, which must agree on the order below):

  art/race/cars.png      5 cols x 3 rows of 24x24 cells, every vehicle pointing UP,
                         body paint = magenta, accents = green (recoloured at runtime).
                         Cell order (row-major) = CAR_ORDER.
  art/race/ground.png    4 cols x 3 rows of 96x96 seamless tiles = GROUND_ORDER.
  art/race/props.png     6 cols x 5 rows of 40x40 cells, sprite centred = PROP_ORDER.

Source cell -> name mapping
  cars1.jpg  8 vehicles in one row (the sheet also holds a faded duplicate row above
             them; only the lowest, complete one is used): soapbox kart superkart bike
             formula touring rally gt
  cars2.jpg  8 vehicles in one row: proto apex eformula hover antigrav orbital ultimate
             (+ a spare pod racer, unused)
  textures.jpg  4x4 grid, row-major (index: use)
      0 grass   1 (dry scrub, unused)  2 sand      3 forest
      4 paving  5 desert               6 snow      7 nightgrass
      8 neon    9 space               10 asphalt  11 gravel
     12 kartgrass  13 (dense grass, unused)  14 (dark dirt, unused)  15 (gravel 2, unused)
  props1.jpg 4x4 grid, row-major:
      0 tree 1 pine 2 bush 3 house(red roof) | 4 house2(blue roof) 5 tyres 6 palm 7 rock
      8 umbrella 9 cactus 10 snowman 11 tent | 12 grandstand(unused) 13 fence 14 lamp 15 hay
  props2.jpg 4x4 grid, row-major:
      0 building(office roof) 1 (tower roof, clipped by the sheet, unused) 2 pylon 3 tower
      4 grid 5 planet(ringed) 6 planet2 7 asteroid | 8 star 9 station 10 skull 11 flag
      12 (truck, unused) 13 (pit roof, unused) 14 water(pond) 15 flowers
"""
import os
import sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'art', 'src', 'race')
OUT = os.path.join(ROOT, 'art', 'race')
DEBUG = os.environ.get('RCM_DEBUG')  # directory for debug montages

CAR_CELL = 24
# name: (sheet, column index in that sheet, long side in game px, rotate degrees to point UP)
CAR_ORDER = ['soapbox', 'kart', 'superkart', 'bike', 'formula', 'touring', 'rally', 'gt',
             'proto', 'apex', 'eformula', 'hover', 'antigrav', 'orbital', 'ultimate']
CARS = {
    'soapbox': ('cars1', 0, 15, 0), 'kart': ('cars1', 1, 14, 180), 'superkart': ('cars1', 2, 15, 180),
    'bike': ('cars1', 3, 17, 180), 'formula': ('cars1', 4, 19, 180), 'touring': ('cars1', 5, 18, 0),
    'rally': ('cars1', 6, 18, 180), 'gt': ('cars1', 7, 19, 180),
    'proto': ('cars2', 0, 20, 180), 'apex': ('cars2', 1, 20, 180), 'eformula': ('cars2', 2, 19, 180),
    'hover': ('cars2', 3, 18, 0), 'antigrav': ('cars2', 4, 20, 0), 'orbital': ('cars2', 5, 20, 0),
    'ultimate': ('cars2', 6, 21, 0),
}
# Vehicle column x-ranges in the 2752 px wide sheets (found by column projection).
CAR_COLS = {
    'cars1': [(140, 384), (452, 708), (780, 1048), (1116, 1288), (1356, 1608), (1668, 1936), (1996, 2264), (2320, 2612)],
    'cars2': [(108, 380), (452, 692), (764, 1016), (1080, 1336), (1400, 1604), (1660, 1972), (2004, 2296), (2344, 2640)],
}

GROUND_TILE = 96
GROUND_ORDER = ['grass', 'kartgrass', 'sand', 'forest', 'paving', 'desert', 'snow', 'nightgrass', 'neon', 'space',
                'asphalt', 'gravel']
# Per-tile source crop inside the 512 px cell (x0, y0, x1, y1) and whether to cross-fade the edges.
# neon: crop spans exactly two grid periods (lines at 128/384), so it already tiles.
# asphalt: central crop avoids the tyre marks near the cell sides.
GROUND_CROP = {'neon': ((128, 128, 384, 384), False), 'asphalt': ((110, 110, 370, 370), True)}
GROUND_CELL = {'grass': 0, 'kartgrass': 12, 'sand': 2, 'forest': 3, 'paving': 4, 'desert': 5, 'snow': 6,
               'nightgrass': 7, 'neon': 8, 'space': 9, 'asphalt': 10, 'gravel': 11}

PROP_CELL = 40
PROP_COLS = 6
# name: (sheet, cell index, long side in game px)
PROPS = [
    ('tree', 'props1', 0, 20), ('pine', 'props1', 1, 20), ('bush', 'props1', 2, 12), ('house', 'props1', 3, 26),
    ('house2', 'props1', 4, 26), ('tyres', 'props1', 5, 13), ('palm', 'props1', 6, 22), ('rock', 'props1', 7, 15),
    ('umbrella', 'props1', 8, 14), ('cactus', 'props1', 9, 13), ('snowman', 'props1', 10, 11), ('tent', 'props1', 11, 20),
    ('fence', 'props1', 13, 24), ('lamp', 'props1', 14, 14), ('hay', 'props1', 15, 14),
    ('building', 'props2', 0, 26), ('pylon', 'props2', 2, 20), ('tower', 'props2', 3, 22), ('grid', 'props2', 4, 22),
    ('planet', 'props2', 5, 30), ('planet2', 'props2', 6, 22), ('asteroid', 'props2', 7, 13), ('star', 'props2', 8, 22),
    ('station', 'props2', 9, 30), ('skull', 'props2', 10, 15), ('flag', 'props2', 11, 14), ('water', 'props2', 14, 38),
    ('flowers', 'props2', 15, 18),
]


def bg_color(img):
    """Median colour of the image border."""
    w, h = img.size
    px = img.load()
    pts = [px[x, y] for x in range(0, w, 3) for y in (0, h - 1)] + [px[x, y] for y in range(0, h, 3) for x in (0, w - 1)]
    return tuple(sorted(p[i] for p in pts)[len(pts) // 2] for i in range(3))


def cutout(img, tol):
    """Flood fill the grey background from the edges and return an RGBA image."""
    rgb = img.convert('RGB')
    bg = bg_color(rgb)
    diff = ImageChops.difference(rgb, Image.new('RGB', rgb.size, bg))
    r, g, b = diff.split()
    mx = ImageChops.lighter(ImageChops.lighter(r, g), b)
    mask = mx.point(lambda v: 255 if v <= tol else 0)
    w, h = rgb.size
    seeds = [(x, y) for x in range(0, w, 8) for y in (0, h - 1)] + [(x, y) for y in range(0, h, 8) for x in (0, w - 1)]
    for s in seeds:
        if mask.getpixel(s) == 255:
            ImageDraw.floodfill(mask, s, 128)
    alpha = mask.point(lambda v: 0 if v == 128 else 255)
    alpha = alpha.filter(ImageFilter.MinFilter(3))  # drop the grey fringe
    out = rgb.convert('RGBA')
    out.putalpha(alpha)
    return out


def fit(sprite, long_side):
    """Trim, scale so the longer side is long_side px, harden the alpha."""
    sprite = sprite.crop(sprite.getchannel('A').getbbox())
    w, h = sprite.size
    k = long_side / max(w, h)
    nw, nh = max(1, round(w * k)), max(1, round(h * k))
    sprite = sprite.resize((nw, nh), Image.LANCZOS)
    a = sprite.getchannel('A').point(lambda v: 255 if v >= 110 else 0)
    sprite.putalpha(a)
    return sprite


# Absolute top y of the real (lower) vehicle where the faded duplicate above touches it.
CAR_Y0 = {'touring': 524}


def car_crop(sheet, col, y0=None):
    img = Image.open(os.path.join(SRC, sheet + '.jpg')).convert('RGB')
    x0, x1 = CAR_COLS[sheet][col]
    x0 -= 8
    x1 += 8
    band = img.crop((x0, 100, x1, 1040))
    px = band.load()
    bw, bh = band.size
    # Row runs holding non-grey pixels; the sheet has a faded duplicate above the real car.
    rows = []
    for y in range(bh):
        n = 0
        for x in range(0, bw, 2):
            p = px[x, y]
            if max(abs(p[0] - 128), abs(p[1] - 128), abs(p[2] - 128)) > 22:
                n += 1
        rows.append(n >= 3)
    runs, s = [], None
    for y, v in enumerate(rows + [False]):
        if v and s is None:
            s = y
        if not v and s is not None:
            if y - s > 12:
                runs.append((s, y))
            s = None
    top, y1 = runs[-1]
    if y0 is not None:
        top = y0 - 100
    return band.crop((0, max(0, top - 6), bw, min(bh, y1 + 6)))


def build_cars():
    atlas = Image.new('RGBA', (5 * CAR_CELL, 3 * CAR_CELL), (0, 0, 0, 0))
    for i, name in enumerate(CAR_ORDER):
        sheet, col, long_side, rot = CARS[name]
        spr = cutout(car_crop(sheet, col, CAR_Y0.get(name)), 22)
        if rot:
            spr = spr.rotate(rot, expand=True)
        spr = fit(spr, long_side)
        assert spr.width <= CAR_CELL and spr.height <= CAR_CELL, (name, spr.size)
        cx, cy = (i % 5) * CAR_CELL, (i // 5) * CAR_CELL
        atlas.paste(spr, (cx + (CAR_CELL - spr.width) // 2, cy + (CAR_CELL - spr.height) // 2))
        print('  car', name, spr.size)
    return atlas


def make_seamless(tile):
    """Blend the tile with a half-shifted copy so opposite edges match."""
    n = tile.width
    shifted = ImageChops.offset(tile, n // 2, n // 2)
    mask = Image.new('L', (n, n))
    mp = mask.load()
    for y in range(n):
        for x in range(n):
            d = min(min(x, n - 1 - x), min(y, n - 1 - y)) / (n / 2.0)  # 0 at edge, 1 at centre
            d = min(1.0, d * 2.2)
            mp[x, y] = int(255 * d * d * (3 - 2 * d))
    return Image.composite(tile, shifted, mask)


def build_ground():
    sheet = Image.open(os.path.join(SRC, 'textures.jpg')).convert('RGB')
    cs = sheet.width // 4
    atlas = Image.new('RGB', (4 * GROUND_TILE, 3 * GROUND_TILE))
    for i, name in enumerate(GROUND_ORDER):
        c = GROUND_CELL[name]
        cell = sheet.crop(((c % 4) * cs, (c // 4) * cs, (c % 4 + 1) * cs, (c // 4 + 1) * cs))
        box, blend = GROUND_CROP.get(name, (None, True))
        if box:
            cell = cell.crop(box)
        tile = cell.resize((GROUND_TILE, GROUND_TILE), Image.LANCZOS)
        if blend:
            tile = make_seamless(tile)
        atlas.paste(tile, ((i % 4) * GROUND_TILE, (i // 4) * GROUND_TILE))
    return atlas.quantize(colors=64, method=Image.MEDIANCUT, dither=Image.NONE)


def build_props():
    rows = (len(PROPS) + PROP_COLS - 1) // PROP_COLS
    atlas = Image.new('RGBA', (PROP_COLS * PROP_CELL, rows * PROP_CELL), (0, 0, 0, 0))
    sheets = {n: Image.open(os.path.join(SRC, n + '.jpg')).convert('RGB') for n in ('props1', 'props2')}
    for i, (name, sheet, c, long_side) in enumerate(PROPS):
        s = sheets[sheet]
        cs = s.width // 4
        cell = s.crop(((c % 4) * cs, (c // 4) * cs, (c % 4 + 1) * cs, (c // 4 + 1) * cs))
        spr = fit(cutout(cell, 24), long_side)
        assert spr.width <= PROP_CELL and spr.height <= PROP_CELL, (name, spr.size)
        cx, cy = (i % PROP_COLS) * PROP_CELL, (i // PROP_COLS) * PROP_CELL
        atlas.paste(spr, (cx + (PROP_CELL - spr.width) // 2, cy + (PROP_CELL - spr.height) // 2))
        print('  prop', name, spr.size)
    return atlas


def main():
    os.makedirs(OUT, exist_ok=True)
    print('cars'); cars = build_cars()
    print('ground'); ground = build_ground()
    print('props'); props = build_props()
    cars.save(os.path.join(OUT, 'cars.png'), optimize=True)
    ground.save(os.path.join(OUT, 'ground.png'), optimize=True)
    props.save(os.path.join(OUT, 'props.png'), optimize=True)
    total = 0
    for f in sorted(os.listdir(OUT)):
        sz = os.path.getsize(os.path.join(OUT, f))
        total += sz
        print(f, sz, 'bytes')
    print('total', total, 'bytes')


# ---------------------------------------------------------------------------
# HD painted art (art/src/hd/*.jpg -> art/race/*-hd.*), used by the race view.
#   cars-hd.png        8 cols x 2 rows of HD_CAR_W x HD_CAR_H cells, vehicles pointing UP,
#                      order = CAR_ORDER (magenta body / green accents kept for recolouring)
#   ground-hd.jpg      4 x 4 seamless 256 px tiles = HD_GROUND_ORDER
#   props-hd.webp      8 cols of 128 px cells = HD_PROPS order (square objects)
#   trackside-hd.webp  1 col of 384 x 128 cells = HD_SIDE order (long objects, e.g. grandstand)
# js/sprites.js must agree with these orders and cell sizes.
# ---------------------------------------------------------------------------
HD = os.path.join(ROOT, 'art', 'src', 'hd')
HD_CAR_W, HD_CAR_H = 72, 144
# sheet, column, rotate (degrees) so the vehicle points UP. Most sources face down.
HD_CARS = {
    'soapbox': ('cars-a', 0, 180), 'kart': ('cars-a', 1, 180), 'superkart': ('cars-a', 2, 180), 'bike': ('cars-a', 3, 180),
    'formula': ('cars-a', 4, 180), 'touring': ('cars-a', 5, 180), 'rally': ('cars-a', 6, 180), 'gt': ('cars-a', 7, 180),
    'proto': ('cars-b', 0, 180), 'apex': ('cars-b', 1, 180), 'eformula': ('cars-b', 2, 180), 'hover': ('cars-b', 3, 0),
    'antigrav': ('cars-b', 4, 0), 'orbital': ('cars-b', 5, 0), 'ultimate': ('cars-b', 6, 0),
}
HD_GROUND_ORDER = ['grass', 'kartgrass', 'sand', 'forest', 'paving', 'desert', 'snow', 'nightgrass', 'neon', 'space',
                   'asphalt', 'gravel', 'wetasphalt', 'runoff', 'concrete', 'mud']
HD_GROUND_ROWS = [0, 442, 887, 1352, 2048]   # grid lines in ground.jpg (found by projection)
HD_GROUND_COLS = [0, 516, 1022, 1530, 2048]
# name: (sheet, cell index in the 4x4 grid). props-b is the label-free copy of trackside.jpg.
HD_PROPS = [
    ('tree', 'props-a', 0), ('pine', 'props-a', 1), ('bush', 'props-a', 2), ('house', 'props-a', 3), ('house2', 'props-a', 4),
    ('tyres', 'props-a', 5), ('palm', 'props-a', 6), ('rock', 'props-a', 7), ('umbrella', 'props-a', 8), ('cactus', 'props-a', 9),
    ('snowman', 'props-a', 10), ('tent', 'props-a', 11), ('hay', 'props-a', 12), ('flowers', 'props-a', 14), ('water', 'props-a', 15),
    ('kerbred', 'props-b', 3), ('gravelpatch', 'props-b', 7), ('satellite', 'props-b', 9), ('medcar', 'props-b', 10),
    ('fueltanks', 'props-b', 11), ('marshal', 'props-b', 12), ('puddle', 'props-b', 13), ('oil', 'props-b', 14), ('skid', 'props-b', 15),
]
# Mostly-grey objects: only cut the flat background (keeps their painted shadow).
HD_TIGHT = {'house2', 'tent', 'satellite', 'marshal', 'puddle', 'oil', 'skid'}
TIGHT = {'chroma': 10, 'lo': 118, 'hi': 140}
HD_SIDE = [('grandstand', 'props-b', 0), ('pitroof', 'props-b', 1), ('tyrewall', 'props-b', 5), ('armco', 'props-b', 6),
]


def hd_cutout(img, chroma=16, lo=58, hi=150):
    """Remove the flat grey background (and the soft grey drop shadows painted on it)
    by flood filling from the border through low-saturation mid-grey pixels."""
    rgb = img.convert('RGB')
    w, h = rgb.size
    mask = Image.new('L', (w, h), 0)
    src = list(rgb.get_flattened_data()) if hasattr(rgb, 'get_flattened_data') else list(rgb.getdata())
    mdat = []
    for (r, g, b) in src:
        mx, mn = max(r, g, b), min(r, g, b)
        mdat.append(255 if mx - mn <= chroma and lo * 3 <= r + g + b <= hi * 3 else 0)
    mask.putdata(mdat)
    seeds = [(x, y) for x in range(0, w, 6) for y in (0, h - 1)] + [(x, y) for y in range(0, h, 6) for x in (0, w - 1)]
    for s in seeds:
        if mask.getpixel(s) == 255:
            ImageDraw.floodfill(mask, s, 128)
    alpha = mask.point(lambda v: 0 if v == 128 else 255)
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
    out = rgb.convert('RGBA')
    out.putalpha(alpha)
    return out


def hd_fit(sprite, max_w, max_h):
    sprite = sprite.crop(sprite.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
    k = min(max_w / sprite.width, max_h / sprite.height)
    return sprite.resize((max(1, round(sprite.width * k)), max(1, round(sprite.height * k))), Image.LANCZOS)


def main_object(spr):
    """Keep the widest run of columns holding opaque pixels (drops slivers of the
    neighbouring vehicles that leak into an evenly split cell)."""
    a = spr.getchannel('A').point(lambda v: 255 if v > 60 else 0)
    w, h = a.size
    cols = [a.crop((x, 0, x + 1, h)).getbbox() is not None for x in range(w)]
    best, run, start = (0, 0), 0, 0
    for x, v in enumerate(cols + [False]):
        if v:
            if run == 0:
                start = x
            run += 1
        else:
            if run > best[1] - best[0]:
                best = (start, start + run)
            run = 0
    out = Image.new('RGBA', spr.size, (0, 0, 0, 0))
    out.paste(spr.crop((best[0], 0, best[1], h)), (best[0], 0))
    return out


def hd_cars():
    sheets = {n: Image.open(os.path.join(HD, n + '.jpg')) for n in ('cars-a', 'cars-b')}
    atlas = Image.new('RGBA', (8 * HD_CAR_W, 2 * HD_CAR_H), (0, 0, 0, 0))
    for i, name in enumerate(CAR_ORDER):
        sheet, col, rot = HD_CARS[name]
        s = sheets[sheet]
        cw = s.width // 8
        cell = s.crop((col * cw, 0, (col + 1) * cw, s.height))
        cell = cell.resize((cell.width // 2, cell.height // 2), Image.LANCZOS)
        spr = main_object(hd_cutout(cell))
        if rot:
            spr = spr.rotate(rot, expand=True)
        spr = hd_fit(spr, HD_CAR_W - 4, HD_CAR_H - 4)
        cx, cy = (i % 8) * HD_CAR_W, (i // 8) * HD_CAR_H
        atlas.alpha_composite(spr, (cx + (HD_CAR_W - spr.width) // 2, cy + (HD_CAR_H - spr.height) // 2))
        print('  hd car', name, spr.size)
    return atlas


def hd_ground():
    sheet = Image.open(os.path.join(HD, 'ground.jpg')).convert('RGB')
    T = 256
    atlas = Image.new('RGB', (4 * T, 4 * T))
    for i, name in enumerate(HD_GROUND_ORDER):
        r, c = i // 4, i % 4
        x0, x1 = HD_GROUND_COLS[c] + 24, HD_GROUND_COLS[c + 1] - 24
        y0, y1 = HD_GROUND_ROWS[r] + 24, HD_GROUND_ROWS[r + 1] - 24
        side = min(x1 - x0, y1 - y0)
        cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
        cell = sheet.crop((cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2)).resize((T, T), Image.LANCZOS)
        atlas.paste(make_seamless(cell), (c * T, r * T))
    return atlas


def hd_cell(s, k):
    cs = s.width // 4
    cell = s.crop(((k % 4) * cs + 6, (k // 4) * cs + 6, (k % 4 + 1) * cs - 6, (k // 4 + 1) * cs - 6))
    return cell.resize((cell.width // 2, cell.height // 2), Image.LANCZOS)


def hd_props():
    sheets = {n: Image.open(os.path.join(HD, n + '.jpg')) for n in ('props-a', 'props-b')}
    C = 128
    rows = (len(HD_PROPS) + 7) // 8
    atlas = Image.new('RGBA', (8 * C, rows * C), (0, 0, 0, 0))
    for i, (name, sheet, k) in enumerate(HD_PROPS):
        cut = hd_cutout(hd_cell(sheets[sheet], k), **(TIGHT if name in HD_TIGHT else {}))
        spr = hd_fit(cut, C - 4, C - 4)
        atlas.alpha_composite(spr, ((i % 8) * C + (C - spr.width) // 2, (i // 8) * C + (C - spr.height) // 2))
    side = Image.new('RGBA', (384, len(HD_SIDE) * 128), (0, 0, 0, 0))
    for i, (name, sheet, k) in enumerate(HD_SIDE):
        spr = hd_cutout(hd_cell(sheets[sheet], k), **TIGHT)
        spr = spr.crop(spr.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
        spr = spr.resize((380, max(8, min(124, round(spr.height * 380 / spr.width)))), Image.LANCZOS)
        side.alpha_composite(spr, (2, i * 128 + (128 - spr.height) // 2))
    return atlas, side


def main_hd():
    os.makedirs(OUT, exist_ok=True)
    print('hd cars'); cars = hd_cars()
    cars.save(os.path.join(OUT, 'cars-hd.png'), optimize=True)
    print('hd ground'); hd_ground().save(os.path.join(OUT, 'ground-hd.jpg'), quality=80, optimize=True, progressive=True)
    print('hd props'); props, side = hd_props()
    props.save(os.path.join(OUT, 'props-hd.webp'), quality=85, method=6)
    side.save(os.path.join(OUT, 'trackside-hd.webp'), quality=85, method=6)
    if DEBUG:
        os.makedirs(DEBUG, exist_ok=True)
        for n, im in (('cars', cars), ('props', props), ('side', side)):
            bg = Image.new('RGBA', im.size, (40, 120, 40, 255))
            bg.alpha_composite(im)
            bg.convert('RGB').save(os.path.join(DEBUG, 'hd-' + n + '.png'))
    total = 0
    for f in sorted(os.listdir(OUT)):
        sz = os.path.getsize(os.path.join(OUT, f))
        total += sz
        print(f, sz, 'bytes')
    print('total', total, 'bytes')


if __name__ == '__main__':
    sys.exit(main_hd() if 'hd' in sys.argv[1:] else main())
