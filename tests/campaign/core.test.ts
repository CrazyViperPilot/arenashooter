import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ANCHOR_RADIUS, ANCHOR_SPOTS, ANCHORS, BEAM_LOCK, CORE_ORBIT, CORE_RADIUS, CORE_STAGES, LAST_CHAPTER } from '../../src/config/campaign';
import { MAX_ACTORS } from '../../src/config/constants';
import { validateMatchConfig } from '../../src/config/match';
import { MAPS } from '../../src/maps/registry';
import { botSlots, campaignGuide } from '../../src/sim/campaign';
import { createTrace } from '../../src/sim/collision/trace';
import { anchorsLeft } from '../../src/sim/core';
import { applyDamage, createDamageInfo } from '../../src/sim/damage';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';
import { navFor } from '../balance/harness';

const { col, nav } = navFor('caldera'), tr = createTrace(), a = new Vector3(), b = new Vector3();
const box = (r: number): Vector3 => new Vector3(r, r, r);

function fight(difficulty: 'easy' | 'medium' = 'medium'): { w: World; step: (seconds: number) => GameEvent[]; hurt: (id: number, amount: number) => number } {
  const cfg = validateMatchConfig({ mode: 'campaign', chapter: LAST_CHAPTER, difficulty, seed: 5 }), w = new World(MAPS[cfg.mapId], col, cfg);
  w.addActor('player', 'YOU', 1);
  for (let i = 0; i < botSlots(cfg); i++) w.addActor('bot', `B${i}`, 2);
  w.start();
  const step = (seconds: number): GameEvent[] => {
    const out: GameEvent[] = [];
    for (let i = 0; i < Math.round(seconds * 60); i++) { w.step(); w.drainEvents(out); }
    return out;
  };
  const hurt = (id: number, amount: number): number => applyDamage(w, w.actors[id]!, { ...createDamageInfo(), attacker: 0, cause: 'pulse', amount });
  return { w, step, hurt };
}
const breakAnchors = (f: ReturnType<typeof fight>): GameEvent[] => {
  for (const o of f.w.campaign!.core!.anchors) f.hurt(o.id, 1e4);
  return f.step(1 / 60);
};

describe('the places of the Core', () => {
  it('its whole circle is free, under the ramps below them and higher everywhere else', () => {
    const o = CORE_ORBIT;
    for (const [lo, hi] of [[o.yMin, o.yBridge], [o.yBridge, o.yMax]] as const) for (let deg = 0; deg < 360; deg += 2) {
      const w = (deg * Math.PI) / 180, x = o.r * Math.cos(w), z = o.r * Math.sin(w);
      if (lo === o.yBridge && Math.abs(x) < o.xBridge) continue;
      col.traceBox(a.set(x, lo, z), b.set(x, hi, z), box(CORE_RADIUS), tr);
      expect(tr.startSolid || tr.fraction < 1, `${deg} deg, ${lo}-${hi}`).toBe(false);
    }
  });

  it('every anchor hangs free, and somebody who walks can shoot at it from several places', () => {
    for (const [stage, set] of ANCHOR_SPOTS.entries()) {
      expect(set).toHaveLength(ANCHORS);
      for (const p of set) {
        col.traceBox(a.set(...p), b.set(...p), box(ANCHOR_RADIUS + 0.05), tr);
        expect(tr.startSolid, `stage ${stage} ${p}`).toBe(false);
        let near = 0;
        for (const id of nav.mainNodes) {
          const n = nav.nodes[id]!.pos;
          if (Math.hypot(n.x - p[0], n.y + 1.6 - p[1], n.z - p[2]) > 14) continue;
          col.traceRay(a.set(n.x, n.y + 1.6, n.z), b.set(...p), tr);
          if (tr.fraction >= 1) near++;
        }
        expect(near, `stage ${stage} ${p}`).toBeGreaterThan(12);
      }
    }
  });
});

describe('the fight', () => {
  it('fits the actors a match may have, and the Core comes last', () => {
    const { w } = fight();
    expect(w.actors.length).toBeLessThanOrEqual(MAX_ACTORS);
    expect(w.actors.slice(-1 - ANCHORS).every((o) => o.orb > 0 && o.alive)).toBe(true);
  });

  it('closed until the anchors fall, open until a third is gone, three times over', () => {
    const f = fight(), core = (): NonNullable<NonNullable<World['campaign']>['core']> => f.w.campaign!.core!;
    f.step(3.5);
    const id = core().actor.id, most = core().actor.maxHealth;
    for (let stage = 0; stage < CORE_STAGES; stage++) {
      expect(core()).toMatchObject({ stage, open: false });
      expect(f.hurt(id, 100)).toBe(0);
      expect(core().anchors.map((o) => o.id)).toContain(campaignGuide(f.w, f.w.campaign!));
      f.hurt(core().anchors[0]!.id, 1e4);
      expect(f.step(1 / 60).filter((e) => e.type === 'anchor')).toMatchObject([{ left: ANCHORS - 1 }]);
      expect(anchorsLeft(core())).toBe(ANCHORS - 1);
      expect(breakAnchors(f).some((e) => e.type === 'core' && e.part === 'open')).toBe(true);
      expect(campaignGuide(f.w, f.w.campaign!)).toBe(id);
      expect(f.hurt(id, most / 3 + 20)).toBeGreaterThan(0); // more than the third: the rest is not lost to the next stage
      const ev = f.step(1 / 60);
      if (stage < CORE_STAGES - 1) {
        expect(ev.some((e) => e.type === 'core' && e.part === 'closed')).toBe(true);
        expect(core().actor.health).toBeCloseTo((most * (2 - stage)) / 3, 6);
      } else {
        expect(ev.some((e) => e.type === 'core' && e.part === 'dead')).toBe(true);
        expect(f.w.match).toMatchObject({ phase: 'ended', winner: 0 });
        expect(f.w.actors.slice(1).some((o) => o.alive)).toBe(false);
      }
    }
  });

  it('one hit of any size never skips a stage', () => {
    const f = fight();
    f.step(3.5);
    breakAnchors(f);
    f.hurt(f.w.campaign!.core!.actor.id, 1e6);
    f.step(1 / 60);
    expect(f.w.campaign!.core).toMatchObject({ stage: 1, open: false });
    expect(f.w.match.phase).toBe('playing');
  });

  it('its beam holds still before it fires, so a step aside is enough', () => {
    const f = fight('easy');
    f.step(3.5);
    breakAnchors(f);
    const core = f.w.campaign!.core!, me = f.w.actors[0]!;
    me.god = true;
    let locked = 0, shots = 0;
    const eye = new Vector3();
    for (let t = 0; t < 3600 * 3 && shots < 3; t++) {
      me.pos.set(-15.6, 0, 0.9);
      const was = core.phase;
      const ev = f.step(1 / 60);
      if (core.phase === 'lock') { if (was !== 'lock') { eye.copy(core.eye); locked = f.w.time; } else expect(core.eye.distanceTo(eye)).toBe(0); }
      for (const e of ev) if (e.type === 'hitscan' && e.actor === core.actor.id) {
        shots++;
        expect(f.w.time - locked).toBeGreaterThan(BEAM_LOCK - 0.03);
      }
    }
    expect(shots).toBeGreaterThan(0);
  });

  it('is the same for the same seed', () => {
    const at = (): number[] => { const f = fight(); f.step(20); const c = f.w.campaign!.core!; return [c.angle, c.y, c.eye.x, c.eye.y, f.w.actors[0]!.health, f.w.actors[2]!.pos.x]; };
    expect(at()).toEqual(at());
  });
});
