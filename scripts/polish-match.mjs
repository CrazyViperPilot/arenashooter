// Production build, real Nightmare AI. Keep each replay in one browser task so
// the desktop RAF cannot advance effects while the simulation is being stepped.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const label = process.argv[2] ?? 'current';
if (!/^[\w-]+$/.test(label)) throw Error('Expected a simple output label');
const dir = 'test-results/lighting/' + label;
mkdirSync(dir, { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 4213 } });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [], rows = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(server.resolvedUrls.local[0] + '?autotest=1');
  await page.waitForFunction(() => window.__game?.ready);
  for (const mapId of ['foundry','reactor','spire','temple','district','archive','caravan','caldera', 'meridian', 'canyon', 'academy']) {
    const { images, ...row } = await page.evaluate(async mapId => {
      const game = window.__game;
      game.holdSim(true);
      game.setSettings({ quality: 'balanced', botPalette: 'standard' });
      await game.startMatch({ mapId, botCount: 7, seed: 3, difficulty: 'nightmare', spectate: false, dummies: 0 });
      const images = {}, frames = [];
      game.renderFrame();
      const initial = game.getState().programs;
      function capture(name) {
        // The HUD refreshes at 10 Hz. Give it six view updates after a
        // change even though the simulation is held between screenshots.
        for (let i = 0; i < 6; i++) game.renderFrame();
        const { actors, match, drawCalls, triangles, programs, textures } = game.getState();
        const player = actors.find(a => a.kind === 'player');
        if (actors.filter(a => a.kind === 'bot').length !== 7 || !player.alive || player.weapon !== name.split('-')[0] ||
            drawCalls > 80 || triangles > 150000 || programs > 24 || programs !== initial) throw Error(JSON.stringify(game.getState()));
        frames.push({ name, time: match.time, camera: game.sceneInfo().camera, pitch: game.sceneInfo().pitch, yaw, drawCalls, triangles, programs, textures, actors });
        images[name] = document.querySelector('canvas').toDataURL('image/jpeg', 0.96);
      }
      // Move only the observer to an open lane. Leave bot loadouts, movement,
      // targets, spawns and pickup availability under game control.
      game.step(4);
      if (mapId === 'reactor') game.teleport(17.7, 0.01, -11.8);
      if (mapId === 'spire') game.teleport(20.5, 0.01, -12.5);
      if (mapId === 'temple') game.teleport(-14, 0.01, 1.8);
      if (mapId === 'district') game.teleport(-4, 7.51, 0.6);
      if (mapId === 'archive') game.teleport(9.4, 0.01, 0.4);
      if (mapId === 'caravan') game.teleport(1.6, 0.01, 8.4);
      if (mapId === 'caldera') game.teleport(-11.6, 0.01, 0.4);
      if (mapId === 'meridian') game.teleport(6, 0.01, 12.4);
      if (mapId === 'meridian') game.teleport(11, 0.01, -8.6);
      if (mapId === 'canyon') game.teleport(7.6, 0.01, -5.4);
      if (mapId === 'academy') game.teleport(2.4, 0.01, 9);
      let yaw;
      function faceNearest() {
        const { actors } = game.getState();
        const [x,y,z] = actors[0].pos;
        const distance = a => Math.hypot(a.pos[0]-x, a.pos[1]-y, a.pos[2]-z);
        const [u,v,w] = actors.filter(a => a.kind === 'bot' && a.alive).sort((a,b) => distance(a)-distance(b))[0].pos;
        yaw = Math.atan2(x-u, z-w);
        game.setYaw(yaw);
        game.setPitch(Math.atan2(v-y-0.45, Math.hypot(x-u,z-w)));
        return [u,v+1.15,w];
      }
      faceNearest();
      capture('pulse');
      game.setGod(true); // keep the camera alive during inventory review
      for (const weapon of ['shotgun','plasma','rail','rocket']) {
        game.give(weapon);
        game.selectWeapon(weapon);
        game.step(0.6);
        faceNearest();
        capture(weapon);
      }
      game.setPlayerCommand({ fireHeld: true, aimAt: faceNearest() });
      game.step(2/60);
      capture('rocket-fire');
      return { mapId, frames, images };
    }, mapId);
    if (errors.length) throw Error(errors.join('\n'));
    for (const [name, data] of Object.entries(images))
      writeFileSync(dir + '/match-' + mapId + '-' + name + '.jpg', Buffer.from(data.split(',')[1], 'base64'));
    rows.push(row);
    console.log(mapId, row.frames.map(f => [f.name, f.drawCalls, f.triangles]));
    writeFileSync(dir + '/matches.json', JSON.stringify(rows, null, 2));
  }
} finally {
  await browser?.close();
  await server.close();
}
