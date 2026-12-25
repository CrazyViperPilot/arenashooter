import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { yawOf } from '../../src/core/math';
import type { MapId, MoveSpeedId } from '../../src/core/types';
import { generateNavGraph, NAV_SAFE_SPEED, NODE_SOFT_MAX, type NavGenOptions } from '../../src/ai/navgraph/generate';
import {
  JUMP_TAKEOFF_RADIUS, NAV_DIRS, navDebugColors, navDebugLines, type NavGraph, type NavLink,
} from '../../src/ai/navgraph/NavGraph';
import { buildColliders } from '../../src/maps/builders/colliders';
import { box, platform, ramp } from '../../src/maps/helpers';
import type { MapDef, Prim } from '../../src/maps/MapDef';
import { MAPS } from '../../src/maps/registry';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { World } from '../../src/sim/World';

// ---------------------------------------------------------------------------------------------------------------
// Helpers

function arena(prims: Prim[], o: Partial<MapDef> = {}): MapDef {
  return {
    id: 'proto', name: 'TEST', description: 'nav test', theme: 'grey',
    bounds: { min: [-30, -10, -30], max: [30, 20, 30] }, killY: -20,
    prims, spawns: [{ pos: [0, 0, 0], yawDeg: 0 }], pickups: [], jumpPads: [], lights: [], recommendedBots: [1, 3],
    ...o,
  };
}
const FLOOR = box([-10, -1, -10], [10, 0, 10], 'floor');

function gen(map: MapDef, opts?: NavGenOptions): { g: NavGraph; col: CollisionWorld } {
  const col = new CollisionWorld(buildColliders(map));
  return { g: generateNavGraph(map, col, opts), col };
}

function linksBetween(g: NavGraph, from: (p: Vector3) => boolean, to: (p: Vector3) => boolean): NavLink[] {
  return g.links.filter((l) => from(g.nodes[l.from]!.pos) && to(g.nodes[l.to]!.pos));
}

const near = (y: number) => (p: Vector3): boolean => Math.abs(p.y - y) < 0.1;

/**
 * Reference traversal of one link with a real World (the recipe documented in NavGraph.ts for T3.9):
 * move toward `to` with wish speed min(link.speed, max speed); drop: keep pushing along the link until below the
 * ledge; jump: press jump once within JUMP_TAKEOFF_RADIUS of `action` or when past it; pad: walk to the pad centre,
 * then no input until landed. Returns null on arrival (grounded within 0.6 m of `to`), else the failure.
 */
function traverse(map: MapDef, col: CollisionWorld, g: NavGraph, l: NavLink, speedId: MoveSpeedId, scale: number): string | null {
  const world = new World(map, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: map.id, botCount: 0, spectate: true, moveSpeed: speedId }));
  const a = world.addActor('bot', 'nav', 0);
  a.alive = true;
  a.health = 100;
  a.god = true;
  a.moveSpeedScale = scale;
  world.match.phase = 'playing';
  const f = g.nodes[l.from]!.pos, t = g.nodes[l.to]!.pos;
  a.pos.copy(f);
  a.prevPos.copy(f);
  a.lastFreePos.copy(f);
  const ux = t.x - f.x, uz = t.z - f.z, ul = Math.hypot(ux, uz) || 1;
  const maxSpeed = world.moveSpeed * scale;
  const mag = Math.min(1, l.speed / maxSpeed);
  let jumped = false, launched = false;
  const maxTicks = Math.ceil(((l.length / Math.min(maxSpeed, l.speed)) * 2 + 2.5) * 60);
  for (let i = 0; i < maxTicks; i++) {
    const c = a.cmd;
    const tx = l.kind === 'pad' && !launched ? l.action.x : t.x;
    const tz = l.kind === 'pad' && !launched ? l.action.z : t.z;
    let dx = tx - a.pos.x, dz = tz - a.pos.z;
    const d = Math.hypot(dx, dz);
    const aboveLedge = l.kind === 'drop' && a.pos.y - t.y > STEP_HEIGHT;
    if (aboveLedge && d <= 0.3) { dx = ux; dz = uz; }
    c.moveYaw = yawOf(dx, dz);
    c.moveForward = (d > 0.2 || aboveLedge) && !launched ? mag : 0;
    if (l.kind === 'jump' && !jumped && a.grounded) {
      const along = ((a.pos.x - f.x) * ux + (a.pos.z - f.z) * uz) / ul;
      const at = ((l.action.x - f.x) * ux + (l.action.z - f.z) * uz) / ul;
      if (Math.hypot(a.pos.x - l.action.x, a.pos.z - l.action.z) <= JUMP_TAKEOFF_RADIUS || along >= at) {
        c.jumpPressed = true;
        jumped = true;
      }
    }
    world.step();
    world.events.length = 0;
    if (!a.alive) return `died at tick ${i}`;
    if (a.padCooldownUntil >= 0) {
      if (l.kind !== 'pad') return g.nodes[l.to]!.pad >= 0 ? null : 'touched a jump pad'; // entering the pad node = arrived
      launched = true;
    }
    if (a.grounded && (l.kind !== 'pad' || launched) && Math.hypot(t.x - a.pos.x, t.z - a.pos.z) <= 0.6 && Math.abs(t.y - a.pos.y) <= 0.6) return null;
  }
  return `timeout at (${a.pos.x.toFixed(2)}, ${a.pos.y.toFixed(2)}, ${a.pos.z.toFixed(2)})`;
}

function traversalFailures(map: MapDef, col: CollisionWorld, g: NavGraph, speedId: MoveSpeedId, scale: number, walkStride: number): string[] {
  const out: string[] = [];
  for (const l of g.links) {
    if (l.kind === 'walk' && l.id % walkStride !== 0) continue;
    const r = traverse(map, col, g, l, speedId, scale);
    if (r !== null) {
      const f = g.nodes[l.from]!.pos, t = g.nodes[l.to]!.pos;
      out.push(`${l.kind} ${l.id} (${f.toArray().map((v) => v.toFixed(1))}) → (${t.toArray().map((v) => v.toFixed(1))}): ${r}`);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------

describe('generateNavGraph: synthetic maps', () => {
  it('flat floor: centred 2 m grid, walk links with cost = length, one component', () => {
    const { g } = gen(arena([FLOOR]));
    expect(g.nodeCount).toBe(101); // 10 x 10 samples + the spawn node
    expect(g.stats!.spacing).toBe(2);
    expect(g.sccCount).toBe(1);
    expect(g.mainNodes.length).toBe(g.nodeCount);
    for (const l of g.links) {
      expect(l.kind).toBe('walk');
      expect(l.cost).toBeCloseTo(l.length, 9);
      expect(g.linkBetween(l.to, l.from)).toBeGreaterThanOrEqual(0); // walk links are bidirectional
    }
    for (const n of g.nodes) {
      expect(n.pos.y).toBeCloseTo(0, 2);
      expect(n.links.length).toBeGreaterThanOrEqual(3);
      for (const m of g.nodes) if (m !== n) expect(n.pos.distanceTo(m.pos)).toBeGreaterThanOrEqual(0.8);
    }
    expect(g.spawnNode[0]).toBe(g.nearest(new Vector3(0, 0, 0)));
  });

  it('paths go through a doorway, never through the wall', () => {
    const wall: Prim[] = [box([-0.25, 0, -10], [0.25, 3, -1], 'wall'), box([-0.25, 0, 1], [0.25, 3, 10], 'wall')];
    const { g } = gen(arena([FLOOR, ...wall], { spawns: [{ pos: [-6, 0, 6], yawDeg: 0 }], pickups: [{ kind: 'health', pos: [6, 0, 6] }] }));
    const path: number[] = [];
    expect(g.findPath(g.spawnNode[0]!, g.pickupNode[0]!, path)).toBe(true);
    let crossings = 0;
    for (let i = 1; i < path.length; i++) {
      const a = g.nodes[path[i - 1]!]!.pos, b = g.nodes[path[i]!]!.pos;
      if (Math.sign(a.x) !== Math.sign(b.x)) {
        crossings++;
        const t = a.x / (a.x - b.x);
        expect(Math.abs(a.z + (b.z - a.z) * t)).toBeLessThan(1);
      }
    }
    expect(crossings).toBeGreaterThan(0);
    for (const l of g.links) {
      const a = g.nodes[l.from]!.pos, b = g.nodes[l.to]!.pos;
      if (Math.sign(a.x) === Math.sign(b.x)) continue;
      const t = a.x / (a.x - b.x);
      expect(Math.abs(a.z + (b.z - a.z) * t)).toBeLessThan(1);
    }
  });

  it('0.4 m step: walk both ways; 0.6 m block: jump up, drop down, no walk', () => {
    const { g } = gen(arena([FLOOR, box([2, 0, -2], [6, 0.4, 2], 'trim'), box([-6, 0, -2], [-2, 0.6, 2], 'accent')]));
    const floor = near(0), step = near(0.4), block = near(0.6);
    expect(linksBetween(g, floor, step).filter((l) => l.kind === 'walk').length).toBeGreaterThan(0);
    expect(linksBetween(g, step, floor).filter((l) => l.kind === 'walk').length).toBeGreaterThan(0);
    const up = linksBetween(g, floor, block), down = linksBetween(g, block, floor);
    expect(up.length).toBeGreaterThan(0);
    expect(up.every((l) => l.kind === 'jump')).toBe(true);
    expect(down.length).toBeGreaterThan(0);
    expect(down.every((l) => l.kind === 'drop')).toBe(true);
    for (const l of up) {
      expect(l.cost).toBeCloseTo(l.length + 1, 9);
      expect(l.speed).toBeCloseTo(NAV_SAFE_SPEED, 9);
      expect(Math.abs(l.action.y - g.nodes[l.from]!.pos.y)).toBeLessThan(1e-6); // take-off on the lower floor
    }
    for (const l of down) expect(l.cost).toBeCloseTo(0.8 * l.length + 0.5, 9);
    const blockNodes = g.nodes.filter((n) => block(n.pos));
    expect(blockNodes.length).toBeGreaterThan(0);
    for (const n of blockNodes) expect(g.inMain(n.id)).toBe(true);
  });

  it('ramp to a 3 m platform: walk along the ramp, drops off the edges, no direct floor↔platform walk', () => {
    const { g } = gen(arena([FLOOR, ramp([0, 0, -1.5], [6, 3, 1.5], '+x', 'floor'), platform(8, 0, 4, 8, 3, 3, 'floor')]));
    const plat = g.nodes.filter((n) => n.pos.y > 2.9 && n.pos.x > 6);
    expect(plat.length).toBeGreaterThan(0);
    for (const n of plat) expect(g.inMain(n.id)).toBe(true);
    const rampWalks = g.links.filter((l) => l.kind === 'walk' && Math.abs(g.nodes[l.to]!.pos.y - g.nodes[l.from]!.pos.y) > 0.3);
    expect(rampWalks.length).toBeGreaterThan(0);
    expect(linksBetween(g, near(3), near(0)).some((l) => l.kind === 'drop')).toBe(true);
    expect(linksBetween(g, near(3), near(0)).some((l) => l.kind === 'walk')).toBe(false);
    expect(linksBetween(g, near(0), near(3)).length).toBe(0); // up only via the ramp nodes
  });

  it('prunes unreachable tops (1.5 m crate) but keeps the special nodes', () => {
    const { g } = gen(arena([FLOOR, box([-1, 0, 4], [1, 1.5, 6], 'metal')]));
    expect(g.nodes.some((n) => n.pos.y > 1)).toBe(false);
    expect(g.stats!.pruned).toBeGreaterThan(0);
    expect(g.stats!.warnings).toEqual([]);
  });

  it('gaps over the void: jumpable 1 m gap links both ways, a 4 m gap does not', () => {
    const islands = (gap: number): Prim[] => [box([-8 - gap / 2, -1, -4], [-gap / 2, 0, 4], 'floor'), box([gap / 2, -1, -4], [8 + gap / 2, 0, 4], 'floor')];
    const spawns = [{ pos: [-5, 0, 0] as const, yawDeg: 0 }];
    const small = gen(arena(islands(1), { spawns, pickups: [{ kind: 'health', pos: [5, 0, 0] }] })).g;
    expect(small.sccCount).toBe(1);
    const west = (p: Vector3): boolean => p.x < 0, east = (p: Vector3): boolean => p.x > 0;
    expect(linksBetween(small, west, east).length).toBeGreaterThan(0);
    expect(linksBetween(small, west, east).every((l) => l.kind === 'jump')).toBe(true);
    expect(linksBetween(small, east, west).every((l) => l.kind === 'jump')).toBe(true);
    // Edge nodes know about the void next to them.
    expect(small.nodes.some((n) => n.ledge !== 0)).toBe(true);

    const wide = gen(arena(islands(4), { spawns, pickups: [{ kind: 'health', pos: [5, 0, 0] }] })).g;
    expect(linksBetween(wide, west, east).length).toBe(0);
    expect(wide.nodes.filter((n) => n.pos.x > 0).length).toBe(1); // only the pickup node survives pruning
    expect(wide.inMain(wide.pickupNode[0]!)).toBe(false);
    expect(wide.stats!.warnings.join('\n')).toMatch(/pickup 0 .* outside the main component/);
  });

  it('validates jumps for the given move speed (wide gap: only fast bots make it)', () => {
    const map = arena([box([-9.55, -1, -4], [-1.25, 0, 4], 'floor'), box([1.25, -1, -4], [9.55, 0, 4], 'floor')], {
      spawns: [{ pos: [-5, 0, 0], yawDeg: 0 }], pickups: [{ kind: 'health', pos: [5, 0, 0] }],
    });
    const west = (p: Vector3): boolean => p.x < 0, east = (p: Vector3): boolean => p.x > 0;
    const slow = gen(map, { spacing: 2.5 }).g;
    expect(linksBetween(slow, west, east).length).toBe(0);
    const { g: fast, col } = gen(map, { spacing: 2.5, moveSpeed: 6.5 });
    const jumps = linksBetween(fast, west, east);
    expect(jumps.length).toBeGreaterThan(0);
    expect(jumps.every((l) => l.kind === 'jump' && l.speed === 6.5)).toBe(true);
    expect(fast.inMain(fast.pickupNode[0]!)).toBe(true);
    expect(traversalFailures(map, col, fast, 'fast', 1, 1)).toEqual([]);
  });

  it('jump pads: pad node has exactly its pad link, the pad zone has no other nodes, links avoid the trigger', () => {
    const pad = { pos: [0, 0, 4] as const, radius: 1.2, target: [0, 3, -6] as const, apex: 1.5 };
    const map = arena([FLOOR, platform(0, -6, 6, 6, 3, 3, 'floor')], { jumpPads: [pad], spawns: [{ pos: [5, 0, 7], yawDeg: 0 }] });
    const { g, col } = gen(map);
    const pn = g.padNode[0]!, tn = g.padTargetNode[0]!;
    expect(pn).toBeGreaterThanOrEqual(0);
    expect(tn).toBeGreaterThanOrEqual(0);
    const out = g.nodes[pn]!.links.map((id) => g.links[id]!);
    expect(out.length).toBe(1);
    expect(out[0]!.kind).toBe('pad');
    expect(out[0]!.pad).toBe(0);
    expect(out[0]!.to).toBe(tn);
    expect(out[0]!.cost).toBeCloseTo(Math.hypot(0, 10) + 1, 1);
    expect(g.links.filter((l) => l.to === pn && l.kind === 'walk').length).toBeGreaterThan(0);
    for (const n of g.nodes) if (n.id !== pn) expect(Math.hypot(n.pos.x - pad.pos[0], n.pos.z - pad.pos[2])).toBeGreaterThan(pad.radius);
    // The platform is only reachable through the pad, and it drops back down.
    expect(g.inMain(tn)).toBe(true);
    expect(g.nodes.filter((n) => n.pos.y > 2.9).every((n) => g.inMain(n.id))).toBe(true);
    expect(traversalFailures(map, col, g, 'standard', 1, 1)).toEqual([]);
  });

  it('clip brushes on a ledge edge prevent drops there; the open edges still drop', () => {
    const clip = box([-4, 2, 3.8], [4, 3.1, 4], 'metal', { visible: false });
    const map = arena([FLOOR, platform(0, 0, 8, 8, 2, 2, 'floor'), ramp([4, 0, -1.5], [8, 2, 1.5], '-x', 'floor'), clip]);
    const { g } = gen(map);
    const drops = g.links.filter((l) => l.kind === 'drop');
    expect(drops.length).toBeGreaterThan(0);
    for (const l of drops) {
      const a = g.nodes[l.from]!.pos, b = g.nodes[l.to]!.pos;
      expect(a.z < 4 && b.z > 4 && Math.abs(b.x) < 3.5).toBe(false);
    }
    expect(drops.some((l) => g.nodes[l.to]!.pos.z < -4)).toBe(true);
  });

  it('nav.exclude removes samples inside the boxes', () => {
    const { g } = gen(arena([FLOOR], { nav: { exclude: [{ min: [2, -1, 2], max: [6, 1, 6] }] } }));
    expect(g.nodes.some((n) => n.pos.x >= 2 && n.pos.x <= 6 && n.pos.z >= 2 && n.pos.z <= 6)).toBe(false);
    expect(g.nodeCount).toBeLessThan(101);
  });

  it('nav.links hints: valid ones are added (beyond the auto limits), failing ones only warn', () => {
    const map = arena([FLOOR, platform(-2, 0, 4, 4, 2, 2, 'floor'), ramp([-8, 0, -2], [-4, 2, 2], '+x', 'floor'), box([4.5, 0, -10], [5, 3, 10], 'wall')], {
      nav: {
        links: [
          { from: [-0.6, 2, 0], to: [3.5, 0, 0], kind: 'drop' }, // 4.1 m horizontal: too far for automatic drops
          { from: [3.5, 0, 3], to: [7, 0, 3], kind: 'walk' }, // through the wall
        ],
      },
    });
    const { g } = gen(map);
    const hints = g.links.filter((l) => l.hint);
    expect(hints.length).toBe(1);
    expect(hints[0]!.kind).toBe('drop');
    expect(g.nodes[hints[0]!.from]!.pos.distanceTo(new Vector3(-0.6, 2, 0))).toBeLessThan(0.6);
    expect(g.stats!.hints).toBe(1);
    expect(g.stats!.warnings.join('\n')).toMatch(/nav hint 1 \(walk .*failed validation/);
  });

  it('nearest(): prefers the floor you stand on and nodes in line of sight', () => {
    const catwalk = box([-2, 3.2, -10], [2, 3.5, 10], 'grate');
    // Thin wall between the node columns at x = -3 and x = -1 (2 m grid).
    const wall = box([-2.4, 0, -4], [-2.2, 3, 4], 'wall');
    // Spawn away from the probe points so its node does not sit right next to them.
    const { g } = gen(arena([FLOOR, catwalk, ramp([2, 0, 6], [8, 3.5, 9], '-x', 'floor'), wall], { spawns: [{ pos: [5, 0, -5], yawDeg: 0 }] }));
    const onCatwalk = g.nearest(new Vector3(0, 3.5, 0.3));
    expect(g.nodes[onCatwalk]!.pos.y).toBeCloseTo(3.5, 1);
    const below = g.nearest(new Vector3(1, 0, 0.3));
    expect(g.nodes[below]!.pos.y).toBeCloseTo(0, 1);
    // Just east of the thin wall: the closest node by distance is behind it (west).
    const p = new Vector3(-2.15, 0, 1);
    expect(g.nodes[g.nearest(p, 6, false)]!.pos.x).toBeLessThan(-2.4);
    expect(g.nodes[g.nearest(p)]!.pos.x).toBeGreaterThan(-2.2);
    expect(g.nearest(new Vector3(25, 0, 25), 3)).toBe(-1);
  });

  it('tactical hints: cover toward nearby walls, exposure in [0, 1]', () => {
    const { g } = gen(arena([FLOOR, box([3.5, 0, -10], [4, 3, 10], 'wall')]));
    for (const n of g.nodes) {
      expect(n.exposure).toBeGreaterThanOrEqual(0);
      expect(n.exposure).toBeLessThanOrEqual(1);
    }
    const byWall = g.nodes.find((n) => n.pos.x > 2 && n.pos.x < 3.3)!;
    expect(byWall.cover & 1).toBe(1); // NAV_DIRS[0] = +x
    expect(NAV_DIRS[0]).toEqual([1, 0]);
    const open = g.nodes.find((n) => n.pos.x < -4 && n.pos.x > -6 && Math.abs(n.pos.z) < 2)!;
    expect(open.cover).toBe(0);
    expect(open.ledge).toBe(0);
  });

  it('is deterministic', () => {
    const a = gen(MAPS.proto).g, b = gen(MAPS.proto).g;
    expect(JSON.stringify(a.nodes)).toBe(JSON.stringify(b.nodes));
    expect(JSON.stringify(a.links)).toBe(JSON.stringify(b.links));
  });

  it('navDebugLines / navDebugColors: one segment per link', () => {
    const { g } = gen(MAPS.proto);
    const lines = navDebugLines(g, 0.2);
    const colors = navDebugColors(g);
    expect(lines.length).toBe(g.links.length * 6);
    expect(colors.length).toBe(g.links.length * 6);
    const l = g.links[7]!;
    expect(lines[7 * 6 + 1]).toBeCloseTo(g.nodes[l.from]!.pos.y + 0.2, 5);
    expect(lines[7 * 6 + 3]).toBeCloseTo(g.nodes[l.to]!.pos.x, 5);
  });
});

describe('proto: links are traversable with the documented recipe', () => {
  const map = MAPS.proto;
  const col = new CollisionWorld(buildColliders(map));
  const g = generateNavGraph(map, col);
  it('has every link kind', () => {
    for (const k of ['walk', 'drop', 'jump', 'pad'] as const) expect(g.stats![k]).toBeGreaterThan(0);
  });
  for (const [speed, scale] of [['comfort', 0.85], ['standard', 1], ['fast', 1]] as const) {
    it(`${speed} speed (× ${scale})`, () => {
      expect(traversalFailures(map, col, g, speed, scale, 4)).toEqual([]);
    }, 60000);
  }
});

// Every map in the registry (arenas are filled in by T3.3–T3.5; re-run after they land).
describe('registry maps', () => {
  // A course (highline) is no arena: no bot ever walks there, and it gets no graph (GameSession.buildMapAssets).
  for (const id of (Object.keys(MAPS) as MapId[]).filter((m) => MAPS[m].course === undefined)) {
    describe(id, () => {
      const map = MAPS[id];
      const col = new CollisionWorld(buildColliders(map));
      let t0 = performance.now();
      const g = generateNavGraph(map, col);
      const firstMs = performance.now() - t0;
      t0 = performance.now();
      generateNavGraph(map, col);
      const warmMs = performance.now() - t0;
      const s = g.stats!;
      console.log(
        `[nav] ${id}: ${g.nodeCount} nodes, ${g.links.length} links (walk ${s.walk}, drop ${s.drop}, jump ${s.jump}, pad ${s.pad}, hints ${s.hints}), ` +
        `spacing ${s.spacing.toFixed(2)} m, pruned ${s.pruned}, jump sims ${s.jumpSims}, generation ${firstMs.toFixed(1)} ms (warm ${warmMs.toFixed(1)} ms)` +
        (s.warnings.length > 0 ? `\n  warnings: ${s.warnings.join('\n  ')}` : ''),
      );

      it('has 100–500 nodes', () => {
        expect(g.nodeCount).toBeGreaterThanOrEqual(100);
        expect(g.nodeCount).toBeLessThanOrEqual(500);
        expect(g.nodeCount).toBeLessThanOrEqual(NODE_SOFT_MAX);
      });

      it('puts every spawn and pickup node into one strongly connected component', () => {
        const comps = new Set<number>();
        map.spawns.forEach((_, i) => {
          expect(g.spawnNode[i]).toBeGreaterThanOrEqual(0);
          comps.add(g.scc[g.spawnNode[i]!]!);
        });
        map.pickups.forEach((_, i) => {
          expect(g.pickupNode[i]).toBeGreaterThanOrEqual(0);
          comps.add(g.scc[g.pickupNode[i]!]!);
        });
        expect([...comps]).toEqual([g.mainScc]);
      });

      it('links every jump pad to a landing node in the main component', () => {
        map.jumpPads.forEach((_, i) => {
          const pn = g.padNode[i]!;
          expect(pn).toBeGreaterThanOrEqual(0);
          const out = g.nodes[pn]!.links.map((k) => g.links[k]!);
          expect(out.map((l) => l.kind)).toEqual(['pad']);
          expect(g.inMain(out[0]!.to)).toBe(true);
        });
        expect(s.warnings).toEqual([]);
      });

      it('generates in < 150 ms (desktop Node)', () => {
        expect(Math.min(firstMs, warmMs)).toBeLessThan(150);
      });

      it('every jump / drop / pad link (and a sample of walk links) is traversable at standard speed', () => {
        expect(traversalFailures(map, col, g, 'standard', 1, 5)).toEqual([]);
      }, 60000);
    });
  }
});
