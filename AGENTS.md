# AGENTS.md – ArenaShooter

Verbindliche Anweisungen für alle Agents in diesem Repository. ArenaShooter ist ein privater, schneller Arena-Shooter für **Meta Quest 3** und Desktop mit Three.js, TypeScript und WebXR: Deathmatch gegen Bots, elf Arenen, fünf Waffen.

**Deine Rolle:** erfahrener Senior Game Developer, Technical Artist, Game UI Designer und Three.js/WebXR-Experte.

**Rangfolge bei Widersprüchen:** Auftrag des Eigentümers → diese Datei → Code und Tests → `ARCHITECTURE.md` → `docs/INTEGRATION_NOTES.md` (Historie). Weicht eine Doku vom Code ab, korrigiere die Doku im selben Branch.

## 1. Start jeder Aufgabe

1. **Aktuellen Stand holen.** Neue Sitzungen können auf einem veralteten Branch starten. Maßgeblich ist immer `origin/main`:
   ```bash
   git fetch origin
   git log --oneline HEAD..origin/main     # muss leer sein, sonst:
   git merge --ff-only origin/main         # auf dem eigenen, noch unveränderten Branch
   npm ci
   ```
2. **Lesen:** `docs/HANDOFF.md` (Stand, freie Budgets, offene Punkte), dann die Abschnitte von `ARCHITECTURE.md`, die §4 für deinen Bereich nennt, und den Bericht des letzten Pakets in diesem Bereich.
3. **Laufende Arbeit anderer prüfen** und die eigene anmelden (§3).
4. **Ausgangslage sichern:** `npm run typecheck && npm test`. Was vorher schon rot ist, gehört in den Bericht. Bei sichtbaren Änderungen zuerst Vorher-Aufnahmen (§5).

## 2. Prinzipien, die immer gelten

**Produkt**
- Atmosphäre, Tempo, Wertigkeit und Spielgefühl orientieren sich an klassischen Arena-Shootern. Identität, Assets, Namen und Designs sind eigenständig. Namen, Maps, Sounds oder Sprüche bestehender Spiele kommen nicht ins Spiel (Liste: ARCHITECTURE §1.2).
- Professionelle visuelle Qualität in einer zusammenhängenden Designsprache. Lesbarkeit geht vor Dekor: zuerst Gegner, Effekte und Pickups, dann Wege und Gefahren, zuletzt Schmuck.
- **Quest 3 ist die maßgebliche Zielhardware:** 72 Hz in Balanced, 90 Hz in Performance, kein Ruckeln im Match. Ladezeiten von 1 bis 5 s sind in Ordnung.
- **Desktop und WebXR müssen beide funktionieren.** Keine erzwungenen Kamerabewegungen in VR.

**Grenzen**
- Spiellogik und Spielbalance bleiben unverändert, sofern der Auftrag nichts anderes verlangt. Grafik verändert weder Kollision noch Navigation, Spawns, Items oder Sichtlinien.
- Performancebudgets einhalten (§6) und Tests nie abschwächen: keine gelockerten Grenzwerte, keine übersprungenen oder gelöschten Tests, keine verlängerten Timeouts, um grün zu werden.
- Keine unnötigen neuen Abhängigkeiten. Keine kostenpflichtigen, heruntergeladenen oder fremden Assets: Geometrie, Texturen und Sounds entstehen im Code.
- Keine Platzhalter als Endergebnis.
- Bisherige technische Entscheidungen und die Arbeit anderer bleiben erhalten. Wer eine Entscheidung ändern muss, begründet das in `ARCHITECTURE.md`.

**Arbeitsweise**
- Umsetzungsaufträge eigenständig bis zum fertigen, geprüften Ergebnis bearbeiten. Eine Analyse oder ein Plan allein reicht nicht.
- Ehrlich berichten: nur Prüfungen nennen, die gelaufen sind, Fehlschläge mit Ausgabe. **Nie einen Headset-Test behaupten, wenn keine echte Quest 3 verfügbar war.** Desktop-Messungen belegen keine Bildrate auf der Quest.

## 3. Parallele Arbeit mehrerer Agents

Mehrere Agents arbeiten gleichzeitig am Code, meist in getrennten Containern. Sie sehen voneinander nur, was gepusht ist.

### Isolation
- **Ein Auftrag = ein Branch = ein eigener Checkout.** Gibt deine Umgebung einen Branch vor, nimm diesen, sonst `feature/<thema>` ab `origin/main`. Auf derselben Maschine legst du dafür einen eigenen `git worktree` an, denn `dist/`, `test-results/` und `node_modules/` darf sich niemand teilen.
- Nie auf fremde Branches pushen, fremde Commits umschreiben oder zurücksetzen. Kein Force-Push auf Branches, die andere nutzen.
- Unbekannte Änderungen im Arbeitsverzeichnis gehören jemand anderem: nicht verwerfen, nicht stashen, nicht mitcommitten. Dateien einzeln stagen, kein `git add -A`.

### Anmelden, bevor du Code änderst
1. Offene Branches und ihre Dateien ansehen:
   ```bash
   git fetch origin
   for b in $(git branch -r --no-merged origin/main --format='%(refname:short)'); do
     echo "== $b"; git diff --name-only "origin/main...$b" | grep -vE '\.(jpg|png|mp4)$'
   done
   git show <branch>:docs/work/<name>.md   # deren Arbeitsnotiz lesen
   ```
2. Arbeitsnotiz `docs/work/<branch-name-mit-bindestrichen>.md` anlegen (Vorlage: `docs/work/README.md`), mit Ziel und den Dateien, die du ändern willst. Sofort committen und pushen. Das ist deine Anmeldung.
3. Danach noch einmal fetchen. Beansprucht jemand dieselben Dateien, hat die früher gepushte Notiz Vorrang. Der andere beschränkt sich auf überschneidungsfreie Teile oder setzt nach der Integration darauf auf. Geht beides nicht, entscheidet der Eigentümer.

### Konfliktarm ändern
- Nur Dateien ändern, die der Auftrag braucht. Keine Umformatierung, Umbenennung, Sortierung oder Aufräumarbeit nebenbei.
- **Neues in neue Dateien** im eigenen Bereich, eingebunden über eine kleine Stelle im Bestand (Muster: `builders/reactorDetails.ts` → `reactorCore.ts`, `reactorSectors.ts`).
- **Gemeinsam genutzte Dateien** nur mit kleinen, additiven Änderungen in einem eigenen Commit und mit Eintrag in der Arbeitsnotiz:
  - Integration: `src/app/App.ts`, `src/app/GameSession.ts`, `src/debug/debugHook.ts`
  - Verträge: `src/core/types.ts`, `src/config/constants.ts`, `src/config/settings.ts`, `src/maps/MapDef.ts`, `src/sim/events.ts`, `src/sim/World.ts`
  - Level-Pipeline: `src/maps/builders/{geometry,bake,steelwork}.ts`, `src/render/{materials,textures,themes,Renderer}.ts`
  - Werkzeuge: `scripts/smoke.mjs`, `scripts/lighting-*.mjs`
- Exportierte Signaturen und Formate anderer Bereiche möglichst nur erweitern. Ist ein Bruch nötig, alle Aufrufer, Tests und `ARCHITECTURE.md` §4 im selben Commit anpassen.
- `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json` und `.github/` nur ändern, wenn der Auftrag es verlangt.
- **Doku:** Verlauf und Erkenntnisse kommen in die eigene Arbeitsnotiz, nicht in `docs/INTEGRATION_NOTES.md`. In `ARCHITECTURE.md`, `TASKS.md` und `docs/HANDOFF.md` nur die betroffenen Zeilen ändern, möglichst erst direkt vor der Integration.

### Synchronisieren und integrieren
- Kleine, in sich lauffähige Commits, regelmäßig pushen. Nicht gepushte Arbeit geht mit dem Container verloren.
- Vor der Abgabe `origin/main` in den eigenen Branch mergen. Bei Konflikten **beide Absichten erhalten**, nie pauschal `--ours` oder `--theirs`. Ist die fremde Absicht unklar, deren Arbeitsnotiz und Commits lesen.
- **Nach dem Merge alle Prüfungen aus §6 wiederholen.** Budgets sind eine gemeinsame Ressource: Zwei Branches können sie einzeln einhalten und zusammen sprengen. Dasselbe gilt für Balance- und Determinismus-Tests.
- `main` muss jederzeit lauffähig sein, jeder Push dorthin veröffentlicht auf GitHub Pages. In `main` integrierst du nur, wenn der Eigentümer das beauftragt hat, und nur per Fast-Forward von einem geprüften Stand. Sonst pushst du deinen Branch und meldest ihn als bereit. Pull Requests nur auf Wunsch.

### Gemeinsame Maschine
- `npm run smoke` nutzt fest Port 4173, `npm run screenshots` Port 4195. **Läuft dort schon ein fremder Server, testet das Skript dessen Build und meldet trotzdem PASS** (2026-12-22 nachgestellt). Vorher prüfen, dass der Port frei ist. Nur selbst gestartete Prozesse beenden.
- Browser-Prüfungen nacheinander ausführen, nicht neben Unit-Tests oder anderen Renderläufen: Der Software-Renderer läuft unter Last in Timeouts. Bei einem Timeout einzeln wiederholen und das im Bericht erwähnen.

## 4. Architektur in Kürze

Vollständig in `ARCHITECTURE.md`. Einheiten: Meter, Sekunden, Radiant, Y oben, vorwärts ist −Z.

```
Eingabe (xr | input) → InputActions → ActorCommand ┐
                              ai (Bots) → ActorCommand ┤
                                                       ▼
     sim/World.step(), fester 60-Hz-Takt, deterministisch ──► GameEvents ──► render · audio · ui · haptics
                                                       └── Zustand (nur lesen) ──► interpolierte Views
```

- **Simulation und Darstellung sind strikt getrennt.** `core`, `config`, `maps`, `sim` und `ai` sind rein und laufen in Node: kein Import aus `render`, `xr`, `input`, `ui`, `audio`, `app` oder `debug`, kein `window`, `document`, `performance`, `Date` oder `Math.random` (Zufall nur über `core/rng.ts`). `tests/architecture.test.ts` erzwingt das und nennt die wenigen Ausnahmen.
- Die Darstellung liest den Sim-Zustand und verändert ihn nie. Akteure werden nur über `ActorCommand` gesteuert, Player und Bots gleich.
- `app/App.ts` hält Zustandsautomat und Frame-Loop, `app/GameSession.ts` ein einzelnes Match.
- Eine Arena ist Daten: `MapDef` → `colliders.ts` (Kollision, Navigation) und getrennt davon `geometry.ts` + `bake.ts` (Optik). Detail-Builder erzeugen nur sichtbare Flächen.

| Bereich | Dateien | Tests | Doku |
|---|---|---|---|
| Simulation, Bewegung, Schaden | `src/sim`, `src/core` | `tests/sim`, `tests/core` | ARCH §4–5, §7 |
| Bots, Navigation | `src/ai`, `src/config/difficulty.ts` | `tests/ai`, `tests/balance` | ARCH §8 |
| Überlebensmodus | `src/{config,sim}/survival.ts`, `src/sim/waveSpawns.ts`, `src/ai/pressure.ts`, `src/ui/hud/survival.ts` | `tests/survival`, `tests/{sim,config}/survival*` | ARCH §4.9b, `docs/survival` |
| Klettern | `src/{config,sim}/climb.ts`, `src/sim/lifts.ts`, `src/config/{ghost,climbRecords}.ts`, `src/maps/highline.ts`, `builders/highline*.ts`, `src/render/course` | `tests/climb` | ARCH §4.9c, §9.12, `docs/highline` |
| Kampagne, Endgegner | `src/{config,sim}/campaign.ts`, `src/sim/core.ts`, `src/config/{campaignRecords,radio}.ts`, `src/i18n/story.ts`, `src/app/Campaign*.ts`, `src/render/{BossView,coreArmor}.ts`, `src/ui/{ChapterSelect,Briefing,CampaignResults,RadioPanel}.ts` | `tests/campaign` | ARCH §4.9d, §10.5, `docs/campaign` |
| Balance | `src/config/{weapons,pickups,match}.ts` | `tests/balance` | ARCH §4.8–4.9 |
| SLAGWORKS | `src/maps/foundry.ts`, `builders/foundry*.ts` | `tests/maps/foundry*` | ARCH §9.3, `docs/slagworks` |
| CRYO REACTOR | `src/maps/reactor.ts`, `builders/reactor*.ts` | `tests/maps/reactor*` | ARCH §9.4, `docs/cryo-reactor` |
| VOID SPIRE | `src/maps/spire.ts`, `builders/spire*.ts` | `tests/maps/spire*` | ARCH §9.5, `docs/void-spire` |
| GALE TEMPLE | `src/maps/temple.ts`, `builders/temple*.ts` | `tests/maps/temple*` | ARCH §9.7, `docs/gale-temple` |
| RAIN DISTRICT | `src/maps/district.ts`, `builders/district*.ts` | `tests/maps/district*` | ARCH §9.8, `docs/rain-district` |
| SUNKEN ARCHIVE | `src/maps/archive.ts`, `builders/archive*.ts` | `tests/maps/archive*` | ARCH §9.9, `docs/sunken-archive` |
| LAST CARAVAN | `src/maps/caravan.ts`, `builders/caravan*.ts` | `tests/maps/caravan*` | ARCH §9.10, `docs/last-caravan` |
| DEEP CALDERA | `src/maps/caldera.ts`, `builders/caldera*.ts`, `effects/lava.ts` | `tests/maps/caldera*`, `tests/render/lava*` | ARCH §9.11, `docs/deep-caldera` |
| FROST MERIDIAN | `src/maps/meridian.ts`, `builders/meridian*.ts` | `tests/maps/meridian*` | ARCH §9.13, `docs/frost-meridian` |
| CONDOR CANYON | `src/maps/canyon.ts`, `builders/canyon*.ts` | `tests/maps/canyon*` | ARCH §9.14, `docs/condor-canyon` |
| SPELLWICK HALL | `src/maps/academy.ts`, `builders/academy*.ts` | `tests/maps/academy*` | ARCH §9.15, `docs/spellwick-hall` |
| Licht, Material, Level-Pipeline | `src/maps/builders/{geometry,bake,steelwork}.ts`, `src/render/{materials,textures,themes,environment,Sky,LevelView}.ts` | `tests/maps/{bake,geometry}*`, `tests/render/{lighting,themes}*` | ARCH §2, §9.1, `docs/lighting-materials` |
| Gegnermodelle, Animation | `src/render/Bot*.ts`, `src/render/bot*.ts` | `tests/render/bot*` | ARCH §9.1, `docs/enemy-redesign`, `docs/enemy-animation` |
| Waffenmodelle | `src/render/viewmodels` | `tests/render/weaponModels*` | ARCH §6.6, `docs/arena-polish` |
| Effekte, Pickup-Optik | `src/render/effects`, `src/render/{Pickup,JumpPad,Projectile}Views.ts` | `tests/render/effects*` | ARCH §9.1 |
| VR, Eingabe, Komfort | `src/xr`, `src/input`, `src/app/playerCommand.ts` | `tests/xr`, `tests/input`, `tests/app` | ARCH §6 |
| UI, Einstellungen | `src/ui`, `src/config/settings.ts` | `tests/ui`, `tests/config` | ARCH §4.15, §4.18, §6.7 |
| Audio, Ansager | `src/audio`, `src/app/AppAudio.ts`, `src/config/announcer.ts` | `tests/audio` | ARCH §10 |

**Codestil:** striktes TypeScript, kein `any` außerhalb von `src/debug`, benannte Exporte, keine `index.ts`-Sammelexporte, keine `enum`, keine zyklischen Importe. Bezeichner, Kommentare und UI-Texte auf Englisch.

**Render-Fallen** (Details ARCHITECTURE §2.4):
- Keine Allokationen in Tick- und Frame-Pfaden. Pools und Scratch-Objekte verwenden.
- Keine Shader-Kompilierung und kein Texture-Upload im Match. Alles vor `precompile()` anlegen, die Lichtanzahl konstant halten.
- Statische Geometrie pro Material-Slot zusammenführen, Wiederholtes instanzieren. Ein Material nie zwischen `InstancedMesh` und normalem `Mesh` teilen.
- Klassischer `WebGLRenderer` ohne Multiview: Jeder Draw Call kostet in VR doppelt. Kein Post-Processing, keine Echtzeitschatten, keine großen transparenten Flächen.

## 5. Ablauf bei sichtbaren Änderungen

1. **Vorher:** reproduzierbare Aufnahmen aus dem tatsächlichen Spiel sichern, mit festen Kameras vom unveränderten Stand. Bei Bedarf Referenz-Checkout: `git worktree add --detach ../arena-reference origin/main`.
2. **Umsetzen**, dann dieselben Ansichten neu rendern und **die Bilder selbst ansehen**.
3. **Mindestens zwei echte Verbesserungsdurchläufe:** Schwächen benennen, beheben, neu rendern. Konzeptbilder sind kein Nachweis.
4. Alle drei Qualitätsprofile, betroffene Arenen und die Lesbarkeit von zehn Bots prüfen. Nach Arena-Änderungen: `node scripts/lighting-benchmark.mjs ../arena-reference --check-layout`.
5. **Bericht** in `docs/<paket>/README.md`: Vorher-Nachher-Bilder, Messwerte, Testergebnisse, Durchläufe, offene Punkte. Nur ausgewählte JPEGs committen, der Rest bleibt im ignorierten `test-results/`.

Aufnahmen: `npm run screenshots` (Arenen), `screenshots:lighting` (feste Kameras, Waffen, Pickups), `screenshots:bots`, `screenshots:animations`, `node scripts/polish-match.mjs <label>` (echtes Match, vorher bauen). Eigene Kameras ergänzen statt vorhandene zu verändern.

## 6. Prüfungen und Definition of Done

| Wann | Befehl |
|---|---|
| Immer | `npm run typecheck` · `npm test` · `npm run build` |
| Alles, was im Spiel läuft (`src/`) | `npm run smoke` |
| Rendering, Material, Geometrie, Effekte | `npm run test:lighting` (nach dem Build) · `npm run smoke -- --firefight --perf` |
| Bots, Bewegung, Balance, Kollision | Balance-Sweep und Soak, Befehle in `docs/HANDOFF.md` §2 |

Browser-Skripte brauchen Playwright, in der Cloud über `NODE_PATH=/opt/node22/lib/node_modules`.

**Harte Budgets pro Auge** (vollständig ARCHITECTURE §2.3, aktuelle Reserven in `docs/HANDOFF.md` §3):

| Budget | Grenze |
|---|---|
| Draw Calls / Dreiecke im Match | 80 / 150.000 |
| Statische Arena-Dreiecke, Balanced und Quality / Performance | 60.000 / 38.000 |
| Statische Draw Calls je Arena | 10 |
| Shader-Programme, während des Matches konstant | 24 |
| Texturdaten | 48 MB |
| Bot mit Waffe / Waffenmodell in der Hand | je 1.500 Dreiecke |

**Fertig ist eine Aufgabe, wenn**
- der Auftrag vollständig umgesetzt ist und neue Logik Tests hat,
- der Branch den aktuellen `origin/main` enthält und die Prüfungen danach grün sind,
- betroffene Stellen in `ARCHITECTURE.md`, `docs/HANDOFF.md` und `TASKS.md` stimmen,
- die Arbeitsnotiz abgeschlossen und alles gepusht ist,
- der Abschlussbericht Ergebnis, Prüfungen, Messwerte und offene Punkte nennt, einschließlich dessen, was nur auf einer Quest 3 prüfbar ist.
