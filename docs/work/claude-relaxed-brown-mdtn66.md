# Fünfte Arena: RAIN DISTRICT

- Branch: `claude/relaxed-brown-mdtn66` · Basis: `ded5ce8` · Datum: 2026-12-23
- Status: in Arbeit

## Ziel
Neue Arena RAIN DISTRICT (id und theme `district`): nächtliches Stadtviertel über den Wolken mit Straßenkreuzung, Unterführung, vier Häusern und vier Dächern. Mit Grafik, Licht, Ambience, Bot-Paletten, Menü, Tests, Skripten und Bericht. Nicht Teil: Änderungen an bestehenden Arenen, Waffenwerten oder Spiellogik, Integration in `main`.

## Beanspruchte Dateien
- neu: `src/maps/district.ts`, `src/maps/builders/district*.ts`, `tests/maps/district*.ts`, `docs/rain-district/`
- geändert (jeweils nur die Einträge für `district`): `src/maps/registry.ts`, `src/config/botNames.ts`, `src/render/JumpPadViews.ts`, `src/render/effects/impactMaterial.ts`, `src/render/Sky.ts`, `src/audio/Ambience.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`, `src/ui/MainMenu.ts`, Arenalisten in `tests/` und `scripts/`
- Doku: `ARCHITECTURE.md`, `docs/HANDOFF.md`, `TASKS.md`, `README.md`, `AGENTS.md` (Tabellenzeile, Arenazahl)

## Änderungen an gemeinsam genutzten Dateien
Alle additiv, die vier alten Arenen bleiben bitgleich.
- `src/core/types.ts`, `src/maps/MapDef.ts`, `src/render/{themes,materials,textures,environment}.ts`, `src/maps/builders/{geometry,bake,steelwork}.ts`, `scripts/{smoke,lighting-*}.mjs`

## Grundriss (Plan)
Außenmaß 44 × 44 m, 180° symmetrisch. Zwei Straßen von 9 m Breite kreuzen sich, vier Häuser von 12 × 12 m, dahinter ringsum Gassen von 5 m.

| Ebene | Höhe | Inhalt |
|---|---|---|
| Unterführung | −3,2 m | Ost-West unter der Kreuzung, zwei Rampen, kleine Halle in der Mitte |
| Straße | 0 m | Kreuzung, vier Straßenzüge, Ringgasse, Lieferwagen, Marktstände |
| Räume | +4 m | je Haus ein Raum mit Innentreppe, Gassentür, zwei Stegen, Balkon und Fenstern |
| Dächer | +7,5 m | je Haus ein Dach, Stege über Nord- und Südstraße, Schwebebahn-Wagen als Brücke mit Mega Health |

Aufstieg ohne Pad: vier Innentreppen und vier Feuerleitern (0 → 4 → 7,5). Vier Pads: zwei von der Straße auf den Wagen, zwei aus der Gasse auf ein Dach.

## Dreiecksbudget (Balanced / Performance)
| Teil | Balanced | Performance |
|---|---|---|
| Hülle: Böden, Wände, Decken, Stege, Treppen | 20.000 | 8.000 |
| Pickup-Sockel | 3.000 | 3.000 |
| Straße, Gassen, Fassaden, Unterführung | 12.000 | 9.000 |
| Vier Räume | 4 × 2.500 | 4 × 1.800 |
| Dächer, Wagen, Gleis | 7.000 | 5.500 |
| Fisch, Skyline | 2.500 | 2.000 |
| **Ziel** | **≤ 56.000** | **≤ 36.000** |

## Offen
- Alles
