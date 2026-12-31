// Screenshot tour (TASKS T4.7): builds, serves dist via `vite preview` and captures the lobby, an effects shot and every
// arena from three fixed cameras into test-results/screenshots/*.png (1280x720, deviceScaleFactor 1, headless Chromium).
// Run with Playwright on the module path, e.g. `NODE_PATH=/opt/node22/lib/node_modules npm run screenshots`.
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 4195;
const OUT = 'test-results/screenshots';
const EYE = 1.6;

/** Fixed cameras: `at` = feet position (a real spawn / walkable spot), `look` = world point to look at. */
const CAMERAS = {
  foundry: [
    { name: 'floor-west', at: [-18, 0, -10], look: [0, 3, 0] },
    { name: 'catwalk-pit', at: [18, 3.5, 13], look: [-2, 0, -2] },
    { name: 'floor-bridge', at: [-12.5, 0, 5], look: [0, 6, 0] },
  ],
  reactor: [
    { name: 'floor-core', at: [15, 0, -8.8], look: [0, 5, 0] },
    { name: 'balcony', at: [19.5, 4, -15], look: [0, 1, 0] },
    { name: 'floor-up', at: [-2.5, 0, 14.2], look: [0, 7, 0] },
  ],
  spire: [
    { name: 'island', at: [12.5, 0, 20.5], look: [0, 4, 0] },
    { name: 'deck', at: [-6.2, 3, 11.4], look: [0, 7, 0] },
    { name: 'bridge', at: [20.5, 0, -12.5], look: [0, 1, 10] },
  ],
  temple: [
    { name: 'long-line', at: [18, 0, 1.8], look: [0, 3, 1] },
    { name: 'gallery', at: [6.4, 4.5, -6.2], look: [-3, 6, 4] },
    { name: 'cistern', at: [19, 0, 10.6], look: [14.5, 4, 17] },
  ],
  district: [
    { name: 'street', at: [0.6, 0, -17], look: [0, 3.4, 0] },
    { name: 'balcony', at: [3.2, 4, -7.6], look: [-3, 4.6, 3] },
    { name: 'roof', at: [12.4, 7.5, -13], look: [0, 10.4, 0] },
  ],
  archive: [
    { name: 'hall', at: [9.6, 0, 7.4], look: [0, 4.8, 0] },
    { name: 'gallery', at: [18.4, 4.5, 8.2], look: [17, 6, -6] },
    { name: 'bridge', at: [0.6, 9, -15.6], look: [0, 9.6, 0] },
  ],
  caravan: [
    { name: 'market', at: [15.6, 0, -13.6], look: [6, 3, -6] },
    { name: 'ledge', at: [-19, 4.5, 8], look: [6, 4, -4] },
    { name: 'back', at: [-2, 8, 0.9], look: [14, 9.4, 0] },
  ],
  caldera: [
    { name: 'island', at: [-16.2, 0, 1.4], look: [0, 6, 0] },
    { name: 'needle', at: [-1.4, 7.2, 5.2], look: [-12, 8.6, 14] },
    { name: 'crown', at: [-2.6, 18, -1.2], look: [12, 10, 6] },
  ],
  meridian: [
    { name: 'court', at: [10, 0, 14], look: [0, 6, 0] },
    { name: 'terrace', at: [19.4, 5.4, -18.6], look: [2, 7, 0] },
    { name: 'cave', at: [12.6, -4.2, 1.8], look: [0, -3, 0] },
  ],
  canyon: [
    { name: 'bank', at: [7.6, 0, -4.8], look: [-3, 5.4, 1] },
    { name: 'shelf', at: [19.4, 3.6, -11.4], look: [4, 5, -2] },
    { name: 'arch', at: [0.8, 7.8, 2.6], look: [-16, 2, -14] },
  ],
  academy: [
    { name: 'hall', at: [1.6, 0, 13.4], look: [-0.6, 5.4, -8] },
    { name: 'loft', at: [-6, 4.2, -18.6], look: [4, 6.6, 4] },
    { name: 'cellar', at: [14.6, -4, 2.6], look: [0, -2.9, -0.8] },
  ],
};

const log = (...a) => console.log('[screenshots]', ...a);

async function waitForServer(url, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if ((await fetch(url)).ok) return;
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
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });

  const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
    env: { ...process.env, HTTPS: '0' },
  });
  preview.stderr.on('data', (d) => process.stderr.write(d));
  const killPreview = () => {
    try {
      process.kill(-preview.pid, 'SIGTERM');
    } catch {
      // already gone
    }
  };

  let browser;
  let exitCode = 1;
  const errors = [];
  try {
    await waitForServer(`http://localhost:${PORT}/`, 30_000);
    browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));

    await page.goto(`http://localhost:${PORT}/?autotest=1&player=1&bots=4&difficulty=medium`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__game && window.__game.ready === true, null, { timeout: 30_000 });
    // The desktop "play" overlay is never shown in autotest mode; hide it anyway if present.
    await page.addStyleTag({ content: '[data-testid="overlay"]{display:none !important}' });

    const shot = async (name) => {
      await page.evaluate(() => window.__game.renderFrame());
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${OUT}/${name}.png` });
      log(name);
    };

    for (const [map, cams] of Object.entries(CAMERAS)) {
      await page.evaluate(
        (m) => window.__game.startMatch({ mapId: m, botCount: 4, difficulty: 'medium', spectate: false, dummies: 0, seed: 3, fragLimit: 0, timeLimitMin: 20 }),
        map,
      );
      await page.evaluate(() => {
        window.__game.holdSim(true); // frozen on the countdown: bots stay on their spawns, nothing moves
        window.__game.setGod(true);
      });
      for (const c of cams) {
        const dx = c.look[0] - c.at[0];
        const dy = c.look[1] - (c.at[1] + EYE);
        const dz = c.look[2] - c.at[2];
        const yaw = Math.atan2(-dx, -dz);
        const pitch = Math.atan2(dy, Math.hypot(dx, dz));
        await page.evaluate(
          ([p, y, pi, others]) => {
            window.__game.teleport(p[0], p[1] + 0.01, p[2]);
            window.__game.setYaw(y);
            window.__game.setPitch(pi);
            // A bot standing on (or inside) the camera spot would fill the view: park it on another camera spot.
            let k = 0;
            for (const a of window.__game.getState().actors) {
              if (a.kind !== 'bot') continue;
              if (Math.hypot(a.pos[0] - p[0], a.pos[2] - p[2]) < 3 && Math.abs(a.pos[1] - p[1]) < 3) {
                const o = others[k++ % others.length];
                window.__game.teleportActor(a.id, o[0], o[1] + 0.01, o[2]);
              }
            }
          },
          [c.at, yaw, pitch, cams.filter((o) => o !== c).map((o) => o.at)],
        );
        await shot(`${map}-${c.name}`);
      }
      if (map === 'foundry') {
        // Effects: every pooled effect once in front of the first camera.
        const c = cams[0];
        const dx = c.look[0] - c.at[0], dz = c.look[2] - c.at[2];
        await page.evaluate(
          ([p, y]) => {
            window.__game.teleport(p[0], p[1] + 0.01, p[2]);
            window.__game.setYaw(y);
            window.__game.setPitch(0);
          },
          [c.at, Math.atan2(-dx, -dz)],
        );
        await page.evaluate(() => window.__game.renderFrame()); // camera matrices first: effects spawn relative to them
        // Effects only live ~0.5 s of real time and software-GL frames are slow, so age them with explicit 1/60 s
        // renders and read the canvas in the same task (no animation-loop frame can age them further).
        const dataUrl = await page.evaluate(() => {
          window.__game.spawnFx();
          for (let i = 0; i < 7; i++) window.__game.renderFrame();
          return document.querySelector('canvas').toDataURL('image/png');
        });
        writeFileSync(`${OUT}/effects.png`, Buffer.from(dataUrl.split(',')[1], 'base64'));
        log('effects');
      }
      await page.evaluate(() => window.__game.holdSim(false));
    }

    // Lobby (main menu behind the world-space panel).
    await page.evaluate(() => window.__game.endMatch());
    await page.waitForFunction(() => window.__game.getState().appState === 'menu', null, { timeout: 15_000 });
    await shot('lobby');

    await page.waitForTimeout(300);
    exitCode = errors.length === 0 ? 0 : 1;
    for (const e of errors) console.error('[console.error]', e);
    log(exitCode === 0 ? `done: ${OUT}` : 'FAILED: console / page errors');
  } catch (err) {
    console.error('[screenshots] fatal:', err);
  } finally {
    if (browser) await browser.close().catch(() => {});
    killPreview();
  }
  process.exitCode = exitCode;
}

main().finally(() => process.exit(process.exitCode ?? 1));
