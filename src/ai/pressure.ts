// How many bots shoot at the survivor at the same time (docs/survival). Ten bots that hunt one player would all fire at once;
// here only `limit` of them hold a turn. A turn ends when its bot loses sight of the player or has had it long enough while
// others wait. Whoever has none keeps moving: around the player, into cover, closer (BotBrain, goal 'flank').
import { MAX_ACTORS } from '../config/constants';

export const TURN_TIME = 3.5; // s a bot may shoot while others wait
export const TURN_GRACE = 0.7; // s without the player in sight after which the turn is passed on
export const TURN_REST = 1.5; // s before the same bot gets the next one, unless nobody else wants it
/** Seconds of waiting that a metre of distance is worth: the near ones shoot first, but nobody waits for ever. */
const NEAR_WEIGHT = 0.15;

export class PressureGate {
  private readonly held = new Uint8Array(MAX_ACTORS);
  private readonly wants = new Uint8Array(MAX_ACTORS);
  private readonly dist = new Float64Array(MAX_ACTORS);
  private readonly wantedAt = new Float64Array(MAX_ACTORS).fill(-Infinity); // last time it had the player in sight
  private readonly since = new Float64Array(MAX_ACTORS); // start of the turn, or of the waiting
  private readonly endedAt = new Float64Array(MAX_ACTORS).fill(-Infinity);
  /** Bots holding a turn after the last update. */
  holders = 0;

  /** Per tick and bot, before `update`: does it have the player in its sights, and from how far? */
  report(id: number, engaged: boolean, distance: number, now: number): void {
    if (engaged) {
      if (this.wants[id] === 0 && this.held[id] === 0) this.since[id] = now;
      this.wantedAt[id] = now;
      this.dist[id] = distance;
    }
    this.wants[id] = engaged ? 1 : 0;
  }

  /** `count` actors, at most `limit` turns. */
  update(count: number, limit: number, now: number): void {
    let holders = 0, waiting = 0;
    for (let i = 0; i < count; i++) if (this.held[i] === 0 && this.wants[i] === 1) waiting++;
    for (let i = 0; i < count; i++) {
      if (this.held[i] === 0) continue;
      if (now - this.wantedAt[i]! > TURN_GRACE || holders >= limit || (waiting > 0 && now - this.since[i]! >= TURN_TIME)) this.end(i, now);
      else holders++;
    }
    while (holders < limit) {
      let best = -1, bestScore = -Infinity;
      for (let i = 0; i < count; i++) {
        if (this.held[i] === 1 || this.wants[i] === 0) continue;
        const rested = now - this.endedAt[i]! >= TURN_REST;
        const score = now - this.since[i]! - this.dist[i]! * NEAR_WEIGHT - (rested ? 0 : 1000);
        if (score > bestScore) {
          bestScore = score;
          best = i;
        }
      }
      if (best < 0) break;
      this.held[best] = 1;
      this.since[best] = now;
      holders++;
    }
    this.holders = holders;
  }

  private end(i: number, now: number): void {
    this.held[i] = 0;
    this.since[i] = now;
    this.endedAt[i] = now;
  }

  has(id: number): boolean {
    return this.held[id] === 1;
  }

  /** A bot fell or came back: it starts from scratch. */
  drop(id: number): void {
    this.held[id] = 0;
    this.wants[id] = 0;
    this.wantedAt[id] = -Infinity;
    this.endedAt[id] = -Infinity;
  }
}
