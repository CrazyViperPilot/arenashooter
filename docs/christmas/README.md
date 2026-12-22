# Weihnachtsmodus

Einstellung `christmas` (Settings → Graphics → Christmas mode), Standard aus. Mützen und Schneebälle gelten ab dem nächsten Match, die Musik sofort. Simulation, Balance, Trefferzonen, Arenen, Pickups und Waffensounds sind unverändert.

![Bots mit Mütze](muetzen.jpg)

Raketenwerfer kurz nach dem Schuss, oben aus, unten an:

![Vergleich in allen drei Arenen](vergleich.jpg)

## Umsetzung
- **Mütze:** Teil des Kopfmodells (`botArmor.ts`), kein zusätzlicher Zeichenaufruf. Sie gehört nicht zur Trefferzone.
- **Schneebälle:** Raketen und Plasma zeichnet `ProjectileViews` mit dem Ballmodell aus `effects/Snow.ts`. Für Hitscan-Waffen fliegt ein rein optischer Ball mit 110 m/s, der Treffer selbst zählt wie immer sofort.
- **Effekte:** `FxDirector` und `MuzzleFlash` ersetzen Feuer und Funken durch Pulverschnee. Rüstungstreffer und die Farbe des Gegners bleiben erkennbar.
- **Musik:** Lieder und Klang stammen aus Christmas3D (Branch `wp/12-musik`, `3c18e54`). Sie laufen auf dem Ambience-Bus. Jedes Lied wird zweimal gespielt, dann folgt das nächste.

## Messwerte (Chromium mit Software-Renderer, Balanced, sieben Bots)

| Arena | Draw Calls aus / an | Dreiecke aus / an | Programme |
|---|---|---|---|
| SLAGWORKS | 33 / 35 | 71.914 / 76.418 | 24 / 24 |
| CRYO REACTOR | 32 / 33 | 75.472 / 81.316 | 24 / 24 |
| VOID SPIRE | 32 / 34 | 57.048 / 65.272 | 24 / 24 |

Die Kämpfe laufen auf beiden Seiten nicht identisch ab, die Differenz ist daher nur ein Richtwert. Zusätzlich liefen im Weihnachtsmodus je 25 s mit sieben Nightmare-Bots in allen drei Qualitätsstufen (CRYO REACTOR) und 15 s Firefight mit acht Schützen: Programmzahl konstant, keine verlorenen Partikel, keine Fehler.

Lautstärke, berechnet bei Standardeinstellung (laute Stellen, RMS über 0,1 s): Musik etwa −27 dB, Hallengeräusch etwa −30 dB, Pulse Rifle −19 dB.

## Durchläufe
1. Bälle wirkten wie weiße Scheiben, die große Kugel verdeckte das Ziel, Shotgun und Rakete blitzten noch orange. Behoben mit Schattierung, kleinerer Kugel und einem gemeinsamen Schneewölkchen.
2. Shotgun-Blitz verkleinert, Explosion kräftiger, Musik um 20 dB angehoben (vorher unter dem Hallengeräusch).

## Reproduktion
`npm run build && NODE_PATH=/opt/node22/lib/node_modules node scripts/christmas.mjs`

## Offen (nur auf der Quest 3 prüfbar)
Musiklautstärke nach Gehör, Helligkeit naher Schneeexplosionen, Größe der eigenen Bälle in Stereo, 72 und 90 Hz mit sieben Bots.
