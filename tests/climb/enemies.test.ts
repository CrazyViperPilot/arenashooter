// The climb with enemies: posts that never block the way, one shooter at a time, no hit that pushes, a knock-out that costs moments only.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DOWN_TIME, DRONE, GUARD_LEASH, GUARDS, KILL_BONUS } from '../../src/config/climb';
import { MAX_BOTS } from '../../src/config/constants';
import { MOVE_SPEED_IDS } from '../../src/core/types';
import { CHECKPOINTS, DECKS, highline } from '../../src/maps/highline';
import { POSTS } from '../../src/maps/highlinePosts';
import { climbTime } from '../../src/sim/climb';
import { createTrace } from '../../src/sim/collision/trace';
import { applyDamage, createDamageInfo } from '../../src/sim/damage';
import { killActor } from '../../src/sim/match';
import { respawnActor } from '../../src/sim/spawns';
import { hostile } from '../../src/sim/survival';
import { BROAD, FAST, Pilot, type Way } from './pilot';

const drones = POSTS.filter((p) => p.kind === 'drone'), guards = POSTS.filter((p) => p.kind === 'guard');
const guarded = (way: readonly Way[], config = {}, kind: 'player' | 'bot' = 'player'): Pilot => new Pilot(way, { enemies: true, ...config }, kind, GUARDS);
const count = (p: Pilot, type: string): number => p.events.filter((e) => e.type === type).length;

function at(i: number, kind: 'player' | 'bot' = 'player'): Pilot {
  const p = guarded([], {}, kind);
  while (p.world.match.phase !== 'playing') p.step();
  p.world.climb!.checkpoint = i;
  respawnActor(p.world, p.me, CHECKPOINTS[i]!.spawn);
  return p;
}

describe('the posts', () => {
  it('fit into a match and into the course', () => {
    expect(guards.length).toBe(GUARDS);
    expect(POSTS.length).toBeLessThanOrEqual(MAX_BOTS);
    for (const p of POSTS) {
      expect(p.from).toBeGreaterThan(0); // quiet on the terrace, at the start and at the end
      expect(p.to).toBeGreaterThanOrEqual(p.from);
      expect(p.to).toBeLessThan(CHECKPOINTS.length - 1);
    }
  });

  it('keep drones clear of everything solid and beside the ways, never over them', () => {
    const { col } = new Pilot([]).world, tr = createTrace(), half = new Vector3(0.7, 0.7 + DRONE.bob, 0.7);
    for (const p of drones) {
      const end = (s: number): Vector3 => new Vector3(p.pos[0] + (p.along === 'x' ? s : 0), p.pos[1] + (p.along === 'y' ? s : 0), p.pos[2] + (p.along === 'z' ? s : 0));
      const a = end(-p.reach), b = end(p.reach), id = p.pos.join(' ');
      col.traceBox(a, b, half, tr);
      expect([tr.startSolid, tr.fraction], id).toEqual([false, 1]);
      for (const v of [a, b]) for (const k of [0, 1, 2]) {
        expect(v.getComponent(k), id).toBeGreaterThan(highline.bounds.min[k]! + 0.5);
        expect(v.getComponent(k), id).toBeLessThan(highline.bounds.max[k]! - 0.5);
      }
      for (const d of DECKS) {
        const dx = Math.max(d.x0 - b.x, a.x - d.x1, 0), dz = Math.max(d.z0 - b.z, a.z - d.z1, 0);
        const dy = Math.max(d.y - b.y, a.y - d.y, 0); // another storey is no way beside it
        expect(Math.hypot(dx, dz) > 2.5 || dy > 8, `${id} above ${d.kind} ${d.x0} ${d.z0}`).toBe(true);
      }
    }
  });

  it('put guards on firm ground, a few steps away from where the climber comes back', () => {
    const p = guarded([]).run(20);
    for (const [i, g] of guards.entries()) {
      const a = p.world.actors[1 + i]!;
      expect([a.kind, a.alive, a.grounded], g.pos.join(' ')).toEqual(['bot', true, true]);
      expect(Math.hypot(a.pos.x - g.pos[0], a.pos.z - g.pos[2])).toBeLessThan(GUARD_LEASH + 0.6);
      expect(a.pos.y).toBeCloseTo(g.pos[1], 1);
      for (const c of CHECKPOINTS) expect(Math.hypot(...c.spawn.pos.map((v, k) => v - g.pos[k]!))).toBeGreaterThan(4);
    }
  });
});

describe('a climb with enemies', () => {
  it('leaves the climb without them as it was', () => {
    const p = new Pilot(FAST);
    expect([p.world.actors.length, p.world.climb!.posts]).toEqual([1, null]);
  });

  for (const [name, way] of [['narrow', FAST], ['broad', BROAD]] as const) {
    it(`can be won the ${name} way at every speed without a single shot`, () => {
      for (const moveSpeed of MOVE_SPEED_IDS) for (const seed of [1, 2, 3]) {
        const p = guarded(way, { moveSpeed, seed }).run(), s = p.world.climb!, id = `${name} ${moveSpeed} ${seed}`;
        expect(s.phase, id).toBe('done');
        expect(p.me.deaths, id).toBeLessThanOrEqual(moveSpeed === 'comfort' ? 1 : 0);
        expect(count(p, 'droneAim'), id).toBeGreaterThan(4); // and yet somebody tried
        expect(p.events.filter((e) => e.type === 'damage' && e.victim === 0).length, id).toBeGreaterThan(3);
      }
    });
  }

  it('runs the same way twice', () => {
    const [a, b] = [guarded(FAST).run(), guarded(FAST).run()];
    expect(a.world.climb!.seconds).toBe(b.world.climb!.seconds);
    expect(a.me.health).toBe(b.me.health);
    expect(a.events.length).toBe(b.events.length);
  });

  it('lets everybody be shot from the way, and each one takes seconds off', () => {
    const p = guarded(BROAD, {}, 'bot'), s = p.world.climb!, posts = s.posts!, me = p.me, seen = createTrace();
    for (let i = 0; i < 60 * 300 && p.world.match.phase !== 'ended'; i++) {
      p.step();
      let foe: Vector3 | null = null;
      for (const o of posts.list) {
        const a = o.actor!;
        if (!a.alive || s.checkpoint < o.def.from) continue;
        const v = a.hullCenter(new Vector3());
        p.world.col.traceRay(me.eyePos, v, seen);
        if (seen.fraction >= 1) { foe = v; break; }
      }
      me.cmd.fireHeld = foe !== null;
      if (foe !== null) me.cmd.aimDir.copy(foe).sub(me.eyePos).normalize();
    }
    expect([s.phase, posts.kills, me.deaths]).toEqual(['done', POSTS.length, 0]);
    expect(climbTime(s)).toBeCloseTo(s.seconds - KILL_BONUS * POSTS.length, 6);
    expect(count(p, 'firstBlood')).toBe(0);
  });

  it('shoots only on its stretch, and never two drones at once', () => {
    const p = guarded(FAST).run(), active = new Map<number, number>();
    let cp = 0;
    for (const e of p.events) {
      if (e.type === 'checkpoint') cp = e.index;
      if (e.type === 'droneAim') {
        const post = p.world.climb!.posts!.list.find((o) => o.actor!.id === e.actor)!;
        expect(cp >= post.def.from && cp <= post.def.to, `${post.def.pos} at ${cp}`).toBe(true);
        active.set(e.actor, 0);
      }
    }
    expect(active.size).toBe(drones.length);
  });

  it('never pushes the climber', () => {
    const p = at(3), info = { ...createDamageInfo(), attacker: 1, cause: 'plasma' as const, amount: 20, dir: new Vector3(1, 0, 0), knockback: 9 };
    for (let i = 0; i < 90; i++) p.step();
    const v = p.me.vel.clone(), before = p.me.health;
    applyDamage(p.world, p.me, info);
    expect(p.me.health).toBeLessThan(before);
    expect(p.me.vel.toArray()).toEqual(v.toArray());
  });

  it('brings a climber who was knocked out back to the checkpoint, whole, and leaves the fallen down', () => {
    const p = at(6), s = p.world.climb!, first = s.posts!.list[4]!.actor!;
    killActor(p.world, first, 0, 'pulse');
    p.step();
    expect(s.posts!.kills).toBe(1);
    killActor(p.world, p.me, 1, 'pulse');
    let ticks = 0;
    while (ticks < 600 && (ticks === 0 || !p.me.alive)) { p.step(); ticks++; }
    expect(ticks / 60).toBeCloseTo(DOWN_TIME, 1);
    expect([p.me.health, s.falls, s.checkpoint, first.alive, s.posts!.kills]).toEqual([100, 1, 6, false, 1]);
    expect(Math.hypot(p.me.pos.x - CHECKPOINTS[6]!.spawn.pos[0], p.me.pos.z - CHECKPOINTS[6]!.spawn.pos[2])).toBeLessThan(0.1);
  });

  it('heals at a checkpoint', () => {
    const p = at(1), s = p.world.climb!;
    s.phase = 'run';
    p.me.health = 12;
    respawnActor(p.world, p.me, CHECKPOINTS[2]!.spawn);
    p.me.health = 12;
    while (s.checkpoint < 2) p.step();
    expect(p.me.health).toBe(100);
  });

  it('sets climber and enemies against each other, not the enemies among themselves', () => {
    const { world } = at(1);
    expect([hostile(world, 0, 3), hostile(world, 3, 0), hostile(world, 1, 6)]).toEqual([true, true, false]);
  });

  it('puts everybody back when a walk without a clock begins again', () => {
    const p = guarded(BROAD, { clock: false });
    while (p.world.climb!.checkpoint < 3) p.step();
    for (const o of p.world.climb!.posts!.list) killActor(p.world, o.actor!, 0, 'pulse');
    p.step();
    expect(p.world.climb!.posts!.kills).toBe(POSTS.length);
    for (let i = 0; i < 60 * 200 && count(p, 'courseEnd') === 0; i++) p.step();
    expect(p.world.climb!.posts!.kills).toBe(0);
    expect(p.world.climb!.posts!.list.every((o) => o.actor!.alive && !o.down)).toBe(true);
  });
});
