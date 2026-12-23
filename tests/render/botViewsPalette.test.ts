// Colour-blind stripe patterns and the dark base of BotViews (T5.3).
import { afterEach, describe, expect, it } from 'vitest';
import { Color, Group, InstancedMesh } from 'three';
import { EventBus } from '../../src/core/events';
import { BOT_PALETTES, setBotPalette } from '../../src/config/botNames';
import { MAX_BOTS } from '../../src/config/constants';
import type { World } from '../../src/sim/World';
import { BASE_DARKEN, isNearWhite, BOT_PATTERN_NEUTRAL, BotViews, PART_ARMS, PART_HEAD, PART_LEGS, PART_TORSO } from '../../src/render/BotViews';

afterEach(() => setBotPalette('standard', 'grey'));

const v = (x: number, y: number, z: number) => ({ x, y, z });
function bots(colors: number[]): World {
  const actors = colors.map((color, i) => ({
    id: i + 1, kind: 'bot', alive: true, prevPos: v(i, 0, 0), pos: v(i, 0, 0), vel: v(0, 0, 0), viewYaw: 0, viewPitch: 0, weapon: 'pulse', color,
  }));
  return { actors } as unknown as World;
}
const part = (views: BotViews, name: 'torso' | 'head' | 'arms' | 'legs' | 'visor'): InstancedMesh => (views as unknown as Record<string, InstancedMesh>)[name]!;
const rgb = (m: InstancedMesh, i: number): number[] => {
  const a = m.instanceColor!.array;
  return [a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!];
};

describe('bot stripe patterns', () => {
  it('10 distinct neutral-part masks; the identity colour always stays on the visor', () => {
    expect(new Set(BOT_PATTERN_NEUTRAL).size).toBe(MAX_BOTS);
    expect(BOT_PATTERN_NEUTRAL[0]).toBe(0);
    for (const m of BOT_PATTERN_NEUTRAL) expect(m & ~(PART_TORSO | PART_HEAD | PART_ARMS | PART_LEGS)).toBe(0);
  });

  it('off: every part carries the identity colour; on: patterned parts switch to the neutral tint', () => {
    setBotPalette('colorblind', 'foundry');
    const cols = [...BOT_PALETTES.colorblind.foundry];
    const world = bots(cols);
    const views = new BotViews(new Group(), new EventBus());
    views.sync(world, 1);
    for (let i = 0; i < MAX_BOTS; i++) expect(rgb(part(views, 'legs'), i * 2)).toEqual(rgb(part(views, 'torso'), i));
    views.setPatterns(true);
    views.sync(world, 1);
    for (let i = 0; i < MAX_BOTS; i++) {
      const mask = BOT_PATTERN_NEUTRAL[i]!;
      const neutralLegs = (mask & PART_LEGS) !== 0;
      const legs = rgb(part(views, 'legs'), i * 2);
      const arms = rgb(part(views, 'arms'), i * 2);
      const head = rgb(part(views, 'head'), i);
      const torso = rgb(part(views, 'torso'), i);
      const neutral = new Color(isNearWhite(cols[i]!) ? 0x3c4252 : 0xdfe6f2);
      const ident = new Color(cols[i]!);
      const same = (c: number[], k: Color): boolean => Math.abs(c[0]! - k.r) < 1e-5 && Math.abs(c[1]! - k.g) < 1e-5 && Math.abs(c[2]! - k.b) < 1e-5;
      const isNeutral = (c: number[]): boolean => {
        expect(same(c, neutral) || same(c, ident)).toBe(true); // always one of the two tints, never a mix
        return same(c, neutral);
      };
      expect(isNeutral(legs), `bot ${i} legs`).toBe(neutralLegs);
      expect(isNeutral(arms), `bot ${i} arms`).toBe((mask & PART_ARMS) !== 0);
      expect(isNeutral(head), `bot ${i} head`).toBe((mask & PART_HEAD) !== 0);
      expect(isNeutral(torso), `bot ${i} torso`).toBe((mask & PART_TORSO) !== 0);
    }
    views.dispose();
  });

  it('unknown colours (dummies, player) get pattern 0 and the draw-call structure is unchanged (10 meshes)', () => {
    setBotPalette('colorblind', 'spire');
    const parent = new Group();
    const views = new BotViews(parent, new EventBus());
    views.setPatterns(true);
    views.sync(bots([0x123456]), 1);
    const m = part(views, 'legs');
    const c = rgb(m, 0);
    const k = new Color(0x123456);
    expect([c[0], c[1], c[2]].map((x) => Math.round(x! * 1e5))).toEqual([k.r, k.g, k.b].map((x) => Math.round(x * 1e5))); // identity colour, not neutral
    expect(parent.children.length).toBe(10);
    views.dispose();
  });

  it('near-white identities get a dark neutral so their pattern stays visible', () => {
    expect(isNearWhite(0xf4f4ff)).toBe(true);
    expect(isNearWhite(0xfff4e0)).toBe(true);
    expect(isNearWhite(0x56b4e9)).toBe(false);
    expect(isNearWhite(0xb8ffd8)).toBe(false);
  });

  it('the base shade is darker than the old 0.75 factor', () => {
    expect(BASE_DARKEN).toBeLessThan(0.75);
    expect(BASE_DARKEN).toBeGreaterThan(0.3);
  });
});
