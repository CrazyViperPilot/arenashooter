# Paket 11 · Audio, Atmosphäre und Spielgefühl

Branch `claude/friendly-heisenberg-zgpq48`, gebaut auf `main` bei `6b3c489`. Alle neuen Klänge entstehen im Code, ohne neue Abhängigkeit und ohne Netz.

**Was hier nicht geprüft werden konnte:** Der ausführende Agent kann nicht hören, und es war keine Quest 3 verfügbar. Alle Aussagen zum Klang stützen sich auf Pegelmessung, Spektren und Tests. Ob es gut klingt, entscheidet ein Mensch anhand der Hörproben: [`listen.html`](listen.html) lokal im Browser öffnen, jede Szene vorher und nachher, am besten mit Kopfhörern.

[Ausgangslage](#1--ausgangslage) · [Ergebnis](#2--ergebnis-in-zahlen) · [Waffen](#3--waffen) · [Treffer, Schritte, Pickups](#4--treffer-explosionen-schritte-pickups) · [Raum](#5--räumliches-audio) · [Mischung](#6--lautstärkeplan-und-mischung) · [Arenen](#7--arenen) · [Announcer](#8--announcer) · [Haptik](#9--haptik) · [Durchläufe](#10--verbesserungsdurchläufe) · [Prüfungen](#11--prüfungen) · [Offen](#12--offen)

## 1 · Ausgangslage

Vorhanden waren 51 im Code erzeugte Klänge, 24 räumliche Stimmen (10 davon HRTF), 6 flache Stimmen, 27 Sprachclips und ein Kompressor für alles. Erkannte Schwächen:

| Schwäche | Messung oder Fundstelle |
| --- | --- |
| Der Stimmen-Pool war im Gefecht dauernd voll | Median 23 Stimmen, 845 bis 987 gestohlene in 48 s |
| Gegner genau seitlich waren nur auf einem Ohr zu hören | 90°: −120,7 / −23,4 LUFS bei 14 der 24 Stimmen |
| Vorn und hinten, oben und unten klangen bei diesen Stimmen gleich | gleicher spektraler Schwerpunkt (3329 Hz) |
| Entfernung änderte nur die Lautstärke | Pulse bei 5 m und bei 45 m: 2236 / 2243 Hz |
| Kampf, Ansager und Menü teilten sich einen Kompressor | Dauerfeuer drückte den Ansager mit herunter |
| Reihenfolge der Lautstärken passte nicht | Querschläger (−17,6) lauter als der Schuss dazu (−18,9), Explosion 9 dB über jeder Waffe außer der Rakete |
| Jede Wand klang nach Metall, Rüstung war nicht zu hören | ein `impact_metal`, ein `hit_marker` |
| Ladeton des Lancers endete 0,08 s nach dem Bereitsein | 1,58 s statt 1,5 s |
| Ansager-Clips verschieden laut, Browser-Sprachausgabe ignorierte Lautstärke und Stummschaltung | „Victory“ 3,4 dB leiser als „Ready to respawn“ |
| Keine Haptik für Pumpen, Nachladen, Pads, Landung, Abschuss, Power-Items | `GameSession.subscribeHaptics` |

## 2 · Ergebnis in Zahlen

Gleiches Skript, gleicher Seed, 48 s mit **sieben Nightmare-Bots** und einem schießenden Spieler, Standardlautstärken. Die Zahl jeder Ereignisart (Schüsse, Treffer, Abschüsse, Schritte …) ist in allen drei Arenen vorher und nachher gleich.

| | SLAGWORKS | CRYO REACTOR | VOID SPIRE |
| --- | --- | --- | --- |
| Lautheit gesamt (LUFS) | −12,8 → −14,4 | −12,6 → −14,5 | −13,5 → −15,1 |
| Lauteste 0,4 s (LUFS) | −6,8 → −9,1 | −7,4 → −8,0 | −7,2 → −9,1 |
| True Peak (dBTP) | −0,4 → −0,8 | −0,3 → −0,8 | −0,3 → −0,9 |
| Samples über Vollaussteuerung | 0 → 0 | 0 → 0 | 0 → 0 |
| Stimmen, Median / Spitze | 23/27 → 20/26 | 23/27 → 20/26 | 23/28 → 19/26 |
| Alle Quellen inkl. Atmosphäre, Spitze | 28 → 34 | 29 → 32 | 30 → 30 |
| Gestohlene Stimmen | 987 → 555 | 845 → 350 | 885 → 466 |
| Abgewiesene Klänge | 144 → 102 | 178 → 74 | 166 → 74 |
| Kompressor, Median / Spitze (dB) | −2,6/−10,7 → −3,2/−9,5 | −2,5/−11,8 → −3,2/−12,5 | −1,7/−12,7 → −2,2/−8,8 |

Der Kompressor bearbeitet nachher nur noch den Kampf, vorher alles. 255 bis 508 unhörbar leise Kleinklänge bekommen gar keine Stimme mehr.

| Aufwand | Vorher | Nachher |
| --- | --- | --- |
| Klänge | 51 | 77 |
| Klangspeicher (Float32) | 8,8 MB | 14,1 MB |
| Erzeugen beim Start (Desktop) | 1,26 s | 1,3 bis 1,8 s, je nach Last |
| 12 s Gefecht offline rechnen (Simulation, Bots und Ton) | 2,9 bis 3,2 s | 3,6 bis 3,9 s |

Kampf- und Menüklänge werden zuerst erzeugt und sind sofort spielbar, die Kulisse folgt. Kulissenklänge landen erst als `AudioBuffer` im Speicher, wenn ihre Arena sie braucht. Der Mehraufwand von gut 20 % kommt vor allem von einem Tiefpass je Stimme. Auf der Quest ist er nicht gemessen.

![Wellenform des Gefechts, links vorher, rechts nachher](match.jpg)

## 3 · Waffen

Jede Waffe besteht aus Kante, Stimme, Mechanik und Gewicht, aber bei jeder führt eine andere Schicht. Gewicht liegt bei 90 bis 300 Hz, weil Headset-Lautsprecher darunter kaum etwas wiedergeben.

| Waffe | Klang | Hörprobe |
| --- | --- | --- |
| Pulse | kurzer, schnell fallender Ton, dahinter ein mechanischer Schlag, 3 Varianten | [vorher](samples/weapon-pulse-before.mp3) · [nachher](samples/weapon-pulse-after.mp3) |
| Breacher | zwei Läufe im Abstand von 68 ms, der zweite tiefer und länger, danach Pumpen in vier Kontakten | [vorher](samples/weapon-breacher-before.mp3) · [nachher](samples/weapon-breacher-after.mp3) |
| Ion | Entladung durch eine Resonanz, die auf 2,9 kHz steigt und bei 900 Hz ausläuft | [vorher](samples/weapon-ion-before.mp3) · [nachher](samples/weapon-ion-after.mp3) |
| Hammerhead | Rohrstoß, 70 ms später zündet das Triebwerk; Flug mit Pfeifton zum Orten | [vorher](samples/weapon-hammerhead-before.mp3) · [nachher](samples/weapon-hammerhead-after.mp3) |
| Lancer | scharfer Knall, kurz nachklingende Schienen, fünf Spulen laden hörbar, der Ton kommt genau beim Bereitsein an | [vorher](samples/weapon-lancer-before.mp3) · [nachher](samples/weapon-lancer-after.mp3) |

Dazu kommen je Schuss ±4 % Tonhöhe und ±1,5 dB, nie zweimal dieselbe Variante hintereinander. Der Doppelschuss des Breachers ist nur Klang: Schaden, Takt und Munition sind unverändert.

![Spektrogramme der ersten zwei Sekunden, links vorher, rechts nachher](weapons.jpg)

## 4 · Treffer, Explosionen, Schritte, Pickups

- **Wände** antworten mit ihrem Material: Metall klingt nach, Keramik tickt hell, Stein pocht, dazu Holz und Energie. Die Simulation kennt nur Metall, Gitter und Energie. `src/audio/acoustics.ts` liest das Material deshalb aus Kartendaten und Theme, zum Beispiel Kacheln im CRYO REACTOR. Alle sieben Arenen profitieren.
- **Eigene Treffer:** ohne Rüstung ein trockener, hoher Doppeltick, mit Rüstung tiefer und metallisch. Die Eliminierung ist länger und tiefer als jeder Treffer. Das Ereignis meldet die Rüstung nach dem Treffer, daher klingt der Treffer, der sie bricht, schon ungeschützt.
- **Eigener Schaden** kommt aus der Richtung des Angreifers, mit und ohne Rüstung verschieden.
- **Explosionen** haben drei Aufnahmen: bis 7 m mit harter Kante und Splittern, bis 24 m voll, darüber nur Druck und Nachrollen.
- **Schritte und Landungen** unterscheiden Metall, Gitter, Stein, Keramik und Holz. Fremde Schritte innerhalb von 13 m haben Vorrang vor Wandtreffern.
- **Pickups:** Gesundheit steigt weich an, Rüstung ist geschlagene Platte (leicht und schwer), jede Munitionsart und jede Waffe hat eine eigene Aufnahme, Mega einen Akkord. Alle Auslösezeitpunkte sind unverändert.

Hörproben: Treffer [vorher](samples/hits-before.mp3) · [nachher](samples/hits-after.mp3), Explosionen [vorher](samples/explosions-before.mp3) · [nachher](samples/explosions-after.mp3), Bewegung [vorher](samples/movement-before.mp3) · [nachher](samples/movement-after.mp3), Pickups [vorher](samples/pickups-before.mp3) · [nachher](samples/pickups-after.mp3).

## 5 · Räumliches Audio

Pulse aus 8 m, lauteste 0,1 s links / rechts (LUFS) und spektraler Schwerpunkt:

| Richtung | HRTF nachher | Einfache Stimme vorher | Einfache Stimme nachher |
| --- | --- | --- | --- |
| vorn | −26,3 / −26,3 · 2208 Hz | −30,1 / −30,1 · 3042 Hz | −24,9 / −24,9 · 2868 Hz |
| rechts | −26,7 / −22,6 · 2055 Hz | **−120,7** / −23,4 · 3329 Hz | −30,8 / −20,2 · 3073 Hz |
| hinten | −27,3 / −24,8 · 1680 Hz | −26,4 / −26,4 · 3329 Hz | −22,2 / −22,2 · **2037 Hz** |
| links | −23,3 / −27,4 · 1917 Hz | −23,4 / **−120,7** · 3329 Hz | −20,2 / −30,8 · 3073 Hz |

- **Höhe:** 6 m unter dem Spieler liegt der Schwerpunkt bei einfachen Stimmen bei 2296 Hz, auf Ohrhöhe bei 3474 Hz. Vorher waren es 3042 und 3329 Hz.
- **Entfernung:** Pulse fällt von 2531 Hz (2 m) auf 1218 Hz (45 m), vorher blieb es bei 2243 Hz. Die Explosion verliert auf dieser Strecke 11,5 dB, vorher 8 dB.
- **Verdeckung:** Hinter Wänden wird ein Klang dumpfer und 3,3 dB leiser. Das kostet einen Strahl beim Start des Klangs, bei Schleifen fünf je Sekunde. Unsichtbare Geländerkörper dämpfen nicht.
- **Außerhalb des Sichtfelds** gewinnt ein Klang bei Gleichstand die Stimme. HRTF gibt es nur bis 32 m und nicht für eigene Waffen, damit die teuren Stimmen den nahen Gegnern gehören.

Hörprobe mit einem Gegner im Kreis: [vorher](samples/around-you-before.mp3) · [nachher](samples/around-you-after.mp3).

## 6 · Lautstärkeplan und Mischung

[`src/audio/mix.ts`](../../src/audio/mix.ts) ist die einzige Stelle für Pegel. Der Wert ist die Lautheit der lautesten 0,1 s in der Bezugsentfernung. `tests/audio/mix.test.ts` misst die erzeugten Klänge dagegen.

| Stufe | Priorität | Beispiele mit Ziel (vorher) in LUFS |
| --- | --- | --- |
| Rückmeldung | 90–100 | Abschuss −13,5 (−12,1), Schaden −14 (−14,1), Treffer −17 (−21) |
| Bedrohung | 70–80 | Explosion −5,5 / −7 / −9 (−2,6), Breacher −10,5 (−11,7), Lancer −10,5 (−12,8), Hammerhead −11,5 (−7,6), Pulse −17 (−18,9), Ion −17,5 (−17,8) |
| Waffenmechanik | 50–62 | Bot fällt aus −15,5 (−12,3), Pumpe −18,5 (−20,7), Laden −23 (−15,6) |
| Ereignis | 40–50 | Mega −15 (−14,8), Sprungpad −15,5 (−14,7), Waffe −17,5 (−14,7), Gesundheit −18 (−16,3) |
| Körper | 20–35, nah 58 | Landung −18,5 (−19,7), Schritte −21,5 (−22,4 bis −26,6) |
| Detail | 30–45 | Munition −20,5 (−21,1), Querschläger −24 (−17,6), Wandtreffer −24,5 (−25,7) |
| Kulisse | 0–10 | Maschinen −20, Einzelereignisse −18, vor dem Regler „Ambience“ |

Signalweg: Nur der Kampf läuft durch den Kompressor (−15 dB, 3:1). Danach kommen Gesamtlautstärke, Limiter (−4 dB, 20:1) und eine weiche Begrenzung unter 0,97, die statt harter Übersteuerung greift. Im Kampf und unter dem Ansager tritt die Kulisse zurück. Alle vier Lautstärkeregler wirken wie bisher. In der Pause ist der Kampf jetzt stumm, vorher brummte eine fliegende Rakete mit 20 % weiter.

## 7 · Arenen

| Arena | Grundton | Maschinen am Ort | Einzelereignisse |
| --- | --- | --- | --- |
| SLAGWORKS | große Halle, Förderband tief unten | Schmelzofen Nord, zwei Schlackerinnen in der Grube, Abluft Süd, Druckspeicher Ost | Presse nebenan, Dachstahl, Dampf |
| CRYO REACTOR | ruhiges Brummen mit langsamer Schwebung | Kern, Kühlung Ost, Trafo West, Lüftung Süd | Entladung, Schaltschütze, Dampf |
| VOID SPIRE | zwei tiefe Quinten, kein Wind, denn draußen ist keine Luft | Strahl in der Spindel, Magnetspulen an den vier Inseln | Energiestoß, Rumpf, Entladung |

Höchstens vier Maschinen laufen zugleich, außerhalb des Stimmen-Pools und mit einfacher Panorama-Regelung zehnmal je Sekunde. Außer Reichweite wird die Quelle gestoppt. Einzelereignisse kommen in unregelmäßigen Abständen von 7 bis 32 s. Ohne Kampf liegt die Kulisse bei −36,1 / −33,4 / −35,8 LUFS (vorher −31,9 / −32,2 / −35,6), also rund 20 dB unter einem Gefecht.

Hörproben: SLAGWORKS [vorher](samples/ambience-foundry-before.mp3) · [nachher](samples/ambience-foundry-after.mp3), CRYO REACTOR [vorher](samples/ambience-reactor-before.mp3) · [nachher](samples/ambience-reactor-after.mp3), VOID SPIRE [vorher](samples/ambience-spire-before.mp3) · [nachher](samples/ambience-spire-after.mp3). Die anderen vier Arenen behalten ihre bisherige Atmosphäre.

## 8 · Announcer

Alle 27 Aufnahmen sind unverändert erhalten.

- **Verständlichkeit:** Clips sind auf gleiche Lautheit getrimmt, Tiefbass ist entfernt, der Bereich um 2,7 kHz um 3 dB angehoben. Der Kampf tritt um 5 dB zurück, solange gesprochen wird. Gemessen beim Countdown mit laufendem Kampf: Mit Ansager ist die Mischung 2,5 bis 10,8 dB lauter als ohne, vorher 1,5 bis 5,2 dB.
- **Aktualität:** „Triple kill“ schneidet ein laufendes „Double kill“ mit kurzer Ausblendung ab. Bei Führung, Serie und Restabschüssen ersetzt die neue Meldung die wartende alte. Der Countdown kommt pünktlich oder gar nicht, das Ergebnis leert die Warteschlange.
- **Ersatzstimme** des Browsers beachtet jetzt Lautstärke und Stummschaltung. Ein Clip, der länger als 0,7 s lädt, wird übersprungen.

**Bedarf an neuen Aufnahmen:** Die Clips stammen aus espeak-ng und klingen erkennbar synthetisch. Bessere sind ohne externen Dienst oder Sprecher nicht machbar. Gebraucht werden die 27 Texte aus `src/config/announcer.ts`, von einer Person mit schriftlicher Freigabe, eigenständige Figur ohne Anlehnung an bekannte Sprecher, trocken aufgenommen, 48 kHz mono, höchstens 1,6 s je Zeile, um −16 LUFS. Gleicher Dateiname in `public/audio/announcer/` genügt, danach `gainDb` je Zeile anpassen.

## 9 · Haptik

Neu in `src/xr/GameHaptics.ts`: kurze Impulsfolgen im Takt des Klangs, keiner länger als 130 ms.

| Ereignis | Hand | Muster |
| --- | --- | --- |
| Pulse, Ion | Waffe | ein leichter Impuls, Motor ruht mehr als die Hälfte der Zeit |
| Breacher | Waffe | zwei Läufe, Pumpe zurück, Pumpe vor |
| Hammerhead | Waffe | Stoß, dann Triebwerk |
| Lancer | Waffe | harter Schlag, fünf ansteigende Spulen, Bereit-Doppeltick |
| Nachladen, leer, Abschuss | Waffe | Magazin raus und rein, Tick, Doppelschlag |
| Eigener Schaden | beide | Seite des Angreifers voll, andere 40 %, mit Rüstung kürzer und schwächer |
| Mega, schwere Rüstung | beide | drei ansteigende Impulse |
| Waffe / kleine Items | Waffe / andere Hand | Einrasten / Tick |
| Pad, harte Landung, nahe Rakete, Respawn, Countdown, Matchende | beide | je ein bis drei Impulse |

Jede Hand spürt nur das Wichtigste, ein leer klickender Abzug überdeckt keinen Treffer. Regler, Linkshänder-Modus und Controller ohne Motor sind berücksichtigt und getestet. Beim Öffnen eines Menüs verfällt, was noch aussteht.

## 10 · Verbesserungsdurchläufe

1. **Synthese und Signalweg.** Befund: Die Explosion hatte zu viel Bass, der für Headset-Lautsprecher verloren ist. Deshalb Bass zurück und das Band um 270 Hz angehoben. Der gemeinsame Kompressor wurde getrennt.
2. **Räumlichkeit und Arenen.** Befund: Der neue Kompressor arbeitete im Median mit −4,7 dB und ebnete das Gefecht ein, das Reaktorbett lag 3,4 dB über SLAGWORKS. Deshalb Schwelle −15 statt −18 dB, Kampf 1,5 dB zurück, Kern und Kühlung leiser.
3. **Balance.** Befund: Lancer, Sprungpad, Landung und Respawn waren zu leise, der Ansager hatte zu wenig Abstand. Alle fünf angehoben.
4. **Lebenszyklus im Browser.** Befund: Ton erst nach dem Erzeugen der gesamten Kulisse, Raketenbrummen im Pausenmenü, und ausblendende Maschinen hielten nach dem Match noch Listener fest. Alles behoben.

## 11 · Prüfungen

| Prüfung | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 1247 bestanden, 17 übersprungen (wie vorher: Langläufer hinter Schaltern); vorher 1159 |
| `npm run smoke -- --firefight --perf` | bestanden, 22 Shader-Programme konstant, keine Seitenfehler |
| `node scripts/audio-lifecycle.mjs` | bestanden: ein AudioContext über neun Matchstarts, keine übrigen Schleifen, Pause, fremd angehaltener Kontext, drei simulierte VR-Sitzungen mit Ausblenden und Rückkehr, keine Impulse in der Pause |
| `node scripts/menu-flow.mjs`, Maus und simuliertes XR | bestanden, je 14 Matches ohne Zuwachs. Im ersten Lauf schlug er fehl (ein Listener mehr pro Runde durch ausblendende Maschinen), siehe Durchlauf 4 |

`npm run test:lighting` lief nicht, weil sich an Rendering, Material und Geometrie nichts geändert hat.

Nachstellen:

```bash
git worktree add --detach ../arena-reference 6b3c489   # Vergleichsstand, node_modules dort verfügbar machen
node scripts/audio-record.mjs before --root=../arena-reference
node scripts/audio-record.mjs after
node scripts/audio-samples.mjs                         # Hörproben, braucht ffmpeg
node scripts/audio-gains.mjs --write                   # nach Klangänderungen: Pegel aus dem Plan
```

## 12 · Offen

- **Abhören durch einen Menschen**, zuerst Waffen und die drei Gefechte.
- **Quest 3:** Lautheit über die eingebauten Lautsprecher, Richtung und Höhe mit HRTF, Rechenlast des Tons bei 72 und 90 Hz, Haptik beider Hände, Ton beim Betreten und Verlassen von VR.
- Neue Sprachaufnahmen (§8).
- Maschinen für GALE TEMPLE, RAIN DISTRICT, SUNKEN ARCHIVE und LAST CARAVAN. Dafür genügt ein Eintrag in `arenaSounds.ts` und je Maschine ein Klang.
