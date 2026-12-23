import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { WEAPON_ORDER } from '../../src/core/types';
import { RedrawGate } from '../../src/ui/Panel';
import { hitWidget, sliderValueAt, uvToPx, fraction, stepperHalves } from '../../src/ui/widgets';
import { hudResolution, lookExpansion } from '../../src/ui/Hud';
import { createStanding, readStanding } from '../../src/ui/hud/model';
import { VitalsState } from '../../src/ui/hud/vitals';
import { indicatorAlpha, indicatorSegment } from '../../src/ui/HitIndicators';
import { wheelWeaponAt, wheelAmmo } from '../../src/ui/WeaponWheel';
import { markerStrength } from '../../src/render/Reticle';
import { formatClock, hexCss } from '../../src/ui/theme';
import { forwardFromYaw, rightFromYaw } from '../../src/core/math';

describe('RedrawGate', () => {
  it('never redraws while clean', () => {
    const g = new RedrawGate(10);
    expect(g.tick(1, false)).toBe(false);
  });
  it('redraws immediately the first time, then limits to maxHz', () => {
    const g = new RedrawGate(10);
    expect(g.tick(0.016, true)).toBe(true);
    expect(g.tick(0.016, true)).toBe(false);
    expect(g.tick(0.05, true)).toBe(false);
    expect(g.tick(0.04, true)).toBe(true);
  });
  it('simulated 90 Hz frames with constant changes stay <= 10 redraws per second', () => {
    const g = new RedrawGate(10);
    let n = 0;
    for (let i = 0; i < 90; i++) if (g.tick(1 / 90, true)) n++;
    expect(n).toBeLessThanOrEqual(10);
    expect(n).toBeGreaterThanOrEqual(9);
  });
});

describe('widgets', () => {
  const ws = [{ id: 'a', x: 0, y: 0, w: 100, h: 50 }, { id: 'b', x: 50, y: 0, w: 100, h: 50 }, { id: 'c', x: 200, y: 0, w: 10, h: 10, enabled: false }];
  it('hit tests topmost enabled widget', () => {
    expect(hitWidget(ws, 10, 10)).toBe('a');
    expect(hitWidget(ws, 75, 10)).toBe('b');
    expect(hitWidget(ws, 205, 5)).toBeNull();
    expect(hitWidget(ws, 500, 5)).toBeNull();
  });
  it('uv origin is bottom-left', () => {
    const o = { x: 0, y: 0 };
    uvToPx(0.25, 1, 400, 200, o);
    expect(o).toEqual({ x: 100, y: 0 });
  });
  it('slider snaps and clamps', () => {
    expect(sliderValueAt(150, 100, 200, 0, 10, 1)).toBe(5);
    expect(sliderValueAt(0, 100, 200, 0, 10)).toBe(0);
    expect(sliderValueAt(999, 100, 200, 0, 10)).toBe(10);
    expect(fraction(5, 0, 10)).toBe(0.5);
    const h = stepperHalves({ id: 's', x: 0, y: 0, w: 300, h: 60 });
    expect(h.left.id).toBe('s:dec');
    expect(h.right.x + h.right.w).toBe(300);
  });
});

describe('hud logic', () => {
  it('change detection: a redraw only when a displayed value changed', () => {
    const v = new VitalsState();
    const a = { alive: true, health: 100, armor: 0, respawnAt: 0, deathTime: 0 };
    expect(v.sync(a, 0)).toBe(true); // first picture
    expect(v.sync(a, 1)).toBe(false);
    a.health = 99.6; // still shown as 100
    expect(v.sync(a, 2)).toBe(false);
    a.health = 99;
    expect(v.sync(a, 3)).toBe(true);
    expect(v.sync(a, 4)).toBe(false);
  });
  it('rank ignores dummies and uses standings ordering', () => {
    const actors = [
      { id: 0, name: 'a', color: 0, kind: 'player', frags: 3, deaths: 1 },
      { id: 1, name: 'b', color: 0, kind: 'bot', frags: 5, deaths: 0 },
      { id: 2, name: 'c', color: 0, kind: 'bot', frags: 3, deaths: 0 },
      { id: 3, name: 'd', color: 0, kind: 'dummy', frags: 99, deaths: 0 },
    ];
    const out = createStanding();
    readStanding(actors, 0, out);
    expect(out).toMatchObject({ rank: 3, players: 3 });
    readStanding(actors, 1, out);
    expect(out.rank).toBe(1);
    readStanding(actors, 42, out);
    expect(out.rank).toBe(0);
  });
  it('look expansion is 0 away, 1 when looking at the panel', () => {
    expect(lookExpansion(0.5)).toBe(0);
    expect(lookExpansion(-0.95)).toBe(1);
    expect(lookExpansion(-0.8)).toBeGreaterThan(0);
    expect(lookExpansion(-0.8)).toBeLessThan(1);
  });
  it('canvas resolution follows tall screens but never grows in the headset', () => {
    expect(hudResolution(1080, false)).toBe(1.5);
    expect(hudResolution(2160, false)).toBe(2);
    expect(hudResolution(1760, true)).toBe(1.5);
  });
  it('formats clock and colours', () => {
    expect(formatClock(125)).toBe('2:05');
    expect(formatClock(-3)).toBe('0:00');
    expect(hexCss(0x3ef0ff)).toBe('#3ef0ff');
  });
});

describe('hit indicators', () => {
  const fwd = new Vector3();
  const right = new Vector3();
  it('maps attacker bearing to segments clockwise from the top', () => {
    for (const yaw of [0, 0.7, -2.2, 3]) {
      forwardFromYaw(yaw, fwd);
      rightFromYaw(yaw, right);
      expect(indicatorSegment(fwd.x, fwd.z, yaw)).toBe(0);
      expect(indicatorSegment(right.x, right.z, yaw)).toBe(2);
      expect(indicatorSegment(-fwd.x, -fwd.z, yaw)).toBe(4);
      expect(indicatorSegment(-right.x, -right.z, yaw)).toBe(6);
      expect(indicatorSegment(fwd.x + right.x, fwd.z + right.z, yaw)).toBe(1);
      expect(indicatorSegment(-fwd.x - right.x, -fwd.z - right.z, yaw)).toBe(5);
    }
  });
  it('fades linearly over 0.6 s', () => {
    expect(indicatorAlpha(0, 1)).toBe(1);
    expect(indicatorAlpha(0.3, 1)).toBeCloseTo(0.5);
    expect(indicatorAlpha(0.6, 1)).toBe(0);
  });
});

describe('weapon wheel', () => {
  it('maps stick to WEAPON_ORDER sectors, null in the centre', () => {
    expect(wheelWeaponAt(0, 0.1)).toBeNull();
    expect(wheelWeaponAt(0, 1)).toBe(WEAPON_ORDER[0]);
    expect(wheelWeaponAt(1, 0)).toBe(WEAPON_ORDER[1]);
    expect(wheelWeaponAt(0.6, -0.8)).toBe(WEAPON_ORDER[2]);
    expect(wheelAmmo({ owned: true, mag: 10, reserve: 5 })).toBe(15);
  });
});

describe('reticle marker', () => {
  it('decays to zero', () => {
    expect(markerStrength(0, 120)).toBe(1);
    expect(markerStrength(60, 120)).toBeCloseTo(0.5);
    expect(markerStrength(120, 120)).toBe(0);
  });
});
