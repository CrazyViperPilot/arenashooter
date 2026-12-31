// Shared by the audit scripts: serves a finished build of any checkout, opens it with a frozen clock and gives the page a few probes.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
export const ARENAS = ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'];
export const QUALITIES = ['performance', 'balanced', 'quality'];
export const value = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
export const list = (name, all) => { const v = value(name); return v === undefined ? all : v.split(',').filter((x) => all.includes(x)); };

/** Game modules of a checkout in Node (maps, collision, navigation). */
export async function modules(root, paths) {
  const server = await createServer({
    root: resolve(root), configFile: false, optimizeDeps: { noDiscovery: true }, logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  try { return await Promise.all(paths.map((p) => server.ssrLoadModule(p))); } finally { await server.close(); }
}

/** Runs `use(page)` on the built game of `root`; fails on any console or page error. */
export async function withGame({ root = '.', port, width, height, query = '?autotest=1', scripts = [], flags = [], scale = 1 }, use) {
  const dir = resolve(root);
  if (!existsSync(resolve(dir, 'dist/index.html'))) throw Error(`No build in ${dir}: run npm run build first`);
  const server = await preview({ root: dir, configFile: false, base: './', build: { outDir: 'dist' }, preview: { host: '127.0.0.1', port, strictPort: true }, logLevel: 'error' });
  let browser;
  const errors = [];
  try {
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...flags] });
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
    page.on('pageerror', (e) => errors.push('page error: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    for (const [fn, arg] of scripts) await page.addInitScript(fn, arg);
    await page.goto(`http://127.0.0.1:${port}/${query}`);
    await page.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
    const result = await use(page, browser);
    if (errors.length > 0) throw Error(errors.slice(0, 8).join('\n'));
    return result;
  } finally {
    await browser?.close();
    await server.close();
  }
}

/**
 * Page script: `performance.now()` stands still at a time the test chooses once `__clock.freeze(ms)` was called, so moving glow,
 * sky and machines are the same in two pictures. Loading runs on the real clock.
 */
export function installFrozenClock() {
  const real = performance.now.bind(performance);
  let at = null;
  performance.now = () => at ?? real();
  window.__clock = { freeze(ms) { at = ms; }, real };
}
