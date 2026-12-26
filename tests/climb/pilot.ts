// Walks the course like a careful player: from one way point to the next, a jump where one is marked, still on pads and the hoist.
import { BotManager } from '../../src/ai/BotManager';
import { NavGraph } from '../../src/ai/navgraph/NavGraph';
import { validateMatchConfig, type MatchConfig } from '../../src/config/match';
import { buildColliders } from '../../src/maps/builders/colliders';
import { highline } from '../../src/maps/highline';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';

/** x, z and what happens there: 'j' jump off, 'p' jump pad, 'l' wait for the lift to stop at the top. */
export type Way = readonly [number, number, ('j' | 'p' | 'l')?];
const START: Way[] = [[7.2, 7], [7.2, -7], [5.6, -6.8], [-6, -6.7]];
const BEAM_B: Way[] = [[-8, -8], [-10, -8], [-22.5, -8], [-24, -6.5]];
const WALK_B: Way[] = [[-7.2, -7], [-7.2, 3.6], [-10, 4], [-22.5, 4], [-24, 0]];
const SLABS: Way[] = [
  [-28, -0.0], [-31, 1], [-32, 6.8], [-34.5, 6.8], [-34.5, -1], [-34.7, -7.8, 'j'], [-34.4, -10.5], [-34, -12.5, 'j'], [-33.9, -15.5], [-33.6, -17.2, 'j'],
  [-33, -20.4], [-33.2, -21.9, 'j'], [-33.3, -25], [-33.3, -26.6, 'j'], [-33.3, -29.4], [-30, -30], [-27.6, -30, 'p'],
];
const HOIST: Way[] = [[4, -14], [7.5, -14, 'l'], [7.7, -11.5], [7.5, -9], [6.1, -8.8]];
const STAIRS: Way[] = [[-7.2, -7], [-7.2, 7.3], [7.3, 7.3], [7.3, -7]];
const OPENINGS: Way[] = [[6.1, -8.8, 'j'], [3.4, -8.8], [2.4, -8.8, 'j'], [-0.4, -8.8], [-1.5, -8.8, 'j'], [-4.2, -8.8], [-5.4, -8.8, 'j'], [-8.5, -8.5]];
const PLANK: Way[] = [[6, -6.7], [-6, -6.7], [-7, -7]];
const BEAM_W: Way[] = [[-9, -7], [-9, 6.5]];
const WALL_W: Way[] = [[-6.6, -6.4], [-6.6, 7]];
const ROOF_E: Way[] = [[-11, 8.5], [-12.6, 10.5], [-12.6, 13.6, 'p'], [-31.5, 16], [-34, 18], [-34, 12.4]];
const BEAM_E: Way[] = [[-28, 11], [-26.6, 9.5], [-9, 9.5], [-7, 4.2]];
const WALK_E: Way[] = [[-28, 7.7], [-17.3, 7.7], [-17.3, 4.3], [-7, 4.3]];
const OVER_SHAFT: Way[] = [[-4.6, 5.3], [-3, 5.2], [-3, -5.3]];
const AROUND: Way[] = [[-5.4, 4.2], [-5.4, -5.4]];
const TOP: Way[] = [[0, -5.6], [0, -7.9, 'p'], [1.5, -2.6], [1.5, 1.8], [0, 2.6], [0, 23]];

export const FAST: readonly Way[] = [...START, ...BEAM_B, ...SLABS, ...HOIST, ...OPENINGS, ...BEAM_W, ...ROOF_E, ...BEAM_E, ...OVER_SHAFT, ...TOP];
export const BROAD: readonly Way[] = [...START, ...WALK_B, ...SLABS, ...STAIRS, ...PLANK, ...WALL_W, ...ROOF_E, ...WALK_E, ...AROUND, ...TOP];

const NEAR = 0.4;

export class Pilot {
  readonly world: World;
  readonly events: GameEvent[] = [];
  at = 0;
  private seen = 0;
  private flying = false;

  readonly way: Way[];

  readonly bots: BotManager | null = null;

  /** Alone on the tower unless `config.enemies` says otherwise; `guards`: bots that take the posts on the roofs. */
  constructor(way: readonly Way[], config: Partial<MatchConfig> = {}, kind: 'player' | 'bot' = 'player', guards = 0) {
    this.way = [...way];
    this.world = new World(highline, new CollisionWorld(buildColliders(highline)), validateMatchConfig({ mode: 'climb', seed: 1, enemies: false, ...config }));
    this.world.addActor(kind, 'YOU', 0xffffff);
    if (guards > 0) {
      this.bots = new BotManager(this.world, new NavGraph([], []), 'easy', 1);
      this.bots.addBots(guards);
    }
    this.world.start();
  }

  get me() {
    return this.world.actors[0]!;
  }

  step(): void {
    const { me, world, way } = this, c = me.cmd;
    c.tracked = true;
    c.head.set(0, 1.6, 0);
    c.moveForward = 0;
    c.jumpPressed = false;
    const to = way[this.at];
    if (to !== undefined && !(this.flying && !me.grounded)) {
      this.flying = false;
      const dx = to[0] - me.pos.x, dz = to[1] - me.pos.z, d = Math.hypot(dx, dz);
      const lift = world.climb!.lifts[0]!;
      if (to[2] === 'l' && d < NEAR) {
        if (lift.phase === 'up') this.at++;
      } else if (to[2] !== 'p' && d < NEAR && (me.grounded || to[2] === undefined)) {
        if (to[2] === 'j') c.jumpPressed = true;
        this.at++;
      }
      const go = way[this.at];
      if (go !== undefined && !(go[2] === 'l' && Math.hypot(go[0] - me.pos.x, go[1] - me.pos.z) < NEAR)) {
        c.moveForward = 1;
        c.moveYaw = Math.atan2(-(go[0] - me.pos.x), -(go[1] - me.pos.z)) - me.rigYaw;
      }
    }
    this.bots?.update();
    world.step();
    const from = this.events.length;
    world.drainEvents(this.events);
    this.bots?.onEvents(this.events.slice(from));
    for (; this.seen < this.events.length; this.seen++) {
      if (this.events[this.seen]!.type !== 'jumpPad') continue;
      this.flying = true;
      this.at++;
    }
  }

  /** Until the run ends or `seconds` are over. */
  run(seconds = 400): this {
    for (let i = 0; i < seconds * 60 && this.world.match.phase !== 'ended'; i++) this.step();
    return this;
  }
}
