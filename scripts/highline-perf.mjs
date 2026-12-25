// Budgets of HIGHLINE in the production build (build first): node scripts/highline-perf.mjs
// At every checkpoint, on the hoist and in the flight the view turns all around, level, down and up, in all three presets. Draw calls,
// triangles, programs and textures must stay within the budgets, programs and textures constant. CPU time per frame without GPU
// draws (headless Chromium). No statement about the frame rate on a Quest 3.
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { installCaptureClock } from './lib/fakeXr.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');

async function measure(quality) {
  const game = window.__game, cap = window.__cap;
  game.setSettings({ quality });
  game.holdSim(true);
  cap.draw = true;
  cap.run(true);
  const t = performance.now();
  await game.startMatch({ mode: 'climb', clock: true, moveSpeed: 'standard', seed: 5, spectate: false, dummies: 0 });
  const loadMs = Math.round(performance.now() - t);
  cap.run(false);
  const w = window.__fx.world, { checkpoints, targets } = w.climb.course, times = [];
  const max = { drawCalls: 0, triangles: 0 }, sets = { programs: new Set(), textures: new Set() };
  const gl = document.querySelector('#app canvas').getContext('webgl2');
  const look = () => {
    for (const pitch of [0, -1.1, 0.5]) for (let i = 0; i < 6; i++) {
      game.setYaw((i * Math.PI) / 3); game.setPitch(pitch);
      cap.draw = true;
      cap.frame();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // the software renderer finishes here, not in the next frame
      cap.draw = false;
      const s = game.getState();
      for (const k of Object.keys(max)) max[k] = Math.max(max[k], s[k]);
      for (const k of Object.keys(sets)) sets[k].add(s[k]);
    }
  };
  const frames = (n) => { cap.draw = false; for (let i = 0; i < n; i++) { const t0 = performance.now(); game.step(1 / 60); cap.frame(); times.push(performance.now() - t0); } };
  frames(200);
  times.length = 0;
  for (let i = 0; i < checkpoints.length - 1; i++) {
    const { pos } = checkpoints[i].spawn;
    game.teleport(pos[0], pos[1] + 0.01, pos[2]);
    frames(40);
    if (w.climb.checkpoint !== i) throw Error(`checkpoint ${i} not reached: ${w.climb.checkpoint}`);
    // The nearest balloon that still floats; not every one is in sight from here.
    const near = targets.map((t, k) => [Math.hypot(t[0] - pos[0], t[1] - pos[1], t[2] - pos[2]), k]).filter(([, k]) => w.climb.hit[k] === 0).sort((a, b) => a[0] - b[0])[0];
    game.setPlayerCommand({ aimAt: targets[near[1]], fireHeld: true });
    frames(20);
    game.clearPlayerCommand();
    look();
    if (i === 6) { // the hoist, then a fall from it: dark, and back at the checkpoint
      game.teleport(7.7, 20.01, -14); frames(260); look();
      if (w.actors[0].pos.y < 24) throw Error('the hoist does not rise');
      game.teleport(13, 30, -14); frames(90); look();
      if (w.climb.falls !== 1 || Math.abs(w.actors[0].pos.y - 20) > 0.1) throw Error('a fall does not lead back');
    }
  }
  game.teleport(0, 50.3, 24.5); frames(60); look();
  if (!w.climb.gliding) throw Error('no flight below the tip');
  frames(400);
  const done = w.climb.phase;
  cap.run(true);
  cap.draw = true;
  times.sort((a, b) => a - b);
  const q = (p) => +times[Math.min(times.length - 1, Math.floor(times.length * p))].toFixed(2);
  return { quality, loadMs, done, hits: w.climb.hits, ...max, programs: [...sets.programs], textures: [...sets.textures], cpu: [q(0.5), q(0.95), q(0.99), q(1)] };
}

const server = await preview({ preview: { host: '127.0.0.1', port: 4226, strictPort: true } });
let browser;
const bad = [];
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.setDefaultTimeout(300000);
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()); });
  await page.addInitScript(installCaptureClock);
  await page.goto(server.resolvedUrls.local[0] + '?autotest=1&player=1');
  await page.waitForFunction(() => window.__game?.ready);
  for (const quality of ['balanced', 'performance', 'quality']) {
    const r = await page.evaluate(measure, quality);
    console.log(JSON.stringify(r));
    if (r.drawCalls > 80 || r.triangles > 150000 || r.programs.length !== 1 || r.programs[0] > 24 || r.textures.length !== 1 || r.done !== 'done' || r.hits < 5) bad.push(`${quality}: outside the budgets, not constant or not finished`);
  }
} finally {
  await browser?.close();
  await server.close();
}
if (bad.length) { console.error(bad.map((b) => 'FAIL ' + b).join('\n')); process.exit(1); }
console.log('PASS');
