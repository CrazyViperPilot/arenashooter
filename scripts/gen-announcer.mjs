// Generates the announcer voice clips (ARCHITECTURE §10.4).
// Usage: node scripts/gen-announcer.mjs [--force] [--lang=en|de|pl]   (all languages without --lang)
// Afterwards `node scripts/announcer-gains.mjs` measures the clips and names the trims (gainDb) that differ.
// Requires espeak-ng and ffmpeg (with libopus) on PATH; ffprobe is used for the summary.
// Line ids and texts are read from src/config/announcer.ts and announcerLocales.ts so there is one source of truth.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const configDir = join(root, 'src', 'config');
const clipDir = join(root, 'public', 'audio', 'announcer');
const force = process.argv.includes('--force');
const only = process.argv.find((a) => a.startsWith('--lang='))?.slice(7);

// espeak-ng voice and speed: English US male voice, slower (145 wpm, default 175) and lower pitch (30, default 50).
// The other languages use the same speaker variant; Polish is a little faster, its lines have more syllables.
const ESPEAK_ARGS = {
  en: ['-v', 'en-us+m3', '-s', '145', '-p', '30'],
  de: ['-v', 'de+m3', '-s', '145', '-p', '30'],
  pl: ['-v', 'pl+m3', '-s', '185', '-p', '30'],
};
// Filter chain: pitch down ~0.9 via asetrate, band-limit to a radio/metal feel,
// slight 2.5 kHz metallic peak, light compression, arena slap echo, trim silence, loudness normalise.
const FILTERS = [
  'aresample=48000',
  'asetrate=43200', // 48000 * 0.9 -> pitch down
  'aresample=48000',
  'highpass=f=90',
  'lowpass=f=7500',
  'equalizer=f=2500:width_type=o:width=1:g=3',
  'acompressor=threshold=-18dB:ratio=3:attack=5:release=80:makeup=2',
  'aecho=0.8:0.6:40|70:0.25|0.15',
  'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.02',
  'areverse',
  'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.02',
  'areverse',
  'loudnorm=I=-16:TP=-1.5:LRA=7',
].join(',');
const OPUS_BITRATE = '36k';

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} failed (${r.status}): ${r.stderr}`);
  return r.stdout;
}

function readLines(lang) {
  const path = join(configDir, lang === 'en' ? 'announcer.ts' : 'announcerLocales.ts');
  let src = readFileSync(path, 'utf8');
  if (lang !== 'en') src = src.split(new RegExp(`^  ${lang}: \\{$`, 'm'))[1]?.split(/^  \},$/m)[0] ?? '';
  const re = lang === 'en' ? /^\s{2}([a-z0-9_]+): \{ text: '([^']*)', priority: \d+, file: /gm : /^\s{4}([a-z0-9_]+): \{ text: '([^']*)', gainDb: /gm;
  const lines = [];
  for (const m of src.matchAll(re)) lines.push({ id: m[1], text: m[2] });
  if (lines.length === 0) throw new Error(`no announcer lines for ${lang} parsed from ${path}`);
  return lines;
}

function durationOf(file) {
  const out = run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  return Number(out.trim());
}

function generate({ id, text }, lang, outDir, tmp) {
  const wav = join(tmp, `${id}.wav`);
  const ogg = join(outDir, `${id}.ogg`);
  run('espeak-ng', [...ESPEAK_ARGS[lang], '-w', wav, text]);
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', wav,
    '-af', FILTERS,
    '-ac', '1', '-ar', '48000',
    '-c:a', 'libopus', '-b:a', OPUS_BITRATE, '-vbr', 'on',
    '-f', 'ogg', ogg,
  ]);
  return ogg;
}

function main(lang) {
  const outDir = lang === 'en' ? clipDir : join(clipDir, lang);
  mkdirSync(outDir, { recursive: true });
  const lines = readLines(lang);
  const tmp = mkdtempSync(join(tmpdir(), 'announcer-'));
  const rows = [];
  let total = 0;
  try {
    for (const l of lines) {
      const ogg = join(outDir, `${l.id}.ogg`);
      let status = 'generated';
      if (existsSync(ogg) && !force) {
        status = 'skipped';
      } else {
        generate(l, lang, outDir, tmp);
      }
      const bytes = statSync(ogg).size;
      total += bytes;
      rows.push({ id: l.id, status, dur: durationOf(ogg), bytes });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  const pad = (s, n) => String(s).padEnd(n);
  console.log(`${pad('id', 16)}${pad('status', 11)}${pad('duration', 10)}bytes`);
  for (const r of rows) {
    console.log(`${pad(r.id, 16)}${pad(r.status, 11)}${pad(r.dur.toFixed(2) + ' s', 10)}${r.bytes}`);
  }
  console.log(`${lang}: ${rows.length} clips, ${(total / 1024).toFixed(1)} KB`);
}

for (const lang of Object.keys(ESPEAK_ARGS)) if (only === undefined || only === lang) main(lang);
