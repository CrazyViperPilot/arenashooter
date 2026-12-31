// Time-resolved combat effect plates from the production build (graphics package 8).
//   npm run build && node scripts/combat-fx.mjs <label> [--diag] [--quality=balanced] [--maps=foundry,reactor,spire,temple,district,archive,caravan,caldera,meridian,canyon,academy] [--scenes=regexp]
// Runs unchanged against older checkouts (copy it into the worktree): it only uses window.__game and window.__fx.
//
// Every scene is stepped one 60 Hz tick at a time inside ONE browser task, so the desktop RAF cannot advance anything in
// between. Bots are pinned, unarmed and healed, which makes before / after plates show the same instant of the same fight.
// Per frame the script re-renders the frozen state with single effect groups enabled (no time passes) and measures
//   white    share of the frame that is clipped white (every channel >= 235) and was not without effects
//   target   share of the target's own silhouette pixels that the effects change by more than 60 / 255
//   overdraw summed screen area of all effect quads in screens (each quad clipped to the view)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const opt = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const label = args.find((a) => !a.startsWith('--')) ?? 'current';
if (!/^[\w-]+$/.test(label)) throw Error('Expected a simple output label');
const diag = args.includes('--diag');
const quality = opt('quality', 'balanced');
const maps = opt('maps', 'foundry,reactor,spire,temple,district,archive,caravan,caldera,meridian,canyon,academy').split(',');
const sceneFilter = opt('scenes', '.');
const port = Number(opt('port', '4215'));
const dir = 'test-results/combat-fx/' + label;
mkdirSync(dir, { recursive: true });

/** Runs in the page: plays every scene of one arena and returns JPEG data URLs plus measurements. */
async function captureArena([mapId, quality, sceneFilter, diag]) {
  const game = window.__game;
  const TICK = 1000 / 60;
  game.holdSim(true);
  game.setSettings({ quality, botPalette: 'standard' });
  await game.startMatch({ mapId, botCount: 3, seed: 3, difficulty: 'easy', spectate: false, dummies: 0, fragLimit: 999 });
  // Observer pose per arena: floor point and view yaw (rad), 9 m of free floor ahead.
  const lane = {
    foundry: { pos: [-9.5, 0.01, -15], yaw: -Math.PI / 2 },
    reactor: { pos: [15, 0.01, -8.8], yaw: Math.PI },
    spire: { pos: [20.5, 0.01, -12.5], yaw: (75 * Math.PI) / 180 },
    temple: { pos: [-14, 0.01, 1.7], yaw: -Math.PI / 2 },
    district: { pos: [0.6, 0.01, -18], yaw: Math.PI },
    archive: { pos: [19.3, 0.01, 6.5], yaw: 0 },
    caravan: { pos: [19, 4.51, 12], yaw: 0 },
    caldera: { pos: [-15.4, 0.01, 0], yaw: -Math.PI / 2 },
    meridian: { pos: [10, 0.01, 14.2], yaw: Math.PI / 2 },
    canyon: { pos: [7.6, 0.01, -5.4], yaw: Math.PI / 2 },
    academy: { pos: [2.4, 0.01, 11.4], yaw: 0 },
  }[mapId];
  const initial = (game.renderFrame(), game.getState().programs);
  game.step(7); // countdown and announcements are over
  game.setGod(true);
  const fx = window.__fx, world = fx.world;
  const V3 = world.actors[0].pos.constructor;
  const canvas = document.querySelector('#app canvas') ?? document.querySelector('canvas');
  const W = canvas.width, H = canvas.height;
  const probe = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = probe.getContext('2d', { willReadFrequently: true });

  // The renderer, scene and camera of the frame, handed out by three itself.
  let three = null;
  const anchor = fx.particles.add.mesh;
  anchor.onBeforeRender = (renderer, scene, camera) => { three = { renderer, scene, camera }; };
  const hook = () => { const n = anchor.geometry.instanceCount; anchor.geometry.instanceCount = Math.max(1, n); game.renderFrame(); };
  fx.debugExplosion(0, -200, 0, 0, 1, 0);
  hook();

  // Which glow sprites belong to the muzzle flash and to the projectiles (they share one instanced mesh).
  const ranges = { muzzle: [0, 0], exhaust: [0, 0] };
  const track = (owner, method, key, arg) => {
    const original = owner[method].bind(owner);
    owner[method] = (...a) => { const s = a[arg].count; const r = original(...a); ranges[key] = [s, a[arg].count]; return r; };
  };
  track(fx.muzzleFlash, 'update', 'muzzle', 2);
  track(fx.projectiles, 'writeGlow', 'exhaust', 0);

  const meshes = {
    glow: fx.glow.mesh, additive: fx.particles.add.mesh, smoke: fx.particles.alpha.mesh,
    beams: fx.beams.mesh, model: fx.projectiles.rockets,
  };
  const readback = () => { ctx.drawImage(canvas, 0, 0); return ctx.getImageData(0, 0, W, H).data; };
  /** Renders the frozen frame with only some effect groups visible; returns RGBA. */
  function pixels(groups) {
    const { renderer, scene, camera } = three;
    const colors = fx.glow.colArr, keep = colors.slice();
    {
      for (const [k, m] of Object.entries(meshes)) m.visible = groups.includes(k) || (k === 'glow' && (groups.includes('muzzle') || groups.includes('exhaust') || groups.includes('otherGlow')));
      for (let i = 0; i < fx.glow.count; i++) {
        const inside = (r) => i >= r[0] && i < r[1];
        const kind = inside(ranges.muzzle) ? 'muzzle' : inside(ranges.exhaust) ? 'exhaust' : 'otherGlow';
        if (!groups.includes(kind) && !groups.includes('glow')) colors.fill(0, i * 4, i * 4 + 3);
      }
      fx.glow.col.needsUpdate = true;
    }
    renderer.render(scene, camera);
    const data = readback();
    for (const m of Object.values(meshes)) m.visible = true;
    colors.set(keep);
    fx.glow.col.needsUpdate = true;
    return data;
  }
  const botMeshes = () => three.scene.children.flatMap((c) => { const out = []; c.traverse((o) => { if (o.isInstancedMesh && !o.name.startsWith('fx.')) out.push(o); }); return out; });
  /** Mask of the pixels the bots cover (rendered with and without them), limited to a box around the aimed-at bot. */
  function targetMask(target) {
    const plain = pixels([]);
    const bots = botMeshes().filter((m) => m.visible);
    bots.forEach((m) => { m.visible = false; });
    const empty = pixels([]);
    bots.forEach((m) => { m.visible = true; });
    const { camera } = three;
    const v = new V3();
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (const [dx, dy] of [[-0.55, 0], [0.55, 0], [-0.55, 1.95], [0.55, 1.95]]) {
      const right = new V3(1, 0, 0).applyQuaternion(camera.getWorldQuaternion(camera.quaternion.clone()));
      v.set(target[0] + right.x * dx, target[1] + dy, target[2] + right.z * dx).project(camera);
      const x = (v.x * 0.5 + 0.5) * W, y = (0.5 - v.y * 0.5) * H;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const mask = [];
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, x1); x++) {
      const o = (y * W + x) * 4;
      if (Math.abs(plain[o] - empty[o]) + Math.abs(plain[o + 1] - empty[o + 1]) + Math.abs(plain[o + 2] - empty[o + 2]) > 24) mask.push(o);
    }
    return { mask, plain };
  }
  function measure(data, base, mask) {
    let white = 0, light = 0;
    for (let o = 0; o < data.length; o += 4) {
      const lo = Math.min(data[o], data[o + 1], data[o + 2]);
      if (lo >= 235 && Math.min(base[o], base[o + 1], base[o + 2]) < 235) white++;
      light += Math.max(0, data[o] - base[o]) + Math.max(0, data[o + 1] - base[o + 1]) + Math.max(0, data[o + 2] - base[o + 2]);
    }
    let covered = 0;
    for (const o of mask) if (Math.max(Math.abs(data[o] - base[o]), Math.abs(data[o + 1] - base[o + 1]), Math.abs(data[o + 2] - base[o + 2])) > 60) covered++;
    const n = W * H;
    return { white: +((white / n) * 100).toFixed(3), light: +(light / n / 3).toFixed(3), target: mask.length ? +((covered / mask.length) * 100).toFixed(1) : null };
  }
  /** Summed clipped quad area in screens: particles (with the shader's distance cap) and glow sprites. */
  function overdraw() {
    const { camera } = three;
    const f = (H / 2) * camera.projectionMatrix.elements[5];
    const v = new V3();
    let area = 0;
    const box = (cx, cy, w, h) => {
      const x0 = Math.max(0, cx - w / 2), x1 = Math.min(W, cx + w / 2), y0 = Math.max(0, cy - h / 2), y1 = Math.min(H, cy + h / 2);
      if (x1 > x0 && y1 > y0) area += (x1 - x0) * (y1 - y0);
    };
    for (const pool of [fx.particles.add, fx.particles.alpha]) for (let i = 0; i < pool.count; i++) {
      const o = i * 4;
      v.set(pool.posSize[o], pool.posSize[o + 1], pool.posSize[o + 2]).applyMatrix4(camera.matrixWorldInverse);
      const depth = -v.z;
      if (depth < 0.05 || pool.posSize[o + 3] <= 0) continue;
      const cx = W / 2 + (v.x / depth) * f, cy = H / 2 - (v.y / depth) * f;
      let s = pool.posSize[o + 3], len = s;
      if (pool.velA[o + 3] > 0) len += pool.velA[o + 3] * Math.hypot(pool.velA[o], pool.velA[o + 1], pool.velA[o + 2]);
      else s = len = Math.min(s, 0.8 * depth);
      box(cx, cy, (s / depth) * f * Math.sqrt(len / s), (s / depth) * f * Math.sqrt(len / s));
    }
    const e = fx.glow.mesh.instanceMatrix.array;
    for (let i = 0; i < fx.glow.count; i++) {
      const o = i * 16;
      v.set(e[o + 12], e[o + 13], e[o + 14]).applyMatrix4(camera.matrixWorldInverse);
      const depth = -v.z;
      if (depth < 0.05) continue;
      box(W / 2 + (v.x / depth) * f, H / 2 - (v.y / depth) * f, (Math.hypot(e[o], e[o + 1], e[o + 2]) / depth) * f, (Math.hypot(e[o + 4], e[o + 5], e[o + 6]) / depth) * f);
    }
    return +(area / (W * H)).toFixed(3);
  }

  const forward = [-Math.sin(lane.yaw), -Math.cos(lane.yaw)];
  const side = [-forward[1], forward[0]]; // right of the view
  const at = (f, r = 0, y = 0) => [lane.pos[0] + forward[0] * f + side[0] * r, lane.pos[1] + y, lane.pos[2] + forward[1] * f + side[1] * r];
  const bots = world.actors.filter((a) => a.kind === 'bot');
  let formation = [];
  const TARGET = at(9);
  function pin() {
    bots.forEach((b, i) => {
      const p = formation[i] ?? [lane.pos[0], lane.pos[1] + 60 + i * 3, lane.pos[2]]; // parked out of sight
      if (b.alive) {
        game.teleportActor(b.id, p[0], p[1], p[2]);
        b.vel.set(0, 0, 0);
      }
      for (const slot of Object.values(b.weapons)) { slot.mag = 0; slot.reserve = 0; }
      if (b.alive && !b.keepHealth) b.health = 100;
    });
  }
  function tick(draw = true) {
    pin();
    game.step(1 / 60);
    pin();
    if (draw) game.renderFrame();
    else { // advance the views only: a software-rendered frame costs ~100 ms
      const { renderer } = three, render = renderer.render;
      renderer.render = () => {};
      try { game.renderFrame(); } finally { renderer.render = render; }
    }
  }
  function look(target) {
    const [x, , z] = pos();
    const dy = target[1] - (pos()[1] + 1.6), d = Math.hypot(target[0] - x, target[2] - z);
    game.setYaw(Math.atan2(x - target[0], z - target[2]));
    game.setPitch(Math.atan2(dy, d));
  }
  const pos = () => game.getState().actors[0].pos;
  function reset(weapon, spots, f = 0, r = 0) {
    formation = spots;
    game.setPlayerCommand({ fireHeld: false, moveForward: 0, moveRight: 0 });
    for (const p of world.projectiles) p.active = false;
    const p = at(f, r);
    game.teleport(p[0], p[1], p[2]);
    game.give(weapon);
    game.selectWeapon(weapon);
    bots.forEach((b) => { b.keepHealth = false; b.armor = 0; });
    for (let i = 0; i < 10; i++) { tick(false); if (bots.every((b) => b.alive)) break; for (let k = 0; k < 40; k++) { pin(); game.step(1 / 60); } }
    for (let i = 0; i < 40; i++) { pin(); game.step(1 / 60); }
    fx.clear();
    for (let i = 0; i < 90; i++) tick(false);
    fx.clear();
    tick();
  }

  for (let i = 0; i < 300; i++) tick(false); // let the start announcement fade out completely

  const images = {}, rows = [];
  let peakCalls = 0, peakTriangles = 0;
  const shoot = (name) => { images[name] = canvas.toDataURL('image/jpeg', 0.92); };
  /** Plays `ticks` ticks; keeps the plates listed in `keep` and measures every tick. `on(i)` runs before tick i. */
  function play(scene, ticks, keep, { on = () => {}, target = null, groups = null } = {}) {
    const frames = [];
    let ref = null;
    for (let i = 0; i <= ticks; i++) {
      if (i > 0) { on(i); tick(); }
      const ms = Math.round(i * TICK);
      if (keep.includes(i)) shoot(`${scene}-${String(ms).padStart(4, '0')}`);
      const full = keep.includes(i) ? readback() : null; // the frame just drawn
      const state = game.getState();
      peakCalls = Math.max(peakCalls, state.drawCalls); peakTriangles = Math.max(peakTriangles, state.triangles);
      if (state.programs !== initial) throw Error(`${mapId}/${scene}: programs ${initial} -> ${state.programs}`);
      if (!keep.includes(i)) continue; // plates and measurements share the same instants
      const base = pixels([]);
      if (target !== null && ref === null) ref = targetMask(target);
      const mask = ref === null ? [] : ref.mask;
      const row = { tick: i, ms, ...measure(full, base, mask), overdraw: overdraw(), additive: fx.particles.additiveCount, smoke: fx.particles.alphaCount, glow: fx.glow.count };
      if (groups !== null) {
        row.parts = {};
        for (const g of groups) row.parts[g] = measure(pixels([g]), base, mask);
      }
      frames.push(row);
    }
    rows.push({ mapId, scene, frames });
  }
  const wants = (scene) => new RegExp(sceneFilter).test(scene);
  const crowd = [TARGET, at(12, -2.6), at(14, 2.4)];
  const chest = (p) => [p[0], p[1] + 1.15, p[2]];

  // 1. every weapon, first 250 ms after the trigger, enemy straight ahead
  const LAUNCH = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15];
  for (const w of ['pulse', 'shotgun', 'plasma', 'rocket', 'rail']) {
    if (!wants('fire-' + w)) continue;
    reset(w, crowd);
    look(chest(TARGET)); tick();
    play('fire-' + w, 15, LAUNCH, {
      target: TARGET,
      on: (i) => game.setPlayerCommand({ fireHeld: i === 1 || w === 'pulse' || w === 'plasma', aimAt: chest(TARGET) }),
      groups: diag ? ['muzzle', 'model', 'exhaust', 'additive', 'smoke', 'beams', 'otherGlow'] : null,
    });
  }
  // 2. rocket explosions: on the floor in front of the enemy, close to the camera, on a wall
  const BLAST = [0, 1, 2, 3, 5, 8, 12, 18, 27, 40, 60];
  const boom = (scene, point, opts = {}) => {
    if (!wants(scene)) return;
    reset('rocket', opts.spots ?? crowd, opts.f ?? 0);
    look(opts.look ?? point); tick();
    game.setPlayerCommand({ fireHeld: true, aimAt: point }); tick(); game.setPlayerCommand({ fireHeld: false });
    let guard = 0;
    while (world.projectiles.some((p) => p.active) && guard++ < 200) tick(false);
    play(scene, 60, BLAST, { target: opts.target ?? TARGET });
  };
  boom('blast-floor', at(6.3, 0.9, 0));
  boom('blast-near', at(2.4, 0.2, 0), { look: chest(TARGET) });
  // 3. rockets coming in from the enemy, passing 0.45 m to the right of the head
  if (wants('incoming')) {
    reset('pulse', [at(13), at(14, -2.8), at(15, 2.6)]);
    look(chest(at(13))); tick();
    const from = at(12.6, 0.12, 1.45), to = at(0, 0.45, 1.55);
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const l = Math.hypot(...d), dir = d.map((v) => v / l);
    const slot = world.projectiles.find((p) => !p.active);
    play('incoming', 40, [0, 1, 3, 6, 12, 18, 24, 28, 31, 33, 36], {
      target: at(13),
      on: (i) => {
        if (i !== 1) return;
        slot.active = true; slot.id = 900001; slot.weapon = 'rocket'; slot.owner = bots[0].id;
        slot.pos.set(...from); slot.prevPos.set(...from); slot.vel.set(dir[0] * 22, dir[1] * 22, dir[2] * 22);
        slot.spawnTime = world.time; slot.radius = 0.12;
        world.emit({ type: 'fire', actor: bots[0].id, weapon: 'rocket', origin: from, dir });
      },
    });
    slot.active = false;
  }
  // 4. surface impacts: wall or floor ahead, three weapons in a row
  const trace = { fraction: 1, endPos: new V3(), normal: new V3(), startSolid: false, allSolid: false, brush: -1, surface: 'metal' };
  const eye = new V3(), end = new V3();
  function findWall() { // nearest vertical surface around the lane start, for a square-on look at 3 m
    let best = null;
    for (let k = 0; k < 48; k++) {
      const a = (k * Math.PI) / 24;
      eye.set(lane.pos[0], lane.pos[1] + 1.6, lane.pos[2]);
      end.set(eye.x - Math.sin(a) * 25, eye.y, eye.z - Math.cos(a) * 25);
      world.col.traceRay(eye, end, trace);
      if (trace.fraction >= 1 || Math.abs(trace.normal.y) > 0.1) continue;
      const facing = -(trace.normal.x * -Math.sin(a) + trace.normal.z * -Math.cos(a));
      const d = trace.fraction * 25;
      if (facing > 0.97 && d > 1.2 && (best === null || d < best.d)) best = { a, d, p: [trace.endPos.x, trace.endPos.y, trace.endPos.z], n: [trace.normal.x, 0, trace.normal.z] };
    }
    return best;
  }
  const wall = findWall();
  for (const [surface, w] of [['wall', 'pulse'], ['wall', 'shotgun'], ['wall', 'rail'], ['wall', 'plasma'], ['floor', 'pulse'], ['floor', 'shotgun'], ['floor', 'rail']]) {
    const scene = `hit-${surface}-${w}`;
    if (!wants(scene)) continue;
    reset(w, []);
    let point;
    if (surface === 'wall') {
      const d = Math.min(3, wall.d);
      game.teleport(wall.p[0] + wall.n[0] * d, lane.pos[1], wall.p[2] + wall.n[2] * d);
      point = [wall.p[0], wall.p[1] - 0.1, wall.p[2]];
    } else point = at(2.6);
    for (let i = 0; i < 5; i++) tick(false);
    look(point); tick();
    play(scene, 18, [1, 2, 3, 4, 6, 9, 13, 18], { on: (i) => game.setPlayerCommand({ fireHeld: i === 1, aimAt: point }) });
  }
  // 5. hits on an enemy (hull and armoured) and an elimination
  const NEAR = at(5);
  for (const [scene, w, armor, kill] of [['enemy-pulse', 'pulse', 0, false], ['enemy-armor', 'pulse', 100, false], ['enemy-shotgun', 'shotgun', 0, false], ['enemy-plasma', 'plasma', 0, false], ['enemy-rail', 'rail', 100, false], ['enemy-kill', 'rail', 0, true]]) {
    if (!wants(scene)) continue;
    reset(w, [NEAR, at(9, -2.4)]);
    look(chest(NEAR)); tick();
    bots[0].armor = armor;
    if (kill) { bots[0].keepHealth = true; bots[0].health = 5; }
    play(scene, kill ? 50 : 20, kill ? [0, 1, 2, 3, 5, 8, 12, 18, 27, 40, 50] : [0, 1, 2, 3, 4, 6, 9, 13, 18], {
      target: NEAR,
      on: (i) => { if (!kill) bots[0].armor = armor; game.setPlayerCommand({ fireHeld: i === 1, aimAt: chest(NEAR) }); },
    });
  }
  // 6. the weapon at VR size in either hand (posed on desktop; checkouts before package 8 have no poseHand)
  if (typeof game.poseHand === 'function') {
    for (const hand of ['left', 'right']) for (const w of ['pulse', 'shotgun', 'plasma', 'rocket', 'rail']) {
      const scene = `hand-${hand}-${w}`;
      if (!wants(scene)) continue;
      reset(w, crowd);
      look(chest(TARGET)); tick();
      game.poseHand(hand, chest(TARGET));
      for (let i = 0; i < 5; i++) tick(false);
      play(scene, 4, [1, 2, 4], { target: TARGET, on: (i) => game.setPlayerCommand({ fireHeld: i === 1, aimAt: chest(TARGET) }) });
      game.poseHand(null);
    }
  }
  const { textures, geometries } = game.getState();
  return { mapId, quality, programs: initial, peakCalls, peakTriangles, textures, geometries, peaks: fx.peaks(), rows, images };
}

/** Real seven-bot fights: the package 7 match plates, extended by a longer exchange with every weapon in use. */
async function captureMatch([mapId, quality]) {
  const game = window.__game;
  game.holdSim(true);
  game.setSettings({ quality, botPalette: 'standard' });
  await game.startMatch({ mapId, botCount: 7, seed: 3, difficulty: 'nightmare', spectate: false, dummies: 0 });
  const canvas = document.querySelector('#app canvas') ?? document.querySelector('canvas');
  const images = {}, frames = [];
  game.renderFrame();
  const initial = game.getState().programs;
  game.step(4);
  if (mapId === 'reactor') game.teleport(17.7, 0.01, -11.8);
  if (mapId === 'spire') game.teleport(20.5, 0.01, -12.5);
  if (mapId === 'temple') game.teleport(-14, 0.01, 1.8);
  if (mapId === 'district') game.teleport(0.6, 0.01, -14);
  if (mapId === 'archive') game.teleport(9.4, 0.01, 0.4);
  if (mapId === 'caravan') game.teleport(1.6, 0.01, 8.4);
  if (mapId === 'caldera') game.teleport(-11.6, 0.01, 0.4);
  if (mapId === 'meridian') game.teleport(11, 0.01, -8.6);
  if (mapId === 'canyon') game.teleport(7.6, 0.01, -5.4);
  if (mapId === 'academy') game.teleport(2.4, 0.01, 9);
  game.setGod(true);
  function faceNearest() {
    const { actors } = game.getState();
    const [x, y, z] = actors[0].pos;
    const distance = (a) => Math.hypot(a.pos[0] - x, a.pos[1] - y, a.pos[2] - z);
    const [u, v, w] = actors.filter((a) => a.kind === 'bot' && a.alive).sort((a, b) => distance(a) - distance(b))[0].pos;
    game.setYaw(Math.atan2(x - u, z - w));
    game.setPitch(Math.atan2(v - y - 0.45, Math.hypot(x - u, z - w)));
    return [u, v + 1.15, w];
  }
  for (const weapon of ['rocket', 'plasma', 'rail', 'shotgun', 'pulse']) {
    game.give(weapon); game.selectWeapon(weapon);
    for (let i = 0; i < 70; i++) { // 1.17 s of continuous fire, views updated every tick
      game.setPlayerCommand({ fireHeld: i > 25, aimAt: faceNearest() });
      game.step(1 / 60);
      game.renderFrame();
      const { drawCalls, triangles, programs } = game.getState();
      frames.push([drawCalls, triangles]);
      if (programs !== initial) throw Error(`programs ${initial} -> ${programs}`);
      if (i === 29 || i === 50) images[`match-${weapon}-${i === 29 ? 'a' : 'b'}`] = canvas.toDataURL('image/jpeg', 0.92);
    }
  }
  const fx = window.__fx;
  const state = game.getState();
  return {
    mapId, quality, programs: initial, images, peaks: fx.peaks(), textures: state.textures,
    dropped: { additive: fx.particles.additiveDropped, alpha: fx.particles.alphaDropped, glow: fx.glow.dropped },
    peakCalls: Math.max(...frames.map((f) => f[0])), peakTriangles: Math.max(...frames.map((f) => f[1])),
    actors: state.actors.map((a) => [a.id, a.pos, a.health, a.frags]),
  };
}

const server = await preview({ preview: { host: '127.0.0.1', port } });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  // one page per arena, in parallel: every scene is stepped synchronously, so the pages cannot influence each other
  const results = await Promise.all(maps.map(async (mapId) => {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    page.setDefaultTimeout(600_000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(server.resolvedUrls.local[0] + '?autotest=1&mute=1');
    await page.waitForFunction(() => window.__game?.ready);
    const save = ({ images, ...rest }) => {
      for (const [name, url] of Object.entries(images)) writeFileSync(`${dir}/${mapId}-${name}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
      return rest;
    };
    const scenes = save(await page.evaluate(captureArena, [mapId, quality, sceneFilter, diag]));
    const match = new RegExp(sceneFilter).test('match') ? save(await page.evaluate(captureMatch, [mapId, quality])) : null;
    if (errors.length) throw Error(mapId + ': ' + errors.join('\n'));
    await page.close();
    console.log(mapId, `scenes: calls ${scenes.peakCalls}, tris ${scenes.peakTriangles}, programs ${scenes.programs}`, match === null ? '' : `| match: calls ${match.peakCalls}, tris ${match.peakTriangles}, dropped ${JSON.stringify(match.dropped)}, peaks ${JSON.stringify(match.peaks)}`);
    return { scenes, match };
  }));
  writeFileSync(`${dir}/metrics${diag ? '-diag' : ''}.json`, JSON.stringify(results));
} finally {
  await browser?.close();
  await server.close();
}
