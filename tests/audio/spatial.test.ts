import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Acoustics, materialOf } from '../../src/audio/acoustics';
import { ARENA_SCENES, MAX_MACHINES } from '../../src/audio/arenaSounds';
import { RECIPES } from '../../src/audio/synth/recipes';
import { OPEN_HZ, SOFT_CLIP_RANGE, airCutoff, attenuation, bearing, directionCutoff, listener, outOfView, softClipCurve } from '../../src/audio/spatial';
import type { Bearing } from '../../src/audio/spatial';
import { MAPS } from '../../src/maps/registry';
import { buildColliders } from '../../src/maps/builders/colliders';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import type { MapDef } from '../../src/maps/MapDef';
import { createTrace as TRACE } from '../../src/sim/collision/trace';

const ear = listener(); // at the origin, looking along −Z
const at = (x: number, y: number, z: number): Bearing => bearing(ear, x, y, z, { side: 0, front: 0, up: 0, dist: 0 });

describe('direction and distance', () => {
  it('left / right, front / back and height come out with the right sign', () => {
    expect(at(5, 0, 0).side).toBeCloseTo(1);
    expect(at(-5, 0, 0).side).toBeCloseTo(-1);
    expect(at(0, 0, -5).front).toBeCloseTo(1);
    expect(at(0, 0, 5).front).toBeCloseTo(-1);
    expect(at(0, 5, 0).up).toBeCloseTo(1);
    expect(at(3, 0, -4).dist).toBeCloseTo(5);
  });

  it('follows the head: after a turn to the right, what was on the right is ahead', () => {
    const l = { ...listener(), fx: 1, fz: 0 };
    const b = bearing(l, 5, 0, 0, { side: 0, front: 0, up: 0, dist: 0 });
    expect(b.front).toBeCloseTo(1);
    expect(bearing(l, 0, 0, 5, b).side).toBeCloseTo(1);
  });

  it('farther is quieter and duller, never louder or brighter', () => {
    let level = Infinity, hz = Infinity;
    for (let d = 1; d <= 60; d += 1) {
      expect(attenuation(2, d)).toBeLessThanOrEqual(level);
      expect(airCutoff(d)).toBeLessThanOrEqual(hz);
      level = attenuation(2, d); hz = airCutoff(d);
    }
    expect(airCutoff(3)).toBe(OPEN_HZ);
    expect(airCutoff(40)).toBeLessThan(3000);
  });

  it('panned voices get duller behind, HRTF ones do not; below is duller for both', () => {
    expect(directionCutoff(at(0, 0, 5), false)).toBeLessThan(directionCutoff(at(0, 0, -5), false));
    expect(directionCutoff(at(0, 0, 5), true)).toBe(directionCutoff(at(0, 0, -5), true));
    expect(directionCutoff(at(0, -5, -5), true)).toBeLessThan(directionCutoff(at(0, 5, -5), true));
    expect(outOfView(at(0, 0, 5))).toBe(true);
    expect(outOfView(at(0, 0, -5))).toBe(false);
  });

  it('the last stage never leaves full scale and is linear for normal levels', () => {
    const c = softClipCurve();
    expect(Math.max(...c)).toBeLessThan(0.971);
    expect(Math.min(...c)).toBeGreaterThan(-0.971);
    for (let i = 1; i < c.length; i++) expect(c[i]!).toBeGreaterThanOrEqual(c[i - 1]!);
    const i = Math.round(((0.5 / SOFT_CLIP_RANGE + 1) / 2) * (c.length - 1));
    expect(c[i]!).toBeCloseTo(((i / (c.length - 1)) * 2 - 1) * SOFT_CLIP_RANGE, 5);
  });
});

describe('materials', () => {
  it('the same slot sounds like what the theme shows', () => {
    expect(materialOf('foundry', 'floor')).toBe('metal');
    expect(materialOf('reactor', 'floor')).toBe('ceramic');
    expect(materialOf('temple', 'wall')).toBe('stone');
    expect(materialOf('caravan', 'grate')).toBe('wood');
    expect(materialOf('caldera', 'floor')).toBe('stone');
    expect(materialOf('caldera', 'grate')).toBe('grate');
    expect(materialOf('spire', 'grate')).toBe('grate');
  });

  const mini: MapDef = {
    ...MAPS.proto, theme: 'reactor',
    prims: [
      { kind: 'box', min: [-20, -1, -20], max: [20, 0, 20], mat: 'floor' },
      { kind: 'box', min: [-3, 0, -6], max: [3, 5, -5], mat: 'metal' },
      { kind: 'box', min: [-3, 0, 5], max: [3, 5, 5.2], mat: 'metal', visible: false },
      { kind: 'box', min: [-3, 0, 8], max: [3, 5, 9], mat: 'metal' },
    ],
  };
  const ac = new Acoustics(mini, new CollisionWorld(buildColliders(mini)));
  const me = { ...listener(), y: 1.6 };

  it('finds the surface at a point and admits not knowing in mid-air', () => {
    expect(ac.materialAt(10, 0, 10, true)).toBe('ceramic');
    expect(ac.materialAt(0, 2, -5, false)).toBe('metal');
    expect(ac.materialAt(0, 3, 0, true)).toBeNull();
  });

  it('walls cover, clip brushes do not, and a source on a wall is not behind it', () => {
    expect(ac.occluded(me, 0, 1.6, -10)).toBe(true);
    expect(ac.occluded(me, 10, 1.6, -10)).toBe(false);
    expect(ac.occluded(me, 0, 1.6, -5)).toBe(false);
    expect(ac.occluded(me, 0, 1.6, 7)).toBe(false); // railing in between
    expect(ac.occluded(me, 0, 1.6, 12)).toBe(true); // railing, then a wall
  });

  for (const [id, map] of Object.entries(MAPS)) {
    it(`${id}: every spawn stands on a known material`, () => {
      const a = new Acoustics(map, new CollisionWorld(buildColliders(map)));
      const down = new Vector3(), from = new Vector3(), col = new CollisionWorld(buildColliders(map));
      for (const s of map.spawns) {
        from.set(s.pos[0], s.pos[1] + 0.5, s.pos[2]);
        down.set(s.pos[0], s.pos[1] - 3, s.pos[2]);
        const t = col.traceRay(from, down, TRACE());
        const y = from.y + (down.y - from.y) * t.fraction;
        expect(a.materialAt(s.pos[0], y, s.pos[2], true), `${s.pos}`).not.toBeNull();
      }
    });
  }
});

describe('arena scenes', () => {
  it('exist for the first three arenas and are playable from the spawns', () => {
    for (const id of ['foundry', 'reactor', 'spire'] as const) {
      const scene = ARENA_SCENES[MAPS[id].theme]!;
      expect(scene.machines.length).toBeGreaterThanOrEqual(3);
      expect(scene.events.length).toBeGreaterThanOrEqual(3);
      for (const m of scene.machines) expect(RECIPES[m.id].loop, m.id).toBe(true);
      for (const e of scene.events) { expect(RECIPES[e.id].loop, e.id).not.toBe(true); expect(e.every[1]).toBeGreaterThan(e.every[0]); expect(e.every[0]).toBeGreaterThan(5); }
      for (const s of MAPS[id].spawns) {
        const near = scene.machines.filter((m) => Math.hypot(m.at[0] - s.pos[0], m.at[1] - s.pos[1], m.at[2] - s.pos[2]) < m.range).length;
        expect(near, `${id} ${s.pos}`).toBeGreaterThan(0);
      }
      expect(MAX_MACHINES).toBeLessThanOrEqual(scene.machines.length + 1);
    }
  });
});
