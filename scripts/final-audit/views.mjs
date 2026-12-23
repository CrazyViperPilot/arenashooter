// Camera list of the audit, derived from the arena data: the same rules for every arena, nothing hand-picked.
import { modules } from './lib.mjs';

const EYE = 1.6;

export async function auditViews(root, ids) {
  const [{ MAPS }, { buildColliders }, { CollisionWorld }, { createTrace }, { generateNavGraph }] = await modules(root, [
    '/src/maps/registry.ts', '/src/maps/builders/colliders.ts', '/src/sim/collision/CollisionWorld.ts', '/src/sim/collision/trace.ts', '/src/ai/navgraph/generate.ts',
  ]);
  const out = {};
  for (const id of ids) {
    const map = MAPS[id], col = new CollisionWorld(buildColliders(map)), nav = generateNavGraph(map, col), hit = createTrace();
    const v = ([x, y, z]) => ({ x, y, z });
    const sees = (a, b) => col.traceRay(v(a), v(b), hit).fraction >= 1;
    const nodes = nav.nodes.map((n) => [n.pos.x, n.pos.y, n.pos.z]);
    const eye = (p) => [p[0], p[1] + EYE, p[2]];
    /** Direction with the longest free view from a point (16 directions): where a player would look. */
    const open = (p) => {
      let best = 0, len = -1;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, to = [p[0] - Math.sin(a) * 60, p[1] - 0.8, p[2] - Math.cos(a) * 60];
        const l = col.traceRay(v(p), v(to), hit).fraction * 60;
        if (l > len) { len = l; best = a; }
      }
      return best;
    };
    const towards = (p, t) => ({ yaw: Math.atan2(p[0] - t[0], p[2] - t[2]), pitch: Math.atan2(t[1] - p[1], Math.hypot(t[0] - p[0], t[2] - p[2])) });
    const views = [];
    const add = (name, group, at, look) => views.push({ name, group, eye: at.map((x) => +x.toFixed(3)), yaw: +look.yaw.toFixed(4), pitch: +(look.pitch ?? 0).toFixed(4) });

    map.spawns.forEach((s, i) => add(`spawn-${String(i + 1).padStart(2, '0')}`, 'spawn', eye(s.pos), { yaw: (s.yawDeg * Math.PI) / 180, pitch: 0 }));

    // Four places around the middle that look across it: where most fights cross.
    const middle = [0, 1.2, 0];
    for (const [i, [dx, dz]] of [[1, 0], [0, 1], [-1, 0], [0, -1]].entries()) {
      const c = nodes.filter((p) => { const r = Math.hypot(p[0], p[2]); return r > 6 && r < 15 && (p[0] * dx + p[2] * dz) / r > 0.8; })
        .sort((a, b) => Math.abs(Math.hypot(a[0], a[2]) - 10) - Math.abs(Math.hypot(b[0], b[2]) - 10))[0];
      if (c) add(`centre-${'ESWN'[i]}`, 'centre', eye(c), towards(eye(c), middle));
    }
    // The highest standing places of three different corners.
    const high = [];
    for (const p of [...nodes].sort((a, b) => b[1] - a[1])) if (high.every((q) => Math.hypot(p[0] - q[0], p[2] - q[2]) > 9) && high.push(p) === 4) break;
    high.forEach((p, i) => add(`platform-${i + 1}`, 'platform', eye(p), { yaw: towards(p, [0, 0, 0]).yaw, pitch: -0.32 }));
    // Under bridges and galleries: a ceiling between 2.1 and 4.6 m, places far from each other.
    const under = [];
    for (const p of nodes) {
      const up = col.traceRay(v([p[0], p[1] + 0.5, p[2]]), v([p[0], p[1] + 5.1, p[2]]), hit).fraction * 4.6 + 0.5;
      if (up > 2.1 && up < 4.6) under.push(p);
    }
    const chosen = [];
    for (let k = 0; k < 4 && under.length > 0; k++) {
      const d = (p) => (chosen.length === 0 ? -Math.hypot(p[0], p[2]) : Math.min(...chosen.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))));
      chosen.push(under.reduce((a, b) => (d(b) > d(a) ? b : a)));
    }
    chosen.forEach((p, i) => add(`under-${i + 1}`, 'under', eye(p), { yaw: open(eye(p)), pitch: 0.12 }));
    // Jump pads: before the jump and at the top of the flight.
    map.jumpPads.slice(0, 6).forEach((p, i) => {
      const yaw = towards(p.pos, p.target).yaw, back = [p.pos[0] + Math.sin(yaw) * 2.6, p.pos[1], p.pos[2] + Math.cos(yaw) * 2.6];
      const free = sees([p.pos[0], p.pos[1] + EYE, p.pos[2]], eye(back));
      add(`pad-${i + 1}`, 'pad', eye(free ? back : p.pos), { yaw, pitch: free ? -0.25 : 0.25 });
      const top = [(p.pos[0] + p.target[0]) / 2, Math.max(p.pos[1], p.target[1]) + p.apex, (p.pos[2] + p.target[2]) / 2];
      add(`flight-${i + 1}`, 'pad', eye(top), { yaw, pitch: -0.5 });
    });
    // Pickups that decide matches: weapons, mega health, heavy armour, seen from 2.4 m.
    for (const p of map.pickups.filter((q) => /weapon|mega|armorHeavy/.test(q.kind))) {
      const from = nodes.map((n) => [n, Math.hypot(n[0] - p.pos[0], n[2] - p.pos[2])]).filter(([n, d]) => d > 1.6 && d < 3.6 && Math.abs(n[1] - p.pos[1]) < 0.6 && sees(eye(n), [p.pos[0], p.pos[1] + 0.9, p.pos[2]]))
        .sort((a, b) => Math.abs(a[1] - 2.4) - Math.abs(b[1] - 2.4))[0]?.[0];
      if (from) add(`item-${p.kind}-${views.filter((w) => w.name.startsWith(`item-${p.kind}`)).length + 1}`, 'item', eye(from), towards(eye(from), [p.pos[0], p.pos[1] + 0.7, p.pos[2]]));
    }
    // Lanes for bots: from a spawn along its view, floor places on the way at 3 to 24 m that the camera really sees.
    const lanes = map.spawns.map((s) => {
      const at = eye(s.pos), a = open(at);
      const spots = nodes.map((n) => ({ n, d: Math.hypot(n[0] - s.pos[0], n[2] - s.pos[2]), off: Math.abs(Math.atan2(Math.sin(towards(at, n).yaw - a), Math.cos(towards(at, n).yaw - a))) }))
        .filter((o) => o.d > 2.6 && o.d < 26 && o.off < 0.5 && Math.abs(o.n[1] - s.pos[1]) < 5 && sees(at, [o.n[0], o.n[1] + 1.1, o.n[2]]));
      return { at, yaw: a, spots };
    }).filter((l) => l.spots.length >= 7).sort((a, b) => Math.max(...b.spots.map((o) => o.d)) - Math.max(...a.spots.map((o) => o.d)));
    const pick = (l, from, to) => {
      const c = l.spots.filter((o) => o.d >= from && o.d <= to).sort((a, b) => a.d - b.d), got = [];
      for (const o of c) if (got.length < 7 && got.every((g) => Math.hypot(g[0] - o.n[0], g[2] - o.n[2]) > 0.9)) got.push(o.n);
      return got;
    };
    const lane = lanes[0], short = lanes.find((l) => pick(l, 2.6, 9).length >= 4) ?? lane;
    if (lane) views.push({ name: 'bots-far', group: 'bots', eye: lane.at, yaw: lane.yaw, pitch: -0.02, bots: pick(lane, 11, 26) });
    if (short) views.push({ name: 'bots-near', group: 'bots', eye: short.at, yaw: short.yaw, pitch: -0.05, bots: pick(short, 2.6, 9) });
    out[id] = views;
  }
  return out;
}
