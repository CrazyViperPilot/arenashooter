// Loudness plan (docs/audio-gamefeel/README.md §6). One figure per sound: the loudness (BS.1770) of the loudest 0.1 s of
// its loudest variant at the reference distance, before bus and user volume. The recipe gains are set from this table and tests/audio/mix.test.ts
// measures the rendered sounds against it, so the order below is what the game plays and not only an intention.
import type { SfxId } from './synth/recipes';

/** From most to least important. A lower tier may be louder at your feet, but it never takes a voice from a higher one. */
export type Tier = 'feedback' | 'threat' | 'weapon' | 'event' | 'body' | 'detail' | 'arena';

export const TIER_PRIORITY: Readonly<Record<Tier, readonly [number, number]>> = {
  feedback: [90, 100], // what happens to you and what you achieve: hit, elimination, damage, countdown
  threat: [70, 80], // shots, rockets, explosions
  weapon: [50, 62], // your weapon's mechanism, a fighter going down
  event: [40, 50], // items, pads, spawns, plasma bursts
  body: [20, 35], // steps, jumps, landings (raised to 58 when someone is close, see GameAudio)
  detail: [30, 45], // shots on walls, small items
  arena: [0, 10], // machines and hall events
};

type Entry = readonly [Tier, number];
export const MIX: Readonly<Partial<Record<SfxId, Entry>>> = {
  explosion_near: ['threat', -5.5], explosion: ['threat', -7], explosion_far: ['threat', -9],
  shotgun_fire: ['threat', -10.5], rocket_fire: ['threat', -11.5], rail_fire: ['threat', -10.5], pulse_fire: ['threat', -17], plasma_fire: ['threat', -17.5], rocket_flight: ['threat', -20],
  kill_confirm: ['feedback', -13.5], hurt: ['feedback', -14], hurt_armor: ['feedback', -14.5], hit_marker: ['feedback', -17], hit_armor: ['feedback', -17.5],
  death_bot: ['weapon', -15.5], death_lava: ['weapon', -15.5], shotgun_pump: ['weapon', -18.5], rail_ready: ['weapon', -19], reload_end: ['weapon', -19.5], weapon_raise: ['weapon', -20.5], reload_start: ['weapon', -21.5], rail_charge: ['weapon', -23], dry_fire: ['weapon', -23], weapon_switch: ['weapon', -24.5],
  pickup_mega: ['event', -15], pickup_weapon: ['event', -17.5], pickup_armor: ['event', -18], pickup_health: ['event', -18], jumppad: ['event', -15.5], respawn: ['event', -17], plasma_impact: ['event', -21],
  balloon_pop: ['event', -15], hoist_run: ['event', -22], checkpoint: ['feedback', -17],
  pickup_ammo: ['detail', -20.5], pickup_shard: ['detail', -21.5], item_respawn: ['detail', -20.5], impact_armor: ['detail', -22.5], impact_energy: ['detail', -23], ricochet: ['detail', -24],
  impact_metal: ['detail', -24.5], impact_ceramic: ['detail', -25], impact_stone: ['detail', -24.5], impact_wood: ['detail', -24.5],
  land: ['body', -18.5], land_grate: ['body', -18.5], land_stone: ['body', -18.5], jump: ['body', -24.5],
  footstep_metal: ['body', -21.5], footstep_grate: ['body', -21.5], footstep_concrete: ['body', -21.5], footstep_ceramic: ['body', -21.5], footstep_wood: ['body', -21.5],
  arena_furnace: ['arena', -20], arena_slag: ['arena', -20], arena_fan: ['arena', -20], arena_coolant: ['arena', -20], arena_core: ['arena', -20], arena_transformer: ['arena', -20], arena_coil: ['arena', -20], arena_beam: ['arena', -20], arena_lavafall: ['arena', -20], arena_pump: ['arena', -20], arena_rapids: ['arena', -20], arena_waterfall: ['arena', -20], arena_clockwork: ['arena', -20], arena_cauldron: ['arena', -20], arena_hearth: ['arena', -20],
  arena_press: ['arena', -18], arena_groan: ['arena', -18], arena_steam: ['arena', -18], arena_arc: ['arena', -18], arena_relay: ['arena', -18], arena_surge: ['arena', -18], arena_ice: ['arena', -18], arena_cry: ['arena', -18], arena_owl: ['arena', -18], arena_towerbell: ['arena', -18], arena_charm: ['arena', -18], arena_rockfall: ['arena', -18],
};
