// Reproducible captures of everything outside a running match from a production build (build first).
//   node scripts/menu-screenshots.mjs <label> [--sizes=1920x1080,1280x720] [--shots=home,pause] [--no-xr] [--no-desktop]
//     [--lang=de] [--dist=dir] [--port=4219] [--settings={"quality":"quality"}] [--records={...}] [--legacy]
// Output: test-results/menu/<label>/<size|xr>-<shot>.jpg plus metrics.json (draw calls, triangles, programs, textures).
// Menus are opened through the same widgets a player clicks (`__game.uiClick`); results come from the real match logic.
// --legacy: shot list of the menus before package 10 (for reference builds). XR runs on a simulated device
// (scripts/lib/fakeXr.mjs): the game's real XR path, but no headset test.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';
import { installCaptureClock, installFakeXr } from './lib/fakeXr.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const label = args.find((a) => !a.startsWith('--')) ?? 'current';
if (!/^[\w-]+$/.test(label)) throw Error('Expected a simple output label');
const value = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const list = (name, fallback) => value(name, fallback).split(',').filter(Boolean);
const SIZES = list('sizes', '1920x1080').map((s) => s.split('x').map(Number));
const ONLY = list('shots', '');
const SETTINGS = JSON.parse(value('settings', '{}'));
const MATCH = JSON.parse(value('match', '{}'));
const RECORDS = value('records', ''); // content of the record book (config/records.ts)
const LEGACY = args.includes('--legacy');
const EYE = { eyeWidth: 1680, eyeHeight: 1760 }; // Quest 3 default eye buffer
const dir = 'test-results/menu/' + label;
mkdirSync(dir, { recursive: true });

/** Runs in the page: every state that needs the game. Returns { images, rows }. */
async function capture({ xr, only, settings, match, legacy, prefix }) {
  const game = window.__game, cap = window.__cap, images = {}, rows = [];
  const want = (n) => only.length === 0 || only.some((o) => (o.endsWith('*') ? n.startsWith(o.slice(0, -1)) : o === n));
  const run = (n, ms = 1000 / 60) => { cap.draw = false; for (let i = 0; i < n; i++) cap.frame(ms); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const POSE = { head: { p: [0, 1.6, 0] }, left: { p: [-0.24, 1.1, -0.3] }, right: { p: [0.22, 1.15, -0.35] }, rightRay: { p: [0.22, 1.15, -0.35], pitch: 0.16, yaw: 0.1 }, leftRay: null };
  const pose = (p) => { if (xr) window.__xrDevice.set({ ...POSE, ...p }); };
  const shot = (name) => {
    if (!want(name)) return;
    cap.draw = true;
    cap.frame();
    const s = game.getState();
    rows.push({ name: prefix + name, drawCalls: s.drawCalls, triangles: s.triangles, programs: s.programs, textures: s.textures, geometries: s.geometries });
    images[name] = document.querySelector('#app canvas').toDataURL('image/jpeg', 0.92);
    cap.draw = false;
  };
  const until = async (test, what) => {
    for (let i = 0; i < 2400; i++) {
      if (test()) return;
      await wait(25);
    }
    throw Error('Timeout: ' + what);
  };
  const live = async (fn) => { cap.run(true); await fn(); cap.run(false); run(30); };
  const state = () => game.getState().appState;
  const settle = async () => { run(20); await wait(30); run(20); };

  if (Object.keys(settings).length) game.setSettings(settings);
  pose({});
  cap.run(false);
  await settle();

  // Lobby, all around (the menu follows the head after a while: these are single looks).
  if (xr) {
    for (const [name, yaw, pitch] of [['lobby-left', 0.95, 0], ['lobby-right', -0.95, 0], ['lobby-behind', Math.PI, 0], ['lobby-up', 0.5, 0.75], ['lobby-floor', -0.6, -0.7]]) {
      if (!want(name)) continue;
      pose({ head: { p: [0, 1.6, 0], yaw, pitch } });
      run(2);
      shot(name);
    }
    pose({});
    run(4);
  }
  const click = (w) => { if (!game.uiClick(w)) throw Error('No widget ' + w); run(12); };
  if (xr && want('no-controllers')) {
    window.__xrDevice.controllers(false);
    run(300);
    shot('no-controllers');
    window.__xrDevice.controllers(true);
    run(30);
  }
  if (legacy) {
    shot('home');
    click('page');
    shot('home-page2');
    click('page');
    click('settings');
    for (const t of ['comfort', 'controls', 'graphics', 'audio']) { click('tab:' + t); shot('settings-' + t); }
    click('back');
  } else {
    shot('home');
    if (!xr && (want('home-hover') || want('home-focus'))) {
      const at = game.uiPoint('rules'), to = (x, y) => window.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y }));
      to(at.x, at.y);
      run(2);
      shot('home-hover');
      to(4, 4);
      run(2);
      for (const code of ['ArrowDown', 'ArrowDown', 'ArrowDown']) window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      run(2);
      shot('home-focus');
      to(8, 8);
      run(2);
    }
    click('arena');
    shot('arena');
    for (const m of ['reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy', 'foundry']) if (want('arena-' + m) || want('lobby-' + m)) {
      click('map:' + m);
      await wait(200);
      run(60);
      shot('arena-' + m);
    }
    click('back');
    click('rules');
    shot('rules');
    if (want('rules-variant')) { click('variant:oneHit'); shot('rules-variant'); click('variant:classic'); }
    click('back');
    if (want('records')) { click('records'); click('difficulty:easy'); shot('records'); click('back'); }
    click('settings');
    for (const t of ['graphics', 'audio', 'controls', 'comfort', 'gameplay', 'access']) { click('tab:' + t); shot('settings-' + t); }
    click('reset');
    shot('settings-reset');
    click('back');
  }

  // Loading: every step the player sees, captured from the real load.
  const loading = async (start, name) => {
    cap.draw = true;
    cap.run(true);
    const seen = new Set();
    const canvas = document.querySelector('#app canvas');
    const grab = () => {
      if (state() !== 'loading') return;
      seen.add(game.getLoading?.() ?? 'black');
      const key = `${name}-${seen.size}`;
      if (want(name) && !images[key]) images[key] = canvas.toDataURL('image/jpeg', 0.92);
      // The picture of a step is the last one before the next step starts: the first one is still fading in.
      else if (want(name) && seen.size === 1) images[key] = canvas.toDataURL('image/jpeg', 0.92);
    };
    // The headset draws after the window's callbacks, so its picture is read right after its own frame.
    const device = window.__xrDevice, pump = device.pump;
    if (xr) device.pump = (t) => { pump(t); grab(); };
    const original = window.requestAnimationFrame;
    const done = start();
    for (let i = 0; i < 4000 && state() !== 'match'; i++) {
      await new Promise((r) => original(() => { if (!xr) grab(); r(); }));
      await wait(0);
    }
    device.pump = pump;
    await done;
    cap.run(false);
  };
  const START = { mapId: 'foundry', botCount: 7, seed: 3, difficulty: 'easy', fragLimit: 20, timeLimitMin: 10, moveSpeed: 'standard', spectate: false, dummies: 0, ...match };
  const world = () => window.__fx.world;
  const scores = (own, others) => {
    const [me, ...bots] = world().actors;
    Object.assign(me, { frags: own, kills: own, deaths: 5, shotsFired: 210, shotsHit: 88, damageDealt: 1840 });
    bots.forEach((b, i) => Object.assign(b, { frags: others[i] ?? 0, kills: Math.max(0, others[i] ?? 0), deaths: 3 + ((i * 5) % 7), shotsFired: 90 + i * 37, shotsHit: 24 + i * 11, damageDealt: 320 + (others[i] ?? 0) * 105 }));
  };
  const begin = async (over, name = null) => {
    game.holdSim(true);
    if (name !== null && want(name)) await loading(() => game.startMatch({ ...START, ...over }), name);
    else await live(() => game.startMatch({ ...START, ...over }));
    world().actors[0].god = true;
    game.step(3.3);
    run(90, 100);
    await settle();
  };
  const finish = async (name) => {
    game.step(0.05);
    game.holdSim(false);
    for (let i = 0; i < 16; i++) cap.frame(200);
    if (state() !== 'results') throw Error(name + ': no results screen');
    game.holdSim(true);
    run(90);
    await settle();
    shot(name);
  };
  if (['loading', 'pause', 'pause-confirm', 'pause-settings', 'victory'].some(want)) {
    await begin({}, 'loading');
    scores(12, [9, 6, 4, 4, 3, 1, 0]);
    game.step(0.05);
    game.setPaused(true);
    run(30);
    shot('pause');
    click('quit');
    shot('pause-confirm');
    if (!legacy) { click('settings'); shot('pause-settings'); click('back'); }
    game.setPaused(false);
    run(4);
    world().actors[0].frags = 20;
    await finish('victory');
  }
  if (want('defeat')) {
    await begin({ botCount: 10 });
    scores(12, [19, 12, 12, 9, 8, 5, 4, 2, 0, -1]);
    game.step(0.05);
    world().actors[1].frags = 20;
    await finish('defeat');
  }
  const overtime = async (cfg) => {
    await begin(cfg);
    scores(8, [8, 5, 2]);
    world().match.playTime = 599.99;
    game.step(0.05);
    if (world().match.phase !== 'overtime') throw Error('No overtime');
  };
  if (want('victory-overtime')) {
    await overtime({ botCount: 3 });
    game.step(6);
    scores(9, [8, 5, 2]);
    await finish('victory-overtime');
  }
  if (want('draw')) {
    await overtime({ botCount: 1 });
    world().match.phaseStart -= 121;
    await finish('draw');
  }
  if (want('lobby-return')) {
    await live(async () => { game.uiClick('menu'); await until(() => state() === 'menu', 'return to the lobby'); await wait(500); });
    shot('lobby-return');
  }
  return { images, rows };
}

const server = await preview({ build: { outDir: value('dist', 'dist') }, preview: { host: '127.0.0.1', port: Number(value('port', 4219)), strictPort: true } });
const url = server.resolvedUrls.local[0];
let browser;
const metrics = [];
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const open = async (width, height, xr) => {
    const page = await browser.newPage({ viewport: { width, height }, locale: value('lang', 'en-US') });
    page.setDefaultTimeout(600000);
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
    await page.addInitScript(installFakeXr, EYE);
    await page.addInitScript(installCaptureClock);
    if (RECORDS !== '') await page.addInitScript((v) => localStorage.setItem('arenashooter.records.v1', v), RECORDS);
    return page;
  };
  const want = (n) => ONLY.length === 0 || ONLY.includes(n);
  const save = async (page, name) => { await page.screenshot({ path: `${dir}/${name}.jpg`, quality: 92 }); };
  const jobs = [];
  if (!args.includes('--no-desktop')) for (const [width, height] of SIZES) jobs.push({ width, height, xr: false, tag: `${width}x${height}` });
  if (!args.includes('--no-xr')) jobs.push({ width: 1280, height: 720, xr: true, tag: 'xr' });
  for (const job of jobs) {
    // First paint and failure states: before / without the game script.
    if (!job.xr && (want('startup') || want('startup-error'))) {
      const page = await open(job.width, job.height);
      let release;
      const gate = new Promise((r) => { release = r; });
      await page.route('**/assets/*.js', async (route) => { await gate; await route.abort(); });
      await page.goto(url, { waitUntil: 'commit' });
      await page.waitForSelector('#startup');
      await page.waitForTimeout(400);
      if (want('startup')) await save(page, `${job.tag}-startup`);
      release();
      await page.waitForFunction(() => !document.querySelector('#startup button').hidden);
      if (want('startup-error')) await save(page, `${job.tag}-startup-error`);
      await page.close();
    }
    const page = await open(job.width, job.height);
    await page.goto(url + '?mute=1');
    await page.waitForFunction(() => window.__game?.ready);
    await page.waitForTimeout(1500);
    if (!job.xr) {
      if (want('title')) await save(page, `${job.tag}-title`);
      await page.getByTestId('play-desktop').click();
      await page.mouse.move(4, 4);
    } else {
      await page.getByTestId('enter-vr').click();
      await page.waitForFunction(() => document.querySelector('#app canvas').width > 3000);
    }
    await page.waitForTimeout(800);
    const t0 = Date.now();
    const { images, rows } = await page.evaluate(capture, { xr: job.xr, only: ONLY, settings: SETTINGS, match: MATCH, legacy: LEGACY, prefix: `${job.tag}-` });
    for (const [name, data] of Object.entries(images)) writeFileSync(`${dir}/${job.tag}-${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
    if (page.errors.length) throw Error(page.errors.join('\n'));
    metrics.push(...rows);
    writeFileSync(`${dir}/metrics.json`, JSON.stringify(metrics, null, 1));
    const max = (k) => Math.max(0, ...rows.map((r) => r[k]));
    console.log(`${job.tag}: ${Object.keys(images).length} shots, draw calls <= ${max('drawCalls')}, triangles <= ${max('triangles')}, programs ${max('programs')}, textures ${max('textures')} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
