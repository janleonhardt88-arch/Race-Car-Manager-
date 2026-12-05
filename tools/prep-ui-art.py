"""Prepare web-sized menu art from the painted HD sources.

    python tools/prep-ui-art.py

Reads art/src/hd/*.jpg and writes art/ui/:
  garage.jpg              CAR/livery header backdrop
  era-0..5.jpg            class/era banners (eras.jpg is a 3x2 sheet)
  icon-<name>.png         4x4 UI icon sheet, grey background removed
  trophy-0..4.png         5 trophies, grey background removed
  sponsor-<slug>.jpg      4x4 sponsor logo sheet (opaque tiles), named after the sponsor
"""
import os
from collections import deque
from PIL import Image, ImageFilter, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art', 'src', 'hd')
SRC_HD2 = os.path.join(ROOT, 'art', 'src', 'hd2')
OUT = os.path.join(ROOT, 'art', 'ui')

# Individual scene overrides in art/src/hd2/ -> (output path relative to ROOT, (w, h), quality)
HD2_SCENES = {
    **{'era-%d' % i: (os.path.join('art', 'ui', 'era-%d.jpg' % i), (480, 402), 82) for i in range(6)},
    'garage': (os.path.join('art', 'ui', 'garage.jpg'), (720, 402), 82),
    'title-hd': (os.path.join('art', 'ui', 'title-hd.jpg'), (900, 502), 82),
    'intro-poster': (os.path.join('art', 'intro-poster.jpg'), (540, 960), 82),
}

# icons.jpg cells in reading order (row by row)
ICON_NAMES = ['hq', 'team', 'car', 'office', 'season', 'money', 'upgrade', 'gear',
              'warning', 'tyre', 'battery', 'shield', 'bolt', 'flag', 'star', 'calendar']


# sponsors.jpg cells in reading order (names as in js/data.js SPONSOR_NAMES)
SPONSOR_NAMES = ["Auntie Pat's Pies", 'Fizz Pop Soda', 'Sparkle Car Wash', 'Bubble Gum Co.',
                 'TurboCola', 'Gripmaster Tyres', 'Velocity Bank', 'Hyperlube Oil',
                 'Krono Watches', 'Bolt Couriers', 'Paragon Petrol', 'Nebula Noodles',
                 'Quantum Snacks', 'Galactic Bank', 'Plasma Pop', 'Meteor Mints']


def slug(name):
    # must match spSlug() in js/ui.js
    return ''.join(ch if ch.isalnum() else '-' for ch in name.lower()).strip('-').replace('--', '-')


def cells(img, cols, rows, inset=0.0):
    w, h = img.size
    cw, ch = w / cols, h / rows
    for r in range(rows):
        for c in range(cols):
            dx, dy = cw * inset, ch * inset
            yield img.crop((round(c * cw + dx), round(r * ch + dy), round((c + 1) * cw - dx), round((r + 1) * ch - dy)))


def remove_bg(img, tol=34):
    """Flood-fill the background from the cell border (colour close to the border median) and make it transparent."""
    img = img.convert('RGBA')
    w, h = img.size
    px = img.load()
    border = [px[x, 0] for x in range(w)] + [px[x, h - 1] for x in range(w)] + [px[0, y] for y in range(h)] + [px[w - 1, y] for y in range(h)]
    ref = tuple(sorted(p[i] for p in border)[len(border) // 2] for i in range(3))

    def close(p):
        return abs(p[0] - ref[0]) + abs(p[1] - ref[1]) + abs(p[2] - ref[2]) <= tol * 3

    mask = Image.new('L', (w, h), 255)
    mp = mask.load()
    seen = bytearray(w * h)
    q = deque()
    for x in range(w):
        q.append((x, 0)); q.append((x, h - 1))
    for y in range(h):
        q.append((0, y)); q.append((w - 1, y))
    while q:
        x, y = q.popleft()
        i = y * w + x
        if seen[i]:
            continue
        seen[i] = 1
        if not close(px[x, y]):
            continue
        mp[x, y] = 0
        if x > 0: q.append((x - 1, y))
        if x < w - 1: q.append((x + 1, y))
        if y > 0: q.append((x, y - 1))
        if y < h - 1: q.append((x, y + 1))
    # soften the cut edge a little
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    img.putalpha(mask)
    return img


def trim(img, pad=4):
    box = img.getchannel('A').point(lambda a: 255 if a > 24 else 0).getbbox()
    if not box:
        return img
    l, t, r, b = box
    return img.crop((max(0, l - pad), max(0, t - pad), min(img.width, r + pad), min(img.height, b + pad)))


def fit(img, size):
    img = img.copy()
    img.thumbnail((size, size), Image.LANCZOS)
    return img


def square(img, size):
    """Centre a trimmed sprite on a transparent square canvas."""
    img = fit(img, size)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(img, ((size - img.width) // 2, (size - img.height) // 2), img)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)

    def src(name):
        f = os.path.join(SRC, name + '.jpg')
        if not os.path.exists(f):
            print('missing', f)
            return None
        return Image.open(f).convert('RGB')

    g = src('garage')
    if g:
        g.thumbnail((720, 720), Image.LANCZOS)
        g.save(os.path.join(OUT, 'garage.jpg'), quality=78, optimize=True, progressive=True)

    eras = src('eras')
    if eras:
        for i, c in enumerate(cells(eras, 3, 2, 0.012)):
            c.thumbnail((480, 480), Image.LANCZOS)
            c.save(os.path.join(OUT, 'era-%d.jpg' % i), quality=76, optimize=True, progressive=True)

    icons = src('icons')
    if icons:
        for name, c in zip(ICON_NAMES, cells(icons, 4, 4, 0.05)):
            square(trim(remove_bg(c, 16 if name == 'battery' else 30)), 96).save(os.path.join(OUT, 'icon-%s.png' % name), optimize=True)

    tro = src('trophies')
    if tro:
        # trophies are not evenly spaced: bronze, silver, gold, grand, cosmic
        xs = [0, 626, 1121, 1631, 2126, tro.width]
        sx = tro.width / 2752.0
        for i in range(5):
            c = tro.crop((round(xs[i] * sx) if i else 0, 0, round(xs[i + 1] * sx) if i < 4 else tro.width, tro.height))
            fit(trim(remove_bg(c)), 160).save(os.path.join(OUT, 'trophy-%d.png' % i), optimize=True)

    sp = src('sponsors')
    if sp:
        for name, c in zip(SPONSOR_NAMES, cells(sp, 4, 4, 0.02)):
            c.thumbnail((112, 112), Image.LANCZOS)
            c.save(os.path.join(OUT, 'sponsor-%s.jpg' % slug(name)), quality=80, optimize=True)

    for name, (rel_out, size, q) in HD2_SCENES.items():
        f = os.path.join(SRC_HD2, name + '.jpg')
        if not os.path.exists(f):
            continue
        im = ImageOps.fit(Image.open(f).convert('RGB'), size, Image.LANCZOS)
        dst = os.path.join(ROOT, rel_out)
        im.save(dst, 'JPEG', quality=q, optimize=True, progressive=True)
        print('hd2 -> %s: %dx%d, %.1f KB' % (rel_out, im.width, im.height, os.path.getsize(dst) / 1024))

    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print('art/ui: %d files, %.0f KB' % (len(os.listdir(OUT)), total / 1024))


if __name__ == '__main__':
    main()
