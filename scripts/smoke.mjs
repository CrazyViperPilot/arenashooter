// Headless smoke test: builds, serves dist via `vite preview`, loads the page
// in Chromium (SwiftShader WebGL) and fails on console or page errors.
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 4173;
const URL = `http://localhost:${PORT}/?autotest=1`;
const READY_TIMEOUT_MS = 20_000;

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

    let stats = null;
    const hasRunSmoke = await page.evaluate(() => typeof window.__game.runSmoke === 'function');
    if (hasRunSmoke) {
      stats = await page.evaluate(() => window.__game.runSmoke());
      console.log(JSON.stringify(stats, null, 2));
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
    console.log('SMOKE PASS: page loaded, game ready, no console or page errors.');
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
