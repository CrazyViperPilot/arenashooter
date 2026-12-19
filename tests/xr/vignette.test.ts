import { describe, expect, it } from 'vitest';
import { Fader } from '../../src/xr/Fader';
import { Haptics } from '../../src/xr/haptics';
import { Vignette, vignetteTarget } from '../../src/xr/Vignette';

describe('vignetteTarget', () => {
  it('is 0 when off or idle', () => {
    expect(vignetteTarget(5, 5, 3, true, 'off')).toBe(0);
    expect(vignetteTarget(0, 5, 0, false, 'high')).toBe(0);
  });
  it('is monotonic in speed and turn rate', () => {
    let prev = -1;
    for (let s = 0; s <= 8; s += 0.5) {
      const v = vignetteTarget(s, 5, 0, false, 'medium');
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    prev = -1;
    for (let t = 0; t <= 5; t += 0.25) {
      const v = vignetteTarget(0, 5, t, false, 'medium');
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
  it('is capped by level and ordered', () => {
    const f = (l: 'low' | 'medium' | 'high') => vignetteTarget(50, 5, 10, true, l);
    expect(f('low')).toBeCloseTo(0.35);
    expect(f('medium')).toBeCloseTo(0.55);
    expect(f('high')).toBeCloseTo(0.75);
  });
  it('airborne adds strength', () => {
    expect(vignetteTarget(0, 5, 0, true, 'high')).toBeGreaterThan(0);
  });
});

describe('Vignette mesh', () => {
  const idle = { speed: 0, moveSpeed: 5, turnRate: 0, airborne: false };
  it('hidden when inactive, visible when moving, hidden again after release', () => {
    const v = new Vignette('medium');
    v.update(0.016, idle);
    expect(v.mesh.visible).toBe(false);
    for (let i = 0; i < 20; i++) v.update(0.016, { ...idle, speed: 5 });
    expect(v.mesh.visible).toBe(true);
    for (let i = 0; i < 200; i++) v.update(0.016, idle);
    expect(v.mesh.visible).toBe(false);
  });
  it('off keeps damage flashes only', () => {
    const v = new Vignette('off');
    v.snapTurnPulse();
    v.update(0.016, { ...idle, speed: 5 });
    expect(v.mesh.visible).toBe(false);
    v.damagePulse(1);
    v.update(0.016, idle);
    expect(v.mesh.visible).toBe(true);
    for (let i = 0; i < 60; i++) v.update(0.016, idle);
    expect(v.mesh.visible).toBe(false);
  });
  it('snap pulse shows then fades', () => {
    const v = new Vignette('medium');
    v.snapTurnPulse();
    for (let i = 0; i < 5; i++) v.update(0.016, idle);
    expect(v.mesh.visible).toBe(true);
    for (let i = 0; i < 100; i++) v.update(0.016, idle);
    expect(v.mesh.visible).toBe(false);
  });
});

describe('Fader', () => {
  it('fades, resolves, and hides at 0', async () => {
    const f = new Fader();
    expect(f.mesh.visible).toBe(false);
    let done = false;
    const p = f.fadeTo(0, 1, 0.1).then(() => (done = true));
    f.update(0.05);
    expect(f.mesh.visible).toBe(true);
    expect(f.current).toBeCloseTo(0.5);
    f.update(0.06);
    await p;
    expect(done).toBe(true);
    expect(f.current).toBe(1);
    await f.fadeTo(0, 0, 0);
    expect(f.mesh.visible).toBe(false);
  });
  it('newer fade supersedes older', async () => {
    const f = new Fader();
    const a = f.fadeTo(0, 1, 1);
    f.update(0.5);
    const b = f.fadeTo(0, 0, 0.5);
    await a;
    f.update(0.5);
    await b;
    expect(f.current).toBe(0);
    expect(f.mesh.visible).toBe(false);
  });
});

describe('Haptics', () => {
  it('scales by settings and never throws', () => {
    const calls: number[] = [];
    const gp = { hapticActuators: [{ pulse: (v: number) => (calls.push(v), Promise.resolve(true)) }] } as unknown as Gamepad;
    const h = new Haptics(() => gp, () => ({ haptics: 0.5 }));
    h.pulse('left', 1, 20);
    expect(calls[0]).toBeCloseTo(0.5);
    h.damage(60);
    h.pickup('left');
    new Haptics(() => null, () => ({ haptics: 1 })).uiHover('right');
    new Haptics(() => gp, () => ({ haptics: 0 })).pulse('left', 1, 20);
    expect(calls.length).toBe(4);
  });
});
