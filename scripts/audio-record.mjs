// Records and measures the game's audio offline and reproducibly (docs/audio-gamefeel/README.md).
//   node scripts/audio-record.mjs <label> [--root=<checkout>] [--only=bank,scenes,match,ambience,spatial]
// Writes WAV files and measurements.json to test-results/audio/<label>/. `--root` points at another checkout, for example a
// worktree of origin/main, so that two revisions are recorded with exactly the same script. Takes under a minute.
import { mkdirSync, writeFileSync } from 'node:fs';
import { decode, LAB_RATE, openLab } from './lib/audioLab.mjs';
import { db, measure, percentile, samplePeak, spectrum, windows, writeWav } from './lib/audioMeter.mjs';
import { SCENES } from './lib/audioScenes.mjs';

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const label = process.argv[2];
if (!/^[\w-]+$/.test(label ?? '') || label.startsWith('--')) throw Error('Expected a simple output label');
const only = arg('only')?.split(',');
const on = (part) => only === undefined || only.includes(part);
const dir = `test-results/audio/${label}`;
mkdirSync(dir, { recursive: true });
const r1 = (v) => Math.round(v * 10) / 10;
const out = {};
const lab = await openLab(arg('root'));

async function bank() {
  const { ms, megabytes, sounds } = await lab.run('bank');
  const rows = sounds.map((s) => {
    const v = s.variants.map(decode), g = 20 * Math.log10(s.gain);
    // loudness of the loudest 0.1 s: what a short sound feels like, and the figure the mix table is built on
    const loud = Math.max(...v.map((x) => Math.max(...windows([x], s.sampleRate, 0.1))));
    const sp = spectrum(v[0], s.sampleRate);
    return { id: s.id, variants: v.length, seconds: v[0].length / s.sampleRate, gainDb: r1(g), loudness: r1(loud), level: r1(loud + g), peakDb: r1(db(samplePeak(v)) + g), centroid: Math.round(sp.centroid), bands: sp.bands.map(r1), priority: s.priority, ref: s.ref, maxVoices: s.maxVoices };
  });
  mkdirSync(`${dir}/bank`, { recursive: true });
  for (const s of sounds) s.variants.forEach((v, i) => writeWav(`${dir}/bank/${s.id}${s.variants.length > 1 ? '-' + i : ''}.wav`, [decode(v)], s.sampleRate));
  out.bank = { renderMs: Math.round(ms), megabytes: r1(megabytes), sounds: rows };
}

async function scenes() {
  out.scenes = {};
  await Promise.all(Object.entries(SCENES).map(async ([name, scene]) => {
    const ch = (await lab.run('scene', scene)).map(decode);
    writeWav(`${dir}/${name}.wav`, ch, LAB_RATE);
    out.scenes[name] = measure(ch, LAB_RATE);
  }));
}

const ARENAS = ['foundry', 'reactor', 'spire'];
async function match() {
  out.match = {};
  await Promise.all(ARENAS.map(async (mapId) => {
    const seconds = 48, r = await lab.run('match', { mapId, seconds, seed: 3, bots: 7 });
    const ch = r.channels.map(decode);
    const reduction = r.reduction.slice(30); // the meter of a DynamicsCompressorNode starts at about −31 dB and settles within 0.3 s
    writeWav(`${dir}/match-${mapId}.wav`, ch, LAB_RATE);
    out.match[mapId] = {
      ...measure(ch, LAB_RATE), voicesMedian: percentile(r.voices, 0.5), voicesPeak: Math.max(...r.voices), sourcesMedian: percentile(r.sources, 0.5), sourcesPeak: Math.max(...r.sources),
      played: r.stats.played, stolen: r.stats.stolen, dropped: r.stats.dropped, culled: r.stats.culled,
      reductionMedianDb: percentile(reduction, 0.5), reductionMaxDb: Math.min(...reduction), nodes: r.nodes, events: r.counts, sounds: r.ids, lines: r.lines,
    };
  }));
}

async function ambience() {
  out.ambience = {};
  await Promise.all(ARENAS.map(async (mapId) => {
    const eye = mapId === 'foundry' ? [-10, 1.6, 0] : mapId === 'reactor' ? [0, 1.6, 14] : [0, 1.6, 16];
    const ch = (await lab.run('scene', { mapId, seconds: 40, eye, script: [], ambience: true })).map(decode);
    writeWav(`${dir}/ambience-${mapId}.wav`, ch, LAB_RATE);
    out.ambience[mapId] = { ...measure(ch, LAB_RATE), centroid: Math.round(spectrum(ch[0], LAB_RATE).centroid) };
  }));
}

async function spatial() {
  const eye = 1.6, slot = 1.2;
  const run = async (id, points, priority) => {
    const [l, r] = (await lab.run('positions', { id, points, slot, priority })).map(decode);
    return points.map((_, i) => {
      const a = Math.floor((i * slot + 0.02) * LAB_RATE), b = a + Math.floor(slot * LAB_RATE), L = l.subarray(a, b), R = r.subarray(a, b);
      const e = (x) => Math.max(...windows([x], LAB_RATE, 0.1)), sum = Float32Array.from(L, (v, k) => v + R[k]);
      const s = spectrum(sum, LAB_RATE);
      return { left: r1(e(L)), right: r1(e(R)), level: r1(Math.max(...windows([L, R], LAB_RATE, 0.1))), centroid: Math.round(s.centroid) };
    });
  };
  const circle = Array.from({ length: 8 }, (_, i) => [Math.round(Math.sin((i * Math.PI) / 4) * 80) / 10, eye, Math.round(-Math.cos((i * Math.PI) / 4) * 80) / 10]);
  const heights = [-6, -3, 0, 3, 6].map((h) => [0, eye + h, -6]);
  const distances = [2, 5, 10, 20, 30, 45].map((d) => [0, eye, -d]);
  const [az, azLow, el, elLow, shot, boom, step] = await Promise.all([run('pulse_fire', circle, 70), run('pulse_fire', circle, 20), run('pulse_fire', heights, 70), run('pulse_fire', heights, 20), run('pulse_fire', distances), run('explosion', distances), run('footstep_metal', distances)]);
  out.spatial = {
    azimuthDeg: circle.map((_, i) => i * 45), hrtf: az, panned: azLow, heights: heights.map((p) => p[1] - eye), hrtfHeight: el, pannedHeight: elLow,
    metres: distances.map((p) => -p[2]), pulse: shot, explosion: boom, footstep: step,
  };
}

const t0 = Date.now();
try {
  for (const [name, f] of Object.entries({ bank, scenes, match, ambience, spatial })) if (on(name)) await f();
} finally {
  await lab.close();
}
writeFileSync(`${dir}/measurements.json`, JSON.stringify(out, null, 1));
if (out.bank) {
  console.log(`bank: ${out.bank.sounds.length} sounds, ${out.bank.megabytes} MB, ${out.bank.renderMs} ms`);
  console.log('id'.padEnd(22), 'var  sec  gain  loud  level  peak  centroid  <120 <500 <2k <6k <16k');
  for (const s of out.bank.sounds) console.log(s.id.padEnd(22), s.variants, s.seconds.toFixed(2).padStart(6), String(s.gainDb).padStart(6), String(s.loudness).padStart(6), String(s.level).padStart(6), String(s.peakDb).padStart(6), String(s.centroid).padStart(6), ' ', s.bands.join(' '));
}
for (const part of ['scenes', 'match', 'ambience']) if (out[part]) for (const [k, v] of Object.entries(out[part])) console.log(k.padEnd(18), `I ${v.integratedLufs}  M ${v.momentaryMax}  med ${v.momentaryMedian}  peak ${v.samplePeakDb}  tp ${v.truePeakDb}  over ${v.samplesOverFullScale}`, v.played === undefined ? '' : `voices ${v.voicesMedian}/${v.voicesPeak} sources ${v.sourcesMedian}/${v.sourcesPeak} played ${v.played} stolen ${v.stolen} dropped ${v.dropped} culled ${v.culled} GR ${v.reductionMedianDb}/${v.reductionMaxDb}`);
if (out.spatial) for (const [k, v] of Object.entries(out.spatial)) console.log(k.padEnd(12), typeof v[0] === 'object' ? v.map((x) => `${x.left}/${x.right} ${x.centroid}`).join(' | ') : v.join(' '));
console.log(`${dir} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
