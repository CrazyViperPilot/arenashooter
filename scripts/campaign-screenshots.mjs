// Reproducible captures of the campaign from a production build (build first): menus, HUD and radio, the commander, the Core.
//   node scripts/campaign-screenshots.mjs <label> [--lang=en] [--shots=core-closed,core-open] [--no-xr] [--no-desktop] [--size=1920x1080]
//     [--quality=balanced] [--dist=dir] [--port=4227]
// Output: test-results/campaign/<label>/<size|xr>-<shot>.jpg plus metrics.json (draw calls, triangles, programs, textures).
// Robots, commander, anchors and stages come from the real match logic; the player is protected and its hits are dealt by the script.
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
const dir = 'test-results/campaign/' + label;
mkdirSync(dir, { recursive: true });

async function capture({ xr, only, quality, prefix }) {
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
  const RAY = { p: [0.22, 1.15, -0.35], pitch: 0.16, yaw: 0.1 };
  const COMBAT = { head: { p: [0, 1.6, 0], pitch: 0 }, left: { p: [-0.24, 1.14, -0.34], yaw: -0.35, pitch: 0.95 }, right: { p: [0.17, 1.33, -0.42], pitch: Math.PI / 4 }, rightRay: { p: [0.17, 1.33, -0.42] }, leftRay: null };
  const WRIST = { ...COMBAT, head: { p: [0, 1.6, 0], pitch: -0.42, yaw: 0.22 }, left: { p: [-0.13, 1.33, -0.36], yaw: -0.2, pitch: 0.75 } };
  const pose = (p) => { if (xr) window.__xrDevice.set(p); };
  const click = (w) => { if (!game.uiClick(w)) throw Error('No widget ' + w); run(12); };
  const world = () => window.__fx.world, me = () => world().actors[0], core = () => world().campaign.core;

  cap.run(false);
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => (game.getState().appState === 'match' && !game.getState().paused ? document.querySelector('#app canvas') : null) });
  game.setSettings({ quality });
  pose({ ...COMBAT, head: { p: [0, 1.6, 0] }, right: { p: RAY.p }, rightRay: RAY });
  run(20); await turn(); run(20);
  if (['home', 'chapters', 'briefing', 'rules', 'records'].some(want)) {
    click('mode:campaign'); shot('home');
    click('rules'); shot('rules'); click('back');
    click('records'); shot('records'); click('back');
    click('chapters'); shot('chapters'); click('start'); shot('briefing'); click('back'); click('back');
  }

  game.holdSim(true);
  const begin = async (chapter, over = {}) => {
    cap.draw = true;
    cap.run(true);
    await game.startMatch({ mode: 'campaign', chapter, variant: 'classic', difficulty: 'medium', seed: 3, spectate: false, dummies: 0, ...over });
    cap.run(false);
    cap.draw = false;
    pose(COMBAT);
    me().god = true;
    document.dispatchEvent(new Event('pointerlockchange'));
    game.step(3.02);
    run(10);
    await turn();
  };
  /** Turns the player towards a place. */
  const face = ([x, y, z], down = 0) => {
    const p = me().pos, dx = x - p.x, dy = y - p.y - 1.6, dz = z - p.z;
    game.setYaw(Math.atan2(-dx, -dz));
    game.setPitch(Math.atan2(dy, Math.hypot(dx, dz)) - down);
  };
  const mid = () => { const a = core().actor; return [a.pos.x, a.pos.y + a.orb, a.pos.z]; };
  const say = (seconds) => { for (let t = 0; t < seconds; t += 0.05) { game.step(0.05); run(1, 50); } };
  /** Until the Core does this. */
  const until = (f, max = 40) => { for (let i = 0; i < max * 60 && !f(); i++) { game.step(1 / 60); if (i % 6 === 0) run(1, 100); } if (!f()) throw Error('never came: ' + f); };

  if (['start', 'fight', 'commander', 'won', 'next', 'pause-menu', 'scoreboard'].some(want)) {
    await begin(1);
    say(1.6); shot('start');
    say(5); shot('fight');
    if (want('scoreboard')) { game.showScoreboard(true); run(20); shot('scoreboard'); game.showScoreboard(null); run(5); }
    if (want('pause-menu')) { game.setPaused(true); run(20); shot('pause-menu'); game.setPaused(false); run(5); }
    const s = () => game.campaign();
    for (let i = 0; i < 300 && s().commander < 0; i++) { game.campaignHit('robots'); game.step(0.25); }
    const b = world().actors[s().commander], p = me().pos;
    game.step(0.3);
    const yaw = Math.atan2(-(0 - p.x), -(0 - p.z));
    game.teleportActor(b.id, p.x - Math.sin(yaw) * 6, p.y + 0.05, p.z - Math.cos(yaw) * 6);
    game.step(0.05); face([b.pos.x, b.pos.y + 1.6, b.pos.z]); say(0.9); face([b.pos.x, b.pos.y + 1.6, b.pos.z]); shot('commander');
    Object.assign(me(), { frags: 10, kills: 10, shotsFired: 210, shotsHit: 88, damageDealt: 1300 });
    world().match.playTime = 214;
    b.god = false;
    game.campaignHit('robots'); game.step(0.2); run(6);
    game.holdSim(false);
    for (let i = 0; i < 40 && game.getState().appState !== 'results'; i++) { cap.frame(200); await turn(); }
    game.holdSim(true);
    run(40); await turn(); run(20); shot('won');
    if (want('next')) { game.uiClick('next'); run(12); shot('next'); }
  }

  if (['core-closed', 'core-aim', 'core-lock', 'core-open', 'core-fan', 'core-ring', 'core-dead', 'core-end', 'anchor', 'epilogue', 'wrist'].some(want)) {
    await begin(8);
    // The gallery of the first level, with the shaft in front.
    const stand = () => { game.teleport(...window.__spot); };
    const best = world().map.spawns.map((s) => s.pos).sort((a, b) => Math.abs(Math.hypot(a[0], a[2]) - 17) - Math.abs(Math.hypot(b[0], b[2]) - 17))[0];
    window.__spot = [best[0], best[1] + 0.02, best[2]];
    stand(); say(2); face(mid(), 0.05); run(8); shot('core-closed');
    say(1); const a = core().anchors[0].pos; game.teleport(a.x > 0 ? a.x - 4.2 : a.x + 4.2, a.y + 0.6, a.z + 3.4); game.step(0.3); face([a.x, a.y + 0.5, a.z]); run(8); shot('anchor');
    if (xr) { stand(); game.step(0.05); face(mid()); pose(WRIST); run(30); shot('wrist'); pose(COMBAT); }
    stand();
    if (['core-aim', 'core-lock'].some(want)) {
      game.campaignHit('anchors'); say(0.4); game.campaignHit('core'); say(3); stand();
      until(() => core().attack === 'beam' && core().phase === 'windup'); game.step(0.8); face(mid(), 0.03); run(6); shot('core-aim');
      until(() => core().phase === 'lock'); game.step(0.3); face(mid(), 0.03); run(6); shot('core-lock');
    }
    game.campaignHit('anchors'); game.step(0.05); face(mid(), 0.05); run(5); say(0.6); stand(); face(mid(), 0.05); shot('core-open');
    until(() => core().phase === 'windup' && core().attack !== 'beam'); game.step(0.4); face(mid()); run(6); shot('core-ring');
    until(() => core().phase === 'volley'); face(mid()); run(3); shot('core-fan');
    for (let i = 0; i < 12 && game.campaign().core.stage < 2; i++) { game.campaignHit('anchors'); say(0.3); game.campaignHit('core'); say(0.3); }
    say(2.5); game.campaignHit('anchors'); say(1.5); stand(); face(mid());
    game.campaignHit('core'); game.step(1 / 60); run(1); for (let i = 0; i < 12; i++) run(1, 90); shot('core-dead');
    for (let i = 0; i < 8; i++) run(1, 90); shot('core-end');
    game.holdSim(false);
    for (let i = 0; i < 60 && game.getState().appState !== 'results'; i++) { cap.frame(200); await turn(); }
    run(40); await turn(); run(20); shot('epilogue');
  }
  if (want('failed')) {
    game.holdSim(true);
    await begin(3, { difficulty: 'hard' });
    say(3);
    world().survival.lives = 1;
    world().match.playTime = 131;
    me().god = false; me().health = 1; me().armor = 0; game.teleport(0, -300, 0); game.step(1 / 60); run(8); 
    game.holdSim(false);
    for (let i = 0; i < 60 && game.getState().appState !== 'results'; i++) { cap.frame(200); await turn(); }
    run(40); await turn(); run(20); shot('failed');
  }
  cap.run(true);
  cap.draw = true;
  return { images, rows };
}

const server = await preview({ build: { outDir: value('dist', 'dist') }, preview: { host: '127.0.0.1', port: Number(value('port', '4227')), strictPort: true } });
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
      const e = (wins, bestSeconds, mostLives) => ({ wins, bestSeconds, mostLives });
      localStorage.setItem('arenashooter.campaign.v1', JSON.stringify({ '1:medium': e(2, 236, 6), '2:medium': e(1, 291, 4), '3:easy': e(1, 344, 7), '4:hard': e(1, 402, 1) }));
    });
    const t0 = Date.now(), tag = xr ? 'xr' : `${width}x${height}`;
    await page.goto(`${server.resolvedUrls.local[0]}?mute=1&lang=${LANG}&debug=0`);
    await page.waitForFunction(() => window.__game?.ready);
    await page.evaluate((id) => document.querySelector(`[data-testid="${id}"]`).click(), xr ? 'enter-vr' : 'play-desktop');
    if (xr) await page.waitForFunction(() => document.querySelector('#app canvas').width > 3000);
    await page.waitForTimeout(400);
    const { images, rows } = await page.evaluate(capture, { xr, only: ONLY, quality: QUALITY, prefix: `${tag}-` });
    for (const [name, data] of Object.entries(images)) writeFileSync(`${dir}/${tag}-${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
    metrics.push(...rows);
    if (errors.length) throw Error(errors.join('\n'));
    const match = rows.filter((r) => !/home|chapters|briefing|rules|records|won|next|epilogue|failed|pause-menu/.test(r.name)), max = (k) => Math.max(0, ...match.map((r) => r[k]));
    console.log(`${tag}: ${rows.length} shots, in the match: draw calls <= ${max('drawCalls')}, triangles <= ${max('triangles')}, programs ${[...new Set(match.map((r) => r.programs))].join('/')}, textures ${max('textures')} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    await page.close();
  }
} finally {
  writeFileSync(`${dir}/metrics.json`, JSON.stringify(metrics, null, 1));
  await browser?.close();
  await server.close();
}
