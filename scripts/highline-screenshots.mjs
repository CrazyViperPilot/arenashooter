// Reproducible captures of HIGHLINE from a production build (build first): menus, fixed views along the course, ride, fall, flight, end.
//   node scripts/highline-screenshots.mjs <label> [--lang=en] [--shots=start,glass] [--no-xr] [--no-desktop] [--size=1920x1080]
//     [--quality=balanced] [--dist=dir] [--port=4222]
// Output: test-results/highline/<label>/<size|xr>-<shot>.jpg plus metrics.json (draw calls, triangles, programs, textures).
// XR runs on a simulated device (scripts/lib/fakeXr.mjs): the game's real XR path, but no headset test.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';
import { installCaptureClock, installFakeXr } from './lib/fakeXr.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const label = args.find((a) => !a.startsWith('--')) ?? 'current';
if (!/^[\w-]+$/.test(label)) throw Error('Expected a simple output label');
const value = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const LANG = value('lang', 'en'), QUALITY = value('quality', 'balanced');
const ONLY = value('shots', '').split(',').filter(Boolean);
const [width, height] = value('size', '1920x1080').split('x').map(Number);
const dir = 'test-results/highline/' + label;
mkdirSync(dir, { recursive: true });

// Feet, yaw and pitch in degrees (yaw 0 looks north, 90 west). Every view stands where a climber stands.
const VIEWS = {
  start: [3, 0, 28, -4, 14], stairs: [7.3, 0, 7, 0, 6], north: [8, 6, -8, 80, -14], glass: [0.6, 6, -8, 75, -62], beam: [-9.2, 6, -8, 90, -24], broad: [-9.4, 6, 4, 90, -12],
  slabs: [-34.6, 9, -7.2, 0, -16], roof: [-34, 11, -30.4, -70, 12], hoist: [4.6, 20, -14, -90, 2], west: [-9, 38, -5.6, 180, -30], ledge: [-12, 38, 9, 95, -6],
  roofE: [-27.2, 44, 8, -82, 2], walk: [-22, 44, 9.5, -88, -28], shaft: [-3, 44, -4.4, 178, -40], crane: [0.4, 51, 1.6, 180, -14], tip: [0, 51, 20.6, 180, -72], city: [0, 51, 21.6, 150, -16],
  garden: [-29.8, 11, -29.2, 58, 0], pool: [-29, 42, 15, 118, -8], neon: [-24.4, 6, 0.4, 82, 14], wheel: [1.6, 50.4, 24.6, 212, -24],
  terrace: [4.5, 0, 9, 128, 2], yard: [-4, 0, 31, 40, 6], // last: after the tip the terrace is the finish
};

async function capture({ xr, only, quality, prefix, views }) {
  const game = window.__game, cap = window.__cap, images = {}, rows = [];
  const want = (n) => only.length === 0 || only.includes(n);
  const run = (n, ms = 1000 / 60) => { cap.draw = false; for (let i = 0; i < n; i++) cap.frame(ms); };
  const turn = () => new Promise((r) => setTimeout(r, 30));
  const shot = (name) => {
    if (!want(name)) return;
    cap.draw = true;
    cap.frame();
    const s = game.getState();
    rows.push({ name: prefix + name, drawCalls: s.drawCalls, triangles: s.triangles, programs: s.programs, textures: s.textures });
    images[name] = document.querySelector('#app canvas').toDataURL('image/jpeg', 0.92);
    cap.draw = false;
  };
  const DEG = Math.PI / 180, RAY = { p: [0.22, 1.15, -0.35], pitch: 0.16, yaw: 0.1 };
  const HANDS = { left: { p: [-0.24, 1.14, -0.34], yaw: -0.35, pitch: 0.95 }, right: { p: [0.17, 1.33, -0.42], pitch: Math.PI / 4 }, rightRay: { p: [0.17, 1.33, -0.42] }, leftRay: null };
  const pose = (p) => { if (xr) window.__xrDevice.set(p); };
  const head = (pitch) => pose({ ...HANDS, head: { p: [0, 1.6, 0], pitch } });
  const click = (w) => { if (!game.uiClick(w)) throw Error('No widget ' + w); run(12); };
  const world = () => window.__fx.world, me = () => world().actors[0];

  cap.run(false);
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => (game.getState().appState === 'match' && !game.getState().paused ? document.querySelector('#app canvas') : null) });
  game.setSettings({ quality });
  pose({ ...HANDS, head: { p: [0, 1.6, 0] }, right: { p: RAY.p }, rightRay: RAY });
  run(20); await turn(); run(20);
  if (['home', 'home-climb', 'home-survival', 'rules', 'rules-deathmatch', 'records', 'arenas'].some(want)) {
    click('mode:deathmatch'); shot('home');
    click('rules'); shot('rules-deathmatch'); click('back');
    click('arena'); shot('arenas'); click('back');
    click('mode:survival'); shot('home-survival');
    click('mode:climb'); shot('home-climb');
    click('rules'); shot('rules'); click('back');
    click('records'); shot('records'); click('back');
  }

  game.holdSim(true);
  const begin = async (over = {}) => {
    cap.draw = true;
    cap.run(true);
    await game.startMatch({ mode: 'climb', clock: true, moveSpeed: 'standard', seed: 3, spectate: false, dummies: 0, ...over });
    cap.run(false);
    cap.draw = false;
    head(-0.05);
    document.dispatchEvent(new Event('pointerlockchange'));
    game.step(3.05);
    run(220);
    await turn();
  };
  const look = (yaw, pitch) => { game.setYaw(yaw * DEG); game.setPitch(pitch * DEG); head(pitch * DEG); };
  const at = ([x, y, z, yaw, pitch]) => { game.teleport(x, y + 0.01, z); look(yaw, pitch); game.step(1 / 60); run(4); };

  await begin();
  at(views.north); run(240); // the messages of the start are gone
  for (const [name, view] of Object.entries(views)) if (want(name)) { at(view); shot(name); }
  const reach = (i) => { const s = world().climb.course.checkpoints[i].spawn; game.teleport(...s.pos); game.step(0.1); };
  if (want('checkpoint')) { await begin(); reach(1); game.step(5); reach(2); game.step(2.4); reach(3); run(10); at([-23.2, 6, 0, 40, 4]); shot('checkpoint'); }
  // Enemies: guards on their roofs, drones from the way they watch. Their sight stays on the climber while the picture waits.
  if (want('messages')) { await begin(); reach(1); game.campaignHit('robots'); game.step(0.2); run(12); at([2, 6, -8, 80, 4]); shot('messages'); }
  for (const [name, i, view, wait] of [
    ['guard', 3, [-33, 9, -7, -40, 0], 0.5], ['guard-roof', 5, [-33.5, 11, -28.5, -145, -2], 0.5], ['guard-terrace', 10, [-26.6, 44, 9.4, 90, 0], 0.5],
    ['drone', 1, [1.6, 6, -8, 8, 14], 0], ['drone-charge', 2, [-13, 6, -8, 20, 14], 1], ['drone-shot', 13, [0.4, 51, 8, -90, 8], 2],
  ]) if (want(name)) {
    await begin();
    reach(1); run(240); reach(i);
    const posts = world().climb.posts.list, me = [view[0], view[1] + 1.5, view[2]];
    at(view);
    if (name.startsWith('guard')) game.step(wait);
    else {
      const near = posts.filter((p) => p.def.kind === 'drone').sort((a, b) => Math.hypot(a.actor.pos.x - me[0], a.actor.pos.y - me[1], a.actor.pos.z - me[2]) - Math.hypot(b.actor.pos.x - me[0], b.actor.pos.y - me[1], b.actor.pos.z - me[2]))[0];
      const aim = () => { const d = near.actor.pos; look((Math.atan2(-(d.x - me[0]), -(d.z - me[2])) * 180) / Math.PI, (Math.atan2(d.y + 0.5 - me[1], Math.hypot(d.x - me[0], d.z - me[2])) * 180) / Math.PI - 3); };
      game.step(0.6);
      for (let n = 0; wait > 0 && n < 600 && !(near.phase === 'windup' && near.until - world().time < 0.25); n++) game.step(1 / 60);
      if (wait > 1) game.step(0.45);
      aim();
    }
    run(6);
    shot(name);
  }
  // The machine itself, nearer than anyone gets on the way: one tick beside it in the air.
  for (const [name, side, up, ahead] of [['drone-near', 0.5, 0.3, 2.1], ['drone-side', 2, -0.9, 1.2]]) if (want(name)) {
    await begin();
    reach(1); run(240); game.step(1.5);
    const d = world().climb.posts.list.filter((p) => p.def.kind === 'drone')[0].actor.pos, eye = [d.x + side, d.y + 0.5 + up, d.z + ahead];
    game.teleport(eye[0], eye[1] - 1.6, eye[2]);
    look((Math.atan2(side, ahead) * 180) / Math.PI, (Math.atan2(-up, Math.hypot(side, ahead)) * 180) / Math.PI);
    game.step(1 / 60); run(2);
    shot(name);
  }
  if (want('drone-kill')) { // shot down for real, from the way
    await begin();
    reach(1); run(240); at([1.6, 6, -8, 8, 14]);
    const drone = world().climb.posts.list.filter((p) => p.def.kind === 'drone')[0].actor;
    for (let n = 0; n < 900 && drone.alive; n++) { game.setPlayerCommand({ aimAt: [drone.pos.x, drone.pos.y + drone.orb, drone.pos.z], fireHeld: true }); game.step(1 / 60); cap.frame(); }
    if (drone.alive || game.climb().kills !== 1) throw Error('the drone does not fall: ' + JSON.stringify(game.climb()));
    game.clearPlayerCommand();
    const d = drone.pos, me = world().actors[0].pos;
    look((Math.atan2(-(d.x - me.x), -(d.z - me.z)) * 180) / Math.PI, 14);
    game.step(0.15); run(9);
    shot('drone-kill');
  }
  if (want('ride')) { at([7.7, 20, -14, -60, -24]); game.step(5.2); look(-50, -30); run(4); shot('ride'); }
  if (want('ghost')) { const s = world().climb; s.seconds = 13; at([-9.2, 6, 4, 60, -8]); shot('ghost'); }
  if (want('wrist') && xr) { at([-8, 38, 8, 120, 0]); pose({ ...HANDS, head: { p: [0, 1.6, 0], pitch: -0.42, yaw: 0.22 }, left: { p: [-0.13, 1.33, -0.36], yaw: -0.2, pitch: 0.75 } }); run(30); shot('wrist'); head(0); }
  if (want('flight')) { reach(14); game.teleport(0, 50, 24.5); game.step(1.1); look(-172, -66); run(4); shot('flight'); }
  if (want('pause-menu')) { look(-172, -20); game.setPitch(null); game.setPaused(true); run(20); shot('pause-menu'); game.setPaused(false); run(5); }
  if (want('results')) {
    const c = world().climb;
    c.seconds = 131.2; c.hits = 9; c.falls = 2;
    for (let i = 0; i < 9; i++) c.hit[i] = 1;
    reach(14); game.teleport(0, 0.05, 25); game.step(0.4); look(20, 0); game.setPitch(null); run(6);
    game.holdSim(false);
    for (let i = 0; i < 16; i++) cap.frame(200);
    game.holdSim(true);
    run(30); await turn(); run(30);
    if (game.getState().appState !== 'results') throw Error('no results screen: ' + JSON.stringify(game.climb()));
    shot('results');
  }
  cap.run(true);
  cap.draw = true;
  return { images, rows };
}

/** A best run to climb against: along the first stretches with one position every fifth of a second. */
function ghostText() {
  const way = [[0, 7.3, 0, 7], [3, 7.3, 6, -7], [6, 0, 6, -8], [9, -8, 6, -8], [11, -8.5, 6, 3.8], [14, -21, 6, 4], [60, -21, 6, 4]], bytes = [];
  for (let i = 0; i < 300; i++) {
    const s = i / 5, k = Math.max(1, way.findIndex((w) => w[0] >= s)), a = way[k - 1], b = way[k], f = Math.min(1, (s - a[0]) / (b[0] - a[0]));
    for (let j = 1; j < 4; j++) { const v = Math.round((a[j] + (b[j] - a[j]) * f) * 100) & 0xffff; bytes.push(v & 255, v >> 8); }
    bytes.push(64);
  }
  return Buffer.from(bytes).toString('base64');
}

const server = await preview({ build: { outDir: value('dist', 'dist') }, preview: { host: '127.0.0.1', port: Number(value('port', '4222')), strictPort: true } });
let browser;
const metrics = [];
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const xr of [false, true]) {
    if (args.includes(xr ? '--no-xr' : '--no-desktop')) continue;
    const page = await browser.newPage({ viewport: xr ? { width: 1280, height: 720 } : { width, height } }), errors = [];
    page.setDefaultTimeout(600000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(installCaptureClock);
    if (xr) await page.addInitScript(installFakeXr, { eyeWidth: 1680, eyeHeight: 1760 });
    await page.addInitScript((ghost) => {
      const e = (runs, bestTime, fewestFalls, mostTargets) => ({ runs, bestTime, fewestFalls, mostTargets, splits: [0, 4.1, 7, 14.6, 20, 31, 45, 55, 60, 66, 74, 90, 96, 104, 112, 121], ghost });
      localStorage.setItem('arenashooter.climb.v1', JSON.stringify({ comfort: e(2, 188.4, 4, 6), standard: e(7, 121.3, 0, 11), 'standard:enemies': e(3, 133.9, 2, 9) }));
    }, ghostText());
    const t0 = Date.now(), tag = xr ? 'xr' : `${width}x${height}`;
    await page.goto(`${server.resolvedUrls.local[0]}?mute=1&lang=${LANG}&debug=0`);
    await page.waitForFunction(() => window.__game?.ready);
    await page.evaluate((id) => document.querySelector(`[data-testid="${id}"]`).click(), xr ? 'enter-vr' : 'play-desktop');
    if (xr) await page.waitForFunction(() => document.querySelector('#app canvas').width > 3000);
    await page.waitForTimeout(400);
    const { images, rows } = await page.evaluate(capture, { xr, only: ONLY, quality: QUALITY, prefix: `${tag}-`, views: VIEWS });
    for (const [name, data] of Object.entries(images)) writeFileSync(`${dir}/${tag}-${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
    metrics.push(...rows);
    if (errors.length) throw Error(errors.join('\n'));
    const match = rows.filter((r) => !/home|rules|records|arenas|results|pause-menu/.test(r.name)), max = (k) => Math.max(0, ...match.map((r) => r[k]));
    console.log(`${tag}: ${rows.length} shots, on the course: draw calls <= ${max('drawCalls')}, triangles <= ${max('triangles')}, programs ${[...new Set(match.map((r) => r.programs))].join('/')}, textures ${max('textures')} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    await page.close();
  }
} finally {
  writeFileSync(`${dir}/metrics.json`, JSON.stringify(metrics, null, 1));
  await browser?.close();
  await server.close();
}
