// Finds z-fighting in the built arena geometry instead of hoping to see it in a picture: pairs of visible triangles that face the
// same way, overlap, and lie closer together than the depth buffer can tell apart across an arena.
//   node scripts/final-audit/coplanar.mjs [--root=<checkout>] [--gap=0.0025] [--min=0.004] [--maps=a,b] [--json=<file>]
// `gap`: distance of the two surfaces (m). 24-bit depth, near plane 0.05 m: one step is 0.5 mm at 20 m, 1.9 mm at 40 m.
// An overlap counts only if a player can see it: a free line to an eye 1.6 m above a navigation node or at the top of a jump pad
// flight, from in front, and far enough away that the gap is below one depth step (at once for surfaces in the same plane).
// Reported per pair of slots: overlap area, largest patch and its place, colour difference (0 = the fight could not be seen).
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const value = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const GAP = Number(value('gap', 0.0025)), MIN_AREA = Number(value('min', 0.004));
const server = await createServer({
  root: resolve(value('root', '.')), configFile: false, optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error',
});
const { MAPS } = await server.ssrLoadModule('/src/maps/registry.ts');
const { LevelView } = await server.ssrLoadModule('/src/render/LevelView.ts');
const { buildSolidWorld } = await server.ssrLoadModule('/src/maps/builders/geometry.ts');
const { buildColliders } = await server.ssrLoadModule('/src/maps/builders/colliders.ts');
const { CollisionWorld } = await server.ssrLoadModule('/src/sim/collision/CollisionWorld.ts');
const { createTrace } = await server.ssrLoadModule('/src/sim/collision/trace.ts');
const { generateNavGraph } = await server.ssrLoadModule('/src/ai/navgraph/generate.ts');
await server.close();

/** Distance (m) at which one step of the depth buffer reaches `gap` (24 bit, near plane 0.05 m). */
const fightFrom = (gap) => Math.sqrt(gap * 0.05 * 2 ** 24);
/** A tint difference below this (vertex colour, same slot) cannot be told apart. */
const MIN_TINT = 0.06;

const ids = value('maps', Object.keys(MAPS).filter((id) => id !== 'proto').join(',')).split(',');
const out = [];
let failures = 0;
for (const id of ids) for (const quality of ['balanced', 'performance']) {
  const map = MAPS[id], level = new LevelView(map, quality), solid = buildSolidWorld(map);
  const found = analyse(level, solid);
  level.dispose();
  const nav = generateNavGraph(map, new CollisionWorld(buildColliders(map))), step = Math.max(1, Math.floor(nav.nodes.length / 260));
  const eyes = nav.nodes.filter((_, i) => i % step === 0).map((n) => [n.pos.x, n.pos.y + 1.6, n.pos.z]);
  for (const c of map.course?.checkpoints ?? []) eyes.push([c.spawn.pos[0], c.spawn.pos[1] + 1.6, c.spawn.pos[2]]);
  for (const p of map.jumpPads) eyes.push([(p.pos[0] + p.target[0]) / 2, Math.max(p.pos[1], p.target[1]) + p.apex + 1.6, (p.pos[2] + p.target[2]) / 2]);
  const hit = createTrace(), a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };
  const watched = (f) => {
    const far = fightFrom(f.gap);
    f.near = Infinity; f.far = 0;
    [a.x, a.y, a.z] = f.at.map((x, k) => x + f.normal[k] * 0.02);
    for (const e of eyes) {
      const d = [0, 1, 2].map((k) => e[k] - f.at[k]), l = Math.hypot(...d);
      if (l < far || (d[0] * f.normal[0] + d[1] * f.normal[1] + d[2] * f.normal[2]) / l < 0.03) continue;
      if (l >= f.near && l <= f.far) continue;
      [b.x, b.y, b.z] = e;
      if (solid.traceRay(a, b, hit).fraction < 1) continue;
      f.near = Math.min(f.near, l); f.far = Math.max(f.far, l);
    }
    return f.far > 0;
  };
  const seen = found.filter((f) => (f.tint > MIN_TINT || f.slots[0] !== f.slots[1]) && watched(f));
  const area = seen.reduce((s, f) => s + f.area, 0);
  console.log(`${id} ${quality}: ${seen.length} visible overlaps, ${area.toFixed(3)} m2`);
  failures += seen.length;
  const groups = new Map();
  for (const f of seen) {
    const k = f.slots.join('+') + (f.gap < 2e-4 ? ' same plane' : ' within gap');
    const g = groups.get(k) ?? { n: 0, area: 0, worst: null };
    g.n++; g.area += f.area;
    if (g.worst === null || f.area > g.worst.area) g.worst = f;
    groups.set(k, g);
  }
  for (const [k, g] of [...groups].sort((a, b) => b[1].area - a[1].area)) {
    const w = g.worst;
    console.log(`   ${k}: ${g.n} patches, ${g.area.toFixed(3)} m2, worst ${w.area.toFixed(3)} m2 at ${w.at.map((v) => v.toFixed(2))} normal ${w.normal.map((v) => v.toFixed(2))} gap ${(w.gap * 1000).toFixed(2)} mm tint ${w.tint.toFixed(2)} seen from ${w.near.toFixed(0)}-${w.far.toFixed(0)} m`);
  }
  out.push({ id, quality, overlaps: seen });
}
if (value('json')) writeFileSync(value('json'), JSON.stringify(out));
process.exitCode = failures > 0 ? 1 : 0;

function analyse(level, solid) {
  // Triangles grouped by plane: quantised normal and distance (each triangle is entered once, neighbours are searched).
  const tris = [], planes = new Map();
  for (const mesh of level.meshes) {
    const slot = mesh.name.split(':').pop(), g = mesh.geometry, p = g.getAttribute('position'), c = g.getAttribute('color'), ix = g.index;
    const n = ix ? ix.count : p.count, at = (i) => (ix ? ix.getX(i) : i);
    for (let i = 0; i < n; i += 3) {
      const v = [0, 1, 2].map((k) => { const j = at(i + k); return [p.getX(j), p.getY(j), p.getZ(j)]; });
      const e = [0, 1, 2].map((k) => v[1][k] - v[0][k]), f = [0, 1, 2].map((k) => v[2][k] - v[0][k]);
      const nn = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...nn);
      if (l < 1e-7) continue;
      const nrm = nn.map((x) => x / l), d = nrm[0] * v[0][0] + nrm[1] * v[0][1] + nrm[2] * v[0][2];
      const j = [0, 1, 2].map((k) => at(i + k));
      const col = [0, 1, 2].map((k) => (c ? (c.getComponent(j[0], k) + c.getComponent(j[1], k) + c.getComponent(j[2], k)) / 3 : 1));
      const t = { slot, v, nrm, d, col, id: tris.length };
      tris.push(t);
      const key = nrm.map((x) => Math.round(x * 100)).join(',');
      let byD = planes.get(key);
      if (!byD) planes.set(key, (byD = []));
      byD.push(t);
    }
  }
  const res = [];
  for (const list of planes.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.d - b.d);
    // Project onto the plane's two larger axes and hash into 0.5 m cells; only triangles within `GAP` are compared.
    const nrm = list[0].nrm, ax = nrm.map(Math.abs), drop = ax.indexOf(Math.max(...ax)), [u, w] = [0, 1, 2].filter((k) => k !== drop);
    const cos = ax[drop];
    const box = (t) => [Math.min(...t.v.map((q) => q[u])), Math.min(...t.v.map((q) => q[w])), Math.max(...t.v.map((q) => q[u])), Math.max(...t.v.map((q) => q[w]))];
    let from = 0;
    const cells = new Map();
    const each = (b, fn) => { for (let x = Math.floor(b[0] * 2); x <= Math.floor(b[2] * 2); x++) for (let y = Math.floor(b[1] * 2); y <= Math.floor(b[3] * 2); y++) fn(x * 4096 + y); };
    for (const t of list) {
      t.box = box(t);
      while (list[from].d < t.d - GAP) {
        const old = list[from++];
        each(old.box, (k) => { const s = cells.get(k); s?.delete(old); });
      }
      const near = new Set();
      each(t.box, (k) => { for (const o of cells.get(k) ?? []) near.add(o); });
      for (const o of near) {
        if (o.box[0] >= t.box[2] || o.box[2] <= t.box[0] || o.box[1] >= t.box[3] || o.box[3] <= t.box[1]) continue;
        const poly = clip(t.v.map((q) => [q[u], q[w]]), o.v.map((q) => [q[u], q[w]]));
        const area = Math.abs(signedArea(poly)) / cos;
        if (area < MIN_AREA) continue;
        const cu = poly.reduce((s, q) => s + q[0], 0) / poly.length, cw = poly.reduce((s, q) => s + q[1], 0) / poly.length;
        const at = [0, 0, 0];
        at[u] = cu; at[w] = cw;
        at[drop] = (t.d - nrm[u] * cu - nrm[w] * cw) / nrm[drop];
        // Covered by a solid body: nobody can see this place.
        const e = at.map((x, k) => x + nrm[k] * 0.012);
        if (inside(solid, e)) continue;
        const tint = Math.max(...t.col.map((x, k) => Math.abs(x - o.col[k])));
        res.push({ slots: [o.slot, t.slot].sort(), area, at, normal: nrm, gap: Math.abs(t.d - o.d), tint });
      }
      each(t.box, (k) => { let s = cells.get(k); if (!s) cells.set(k, (s = new Set())); s.add(t); });
    }
  }
  return res;
}

function inside(solid, p) {
  for (const b of solid.brushes) {
    if (p[0] < b.min.x || p[0] > b.max.x || p[1] < b.min.y || p[1] > b.max.y || p[2] < b.min.z || p[2] > b.max.z) continue;
    let within = true;
    for (let i = 0; i < b.planeCount * 4 && within; i += 4) if (b.planes[i] * p[0] + b.planes[i + 1] * p[1] + b.planes[i + 2] * p[2] > b.planes[i + 3] - 1e-4) within = false;
    if (within) return true;
  }
  return false;
}
function signedArea(q) {
  let s = 0;
  for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}
/** Convex polygon intersection (Sutherland-Hodgman). */
function clip(subject, by) {
  const sign = Math.sign(signedArea(by));
  let q = subject;
  for (let i = 0; i < by.length && q.length > 0; i++) {
    const a = by[i], b = by[(i + 1) % by.length], side = (p) => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    const next = [];
    for (let k = 0; k < q.length; k++) {
      const p = q[k], r = q[(k + 1) % q.length], sp = side(p), sr = side(r);
      if (sp >= 0) next.push(p);
      if (sp > 0 !== sr > 0 && sp !== sr) { const t = sp / (sp - sr); next.push([p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t]); }
    }
    q = next;
  }
  return q;
}
