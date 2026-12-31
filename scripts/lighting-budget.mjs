// Real menu + seven-bot sessions. Repeat the first preset after the two
// others to detect stale programs, texture growth and per-session leaks.
// Run after npm run build, with Playwright on NODE_PATH.
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await preview({ preview: { host: '127.0.0.1', port: 4211 } });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => {
    // Estimate live payload, counting each texture once. This is NOT driver
    // memory. Ignore alignment, multisampling and transient renderbuffers.
    const textures = new Map();
    const gl = WebGL2RenderingContext.prototype;
    const { texStorage2D, texImage2D, deleteTexture } = gl;
    function record(ctx, target, levels, format, width, height) {
      if (target !== ctx.TEXTURE_2D) return;
      const tex = ctx.getParameter(ctx.TEXTURE_BINDING_2D);
      const bpp = format === ctx.R8 ? 1 : format === ctx.RGBA16F ? 8 : format === ctx.RGBA32F ? 16 : 4;
      let bytes = 0;
      for (let i = 0; i < levels; i++) bytes += Math.max(1,width >> i) * Math.max(1,height >> i) * bpp;
      textures.set(tex, bytes);
    }
    gl.texStorage2D = function (...args) {
      record(this, ...args);
      return texStorage2D.apply(this, args);
    };
    gl.texImage2D = function (...args) {
      if (args[1] === 0 && args.length >= 9) record(this,args[0],1,args[2],args[3],args[4]);
      return texImage2D.apply(this,args);
    };
    gl.deleteTexture = function (tex) {
      textures.delete(tex);
      return deleteTexture.call(this,tex);
    };
    window.textureBytes = () => Array.from(textures.values()).reduce((a,b) => a + b,0);
  });
  await page.goto(server.resolvedUrls.local[0] + '?autotest=1');
  await page.waitForFunction(() => window.__game?.ready);
  const rows = [];
  const MAPS = ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy', 'highline'];
  for (const quality of ['balanced', 'performance', 'quality', 'balanced', 'balanced']) {
    for (const map of MAPS) {
      const row = await page.evaluate(async ([quality, mapId]) => {
        const game = window.__game;
        game.holdSim(true);
        game.setSettings({ quality });
        const t = performance.now();
        const climb = mapId === 'highline'; // the course of the climb: a mode of its own, with four guards and six drones
        await game.startMatch({ mapId, mode: climb ? 'climb' : 'deathmatch', botCount: 10, seed: 3, difficulty: 'nightmare', spectate: false, dummies: 0 });
        const loadMs = Math.round(performance.now() - t);
        game.renderFrame();
        const initial = game.getState().programs;
        game.step(5);
        game.renderFrame();
        const { drawCalls, triangles, programs, textures, geometries, actors } = game.getState();
        const bots = actors.filter(a => a.kind === 'bot').length, drones = actors.filter(a => a.kind === 'dummy').length;
        if (bots !== (climb ? 4 : 10) || drones !== (climb ? 6 : 0)) throw Error('Expected ten bots, on the climb four guards and six drones');
        return { mapId, quality, loadMs, initial, drawCalls, triangles, programs, textures, geometries, bytes: window.textureBytes() };
      }, [quality, map]);
      console.log(JSON.stringify(row));
      if (row.programs !== row.initial || row.programs > 24 || row.drawCalls > 80 ||
          row.triangles > 150000 || !row.bytes || row.bytes > 48000000) errors.push(JSON.stringify(row));
      rows.push(row);
    }
  }
  for (let i = 4 * MAPS.length; i < rows.length; i++) {
    for (const key of ['textures', 'geometries', 'bytes', 'programs']) {
      if (rows[i][key] > rows[i-MAPS.length][key]) errors.push('Growth on reload: ' + key);
    }
  }
  if (errors.length) throw Error(errors.join('\n'));
} finally {
  await browser?.close();
  await server.close();
}
