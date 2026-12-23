// Canvas texture uploads of the HUD during a real match (build first).
//   node scripts/hud-uploads.mjs [--dist=dir] [--seconds=60] [--map=foundry] [--no-xr] [--port=4220]
// A scripted player fights seven bots with all weapons. Clock, seed and commands are fixed, so two builds play the same
// match (compare the event counts in the output) and only the HUD work differs. Draw calls are skipped: this counts
// uploads, it does not measure frame rate.
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { installCaptureClock, installFakeXr } from './lib/fakeXr.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const SECONDS = Number(arg('seconds', 60)), MAP = arg('map', 'foundry');

function installUploadCounter() {
  const log = (window.__uploads = { on: false, frame: new Map(), total: new Map() });
  for (const name of ['texImage2D', 'texSubImage2D']) {
    const original = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function (...args) {
      const src = args[args.length - 1];
      if (log.on && src instanceof HTMLCanvasElement) {
        const key = `${src.width}x${src.height}`, t = log.total.get(key) ?? { uploads: 0, px: 0 };
        t.uploads++;
        t.px += src.width * src.height;
        log.total.set(key, t);
        log.frame.set(key, (log.frame.get(key) ?? 0) + src.width * src.height);
      }
      return original.apply(this, args);
    };
  }
}

async function play({ mapId, seconds }) {
  const game = window.__game, cap = window.__cap, log = window.__uploads;
  cap.run(true);
  await game.startMatch({ mapId, botCount: 7, seed: 3, difficulty: 'hard', fragLimit: 0, timeLimitMin: 0, spectate: false, dummies: 0 });
  cap.run(false);
  cap.draw = false;
  for (let i = 0; i < 240; i++) cap.frame(); // countdown
  const world = window.__fx.world, me = world.actors[0], events = {};
  const WEAPONS = ['pulse', 'shotgun', 'plasma', 'rocket', 'rail'];
  log.on = true;
  let peak = 0;
  for (let f = 0; f < seconds * 60; f++) {
    if (f % 12 === 0) {
      let near = null, best = 1e9;
      for (const b of world.actors) {
        const d = b.pos.distanceTo(me.pos);
        if (b !== me && b.alive && d < best) { best = d; near = b; }
      }
      const phase = Math.floor(f / 120);
      game.setPlayerCommand({
        moveForward: best > 9 ? 1 : 0, moveRight: phase % 2 ? 1 : -1, fireHeld: f % 180 < 130,
        ...(near ? { aimAt: [near.pos.x, near.pos.y + 1.1, near.pos.z] } : {}),
      });
    }
    if (f % 300 === 0) for (const w of WEAPONS) if (me.alive) game.give(w);
    if (f % 240 === 0) game.selectWeapon(WEAPONS[(f / 240) % 5]);
    log.frame.clear();
    cap.frame();
    let px = 0;
    for (const v of log.frame.values()) px += v;
    peak = Math.max(peak, px);
    if (f % 600 === 599) await new Promise((r) => setTimeout(r, 0)); // respawn fades wait for promises
  }
  log.on = false;
  for (const a of world.actors) { events.frags = (events.frags ?? 0) + a.kills; events.deaths = (events.deaths ?? 0) + a.deaths; }
  events.ownKills = me.kills;
  events.ownDeaths = me.deaths;
  const panels = Object.fromEntries([...log.total].map(([k, t]) => [k, +(t.uploads / seconds).toFixed(2)]));
  let uploads = 0, px = 0;
  for (const t of log.total.values()) { uploads += t.uploads; px += t.px; }
  return { events, uploadsPerSecond: +(uploads / seconds).toFixed(2), megapixelsPerSecond: +(px / seconds / 1e6).toFixed(2), peakMegapixelsPerFrame: +(peak / 1e6).toFixed(2), panels };
}

const server = await preview({ build: { outDir: arg('dist', 'dist') }, preview: { host: '127.0.0.1', port: Number(arg('port', 4220)), strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const xr of process.argv.includes('--no-xr') ? [false] : [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.setDefaultTimeout(600000);
    page.on('pageerror', (e) => { console.error(e.message); process.exitCode = 1; });
    await page.addInitScript(installCaptureClock);
    await page.addInitScript(installUploadCounter);
    if (xr) await page.addInitScript(installFakeXr, { eyeWidth: 1680, eyeHeight: 1760 });
    await page.goto(server.resolvedUrls.local[0] + '?autotest=1&player=1');
    await page.waitForFunction(() => window.__game?.ready);
    if (xr) {
      await page.evaluate(() => document.querySelector('[data-testid="enter-vr"]').click());
      await page.waitForFunction(() => document.querySelector('#app canvas').width > 3000);
    }
    console.log(JSON.stringify({ mode: xr ? 'xr' : 'desktop', map: MAP, seconds: SECONDS, ...(await page.evaluate(play, { mapId: MAP, seconds: SECONDS })) }));
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
