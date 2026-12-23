// Garbage of a running match: bytes allocated per simulated second by the frame path (60 Hz sim, 72 Hz views), and who makes them.
//   node scripts/final-audit/alloc.mjs [--root=<checkout>] [--maps=...] [--port=4236] [--perf]   (--perf: developer view switched on)
import { installGlProbe } from './glProbe.mjs';
import { ARENAS, list, value, withGame } from './lib.mjs';

const SECONDS = 20, perf = process.argv.includes('--perf');
await withGame({ root: value('root', '.'), port: Number(value('port', 4236)), width: 320, height: 200, query: `?autotest=1&player=1${perf ? '&perf=1' : ''}`, scripts: [[installGlProbe]] }, async (page) => {
  await page.waitForFunction(() => window.__game.audioReady(), null, { timeout: 60000 }); // the sound bank is rendered in the background
  const cdp = await page.context().newCDPSession(page);
  for (const map of list('maps', ARENAS)) {
    const run = (s) => page.evaluate(({ s }) => {
      const g = window.__game;
      for (let i = 0, next = 0; i < s * 60; i++) { g.step(1 / 60); while (next <= i / 60) { g.renderFrame(); next += 1 / 72; } }
    }, { s });
    await page.evaluate(async (map) => {
      const g = window.__game;
      g.holdSim(true);
      await g.startMatch({ mapId: map, botCount: 7, seed: 4, difficulty: 'nightmare', spectate: false, dummies: 0 });
      g.setGod(true);
      window.__gl.skipDraws = true;
    }, map);
    await run(25); // compiled code allocates far less than cold code
    await cdp.send('HeapProfiler.collectGarbage');
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    await run(SECONDS);
    const { profile } = await cdp.send('HeapProfiler.stopSampling');
    const by = new Map();
    let total = 0;
    (function walk(n) {
      const own = n.selfSize;
      total += own;
      by.set(n.callFrame.functionName || '(anonymous)', (by.get(n.callFrame.functionName || '(anonymous)') ?? 0) + own);
      n.children.forEach(walk);
    })(profile.head);
    const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${(v / SECONDS / 1024).toFixed(0)}`);
    console.log(`${map}: ${(total / SECONDS / 1024).toFixed(0)} KB per second of play; top (KB/s): ${top.join(', ')}`);
  }
});
