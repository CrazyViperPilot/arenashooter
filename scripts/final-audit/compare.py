"""Compares two capture folders picture by picture: share of pixels that differ visibly, and a contact sheet of the biggest changes.
   python3 scripts/final-audit/compare.py <before dir> <after dir> <out.jpg> [rows] [name filter]"""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw

before, after, out = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
rows = int(sys.argv[4]) if len(sys.argv) > 4 else 10
want = sys.argv[5] if len(sys.argv) > 5 else ''
found = []
for a in sorted(after.glob('*.jpg')):
    b = before / a.name
    if want not in a.name or not b.exists():
        continue
    d = ImageChops.difference(Image.open(b).convert('RGB'), Image.open(a).convert('RGB')).convert('L').point(lambda v: 255 if v > 24 else 0)
    share = d.histogram()[255] / (d.width * d.height)
    # Where most of it sits: the densest cell of a coarse grid.
    small = d.resize((16, 9), Image.BOX)
    cell = max(range(144), key=lambda i: small.getpixel((i % 16, i // 16)))
    found.append((share, a.name, cell % 16, cell // 16))
found.sort(reverse=True)
total = sum(f[0] for f in found) / max(1, len(found))
print(f'{len(found)} pictures, mean {100 * total:.2f} % of pixels changed, {sum(f[0] < 0.001 for f in found)} below 0.1 %')
W, H = 640, 360
sheet = Image.new('RGB', (W * 3, H * min(rows, len(found))))
for r, (share, name, cx, cy) in enumerate(found[:rows]):
    b, a = Image.open(before / name).convert('RGB'), Image.open(after / name).convert('RGB')
    print(f'{100 * share:6.2f} %  {name}')
    w, h = b.width // 3, b.height // 3
    x = min(max(0, int((cx + 0.5) * b.width / 16 - w / 2)), b.width - w)
    y = min(max(0, int((cy + 0.5) * b.height / 9 - h / 2)), b.height - h)
    full = a.resize((W, H), Image.LANCZOS)
    ImageDraw.Draw(full).rectangle([x * W / b.width, y * H / b.height, (x + w) * W / b.width, (y + h) * H / b.height], outline='red', width=2)
    ImageDraw.Draw(full).text((6, 6), f'{name[:-4]} {100 * share:.1f}%', fill='yellow')
    sheet.paste(full, (0, r * H))
    for i, im in enumerate((b, a)):
        t = im.crop((x, y, x + w, y + h)).resize((W, H), Image.LANCZOS)
        ImageDraw.Draw(t).text((6, 6), ('before', 'after')[i], fill='yellow')
        sheet.paste(t, (W * (i + 1), r * H))
sheet.save(out, quality=88)
