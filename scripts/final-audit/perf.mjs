// What a frame costs, per arena and profile, measured on the built game with fixed cameras and a real seven-bot match.
//   node scripts/final-audit/perf.mjs <label> [--root=<checkout>] [--maps=...] [--quality=...] [--mode=calls,time,overdraw,stereo]
// calls    WebGL calls, state changes and uploads per rendered frame (desktop, one eye)
// time     software renderer (SwiftShader) milliseconds per frame; only comparable on the same machine, never a Quest number
// overdraw shaded fragments per pixel (sky apart), from the depth test the GPU would do as well
// Counting modes do not depend on the load of the machine and may run side by side (own --port); `time` must run alone.
// stereo   the real WebXR path with a simulated two-eye device: calls per headset frame
import { mkdirSync, writeFileSync } from 'node:fs';
import { installCaptureClock, installFakeXr } from '../lib/fakeXr.mjs';
import { installGlProbe } from './glProbe.mjs';
import { ARENAS, installFrozenClock, list, QUALITIES, value, withGame } from './lib.mjs';
import { auditViews } from './views.mjs';

const label = process.argv[2];
if (!/^[\w-]+$/.test(label ?? '')) throw Error('Expected a simple output label');
const root = value('root', '.'), port = Number(value('port', 4232));
const maps = list('maps', ARENAS), qualities = list('quality', QUALITIES), modes = list('mode', ['calls', 'time', 'overdraw', 'stereo']);
const all = await auditViews(root, maps);
// Ten places per arena: spawns, crossings, high ground, bots near and far.
const views = Object.fromEntries(maps.map((m) => [m, all[m].filter((v) => /^(spawn-0[147]|centre-|platform-[12]|bots-)/.test(v.name))]));
const rows = [];

function inPage({ mode, map, quality, views }) {
  const game = window.__game, probe = window.__gl, gl = document.querySelector('#app canvas').getContext('webgl2');
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  return (async () => {
    game.holdSim(true);
    game.setSettings({ quality, showStats: false, language: 'en' });
    const t0 = performance.now();
    await game.startMatch({ mapId: map, botCount: 7, seed: 3, difficulty: 'nightmare', spectate: false, dummies: 0 });
    const loadMs = performance.now() - t0;
    window.__clock?.freeze(60000);
    const real = window.__clock?.real ?? (() => performance.now());
    game.step(4.2);
    game.setGod(true);
    const look = (v) => {
      game.teleport(v.eye[0], v.eye[1] - 1.6, v.eye[2]); game.setYaw(v.yaw); game.setPitch(v.pitch);
      const bots = game.getState().actors.filter((a) => a.kind === 'bot');
      bots.forEach((b, i) => { const p = v.bots?.[i]; if (p) game.teleportActor(b.id, p[0], p[1] + 0.01, p[2]); });
    };
    const out = [], px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    const read = () => { gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px); let n = 0; for (let i = 0; i < px.length; i += 4) n += px[i]; return n / (px.length / 4) / 8; };
    for (const v of views) {
      look(v);
      for (let i = 0; i < 4; i++) game.renderFrame();
      const row = { view: v.name };
      if (mode === 'calls') {
        probe.reset();
        probe.skipDraws = true; // counted, but not drawn
        for (let i = 0; i < 30; i++) { game.step(1 / 60); game.renderFrame(); }
        probe.skipDraws = false;
        for (const k in probe.c) row[k] = +(probe.c[k] / 30).toFixed(2);
        const s = game.getState();
        Object.assign(row, { triangles: s.triangles, drawCalls: s.drawCalls, programCount: s.programs, textureCount: s.textures, geometries: s.geometries });
      } else if (mode === 'time') {
        // CPU part of a frame: everything but the driver's drawing.
        probe.skipDraws = true;
        const c = [];
        for (let i = 0; i < 40; i++) { const a = real(); game.renderFrame(); c.push(real() - a); }
        probe.skipDraws = false;
        row.cpuMs = +median(c).toFixed(3);
        const t = [];
        for (let i = 0; i < 5; i++) { const a = real(); game.renderFrame(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(real() - a); }
        row.ms = +median(t).toFixed(2);
      } else {
        gl.clearColor(0, 0, 0, 0);
        const clear = gl.clearColor;
        gl.clearColor = () => {}; // the themes' background must not count
        clear.call(gl, 0, 0, 0, 0);
        probe.only = 'all'; game.renderFrame(); row.all = +read().toFixed(3);
        // The sky alone, but behind the walls that hide it: everything minus everything without it.
        probe.only = 'rest'; game.renderFrame(); row.sky = +(row.all - read()).toFixed(3);
        probe.only = 'all';
        delete gl.clearColor;
      }
      out.push(row);
    }
    window.__clock?.freeze(null);
    return { loadMs: +loadMs.toFixed(0), views: out };
  })();
}

for (const mode of modes.filter((m) => m !== 'stereo')) {
  const [w, h] = mode === 'time' ? [960, 720] : [640, 480];
  await withGame({ root, port, width: w, height: h, scripts: [[installFrozenClock], [installGlProbe, { overdraw: mode === 'overdraw' }]] }, async (page) => {
    for (const map of maps) for (const quality of qualities) {
      const r = await page.evaluate(inPage, { mode, map, quality, views: mode === 'time' ? views[map].filter((v) => /^(spawn-01|centre-N|platform-1|bots-near)$/.test(v.name)) : views[map] });
      rows.push({ mode, map, quality, ...r });
      const avg = (k) => (r.views.reduce((a, v) => a + v[k], 0) / r.views.length).toFixed(2), max = (k) => Math.max(...r.views.map((v) => v[k]));
      console.log(mode, map, quality, mode === 'calls'
        ? `draws ${avg('draws')} (max ${max('drawCalls')}) tris max ${max('triangles')} programs ${max('programCount')} switches ${avg('programs')} uniforms ${avg('uniforms')} uploads ${avg('uploads')} (${(+avg('uploadBytes') / 1024).toFixed(1)} KB) texUploads ${avg('texUploads')} load ${r.loadMs} ms`
        : mode === 'time' ? `${avg('ms')} ms (max ${max('ms')}), without drawing ${avg('cpuMs')} ms` : `shaded ${avg('all')} per pixel, sky ${avg('sky')}`);
    }
  });
}

if (modes.includes('stereo')) await withGame({ root, port, width: 640, height: 360, query: '?autotest=1&player=1', scripts: [[installCaptureClock], [installFakeXr, { eyeWidth: 320, eyeHeight: 352 }], [installGlProbe]] }, async (page) => {
  await page.evaluate(() => document.querySelector('[data-testid="enter-vr"]').click());
  await page.waitForFunction(() => window.__xrDevice.session !== null);
  await page.waitForTimeout(400);
  for (const map of maps) for (const quality of qualities) {
    const r = await page.evaluate(async ({ map, quality, views }) => {
      const game = window.__game, cap = window.__cap, probe = window.__gl;
      cap.run(true);
      game.holdSim(true);
      game.setSettings({ quality });
      await game.startMatch({ mapId: map, botCount: 7, seed: 3, difficulty: 'nightmare', spectate: false, dummies: 0 });
      cap.run(false);
      game.step(4.2);
      game.setGod(true);
      cap.draw = false;
      const out = [];
      for (const v of views) {
        game.teleport(v.eye[0], v.eye[1] - 1.6, v.eye[2]); game.setYaw(v.yaw);
        for (let i = 0; i < 3; i++) cap.frame();
        probe.reset();
        for (let i = 0; i < 12; i++) { game.step(1 / 60); cap.frame(); }
        const s = game.getState(), row = { view: v.name, drawCalls: s.drawCalls, triangles: s.triangles };
        for (const k in probe.c) row[k] = +(probe.c[k] / 12).toFixed(2);
        out.push(row);
      }
      cap.draw = true;
      cap.run(true);
      return { views: out };
    }, { map, quality, views: views[map] });
    rows.push({ mode: 'stereo', map, quality, ...r });
    const max = (k) => Math.max(...r.views.map((v) => v[k]));
    console.log('stereo', map, quality, `both eyes: draw calls max ${max('drawCalls')}, triangles max ${max('triangles')}, texture uploads ${max('texUploads')}`);
  }
});
mkdirSync('test-results/final-audit', { recursive: true });
writeFileSync(`test-results/final-audit/perf-${label}.json`, JSON.stringify(rows));
