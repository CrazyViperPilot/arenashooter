// Plates of the Christmas mode from the production build, next to the same instants with the mode off.
//   npm run build && node scripts/christmas.mjs [arena,arena] [on]   → test-results/christmas/ (`on`: skip the plates with the mode off)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = 'test-results/christmas';
mkdirSync(dir, { recursive: true });

/** Runs in the page, in one task: the desktop RAF cannot advance the effects in between. */
async function capture([mapId, christmas]) {
  const game = window.__game;
  game.holdSim(true);
  game.setSettings({ quality: 'balanced', christmas });
  await game.startMatch({ mapId, botCount: 7, seed: 3, difficulty: 'easy', spectate: false, dummies: 0, fragLimit: 999 });
  const { pos, yaw } = {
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
  game.setGod(true);
  const images = {}, stats = [];
  const canvas = document.querySelector('canvas');
  game.renderFrame();
  const programs = game.getState().programs;
  const shot = (name) => {
    const s = game.getState();
    stats.push([name, s.drawCalls, s.triangles, s.programs]);
    if (s.programs !== programs) throw Error(`programs ${programs} -> ${s.programs}`);
    images[name] = canvas.toDataURL('image/jpeg', 0.93);
  };
  game.step(7);
  const fwd = [-Math.sin(yaw), -Math.cos(yaw)];
  const at = (f, side) => [pos[0] + fwd[0] * f - fwd[1] * side, pos[2] + fwd[1] * f + fwd[0] * side];
  const actors = window.__fx.world.actors;
  // bots stand still, each turned a little further; the others are parked behind the camera
  const place = (dist) => {
    game.teleport(...pos);
    game.setYaw(yaw);
    game.setPitch(-0.04);
    for (let i = 1; i < actors.length; i++) {
      const [x, z] = i <= 3 ? at(dist, (i - 2) * 1.3) : at(-6, i - 5);
      game.teleportActor(actors[i].id, x, pos[1], z);
      actors[i].health = 100;
      actors[i].viewYaw = yaw + Math.PI + (i - 2) * 1.1;
      actors[i].viewPitch = 0;
    }
  };
  place(2.6);
  for (let i = 0; i < 10; i++) { game.renderFrame(); place(2.6); }
  shot('bots');
  for (const weapon of ['pulse', 'shotgun', 'plasma', 'rocket', 'rail']) {
    game.give(weapon);
    game.selectWeapon(weapon);
    place(8);
    game.step(1.8);
    place(8);
    const [x, z] = at(8, 0);
    game.setPlayerCommand({ fireHeld: true, aimAt: [x, 1.1, z] });
    let fired = 0;
    for (let t = 0; t < 20; t++) {
      game.step(1 / 60);
      place(8);
      game.renderFrame();
      if (fired === 0 && game.recentEvents(20).some((e) => e.type === 'fire' && e.actor === 0 && e.weapon === weapon)) fired = t + 1;
      if (fired > 0 && [0, 2, 5].includes(t + 1 - fired)) shot(`${weapon}-${t + 1 - fired}`);
    }
    game.setPlayerCommand({ fireHeld: false });
  }
  place(8);
  const [bx, bz] = at(6, 1.2);
  game.explodeAt(bx, pos[1], bz, 0, 1, 0);
  for (let t = 1; t <= 30; t++) {
    game.step(1 / 60);
    place(8);
    game.renderFrame();
    if ([3, 9, 16, 30].includes(t)) shot(`blast-${t}`);
  }
  return { mapId, christmas, images, stats };
}

const server = await preview({ preview: { host: '127.0.0.1', port: 4213 } });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(server.resolvedUrls.local[0] + '?autotest=1');
  await page.waitForFunction(() => window.__game?.ready);
  for (const mapId of (process.argv[2] ?? 'foundry,reactor,spire,temple,district,archive,caravan,caldera,meridian,canyon,academy').split(',')) {
    for (const christmas of process.argv[3] === 'on' ? [true] : [false, true]) {
      const { images, stats } = await page.evaluate(capture, [mapId, christmas]);
      if (errors.length) throw Error(errors.join('\n'));
      for (const [name, data] of Object.entries(images)) writeFileSync(`${dir}/${mapId}-${christmas ? 'xmas' : 'off'}-${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
      const max = (i) => Math.max(...stats.map((s) => s[i]));
      console.log(mapId, christmas ? 'christmas' : 'off', `draw calls ${max(1)}, triangles ${max(2)}, programs ${max(3)}`);
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
