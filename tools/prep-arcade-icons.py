"""Build the app icons from the original painting. Run with Pillow from the repo root."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

out = Path('icons')
source = Image.open(out / 'icon-512.png').convert('RGB')
# A small ink palette keeps the red car and the warm horizon legible at 32 px.
palette = Image.new('P', (1, 1))
inks = [
    '0b1021','151b31','202942','303a55','485378','697699','91a3bc','c5d6e5','fff9e6',
    '392031','621b2b','98202a','cc2429','eb352b','ff5443','ff8873','ffbba0',
    '472f38','694338','995338','c06d35','ed9235','ffb542','ffd469','ffe79b','fff2c7',
    '605665','88747a','b29d91','e5c798','608db1','96d6e3'
]
palette.putpalette(bytes.fromhex(''.join(inks + [inks[0]] * (256 - len(inks)))))
art = source.filter(ImageFilter.MedianFilter(5)).quantize(palette=palette, dither=Image.Dither.NONE).convert('RGB')
# A checked corner echoes the finish ribbon. Keep the car clear of the seam.
pen = ImageDraw.Draw(art)
for y in range(3):
    for x in range(5-y):
        pen.rectangle((x*32, y*32, x*32+31, y*32+31), '#' + inks[6 if (x+y)%2 else 1])
for size, name in [(512,'arcade-512'), (192,'arcade-192'), (180,'arcade-touch'), (32,'arcade-32')]:
    image = art.resize((size,size), Image.Resampling.LANCZOS)
    image.save(out / (name + '.png'), optimize=True)
