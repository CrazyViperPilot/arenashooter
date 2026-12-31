"""Builds docs/final-graphics-audit/gallery.html and its pictures from the capture folders (capture.mjs, both checkouts).
   python3 scripts/final-audit/gallery.py [test-results/final-audit] [docs/final-graphics-audit]"""
import json, sys
from pathlib import Path
from PIL import Image

src = Path(sys.argv[1] if len(sys.argv) > 1 else 'test-results/final-audit')
out = Path(sys.argv[2] if len(sys.argv) > 2 else 'docs/final-graphics-audit')
ARENAS = {'foundry': 'SLAGWORKS', 'reactor': 'CRYO REACTOR', 'spire': 'VOID SPIRE', 'temple': 'GALE TEMPLE', 'district': 'RAIN DISTRICT', 'archive': 'SUNKEN ARCHIVE', 'caravan': 'LAST CARAVAN', 'caldera': 'DEEP CALDERA', 'meridian': 'FROST MERIDIAN', 'canyon': 'CONDOR CANYON', 'academy': 'SPELLWICK HALL'}
# Same moments in every arena; a picture that shows a fix is added by name.
VIEWS = [('spawn-01', 'Spawn 1'), ('spawn-03', 'Spawn 3'), ('centre-E', 'Zentrum'), ('platform-1', 'Plattform'), ('under-1', 'Unter Brücken'), ('flight-1', 'Jump-Pad-Flug'),
         ('bots-near', 'Bots nah'), ('bots-far', 'Bots fern'), ('weapon-rocket-fire', 'Hammerhead feuert'), ('critical', 'Kritische Gesundheit'), ('effects-all', 'Alle Effekte')]
FIXES = [('foundry', 'platform-3', 'Sockel auf Treppe'), ('temple', 'platform-3', 'Flimmerndes Mauerwerk'), ('reactor', 'flight-1', 'Sockel auf Rampen'),
         ('district', 'spawn-04', 'Pfütze über Markierung'), ('caravan', 'platform-3', 'Deckfläche am Rumpf'), ('caravan', 'centre-E', 'Deckfläche am Rumpf')]
WEAPONS = [('foundry', 'pulse', 'Pulse'), ('reactor', 'shotgun', 'Breacher'), ('spire', 'plasma', 'Plasma'), ('temple', 'rocket', 'Hammerhead'), ('caravan', 'rail', 'Lancer')]
img = out / 'img'
img.mkdir(parents=True, exist_ok=True)
for old in img.glob('*.jpg'):
    old.unlink()
items = []

def put(folder: str, name: str, side: str) -> str:
    target = img / f'{name}-{side}.jpg'
    if not target.exists():
        Image.open(src / folder / f'{name}.jpg').convert('RGB').resize((960, 540), Image.LANCZOS).save(target, quality=70, optimize=True, progressive=True)
    return f'img/{target.name}'

def add(arena: str, quality: str, view: str, label: str, kind: str) -> None:
    b, a = ('base', 'after') if quality == 'balanced' else ('base2', 'after2')
    name = f'{arena}-{quality}-{view}'
    if any(i['id'] == name for i in items):
        return
    if (src / b / f'{name}.jpg').exists() and (src / a / f'{name}.jpg').exists():
        items.append({'id': name, 'arena': arena, 'profile': quality, 'kind': kind, 'label': label, 'before': put(b, name, 'before'), 'after': put(a, name, 'after')})
    else:
        print('missing', name)

for a, v, l in FIXES:
    add(a, 'balanced', v, l, 'Behoben')
for a in ARENAS:
    for v, l in VIEWS:
        add(a, 'balanced', v, l, 'Kampf' if v in ('bots-near', 'bots-far', 'weapon-rocket-fire', 'critical', 'effects-all') else 'Arena')
for a, w, l in WEAPONS:
    add(a, 'balanced', f'weapon-{w}', l, 'Waffen')
for a in ARENAS:
    for q in ('performance', 'quality'):
        add(a, q, 'centre-N', 'Zentrum', 'Arena')
        add(a, q, 'bots-near', 'Bots nah', 'Kampf')
html = (Path(__file__).parent / 'gallery.html').read_text()
(out / 'gallery.html').write_text(html.replace('/*DATA*/', json.dumps({'arenas': ARENAS, 'items': items}, ensure_ascii=False, separators=(',', ':'))))
print(len(items), 'pairs', round(sum(p.stat().st_size for p in img.glob('*.jpg')) / 1e6, 1), 'MB')
