// Headless smoke test: builds, serves dist via `vite preview`, loads the page
// in Chromium (SwiftShader WebGL), runs __game.runSmoke() and fails on console / page errors
// or when the SmokeStats assertions below do not hold.
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 4173;
const URL = `http://localhost:${PORT}/?autotest=1`;
const READY_TIMEOUT_MS = 20_000;

// SmokeStats limits (ARCHITECTURE §11.2, M1-M3).
const MAX_DRAW_CALLS = 120; // proto scripted run (every effect live, no bots)
const ARENAS = ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'];
const ARENA_MAX_DRAW_CALLS = 80; // arena with 3 bots + effects (TASKS T3.R budget)
const ARENA_MAX_TRIANGLES = 250_000;
const ARENA_MAX_PROGRAMS = 24; // ARCHITECTURE §2.3 target (hard limit 32); balanced preset measures 21-23 (T5.1)
const LEAK_TOLERANCE = 1.1; // geometries / textures after load #2 vs load #1
// `npm run smoke -- --firefight`: additionally runs the 60 s scripted firefight (M2 review perf soak, ~30 s wall time).
const FIREFIGHT = process.argv.includes('--firefight');
const FIREFIGHT_MAX_DRAW_CALLS = 60; // proto with every effect live (TASKS T2.R)
// `npm run smoke -- --perf`: additionally 10 Nightmare bots per arena for 60 s, a render every 0.5 s of sim time
// (TASKS T3.R perf: draw calls <= 80, particle pools not exhausted).
const PERF = process.argv.includes('--perf');

const log = (...args) => console.log('[smoke]', ...args);

async function waitForServer(url, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not respond at ${url} within ${timeoutMs} ms`);
}

function assertStats(stats) {
  const failures = [];
  if (!(stats.kills >= 1)) failures.push(`kills ${stats.kills} < 1`);
  if (stats.nan !== false) failures.push('nan !== false');
  const ev = stats.eventCounts ?? {};
  if (!((ev.pickup ?? 0) >= 1)) failures.push(`eventCounts.pickup ${ev.pickup ?? 0} < 1`);
  if (!((ev.jumpPad ?? 0) >= 1)) failures.push(`eventCounts.jumpPad ${ev.jumpPad ?? 0} < 1`);
  if (!((ev.projectileHit ?? 0) >= 1)) failures.push(`eventCounts.projectileHit ${ev.projectileHit ?? 0} < 1`);
  if (!(stats.drawCallsPeak <= MAX_DRAW_CALLS)) failures.push(`drawCallsPeak ${stats.drawCallsPeak} > ${MAX_DRAW_CALLS}`);
  if (!(stats.particlePeak.additive < 512 && stats.particlePeak.alpha < 64)) failures.push(`particle pool exhausted ${JSON.stringify(stats.particlePeak)}`);
  if (!(stats.drawCalls <= MAX_DRAW_CALLS)) failures.push(`drawCalls ${stats.drawCalls} > ${MAX_DRAW_CALLS}`);
  if (stats.programs !== stats.programsStart) failures.push(`shader programs changed during the match: ${stats.programsStart} -> ${stats.programs}`);
  return failures;
}

function assertArena(stats) {
  const failures = [];
  if (!(stats.frags >= 1)) failures.push(`${stats.map}: frags ${stats.frags} < 1`);
  if (stats.nan !== false) failures.push(`${stats.map}: nan !== false`);
  if (!(stats.drawCallsPeak <= ARENA_MAX_DRAW_CALLS)) failures.push(`${stats.map}: drawCallsPeak ${stats.drawCallsPeak} > ${ARENA_MAX_DRAW_CALLS}`);
  if (!(stats.drawCalls <= ARENA_MAX_DRAW_CALLS)) failures.push(`${stats.map}: drawCalls ${stats.drawCalls} > ${ARENA_MAX_DRAW_CALLS}`);
  if (!(stats.triangles <= ARENA_MAX_TRIANGLES)) failures.push(`${stats.map}: triangles ${stats.triangles} > ${ARENA_MAX_TRIANGLES}`);
  if (!(stats.programs <= ARENA_MAX_PROGRAMS)) failures.push(`${stats.map}: programs ${stats.programs} > ${ARENA_MAX_PROGRAMS}`);
  if (stats.programs !== stats.programsStart) failures.push(`${stats.map}: shader programs changed during the match: ${stats.programsStart} -> ${stats.programs}`);
  if (!(stats.particlePeak.additive < 512 && stats.particlePeak.alpha < 64)) failures.push(`${stats.map}: particle pool exhausted ${JSON.stringify(stats.particlePeak)}`);
  const { geometries: g, textures: t } = stats.leak;
  if (!(g[1] <= Math.ceil(g[0] * LEAK_TOLERANCE))) failures.push(`${stats.map}: geometry leak ${g[0]} -> ${g[1]}`);
  if (!(t[1] <= Math.ceil(t[0] * LEAK_TOLERANCE))) failures.push(`${stats.map}: texture leak ${t[0]} -> ${t[1]}`);
  return failures;
}

// The regular smoke URL skips the desktop entry screen and the match fade.
async function checkDesktop(browser, pageErrors) {
  const url = `http://localhost:${PORT}/`;
  for (const blocked of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.addInitScript((blocked) => {
      Object.defineProperty(navigator, 'xr', { value: undefined });
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        if (type === 'webgl2' && (blocked || options?.antialias)) return null;
        return getContext.call(this, type, options);
      };
    }, blocked);
    await page.goto(url);
    if (blocked) {
      await page.getByText(/WebGL 2 is unavailable/).waitFor();
      await page.getByRole('button', { name: 'Reload' }).waitFor();
    } else {
      await page.getByTestId('play-desktop').click();
      await page.getByTestId('overlay').waitFor({ state: 'hidden' });
      // START MATCH with the real mouse, wherever the world-space menu puts it on the 800x500 page.
      const start = await (await page.waitForFunction(() => window.__game.uiPoint?.('start'))).jsonValue();
      await page.mouse.click(start.x, start.y);
      await page.waitForFunction(() => window.__game.getState().appState === 'match');
      // Check rendered RGB after the fade, even when the canvas drawing buffer isn't preserved.
      await page.waitForFunction(() => {
        const probe = document.createElement('canvas');
        probe.width = probe.height = 8;
        const ctx = probe.getContext('2d');
        window.__game.renderFrame();
        ctx.drawImage(document.querySelector('#app canvas'), 0, 0, 8, 8);
        return ctx.getImageData(0, 0, 8, 8).data.some((v, i) => i % 4 !== 3 && v > 50);
      });
    }
    await page.close();
  }
  log('Desktop without XR: WebGL error screen and fallback match rendered.');
}

async function main() {
  log('Building (vite build)...');
  execSync('npx vite build', { stdio: 'inherit' });

  log(`Starting preview server on port ${PORT}...`);
  // detached => own process group, so we can kill npx's vite child too.
  const preview = spawn(
    'npx',
    ['vite', 'preview', '--port', String(PORT), '--strictPort'],
    { stdio: ['ignore', 'pipe', 'pipe'], detached: true, env: { ...process.env, HTTPS: '0' } },
  );
  preview.stderr.on('data', (d) => process.stderr.write(d));

  const killPreview = () => {
    try {
      process.kill(-preview.pid, 'SIGTERM');
    } catch {
      // already gone
    }
  };

  let browser;
  const consoleErrors = [];
  const pageErrors = [];
  let exitCode = 1;

  try {
    await waitForServer(`http://localhost:${PORT}/`, 30_000);
    log('Preview server is up.');

    browser = await chromium.launch({
      headless: true,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    await checkDesktop(browser, pageErrors);
    const page = await browser.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)));

    await page.goto(URL, { waitUntil: 'load' });

    await page.waitForFunction(
      () => window.__game && window.__game.ready === true,
      null,
      { timeout: READY_TIMEOUT_MS },
    );
    log('Game reported ready.');

    const hasRunSmoke = await page.evaluate(() => typeof window.__game.runSmoke === 'function');
    if (!hasRunSmoke) throw new Error('window.__game.runSmoke is missing');
    // M1-M2 scripted run on the proto map (pickup, jump pad, every weapon, dummy kill).
    const stats = await page.evaluate(() => window.__game.runSmoke({ map: 'proto' }));
    console.log(JSON.stringify(stats, null, 2));
    for (const e of assertStats(stats)) pageErrors.push(`stats: ${e}`);
    for (const e of stats.errors ?? []) pageErrors.push(`runSmoke: ${e}`);

    // M3: every arena with 3 bots, spectated for 90 s of sim time, loaded twice (leak check).
    for (const map of ARENAS) {
      log(`Arena ${map}: 3 bots, 90 s...`);
      const a = await page.evaluate((m) => window.__game.runSmoke({ map: m, bots: 3, seconds: 90 }), map);
      log(
        `${a.map}: frags ${a.frags} deaths ${a.deaths} drawCalls ${a.drawCalls} (peak ${a.drawCallsPeak}) tris ${a.triangles} ` +
          `programs ${a.programsStart}->${a.programs} ${a.msPerSimSecond.toFixed(1)} ms/sim-s nav ${a.navMs.toFixed(0)} ms ` +
          `geo ${a.leak.geometries.join('->')} tex ${a.leak.textures.join('->')}`,
      );
      console.log(JSON.stringify(a));
      for (const e of assertArena(a)) pageErrors.push(`stats: ${e}`);
      for (const e of a.errors ?? []) pageErrors.push(`runSmoke(${map}): ${e}`);
    }

    if (PERF) {
      for (const map of ARENAS) {
        log(`Perf ${map}: 10 nightmare bots, 60 s...`);
        const a = await page.evaluate(
          (m) => window.__game.runSmoke({ map: m, bots: 10, seconds: 60, difficulty: 'nightmare', renderEverySec: 0.5 }),
          map,
        );
        log(
          `${a.map} perf: kills ${a.kills} drawCalls ${a.drawCalls} (peak ${a.drawCallsPeak}) tris ${a.triangles} programs ${a.programs} ` +
            `${a.msPerSimSecond.toFixed(1)} ms/sim-s particles ${JSON.stringify(a.particlePeak)} dropped ${JSON.stringify(a.particleDropped)} stolen ${JSON.stringify(a.particleStolen)} beams ${a.beamPeak}`,
        );
        const d = a.particleDropped ?? { additive: 0, alpha: 0 };
        if (d.additive > 0 || d.alpha > 0) pageErrors.push(`perf(${map}): particles dropped ${JSON.stringify(d)}`);
        for (const e of assertArena(a)) pageErrors.push(`perf: ${e}`);
        for (const e of a.errors ?? []) pageErrors.push(`perf(${map}): ${e}`);
      }
    }

    if (FIREFIGHT) {
      log('Running the 60 s scripted firefight...');
      const ff = await page.evaluate(() => window.__game.runFirefight({ seconds: 60 }));
      console.log(JSON.stringify(ff, null, 2));
      if (ff.nan) pageErrors.push('firefight: NaN');
      if (ff.programs !== ff.programsStart) pageErrors.push(`firefight: shader programs changed during the match: ${ff.programsStart} -> ${ff.programs}`);
      if (!(ff.drawCallsPeak <= FIREFIGHT_MAX_DRAW_CALLS)) pageErrors.push(`firefight: drawCallsPeak ${ff.drawCallsPeak} > ${FIREFIGHT_MAX_DRAW_CALLS}`);
      if (ff.particleDropped.additive > 0 || ff.particleDropped.alpha > 0) pageErrors.push(`firefight: particle pool exhausted ${JSON.stringify(ff.particleDropped)}`);
      if (!(ff.beamPeak < 32)) pageErrors.push(`firefight: beam pool exhausted (${ff.beamPeak})`);
    }

    // Give the animation loop a few frames to surface late errors.
    await page.waitForTimeout(500);
  } catch (err) {
    pageErrors.push(`harness: ${err && err.message ? err.message : err}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    killPreview();
  }

  for (const e of consoleErrors) console.error('[console.error]', e);
  for (const e of pageErrors) console.error('[pageerror]', e);

  if (consoleErrors.length === 0 && pageErrors.length === 0) {
    console.log('SMOKE PASS: game ready, stats within limits, no console or page errors.');
    exitCode = 0;
  } else {
    console.log(
      `SMOKE FAIL: ${consoleErrors.length} console error(s), ${pageErrors.length} page error(s).`,
    );
  }
  process.exitCode = exitCode;
}

main()
  .catch((err) => {
    console.error('[smoke] fatal:', err);
    console.log('SMOKE FAIL: fatal harness error.');
    process.exitCode = 1;
  })
  .finally(() => {
    process.exit(process.exitCode ?? 1);
  });
