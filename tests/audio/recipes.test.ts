import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { dbToLin, isFiniteBuffer, peak, rms } from '../../src/audio/synth/dsp';
import { RECIPES, SFX_IDS, recipeLength, recipeSampleRate, recipeSeed } from '../../src/audio/synth/recipes';
import type { SfxId } from '../../src/audio/synth/recipes';
import { BANK_SAMPLE_RATE, SfxBank, renderVariant } from '../../src/audio/synth/sfxBank';

// ARCHITECTURE §10.3 list (all ids that must exist) with the variant counts the spec names.
const SPEC_VARIANTS: Partial<Record<SfxId, number>> = {
  pulse_fire: 3, plasma_fire: 2, explosion: 2, impact_metal: 3, ricochet: 2,
  footstep_metal: 4, footstep_grate: 4, footstep_concrete: 4, footstep_ceramic: 4, footstep_wood: 4,
  shotgun_fire: 2, rocket_fire: 2, rail_fire: 2, pickup_weapon: 4, pickup_ammo: 5, pickup_armor: 2,
};
const SPEC_IDS: SfxId[] = [
  'pulse_fire', 'shotgun_fire', 'shotgun_pump', 'plasma_fire', 'plasma_impact', 'rocket_fire', 'rocket_flight', 'explosion',
  'rail_fire', 'rail_charge', 'rail_ready', 'impact_metal', 'impact_energy', 'ricochet', 'weapon_switch', 'weapon_raise',
  'dry_fire', 'reload_start', 'reload_end', 'footstep_metal', 'footstep_grate', 'footstep_concrete', 'jump', 'land',
  'jumppad', 'pickup_health', 'pickup_mega', 'pickup_armor', 'pickup_shard', 'pickup_weapon', 'pickup_ammo',
  'item_respawn', 'hit_marker', 'kill_confirm', 'hurt', 'death_bot', 'respawn', 'ui_hover', 'ui_click', 'ui_back',
  'countdown_beep', 'match_start', 'match_end', 'ambience_foundry', 'ambience_reactor', 'ambience_spire', 'ambience_temple', 'ambience_district', 'ambience_archive', 'ambience_caravan', 'ambience_caldera', 'ambience_meridian', 'ambience_canyon', 'ambience_academy', 'ambience_highline', 'ambience_lobby',
  // package 11: distances, materials, armour and the machines of the first three arenas
  'explosion_near', 'explosion_far', 'impact_ceramic', 'impact_stone', 'impact_wood', 'impact_armor', 'footstep_ceramic',
  'footstep_wood', 'land_grate', 'land_stone', 'hit_armor', 'hurt_armor', 'arena_furnace', 'arena_slag', 'arena_fan',
  'arena_coolant', 'arena_core', 'arena_transformer', 'arena_coil', 'arena_beam', 'arena_press', 'arena_groan',
  'arena_steam', 'arena_arc', 'arena_relay', 'arena_surge',
  // DEEP CALDERA
  'arena_lavafall', 'arena_pump', 'arena_clockwork', 'arena_ice', 'death_lava',
  // CONDOR CANYON
  'arena_rapids', 'arena_waterfall', 'arena_cry', 'arena_rockfall',
  // SPELLWICK HALL
  'arena_cauldron', 'arena_hearth', 'arena_owl', 'arena_towerbell', 'arena_charm',
  // HIGHLINE
  'checkpoint', 'balloon_pop', 'hoist_run',
];

const TARGET = dbToLin(-1);

describe('recipes: table', () => {
  it('contains exactly the ARCHITECTURE §10.3 sound list', () => {
    expect([...SFX_IDS].sort()).toEqual([...SPEC_IDS].sort());
  });

  it('variant counts match the spec', () => {
    for (const [id, n] of Object.entries(SPEC_VARIANTS)) expect(RECIPES[id as SfxId].variants).toBe(n);
    for (const id of SFX_IDS) expect(RECIPES[id].variants).toBeGreaterThanOrEqual(1);
  });

  it('metadata is sane', () => {
    for (const id of SFX_IDS) {
      const r = RECIPES[id];
      expect(r.duration).toBeGreaterThan(0.05);
      expect(r.duration).toBeLessThanOrEqual(12);
      if (r.gain !== undefined) expect(r.gain).toBeGreaterThan(0);
      if (r.priority !== undefined) expect(r.priority).toBeLessThanOrEqual(100);
    }
    for (const id of ['rocket_flight', 'ambience_foundry', 'ambience_reactor', 'ambience_spire', 'ambience_temple', 'ambience_district', 'ambience_archive', 'ambience_caravan', 'ambience_caldera', 'ambience_meridian', 'ambience_canyon', 'ambience_academy', 'ambience_highline', 'ambience_lobby'] as const) {
      expect(RECIPES[id].loop).toBe(true);
    }
    expect(RECIPES.rocket_flight.maxVoices).toBe(4);
  });
});

describe('recipes: rendering (every id and variant)', () => {
  for (const id of SFX_IDS) {
    const r = RECIPES[id];
    it(`${id}: finite, peak ≈ −1 dBFS and ≤ 1, exact length, not silent`, () => {
      const sr = recipeSampleRate(id, BANK_SAMPLE_RATE);
      for (let v = 0; v < r.variants; v++) {
        const buf = r.render(sr, new Rng(recipeSeed(id, v)), v);
        expect(buf.length).toBe(recipeLength(id, BANK_SAMPLE_RATE));
        expect(isFiniteBuffer(buf)).toBe(true);
        const p = peak(buf);
        expect(p).toBeLessThanOrEqual(1);
        expect(p).toBeGreaterThan(TARGET * 0.98);
        expect(p).toBeLessThan(TARGET * 1.02);
        expect(rms(buf)).toBeGreaterThan(0.004);
      }
    });
  }

  it('is deterministic for the same seed and differs between variants', () => {
    for (const id of ['pulse_fire', 'impact_metal', 'footstep_metal', 'explosion'] as const) {
      const a = renderVariant(id, 0);
      const b = renderVariant(id, 0);
      const c = renderVariant(id, 1);
      expect(Array.from(a)).toEqual(Array.from(b));
      expect(Array.from(a)).not.toEqual(Array.from(c));
    }
  });

  it('non-loop sounds end at silence (no click)', () => {
    for (const id of SFX_IDS) {
      if (RECIPES[id].loop) continue;
      const buf = renderVariant(id, 0);
      expect(Math.abs(buf[buf.length - 1]!)).toBeLessThan(0.01);
    }
  });

  it('loops are seamless at the seam', () => {
    for (const id of SFX_IDS) {
      if (!RECIPES[id].loop) continue;
      const buf = renderVariant(id, 0);
      // Sample-to-sample step across the seam must not exceed the typical step by much.
      let maxStep = 0;
      for (let i = 1000; i < buf.length - 1; i++) maxStep = Math.max(maxStep, Math.abs(buf[i + 1]! - buf[i]!));
      const seam = Math.abs(buf[0]! - buf[buf.length - 1]!);
      expect(seam).toBeLessThanOrEqual(maxStep * 1.5 + 1e-4);
    }
  });
});

describe('sfxBank', () => {
  it('renders time-sliced; ambience can be deferred and rendered on demand', async () => {
    const bank = new SfxBank();
    let yields = 0;
    let clock = 0;
    await bank.renderAll({
      budgetMs: 1,
      ambience: false,
      now: () => (clock += 0.6), // every other call exceeds the budget
      yielder: async () => { yields++; },
    });
    expect(yields).toBeGreaterThan(3);
    for (const id of SFX_IDS) {
      expect(bank.has(id)).toBe(!id.startsWith('ambience_'));
    }
    const e = bank.renderNow('ambience_lobby');
    expect(e.sampleRate).toBe(16000);
    expect(e.variants[0]!.length).toBe(128000);
    expect(bank.entry('pulse_fire')!.variants.length).toBe(3);
  });
});
