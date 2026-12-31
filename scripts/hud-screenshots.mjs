// Reproducible captures of every HUD state from the production build (build first).
//   node scripts/hud-screenshots.mjs <label> [--maps=foundry,spire] [--sizes=1920x1080,2560x1080] [--shots=combat,critical] [--no-xr] [--no-desktop] [--variant=oneHit] [--dist=dir] [--port=4217]
// Output: test-results/hud/<label>/<map>-<size|xr>-<shot>.jpg plus metrics-<port>.json (draw calls, triangles, programs, textures).
// The simulation is stepped by the script, frames run on a scripted clock, and states come from the real match logic or
// from real game events. The script only uses `window.__game` and `window.__fx`, so it runs unchanged on older builds.
// XR: a simulated device (scripts/lib/fakeXr.mjs) drives the game's real XR path; this is no headset test.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';
import { installCaptureClock, installFakeXr } from './lib/fakeXr.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const label = args.find((a) => !a.startsWith('--')) ?? 'current';
if (!/^[\w-]+$/.test(label)) throw Error('Expected a simple output label');
const list = (name, fallback) => (args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback).split(',').filter(Boolean);
const MAPS = list('maps', 'foundry,reactor,spire,temple,district,archive,caravan,caldera,meridian,canyon,academy');
const SIZES = list('sizes', '1920x1080').map((s) => s.split('x').map(Number));
const ONLY = list('shots', '');
const SETTINGS = JSON.parse(args.find((a) => a.startsWith('--settings='))?.slice(11) ?? '{}');
const VARIANT = list('variant', 'classic')[0]; // match variant
const EYE = { eyeWidth: 1680, eyeHeight: 1760 }; // Quest 3 default eye buffer
const PORT = Number(args.find((a) => a.startsWith('--port='))?.slice(7) ?? 4217); // own port per process when maps are split over several runs
const dir = 'test-results/hud/' + label;
mkdirSync(dir, { recursive: true });

/** Runs in the page: one map, all desktop or XR states. Returns { images, rows }. */
async function capture({ mapId, xr, only, settings, prefix, variant }) {
  const game = window.__game, cap = window.__cap;
  const images = {}, rows = [];
  const want = (n) => only.length === 0 || only.includes(n);
  const match = { mapId, botCount: 7, seed: 3, difficulty: 'easy', fragLimit: 20, timeLimitMin: 10, spectate: false, dummies: 0, variant };
  const start = async (over) => {
    cap.draw = true;
    cap.run(true);
    await game.startMatch({ ...match, ...over });
    cap.run(false);
    cap.draw = false;
  };
  const world = () => window.__fx.world;
  const me = () => world().actors[0];
  const run = (n, ms = 1000 / 60) => { cap.draw = false; for (let i = 0; i < n; i++) cap.frame(ms); };
  const shot = (name) => {
    cap.draw = true;
    cap.frame();
    const s = game.getState();
    rows.push({ name: prefix + name, drawCalls: s.drawCalls, triangles: s.triangles, programs: s.programs, textures: s.textures });
    images[name] = document.querySelector('#app canvas').toDataURL('image/jpeg', 0.93);
    cap.draw = false;
  };
  const V = (x, y, z) => me().pos.clone().set(x, y, z);
  const trace = (a, b) => {
    const out = { fraction: 1, endPos: V(0, 0, 0), normal: V(0, 0, 0), startSolid: false, allSolid: false, hit: false, brush: null, surface: null };
    world().col.traceRay(a, b, out);
    return out.fraction;
  };
  // Observer spots with an open lane (the same ones as scripts/polish-match.mjs); other maps use the widest player spawn.
  const SPOTS = { reactor: [17.7, 0.01, -11.8], spire: [20.5, 0.01, -12.5], temple: [-14, 0.01, 1.8], district: [-4, 7.51, 0.6], archive: [9.4, 0.01, 0.4] };
  let spot, yaw = 0;
  const openYaw = ([x, y, z]) => {
    let best = -1;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2, dx = -Math.sin(a), dz = -Math.cos(a);
      let d = 1e9;
      for (const side of [-0.6, 0, 0.6]) {
        const sx = x + dz * side, sz = z - dx * side;
        d = Math.min(d, trace(V(sx, y + 1, sz), V(sx + dx * 40, y + 1, sz + dz * 40)) * 40);
      }
      if (d > best + 0.5) { best = d; yaw = a; }
    }
    return best;
  };
  const chooseSpot = () => {
    spot = SPOTS[mapId];
    if (spot === undefined) {
      let best = -1;
      for (const s of world().map.spawns) {
        const p = [s.pos[0], s.pos[1] + 0.01, s.pos[2]], d = openYaw(p);
        if (d > best) { best = d; spot = p; }
      }
    }
    openYaw(spot);
    chooseHidden();
  };
  const stand = (pitch = 0) => {
    game.teleport(...spot);
    game.setYaw(yaw);
    game.setPitch(pitch);
  };
  /** Bot `i` on the floor `ahead` m in front of the player and `side` m to the right, facing the player. */
  const place = (i, ahead, side) => {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const x = spot[0] - s * ahead + c * side, z = spot[2] - c * ahead - s * side;
    const top = spot[1] + 1.6;
    const f = trace(V(x, top, z), V(x, top - 12, z));
    game.teleportActor(i, x, top - 12 * f + 0.02, z);
    const b = world().actors[i];
    b.viewYaw = yaw + Math.PI;
    return [b.pos.x, b.pos.y + 1.15, b.pos.z];
  };
  const WEAPONS = ['pulse', 'shotgun', 'plasma', 'rocket', 'rail'];
  /** Direct loadout: ammo as { weapon: [mag, reserve] }; weapons that are not listed are not owned. */
  const loadout = (weapon, ammo) => {
    if (variant === 'oneHit' || variant === 'rockets') return; // everybody keeps the variant's weapon
    const p = me();
    for (const w of WEAPONS) {
      const a = ammo[w];
      p.weapons[w].owned = a !== undefined;
      p.weapons[w].mag = a?.[0] ?? 0;
      p.weapons[w].reserve = a?.[1] ?? 0;
    }
    p.weapon = weapon;
    p.pendingWeapon = null;
    p.weaponPhase = 'idle';
    p.weaponTimer = 0;
  };
  const vitals = (h, a) => { me().health = h; me().armor = a; };
  const FULL = { pulse: [40, 80], shotgun: [0, 14], plasma: [40, 60], rocket: [0, 9], rail: [0, 6] };
  const scores = (own, others) => {
    const bots = world().actors.slice(1);
    me().frags = own;
    me().deaths = 5;
    me().kills = own;
    me().shotsFired = 210;
    me().shotsHit = 88;
    me().damageDealt = 1840;
    bots.forEach((b, i) => {
      b.frags = others[i] ?? 0;
      b.kills = Math.max(0, b.frags);
      b.deaths = 3 + ((i * 5) % 7);
      b.shotsFired = 90 + i * 37;
      b.shotsHit = 24 + i * 11;
      b.damageDealt = 320 + b.frags * 105;
    });
  };
  const emit = (...events) => { for (const e of events) world().emit(e); game.step(1 / 60); };
  /** Spawn points the player cannot see: bots wait there alive until a state places them. */
  let hidden = [];
  const chooseHidden = () => {
    const eye = V(spot[0], spot[1] + 1.6, spot[2]);
    hidden = world().map.spawns.map((s) => s.pos).filter(([x, y, z]) => Math.hypot(x - spot[0], z - spot[2]) > 4 &&
      ((x - spot[0]) * -Math.sin(yaw) + (z - spot[2]) * -Math.cos(yaw) < 0 || trace(eye, V(x, y + 1.6, z)) < 0.98));
  };
  /** Back to a quiet, healthy state: timers of earlier states run out without rendering. */
  const quiet = () => {
    const p = me();
    for (let i = 0; i < 8 && world().actors.some((a) => !a.alive); i++) game.step(1);
    p.god = true;
    p.alive = true;
    game.clearPlayerCommand();
    game.showScoreboard(null);
    game.showWheel(null);
    for (let i = 1; i < world().actors.length; i++) {
      const b = world().actors[i];
      b.god = true;
      b.weaponPhase = 'cooldown'; // they stand where the script puts them and do not shoot
      b.weaponTimer = 1e6;
      const h = hidden[i % hidden.length];
      game.teleportActor(i, h[0], h[1] + 0.02, h[2]);
      world().emit({ type: 'spawn', actor: i, pos: h }); // clears a death animation left by a scripted `kill` event
    }
    stand();
    vitals(100, 0);
    loadout('pulse', FULL);
    world().projectiles.forEach((q) => { q.active = false; });
    game.step(1 / 60);
    stand();
    run(75, 100);
  };
  const damage = (attacker, amount, bearing, health, armor) => {
    const a = yaw + bearing;
    vitals(health, armor);
    return { type: 'damage', victim: 0, attacker, cause: amount > 50 ? 'rocket' : 'pulse', amount, health, armor, dir: [Math.sin(a), 0, Math.cos(a)], point: null };
  };
  const hit = (victim, amount, armor = 0) => {
    const b = world().actors[victim];
    return { type: 'damage', victim, attacker: 0, cause: me().weapon, amount, health: 60, armor, dir: [-Math.sin(yaw), 0, -Math.cos(yaw)], point: [b.pos.x, b.pos.y + 1.1, b.pos.z] };
  };
  const kill = (killer, victim, cause) => ({ type: 'kill', victim, killer, cause, suicide: killer < 0 });

  // XR poses (local floor): combat stance, wrist raised into view, gun hand aimed at a target.
  const COMBAT = { head: { p: [0, 1.6, 0], pitch: -0.05 }, left: { p: [-0.24, 1.14, -0.34], yaw: -0.35, pitch: 0.95 }, right: { p: [0.17, 1.33, -0.42], pitch: Math.PI / 4 }, rightRay: { p: [0.17, 1.33, -0.42] }, leftRay: null };
  const WRIST = { ...COMBAT, head: { p: [0, 1.6, 0], pitch: -0.42, yaw: 0.22 }, left: { p: [-0.13, 1.33, -0.36], yaw: -0.2, pitch: 0.75 } };
  const pose = (p) => { if (xr) window.__xrDevice.set(p); };

  game.holdSim(true);
  game.setSettings({ quality: 'balanced', botPalette: 'standard', ...settings });
  await start({});
  pose(COMBAT);
  if (xr) { cap.frame(); }
  chooseSpot();

  const POWERS = ['powerDamage', 'powerShield', 'powerDrain', 'powerAmmo'];
  const power = (i, kind, seconds) => { world().actors[i].power = kind; world().actors[i].powerUntil = world().time + seconds; };
  let restore = null;
  const shots = {
    countdown() { game.step(0.2); run(8); },
    fight() { game.step(2.83); run(20); },
    normal() { quiet(); },
    combat() {
      quiet(); scores(7, [9, 6, 4, 4, 3, 1, 0]); vitals(74, 50); loadout('shotgun', FULL);
      place(1, 7, 0); place(2, 12, 2.4); place(3, 15, -2.6);
      emit(kill(3, 4, 'rocket'), kill(0, 5, 'shotgun'), kill(1, 6, 'rail'), kill(-1, 7, 'void'));
      run(40);
    },
    overheal() { quiet(); vitals(168, 135); loadout('plasma', FULL); place(1, 9, 0); run(40); },
    critical() { quiet(); scores(7, [9, 6, 4, 4, 3, 1, 0]); vitals(18, 0); loadout('rocket', { ...FULL, rocket: [0, 2] }); place(1, 9, 0.2); run(90); },
    'armor-hit'() { quiet(); vitals(92, 120); run(20); emit(damage(1, 60, 0.4, 72, 80)); run(9); },
    pickup() {
      quiet(); vitals(55, 25); run(20);
      const pk = world().map.pickups.map((q, index) => ({ kind: q.kind, index }));
      const h = pk.find((q) => q.kind === 'health50' || q.kind === 'health25') ?? pk[0], a = pk.find((q) => q.kind.startsWith('armor')) ?? pk[0];
      vitals(80, 75);
      emit({ type: 'pickup', actor: 0, index: h.index, kind: h.kind }, { type: 'pickup', actor: 0, index: a.index, kind: a.kind });
      run(9);
    },
    pulse() { quiet(); loadout('pulse', FULL); place(1, 9, 1.2); run(12); },
    'pulse-target'() { quiet(); loadout('pulse', FULL); place(1, 9, 0); run(12); },
    rail() { quiet(); loadout('rail', FULL); place(1, 14, 1.4); run(12); },
    'rail-charge'() { quiet(); loadout('rail', FULL); me().weaponPhase = 'cooldown'; me().weaponTimer = 0.8; place(1, 14, 1.4); run(12); },
    rocket() { quiet(); loadout('rocket', FULL); place(1, 11, 1.4); run(12); },
    reload() {
      quiet(); loadout('pulse', { ...FULL, pulse: [0, 80] }); me().weaponPhase = 'reloading'; me().weaponTimer = 1.3;
      emit({ type: 'reload', actor: 0, weapon: 'pulse', phase: 'start' }); game.step(0.55); run(9);
    },
    'ammo-low'() { quiet(); loadout('plasma', { ...FULL, plasma: [7, 0] }); run(60); },
    'ammo-empty'() {
      quiet(); loadout('shotgun', { pulse: [0, 0], shotgun: [0, 0], rail: [0, 3] }); run(12);
      emit({ type: 'dryFire', actor: 0, weapon: 'shotgun' }); run(8);
    },
    switch() { quiet(); loadout('pulse', { ...FULL, rocket: undefined, plasma: [0, 0], rail: [0, 1] }); run(8); game.selectWeapon('rail'); game.step(0.3); run(9); },
    wheel() { quiet(); loadout('pulse', { ...FULL, rocket: undefined, plasma: [0, 0], rail: [0, 1] }); place(1, 9, 0); game.showWheel({ x: 0.95, y: 0.31 }); run(12); },
    hit() { quiet(); loadout('pulse', FULL); place(1, 9, 0); run(10); emit(hit(1, 4)); run(1); },
    'hit-armor'() { quiet(); loadout('pulse', FULL); place(1, 9, 0); run(10); emit(hit(1, 4, 40)); run(1); },
    kill() { quiet(); loadout('rail', FULL); place(1, 9, 0); run(10); emit(hit(1, 90), kill(0, 1, 'rail')); run(3); },
    'damage-light'() { quiet(); vitals(82, 0); run(12); emit(damage(1, 8, -Math.PI / 2, 74, 0)); run(5); },
    'damage-heavy'() { quiet(); vitals(100, 60); run(12); emit(damage(1, 85, Math.PI * 0.8, 58, 17), damage(2, 9, Math.PI / 2, 49, 17)); run(5); },
    // Random power-ups: the four holograms side by side, opponents with each effect, the own effect.
    'power-spots'() {
      quiet(); loadout('pulse', FULL);
      const w = world(), pk = w.pickups.filter((q) => q.kind.startsWith('ammo')).slice(0, 4), s = Math.sin(yaw), c = Math.cos(yaw);
      const was = pk.map((q) => [q.kind, q.available, q.pos.clone()]);
      POWERS.forEach((k, i) => {
        if (pk[i] === undefined) return;
        const side = (i - 1.5) * 1.5, ahead = 5;
        pk[i].pos.set(spot[0] - s * ahead + c * side, spot[1] + 0.6, spot[2] - c * ahead - s * side);
        pk[i].kind = k; pk[i].available = true;
      });
      run(30);
      restore = () => pk.forEach((q, i) => { [q.kind, q.available] = was[i]; q.pos.copy(was[i][2]); });
    },
    'power-bots'() {
      quiet(); loadout('pulse', FULL);
      POWERS.forEach((k, i) => { place(i + 1, 7, (i - 1.5) * 2.1); power(i + 1, k, 9); });
      run(30);
    },
    'power-own'() { quiet(); vitals(74, 50); loadout('rocket', FULL); place(1, 9, 1.2); emit({ type: 'pickup', actor: 0, index: 0, kind: 'powerDamage' }); power(0, 'powerDamage', 8.4); run(20); },
    messages() {
      quiet(); scores(9, [9, 6, 4, 4, 3, 1, 0]); game.step(0.05); run(75, 100); me().frags = 10;
      emit(kill(0, 2, 'rocket'), kill(0, 3, 'rocket'), { type: 'multiKill', actor: 0, count: 2 }, { type: 'spree', actor: 0, count: 5 });
      run(12);
    },
    'messages-later'() { run(80); },
    'last-seconds'() { quiet(); scores(12, [12, 6, 4, 4, 3, 1, 0]); world().match.playTime = 590.5; game.step(0.05); run(12); },
    overtime() { quiet(); scores(12, [12, 6, 4, 4, 3, 1, 0]); world().match.playTime = 599.99; game.step(0.05); run(12); },
    'overtime-later'() { game.step(8); stand(); run(75, 100); place(1, 9, 1); vitals(46, 0); run(12); },
    scoreboard() { quiet(); scores(7, [9, 7, 4, 4, 3, 1, 0]); game.showScoreboard(true); run(12); },
    dead() {
      quiet(); me().god = false; vitals(0, 0); me().alive = false; me().respawnAt = world().time + 3; me().deathTime = world().time;
      emit(kill(1, 0, 'rocket')); run(60);
    },
    sky() { quiet(); loadout('plasma', FULL); game.setPitch(xr ? 0 : 0.9); pose({ rightRay: { p: [0.17, 1.33, -0.42], pitch: 0.9 }, right: { p: [0.17, 1.33, -0.42], pitch: 0.9 + Math.PI / 4 } }); run(12); },
    ended() { quiet(); if (world().match.phase !== 'ended') { scores(20, [12, 6, 4, 4, 3, 1, 0]); game.step(0.05); } run(20); },
    victory() { game.holdSim(false); cap.draw = false; for (let i = 0; i < 16; i++) cap.frame(200); game.holdSim(true); run(12); },
  };
  if (xr) {
    shots['wrist-power'] = () => { quiet(); vitals(74, 50); pose(WRIST); loadout('rocket', FULL); power(0, 'powerShield', 4.4); run(30); };
    shots.wrist = () => { quiet(); scores(7, [9, 6, 4, 4, 3, 1, 0]); vitals(74, 50); pose(WRIST); loadout('rocket', FULL); run(30); };
    shots['wrist-critical'] = () => { quiet(); vitals(18, 0); pose(WRIST); loadout('rocket', FULL); run(60); };
    shots['wrist-overheal'] = () => { quiet(); vitals(168, 135); pose(WRIST); loadout('plasma', FULL); run(60); };
  }
  const order = ['countdown', 'fight', 'normal', 'combat', 'overheal', 'critical', 'armor-hit', 'pickup', 'pulse', 'pulse-target', 'rail', 'rail-charge', 'rocket', 'reload',
    'ammo-low', 'ammo-empty', 'switch', 'wheel', 'hit', 'hit-armor', 'kill', 'damage-light', 'damage-heavy', 'power-spots', 'power-bots', 'power-own', 'messages', 'messages-later', 'sky', 'wrist', 'wrist-critical', 'wrist-overheal', 'wrist-power',
    'scoreboard', 'dead', 'last-seconds', 'overtime', 'overtime-later', 'ended', 'victory'];
  const dependsOn = { 'messages-later': 'messages', 'overtime-later': 'overtime', victory: 'ended', fight: 'countdown' };
  const needed = new Set(order.filter((n) => shots[n] !== undefined && (want(n) || order.some((m) => want(m) && dependsOn[m] === n))));
  if (needed.has('messages-later') && !needed.has('messages')) needed.add('messages');
  for (const n of order) {
    if (!needed.has(n)) continue;
    if (n === 'normal' || (world().match.phase === 'countdown' && n !== 'countdown' && n !== 'fight')) game.step(3.2);
    if (n !== 'sky') pose(COMBAT);
    shots[n]();
    if (want(n)) shot(n);
    restore?.(); restore = null;
    for (const a of world().actors) a.power = null;
    if (n === 'dead') { // respawn and let its blink finish: the fade-out waits for a promise, so the page needs real turns
      game.step(3.2);
      for (let i = 0; i < 5; i++) {
        run(12);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  }

  // Extra matches: standings variants, defeat, draw, spectator.
  const extra = async (names, cfg, fn) => {
    if (!names.some(want)) return;
    await start(cfg);
    pose(COMBAT);
    game.step(3.3);
    await fn();
  };
  const finish = (name) => { game.step(0.05); game.holdSim(false); for (let i = 0; i < 16; i++) cap.frame(200); game.holdSim(true); run(12); if (want(name)) shot(name); };
  await extra(['scoreboard-11', 'defeat'], { botCount: 10 }, () => {
    chooseSpot(); quiet();
    scores(12, [19, 12, 12, 9, 8, 5, 4, 2, 0, -1]);
    world().actors[2].name = 'WANDERING-EXCAVATOR-UNIT-0451';
    game.step(0.05); game.showScoreboard(true); run(75, 100);
    if (want('scoreboard-11')) shot('scoreboard-11');
    game.showScoreboard(null);
    world().actors[1].frags = 20;
    finish('defeat');
  });
  await extra(['scoreboard-2', 'draw'], { botCount: 1 }, () => {
    chooseSpot(); quiet(); scores(4, [4]); game.step(0.05); game.showScoreboard(true); run(75, 100);
    if (want('scoreboard-2')) shot('scoreboard-2');
    game.showScoreboard(null);
    world().match.playTime = 599.99; game.step(0.05); world().match.phaseStart -= 121;
    finish('draw');
  });
  await extra(['spectator'], { spectate: true }, () => { game.step(12); run(75, 100); if (want('spectator')) shot('spectator'); });
  cap.run(true);
  cap.draw = true;
  return { images, rows };
}

const outDir = args.find((a) => a.startsWith('--dist='))?.slice(7) ?? 'dist'; // e.g. a kept build of the state before a change
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: PORT, strictPort: true } });
let browser;
const metrics = [];
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const jobs = [];
  if (!args.includes('--no-desktop')) for (const [width, height] of SIZES) jobs.push({ width, height, xr: false, tag: `${width}x${height}` });
  if (!args.includes('--no-xr')) jobs.push({ width: 1280, height: 720, xr: true, tag: 'xr' });
  for (const job of jobs) {
    const page = await browser.newPage({ viewport: { width: job.width, height: job.height } });
    page.setDefaultTimeout(600000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(installCaptureClock);
    if (job.xr) await page.addInitScript(installFakeXr, EYE);
    await page.goto(server.resolvedUrls.local[0] + '?autotest=1&player=1');
    await page.waitForFunction(() => window.__game?.ready);
    if (job.xr) {
      await page.evaluate(() => document.querySelector('[data-testid="enter-vr"]').click());
      await page.waitForFunction(() => document.querySelector('#app canvas').width > 3000);
      await page.waitForTimeout(400);
    }
    for (const mapId of MAPS) {
      const t0 = Date.now();
      const { images, rows } = await page.evaluate(capture, { mapId, xr: job.xr, only: ONLY, settings: SETTINGS, variant: VARIANT, prefix: `${mapId}-${job.tag}-` });
      if (errors.length) throw Error(errors.join('\n'));
      for (const [name, data] of Object.entries(images))
        writeFileSync(`${dir}/${mapId}-${job.tag}-${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
      metrics.push(...rows);
      const max = (k) => Math.max(...rows.map((r) => r[k]));
      console.log(`${mapId} ${job.tag}: ${rows.length} shots, draw calls <= ${max('drawCalls')}, triangles <= ${max('triangles')}, programs ${max('programs')}, textures ${max('textures')} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      writeFileSync(`${dir}/metrics-${PORT}.json`, JSON.stringify(metrics, null, 1));
    }
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
