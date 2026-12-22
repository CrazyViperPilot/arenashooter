# Grafikpaket 8 · Combat Visual Effects

- Branch: `claude/festive-faraday-ewz8p0` · Basis: `002f913`, danach `3bca399` gemergt · Datum: 2026-12-22
- Status: bereit zur Integration

## Ziel
Mündungsfeuer, Projektile, Explosionen und Treffer überarbeiten und den weißen Blitz des Raketenwerfers beheben. Nicht dazu gehören Schaden, Projektiltempo, Trefferregeln, KI und Balance.

Die Notiz entstand nachträglich: `AGENTS.md` kam erst nach Beginn der Arbeit in `main`.

## Beanspruchte Dateien
- `src/render/effects/*` (geändert, neu: `axial.ts`, `impactMaterial.ts`)
- `src/render/{ProjectileViews,BotViews,Reticle,botArmor}.ts`, `src/render/viewmodels/Viewmodel.ts` (geändert)
- `tests/render/combatFx.test.ts` (neu), `tests/render/effects.test.ts` (Kachelgröße aus der Atlasgröße)
- `scripts/combat-fx.mjs`, `scripts/combat-fx-gallery.mjs`, `docs/combat-fx/` (neu)

## Änderungen an gemeinsam genutzten Dateien
- `src/app/GameSession.ts`: Mündungsquellen für Spieler und Bots, `fx.sync` läuft jetzt nach `botViews.update` und `viewmodel.update`.
- `src/debug/debugHook.ts`: zusätzlich `poseHand`.
- `package.json`: Skript `screenshots:combat`.

## Ergebnis und Hinweise für andere
- `fx.sync` muss nach Viewmodel und Bots laufen, weil Effekte an der gezeichneten Mündung nach dem Rückstoß hängen.
- Ereignisse werden nach `world.step()` verarbeitet, die Rüstung ist dann schon verringert. `FxDirector.armorBefore` hält den Wert des letzten Bildes.
- `BotViews` lässt das Attribut `response` bei 0..1. Wie hell das wirkt, entscheiden der Shader in `botArmor.ts` sowie `HIT_FLASH_GAIN` und `HIT_FLASH_WHITE`.
- Der Kachelindex im Effekt-Atlas ist interpoliert und muss im Shader gerundet werden (`atlasUv`).
- `__game.poseHand('left' | 'right' | null, aimAt?)` zeigt die Waffe am Desktop in VR-Größe an einer Handposition. Das ersetzt keinen Headset-Test.
- `scripts/combat-fx.mjs` läuft auch in älteren Checkouts. Mit `--diag` misst es je Effektgruppe, wie viel vom Gegner verdeckt wird.
- Budgets: keine neuen Shaderprogramme oder Zeichenaufrufe, 1,1 MB mehr Texturdaten.

## Prüfungen
Siehe [Bericht](../combat-fx/README.md#tests), nach dem Merge von `3bca399` wiederholt.

## Offen
Quest 3: Helligkeit, nahe Explosionen, beide Hände in Stereo, 72 Hz und 90 Hz mit sieben Bots.
