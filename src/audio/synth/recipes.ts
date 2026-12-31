// SFX recipes (ARCHITECTURE §10.2 / §10.3): every sound is synthesised from scratch with `dsp.ts`, deterministic for a
// given (id, variant) seed. Rendered once at boot by `sfxBank.ts`; peak-normalised to −1 dBFS, level balance lives in
// the per-recipe `gain` (applied at play time).
import type { Rng } from '../../core/rng';
import {
  addNoise, alloc, adsr, applyEnv, biquad, biquadFn, biquadSweep, echo, envAD, envExp, expSweep, lfo, lowpass1, mapCurve, mixInto, osc,
  pinkNoise, reverb, samples, smoothRandom, whiteNoise,
} from './dsp';
import * as academy from './academy';
import * as arena from './arena';
import * as caldera from './caldera';
import * as canyon from './canyon';
import * as meridian from './meridian';
import * as highline from './highline';
import * as hit from './impacts';
import { addShaped, bell, finish, jitter, loopOf, noiseBP, noiseHP, ping, renderWith } from './parts';
import * as gun from './weapons';

export type SfxId =
  // weapons
  | 'pulse_fire' | 'shotgun_fire' | 'shotgun_pump' | 'plasma_fire' | 'plasma_impact'
  | 'rocket_fire' | 'rocket_flight' | 'explosion' | 'explosion_near' | 'explosion_far' | 'rail_fire' | 'rail_charge' | 'rail_ready'
  // impacts and weapon handling
  | 'impact_metal' | 'impact_ceramic' | 'impact_stone' | 'impact_wood' | 'impact_energy' | 'impact_armor' | 'ricochet' | 'weapon_switch' | 'weapon_raise' | 'dry_fire' | 'reload_start' | 'reload_end'
  // movement
  | 'footstep_metal' | 'footstep_grate' | 'footstep_concrete' | 'footstep_ceramic' | 'footstep_wood' | 'jump' | 'land' | 'land_grate' | 'land_stone' | 'jumppad'
  // pickups
  | 'pickup_health' | 'pickup_mega' | 'pickup_armor' | 'pickup_shard' | 'pickup_weapon' | 'pickup_ammo' | 'item_respawn'
  // player feedback
  | 'hit_marker' | 'hit_armor' | 'kill_confirm' | 'hurt' | 'hurt_armor' | 'death_bot' | 'death_lava' | 'respawn'
  // ui and match
  | 'ui_hover' | 'ui_click' | 'ui_back' | 'countdown_beep' | 'match_start' | 'match_end'
  // ambience loops
  | 'ambience_foundry' | 'ambience_reactor' | 'ambience_spire' | 'ambience_temple' | 'ambience_district' | 'ambience_archive' | 'ambience_caravan' | 'ambience_caldera' | 'ambience_meridian' | 'ambience_canyon' | 'ambience_academy' | 'ambience_highline' | 'ambience_lobby'
  // machines and events of the arenas (src/audio/arenaSounds.ts)
  | 'arena_furnace' | 'arena_slag' | 'arena_fan' | 'arena_coolant' | 'arena_core' | 'arena_transformer' | 'arena_coil' | 'arena_beam'
  | 'arena_lavafall' | 'arena_pump' | 'arena_clockwork' | 'arena_ice' | 'arena_rapids' | 'arena_waterfall' | 'arena_cry' | 'arena_rockfall'
  | 'arena_cauldron' | 'arena_hearth' | 'arena_owl' | 'arena_towerbell' | 'arena_charm'
  // the climb (synth/highline.ts)
  | 'checkpoint' | 'balloon_pop' | 'hoist_run'
  | 'arena_press' | 'arena_groan' | 'arena_steam' | 'arena_arc' | 'arena_relay' | 'arena_surge';

export interface Recipe {
  /** Rendered length in seconds (exact: `samples(sampleRate, duration)` samples). */
  readonly duration: number;
  /** Number of rendered variants (`render(sr, rng, 0..variants-1)`). */
  readonly variants: number;
  render(sr: number, rng: Rng, variant: number): Float32Array;
  /** Seamless loop (render already crossfaded). */
  readonly loop?: boolean;
  /** Render at this rate instead of the bank's (low-frequency ambience); WebAudio resamples on playback. */
  readonly sampleRate?: number;
  /** Linear level trim applied at play time (default 1). Loudness balance between sounds. */
  readonly gain?: number;
  /** Default voice priority (ARCHITECTURE §10.1). */
  readonly priority?: number;
  /** Panner refDistance in metres (default 2): larger = carries further. */
  readonly ref?: number;
  /** Max simultaneously playing voices of this id (default: no extra limit). */
  readonly maxVoices?: number;
}

// ---------------------------------------------------------------------------------------------------------------
// Weapon handling

function ricochet(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.15);
  const dur = 0.45;
  const out = renderWith(dur, sr, (o, n) => {
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 4200 * j, 900 * j, 0.35, 7);
    addNoise(o, sr, s, (t) => 1.0 * envAD(t, 0.002, 0.11));
    osc(o, sr, 'sine', (t) => expSweep(t, 3600 * j, 780 * j, 0.32) * (1 + 0.012 * Math.sin(t * 70)), (t) => 0.5 * envAD(t, 0.003, 0.1));
    addNoise(o, sr, noiseHP(Math.ceil(0.01 * sr) + 2, rng, sr, 3500), (t) => 0.6 * envExp(t, 0.002), 0, 0.01);
  });
  return finish(out, sr, 12);
}

function weaponSwitch(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.17, sr, (o, n) => {
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 1200, 3200, 0.12, 2.0);
    addNoise(o, sr, s, (t) => 0.8 * adsr(t, 0.01, 0.05, 0.4, 0.06, 0.1));
    addNoise(o, sr, noiseHP(Math.ceil(0.012 * sr) + 2, rng, sr, 2500), (t) => 0.7 * envExp(t, 0.003), 0, 0.012);
    osc(o, sr, 'sine', (t) => expSweep(t, 400, 200, 0.05), (t) => 0.4 * envExp(t, 0.03), { dur: 0.1 });
  });
  return finish(out, sr);
}

function weaponRaise(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.22, sr, (o, n) => {
    osc(o, sr, 'sine', (t) => expSweep(t, 210, 85, 0.06), (t) => 0.7 * envAD(t, 0.001, 0.05), { dur: 0.2 });
    addNoise(o, sr, noiseBP(Math.ceil(0.06 * sr) + 2, rng, sr, 1300, 2.0), (t) => 1.1 * envExp(t, 0.01), 0, 0.06);
    addNoise(o, sr, noiseHP(Math.ceil(0.01 * sr) + 2, rng, sr, 3000), (t) => 0.5 * envExp(t, 0.002), 0.012, 0.01);
    ping(o, sr, 900, 0.03, 0.2, 0.01, [1, 2.76]);
  });
  return finish(out, sr);
}

function dryFire(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.13, sr, (o, n) => {
    addNoise(o, sr, noiseHP(Math.ceil(0.012 * sr) + 2, rng, sr, 2000), (t) => 0.9 * envExp(t, 0.002), 0, 0.012);
    osc(o, sr, 'sine', 640, (t) => 0.6 * envExp(t, 0.012), { dur: 0.06 });
    addNoise(o, sr, noiseBP(Math.ceil(0.04 * sr) + 2, rng, sr, 1600, 3.0), (t) => 0.5 * envExp(t, 0.006), 0.045, 0.04);
  });
  return finish(out, sr);
}

function reloadStart(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.32, sr, (o, n) => {
    addNoise(o, sr, noiseHP(Math.ceil(0.015 * sr) + 2, rng, sr, 2500), (t) => 0.8 * envExp(t, 0.003), 0, 0.015);
    osc(o, sr, 'sine', (t) => expSweep(t, 300, 150, 0.04), (t) => 0.7 * envExp(t, 0.025), { dur: 0.1 });
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 1800, 700, 0.15, 3.0);
    addNoise(o, sr, s, (t) => 0.55 * envAD(t, 0.01, 0.05), 0.1, 0.18);
    ping(o, sr, 1300, 0.03, 0.25, 0.1, [1, 2.76]);
  });
  return finish(out, sr);
}

function reloadEnd(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.34, sr, (o, n) => {
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 700, 1900, 0.12, 3.0);
    addNoise(o, sr, s, (t) => 0.5 * envAD(t, 0.01, 0.04), 0, 0.14);
    osc(o, sr, 'sine', (t) => expSweep(t, 240, 90, 0.05), (t) => 1.2 * envExp(t, 0.04), { start: 0.12, dur: 0.2 }); // mag seat clunk
    addNoise(o, sr, noiseBP(Math.ceil(0.06 * sr) + 2, rng, sr, 1200, 2.0), (t) => 0.9 * envExp(t, 0.01), 0.12, 0.06);
    addNoise(o, sr, noiseHP(Math.ceil(0.01 * sr) + 2, rng, sr, 3000), (t) => 0.8 * envExp(t, 0.002), 0.2, 0.01); // bolt click
    ping(o, sr, 1500, 0.035, 0.3, 0.2, [1, 2.76]);
  });
  return finish(out, sr);
}

// ---------------------------------------------------------------------------------------------------------------
// Movement

function jump(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.28, sr, (o, n) => {
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 380, 1100, 0.2, 1.1);
    addNoise(o, sr, s, (t) => 0.9 * adsr(t, 0.02, 0.06, 0.5, 0.12, 0.12));
    osc(o, sr, 'sine', (t) => expSweep(t, 150, 300, 0.12), (t) => 0.7 * envAD(t, 0.005, 0.07), { dur: 0.25 });
    osc(o, sr, 'sine', (t) => expSweep(t, 90, 60, 0.04), (t) => 0.6 * envExp(t, 0.03), { dur: 0.08 });
  });
  return finish(out, sr);
}

// ---------------------------------------------------------------------------------------------------------------
// Pickups

function itemRespawn(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.6, sr, (o, n) => {
    const fs = [1318.5, 1568, 1975.5, 2637, 3136];
    for (let i = 0; i < fs.length; i++) {
      osc(o, sr, 'sine', (t) => fs[i]! * (1 + 0.5 * envExp(t, 0.02)), (t) => 0.6 * envAD(t, 0.002, 0.07), { start: i * 0.045, dur: 0.35 });
    }
    addNoise(o, sr, noiseHP(Math.ceil(0.5 * sr) + 2, rng, sr, 6000), (t) => 0.18 * adsr(t, 0.05, 0.1, 0.4, 0.2, 0.25), 0, 0.5);
    echo(o, sr, 0.09, 0.4, 0.4);
    reverb(o, sr, 0.5, 0.25, 0.9);
  });
  return finish(out, sr, 20);
}

// ---------------------------------------------------------------------------------------------------------------
// Player feedback

function respawn(sr: number, rng: Rng): Float32Array {
  const dur = 0.7;
  const out = renderWith(dur, sr, (o, n) => {
    osc(o, sr, 'sine', (t) => expSweep(t, 220, 1760, 0.35), (t) => 0.9 * adsr(t, 0.03, 0.1, 0.6, 0.2, 0.3), { dur: 0.6 });
    osc(o, sr, 'triangle', (t) => expSweep(t, 440, 3520, 0.35), (t) => 0.35 * adsr(t, 0.03, 0.1, 0.5, 0.2, 0.3), { dur: 0.6 });
    bell(o, sr, 1760, 0.32, 0.15, 0.6);
    bell(o, sr, 2637, 0.4, 0.2, 0.45);
    const s = noiseBP(n, rng, sr, 5200, 1.5);
    addNoise(o, sr, s, (t) => 0.2 * adsr(t, 0.05, 0.1, 0.4, 0.2, 0.25));
    reverb(o, sr, 0.5, 0.25, 0.9);
  });
  return finish(out, sr, 25);
}

// ---------------------------------------------------------------------------------------------------------------
// UI and match

function uiHover(sr: number): Float32Array {
  const out = alloc(sr, 0.07);
  osc(out, sr, 'sine', 1760, (t) => 0.8 * envAD(t, 0.002, 0.014), { dur: 0.06 });
  osc(out, sr, 'triangle', 3520, (t) => 0.15 * envExp(t, 0.008), { dur: 0.04 });
  return finish(out, sr, 8);
}

function uiClick(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.12, sr, (o, n) => {
    osc(o, sr, 'sine', 1046.5, (t) => 0.8 * envAD(t, 0.001, 0.02), { dur: 0.08 });
    osc(o, sr, 'sine', 1568, (t) => 0.8 * envAD(t, 0.001, 0.03), { start: 0.03, dur: 0.09 });
    addNoise(o, sr, noiseHP(Math.ceil(0.008 * sr) + 2, rng, sr, 4000), (t) => 0.3 * envExp(t, 0.0015), 0, 0.008);
  });
  return finish(out, sr, 10);
}

function uiBack(sr: number): Float32Array {
  const out = alloc(sr, 0.14);
  osc(out, sr, 'sine', 1174.7, (t) => 0.8 * envAD(t, 0.001, 0.022), { dur: 0.08 });
  osc(out, sr, 'sine', 784, (t) => 0.8 * envAD(t, 0.001, 0.035), { start: 0.04, dur: 0.1 });
  return finish(out, sr, 10);
}

function countdownBeep(sr: number): Float32Array {
  const out = alloc(sr, 0.26);
  osc(out, sr, 'sine', 880, (t) => 0.9 * adsr(t, 0.004, 0.03, 0.7, 0.08, 0.14), { dur: 0.25 });
  osc(out, sr, 'square', 880, (t) => 0.18 * adsr(t, 0.004, 0.03, 0.6, 0.08, 0.14), { dur: 0.25 });
  osc(out, sr, 'sine', 1760, (t) => 0.3 * envExp(t, 0.06), { dur: 0.2 });
  biquad(out, 'lowpass', sr, 7000, 0.7);
  return finish(out, sr, 12);
}

function matchStart(sr: number, rng: Rng): Float32Array {
  const out = renderWith(1.0, sr, (o, n) => {
    osc(o, sr, 'saw', (t) => expSweep(t, 110, 880, 0.35), (t) => 0.45 * adsr(t, 0.02, 0.1, 0.8, 0.1, 0.3), { dur: 0.5 });
    osc(o, sr, 'square', (t) => expSweep(t, 111, 887, 0.35), (t) => 0.2 * adsr(t, 0.02, 0.1, 0.8, 0.1, 0.3), { dur: 0.5 });
    const chord = [880, 1108.7, 1318.5, 1760];
    for (let i = 0; i < chord.length; i++) {
      osc(o, sr, 'sine', chord[i]!, (t) => 0.6 * envAD(t, 0.003, 0.28), { start: 0.33, dur: 0.65 });
    }
    osc(o, sr, 'sine', (t) => expSweep(t, 120, 45, 0.3), (t) => 1.2 * envAD(t, 0.002, 0.14), { start: 0.33, dur: 0.5 });
    addNoise(o, sr, noiseHP(Math.ceil(0.3 * sr) + 2, rng, sr, 3500), (t) => 0.45 * envExp(t, 0.05), 0.33, 0.3);
    reverb(o, sr, 0.7, 0.25, 1.0);
  });
  return finish(out, sr, 35);
}

function matchEnd(sr: number, rng: Rng): Float32Array {
  const out = renderWith(1.6, sr, (o, n) => {
    // descending minor stack + low sweep + whoosh
    const notes = [880, 659.25, 523.25, 440];
    for (let i = 0; i < notes.length; i++) bell(o, sr, notes[i]!, i * 0.16, 0.3, 0.7);
    const pad = alloc(sr, 1.6);
    for (const f of [110, 130.8, 164.8]) osc(pad, sr, 'saw', f, 0.3);
    biquadSweep(pad, 'lowpass', sr, 1800, 200, 1.5, 0.8);
    applyEnv(pad, sr, (t) => adsr(t, 0.03, 0.2, 0.6, 0.7, 0.8), 0.1);
    mixInto(o, pad, 0.55);
    osc(o, sr, 'sine', (t) => expSweep(t, 90, 36, 1.0), (t) => 1.0 * envAD(t, 0.01, 0.4), { start: 0.1, dur: 1.2 });
    const w = whiteNoise(n, rng);
    biquadSweep(w, 'bandpass', sr, 4000, 300, 1.2, 0.8);
    addNoise(o, sr, w, (t) => 0.25 * adsr(t, 0.05, 0.3, 0.3, 0.5, 0.6));
    reverb(o, sr, 1.2, 0.35, 1.3);
  });
  return finish(out, sr, 60);
}

// ---------------------------------------------------------------------------------------------------------------
// Ambience loops. Rendered at 22.05 kHz, 10 s + crossfade tail. Periodic tonal components sit on integer cycle counts
// per loop; noise and events are blended by makeLoop.

const AMB_SR = 16000;
const AMB_LOOP = 8;
const AMB_XF = 1.2;

const ambienceFrame = (sr: number, build: (buf: Float32Array, n: number) => void): Float32Array => loopOf(sr, AMB_LOOP, AMB_XF, build);

function ambienceTemple(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // low turbines: blade passing on integer cycles per loop, two machines beating slowly against each other
    osc(o, sr, 'sine', 45, lfo(n, sr, 0.25, 0.42, 0.12));
    osc(o, sr, 'triangle', 67.5, lfo(n, sr, 0.375, 0.2, 0.08, 1.1));
    osc(o, sr, 'sine', 67.75, 0.13);
    osc(o, sr, 'sine', 135, 0.07);
    const body = pinkNoise(n, rng);
    biquad(body, 'lowpass', sr, 210, 0.9);
    addShaped(o, body, 1.5, lfo(n, sr, 1.5, 0.65, 0.35)); // the big rotor passes 12 times per loop
    // wind drawn through the tall corridors: two bands that answer each other
    const gust = smoothRandom(n, sr, 0.28, rng);
    const pull = smoothRandom(n, sr, 0.2, rng);
    const low = pinkNoise(n, rng);
    biquadFn(low, 'bandpass', sr, (t) => 380 * Math.pow(2, 0.9 * pull[Math.min(n - 1, Math.round(t * sr))]!), 0.9);
    addShaped(o, low, 1.9, mapCurve(gust, 0.5, 0.45));
    const high = pinkNoise(n, rng);
    biquadFn(high, 'bandpass', sr, (t) => 1500 * Math.pow(2, 0.7 * pull[(Math.round(t * sr) + (n >> 1)) % n]!), 1.4);
    addShaped(o, high, 0.55, mapCurve(gust, 0.4, 0.4, Math.round(n / 2)));
    // stone slits sounding like stopped pipes, only on the swell
    for (const [hz, rate, gain, phase] of [[196, 0.25, 0.06, 0.4], [294, 0.375, 0.035, 2.1], [440, 0.125, 0.02, 4]] as const) {
      const swell = lfo(n, sr, rate, 0.5, 0.5, phase);
      for (let i = 0; i < n; i++) swell[i] = gain * swell[i]! * swell[i]!;
      osc(o, sr, 'sine', hz, swell);
    }
    // a far bronze bell, stirred twice per loop
    for (const [st, k] of [[2.1, 0.05], [5.9, 0.035]] as const) ping(o, sr, 233, 1.1, k, st, [1, 2.4, 3.9]);
    biquad(o, 'lowpass', sr, 4800, 0.7);
  });
}

function ambienceDistrict(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // far traffic: a low bed with three slow passes, each louder and brighter in its middle
    const bed = pinkNoise(n, rng);
    biquad(bed, 'lowpass', sr, 260, 0.7);
    addShaped(o, bed, 1.5, lfo(n, sr, 0.25, 0.7, 0.2));
    for (const [rate, phase, hz] of [[0.125, 0.6, 420], [0.125, 3.4, 620], [0.25, 5.1, 330]] as const) {
      const pass = pinkNoise(n, rng);
      biquad(pass, 'bandpass', sr, hz, 0.8);
      const swell = lfo(n, sr, rate, 0.5, 0.5, phase);
      for (let i = 0; i < n; i++) swell[i] = swell[i]! ** 4;
      addShaped(o, pass, 1.5, swell);
    }
    // wet air between the houses
    const air = noiseHP(n, rng, sr, 2600);
    lowpass1(air, sr, 5200);
    addShaped(o, air, 0.07, mapCurve(smoothRandom(n, sr, 0.25, rng), 0.7, 0.3));
    // neon transformers: mains hum with its harmonics, one tube flutters softly
    osc(o, sr, 'sine', 100, 0.1);
    osc(o, sr, 'sine', 200, 0.075);
    osc(o, sr, 'triangle', 400, lfo(n, sr, 0.5, 0.022, 0.012));
    osc(o, sr, 'sine', 700, lfo(n, sr, 6.25, 0.008, 0.006, 1));
    // drops from gutters and fire escapes onto sheet metal and puddles, kept clear of the loop seam
    for (let i = 0; i < 26; i++) {
      const at = 0.15 + rng.float() * (AMB_LOOP - 0.6), hz = 900 + rng.float() * 2100;
      ping(o, sr, hz, 0.05 + rng.float() * 0.09, 0.03 + rng.float() * 0.06, at, [1, 1.52]);
    }
    biquad(o, 'lowpass', sr, 5600, 0.7);
  });
}

function ambienceArchive(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // the weight of the water: a muffled bed that swells like a slow breath, two beating lows underneath
    const deep = pinkNoise(n, rng);
    biquad(deep, 'lowpass', sr, 150, 0.8);
    addShaped(o, deep, 2.3, lfo(n, sr, 0.125, 0.7, 0.3));
    osc(o, sr, 'sine', 48, lfo(n, sr, 0.25, 0.3, 0.1));
    osc(o, sr, 'sine', 48.25, 0.12);
    osc(o, sr, 'sine', 72, lfo(n, sr, 0.125, 0.1, 0.05, 2));
    // current along the dome
    const drift = smoothRandom(n, sr, 0.2, rng);
    const flow = pinkNoise(n, rng);
    biquadFn(flow, 'bandpass', sr, (t) => 300 * Math.pow(2, 0.8 * drift[Math.min(n - 1, Math.round(t * sr))]!), 1);
    addShaped(o, flow, 1.0, mapCurve(drift, 0.45, 0.35));
    // ribs that creak: a rough, slowly bending tone with loose partials, twice per loop
    for (const [st, hz, len, k] of [[1.3, 92, 1.5, 0.3], [5.1, 71, 1.9, 0.26]] as const) {
      const creak = alloc(sr, len);
      const shape = (t: number): number => Math.sin((Math.PI * t) / len) ** 2;
      const bend = (t: number): number => hz * (1 + 0.18 * Math.sin(t * 2.3) + 0.05 * Math.sin(t * 17));
      osc(creak, sr, 'saw', bend, (t) => 0.32 * shape(t) * (0.55 + 0.45 * Math.sin(t * 2 * Math.PI * 23)));
      osc(creak, sr, 'sine', (t) => bend(t) * 3.7, (t) => 0.14 * shape(t));
      biquad(creak, 'bandpass', sr, 420, 1.1);
      echo(creak, sr, 0.27, 0.4, 0.4);
      mixInto(o, creak, k * 2.2, Math.round(st * sr));
    }
    // a call far outside, more felt than heard
    const call = alloc(sr, 2.2);
    osc(call, sr, 'sine', (t) => 155 + 60 * Math.sin((Math.PI * t) / 2.2), (t) => 0.35 * Math.sin((Math.PI * t) / 2.2) ** 2);
    echo(call, sr, 0.35, 0.45, 0.5);
    mixInto(o, call, 0.17, Math.round(3.1 * sr));
    // single drops into the reading room, each with the hall behind it
    for (const [st, hz] of [[0.6, 1150], [2.5, 1480], [4.4, 980], [6.7, 1310], [7.05, 1720]] as const) {
      const drop = alloc(sr, 0.7);
      osc(drop, sr, 'sine', (t) => hz * (1 + 0.5 * Math.min(1, t / 0.05)), (t) => 0.5 * envAD(t, 0.002, 0.05));
      echo(drop, sr, 0.16, 0.42, 0.55);
      mixInto(o, drop, 0.2, Math.round(st * sr));
    }
    biquad(o, 'lowpass', sr, 3600, 0.7);
  });
}

function ambienceCaravan(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // dry evening wind in the canyon: a broad bed, and gusts that sweep up and down over the rock
    const bed = pinkNoise(n, rng);
    biquad(bed, 'lowpass', sr, 320, 0.7);
    addShaped(o, bed, 1.3, lfo(n, sr, 0.25, 0.6, 0.25, 0.7));
    const gust = smoothRandom(n, sr, 0.24, rng);
    const wind = pinkNoise(n, rng);
    biquadFn(wind, 'bandpass', sr, (t) => 520 * Math.pow(2, 1.1 * gust[Math.min(n - 1, Math.round(t * sr))]!), 1.5);
    addShaped(o, wind, 2.1, mapCurve(gust, 0.45, 0.45));
    // sand hissing along the hull, only on the gusts
    const sand = noiseHP(n, rng, sr, 3000);
    const hiss = mapCurve(gust, 0.35, 0.45);
    for (let i = 0; i < n; i++) hiss[i] = hiss[i]! * hiss[i]!;
    addShaped(o, sand, 0.09, hiss);
    // the main engine still idles far below: two lows that beat with its light
    osc(o, sr, 'sine', 55, lfo(n, sr, 0.5, 0.16, 0.1));
    osc(o, sr, 'sine', 55.5, 0.09);
    // hot metal that cools: short dry ticks in small groups, some of them ring through the hull
    for (const at of [0.7, 1.9, 3.6, 4.5, 6.2, 7.1]) {
      const knocks = 2 + rng.int(4);
      for (let k = 0; k < knocks; k++) {
        const hz = 1300 + rng.float() * 1900;
        ping(o, sr, hz, 0.02 + rng.float() * 0.03, 0.08 + rng.float() * 0.09, at + k * (0.05 + rng.float() * 0.09), [1, 2.76]);
      }
    }
    // one long groan of the broken spine
    const groan = alloc(sr, 1.6);
    const swell = (t: number): number => Math.sin((Math.PI * t) / 1.6) ** 2;
    osc(groan, sr, 'saw', (t) => 118 * (1 - 0.16 * t + 0.03 * Math.sin(t * 21)), (t) => 0.4 * swell(t) * (0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 17)));
    biquad(groan, 'bandpass', sr, 620, 1.6);
    echo(groan, sr, 0.23, 0.4, 0.45);
    mixInto(o, groan, 0.5, Math.round(5 * sr));
    // bells of a caravan far away, uneven like the step of animals
    for (const [at, hz, k] of [[0.9, 784, 0.05], [1.32, 659, 0.035], [2.1, 784, 0.04], [2.47, 988, 0.025], [3.95, 659, 0.045], [4.3, 784, 0.03], [6.55, 988, 0.03], [6.9, 659, 0.028]] as const) {
      ping(o, sr, hz, 0.55, k, at, [1, 2.74, 5.4]);
    }
    biquad(o, 'lowpass', sr, 5000, 0.7);
  });
}
function ambienceLobby(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // calm hall hum: detuned sines with slow tremolo + soft filtered air
    const f = [110, 165, 220, 330];
    for (let i = 0; i < f.length; i++) {
      const hz = 0.25 + i * 0.125; // 2..5 cycles per loop
      const k = 0.35 / (1 + i * 0.5);
      const trem = lfo(n, sr, hz, k * 0.7, k * 0.3, i);
      osc(o, sr, 'sine', f[i]!, trem);
      if (i < 2) osc(o, sr, 'sine', f[i]! + 0.25, trem); // slow beating partner
    }
    const air = pinkNoise(n, rng);
    biquad(air, 'bandpass', sr, 900, 0.5);
    addShaped(o, air, 0.7, mapCurve(smoothRandom(n, sr, 0.2, rng), 0.6, 0.4));
    for (const [st, fr] of [[1.4, 1318.5], [4.2, 1568], [6.5, 1174.7]] as const) {
      const sp = alloc(sr, 1.8);
      osc(sp, sr, 'sine', fr, (t) => 0.4 * envAD(t, 0.01, 0.25));
      echo(sp, sr, 0.3, 0.4, 0.5);
      mixInto(o, sp, 0.18, Math.round(st * sr));
    }
    biquad(o, 'lowpass', sr, 5000, 0.7);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Table

type Render = Recipe['render'];
function bed(render: Render, gain: number): Recipe {
  return { duration: AMB_LOOP, variants: 1, render, loop: true, sampleRate: AMB_SR, gain };
}
/** Placed loop of an arena. Below every other priority: a machine never costs a fighter a voice. */
function machine(render: Render, gain: number): Recipe {
  return { duration: arena.MACHINE_S, variants: 1, render, loop: true, sampleRate: arena.ARENA_SR, gain, priority: 8, ref: 3, maxVoices: 2 };
}
function event(render: Render, duration: number, gain: number): Recipe {
  return { duration, variants: 2, render, sampleRate: arena.ARENA_SR, gain, priority: 8, ref: 5, maxVoices: 1 };
}

/** `priority` decides who gets a voice, `gain` how loud it is. Both follow the tiers in src/audio/mix.ts. */
export const RECIPES: Readonly<Record<SfxId, Recipe>> = {
  pulse_fire: { duration: 0.2, variants: 3, render: gun.pulseFire, gain: 0.63, priority: 70, ref: 2.5, maxVoices: 8 },
  shotgun_fire: { duration: 0.82, variants: 2, render: gun.shotgunFire, gain: 0.6, priority: 75, ref: 4, maxVoices: 4 },
  shotgun_pump: { duration: 0.42, variants: 1, render: gun.shotgunPump, gain: 0.94, priority: 60, ref: 2, maxVoices: 3 },
  plasma_fire: { duration: 0.3, variants: 2, render: gun.plasmaFire, gain: 0.71, priority: 70, ref: 2.5, maxVoices: 8 },
  plasma_impact: { duration: 0.32, variants: 1, render: gun.plasmaImpact, gain: 0.48, priority: 50, ref: 2.5, maxVoices: 4 },
  rocket_fire: { duration: 0.95, variants: 2, render: gun.rocketFire, gain: 0.76, priority: 76, ref: 4, maxVoices: 4 },
  rocket_flight: { duration: 0.6, variants: 1, render: gun.rocketFlight, loop: true, gain: 0.46, priority: 72, ref: 3, maxVoices: 4 },
  explosion: { duration: 1.5, variants: 2, render: gun.explosion, gain: 0.73, priority: 80, ref: 6, maxVoices: 4 },
  explosion_near: { duration: 1.6, variants: 1, render: gun.explosionNear, gain: 0.79, priority: 80, ref: 6, maxVoices: 4 },
  explosion_far: { duration: 1.7, variants: 1, render: gun.explosionFar, gain: 0.78, priority: 80, ref: 6, maxVoices: 4 },
  rail_fire: { duration: 0.8, variants: 2, render: gun.railFire, gain: 1.12, priority: 76, ref: 4, maxVoices: 3 },
  rail_charge: { duration: gun.RAIL_CHARGE_S, variants: 1, render: gun.railCharge, gain: 0.24, priority: 60, ref: 2, maxVoices: 1 },
  rail_ready: { duration: 0.24, variants: 1, render: gun.railReady, gain: 0.54, priority: 60, ref: 2, maxVoices: 2 },
  impact_metal: { duration: 0.24, variants: 3, render: hit.impactMetal, gain: 0.32, priority: 40, ref: 1.5, maxVoices: 6 },
  impact_ceramic: { duration: 0.17, variants: 3, render: hit.impactCeramic, gain: 0.46, priority: 40, ref: 1.5, maxVoices: 6 },
  impact_stone: { duration: 0.2, variants: 2, render: hit.impactStone, gain: 0.4, priority: 40, ref: 1.5, maxVoices: 6 },
  impact_wood: { duration: 0.18, variants: 2, render: hit.impactWood, gain: 0.5, priority: 40, ref: 1.5, maxVoices: 6 },
  impact_energy: { duration: 0.28, variants: 1, render: hit.impactEnergy, gain: 0.39, priority: 45, ref: 1.5, maxVoices: 4 },
  impact_armor: { duration: 0.2, variants: 2, render: hit.impactArmor, gain: 0.36, priority: 45, ref: 1.5, maxVoices: 4 },
  ricochet: { duration: 0.45, variants: 2, render: ricochet, gain: 0.14, priority: 35, ref: 1.5, maxVoices: 2 },
  weapon_switch: { duration: 0.17, variants: 1, render: weaponSwitch, gain: 0.5, priority: 60, ref: 1.5, maxVoices: 2 },
  weapon_raise: { duration: 0.22, variants: 1, render: weaponRaise, gain: 0.49, priority: 60, ref: 1.5, maxVoices: 2 },
  dry_fire: { duration: 0.13, variants: 1, render: dryFire, gain: 0.91, priority: 60, ref: 1.5, maxVoices: 2 },
  reload_start: { duration: 0.32, variants: 1, render: reloadStart, gain: 0.75, priority: 50, ref: 1.5, maxVoices: 3 },
  reload_end: { duration: 0.34, variants: 1, render: reloadEnd, gain: 0.47, priority: 50, ref: 1.5, maxVoices: 3 },
  footstep_metal: { duration: 0.24, variants: 4, render: hit.footstepMetal, gain: 0.49, priority: 20, ref: 1.5, maxVoices: 6 },
  footstep_grate: { duration: 0.28, variants: 4, render: hit.footstepGrate, gain: 0.46, priority: 20, ref: 1.5, maxVoices: 6 },
  footstep_concrete: { duration: 0.2, variants: 4, render: hit.footstepConcrete, gain: 0.41, priority: 20, ref: 1.5, maxVoices: 6 },
  footstep_ceramic: { duration: 0.18, variants: 4, render: hit.footstepCeramic, gain: 0.56, priority: 20, ref: 1.5, maxVoices: 6 },
  footstep_wood: { duration: 0.22, variants: 4, render: hit.footstepWood, gain: 0.42, priority: 20, ref: 1.5, maxVoices: 6 },
  jump: { duration: 0.28, variants: 1, render: jump, gain: 0.24, priority: 25, ref: 1.5, maxVoices: 3 },
  land: { duration: 0.34, variants: 1, render: hit.landMetal, gain: 0.56, priority: 35, ref: 1.5, maxVoices: 3 },
  land_grate: { duration: 0.34, variants: 1, render: hit.landGrate, gain: 0.56, priority: 35, ref: 1.5, maxVoices: 3 },
  land_stone: { duration: 0.34, variants: 1, render: hit.landStone, gain: 0.54, priority: 35, ref: 1.5, maxVoices: 3 },
  jumppad: { duration: 0.8, variants: 1, render: hit.jumppad, gain: 0.6, priority: 42, ref: 4, maxVoices: 3 },
  pickup_health: { duration: 0.46, variants: 1, render: hit.pickupHealth, gain: 0.41, priority: 40, ref: 3, maxVoices: 3 },
  pickup_mega: { duration: 1.15, variants: 1, render: hit.pickupMega, gain: 0.59, priority: 50, ref: 6, maxVoices: 2 },
  pickup_armor: { duration: 0.52, variants: 2, render: hit.pickupArmor, gain: 0.57, priority: 40, ref: 3, maxVoices: 3 },
  pickup_shard: { duration: 0.2, variants: 1, render: hit.pickupShard, gain: 0.36, priority: 30, ref: 2, maxVoices: 3 },
  pickup_weapon: { duration: 0.6, variants: 4, render: hit.pickupWeapon, gain: 0.5, priority: 45, ref: 4, maxVoices: 3 },
  pickup_ammo: { duration: 0.28, variants: 5, render: hit.pickupAmmo, gain: 0.42, priority: 30, ref: 3, maxVoices: 3 },
  item_respawn: { duration: 0.6, variants: 1, render: itemRespawn, gain: 0.29, priority: 30, ref: 4, maxVoices: 3 },
  hit_marker: { duration: 0.085, variants: 1, render: hit.hitMarker, gain: 0.63, priority: 90, maxVoices: 2 },
  hit_armor: { duration: 0.11, variants: 1, render: hit.hitArmor, gain: 0.92, priority: 90, maxVoices: 2 },
  kill_confirm: { duration: 0.46, variants: 1, render: hit.killConfirm, gain: 0.66, priority: 90, maxVoices: 2 },
  hurt: { duration: 0.32, variants: 2, render: hit.hurt, gain: 0.52, priority: 90, maxVoices: 2 },
  hurt_armor: { duration: 0.32, variants: 2, render: hit.hurtArmor, gain: 0.55, priority: 90, maxVoices: 2 },
  death_bot: { duration: 0.78, variants: 2, render: hit.deathBot, gain: 0.37, priority: 62, ref: 3, maxVoices: 3 },
  death_lava: { duration: caldera.LAVA_DEATH_S, variants: 2, render: caldera.lavaDeath, gain: 0.51, priority: 62, ref: 4, maxVoices: 3 },
  respawn: { duration: 0.7, variants: 1, render: respawn, gain: 0.44, priority: 48, ref: 4, maxVoices: 3 },
  ui_hover: { duration: 0.07, variants: 1, render: uiHover, gain: 0.35, priority: 50, maxVoices: 2 },
  ui_click: { duration: 0.12, variants: 1, render: uiClick, gain: 0.5, priority: 50, maxVoices: 2 },
  ui_back: { duration: 0.14, variants: 1, render: uiBack, gain: 0.5, priority: 50, maxVoices: 2 },
  countdown_beep: { duration: 0.26, variants: 1, render: countdownBeep, gain: 0.45, priority: 90, maxVoices: 2 },
  match_start: { duration: 1.0, variants: 1, render: matchStart, gain: 0.7, priority: 90, maxVoices: 1 },
  match_end: { duration: 1.6, variants: 1, render: matchEnd, gain: 0.65, priority: 90, maxVoices: 1 },
  ambience_foundry: bed(arena.bedFoundry, 0.6),
  ambience_reactor: bed(arena.bedReactor, 0.5),
  ambience_spire: bed(arena.bedSpire, 0.5),
  ambience_temple: bed(ambienceTemple, 0.45),
  ambience_district: bed(ambienceDistrict, 0.45),
  ambience_archive: bed(ambienceArchive, 0.5),
  ambience_caravan: bed(ambienceCaravan, 0.5),
  ambience_caldera: bed(caldera.bedCaldera, 0.5),
  ambience_meridian: bed(meridian.bedMeridian, 0.5),
  ambience_canyon: bed(canyon.bedCanyon, 0.5),
  ambience_academy: bed(academy.bedAcademy, 0.5),
  ambience_highline: bed(highline.bedHighline, 0.5),
  ambience_lobby: bed(ambienceLobby, 0.55),
  arena_furnace: machine(arena.furnace, 0.4),
  arena_slag: machine(arena.slag, 0.4),
  arena_fan: machine(arena.fan, 0.37),
  arena_coolant: machine(arena.coolant, 0.42),
  arena_core: machine(arena.core, 0.35),
  arena_transformer: machine(arena.transformer, 0.3),
  arena_coil: machine(arena.coil, 0.24),
  arena_beam: machine(arena.beam, 0.37),
  arena_lavafall: machine(caldera.lavaFall, 0.42),
  arena_pump: machine(caldera.pump, 0.48),
  arena_clockwork: machine(meridian.clockwork, 0.5),
  arena_rapids: machine(canyon.rapids, 0.37),
  arena_waterfall: machine(canyon.waterfall, 0.34),
  arena_cauldron: machine(academy.cauldron, 0.35),
  arena_hearth: machine(academy.hearth, 0.72),
  checkpoint: { duration: 0.75, variants: 1, render: highline.checkpointChime, gain: 0.415, priority: 90, maxVoices: 2 },
  balloon_pop: { duration: 0.34, variants: 2, render: highline.balloonPop, gain: 0.95, priority: 50, ref: 14, maxVoices: 3 },
  hoist_run: { duration: highline.HOIST_S, variants: 1, render: highline.hoistRun, sampleRate: arena.ARENA_SR, gain: 0.366, priority: 40, ref: 5, maxVoices: 2 },
  arena_press: event(arena.press, 2.2, 0.43),
  arena_ice: event(meridian.iceCrack, meridian.ICE_CRACK_S, 0.44),
  arena_cry: event(canyon.cry, canyon.CRY_S, 0.24),
  arena_rockfall: event(canyon.rockfall, canyon.ROCKFALL_S, 0.72),
  arena_owl: event(academy.owl, academy.OWL_S, 0.24),
  arena_towerbell: event(academy.towerBell, academy.TOWER_BELL_S, 0.49),
  arena_charm: event(academy.charm, academy.CHARM_S, 0.33),
  arena_groan: event(arena.groan, 2.6, 0.37),
  arena_steam: event(arena.steam, 1.6, 0.27),
  arena_arc: event(arena.arc, 0.7, 0.8),
  arena_relay: event(arena.relay, 0.9, 0.85),
  arena_surge: event(arena.surge, 2.4, 0.38),
};

export const SFX_IDS: readonly SfxId[] = Object.keys(RECIPES) as SfxId[];

export function isLoopRecipe(id: SfxId): boolean {
  return RECIPES[id].loop === true;
}

/** Sample rate a recipe is rendered at, given the bank's base rate. */
export function recipeSampleRate(id: SfxId, baseSr: number): number {
  return RECIPES[id].sampleRate ?? baseSr;
}

/** Number of samples `render` returns for (id, baseSr). */
export function recipeLength(id: SfxId, baseSr: number): number {
  return samples(recipeSampleRate(id, baseSr), RECIPES[id].duration);
}

/** Deterministic seed for (id, variant). */
export function recipeSeed(id: SfxId, variant: number): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (Math.imul(h ^ (variant + 1), 0x9e3779b1) >>> 0) || 1;
}
