// Production match complements the staged close-ups of all seven suits.
// The renderer's real-time FX clock is independent of the fixed simulation.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = 'test-results/spire-match';
mkdirSync(dir, { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 4213 } });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0] + '?autotest=1');
  await page.waitForFunction(() => window.__game?.ready);
  for (const quality of ['balanced', 'performance', 'quality']) {
    const { image, camera, match, calls } = await page.evaluate(async (quality) => {
      const game = window.__game;
      game.holdSim(true);
      game.setSettings({ quality });
      await game.startMatch({ mapId: 'spire', botCount: 7, seed: 3, difficulty: 'nightmare', spectate: false, dummies: 0 });
      game.renderFrame();
      game.step(5);
      game.renderFrame();
      const state = game.getState();
      if (state.actors.filter((a) => a.kind === 'bot').length !== 7) throw Error('Expected seven bots');
      return {
        image: document.querySelector('canvas').toDataURL('image/jpeg', 0.94),
        camera: game.sceneInfo().camera,
        match: state.match,
        calls: state.drawCalls,
      };
    }, quality);
    if (errors.length) throw Error(errors.join('\n'));
    console.log({ quality, camera, match, calls });
    writeFileSync(dir + '/' + quality + '.jpg', Buffer.from(image.split(',')[1], 'base64'));
  }
} finally {
  await browser?.close();
  await server.close();
}
