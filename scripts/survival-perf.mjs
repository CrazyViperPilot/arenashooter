// Cost of survival waves in the production build (build first): node scripts/survival-perf.mjs [--maps=foundry,spire] [--quality=balanced]
// Per arena: ordinary, swarm and giant waves plus a full wave with ten bots and reinforcements, one frame per tick. CPU time per
// frame without GPU draws (headless Chromium), frames of a wave start against all others; draw calls, triangles, programs,
// and textures must stay within the budgets and constant. Geometries: three uploads the few quads and weapon batches that first
// become visible during a match at that moment, as in a deathmatch; the count is for information. No statement about frame rate on a Quest 3.
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { installCaptureClock } from './lib/fakeXr.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const value = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const MAPS = value('maps', 'foundry,reactor,spire,temple,district,archive,caravan,caldera,meridian,canyon,academy').split(',');
const QUALITY = value('quality', 'balanced');

async function measure({ mapId, quality }) {
  const game = window.__game, cap = window.__cap;
  game.setSettings({ quality });
  game.holdSim(true);
  cap.draw = true;
  cap.run(true);
  await game.startMatch({ mapId, mode: 'survival', lives: 0, variant: 'classic', difficulty: 'nightmare', seed: 5, spectate: false, dummies: 0 });
  cap.run(false);
  const w = window.__fx.world, me = w.actors[0];
  me.god = true;
  const max = { drawCalls: 0, triangles: 0, alive: 0 }, sets = { programs: new Set(), geometries: new Set(), textures: new Set() }, start = [], rest = [];
  let since = 1e9, waves = 0, spin = 0, tick = 0;
  const gl = document.querySelector('#app canvas').getContext('webgl2');
  const look = () => {
    cap.draw = true;
    cap.frame();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // the software renderer finishes here, not in the next frame
    cap.draw = false;
    const s = game.getState();
    max.drawCalls = Math.max(max.drawCalls, s.drawCalls);
    max.triangles = Math.max(max.triangles, s.triangles);
    for (const k of Object.keys(sets)) sets[k].add(s[k]);
  };
  const frame = () => {
    const before = game.survival().wave, t0 = performance.now();
    game.step(1 / 60);
    cap.draw = false;
    cap.frame();
    const ms = performance.now() - t0;
    if (game.survival().wave !== before) { since = 0; waves++; }
    (since < 90 ? start : rest).push(ms); // the wave appears within its first second and a half
    since++;
    if (++tick % 151 === 0) { game.setYaw(spin += 1.1); look(); }
    max.alive = Math.max(max.alive, w.actors.filter((a, i) => i > 0 && a.alive).length);
  };
  const clear = () => {
    for (let k = 0; k < 60 && game.survival().phase === 'fight'; k++) {
      for (const a of w.actors.slice(1)) if (a.alive) game.teleportActor(a.id, 0, -300, 0);
      for (let i = 0; i < 20; i++) frame();
    }
  };
  for (let i = 0; i < 200; i++) frame();
  start.length = rest.length = 0;
  for (const n of [1, 5, 9, 10, 15, 24]) {
    if (game.survival().phase === 'fight') clear();
    game.nextWave(n);
    for (let i = 0; i < 330; i++) frame();
    clear();
  }
  cap.run(true);
  cap.draw = true;
  const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2); };
  return { waves, ...max, programs: [...sets.programs], geometries: [...sets.geometries], textures: [...sets.textures], start: [q(start, 0.5), q(start, 0.95), q(start, 0.99), q(start, 1)], rest: [q(rest, 0.5), q(rest, 0.95), q(rest, 0.99), q(rest, 1)] };
}

const server = await preview({ preview: { host: '127.0.0.1', port: 4225, strictPort: true } });
let browser, bad = 0;
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = [];
  page.setDefaultTimeout(300000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(installCaptureClock);
  await page.goto(server.resolvedUrls.local[0] + '?autotest=1&player=1');
  await page.waitForFunction(() => window.__game?.ready);
  console.log('arena      waves bots  draws  triangles programs geometries textures | CPU ms wave start p50/p95/p99/max | other frames');
  for (const mapId of MAPS) {
    const r = await page.evaluate(measure, { mapId, quality: QUALITY });
    const ok = r.drawCalls <= 80 && r.triangles <= 150000 && r.programs.length === 1 && r.programs[0] <= 24 && r.textures.length === 1 && r.alive === 10;
    if (!ok) bad++;
    console.log(`${mapId.padEnd(10)} ${String(r.waves).padStart(4)} ${String(r.alive).padStart(4)} ${String(r.drawCalls).padStart(6)} ${String(r.triangles).padStart(10)} ${r.programs.join('/').padStart(8)} ${r.geometries.join('/').padStart(10)} ${r.textures.join('/').padStart(8)} | ${r.start.join(' / ')} | ${r.rest.join(' / ')} ${ok ? '' : 'OUT OF BUDGET OR NOT CONSTANT'}`);
  }
  if (errors.length) throw Error(errors.join('\n'));
} finally {
  await browser?.close();
  await server.close();
}
console.log(bad === 0 ? 'PASS' : 'FAIL');
process.exitCode = bad === 0 ? 0 : 1;
