// Switches between lobby, all arenas and all profiles and fails when anything a match owns survives it.
//   node scripts/final-audit/leaks.mjs [--root=<checkout>] [--rounds=3] [--out=<json>]
// Each round walks lobby → arena → lobby through all seven arenas, the profile changing each time (7 full switches a round).
// Compared are the same stops of the rounds after the first (shared textures, language fonts and caches fill in round one).
import { writeFileSync } from 'node:fs';
import { installGlProbe } from './glProbe.mjs';
import { ARENAS, QUALITIES, value, withGame } from './lib.mjs';

const rounds = Number(value('rounds', 3)), rows = [], fail = [];

/** Page script: living listeners by type, AudioNodes by class, timers and render targets the page has not released. */
function installOwners() {
  const listeners = {}, add = EventTarget.prototype.addEventListener, drop = EventTarget.prototype.removeEventListener;
  // Only targets that outlive a match: a listener on a dropped object goes with it.
  const lasting = (t) => t === window || t === document || t instanceof HTMLElement || t instanceof MediaQueryList || t instanceof Navigator;
  const seen = new WeakMap();
  EventTarget.prototype.addEventListener = function (type, fn, o) {
    const t = this ?? window;
    if (fn && lasting(t)) {
      const key = type + (typeof o === 'object' ? !!o?.capture : !!o), of = seen.get(t) ?? new Map(), set = of.get(key) ?? new Set();
      if (!set.has(fn)) { set.add(fn); listeners[type] = (listeners[type] ?? 0) + 1; }
      of.set(key, set); seen.set(t, of);
    }
    return add.call(this, type, fn, o);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, o) {
    const t = this ?? window, set = seen.get(t)?.get(type + (typeof o === 'object' ? !!o?.capture : !!o));
    if (set?.delete(fn)) listeners[type]--;
    return drop.call(this, type, fn, o);
  };
  const timers = new Set(), si = window.setInterval, ci = window.clearInterval, st = window.setTimeout, ct = window.clearTimeout;
  window.setInterval = (...a) => { const i = si(...a); timers.add(i); return i; };
  window.clearInterval = (i) => { timers.delete(i); ci(i); };
  window.setTimeout = (f, ...a) => { const i = st(() => { timers.delete(i); if (typeof f === 'function') f(); }, ...a); timers.add(i); return i; };
  window.clearTimeout = (i) => { timers.delete(i); ct(i); };
  window.__owners = { listeners: () => Object.values(listeners).reduce((a, b) => a + b, 0), byType: listeners, timers: () => timers.size };
}

await withGame({ root: value('root', '.'), port: Number(value('port', 4233)), width: 480, height: 300, scripts: [[installOwners], [installGlProbe]], flags: ['--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required'] }, async (page) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const count = async (type) => {
    const { result } = await cdp.send('Runtime.evaluate', { expression: `window.${type}?.prototype` });
    if (result.objectId === undefined) return 0;
    const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: result.objectId });
    const { result: n } = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: 'function () { return this.length; }', returnByValue: true });
    await cdp.send('Runtime.releaseObject', { objectId: objects.objectId });
    return n.value;
  };
  const measure = async (round, where) => {
    await page.waitForTimeout(150);
    for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
    const s = await page.evaluate(() => ({ live: { ...window.__gl.live }, state: window.__game.getState(), listeners: window.__owners.listeners(), timers: window.__owners.timers(), voices: window.__game.audioStats() }));
    const { metrics } = await cdp.send('Performance.getMetrics'), m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    const row = {
      round, where, ...Object.fromEntries(Object.entries(s.live).map(([k, v]) => ['gl' + k, v])),
      geometries: s.state.geometries, textures: s.state.textures, programs: s.state.programs, listeners: s.listeners, timers: s.timers, audioNodes: await count('AudioNode'), domNodes: m.Nodes, heapMB: +(m.JSHeapUsedSize / 2 ** 20).toFixed(2),
    };
    rows.push(row);
    console.log(JSON.stringify(row));
  };
  await page.mouse.click(5, 5); // audio may start
  await page.waitForFunction(() => window.__game.audioReady(), null, { timeout: 60000 }).catch(() => console.log('audio not ready'));
  let q = 0;
  for (let round = 1; round <= rounds; round++) {
    for (const map of ARENAS) {
      const quality = QUALITIES[q++ % 3];
      await page.evaluate(async ({ map, quality }) => {
        const g = window.__game;
        g.setSettings({ quality });
        await g.startMatch({ mapId: map, botCount: 7, seed: 5, difficulty: 'nightmare', spectate: false, dummies: 0 });
        g.setGod(true);
        window.__gl.skipDraws = true; // everything but the pixels
        for (let i = 0; i < 12; i++) { g.step(1); g.renderFrame(); }
        window.__gl.skipDraws = false;
        g.endMatch();
      }, { map, quality });
    }
    // Same arena and profile at every measured stop.
    await page.evaluate(async () => { const g = window.__game; g.setSettings({ quality: 'balanced' }); });
    await measure(round, 'lobby');
    await page.evaluate(async () => { const g = window.__game; g.holdSim(true); await g.startMatch({ mapId: 'reactor', botCount: 7, seed: 5, difficulty: 'nightmare', spectate: false, dummies: 0 }); g.renderFrame(); });
    await measure(round, 'match');
    await page.evaluate(() => { window.__game.holdSim(false); window.__game.endMatch(); });
  }
});
for (const where of ['lobby', 'match']) {
  const own = rows.filter((r) => r.where === where), base = own[1];
  for (const r of own.slice(2)) for (const k of Object.keys(r)) {
    if (typeof r[k] !== 'number' || k === 'round') continue;
    const slack = k === 'heapMB' ? 1.5 : k === 'audioNodes' ? 12 : k === 'timers' ? 2 : 0; // running sounds and one-shot timers come and go
    if (r[k] > base[k] + slack) fail.push(`${where}: ${k} grows from ${base[k]} (round 2) to ${r[k]} (round ${r.round})`);
  }
}
if (value('out')) writeFileSync(value('out'), JSON.stringify(rows));
console.log(fail.length === 0 ? `[leaks] PASS: ${rounds * ARENAS.length + rounds} full switches` : `[leaks] FAIL\n${fail.join('\n')}`);
if (fail.length > 0) process.exitCode = 1;
