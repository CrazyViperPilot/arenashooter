# Prompt für eine neue Arena

Vorlage für einen Auftrag von der Recherche bis zur Veröffentlichung auf `main`. In eine neue Sitzung mit diesem Repository kopieren und nur die Zeilen unter „Meine Wünsche“ anpassen. Leere Felder entscheidet der Agent selbst. Entstanden aus der Arbeit an [FROST MERIDIAN](frost-meridian/README.md).

**Der Prompt enthält die Freigabe für `main`.** Sie gilt erst, wenn der Eigentümer ihn als Auftrag abschickt, nicht schon dadurch, dass diese Datei im Repository liegt.

**Varianten**
- **Erst das Konzept freigeben:** in Abschnitt 3 „baue dann ohne Rückfrage weiter“ durch „warte auf meine Freigabe“ ersetzen.
- **Neues Level auch in der Kampagne:** in Abschnitt 4 den Satz zu den acht Kapiteln ändern. Das ist deutlich mehr Arbeit, weil Geschichte und Funksprüche in drei Sprachen dazukommen.

````text
Baue eine neue, eigenständige Deathmatch-Arena für ArenaShooter: von der Recherche
über Design und Umsetzung bis zur Veröffentlichung auf main. Arbeite selbstständig bis
zum fertigen, geprüften Ergebnis und frag nur, wenn du ohne mich nicht weiterkommst.

## Meine Wünsche (leer = du entscheidest)
- Thema / Schauplatz:
- Vorbilder für die Recherche: Arenen aus Unreal Tournament und Quake 3 Arena
- Spielgefühl (z. B. eng und schnell, weit und vertikal):
- Besonderheit, die es in keiner anderen Arena gibt:
- Botzahl: 6 bis 10

## Freigabe
Du darfst das fertige Level nach main integrieren: nur per Fast-Forward und nur, wenn
alle Prüfungen grün sind. Kein Pull Request.

## 1. Vorbereitung
- Lies AGENTS.md und halte dich daran, dann docs/HANDOFF.md (freie Budgets), aus
  ARCHITECTURE.md §2, §4 und §9 sowie docs/frost-meridian/README.md als Muster.
- Hol origin/main, sichere die Ausgangslage mit Typecheck und Tests, melde die Arbeit
  mit einer Notiz in docs/work/ an und pushe sie.

## 2. Recherche
- Suche im Internet Beschreibungen von mindestens sechs Arenen der Vorbilder.
- Halte je Arena fest, warum sie funktioniert: Wege, Höhen, Lage der starken Items,
  Risiko und Belohnung, Sichtlinien, Sprungplatten.
- Übernimm nur Prinzipien. Keine Grundrisse, Namen, Sounds oder Assets.
- Sammle die Links für Bericht und Abschluss.

## 3. Design
- Wähle Thema, Name, Farbwelt und Wahrzeichen so, dass sich die Arena klar von allen
  vorhandenen unterscheidet.
- Lege fest: Grundriss, Höhenebenen, Hauptkampfplatz, Rundwege, Sprungplatten, Spawns,
  Items, Gefahren. Das stärkste Item liegt an einem riskanten Ort.
- Jeder Ort ist ohne Sprungplatte erreichbar, es gibt keine Sackgassen.
- Zeig mir das Konzept kurz mit Skizze und baue dann ohne Rückfrage weiter.

## 4. Umsetzung
- Zuerst Kollision, Navigation, Spawns, Items und Pads mit Tests. Prüfe das Layout mit
  simulierten Bot-Matches, bevor du es ausgestaltest.
- Danach Geometrie, Material, gebackenes Licht, Himmel, eigene Geräusche, Bot-Farben
  (auch farbenblind), Menükarte mit Vorschaubild und Texte auf Englisch, Deutsch und
  Polnisch.
- Alles entsteht im Code. Keine neue Textur und kein neues Shader-Programm, die Budgets
  sind fast voll: Vorhandenes mitbenutzen.
- Eigenes Ziel: höchstens 55.000 Dreiecke in Balanced und Quality, 35.000 in Performance.
- Spiellogik, Balance und die anderen Arenen bleiben unverändert. Die Kampagne behält
  ihre acht Kapitel.

## 5. Bekannte Stolperfallen
- Trag die Arena in alle Kartenlisten ein, auch in ARENAS in tests/balance/harness.ts.
  Sonst laufen Balance-, Dauer- und Spawn-Tests ohne sie.
- Waffen liegen 4 bis 12 m von jedem Spawn entfernt.
- Bots bleiben an Türpfosten und an Innenecken über Abgründen hängen. Behebe das mit
  Wegpunkten und Sperrzonen im Level, nicht in der KI und nicht im Test.
- Prüfe Sprungplatten auch vom Rand aus und mit Kopffreiheit zur Dekoration.
- Die Akzentfarbe darf nicht mit Pickups, Bots oder Effekten verwechselbar sein.
- Suche flimmernde Flächen mit scripts/final-audit/coplanar.mjs.
- Das Menü fasst zehn Arenen auf einer Seite, danach braucht es eine Lösung.

## 6. Aussehen
- Mindestens drei echte Verbesserungsdurchläufe: Aufnahmen machen, selbst ansehen,
  Schwächen benennen, beheben, neu aufnehmen.
- Prüfe alle drei Qualitätsprofile, zehn Bots im Kampf, Bots auf Entfernung und ein
  echtes Match mit HUD.

## 7. Prüfungen vor main
- Typecheck, alle Tests, Build.
- Smoke mit --firefight --perf, test:lighting, menu-flow mit Maus, Tastatur und xr,
  audio-lifecycle, Leck- und Flimmertest, Layoutvergleich mit unverändertem main.
- Balance-Sweep und langer Soak der neuen Arena mit sieben und zehn Bots, je drei Seeds.
- Browser-Prüfungen nacheinander, nicht neben Unit-Tests. Schwäche keinen Test ab.

## 8. Abschluss
- Bericht mit Bildern und Messwerten in docs/<arena>/README.md. Aktualisiere
  ARCHITECTURE.md, HANDOFF.md, TASKS.md, README.md, AGENTS.md und die Arbeitsnotiz.
- Hol origin/main erneut. Gab es Änderungen, merge sie und wiederhole die Prüfungen.
- Push den Branch, dann main per Fast-Forward. Warte die Veröffentlichung ab und prüfe,
  dass das Level auf der Live-Seite angekommen ist.
- Schreib mir kurz auf Deutsch: was das Level ausmacht, Quellen, Prüfergebnisse,
  Auffälligkeiten und was ich nur auf der Quest 3 testen kann. Behaupte keinen
  Headset-Test.
````
