// Reticle, hit markers and damage direction (ARCHITECTURE §6.6-6.7): shapes tell the truth about spread, state and direction.
import { Object3D, type Mesh, type MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../../src/config/weapons';
import { EventBus } from '../../src/core/events';
import { WEAPON_ORDER } from '../../src/core/types';
import type { GameEvent } from '../../src/sim/events';
import { eyePull, HIT_MARKER_MS, KILL_MARKER_MS, markerStrength, Reticle } from '../../src/render/Reticle';
import { buildMarkerGeometry, ReticleGeometry, type ReticleState } from '../../src/render/reticleShapes';
import { HitIndicators, HEAVY_INTENSITY, hitIntensity, indicatorAngle } from '../../src/ui/HitIndicators';

const state = (o: Partial<ReticleState> = {}): ReticleState => ({ weapon: 'pulse', style: 'weapon', enemy: false, ready: true, empty: false, step: -1, ...o });

describe('reticle shapes', () => {
  it('pulse ticks and shotgun ring sit on the real spread', () => {
    const g = new ReticleGeometry();
    for (const id of ['pulse', 'shotgun'] as const) {
      const spread = Math.tan(WEAPONS[id].spreadRad);
      expect(g.innerRadius(id), id).toBeGreaterThan(spread * 0.9);
      expect(g.innerRadius(id), id).toBeLessThan(spread * 1.05);
    }
  });

  it('every state has its own shape; ticks vanish while the weapon cannot fire', () => {
    const g = new ReticleGeometry(), index = g.geometry.getIndex()!;
    const picture = (s: ReticleState): string => {
      g.compose(s);
      return Array.from(index.array.slice(0, g.geometry.drawRange.count)).join();
    };
    const all = WEAPON_ORDER.map((weapon) => picture(state({ weapon })));
    expect(new Set(all).size).toBe(5);
    const dot = picture(state({ style: 'dot' })), busy = picture(state({ ready: false }));
    expect(busy).toBe(dot);
    expect(picture(state({ ready: false, step: 4 })).length).toBeGreaterThan(busy.length);
    expect(picture(state({ enemy: true }))).not.toBe(picture(state()));
    const empty = picture(state({ empty: true }));
    expect(all).not.toContain(empty);
    expect(picture(state({ empty: true, enemy: true }))).toBe(empty); // never promises a hit without ammunition
  });

  it('stays small: one draw call with a few hundred triangles', () => {
    const g = new ReticleGeometry();
    for (const weapon of WEAPON_ORDER) {
      g.compose(state({ weapon, enemy: true, step: 8 }));
      expect(g.geometry.drawRange.count / 3).toBeLessThan(260);
    }
  });

  it('three marker shapes with separate index ranges', () => {
    const g = buildMarkerGeometry(), p = g.userData.parts;
    expect(p.hit[1]).toBeGreaterThan(0);
    expect(p.armor[0]).toBeGreaterThanOrEqual(p.hit[0] + p.hit[1]);
    expect(p.kill[0]).toBeGreaterThanOrEqual(p.armor[0] + p.armor[1]);
  });

  it('markers fade out; the elimination lasts longer than a hit', () => {
    expect(markerStrength(0, HIT_MARKER_MS)).toBe(1);
    expect(markerStrength(HIT_MARKER_MS, HIT_MARKER_MS)).toBe(0);
    expect(markerStrength(-1, HIT_MARKER_MS)).toBe(0);
    expect(KILL_MARKER_MS).toBeGreaterThan(HIT_MARKER_MS * 2);
  });

  it('VR depth: always in front of the hit point, never by more than 15 %', () => {
    let last = 0;
    for (const d of [0.5, 2, 5, 10, 60, 120]) {
      const p = eyePull(d);
      expect(p).toBeGreaterThanOrEqual(Math.max(0.05, last));
      expect(p).toBeLessThanOrEqual(0.15 + 1e-9);
      last = p;
    }
    const r = new Reticle(new Object3D(), new Object3D()), m = r.mesh.material as MeshBasicMaterial;
    r.configure({ style: 'weapon', xr: true, reducedMotion: false });
    expect(m.depthTest).toBe(true);
    r.configure({ style: 'weapon', xr: false, reducedMotion: false });
    expect(m.depthTest).toBe(false);
    r.dispose();
  });
});

describe('damage direction', () => {
  it('angle: 0 ahead, + clockwise', () => {
    expect(indicatorAngle(0, -1, 0)).toBeCloseTo(0);
    expect(indicatorAngle(1, 0, 0)).toBeCloseTo(Math.PI / 2);
    expect(indicatorAngle(-1, 0, 0)).toBeCloseTo(-Math.PI / 2);
    expect(Math.abs(indicatorAngle(0, 1, 0))).toBeCloseTo(Math.PI);
  });

  const setup = () => {
    const camera = new Object3D(), bus = new EventBus<GameEvent>();
    camera.updateMatrixWorld(true);
    const h = new HitIndicators(camera, bus, 0);
    const hit = (amount: number, x: number, z: number, victim = 0): void => {
      bus.emit({ type: 'damage', attacker: 1, victim, amount, dir: [x, 0, z], weapon: 'pulse', pos: [0, 0, 0], health: 50, armor: 0, crit: false } as unknown as GameEvent);
    };
    const visible = (): number => { // arcs with alpha > 0
      const c = (h.mesh as Mesh).geometry.getAttribute('color');
      let n = 0;
      for (let v = 0; v < c.count; v += 14) if (c.getW(v) > 0) n++;
      return n;
    };
    return { h, hit, visible };
  };

  it('light and heavy hits differ in shape', () => {
    expect(hitIntensity(8)).toBeLessThan(HEAVY_INTENSITY);
    expect(hitIntensity(85)).toBeGreaterThanOrEqual(HEAVY_INTENSITY);
    const a = setup();
    a.hit(8, 0, 1);
    a.h.update(1 / 60);
    expect(a.visible()).toBe(2); // contour + sliver
    expect((a.h.mesh as Mesh).geometry.getAttribute('color').getW(14)).toBeGreaterThan(0.9); // thin, but not pale
    // Bright inner rim on a dark contour: readable on orange sand too, where the danger colour alone would drown.
    const col = (a.h.mesh as Mesh).geometry.getAttribute('color');
    const luma = (v: number): number => 0.2126 * col.getX(v) + 0.7152 * col.getY(v) + 0.0722 * col.getZ(v);
    expect(luma(14)).toBeGreaterThan(2 * luma(15));
    expect(luma(0)).toBeLessThan(0.01);
    const b = setup();
    b.hit(85, 0, 1);
    b.h.update(1 / 60);
    expect(b.visible()).toBe(3); // plus the outer blade
  });

  it('points at the attacker, merges hits from one direction and disappears', () => {
    const { h, hit, visible } = setup();
    hit(8, 1, 0); // shot travels to the right: attacker on the left
    h.update(1 / 60);
    const p = h.mesh.geometry.getAttribute('position');
    expect(p.getX(14 + 6)).toBeLessThan(-0.2);
    expect(Math.abs(p.getY(14 + 6))).toBeLessThan(0.02);
    for (let i = 0; i < 5; i++) hit(8, 1, 0.05 * i);
    h.update(1 / 60);
    expect(visible()).toBe(2);
    hit(8, 0, -1);
    h.update(1 / 60);
    expect(visible()).toBe(4);
    h.update(1);
    h.update(1 / 60);
    expect([visible(), h.mesh.visible]).toEqual([0, false]);
  });

  it('ignores hits on others', () => {
    const { h, hit } = setup();
    hit(50, 1, 0, 2);
    h.update(1 / 60);
    expect(h.mesh.visible).toBe(false);
  });
});
