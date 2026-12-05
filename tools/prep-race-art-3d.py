#!/usr/bin/env python
"""Art for the 3D race camera: cuts the painted sheets in art/src/hd2/ into
transparent atlases in art/race/.   Usage:  python tools/prep-race-art-3d.py
Needs only Pillow (reuses hd_cutout / main_object from prep-race-art.py).

Outputs (js/sprites.js must agree with the orders and cell sizes below):

  cars-side-hd.webp  8 cols x 2 rows of SIDE_W x SIDE_H cells, every vehicle seen from
                     its LEFT side facing RIGHT, order = CAR_ORDER, standing on the
                     bottom of the cell (magenta body / green accents kept for recolouring).
  cars-rear-hd.webp  8 cols x 2 rows of REAR_W x REAR_H cells, seen from behind, same order.
  cars-front-hd.webp 8 cols x 2 rows of REAR_W x REAR_H cells, seen from the front, same order.
  scenery-hd.webp    upright (front elevation) trackside objects, ground at the bottom
                     of each cell. Cells are 1 or 2 units wide (UNIT x UNIT_H px) and
                     packed row by row into rows of 8 units = SCENERY order.
  sky-hd.jpg         three horizon strips stacked (SKY_W x SKY_H each): day, dusk/night, space.

Source sheets (grey #808080 background):
  cars-side-a.jpg / -b.jpg, cars-rear-a.jpg / -b.jpg, cars-front-a.jpg / -b.jpg  4x2 grids,
      a: soapbox kart superkart bike | formula touring rally gt
      b: proto apex eformula hover | antigrav orbital ultimate (spare pod, unused)
  scenery-upright-a.jpg / -b.jpg  4x4 grids (see SCENERY), sky-panorama.jpg three strips in a grey frame.
"""
import importlib.util
import os
import sys
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'art', 'src', 'hd2')
OUT = os.path.join(ROOT, 'art', 'race')
DEBUG = os.environ.get('RCM_DEBUG')

_spec = importlib.util.spec_from_file_location('prep', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'prep-race-art.py'))
prep = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(prep)
hd_cutout, main_object, CAR_ORDER = prep.hd_cutout, prep.main_object, prep.CAR_ORDER

SIDE_W, SIDE_H = 200, 96
REAR_W, REAR_H = 120, 104
UNIT, UNIT_H, ROW_UNITS = 224, 256, 8
SKY_W, SKY_H = 1600, 256

# name: (sheet letter, cell index 0..15, units wide). Order = js/sprites.js SCENERY_HD.order.
SCENERY = [
    ('tree', 'a', 0, 1), ('pine', 'a', 1, 1), ('bush', 'a', 2, 1), ('house', 'a', 3, 1),
    ('house2', 'a', 4, 1), ('stand', 'a', 5, 2), ('pits', 'a', 6, 2), ('gantry', 'a', 7, 2),
    ('tyres', 'a', 8, 1), ('hay', 'a', 9, 1), ('lamp', 'a', 10, 1), ('palm', 'a', 11, 1),
    ('cactus', 'a', 12, 1), ('snowpine', 'a', 13, 1), ('tent', 'a', 14, 1), ('board', 'a', 15, 1),
    ('office', 'b', 0, 1), ('skyscraper', 'b', 1, 1), ('neonpink', 'b', 2, 1), ('neoncyan', 'b', 3, 1),
    ('holo', 'b', 4, 1), ('station', 'b', 5, 1), ('radar', 'b', 6, 1), ('rocks', 'b', 7, 1),
    ('asteroid', 'b', 8, 1), ('moon', 'b', 9, 1), ('beacon', 'b', 10, 1), ('crowd', 'b', 11, 1),
    ('marshal', 'b', 12, 1), ('camera', 'b', 13, 1), ('portal', 'b', 14, 1), ('ramp', 'b', 15, 1),
]
# Mostly grey objects: only remove the flat background (looser chroma, tight brightness).
TIGHT = {'stand', 'pits', 'gantry', 'board', 'office', 'station', 'radar', 'rocks', 'asteroid', 'moon',
         'crowd', 'camera', 'portal', 'ramp', 'lamp', 'tyres', 'skyscraper', 'neonpink', 'neoncyan', 'house2', 'beacon', 'holo'}
TIGHT_ARGS = {'chroma': 10, 'lo': 118, 'hi': 140}
# Objects with background showing through closed gaps (between gantry legs, under boards).
HOLES = {'gantry', 'board', 'holo', 'camera', 'radar', 'station', 'crowd', 'lamp'}


def punch_holes(spr, tol=9):
    """Clear enclosed background pixels (flat grey) that the edge flood fill cannot reach."""
    px = spr.load()
    for y in range(spr.height):
        for x in range(spr.width):
            r, g, b, a = px[x, y]
            if a and max(abs(r - 128), abs(g - 128), abs(b - 128)) <= tol:
                px[x, y] = (r, g, b, 0)
    return spr


def see_through(spr):
    """Tunnel portal: make the dark opening half transparent so cars inside stay visible."""
    bb = bbox(spr)
    px = spr.load()
    x0, y0, x1, y1 = bb
    for y in range(y0 + (y1 - y0) // 5, y1):
        for x in range(x0 + (x1 - x0) // 6, x1 - (x1 - x0) // 6):
            r, g, b, a = px[x, y]
            lum = (r + g + b) / 3
            if a and lum < 70:
                px[x, y] = (r, g, b, int(min(a, 60 + lum * 1.6)))
    return spr


def cell(img, cols, rows, k, inset):
    cw, ch = img.width / cols, img.height / rows
    c, r = k % cols, k // cols
    return img.crop((int(c * cw + inset), int(r * ch + inset), int((c + 1) * cw - inset), int((r + 1) * ch - inset)))


def bbox(spr, thr=40):
    return spr.getchannel('A').point(lambda v: 255 if v > thr else 0).getbbox()


def fit_bottom(spr, w, h, pad=2):
    """Trim, scale to fit (w-2pad) x (h-2pad), place centred horizontally on the cell bottom."""
    spr = spr.crop(bbox(spr))
    k = min((w - 2 * pad) / spr.width, (h - 2 * pad) / spr.height)
    spr = spr.resize((max(1, round(spr.width * k)), max(1, round(spr.height * k))), Image.LANCZOS)
    out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    out.alpha_composite(spr, ((w - spr.width) // 2, h - pad - spr.height))
    return out


# Vehicles whose front view has enclosed flat-grey background openings (roll cage, wishbones, drive ring).
FRONT_HOLES = {'superkart', 'formula', 'proto', 'apex', 'eformula', 'ultimate'}


def split_row_runs(img, row, n_expected):
    """Find the x-bounds of each vehicle in a 2-row sheet by scanning empty background gaps."""
    w, h = img.size
    y0, y1 = row * (h // 2), (row + 1) * (h // 2)
    bg = img.getpixel((5, 5))
    px = img.load()
    cols = []
    for x in range(w):
        nonbg = False
        for y in range(y0 + 8, y1 - 8, 3):
            p = px[x, y]
            if max(abs(p[0] - bg[0]), abs(p[1] - bg[1]), abs(p[2] - bg[2])) > 14:
                nonbg = True
                break
        cols.append(nonbg)
    runs, s = [], None
    for x, v in enumerate(cols + [False]):
        if v and s is None:
            s = x
        elif not v and s is not None:
            if x - s > 40:
                runs.append((s, x))
            s = None
    assert len(runs) >= n_expected, (row, runs)
    out = []
    for x0, x1 in runs[:n_expected]:
        out.append(img.crop((max(0, x0 - 6), y0, min(w, x1 + 6), y1)))
    return out


def punch_bg_holes(spr, bg, tol=7, min_area=20):
    """Clear enclosed flat-background regions (e.g. inside roll cages / drive rings)
    without touching shaded grey metal tubes or tyres."""
    w, h = spr.size
    px = spr.load()
    visited = [[False] * w for _ in range(h)]
    br, bg0, bb = bg
    for y in range(h):
        for x in range(w):
            if visited[y][x]:
                continue
            r, g, b, a = px[x, y]
            if a > 0 and max(abs(r - br), abs(g - bg0), abs(b - bb)) <= tol:
                comp = []
                st = [(x, y)]
                visited[y][x] = True
                while st:
                    cx, cy = st.pop()
                    comp.append((cx, cy))
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                            nr, ng, nb, na = px[nx, ny]
                            if na > 0 and max(abs(nr - br), abs(ng - bg0), abs(nb - bb)) <= tol:
                                visited[ny][nx] = True
                                st.append((nx, ny))
                if len(comp) >= min_area:
                    for cx, cy in comp:
                        px[cx, cy] = (0, 0, 0, 0)
                    # Clean 1px grey anti-aliased fringe immediately bordering the cleared hole
                    for cx, cy in comp:
                        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                            if 0 <= nx < w and 0 <= ny < h:
                                nr, ng, nb, na = px[nx, ny]
                                if na > 0 and max(nr, ng, nb) - min(nr, ng, nb) <= 14 and 95 <= (nr + ng + nb) / 3 <= 155:
                                    px[nx, ny] = (nr, ng, nb, 0)
    return spr


def cars(kind, cw, chh):
    atlas = Image.new('RGBA', (8 * cw, 2 * chh), (0, 0, 0, 0))
    sheets = {s: Image.open(os.path.join(SRC, 'cars-%s-%s.jpg' % (kind, s))).convert('RGB') for s in 'ab'}
    front_crops = None
    if kind == 'front':
        front_crops = (
            split_row_runs(sheets['a'], 0, 4) + split_row_runs(sheets['a'], 1, 4) +
            split_row_runs(sheets['b'], 0, 4) + split_row_runs(sheets['b'], 1, 3)
        )
    for i, name in enumerate(CAR_ORDER):
        s = sheets['a' if i < 8 else 'b']
        if kind == 'front':
            bg = s.getpixel((5, 5))
            c = front_crops[i]
            # Pad with bg so border flood-fill reaches all around even when a car sits near the sheet edge.
            padded = Image.new('RGB', (c.width + 16, c.height + 16), bg)
            padded.paste(c, (8, 8))
            c = padded.resize((padded.width // 2, padded.height // 2), Image.LANCZOS)
            spr = hd_cutout(c, chroma=12, lo=bg[0] - 18, hi=bg[0] + 18)
            if name in FRONT_HOLES:
                spr = punch_bg_holes(spr, bg, tol=8, min_area=18)
        else:
            k = i if i < 8 else i - 8
            # Sheet a (side) has thin divider lines between the cells: stay well inside them.
            c = cell(s, 4, 2, k, 16)
            c = c.resize((c.width // 2, c.height // 2), Image.LANCZOS)
            spr = main_object(hd_cutout(c))
        atlas.alpha_composite(fit_bottom(spr, cw, chh), ((i % 8) * cw, (i // 8) * chh))
        print('  %s %s %s' % (kind, name, spr.crop(bbox(spr)).size))
    return atlas


def scenery():
    sheets = {s: Image.open(os.path.join(SRC, 'scenery-upright-%s.jpg' % s)).convert('RGB') for s in 'ab'}
    pos, x, y = [], 0, 0
    for name, sh, k, span in SCENERY:
        if x + span > ROW_UNITS:
            x, y = 0, y + 1
        pos.append((x, y))
        x += span
    atlas = Image.new('RGBA', (ROW_UNITS * UNIT, (y + 1) * UNIT_H), (0, 0, 0, 0))
    for (name, sh, k, span), (ux, uy) in zip(SCENERY, pos):
        c = cell(sheets[sh], 4, 4, k, 6)
        c = c.resize((c.width * 3 // 4, c.height * 3 // 4), Image.LANCZOS)
        spr = hd_cutout(c, **(TIGHT_ARGS if name in TIGHT else {}))
        if name in HOLES:
            spr = punch_holes(spr)
        if name == 'portal':
            spr = see_through(spr)
        atlas.alpha_composite(fit_bottom(spr, span * UNIT, UNIT_H), (ux * UNIT, uy * UNIT_H))
        print('  scenery', name, spr.crop(bbox(spr)).size)
    return atlas


def sky():
    img = Image.open(os.path.join(SRC, 'sky-panorama.jpg')).convert('RGB')
    w, h = img.size
    px = img.load()
    # Strip rows: rows whose centre pixel differs from the grey frame.
    def grey(p):
        return max(abs(p[0] - 128), abs(p[1] - 128), abs(p[2] - 128)) < 12
    rows = [not grey(px[w // 2, y]) and not grey(px[w // 3, y]) for y in range(h)]
    runs, s = [], None
    for y, v in enumerate(rows + [False]):
        if v and s is None:
            s = y
        if not v and s is not None:
            if y - s > 100:
                runs.append((s, y))
            s = None
    cols = [not grey(px[x, (runs[0][0] + runs[0][1]) // 2]) for x in range(w)]
    x0 = cols.index(True)
    x1 = w - cols[::-1].index(True)
    assert len(runs) == 3, runs
    out = Image.new('RGB', (SKY_W, SKY_H * 3))
    for i, (y0, y1) in enumerate(runs):
        strip = img.crop((x0 + 6, y0 + 6, x1 - 6, y1 - 6)).resize((SKY_W, SKY_H), Image.LANCZOS)
        out.paste(strip, (0, i * SKY_H))
        print('  sky strip', i, (x0, y0, x1, y1))
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    only = set(sys.argv[1:])
    built = []
    debug_items = []
    if not only or 'side' in only:
        print('side'); side = cars('side', SIDE_W, SIDE_H)
        side.save(os.path.join(OUT, 'cars-side-hd.webp'), quality=90, method=6)
        built.append('cars-side-hd.webp'); debug_items.append(('side', side))
    if not only or 'rear' in only:
        print('rear'); rear = cars('rear', REAR_W, REAR_H)
        rear.save(os.path.join(OUT, 'cars-rear-hd.webp'), quality=90, method=6)
        built.append('cars-rear-hd.webp'); debug_items.append(('rear', rear))
    if (not only and os.path.exists(os.path.join(SRC, 'cars-front-a.jpg'))) or 'front' in only:
        print('front'); front = cars('front', REAR_W, REAR_H)
        front.save(os.path.join(OUT, 'cars-front-hd.webp'), quality=90, method=6)
        built.append('cars-front-hd.webp'); debug_items.append(('front', front))
    if not only or 'scenery' in only:
        print('scenery'); sc = scenery()
        sc.save(os.path.join(OUT, 'scenery-hd.webp'), quality=84, method=6)
        built.append('scenery-hd.webp'); debug_items.append(('scenery', sc))
    if not only or 'sky' in only:
        print('sky'); sk = sky()
        sk.save(os.path.join(OUT, 'sky-hd.jpg'), quality=82, optimize=True, progressive=True)
        built.append('sky-hd.jpg')
    if DEBUG:
        os.makedirs(DEBUG, exist_ok=True)
        for n, im in debug_items:
            bg = Image.new('RGBA', im.size, (40, 120, 40, 255))
            bg.alpha_composite(im)
            bg.convert('RGB').save(os.path.join(DEBUG, '3d-' + n + '.png'))
    total = 0
    for f in built:
        sz = os.path.getsize(os.path.join(OUT, f))
        total += sz
        print(f, sz, 'bytes')
    print('added total', total, 'bytes')


if __name__ == '__main__':
    main()
