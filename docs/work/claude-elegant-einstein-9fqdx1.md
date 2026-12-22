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

- Basis: `8b7f0e4`, `origin/main` (`bce4c4e`) und `dc1d1e4` eingemergt · Datum: 2026-12-22
- Status: bereit zur Integration

## Ziel
Die beiden bekannten Ursachen der verbleibenden Bot-Hänger beheben, ein Commit je Ursache. Danach zusätzlich freigegeben: Pad-Korrektur und Umstellung des Balance-Tests auf mehrere Seeds. Nicht dazu gehören: `sim/damage.ts`, Grafik, Levelgeometrie, Waffen und Balancewerte.

## Beanspruchte Dateien
- `src/ai/BotBrain.ts`, `src/ai/steering.ts` (geändert), `tests/ai/repath.test.ts` (neu), `tests/balance/balance.test.ts` (geändert)
- `ARCHITECTURE.md` §8.5, `docs/HANDOFF.md` §2, §3, §4.1 (nur betroffene Zeilen)

## Änderungen an gemeinsam genutzten Dateien
Keine.

## Ergebnis und Hinweise für andere
**C, abgelaufener Pfad** (`18ea288`). Ein Ausweichsprung oder Treffer trägt den Bot über sein Item. Der Pfad galt als abgelaufen, das Ziel blieb gleich, und `setGoal` forderte nie einen neuen an. Jetzt zählt ein abgelaufener Pfad zu einem Item, das noch Ziel ist, nicht mehr als "wird verfolgt" (weiter begrenzt durch `PATH_RETRY`). Der Endanflug klappt auch von oben, sonst endete der erneuerte Pfad auf einer Kiste sofort wieder (foundry, Match-Seed 145).

**D, versperrter Walk-Link** (`4d19181`). Wer am Boden mehr als 0,6 m neben der Linie steht und keinen freien geraden Weg zum nächsten Knoten hat, plant neu, wie bei Drop-Links. Zusätzlich nimmt die Abkürzung (`trySkipAhead`) keine Linie mehr, deren Boden um mehr als eine Stufe ansteigt. In zwei Reactor-Fällen hatte sie den unbegehbaren Weg selbst erzeugt.

Nachtrag zu D (`06684d5`): Der neue Pfad kann mit demselben Link beginnen, dann drückte der Bot weiter gegen die Ecke (reactor, nightmare, Seed 1: 3,5 s, ohne D 1,0 s). Er geht jetzt so lange zum Anfang des Links zurück, außer dieser liegt mehr als eine Stufe höher. Ab derselben Stelle eingeschaltet: 0,3 s.

**Pad** (`5fda585`). Ein Drop-Link kann auf einem Jump-Pad enden, das den Bot vor der Landung wegschleudert. Er steuerte im Flug zurück auf das Pad, und neue Pfade gibt es erst am Boden. Jetzt fliegt er ohne Eingabe und plant nach der Landung neu. Der alte Code hatte das auch (3 von 192 Turnieren).

**Balance-Test** (`8d99ca7`). Seed 11 allein war Glückssache: Über die Seeds 1-16 riss der alte Code bei 6 Seeds eine der Grenzen, auf easy entscheiden rund 60 Abschüsse. Anteile, Items und Trefferquoten werden jetzt über die Seeds 11-13 gepoolt, Grenzen unverändert, Mindestmengen mit der Seed-Zahl skaliert, Stillstand weiter je Lauf. Items auf easy liegen über die Seeds 11-13 genau auf der Grenze (1,00 je Minute, Grenze 1), also ohne Reserve. Keine Verschlechterung: über die Seeds 1-16 sind es 1,17 statt vorher 1,08

Gegenproben im jeweiligen Originalmatch, bis zum Umschalten Zustand für Zustand gleich, nur für den betroffenen Bot umgeschaltet: spire Seeds 2, 20 und reactor 35 (C), reactor 2, 48, Match-Seed 143 und spire 8 (D), foundry Match-Seed 145 (Endanflug). In allen verschwindet der Hänger. Die Abkürzungsregel wirkt nur vor dem Hänger, die Erkennung auch danach.

## Prüfungen
Alles auf `210680b` (`origin/main` `dc1d1e4` eingemergt):
- `npm run typecheck`, `npm run build`, `npm run smoke`, `npm run smoke -- --firefight --perf`, `npm run test:lighting` → bestanden. Höchstwerte: 34 Draw Calls, 74.000 Dreiecke, 24 Programme, 29,8 MB Texturen.
- `npm test` → 867 bestanden, 9 übersprungen.
- Soak Seeds 1-48: 285 / 288, vor Auftrag 2 273 / 288.
- `BALANCE_SWEEP=1`, alt gegen neu: im Rauschen (Leiter gesamt 72 / 66 / 62 / 88 % statt 70 / 65 / 63 / 90 %).

## Offen
- Die drei roten Soak-Läufe: foundry Seeds 12 und 44, Bot wartet neben einem Item kurz vor dessen Rückkehr (`pace`) und läuft gegen ein Hindernis; spire Seed 33, Zielkampf (`hold`) auf engem Raum. Beides ist keine der behobenen Ursachen.
- Kurze Stillstände von 3 bis 3,5 s in Turnieren: *Walk*-Link, der auf einem Jump-Pad endet (easy spire, Seed 6); Bot auf einer Kiste direkt über dem Ziel seines Drop-Links (easy foundry, Seed 16).
- `sim/damage.ts`: Treffer unter 1 Schaden heilen Bots mit Rüstung (unverändert).
- Keine Prüfung auf einer Quest 3.
