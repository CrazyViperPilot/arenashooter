// Level of every announcer clip (ARCHITECTURE §10.4): the trim in dB that brings its loudest 0.3 s to the common level.
// Usage: node scripts/announcer-gains.mjs [--write]   (--write puts the trims of de and pl into announcerLocales.ts)
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { windows } from './lib/audioMeter.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = -14.5;
const RATE = 48000;
const LOCALES = join(root, 'src', 'config', 'announcerLocales.ts');

function trimOf(file) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-'], { maxBuffer: 1 << 27 });
  if (r.status !== 0) throw new Error(`${file}: ${r.stderr}`);
  const pcm = Float64Array.from(new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.byteLength)));
  return Math.round((TARGET - Math.max(...windows([pcm], RATE, 0.3))) * 10) / 10;
}

const clips = join(root, 'public', 'audio', 'announcer');
let off = 0;
for (const m of readFileSync(join(root, 'src', 'config', 'announcer.ts'), 'utf8').matchAll(/^ {2}([a-z0-9_]+): \{ text: .*?gainDb: ([-\d.]+)/gm)) {
  const trim = trimOf(join(clips, `${m[1]}.ogg`));
  if (Math.abs(trim - Number(m[2])) > 0.15) { off++; console.log(`en ${m[1]}: gainDb ${m[2]}, measured ${trim}`); }
}
let lang = '';
const src = readFileSync(LOCALES, 'utf8').split('\n').map((line) => {
  lang = /^ {2}(de|pl): \{$/.exec(line)?.[1] ?? lang;
  const m = /^ {4}([a-z0-9_]+): \{ text: .* gainDb: ([-\d.]+) \},$/.exec(line);
  if (!m) return line;
  const trim = trimOf(join(clips, lang, `${m[1]}.ogg`));
  if (Math.abs(trim - Number(m[2])) > 0.15) { off++; console.log(`${lang} ${m[1]}: gainDb ${m[2]}, measured ${trim}`); }
  return line.replace(/gainDb: [-\d.]+/, `gainDb: ${trim}`);
}).join('\n');
if (process.argv.includes('--write')) writeFileSync(LOCALES, src);
console.log(off === 0 ? 'all trims match the clips' : `${off} trims differ from the clips${process.argv.includes('--write') ? ', de and pl written' : ''}`);
