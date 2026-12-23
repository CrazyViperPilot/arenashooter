import { Mesh, MeshBasicMaterial, Raycaster, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import type { MatSlot } from '../../src/maps/MapDef';
import { wordmarkRelief, wordmarkWidth } from '../../src/ui/menu/brand';
import { buildArmory } from '../../src/render/lobby/armory';
import { buildLobbyGeometry } from '../../src/render/lobby/build';
import { DISPLAY, displayPoly, RACK, rackPart, rackSlot, TABLE } from '../../src/render/lobby/fittings';
import { bladePoly, clipX, GLOW_SLOTS, inset, Part, Workpiece, type P2 } from '../../src/render/lobby/kit';
import { DECK, ROOM } from '../../src/render/lobby/room';

const geos = buildLobbyGeometry(1);
const meshes = [...geos].map(([slot, g]) => Object.assign(new Mesh(g, new MeshBasicMaterial()), { name: slot }));
const count = (g: BufferGeometry): number => (g.index?.count ?? 0) / 3;
const first = (from: Vector3, to: Vector3): { d: number; name: string } | null => {
  const dir = to.clone().sub(from), hit = new Raycaster(from, dir.clone().normalize(), 0.01, 60).intersectObjects(meshes)[0];
  return hit === undefined ? null : { d: hit.distance / dir.length(), name: hit.object.name };
};
const EYE = new Vector3(0, 1.6, 0);

describe('lobby', () => {
  it('stays small: eight material slots, well below the budget of an arena', () => {
    const fine = buildLobbyGeometry(0.65);
    expect(fine.size).toBeLessThanOrEqual(8);
    expect([...fine.values()].reduce((s, g) => s + count(g), 0)).toBeLessThanOrEqual(20_000);
  });

  it('shares the programs of the arenas: same vertex attributes per slot', () => {
    for (const [slot, g] of geos) {
      const want = GLOW_SLOTS.has(slot as MatSlot) ? ['color', 'position', 'uv'] : ['color', 'normal', 'position', 'uv'];
      expect(Object.keys(g.attributes).sort(), slot).toEqual(want);
      for (const a of Object.values(g.attributes)) for (const v of a.array) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it('the light is baked: lit surfaces differ, none is black or burnt out', () => {
    for (const [slot, g] of geos) {
      if (GLOW_SLOTS.has(slot)) continue;
      const c = g.getAttribute('color').array;
      let lo = Infinity, hi = 0;
      for (const v of c) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      expect(lo, slot).toBeGreaterThan(0.02);
      expect(hi / lo, slot).toBeGreaterThan(1.5);
      expect(hi, slot).toBeLessThan(4.5);
    }
  });

  it('closed room: from the eye every look ends at a surface, except through the two windows and the skylight', () => {
    let open = 0, looks = 0;
    for (let az = 2.5; az < 360; az += 7.5) for (let el = -80; el <= 80; el += 8) {
      const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180, dir = new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
      looks++;
      if (first(EYE, EYE.clone().addScaledVector(dir, 40)) !== null) continue;
      open++;
      const side = Math.abs(dir.x) / Math.max(1e-6, Math.abs(dir.z)) > 1.9 && el > -12 && el < 24;
      expect(side || el >= 54, `hole at azimuth ${az}, elevation ${el}`).toBe(true);
    }
    expect(open).toBeGreaterThan(looks * 0.05);
  });

  it('nothing stands where the player stands or reaches (0.7 m around the middle of the deck, 5 cm to 2.4 m high)', () => {
    for (const [slot, g] of geos) {
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) < 0.05 || p.getY(i) > 2.4) continue;
        expect(Math.hypot(p.getX(i), p.getZ(i)), slot).toBeGreaterThan(0.7);
      }
    }
  });

  it('the display is in full view of the player', () => {
    const z = -ROOM.half + DISPLAY.depth, poly = inset(displayPoly(), 0.03);
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    for (const [x, y] of [...poly, [cx, cy] as P2]) {
      const hit = first(EYE, new Vector3(x, y, z));
      expect(hit === null || hit.d >= 0.999, `display hidden at ${x.toFixed(2)}, ${y.toFixed(2)} by ${hit?.name}`).toBe(true);
    }
  });

  it('all five weapons hang in front of the rack, in full view and on the deck', () => {
    const rack = rackPart(new Part(new Workpiece(1)));
    RACK.rows.forEach((_, i) => {
      const p = new Vector3(...rack.at(...rackSlot(i))), hit = first(EYE, p);
      expect(hit === null || hit.d > 1, `weapon ${i + 1}`).toBe(true);
      expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(DECK.half);
    });
    const arms = buildArmory();
    arms.lit.computeBoundingBox();
    const b = arms.lit.boundingBox!;
    expect(b.min.y).toBeGreaterThan(0.4);
    expect(b.max.y).toBeLessThan(2.6);
    expect(count(arms.lit) + count(arms.glow)).toBeLessThanOrEqual(5 * 1500);
  });

  it('table and rack leave the menu area in front of the player free', () => {
    for (const f of [TABLE, RACK]) {
      const half = f === TABLE ? 0.8 : RACK.w / 2 + 0.2, side = Math.atan2(half, f.dist) * (180 / Math.PI);
      expect(Math.abs(f.az) - side).toBeGreaterThan(28);
    }
  });
});

describe('lobby kit', () => {
  const area = (p: readonly P2[]): number => p.reduce((s, [x, y], i) => s + x * p[(i + 1) % p.length]![1] - y * p[(i + 1) % p.length]![0], 0) / 2;
  it('blades are counter-clockwise and keep their size', () => {
    const b = bladePoly(1, 2, 3, 1, 0.2, 0.2);
    expect(area(b)).toBeGreaterThan(2.6);
    expect(Math.max(...b.map(([x]) => x))).toBeCloseTo(4 - 0.2 * 0.2, 6); // the notch cuts the tip
    expect(area(bladePoly(0, 0, 2, 1, 0, 0))).toBeCloseTo(2, 6);
  });
  it('inset and clip', () => {
    const q: P2[] = [[0, 0], [2, 0], [2, 1], [0, 1]];
    expect(area(inset(q, 0.1))).toBeCloseTo(1.8 * 0.8, 6);
    expect(area(inset(q, -0.1))).toBeCloseTo(2.2 * 1.2, 6);
    expect(area(clipX(q, 0.5, 1.5))).toBeCloseTo(1, 6);
  });
  it('divided faces cover the same area as the face', () => {
    const w = new Workpiece(0.3);
    w.face('deck', [[0, 0, 0], [0, 0, 1], [2, 0, 1], [2, 0, 0]]);
    w.face('deck', [[0, 1, 0], [1, 1, 1], [2, 1, 1], [3, 1, 0], [1.5, 1, -1]]);
    const g = w.build().get('floor')!, p = g.getAttribute('position'), v = [0, 1, 2].map(() => new Vector3());
    let sum = 0;
    for (let i = 0; i < g.index!.count; i += 3) {
      v.forEach((q, k) => q.fromBufferAttribute(p, g.index!.getX(i + k)));
      sum += v[1]!.clone().sub(v[0]!).cross(v[2]!.clone().sub(v[0]!)).length() / 2;
    }
    expect(sum).toBeCloseTo(2 + 2 + 1.5, 5);
  });
  it('the relief of the word mark is as wide as the drawn one', () => {
    const r = wordmarkRelief();
    expect(r.width).toBeCloseTo(wordmarkWidth(1), 6);
    expect(r.letters).toHaveLength(5);
    const xs = [...r.letters.flat(2), ...r.lines.flat()].map(([x]) => x);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(r.width + 0.25);
  });
});
