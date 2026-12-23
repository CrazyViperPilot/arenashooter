// Listening examples for people, from the recordings of scripts/audio-record.mjs (labels "before" and "after"):
//   node scripts/audio-samples.mjs   → docs/audio-gamefeel/samples/*.mp3 and docs/audio-gamefeel/listen.html (needs ffmpeg)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const dir = 'docs/audio-gamefeel', from = 'test-results/audio';
mkdirSync(`${dir}/samples`, { recursive: true });
/** name, seconds kept (0 = all), first second, title, what to listen for */
const LIST = [
  ['weapon-pulse', 0, 0, 'Pulse', 'Zwei Einzelschüsse, Dauerfeuer, Nachladen'],
  ['weapon-breacher', 0, 0, 'Breacher', 'Vier Schüsse mit Pumpen: zwei Läufe, dann Zurück und Vor'],
  ['weapon-ion', 0, 0, 'Ion', 'Zwei Einzelschüsse, Dauerfeuer: Entladung mit Resonanzbogen'],
  ['weapon-hammerhead', 0, 0, 'Hammerhead', 'Abschuss, Triebwerk, Explosion nah und seitlich'],
  ['weapon-lancer', 0, 0, 'Lancer', 'Drei Schüsse mit Ladevorgang: fünf Spulen, dann bereit'],
  ['hits', 0, 0, 'Treffer', 'Metall, Stein, Rüstung, ungeschützt, Eliminierung, eigener Schaden von links mit und ohne Rüstung'],
  ['explosions', 0, 0, 'Explosionen', 'Gleiches Ereignis bei 3, 12, 25 und 34 m'],
  ['around-you', 0, 0, 'Richtung', 'Gegner feuert im Uhrzeigersinn: vorn, rechts, hinten, links (Kopfhörer)'],
  ['movement', 0, 0, 'Bewegung', 'Eigene Schritte, fremde Schritte, Sprung, zwei Landungen, Sprungpad, Respawn'],
  ['pickups', 0, 0, 'Pickups', 'Gesundheit, Splitter, leichte und schwere Rüstung, zwei Munitionsarten, zwei Waffen, Mega, Rückkehr'],
  ['announcer', 0, 0, 'Announcer', 'Countdown, Meldungen über Dauerfeuer, Mehrfachabschüsse, Sieg'],
  ['match-foundry', 24, 10, 'Gefecht SLAGWORKS', 'Sieben Bots, Stufe Nightmare, gleicher Ablauf'],
  ['match-reactor', 24, 10, 'Gefecht CRYO REACTOR', 'Sieben Bots, Stufe Nightmare, gleicher Ablauf'],
  ['match-spire', 24, 10, 'Gefecht VOID SPIRE', 'Sieben Bots, Stufe Nightmare, gleicher Ablauf'],
  ['ambience-foundry', 24, 4, 'Atmosphäre SLAGWORKS', 'Ohne Kampf. Leise: Standardlautstärke des Spiels'],
  ['ambience-reactor', 24, 4, 'Atmosphäre CRYO REACTOR', 'Ohne Kampf'],
  ['ambience-spire', 24, 4, 'Atmosphäre VOID SPIRE', 'Ohne Kampf'],
];
for (const [name, seconds, start] of LIST) for (const label of ['before', 'after']) {
  const src = `${from}/${label}/${name}.wav`;
  if (!existsSync(src)) throw Error(`missing ${src}: run scripts/audio-record.mjs ${label} first`);
  const cut = seconds > 0 ? ['-ss', String(start), '-t', String(seconds)] : [];
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...cut, '-i', src, '-codec:a', 'libmp3lame', '-b:a', '112k', '-map_metadata', '-1', `${dir}/samples/${name}-${label}.mp3`]);
}
const row = ([name, , , title, text]) => `<section><h2>${title}</h2><p>${text}</p><div><label>Vorher<audio controls preload="none" src="samples/${name}-before.mp3"></audio></label><label>Nachher<audio controls preload="none" src="samples/${name}-after.mp3"></audio></label></div></section>`;
writeFileSync(`${dir}/listen.html`, `<!DOCTYPE html>
<html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ArenaShooter: Hörproben Paket 11</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:52rem;margin:2rem auto;padding:0 1rem}h2{font-size:1.1rem;margin:1.6rem 0 0}p{margin:.2rem 0 .5rem}section div{display:grid;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr));gap:.75rem}label{font-size:.85rem}audio{display:block;width:100%}</style>
<h1>Hörproben Paket 11</h1>
<p>Vorher und nachher mit demselben Skript aufgenommen, gleicher Ablauf, Standardlautstärken. Am besten mit Kopfhörern und unveränderter Lautstärke vergleichen. Die Pegel sind nicht angeglichen: Unterschiede gehören zum Ergebnis.</p>
${LIST.map(row).join('\n')}
<script>document.addEventListener('play',(e)=>{for(const a of document.querySelectorAll('audio'))if(a!==e.target)a.pause()},true)</script>
</html>
`);
console.log(`${LIST.length * 2} samples in ${dir}/samples`);
