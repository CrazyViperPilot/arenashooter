# Two pinned bots: retreat shuttle and drop link beside a parapet

- Branch: `claude/elegant-einstein-9fqdx1` · Basis: `002f913`, `origin/main` (`3bca399`) eingemergt · Datum: 2026-12-22
- Status: integriert (`8b7f0e4` in `main`); zweiter Auftrag auf demselben Branch unten: in Arbeit

## Ziel
Zwei unabhängige Bot-Hänger beheben (spire Seed 6, foundry Seed 4 Kettenlauf), ein Commit je Fehler. Nicht dazu gehören: weitere Hänger, Grafik, Levelgeometrie, Waffen und Balancewerte.

Diese Notiz entstand erst zur Abgabe: `AGENTS.md` kam während der Arbeit auf `main`.

## Beanspruchte Dateien
- `src/ai/BotBrain.ts`, `src/ai/steering.ts` (geändert)
- `tests/ai/retreat.test.ts` (neu), `tests/ai/steering.test.ts` (geändert)
- `ARCHITECTURE.md` §8.4 / §8.5, `docs/HANDOFF.md`, `docs/INTEGRATION_NOTES.md` (vom Auftrag verlangt)

## Änderungen an gemeinsam genutzten Dateien
Keine.

## Ergebnis und Hinweise für andere
Ursachen, Änderungen, Gegenproben, Soak- und Balancevergleich sowie die offenen Fälle: `docs/INTEGRATION_NOTES.md`, "Two pinned bots".

## Prüfungen
Nach dem Merge von `3bca399` (ändert weder `src/` noch `tests/`):
- `npm run typecheck`, `npm test` (818 bestanden, 9 übersprungen), `npm run build`, `npm run smoke` → bestanden.

Auf `22a5a58` (gleicher Code):
- Beide Reproduktionsläufe → bestanden; auf `002f913` rot.
- Soak Seeds 1-48, alt gegen neu: 273 / 288 gegen 273 / 288 Läufe sauber.
- `BALANCE_SWEEP=1`, alt gegen neu: im Rauschen.

## Offen
- Ältere Hängertypen (abgelaufener Pfad bei gleichem Ziel; versperrter Walk-Link) samt Nebenwirkung von Fix A, siehe INTEGRATION_NOTES.
- `sim/damage.ts`: Treffer unter 1 Schaden heilen Bots mit Rüstung.
- Keine Prüfung auf einer Quest 3.

---

# Auftrag 2: Abgelaufener Pfad und versperrter Walk-Link

- Basis: `8b7f0e4`, `origin/main` (`bce4c4e`) eingemergt · Datum: 2026-12-22
- Status: Fixes fertig, **noch nicht integrieren**: ein Test ist rot (siehe Offen)

## Ziel
Die beiden bekannten Ursachen der verbleibenden Bot-Hänger beheben, ein Commit je Ursache. Nicht dazu gehören: `sim/damage.ts`, Grafik, Levelgeometrie, Waffen und Balancewerte.

## Beanspruchte Dateien
- `src/ai/BotBrain.ts`, `src/ai/steering.ts` (geändert), `tests/ai/repath.test.ts` (neu)
- `ARCHITECTURE.md` §8.5, `docs/HANDOFF.md` §2, §3, §4.1 (nur betroffene Zeilen)

## Änderungen an gemeinsam genutzten Dateien
Keine.

## Ergebnis und Hinweise für andere
**C, abgelaufener Pfad** (`18ea288`). Ein Ausweichsprung oder Treffer trägt den Bot über sein Item. Der Pfad galt als abgelaufen, das Ziel blieb gleich, und `setGoal` forderte nie einen neuen an. Jetzt zählt ein abgelaufener Pfad zu einem Item, das noch Ziel ist, nicht mehr als "wird verfolgt" (weiter begrenzt durch `PATH_RETRY`). Der Endanflug klappt auch von oben, sonst endete der erneuerte Pfad auf einer Kiste sofort wieder (foundry, Match-Seed 145).

**D, versperrter Walk-Link** (`4d19181`). Wer am Boden mehr als 0,6 m neben der Linie steht und keinen freien geraden Weg zum nächsten Knoten hat, plant neu, wie bei Drop-Links. Zusätzlich nimmt die Abkürzung (`trySkipAhead`) keine Linie mehr, deren Boden um mehr als eine Stufe ansteigt. In zwei Reactor-Fällen hatte sie den unbegehbaren Weg selbst erzeugt.

Gegenproben im jeweiligen Originalmatch, bis zum Umschalten Zustand für Zustand gleich, nur für den betroffenen Bot umgeschaltet: spire Seeds 2, 20 und reactor 35 (C), reactor 2, 48, Match-Seed 143 und spire 8 (D), foundry Match-Seed 145 (Endanflug). In allen verschwindet der Hänger. Die Abkürzungsregel wirkt nur vor dem Hänger, die Erkennung auch danach.

## Prüfungen
Nach dem Merge (`fc4e294`):
- `npm run typecheck`, `npm run build`, `npm run smoke`, `npm run smoke -- --firefight --perf`, `npm run test:lighting` → bestanden. Höchstwerte: 34 Draw Calls, 74.000 Dreiecke, 24 Programme, 29,8 MB Texturen.
- `npm test` → 852 bestanden, 9 übersprungen, **1 rot** (siehe Offen).
- Soak Seeds 1-6 → 36 / 36.

Vor dem Merge, gleicher Bot-Code:
- Soak Seeds 1-48: 286 / 288, vorher 273 / 288.
- `BALANCE_SWEEP=1`, alt gegen neu: im Rauschen (Leiter gesamt 72 / 66 / 62 / 88 % statt 70 / 65 / 63 / 90 %).

## Offen
- **Roter Test:** `balance.test.ts` "bots are not stuck", easy foundry 3,15 s bei Grenze 3 s. Ursache ist ein dritter, älterer Mechanismus: Ein Drop-Link endet auf einem Jump-Pad, das den Bot vor der Landung wegschleudert. Er steuert im Flug zurück auf das Pad, und neue Pfade gibt es erst am Boden. Der alte Code reißt die Grenze ebenso (3 von 192 Turnieren, neu 1 von 192). Ein Fix ist erprobt, aber nicht enthalten: im Drop-Link nach dem Pad-Abwurf wie bei Pad-Links ohne Eingabe fliegen und nach der Landung neu planen.
- **Einzel-Seed-Test:** Mit diesem Pad-Fix ist die Stillstandsgrenze grün, dafür reißt bei Seed 11 der Raketenanteil auf easy (48 % von 61 Abschüssen, Grenze 45 %). Über die Seeds 1-16 reißt der alte Code eine der Grenzen (Stillstand, Waffenanteile, Items) bei 6 Seeds, C+D bei 6, mit Pad-Fix bei 5. Gepoolt liegt der Raketenanteil auf easy bei 31 % (alt) und 34 %.
- spire Seeds 22 und 37: Bot im Zielkampf (`hold`), Gegner sichtbar, strafet gut 4,5 s innerhalb von 1 m. Keine der beiden Ursachen.
- `sim/damage.ts`: Treffer unter 1 Schaden heilen Bots mit Rüstung (unverändert).
- Keine Prüfung auf einer Quest 3.
