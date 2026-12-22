# Arbeitsnotizen

Eine Datei pro Branch, damit parallele Agents sehen, wer woran arbeitet, und nicht alle in dieselbe Doku schreiben. Regeln: [AGENTS.md §3](../../AGENTS.md#3-parallele-arbeit-mehrerer-agents).

- Dateiname: Branch-Name, `/` durch `-` ersetzt, z. B. `feature-new-hud.md`.
- **Vor** der ersten Codeänderung committen und pushen. Aktualisieren, wenn sich der Umfang ändert.
- Nur die eigene Notiz bearbeiten. Nach der Integration bleibt sie als Verlauf stehen.
- Verbindlich für den Status ist Git: Ist der Branch in `origin/main` enthalten, ist die Anmeldung erledigt, auch wenn der Status noch „in Arbeit“ lautet.

## Vorlage

```md
# <Kurztitel>

- Branch: `<branch>` · Basis: `<commit von origin/main>` · Datum: JJJJ-MM-TT
- Status: in Arbeit | bereit zur Integration | abgebrochen

## Ziel
Ein bis drei Sätze. Was gehört ausdrücklich nicht dazu?

## Beanspruchte Dateien
- `src/...` (neu | geändert)

## Änderungen an gemeinsam genutzten Dateien
- `src/render/materials.ts`: was und warum

## Ergebnis und Hinweise für andere
Neue oder geänderte Schnittstellen, Entscheidungen mit Grund, verbrauchte Budgets, Stolperfallen.

## Prüfungen
Befehl → Ergebnis, ausgeführt auf Commit `<hash>`.

## Offen
Reste, bekannte Fehler, Prüfungen auf der Quest 3.
```
