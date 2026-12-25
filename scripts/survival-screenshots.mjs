// Reproducible captures of the survival mode from a production build (build first): menus, waves, HUD, end of a run.
//   node scripts/survival-screenshots.mjs <label> [--map=foundry] [--lang=en] [--shots=fight,boss] [--no-xr] [--no-desktop] [--size=1920x1080]
//     [--quality=balanced] [--dist=dir] [--port=4221]
// Output: test-results/survival/<label>/<map>-<size|xr>-<shot>.jpg plus metrics.json (draw calls, triangles, programs, textures).
// Waves, reinforcements and lives come from the real match logic; only the player is protected and bots are put in the picture.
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
const MAP = value('map', 'foundry'), LANG = value('lang', 'en'), QUALITY = value('quality', 'balanced');
const ONLY = value('shots', '').split(',').filter(Boolean);
const [width, height] = value('size', '1920x1080').split('x').map(Number);
const dir = 'test-results/survival/' + label;
mkdirSync(dir, { recursive: true });

async function capture({ mapId, xr, only, quality, prefix }) {
  const game = window.__game, cap = window.__cap, images = {}, rows = [];
  const want = (n) => only.length === 0 || only.includes(n);
  const run = (n, ms = 1000 / 60) => { cap.draw = false; for (let i = 0; i < n; i++) cap.frame(ms); };
  const locked = () => document.dispatchEvent(new Event('pointerlockchange'));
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
  const RAY = { p: [0.22, 1.15, -0.35], pitch: 0.16, yaw: 0.1 };
  const COMBAT = { head: { p: [0, 1.6, 0], pitch: -0.05 }, left: { p: [-0.24, 1.14, -0.34], yaw: -0.35, pitch: 0.95 }, right: { p: [0.17, 1.33, -0.42], pitch: Math.PI / 4 }, rightRay: { p: [0.17, 1.33, -0.42] }, leftRay: null };
  const WRIST = { ...COMBAT, head: { p: [0, 1.6, 0], pitch: -0.42, yaw: 0.22 }, left: { p: [-0.13, 1.33, -0.36], yaw: -0.2, pitch: 0.75 } };
  const pose = (p) => { if (xr) window.__xrDevice.set(p); };
  const click = (w) => { if (!game.uiClick(w)) throw Error('No widget ' + w); run(12); };
  const world = () => window.__fx.world, me = () => world().actors[0], bots = () => world().actors.slice(1).filter((a) => a.alive);

  cap.run(false);
  // No mouse to capture here: the hint about it would stand in every picture.
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => (game.getState().appState === 'match' && !game.getState().paused ? document.querySelector('#app canvas') : null) });
  game.setSettings({ quality });
  pose({ ...COMBAT, head: { p: [0, 1.6, 0] }, right: { p: RAY.p }, rightRay: RAY });
  run(20); await turn(); run(20);
  shot('home');
  if (['rules', 'rules-deathmatch', 'rules-lives', 'records', 'home-survival'].some(want)) {
    click('mode:deathmatch'); click('rules'); shot('rules-deathmatch'); click('back');
    click('mode:survival'); click('rules'); click('difficulty:easy'); shot('rules');
    click('lives:20'); shot('rules-lives'); click('difficulty:medium');
    click('back'); shot('home-survival');
    click('records'); click('mode:survival'); click('difficulty:easy'); shot('records'); click('back');
  }

  game.holdSim(true);
  const begin = async (over) => {
    cap.draw = true;
    cap.run(true);
    await game.startMatch({ mapId, mode: 'survival', lives: 0, variant: 'classic', difficulty: 'medium', seed: 3, spectate: false, dummies: 0, ...over });
    cap.run(false);
    cap.draw = false;
    pose(COMBAT);
    me().god = true;
    locked();
    game.step(3.05);
    run(60);
    await turn();
  };
  const V = (x, y, z) => me().pos.clone().set(x, y, z);
  const trace = (a, b) => {
    const out = { fraction: 1, endPos: V(0, 0, 0), normal: V(0, 0, 0), startSolid: false, allSolid: false, hit: false, brush: null, surface: null };
    world().col.traceRay(a, b, out);
    return out.fraction;
  };
  let spot, yaw = 0;
  /** Player spawn with the longest view, looking along it. */
  const choose = () => {
    let best = -1;
    for (const s of world().map.spawns) {
      const [x, y, z] = [s.pos[0], s.pos[1] + 0.01, s.pos[2]];
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2, dx = -Math.sin(a), dz = -Math.cos(a);
        let d = 1e9;
        for (const side of [-0.9, 0, 0.9]) d = Math.min(d, trace(V(x + dz * side, y + 1, z - dx * side), V(x + dz * side + dx * 40, y + 1, z - dx * side + dz * 40)) * 40);
        if (d > best + 0.5) { best = d; spot = [x, y, z]; yaw = a; }
      }
    }
  };
  const stand = () => { game.teleport(...spot); game.setYaw(yaw); game.setPitch(-0.02); };
  const place = (a, ahead, side) => {
    const s = Math.sin(yaw), c = Math.cos(yaw), x = spot[0] - s * ahead + c * side, z = spot[2] - c * ahead - s * side, top = spot[1] + 1.6;
    game.teleportActor(a.id, x, top - 12 * trace(V(x, top, z), V(x, top - 12, z)) + 0.02, z);
  };
  const drop = (keep = 0) => { for (const b of bots().slice(keep)) game.teleportActor(b.id, 0, -300, 0); game.step(1 / 60); };
  /** Runs the wave down until only `n` bots are left. */
  const until = (n) => { for (let i = 0; i < 400 && game.survival().enemies > n; i++) { drop(Math.max(0, n - (game.survival().enemies - bots().length))); game.step(0.5); } };
  const GRID = [[8, 0], [10, 2.6], [10, -2.6], [13, 1.2], [13, -1.4], [15, 3.4], [15, -3.4], [18, 0.2], [18, 2.6], [18, -2.6]];
  const line = (n) => { bots().slice(0, n).forEach((b, i) => place(b, ...GRID[i])); };
  const wave = (n) => { game.nextWave(n); game.step(0.05); };
  /** Fresh start of a scene: old messages gone, the player at the chosen place. */
  const quiet = () => { stand(); run(80, 100); };

  await begin({});
  choose(); stand();
  if (want('wave')) { wave(1); stand(); run(14); shot('wave'); game.step(1.2); until(0); quiet(); }
  if (want('special')) { game.nextWave(5); game.step(0.05); stand(); run(14); shot('special'); game.step(1); until(0); run(14); stand(); shot('life-back'); quiet(); }
  if (want('fight')) { wave(14); game.step(6); quiet(); line(9); game.step(0.35); stand(); run(6); shot('fight'); until(0); quiet(); }
  if (want('pause')) { game.step(0.02); run(20); shot('pause'); }
  if (['last-behind', 'last-front'].some(want)) {
    wave(3); game.step(4); until(2); quiet(); until(1);
    const b = bots()[0];
    b.god = true;
    place(b, 17, -1.5); game.step(1 / 60); stand(); run(14); shot('last-front');
    quiet(); place(b, -6, 2); stand(); run(6); shot('last-behind');
    b.god = false; until(0); quiet();
  }
  if (['boss', 'boss-start', 'ten'].some(want)) {
    wave(10); stand(); run(14); shot('boss-start');
    game.step(1); quiet(); place(world().actors.find((a) => a.scale > 1), 8, 0.8); bots().filter((b) => b.scale === 1).slice(0, 2).forEach((b, i) => place(b, 9, i ? 3.4 : -2.4));
    game.step(0.25); stand(); run(6); shot('boss'); until(0); quiet();
    wave(24); game.step(9); quiet(); line(10); game.step(0.05); stand(); run(3); shot('ten');
  }
  if (xr) { pose(WRIST); stand(); run(30); shot('wrist'); if (game.survival().phase === 'fight') until(0); run(20); shot('wrist-pause'); pose(COMBAT); quiet(); }
  if (want('scoreboard')) { game.showScoreboard(true); run(20); shot('scoreboard'); game.showScoreboard(null); }
  if (want('pause-menu')) { game.setPaused(true); run(20); shot('pause-menu'); game.setPaused(false); run(5); }

  // The end: three lives lost for real, against the wave that runs then.
  if (['last-life', 'over', 'results'].some(want)) {
    await begin({ lives: 2, difficulty: 'easy' });
    choose(); stand();
    wave(7); game.step(3); quiet();
    Object.assign(me(), { frags: 34, kills: 34, shotsFired: 410, shotsHit: 168, damageDealt: 4210 });
    world().match.playTime = 512;
    const die = () => { me().god = false; me().health = 1; me().armor = 0; game.teleport(0, -300, 0); game.step(1 / 60); stand(); };
    die(); game.step(5.4); stand(); run(8, 60); await turn(); run(12); shot('last-life');
    die(); run(10); shot('over');
    game.holdSim(false);
    for (let i = 0; i < 16; i++) cap.frame(200);
    game.holdSim(true);
    run(30); await turn(); run(30);
    if (game.getState().appState !== 'results') throw Error('no results screen: ' + JSON.stringify([game.survival(), me().alive, world().match.phase]));
    shot('results');
  }
  cap.run(true);
  cap.draw = true;
  return { images, rows };
}

const PORT = Number(value('port', '4221'));
const server = await preview({ build: { outDir: value('dist', 'dist') }, preview: { host: '127.0.0.1', port: PORT, strictPort: true } });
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
    await page.addInitScript(() => {
      const e = (runs, bestWave, bestKills, bestSeconds, bestAccuracy) => ({ runs, bestWave, bestKills, bestSeconds, bestAccuracy });
      localStorage.setItem('arenashooter.survival.v1', JSON.stringify({
        'foundry/easy/classic': e(4, 6, 27, 498, 38), 'reactor/easy/classic': e(2, 11, 52, 1034, 35), 'spire/easy/classic': e(1, 8, 31, 640, 44), 'temple/easy/classic': e(7, 13, 68, 1260, 36),
      }));
    });
    const t0 = Date.now(), tag = xr ? 'xr' : `${width}x${height}`;
    await page.goto(`${server.resolvedUrls.local[0]}?mute=1&lang=${LANG}&debug=0`);
    await page.waitForFunction(() => window.__game?.ready);
    await page.evaluate((id) => document.querySelector(`[data-testid="${id}"]`).click(), xr ? 'enter-vr' : 'play-desktop');
    if (xr) await page.waitForFunction(() => document.querySelector('#app canvas').width > 3000);
    await page.waitForTimeout(400);
    const { images, rows } = await page.evaluate(capture, { mapId: MAP, xr, only: ONLY, quality: QUALITY, prefix: `${MAP}-${tag}-` });
    for (const [name, data] of Object.entries(images)) writeFileSync(`${dir}/${MAP}-${tag}-${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
    metrics.push(...rows);
    if (errors.length) throw Error(errors.join('\n'));
    const match = rows.filter((r) => !/home|rules|records|results|pause-menu/.test(r.name)), max = (k) => Math.max(0, ...match.map((r) => r[k]));
    console.log(`${MAP} ${tag}: ${rows.length} shots, in the match: draw calls <= ${max('drawCalls')}, triangles <= ${max('triangles')}, programs ${[...new Set(match.map((r) => r.programs))].join('/')}, textures ${max('textures')} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    await page.close();
  }
} finally {
  writeFileSync(`${dir}/metrics.json`, JSON.stringify(metrics, null, 1));
  await browser?.close();
  await server.close();
}
