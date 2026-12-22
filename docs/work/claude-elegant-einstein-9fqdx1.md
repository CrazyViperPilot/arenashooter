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

- Basis: `8b7f0e4` (`origin/main`) · Datum: 2026-12-22
- Status: in Arbeit

## Ziel
Die beiden bekannten Ursachen der verbleibenden Bot-Hänger beheben, ein Commit je Ursache: (C) ein abgelaufener Pfad wird bei gleichem Ziel nie neu geplant, (D) Walk-Links bemerken nicht, dass der Weg versperrt ist. Nicht dazu gehören: `sim/damage.ts`, Grafik, Levelgeometrie, Waffen und Balancewerte.

## Beanspruchte Dateien
- `src/ai/BotBrain.ts`, `src/ai/steering.ts` (geändert), Tests in `tests/ai/`
- `ARCHITECTURE.md` §8.5, `docs/HANDOFF.md` §4.1 (nur betroffene Zeilen)

## Änderungen an gemeinsam genutzten Dateien
Keine geplant.
