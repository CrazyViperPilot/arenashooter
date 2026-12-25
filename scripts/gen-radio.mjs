// Generates the voices on the radio of the campaign (docs/campaign), one clip per line and language.
// Usage: node scripts/gen-radio.mjs [--force] [--lang=en|de|pl]
// Requires espeak-ng and ffmpeg (with libopus) on PATH, like scripts/gen-announcer.mjs. The texts come from src/config/radio.ts.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'audio', 'radio');
const force = process.argv.includes('--force');
const only = process.argv.find((a) => a.startsWith('--lang='))?.slice(7);

// Mara: a woman's voice at a calm pace. HALCYON: low, slow, every word the same weight.
const VOICE = {
  mara: { en: ['-v', 'en-us+f3', '-s', '155', '-p', '48'], de: ['-v', 'de+f3', '-s', '155', '-p', '48'], pl: ['-v', 'pl+f3', '-s', '165', '-p', '48'] },
  halcyon: { en: ['-v', 'en-us+m7', '-s', '128', '-p', '12', '-g', '4'], de: ['-v', 'de+m7', '-s', '128', '-p', '12', '-g', '4'], pl: ['-v', 'pl+m7', '-s', '138', '-p', '12', '-g', '4'] },
};
const TRIM = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.03';
const END = [TRIM, 'areverse', TRIM, 'areverse', 'loudnorm=I=-17:TP=-1.5:LRA=7'];
const FILTERS = {
  // a narrow channel with a little crackle in the peaks
  mara: ['aresample=48000', 'highpass=f=320', 'lowpass=f=4200', 'equalizer=f=1900:width_type=o:width=1.2:g=4', 'acompressor=threshold=-22dB:ratio=5:attack=4:release=70:makeup=3', 'acrusher=bits=11:mix=0.25:mode=log', ...END],
  // a hall without anybody in it: doubled an octave lower, with a hard short echo
  halcyon: ['aresample=48000', 'asetrate=41000', 'aresample=48000', 'highpass=f=70', 'lowpass=f=6200', 'tremolo=f=46:d=0.35', 'acompressor=threshold=-20dB:ratio=4:attack=5:release=90:makeup=2', 'aecho=0.8:0.55:23|61:0.4|0.22', ...END],
};

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} failed (${r.status}): ${r.stderr}`);
  return r.stdout;
}

function readLines() {
  const src = readFileSync(join(root, 'src', 'config', 'radio.ts'), 'utf8'), lines = [];
  for (const m of src.matchAll(/^ {2}([a-z0-9_]+): \{ who: '(mara|halcyon)', en: '([^']*)', de: '([^']*)', pl: '([^']*)' \},$/gm)) lines.push({ id: m[1], who: m[2], en: m[3], de: m[4], pl: m[5] });
  if (lines.length === 0) throw new Error('no lines found in src/config/radio.ts');
  return lines;
}

const lines = readLines();
for (const lang of ['en', 'de', 'pl']) {
  if (only !== undefined && only !== lang) continue;
  const dir = join(out, lang), tmp = mkdtempSync(join(tmpdir(), 'radio-'));
  mkdirSync(dir, { recursive: true });
  let bytes = 0, seconds = 0, longest = 0;
  try {
    for (const l of lines) {
      const ogg = join(dir, `${l.id}.ogg`), wav = join(tmp, `${l.id}.wav`);
      if (force || !existsSync(ogg)) {
        run('espeak-ng', [...VOICE[l.who][lang], '-w', wav, l[lang].replaceAll('HALCYONA', 'Halcjona').replaceAll('HALCYON', lang === 'pl' ? 'Halcjon' : 'Halcyon')]);
        run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-af', FILTERS[l.who].join(','), '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '28k', '-vbr', 'on', '-f', 'ogg', ogg]);
      }
      bytes += statSync(ogg).size;
      const d = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', ogg]).trim());
      seconds += d;
      longest = Math.max(longest, d);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  const extra = readdirSync(dir).filter((f) => !lines.some((l) => `${l.id}.ogg` === f));
  console.log(`${lang}: ${lines.length} clips, ${(bytes / 1024).toFixed(0)} KB, ${seconds.toFixed(0)} s, longest ${longest.toFixed(1)} s${extra.length > 0 ? `, not in use: ${extra.join(' ')}` : ''}`);
}
