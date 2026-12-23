import { describe, expect, it } from 'vitest';
import { MIX, TIER_PRIORITY } from '../../src/audio/mix';
import type { Tier } from '../../src/audio/mix';
import { RECIPES, SFX_IDS, recipeSampleRate } from '../../src/audio/synth/recipes';
import type { SfxId } from '../../src/audio/synth/recipes';
import { BANK_SAMPLE_RATE, renderVariant } from '../../src/audio/synth/sfxBank';
import { THEMES_WITH_SCENE } from './themes';
// @ts-expect-error untyped script module, shared with the recording lab so both measure the same way
import { windows } from '../../scripts/lib/audioMeter.mjs';

const loudest = windows as (channels: Float32Array[], sr: number, seconds: number) => number[];
const planned = Object.entries(MIX) as [SfxId, readonly [Tier, number]][];

/** Loudest 0.1 s of every variant, recipe gain included. */
function measure(id: SfxId): number[] {
  const r = RECIPES[id], sr = recipeSampleRate(id, BANK_SAMPLE_RATE);
  return Array.from({ length: r.variants }, (_, v) => Math.max(...loudest([renderVariant(id, v)], sr, 0.1)) + 20 * Math.log10(r.gain ?? 1));
}
const target = (id: SfxId): number => MIX[id]![1];

describe('loudness plan', () => {
  it('covers everything a match plays except menu sounds and beds', () => {
    const open = SFX_IDS.filter((id) => MIX[id] === undefined);
    expect(open.every((id) => /^(ui_|ambience_|countdown_beep$|match_)/.test(id)), open.join()).toBe(true);
  });

  it('is what the rendered sounds measure: loudest variant ±0.5 dB, the others at most 3.2 dB below', () => {
    for (const [id, [, want]] of planned) {
      const l = measure(id), top = Math.max(...l);
      expect(Math.abs(top - want), id).toBeLessThan(0.5);
      expect(top - Math.min(...l), `${id} variants`).toBeLessThan(3.2);
    }
  });

  it('priorities stay inside the band of the tier', () => {
    for (const [id, [tier]] of planned) {
      const [lo, hi] = TIER_PRIORITY[tier], p = RECIPES[id].priority ?? 50;
      expect(p, id).toBeGreaterThanOrEqual(lo);
      expect(p, id).toBeLessThanOrEqual(hi);
    }
  });

  it('keeps the order that matters in a fight', () => {
    const shots: SfxId[] = ['pulse_fire', 'shotgun_fire', 'plasma_fire', 'rocket_fire', 'rail_fire'];
    for (const shot of shots) {
      for (const small of ['impact_metal', 'impact_ceramic', 'ricochet', 'jump', 'footstep_metal', 'item_respawn'] as const) expect(target(shot), `${shot} over ${small}`).toBeGreaterThan(target(small));
      expect(target('explosion')).toBeGreaterThan(target(shot));
    }
    expect(target('kill_confirm')).toBeGreaterThan(target('hit_marker'));
    expect(target('explosion_near')).toBeGreaterThan(target('explosion'));
    expect(target('explosion')).toBeGreaterThan(target('explosion_far'));
    expect(target('pickup_mega')).toBeGreaterThan(target('pickup_health'));
  });

  it('knows every arena machine that a scene uses', () => {
    for (const id of THEMES_WITH_SCENE.flatMap((s) => [...s.machines, ...s.events].map((m) => m.id))) expect(MIX[id]?.[0], id).toBe('arena');
  });
});
