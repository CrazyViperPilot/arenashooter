// Opens a checkout of the game in a headless page for offline audio rendering (scripts/audio-*.mjs).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const PAGE = readFileSync(new URL('./audioLabPage.js', import.meta.url), 'utf8');
export const LAB_RATE = 48000;

export async function openLab(root = '.') {
  process.env.HTTPS = '0';
  const dir = resolve(root);
  const server = await createServer({
    root: dir, configFile: false, base: '/', logLevel: 'error', cacheDir: join(tmpdir(), 'audio-lab-' + Buffer.from(dir).toString('hex').slice(-24)),
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { strict: false } }, optimizeDeps: { include: ['three'], noDiscovery: true },
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const browser = await chromium.launch();
  const open = async () => {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.route('**/lab.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>lab</title>' }));
    await page.goto(url + 'lab.html');
    await page.addScriptTag({ content: PAGE });
    return page;
  };
  return {
    /** Calls `window.lab[name](arg)` in a fresh page. */
    async run(name, arg) {
      const page = await open();
      try { return await page.evaluate(([n, a]) => window.lab[n](a), [name, arg]); } finally { await page.close(); }
    },
    async close() { await browser.close(); await server.close(); },
  };
}

export function decode(b64) {
  const b = Buffer.from(b64, 'base64');
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
