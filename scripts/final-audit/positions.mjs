// Position audit of ten Nightmare bots, headless: no jump of more than MAX metres in one tick while alive, nobody outside the arena (VOID SPIRE is open:
// flights pass its top by up to 5 m, bots knocked off the edge fall past its sides by up to 3 m),
// respawns only on a spawn point, dead ones back within 5 s.
//   node scripts/final-audit/positions.mjs [--root=<checkout>] [--maps=...] [--seconds=600] [--seed=1]
import { modules, ARENAS, list, value } from './lib.mjs';

const SECONDS = Number(value('seconds', 600)), SEED = Number(value('seed', 1)), MAX = 0.8; // 48 m/s; terminal speeds stay below
const [{ runSoak }, { MAPS }] = await modules(value('root', '.'), ['/tests/balance/soak.ts', '/src/maps/registry.ts']);
let bad = 0;
for (const mapId of list('maps', ARENAS)) {
  const map = MAPS[mapId], last = [], out = { jump: [], outside: [], spawn: [], late: [] };
  let fastest = 0, respawns = 0, tick = 0, seen = null;
  const r = runSoak({
    mapId, seconds: SECONDS, seed: SEED, bots: 10, fragLimit: 0, timeLimitMin: 120,
    onTick(world) {
      tick++;
      if (seen !== world) { seen = world; last.length = 0; }
      for (const a of world.actors) {
        const { x, y, z } = a.pos, l = last[a.id];
        if (a.alive) {
          if (l !== undefined && l.alive) {
            const d = Math.hypot(x - l.x, y - l.y, z - l.z);
            fastest = Math.max(fastest, d);
            if (d > MAX) out.jump.push(`bot ${a.id} t=${(tick / 60).toFixed(2)} ${d.toFixed(2)} m`);
          } else if (l !== undefined) {
            respawns++;
            const near = Math.min(...map.spawns.map((s) => Math.hypot(x - s.pos[0], y - s.pos[1], z - s.pos[2])));
            if (near > 0.5) out.spawn.push(`bot ${a.id} t=${(tick / 60).toFixed(2)} ${near.toFixed(2)} m from a spawn`);
          }
          const b = map.bounds;
          if (Math.max(b.min[0] - x, x - b.max[0], b.min[2] - z, z - b.max[2]) > 3 || y > b.max[1] + 5) out.outside.push(`bot ${a.id} t=${(tick / 60).toFixed(2)} ${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`);
          last[a.id] = { alive: true, x, y, z, since: 0 };
        } else {
          const since = l === undefined || l.alive ? tick : l.since;
          if (tick - since === 300) out.late.push(`bot ${a.id} t=${(tick / 60).toFixed(2)}`);
          last[a.id] = { alive: false, x, y, z, since };
        }
      }
    },
  });
  const n = Object.values(out).reduce((s, v) => s + v.length, 0) + r.nan.length + r.stuck.length + r.inconsistencies.length;
  bad += n;
  console.log(`${mapId}: ${n === 0 ? 'clean' : 'FINDINGS'}; ${SECONDS} s, ${r.kills} kills, ${respawns} respawns, fastest ${(fastest * 60).toFixed(1)} m/s, NaN ${r.nan.length}, stuck ${r.stuck.length}`, n === 0 ? '' : JSON.stringify({ ...Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [v.length, ...v.slice(0, 3)]])), stuck: r.stuck.map(({ trace, ...s }) => s) }));
}
process.exit(bad === 0 ? 0 : 1);
