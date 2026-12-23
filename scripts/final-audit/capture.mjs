// Pictures of the built game from the audit cameras (views.mjs), with bots, weapons, explosions and a real Nightmare match.
//   node scripts/final-audit/capture.mjs <label> [--root=<checkout>] [--maps=a,b] [--quality=balanced,...] [--groups=spawn,centre,...] [--size=960x540]
// Clock, seeds and cameras are fixed: two runs of the same build give the same pictures, so before and after can be compared.
// Output: test-results/final-audit/<label>/<arena>-<quality>-<view>.jpg and stats.json. Needs a build of the checkout.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ARENAS, installFrozenClock, list, QUALITIES, value, withGame } from './lib.mjs';
import { installGlProbe } from './glProbe.mjs';
import { auditViews } from './views.mjs';

const label = process.argv[2];
if (!/^[\w-]+$/.test(label ?? '')) throw Error('Expected a simple output label');
const dir = `test-results/final-audit/${label}`, root = value('root', '.'), [W, H] = value('size', '960x540').split('x').map(Number);
const maps = list('maps', ARENAS), qualities = value('quality') ? list('quality', QUALITIES) : ['balanced'];
const GROUPS = ['spawn', 'centre', 'platform', 'under', 'pad', 'item', 'bots', 'weapon', 'fight'], groups = list('groups', GROUPS);
mkdirSync(dir, { recursive: true });
const views = await auditViews(root, maps), rows = [];

await withGame({ root, port: Number(value('port', 4231)), width: W, height: H, scripts: [[installFrozenClock], [installGlProbe]] }, async (page) => {
  for (const quality of qualities) for (const map of maps) {
    const { shots, stats } = await page.evaluate(async ({ quality, map, views, groups }) => {
      const game = window.__game, shots = {}, stats = [];
      game.holdSim(true);
      game.setSettings({ quality, showStats: false, language: 'en' });
      await game.startMatch({ mapId: map, botCount: 7, seed: 3, difficulty: 'nightmare', spectate: false, dummies: 0 });
      window.__clock.freeze(60000);
      const canvas = document.querySelector('#app canvas');
      const shoot = (name, n = 7) => {
        // HUD and banners follow at 10 Hz: let them catch up without paying for the pixels.
        window.__gl.skipDraws = true;
        for (let i = 1; i < n; i++) game.renderFrame();
        window.__gl.skipDraws = false;
        game.renderFrame();
        const { drawCalls, triangles, programs } = game.getState();
        shots[name] = canvas.toDataURL('image/jpeg', 0.93);
        stats.push({ name, drawCalls, triangles, programs });
      };
      const look = (v) => {
        game.teleport(v.eye[0], v.eye[1] - 1.6, v.eye[2]);
        game.setYaw(v.yaw);
        game.setPitch(v.pitch);
      };
      const bots = () => game.getState().actors.filter((a) => a.kind === 'bot');
      const away = () => bots().forEach((b, i) => game.teleportActor(b.id, i * 2, -80, 0));
      game.step(4.2); // countdown over, everybody has moved
      game.setGod(true);
      for (const v of views) {
        if (!groups.includes(v.group)) continue;
        look(v);
        away();
        (v.bots ?? []).forEach((p, i) => { const b = bots()[i]; if (b) game.teleportActor(b.id, p[0], p[1] + 0.01, p[2]); });
        shoot(v.name);
      }
      const stand = views.find((v) => v.name === 'bots-near') ?? views[0], far = views.find((v) => v.name === 'bots-far') ?? stand;
      if (groups.includes('weapon')) for (const w of ['pulse', 'shotgun', 'plasma', 'rocket', 'rail']) {
        // Fired at the far lane so that muzzle, tracer or projectile and the target are in the picture.
        look(far);
        away();
        far.bots?.forEach((p, i) => { const b = bots()[i]; if (b) game.teleportActor(b.id, p[0], p[1] + 0.01, p[2]); });
        if (w !== 'pulse') game.give(w);
        game.selectWeapon(w);
        game.step(0.7);
        look(far);
        away();
        far.bots?.forEach((p, i) => { const b = bots()[i]; if (b) game.teleportActor(b.id, p[0], p[1] + 0.01, p[2]); });
        shoot(`weapon-${w}`, 3);
        const t = far.bots?.[2] ?? far.bots?.[0];
        game.setPlayerCommand({ fireHeld: true, aimAt: t ? [t[0], t[1] + 1.1, t[2]] : [0, 1, 0] });
        game.step(3 / 60);
        shoot(`weapon-${w}-fire`, 1);
        game.setPlayerCommand({ fireHeld: false });
        game.step(0.8);
        game.clearPlayerCommand();
      }
      if (groups.includes('fight')) {
        const start = game.startMatch({ mapId: map, botCount: 7, seed: 11, difficulty: 'nightmare', spectate: false, dummies: 0 });
        await start;
        window.__clock.freeze(60000);
        game.step(4.2);
        game.setGod(true);
        const world = window.__fx.world, me = world.actors[0];
        const nearest = () => {
          const p = me.pos;
          return world.actors.slice(1).filter((a) => a.alive).sort((a, b) => a.pos.distanceTo(p) - b.pos.distanceTo(p))[0];
        };
        // Four moments of a real match, the camera turned to the closest enemy; the views run along so that effects are alive.
        for (let k = 1; k <= 4; k++) {
          for (let i = 0; i < 60 * 6; i++) { game.step(1 / 60); if (i > 240 && i % 2 === 0) window.__fx.update(1 / 30); }
          const b = nearest();
          if (b) {
            const e = me.eyePos;
            game.setYaw(Math.atan2(e.x - b.pos.x, e.z - b.pos.z));
            game.setPitch(Math.atan2(b.pos.y + 1 - e.y, Math.hypot(b.pos.x - e.x, b.pos.z - e.z)));
          }
          shoot(`fight-${k}`, 3);
        }
        look(far);
        far.bots?.forEach((p, i) => { const b = world.actors[i + 1]; if (b) game.teleportActor(b.id, p[0], p[1] + 0.01, p[2]); });
        me.health = 14; me.armor = 0;
        const t = far.bots?.[3] ?? far.bots?.[0] ?? [0, 0, 0], s = stand.bots?.[1] ?? t;
        shoot('critical');
        game.explodeAt(t[0], t[1] + 0.05, t[2], 0, 1, 0);
        for (let i = 0; i < 4; i++) game.renderFrame();
        shoot('explosion-far', 1);
        look(stand);
        game.explodeAt(s[0], s[1] + 0.05, s[2], 0, 1, 0);
        for (let i = 0; i < 3; i++) game.renderFrame();
        shoot('explosion-near', 1);
        game.explodeAt(t[0], t[1] + 0.05, t[2], 0, 1, 0);
        game.spawnFx();
        for (let i = 0; i < 2; i++) game.renderFrame();
        shoot('effects-all', 1);
      }
      window.__clock.freeze(null);
      return { shots, stats };
    }, { quality, map, views: views[map], groups });
    for (const [name, data] of Object.entries(shots)) writeFileSync(`${dir}/${map}-${quality}-${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
    rows.push({ map, quality, stats });
    console.log(`${map} ${quality}: ${stats.length} pictures, draw calls ${Math.max(...stats.map((s) => s.drawCalls))}, triangles ${Math.max(...stats.map((s) => s.triangles))}`);
  }
});
// Runs that share a label (one per arena, side by side) add to the same file.
const file = `${dir}/stats.json`, old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
writeFileSync(file, JSON.stringify([...old.filter((o) => !rows.some((r) => r.map === o.map && r.quality === o.quality && o.stats.every((v) => r.stats.some((x) => x.name === v.name)))), ...rows]));
