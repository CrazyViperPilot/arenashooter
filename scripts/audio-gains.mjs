// Sets the recipe gains from the loudness plan in src/audio/mix.ts, after a sound was changed.
//   node scripts/audio-gains.mjs          prints the differences
//   node scripts/audio-gains.mjs --write  writes them to src/audio/synth/recipes.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { decode, openLab } from './lib/audioLab.mjs';
import { windows } from './lib/audioMeter.mjs';

const lab = await openLab();
const { ms, slow, sounds } = await lab.run('bank');
const plan = await lab.run('mix');
await lab.close();
const file = 'src/audio/synth/recipes.ts';
let src = readFileSync(file, 'utf8');
console.log(`bank ${Math.round(ms)} ms, slowest: ${slow.map(([id, t]) => `${id} ${Math.round(t)}`).join(', ')}`);
for (const s of sounds) {
  const want = plan[s.id];
  if (want === undefined) continue;
  const loud = Math.max(...s.variants.map((v) => Math.max(...windows([decode(v)], s.sampleRate, 0.1))));
  const gain = Math.round(10 ** ((want[1] - loud) / 20) * 100) / 100;
  if (Math.abs(gain - s.gain) < 0.006) continue;
  console.log(s.id.padEnd(20), `loudness ${loud.toFixed(1)}  plan ${want[1]}  gain ${s.gain} -> ${gain}`);
  src = src.replace(new RegExp(`(\\n  ${s.id}: .*?gain: )[\\d.]+`), `$1${gain}`).replace(new RegExp(`(\\n  ${s.id}: (?:machine|event)\\([^)\\n]*?), [\\d.]+\\)`), `$1, ${gain})`);
}
if (process.argv.includes('--write')) writeFileSync(file, src);
