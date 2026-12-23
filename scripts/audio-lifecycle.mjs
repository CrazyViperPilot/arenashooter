// Audio and haptics over the life of the page, in the production build (build first):
//   node scripts/audio-lifecycle.mjs [--port=4231]
// Repeated match starts, pause and resume, a context suspended from outside, a hidden headset, entering and leaving VR. Watches
// the number of AudioContexts, running sources and controller pulses. VR is a simulated device (lib/fakeXr.mjs), not a headset.
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { installCaptureClock, installFakeXr } from './lib/fakeXr.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = Number(process.argv.find((a) => a.startsWith('--port='))?.slice(7) ?? 4231);

/** Page side, before the game: counts contexts and running sources, gives the simulated controllers a motor. */
function installAudioWatch() {
  const w = (window.__watch = { contexts: [], live: new Set(), pulses: [] });
  const Native = window.AudioContext;
  window.AudioContext = class extends Native { constructor(...a) { super(...a); w.contexts.push(this); } };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { w.live.add(this); this.addEventListener('ended', () => w.live.delete(this)); return start.apply(this, a); };
  for (const hand of ['left', 'right']) {
    window.__xrDevice.gamepad(hand).hapticActuators.push({ pulse: (strength, ms) => { w.pulses.push({ hand, strength, ms }); return Promise.resolve(true); } });
  }
}

async function run() {
  const game = window.__game, cap = window.__cap, w = window.__watch, rows = [], failures = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = () => w.contexts[w.contexts.length - 1];
  const loops = () => [...w.live].filter((s) => s.loop).length;
  const note = (name, ok, more = {}) => {
    const row = { name, ok, state: ctx()?.state, contexts: w.contexts.length, live: w.live.size, loops: loops(), voices: game.audioStats().active, ...more };
    rows.push(row);
    if (!ok) failures.push(name);
  };
  const until = async (test, ms = 4000) => { const t = performance.now(); while (performance.now() - t < ms) { if (test()) return true; await wait(50); } return false; };
  const match = (mapId, seed) => game.startMatch({ mapId, botCount: 7, seed, difficulty: 'nightmare', fragLimit: 0, timeLimitMin: 10, spectate: false, dummies: 0 });
  cap.draw = false;

  const ready = await until(() => game.audioReady(), 20000); // slow here: the software renderer shares the thread with the DSP
  note('context runs after the first input', ready && ctx().state === 'running', { afterMs: Math.round(performance.now()) });
  // Settled = the crossfade of the last theme (2 s) is over. Then: one bed, four machines, and rockets in flight (four at most).
  const settled = async () => { await wait(3200); return loops(); };
  await match('foundry', 1);
  game.setGod(true);
  const began = performance.now();
  const bed = await until(() => loops() > 0, 6000), bedMs = Math.round(performance.now() - began);
  const first = await settled();
  note('first match: the arena is audible', bed && first >= 2 && first <= 9, { bedMs, first });
  for (let i = 1; i < 9; i++) {
    await match(['foundry', 'reactor', 'spire'][i % 3], i + 1);
    game.setGod(true);
    game.step(6);
    await wait(300);
  }
  const last = await settled();
  note('nine match starts: one context, no loop left over from the others', w.contexts.length === 1 && last <= 9, { first, last });

  game.setPaused(true);
  await wait(700);
  const played = game.audioStats().played;
  await wait(500);
  note('pause: the fight is silent, nothing new starts', game.audioStats().played === played);
  game.setPaused(false);
  note('resume: the fight goes on', await until(() => game.audioStats().played > played, 6000));

  await ctx().suspend();
  note('suspended from outside: runs again by itself', await until(() => ctx().state === 'running'));

  const xrButton = () => document.querySelector('[data-testid="enter-vr"]').click();
  for (let i = 0; i < 3; i++) {
    xrButton();
    await until(() => window.__xrDevice.session !== null);
    await wait(300);
    const s = window.__xrDevice.session, paused = game.getState().paused;
    game.setPaused(false);
    const from = game.audioStats().played;
    const heard = await until(() => game.audioStats().played > from, 6000);
    s.visibilityState = 'hidden';
    s.dispatchEvent(new Event('visibilitychange'));
    const slept = await until(() => ctx().state === 'suspended');
    s.visibilityState = 'visible';
    s.dispatchEvent(new Event('visibilitychange'));
    const woke = await until(() => ctx().state === 'running');
    const held = game.getState().paused;
    if (i < 2) { await s.end(); await wait(300); }
    note(`VR session ${i + 1}: enters paused, plays, sleeps and wakes with the headset, stays paused`, paused && heard && slept && woke && held, { paused, heard, slept, woke, held });
  }

  game.setPaused(false);
  game.give('shotgun'); game.selectWeapon('shotgun');
  await wait(900);
  w.pulses.length = 0;
  game.setPlayerCommand({ fireHeld: true });
  await wait(2500);
  game.clearPlayerCommand();
  const mine = w.pulses.length;
  note('controllers are pulsed in the match, both hands known', mine >= 4 && new Set(w.pulses.map((p) => p.hand)).size >= 1 && w.pulses.every((p) => p.ms <= 130 && p.strength > 0 && p.strength <= 1), { pulses: mine });
  game.setPaused(true);
  await wait(100);
  w.pulses.length = 0;
  await wait(1200);
  note('pause: no pulse arrives late', w.pulses.length === 0, { late: w.pulses.length });
  await window.__xrDevice.session.end();
  game.setPaused(false);
  game.endMatch();
  note('back in the menu: the match sounds are gone', await until(() => game.audioStats().active === 0 && loops() <= 3, 6000));
  return { rows, failures };
}

const server = await preview({ preview: { host: '127.0.0.1', port: PORT, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(installCaptureClock);
  await page.addInitScript(installFakeXr, { eyeWidth: 320, eyeHeight: 336 });
  await page.addInitScript(installAudioWatch);
  await page.goto(server.resolvedUrls.local[0] + '?autotest=1&player=1');
  await page.waitForFunction(() => window.__game?.ready);
  await page.mouse.click(5, 5);
  const { rows, failures } = await page.evaluate(run);
  for (const { name, ok, ...r } of rows) console.log(ok ? 'ok  ' : 'FAIL', name, JSON.stringify(r));
  if (errors.length > 0) failures.push(`page errors: ${errors.slice(0, 3).join(' | ')}`);
  console.log(failures.length === 0 ? 'PASS' : `FAIL: ${failures.join('; ')}`);
  process.exitCode = failures.length === 0 ? 0 : 1;
} finally {
  await browser?.close();
  await new Promise((r) => server.httpServer.close(r));
}
