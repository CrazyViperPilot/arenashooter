// Checks the developer view on the built game, with a simulated two-eye device: absent by default, records one entry per match
// with the counts of ONE eye, readable in the headset, exportable from the window, cheap.
//   node scripts/final-audit/diagnostics.mjs [--root=<checkout>] [--port=4235]     pictures: test-results/final-audit/diagnostics/
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { installCaptureClock, installFakeXr } from '../lib/fakeXr.mjs';
import { value, withGame } from './lib.mjs';

const root = value('root', '.'), port = Number(value('port', 4235)), dir = 'test-results/final-audit/diagnostics';
mkdirSync(dir, { recursive: true });
const eye = { eyeWidth: 512, eyeHeight: 560 }, scripts = [[installCaptureClock], [installFakeXr, eye]];

const play = (map, frames, draw = false) => `(async () => {
  const g = window.__game, cap = window.__cap;
  cap.run(true);
  await g.startMatch({ mapId: '${map}', botCount: 7, seed: 3, difficulty: 'nightmare', spectate: false, dummies: 0 });
  cap.run(false);
  g.setGod(true);
  cap.draw = ${draw};
  for (let i = 0; i < 300; i++) cap.frame(1000 / 72); // countdown
  const t = [];
  for (let i = 0; i < ${frames}; i++) { const a = performance.now(); cap.frame(i % 100 === 99 ? 2000 / 72 : 1000 / 72); t.push(performance.now() - a); }
  cap.draw = true;
  cap.frame(0.01);
  return t.sort((a, b) => a - b)[t.length >> 1];
})()`;
const enterVr = async (page) => {
  await page.evaluate(() => document.querySelector('[data-testid="enter-vr"]').click());
  await page.waitForFunction(() => window.__xrDevice.session !== null);
  await page.waitForTimeout(400);
};

let off = 0;
await withGame({ root, port, width: 1024, height: 560, query: '?autotest=1&player=1', scripts }, async (page) => {
  assert.equal(await page.evaluate(() => window.__game.perf()), null, 'off by default');
  assert.equal(await page.locator('[data-testid="perf"]').count(), 0);
  await enterVr(page);
  off = await page.evaluate(play('foundry', 600));
});

await withGame({ root, port, width: 1024, height: 560, query: '?autotest=1&player=1&perf=1', scripts }, async (page) => {
  await enterVr(page);
  const on = await page.evaluate(play('foundry', 600));
  console.log(`frame loop without drawing: ${off.toFixed(2)} ms off, ${on.toFixed(2)} ms on`);
  await page.screenshot({ path: `${dir}/headset.png` });
  await page.evaluate(play('temple', 200));
  const records = await page.evaluate(() => window.__game.perf()), last = await page.evaluate(() => window.__game.getState());
  const [a, b] = records.slice(-2);
  console.log(JSON.stringify(a, null, 1));
  assert.deepEqual([a.arena, b.arena, a.mode], ['foundry', 'temple', 'headset']);
  assert.equal(a.targetHz, 72);
  assert.ok(Math.abs(a.frameMs.median - 13.9) <= 0.1 && Math.abs(a.frameMs.p99 - 13.9) <= 0.1 && Math.abs(a.frameMs.max - 27.8) <= 0.1, 'frame times');
  assert.equal(a.lateFrames, 6, 'late frames');
  assert.ok(b.drawCallsPerEye.max <= 80 && b.drawCallsPerEye.max * 2 >= last.drawCalls, 'one eye');
  assert.ok(a.activeBots.max === 7 && a.projectiles.max > 0 && a.textureMB > 5 && a.framebuffer.width > 0);
  await page.evaluate(() => { window.__cap.run(true); return window.__xrDevice.session.end(); });
  await page.waitForTimeout(300);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save report' }).evaluate((b) => b.click())]);
  const saved = JSON.parse(readFileSync(await download.path(), 'utf8'));
  assert.ok(/^arenashooter-perf-.*\.json$/.test(download.suggestedFilename()) && saved.records.some((r) => r.arena === 'temple' && r.framebuffer.width > 0));
  await page.screenshot({ path: `${dir}/window.png` });
  console.log('[diagnostics] PASS');
});
await withGame({ root, port, width: 640, height: 360, scripts: [] }, async (page) => {
  const seen = await page.evaluate(() => {
    const g = window.__game, out = [g.perf() !== null];
    g.setSettings({ showStats: true }); out.push(g.perf() !== null);
    g.setSettings({ showStats: false }); out.push(g.perf() !== null || document.querySelector('[data-testid="perf"]') !== null);
    return out;
  });
  assert.deepEqual(seen, [false, true, false]);
  console.log('[diagnostics] settings switch PASS');
});
