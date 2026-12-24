# Zufällige Power-ups

Auftrag des Eigentümers: seltene, zufällige Power-ups wie Schadensmultiplikator oder kurze Unverwundbarkeit, eigene Ideen willkommen, „sparsam damit umgehen“.

![Die vier Hologramme: doppelter Schaden, unverwundbar, Lebensraub, endlos Munition](hologramme.jpg)

## Regeln

| Power-up | Wirkung | Dauer | Form und Farbe |
|---|---|---|---|
| Doppelter Schaden | ×2 Schaden an anderen, eigener Explosionsschaden bleibt gleich | 12 s | Doppelpfeil, blau |
| Unverwundbar | kein Schaden durch andere; Rückstoß bleibt, Abgrund und Lava töten weiterhin | 6 s | Schild, gold |
| Lebensraub | die Hälfte des verursachten Schadens kommt als Leben zurück, bis 150 | 15 s | Tropfen, rot |
| Endlos Munition | Schüsse verbrauchen nichts | 12 s | liegende Acht, gelbgrün |

- **Selten:** nie mehr als eines in der Arena. Das erste kommt 40–60 s nach dem Start, jedes weitere 60–90 s nach dem letzten. Nach 25 s verschwindet es ungenutzt.
- **Zufällig:** Es ersetzt kurz einen Munitionsplatz, an dem im Umkreis von 8 m niemand steht. Nie zweimal dieselbe Art hintereinander.
- **Verlierbar:** Der Tod beendet die Wirkung, ein neues Power-up ersetzt das alte.
- **Bots:** Ab „Mittel“ laufen sie gezielt hin, „Leicht“ nimmt es nur im Vorbeigehen.
- **Bewusst weggelassen:** ein Tempo-Boost, weil plötzlich schnellere Bewegung in VR unangenehm ist.

Die Maps sind unverändert, die Technik steht in `ARCHITECTURE.md` §4.9.

## Was man sieht und hört

- Hologramm mit hoher Lichtsäule, der Ring am Sockel läuft mit der Restzeit ab. Meldung und Klang in der ganzen Arena, wenn eines erscheint.
- Gegner mit Wirkung leuchten, stehen in einem farbigen Bodenring und werden von zwei Funken umkreist. Unverwundbare haben zusätzlich einen geschlossenen Ring um sich.
- Eigene Wirkung: Name, Sekunden und Balken unten in der Mitte, in VR unter der Handgelenk-Anzeige. Dazu Klang und Vibration bei Beginn und Ende. Texte auf Englisch, Deutsch und Polnisch.

![Auren in SUNKEN ARCHIVE](auren-archive.jpg)

## Verbesserungsdurchläufe

1. **Auren und Anzeige** (oben vorher, unten nachher): Drei von vier Auren waren kaum zu sehen, weil der Schein hinter dem Körper lag. Er liegt jetzt davor, dazu kommen Bodenring und größere Funken. Die VR-Anzeige verschwand hinter der Hand und sitzt jetzt auf der anderen Seite der Tafel. Die eigene Meldung hat die Farbe der Wirkung.
   ![Durchgang 1](durchgaenge.jpg)
2. **Hologramme in hellen Arenen** (oben vorher, unten nachher): Das Schild war vor Sandstein blass und flach, der Doppelpfeil von der Seite nur ein Strich. Das Schild ist jetzt goldfarben in zwei Tönen, der Doppelpfeil besteht aus zwei gekreuzten Paaren.
   ![Durchgang 2](hologramme-durchgang.jpg)

Aufnahmen: `node scripts/hud-screenshots.mjs <label> --shots=power-spots,power-bots,power-own,wrist-power`.

## Messwerte

- Häufigkeit: 0,7–0,8 eingesammelte Power-ups je 2 Minuten mit sieben Bots.
- Gleichgewicht: 32 Seeds je Arena (GALE TEMPLE, RAIN DISTRICT, DEEP CALDERA), Mittel und Nightmare, mit und ohne Power-ups: Abschüsse (Nightmare 44,9 / 46,3, 45,0 / 45,3 und 59,8 / 58,9 je Match), Nutzung der Sprungfelder und Ebenen, Stürze und Hängezeiten praktisch gleich.
- Balance-Sweep und Dauerlauf (16 × 30 Minuten) mit Power-ups bestanden, kein hängender Bot im Dauerlauf, kein Speicherwachstum.
- Kosten: kein neues Shader-Programm (22 von 24). Ein Draw Call mehr, nur solange die eigene Anzeige läuft.

## Bots und Tests

- Die Nutzungstests der Arenen (`tests/maps/*Usage.ts`) laufen ohne Power-ups. Sie messen mit nur vier Matches, ob jedes Sprungfeld benutzt wird, und reagieren auf jede Änderung am Zufall: Mit Power-ups fielen einzelne Prüfungen durch, obwohl der Vergleich über 32 Seeds keinen Unterschied zeigt. Grenzwerte sind unverändert. Balance, Dauerlauf und Determinismus laufen mit Power-ups.
- Im Sweep hing ein Bot auf RAIN DISTRICT 9,9 s fest. Ursache war ein älterer Fehler, der ohne Power-ups genauso auftrat: Bots blieben an einer Waffe, die sie gerade genommen hatten. Auf Wunsch des Eigentümers danach behoben (`docs/HANDOFF.md` §4.1).

## Nur auf der Quest 3 prüfbar

Kein Headset-Test. Offen sind Lesbarkeit der Anzeige unter der Handgelenk-Tafel, Auren in Stereo, Vibration, Lautstärke des Signals und ob Abstand und Dauer sich richtig anfühlen.
