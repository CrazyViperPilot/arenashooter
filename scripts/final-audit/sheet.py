"""Contact sheets of audit pictures: sheet.py <dir> <out prefix> <glob> [columns] [tile width]. With --diff=<other dir> a before / after / difference row per picture."""
import glob, os, sys
from PIL import Image, ImageChops, ImageDraw, ImageFont

args = [a for a in sys.argv[1:] if not a.startswith("--")]
diff = next((a[7:] for a in sys.argv if a.startswith("--diff=")), None)
src, out, pattern = args[:3]
cols = int(args[3]) if len(args) > 3 else 4
tw = int(args[4]) if len(args) > 4 else 480
files = sorted(glob.glob(os.path.join(src, pattern)))
if diff:
    cols = 3
tiles = []
for f in files:
    im = Image.open(f).convert("RGB")
    name = os.path.basename(f)[:-4]
    if diff:
        g = os.path.join(diff, os.path.basename(f))
        if not os.path.exists(g):
            continue
        jm = Image.open(g).convert("RGB")
        d = ImageChops.difference(im, jm).point(lambda v: min(255, v * 4))
        tiles += [(name + " A", im), (name + " B", jm), (name + " diff x4", d)]
    else:
        tiles.append((name, im))
th = round(tw * tiles[0][1].height / tiles[0][1].width) if tiles else 0
per = cols * max(1, 1500 // max(1, th))
font = ImageFont.load_default()
for s in range(0, len(tiles), per):
    part = tiles[s : s + per]
    rows = (len(part) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tw, rows * th))
    dr = ImageDraw.Draw(sheet)
    for i, (n, im) in enumerate(part):
        x, y = i % cols * tw, i // cols * th
        sheet.paste(im.resize((tw, th), Image.LANCZOS), (x, y))
        dr.rectangle((x, y, x + 7 * len(n) + 6, y + 14), fill=(0, 0, 0))
        dr.text((x + 3, y + 1), n, fill=(255, 255, 160), font=font)
    sheet.save(f"{out}-{s // per + 1}.jpg", quality=88)
    print(f"{out}-{s // per + 1}.jpg", len(part))
