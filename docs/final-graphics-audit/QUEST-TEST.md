# Test auf einer echten Quest 3

Dieser Test steht noch aus. Kein Messwert im [Bericht](README.md) stammt von einem Headset. Ziel: **Balanced mit 72 Hz (13,89 ms)**, **Performance mit 90 Hz (11,11 ms)**, in allen sieben Arenen mit sieben Bots.

## Vorbereitung

1. Branch bauen und über HTTPS öffnen: `npm run dev` und die angezeigte LAN-Adresse im Quest Browser aufrufen, oder die veröffentlichte Seite nach der Integration in `main`. Der Dev-Server liefert unminifizierten Code. Für die Abnahme zählt der veröffentlichte Build.
2. **Bildrate einstellen:** Settings → Refresh rate. Für Balanced 72 Hz, für Performance **90 Hz von Hand wählen**. Das Profil ändert die Rate nicht.
3. `?perf=1` an die Adresse hängen, zum Beispiel `https://…/arenashooter/?perf=1`. Alternativ im Spiel **Settings → Show stats** einschalten.
4. Headset vorher laden und auf Raumtemperatur bringen, andere Browser-Tabs schließen, Aufnahme und Casting ausschalten. Beides kostet Bildrate.
5. Batteriesparmodus der Quest ausschalten.

## Was die Anzeige bedeutet

In VR steht die Anzeige unten links im Blickfeld, sie kostet einen Draw Call pro Auge. Ohne `?perf=1` und ohne „Show stats“ läuft keine Zeile davon.

| Wert | Bedeutung |
|---|---|
| FPS, dann drei Zeiten | Median, p95 und p99 der letzten 5 s: echte Abstände zwischen zwei Bildern, wie der Browser sie liefert. Bei 72 Hz ist der Median 13,9 ms, bei 90 Hz 11,1 ms |
| late a/b | a von b Bildern, die länger als 1,5 Takte gebraucht haben: mindestens ein Bild wurde doppelt gezeigt |
| cpu, sim | Skriptzeit eines Bildes, davon Simulation |
| gpu | GPU-Zeit. „n/a“: Der Browser bietet die Messung nicht an |
| calls, tris | **pro Auge**. Die GPU zeichnet beides zweimal |
| bots, shots | lebende Bots und Projektile in der Luft |
| tex | Schätzung aus Größe, Format und Mipmaps, keine Messung des Treibers |

## Ablauf

Jedes Match wird getrennt aufgezeichnet, bis zu 60 Matches je Sitzung.

| Schritt | Profil | Einstellung | Dauer |
|---|---|---|---|
| 1 | Balanced | jede Arena, 7 Bots, Nightmare | je 3 min |
| 2 | Performance | jede Arena, 7 Bots, Nightmare | je 3 min |
| 3 | Balanced | die langsamste Arena aus Schritt 1, 10 Bots | 3 min |
| 4 | Balanced | dieselbe Arena nach mindestens 20 min Spielzeit | 5 min |
| 5 | Quality | CRYO REACTOR und LAST CARAVAN | je 3 min |

**Profil wechseln:** Die Foveation ändert sich sofort. Die Auflösung gilt erst nach **VR verlassen und neu betreten**, das verlangt WebXR so. Deshalb zwischen Schritt 1, 2 und 5 VR einmal verlassen.

Je Match einmal in die Mitte der Arena gehen, einmal auf die höchste Ebene, einmal über ein Jump-Pad, dabei Raketen schießen. Schritt 4 zeigt, ob das Headset durch Wärme langsamer wird.

## Werte sichern

VR verlassen. Im Browserfenster stehen **Save report** (lädt eine JSON-Datei) und **Copy report** (Zwischenablage). Für Skripte: `await __game.perf()` liefert dieselben Daten.

## Bestanden, wenn

| Prüfung | Grenze |
|---|---|
| Balanced, 7 Bots | Median 13,9 ms, p95 unter 14,5 ms, `latePercent` unter 1 |
| Performance, 7 Bots | Median 11,1 ms, p95 unter 11,8 ms, `latePercent` unter 1 |
| `targetHz` im Bericht | 72 oder 90. Steht dort etwas anderes, hat das Headset die Rate nicht gewährt |
| `worstAt` | kein Ausreißer über 50 ms nach Sekunde 5 |
| `heapMB` | am Ende eines Matches höchstens 20 MB über dem Anfang |
| `programs` | in allen Matches eines Profils gleich |

Die Grenzen für p95 und `latePercent` sind Vorschläge dieses Pakets, keine bisherigen Projektvorgaben.

## Wenn es nicht reicht

1. `cpu` p95 über 6 ms: Die Simulation oder der Treiber bremst. `sim` daneben zeigt, welcher Teil.
2. `cpu` niedrig, Bildrate trotzdem zu niedrig: Die GPU bremst. Zum Test in Performance wechseln. Hilft das deutlich, zuerst `framebufferScale` in `XR_QUALITY` (`src/xr/XRSession.ts`) in Schritten von 0,05 senken.
3. Nur einzelne Ausreißer: `worstAt` notieren und in dieser Sekunde im Spiel nachsehen, was passiert ist.

## Ansehen und beurteilen

- [ ] Kein Flimmern auf Böden, Rampen, Pfützen und Fassaden, vor allem LAST CARAVAN (Rumpfrücken), GALE TEMPLE (Mauerwerk), RAIN DISTRICT (Straße)
- [ ] Himmel ohne Lücken an Dachkanten, in beiden Augen gleich, auch bei schnellem Kopfdrehen
- [ ] Schatten unter Bots liegen auf dem Boden und schweben nicht, auch aus der Hocke und von oben
- [ ] Bots in 15 bis 30 m erkennbar, in allen drei Profilen
- [ ] Rand der Foveation nicht störend. Performance ist am stärksten
- [ ] Jump-Pad-Ringe in VOID SPIRE nicht zu hell
- [ ] Erstes Bild nach dem Betreten von VR, erste Explosion, erstes Pickup: kein Ruckler
- [ ] Anzeige der Messwerte lesbar
