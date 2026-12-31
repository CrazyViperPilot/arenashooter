// Where the machines of an arena stand and what happens between them. Positions follow the detail builders
// (src/maps/builders/{foundryPlant,reactorSectors,reactorCore,spireStations,spireForge}.ts), so what you hear is what you see.
import type { ThemeId, Vec3T } from '../core/types';
import type { SfxId } from './synth/recipes';

/** A loop with a place. `level` in dB on top of the recipe gain, `range` = metres after which it is switched off. */
export interface Machine { readonly id: SfxId; readonly at: Vec3T; readonly level: number; readonly ref: number; readonly range: number; readonly rate?: number }
/** A single sound at one of several places, `every` = shortest and longest pause in seconds. */
export interface HallEvent { readonly id: SfxId; readonly at: readonly Vec3T[]; readonly level: number; readonly every: readonly [number, number]; readonly rate?: number }
export interface ArenaScene { readonly machines: readonly Machine[]; readonly events: readonly HallEvent[] }

/** Machines that may run at the same time; the loudest ones at the listener win. */
export const MAX_MACHINES = 4;

export const ARENA_SCENES: Partial<Record<ThemeId, ArenaScene>> = {
  foundry: {
    machines: [
      { id: 'arena_furnace', at: [0, 8, -18.5], level: 0, ref: 5, range: 34 }, // smelter over the north catwalk
      { id: 'arena_slag', at: [0, -2, -5.5], level: 0, ref: 2.5, range: 18 }, // channels at both long sides of the pit
      { id: 'arena_slag', at: [0, -2, 5.5], level: 0, ref: 2.5, range: 18, rate: 0.91 },
      { id: 'arena_fan', at: [0, 9, 18.5], level: -1, ref: 4, range: 30 }, // extractors, south wall
      { id: 'arena_coolant', at: [18.5, 8.5, 0], level: -2, ref: 3.5, range: 26 }, // pressure accumulators, east wall
    ],
    events: [
      { id: 'arena_press', at: [[-26, 2, -12], [26, 2, 12], [-14, 2, 26]], level: 0, every: [7, 13] }, // next hall
      { id: 'arena_groan', at: [[-9, 11, -9], [9, 11, 9], [0, 11, 0]], level: -3, every: [15, 28] }, // roof steel
      { id: 'arena_steam', at: [[-18.5, 6, 5], [18.5, 8, -4], [3, 4, -18.5]], level: -3, every: [10, 20] },
    ],
  },
  reactor: {
    machines: [
      { id: 'arena_core', at: [0, 3, 0], level: -3, ref: 6, range: 34 },
      { id: 'arena_coolant', at: [19.5, 9, 0], level: -2, ref: 4, range: 28 }, // cooling sector, east
      { id: 'arena_transformer', at: [-19.5, 8, 0], level: -3, ref: 3.5, range: 26 }, // power sector, west
      { id: 'arena_fan', at: [0, 12, 20], level: -5, ref: 4, range: 26, rate: 1.18 }, // air handling above the lock, south
    ],
    events: [
      { id: 'arena_arc', at: [[-19.5, 9, -5], [-19.5, 9, 5], [0, 14.5, 0]], level: -2, every: [8, 17] },
      { id: 'arena_relay', at: [[-4, 9, -20], [4, 9, -20]], level: -4, every: [9, 20] }, // control sector, north
      { id: 'arena_steam', at: [[19.5, 7, -6], [19.5, 7, 6], [7, -1, 7]], level: -6, every: [13, 26], rate: 1.25 },
    ],
  },
  spire: {
    machines: [
      { id: 'arena_beam', at: [0, 3, 0], level: 1, ref: 6, range: 36 }, // the spindle
      { id: 'arena_coil', at: [16.5, 2.5, 16.5], level: 0, ref: 3.5, range: 20 }, // pylons of the four islands
      { id: 'arena_coil', at: [-16.5, 2.5, 16.5], level: 0, ref: 3.5, range: 20, rate: 0.94 },
      { id: 'arena_coil', at: [-16.5, 2.5, -16.5], level: 0, ref: 3.5, range: 20, rate: 1.06 },
      { id: 'arena_coil', at: [16.5, 2.5, -16.5], level: 0, ref: 3.5, range: 20, rate: 0.89 },
    ],
    events: [
      { id: 'arena_surge', at: [[0, 9, 0], [0, -2, 0]], level: 0, every: [10, 20] },
      { id: 'arena_groan', at: [[-16, -4, 14], [16, -4, -14], [0, -6, 20]], level: -4, every: [17, 32], rate: 0.8 }, // hull under load
      { id: 'arena_arc', at: [[16.5, 3.6, 16.5], [-16.5, 3.6, -16.5], [-16.5, 3.6, 16.5]], level: -6, every: [14, 28], rate: 0.85 },
    ],
  },
  caldera: {
    machines: [
      { id: 'arena_lavafall', at: [4.1, 1.5, 4.1], level: 1, ref: 4.5, range: 32 }, // south-east side of the needle
      { id: 'arena_pump', at: [3.1, 4.8, -14.3], level: -1, ref: 3, range: 20 }, // both pump works of level 2
      { id: 'arena_pump', at: [-3.1, 4.8, 14.3], level: -1, ref: 3, range: 20, rate: 0.92 },
    ],
    events: [
      { id: 'arena_groan', at: [[17, 10, 0], [-17, 10, 0], [0, 14, 10], [0, 14, -10]], level: -4, every: [14, 27], rate: 0.86 }, // decks that cool and stretch
      { id: 'arena_steam', at: [[5, 0, -14.3], [-5, 0, 14.3], [-20, 3, 8], [20, 3, -8]], level: -4, every: [9, 19], rate: 0.8 }, // gas from the shore
    ],
  },
  meridian: {
    machines: [{ id: 'arena_clockwork', at: [0, 9.6, 0], level: 0, ref: 4, range: 24 }], // drive of the telescope, in the dome
    events: [
      { id: 'arena_ice', at: [[12.5, -4, 0], [-12.5, -4, 0], [0, -4.5, 0]], level: 0, every: [11, 22] }, // the crevasse works
      { id: 'arena_groan', at: [[0, 13, 4], [0, 13, -4]], level: -5, every: [18, 33], rate: 1.12 }, // dome in the wind
    ],
  },
  canyon: {
    machines: [
      { id: 'arena_waterfall', at: [-13, 2, -26], level: 2, ref: 7, range: 40 }, // north, where the river comes out of the cliff
      { id: 'arena_rapids', at: [-3.5, -0.8, 0], level: 0, ref: 3, range: 20 }, // on both sides of the ford under the arch
      { id: 'arena_rapids', at: [3.5, -0.8, 0], level: 0, ref: 3, range: 20, rate: 0.93 },
      { id: 'arena_rapids', at: [13, -0.8, 14], level: -3, ref: 3.5, range: 18, rate: 0.86 }, // the river leaves
    ],
    events: [
      { id: 'arena_cry', at: [[17, 26, 0], [-17, 34, 8], [0, 40, -24]], level: -1, every: [14, 30] }, // condors above the canyon
      { id: 'arena_rockfall', at: [[24, 6, -14], [-24, 6, 14], [-6, 5, -27]], level: -2, every: [17, 34] },
    ],
  },
  academy: {
    machines: [
      { id: 'arena_cauldron', at: [2.2, -3.6, 0], level: 0, ref: 3, range: 20 }, // both cauldrons under the well
      { id: 'arena_cauldron', at: [-2.2, -3.6, 0], level: 0, ref: 3, range: 20, rate: 0.88 },
      { id: 'arena_hearth', at: [0, 1.6, -20.6], level: 0, ref: 3.5, range: 22 }, // fireplaces behind the high tables
      { id: 'arena_hearth', at: [0, 1.6, 20.6], level: 0, ref: 3.5, range: 22, rate: 0.93 },
    ],
    events: [
      { id: 'arena_owl', at: [[20, 13, -18], [-20, 13, 18], [0, 17, -26]], level: -1, every: [13, 27] }, // owls on the battlements
      { id: 'arena_towerbell', at: [[-34, 26, -30]], level: -1, every: [38, 62] }, // clock tower across the court
      { id: 'arena_charm', at: [[17, 6, 0], [-17, 6, 0], [0, 12, 0]], level: -2, every: [12, 25] }, // stairs that settle, a spell gone astray
    ],
  },
};
