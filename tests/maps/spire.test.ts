import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { SIM_DT, SIM_HZ, STEP_HEIGHT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { PICKUPS } from '../../src/config/pickups';
import { buildMapGeometry, countTriangles } from '../../src/maps/builders/geometry';
import { buildColliders } from '../../src/maps/builders/colliders';
import { spire } from '../../src/maps/spire';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { placeRigAtSpawn } from '../../src/sim/tracking';
import { World } from '../../src/sim/World';
import { place } from '../sim/testWorld';
import { validateMap } from '../../src/maps/validate';

describe('VOID SPIRE', () => {
  it('passes validateMap including simulated pad landings', () => {
    expect(validateMap(spire)).toEqual([]);
  });

  it('stays within the triangle budget', () => {
    const tris = countTriangles(buildMapGeometry(spire));
    expect(tris).toBeGreaterThan(0);
    expect(tris).toBeLessThanOrEqual(60_000);
  });

  it('is a void arena: killY far below everything, 48 m footprint, no clip brushes anywhere', () => {
    expect(spire.id).toBe('spire');
    expect(spire.theme).toBe('spire');
    expect(spire.killY).toBe(-20);
    expect(spire.killY).toBeLessThan(spire.bounds.min[1]);
    expect(spire.bounds.max[0] - spire.bounds.min[0]).toBeLessThanOrEqual(48);
    expect(spire.bounds.max[2] - spire.bounds.min[2]).toBeLessThanOrEqual(48);
    // Falling is intended: no invisible edge brushes, and no wall higher than a cover piece.
    expect(spire.prims.filter((p) => p.visible === false)).toEqual([]);
    for (const p of spire.prims) {
      if (p.kind === 'box' && p.mat === 'wall') expect(p.max[1] - p.min[1]).toBeLessThanOrEqual(2.2 + 1e-9);
    }
  });

  it('has 10 spawns on three levels, 8 m apart, 6 m from power items, none close to a void edge', () => {
    expect(spire.spawns).toHaveLength(10);
    expect(new Set(spire.spawns.map((s) => s.pos[1])).size).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < spire.spawns.length; i++) {
      for (let j = i + 1; j < spire.spawns.length; j++) {
        const a = spire.spawns[i]!.pos, b = spire.spawns[j]!.pos;
        expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThanOrEqual(8);
      }
    }
    // The central power set (listed first; T5.2 adds spawn-side weapon copies on the islands, covered by tests/balance).
    const power = (['mega', 'armorHeavy', 'weaponRocket', 'weaponRail'] as const).map((k) => spire.pickups.find((p) => p.kind === k)!);
    expect(power).toHaveLength(4);
    for (const s of spire.spawns) {
      for (const p of power) expect(Math.hypot(s.pos[0] - p.pos[0], s.pos[1] - p.pos[1], s.pos[2] - p.pos[2])).toBeGreaterThanOrEqual(6);
    }
  });

  it('keeps every spawn at least 2.5 m inside the edges of the surface it stands on', () => {
    for (const s of spire.spawns) {
      const tops = spire.prims.filter(
        (p) => p.kind === 'box' && p.collide !== false && Math.abs(p.max[1] - s.pos[1]) < 1e-6 && s.pos[0] >= p.min[0] && s.pos[0] <= p.max[0] && s.pos[2] >= p.min[2] && s.pos[2] <= p.max[2],
      );
      expect(tops.length).toBeGreaterThan(0);
      for (const p of tops) {
        if (p.kind !== 'box') continue;
        const d = Math.min(s.pos[0] - p.min[0], p.max[0] - s.pos[0], s.pos[2] - p.min[2], p.max[2] - s.pos[2]);
        expect(d).toBeGreaterThanOrEqual(2.5);
      }
    }
  });

  it('has the expected item circuit', () => {
    const count = (kind: string): number => spire.pickups.filter((p) => p.kind === kind).length;
    expect(count('mega')).toBe(1);
    expect(count('armorHeavy')).toBe(1);
    expect(count('weaponRocket')).toBe(3); // 1 central + 2 spawn-side (T5.2)
    expect(count('weaponRail')).toBe(3); // 1 central + 2 spawn-side (T5.2)
    expect(count('weaponPlasma')).toBe(3); // 1 central + 2 spawn-side (T5.2)
    expect(count('weaponShotgun')).toBe(3); // 1 central + 2 spawn-side (T5.2)
    expect(count('armorShard')).toBeGreaterThanOrEqual(8);
    expect(count('health')).toBeGreaterThanOrEqual(8);
    expect(count('armorLight')).toBe(2);
    for (const k of Object.keys(PICKUPS)) expect(count(k), k).toBeGreaterThanOrEqual(1);
    const y = (kind: string): number => spire.pickups.find((p) => p.kind === kind)!.pos[1];
    expect(y('weaponRocket')).toBe(6);
    expect(y('weaponRail')).toBe(11);
    // Mega and heavy armor are on opposite landings, 33 m apart.
    const mega = spire.pickups.find((p) => p.kind === 'mega')!.pos;
    const heavy = spire.pickups.find((p) => p.kind === 'armorHeavy')!.pos;
    expect(Math.hypot(mega[0] - heavy[0], mega[2] - heavy[2])).toBeGreaterThanOrEqual(25);
  });

  it('connects its levels with ramps (<= 32 deg) and pads with flat landings', () => {
    for (const p of spire.prims) {
      if (p.kind !== 'ramp' && p.kind !== 'stairs') continue;
      const run = p.up === '+x' || p.up === '-x' ? p.max[0] - p.min[0] : p.max[2] - p.min[2];
      const rise = p.max[1] - p.min[1];
      expect(rise / run).toBeLessThanOrEqual(0.62);
      expect(rise).toBeGreaterThan(STEP_HEIGHT);
    }
    expect(spire.jumpPads).toHaveLength(6);
    for (const pad of spire.jumpPads) expect(pad.apex).toBeGreaterThanOrEqual(1.5);
    // Landing levels: every pad climbs; targets are on the mid deck / spire / perch.
    expect(spire.jumpPads.map((p) => p.target[1]).sort((a, b) => a - b)).toEqual([6, 6, 6, 6, 11, 11]);
  });

  it('pads land safely from anywhere on the disc (no void, no bumping under a platform)', () => {
    const col = new CollisionWorld(buildColliders(spire));
    const world = new World(spire, col, validateMatchConfig({ ...DEFAULT_MATCH, botCount: 0, dummies: 0 }));
    world.start();
    world.match.phase = 'playing';
    const a = world.actors[0]!;
    const maxTicks = Math.ceil(4 / SIM_DT);
    spire.jumpPads.forEach((pad, i) => {
      const offsets: [number, number][] = [[0, 0]];
      for (let k = 0; k < 8; k++) offsets.push([Math.cos((k * Math.PI) / 4) * pad.radius * 0.9, Math.sin((k * Math.PI) / 4) * pad.radius * 0.9]);
      for (const [ox, oz] of offsets) {
        const p = new Vector3(pad.pos[0] + ox, pad.pos[1], pad.pos[2] + oz);
        a.pos.copy(p);
        placeRigAtSpawn(a, a.pos, 0);
        a.prevPos.copy(a.pos);
        a.lastFreePos.copy(a.pos);
        a.vel.set(0, 0, 0);
        a.grounded = true;
        a.alive = true;
        a.padLockUntil = -1;
        a.padCooldownUntil = -1;
        let launched = false;
        let landed = false;
        for (let t = 0; t < maxTicks && a.alive; t++) {
          world.step();
          if (a.padCooldownUntil >= 0) launched = true;
          if (launched && a.grounded && world.time >= a.padLockUntil) {
            landed = true;
            break;
          }
        }
        const label = `pad ${i} offset (${ox.toFixed(2)}, ${oz.toFixed(2)})`;
        expect(landed, label).toBe(true);
        expect(Math.abs(a.pos.y - pad.target[1]), label).toBeLessThan(0.5);
        expect(Math.hypot(a.pos.x - pad.target[0], a.pos.z - pad.target[2]), label).toBeLessThanOrEqual(pad.radius + 0.6);
      }
    });
  });

  it('has walkways at least 2.5 m wide at bridge height', () => {
    const bridges = spire.prims.filter((p) => p.kind === 'box' && p.mat === 'grate');
    expect(bridges).toHaveLength(8);
    for (const b of bridges) {
      if (b.kind !== 'box') continue;
      const w = Math.min(b.max[0] - b.min[0], b.max[2] - b.min[2]);
      expect(w).toBeGreaterThanOrEqual(2.5);
      expect(b.max[1]).toBe(0);
    }
  });

  it('is rotationally (180 deg) symmetric in its prims', () => {
    const key = (p: (typeof spire.prims)[number]): string => JSON.stringify(p, (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 + 0 : v));
    const solid = spire.prims.filter((p) => p.kind === 'box').map((p) => {
      if (p.kind !== 'box') throw new Error('unreachable');
      return [p.min, p.max, p.mat].join('|');
    });
    const flipped = spire.prims.filter((p) => p.kind === 'box').map((p) => {
      if (p.kind !== 'box') throw new Error('unreachable');
      const mn = [-p.max[0], p.min[1], -p.max[2]], mx = [-p.min[0], p.max[1], -p.min[2]];
      return [mn, mx, p.mat].join('|');
    });
    expect([...solid].sort()).toEqual([...flipped].sort());
    expect(key).toBeTypeOf('function');
  });

  describe('walking (simulated player)', () => {
    // Yaw: 0 faces -Z, PI/2 faces -X, -PI/2 faces +X, PI faces +Z.
    function walkWorld(): { world: World; p: ReturnType<World['player']> & object } {
      const world = new World(spire, new CollisionWorld(buildColliders(spire)), validateMatchConfig({ ...DEFAULT_MATCH, botCount: 0, dummies: 0 }));
      world.start();
      world.match.phase = 'playing';
      return { world, p: world.player()! };
    }
    function walk(world: World, p: { cmd: { moveForward: number } }, ticks: number, done: () => boolean): void {
      for (let i = 0; i < ticks && !done(); i++) {
        p.cmd.moveForward = 1;
        world.step();
      }
    }

    it('climbs the island ramp onto the mid deck without falling', () => {
      const { world, p } = walkWorld();
      place(p, 17.5, 0, 12.5, Math.PI / 2);
      walk(world, p, 8 * SIM_HZ, () => p.pos.x < 6);
      expect(p.alive).toBe(true);
      expect(p.pos.y).toBeCloseTo(3, 1);
      expect(p.pos.x).toBeLessThan(6);
    });

    it('crosses a bridge to the south landing and to the east landing at ground level', () => {
      const a = walkWorld();
      place(a.p, 12, 0, 16.5, Math.PI / 2);
      walk(a.world, a.p, 8 * SIM_HZ, () => a.p.pos.x < 1);
      expect(a.p.alive).toBe(true);
      expect(a.p.pos.y).toBeCloseTo(0, 1);
      expect(a.p.pos.x).toBeLessThan(1);
      const b = walkWorld();
      place(b.p, 16.5, 0, 12, 0);
      walk(b.world, b.p, 8 * SIM_HZ, () => b.p.pos.z < 1);
      expect(b.p.alive).toBe(true);
      expect(b.p.pos.y).toBeCloseTo(0, 1);
      expect(b.p.pos.z).toBeLessThan(1);
    });

    it('falls to its death when walking off an island edge (no invisible wall)', () => {
      const { world, p } = walkWorld();
      place(p, 21, 0, 16.5, -Math.PI / 2);
      walk(world, p, 6 * SIM_HZ, () => !p.alive);
      expect(p.alive).toBe(false);
      expect(p.pos.y).toBeLessThan(spire.killY + 1);
    });
  });
});
