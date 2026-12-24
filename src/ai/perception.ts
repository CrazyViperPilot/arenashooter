// Bot perception (ARCHITECTURE §8.3): budgeted line-of-sight checks, last-seen memory, hearing and "known attacker".
// One record per (observer, target) pair over MAX_ACTORS ids; observers are bots registered by the BotManager.
//
// process(maxChecks) walks all pairs round-robin and re-evaluates every pair whose result is older than the
// observer's refresh interval (1 / thinkHz). Cheap rejections (dead, out of range, outside the field of view) cost no
// ray and are not counted; a check that passes them traces eye → target chest (pos + 1.2), then eye → head if the
// first ray is blocked. At most `maxChecks` checks (one or two rays each) run per call.
// A target that damaged the observer within KNOWN_WINDOW seconds ignores range and field of view (still needs LOS:
// bots never shoot through walls). Memory: last-seen position / velocity / time per pair (forgetting is the brain's
// job via memoryTime). Hearing: the latest heard position per observer.
import { Vector3 } from 'three';
import { MAX_ACTORS } from '../config/constants';
import type { DifficultyProfile } from '../config/difficulty';
import type { ActorId } from '../core/types';
import { createTrace } from '../sim/collision/trace';
import { hostile } from '../sim/survival';
import type { World } from '../sim/World';

export const KNOWN_WINDOW = 2.0; // s: attackers are "known" this long after hitting the observer
export const LOS_CHEST_HEIGHT = 1.2;
export const PROXIMITY_AWARENESS = 2.0; // m: closer than this ignores the field of view (bumping into someone)

export interface SeenRecord {
  time: number; // -Infinity = never seen
  readonly pos: Vector3;
  readonly vel: Vector3;
}

export interface HeardRecord {
  time: number; // -Infinity = nothing heard
  readonly pos: Vector3;
  source: ActorId;
}

const _tr = createTrace();
const _a = new Vector3();
const _b = new Vector3();

export class Perception {
  readonly world: World;
  /** Rays traced by the last process() call / in total (profiling). */
  raysLastTick = 0;
  raysTotal = 0;
  private readonly n = MAX_ACTORS;
  private readonly visible: Uint8Array;
  private readonly checkedAt: Float64Array;
  private readonly damagedAt: Float64Array;
  private readonly seen: SeenRecord[] = [];
  private readonly heard: HeardRecord[] = [];
  private readonly fovCos: Float64Array;
  private readonly range: Float64Array;
  private readonly interval: Float64Array;
  private readonly observers: Int32Array;
  private observerCount = 0;
  private cursor = 0;

  constructor(world: World) {
    this.world = world;
    const nn = this.n * this.n;
    this.visible = new Uint8Array(nn);
    this.checkedAt = new Float64Array(nn).fill(-Infinity);
    this.damagedAt = new Float64Array(nn).fill(-Infinity);
    for (let i = 0; i < nn; i++) this.seen.push({ time: -Infinity, pos: new Vector3(), vel: new Vector3() });
    for (let i = 0; i < this.n; i++) this.heard.push({ time: -Infinity, pos: new Vector3(), source: -1 });
    this.fovCos = new Float64Array(this.n);
    this.range = new Float64Array(this.n);
    this.interval = new Float64Array(this.n).fill(0.1);
    this.observers = new Int32Array(this.n);
  }

  /** Registers a bot as an observer with its profile's field of view, vision range and refresh rate. */
  addObserver(id: ActorId, p: DifficultyProfile): void {
    if (id < 0 || id >= this.n) return;
    let known = false;
    for (let i = 0; i < this.observerCount; i++) if (this.observers[i] === id) known = true;
    if (!known) this.observers[this.observerCount++] = id;
    this.fovCos[id] = Math.cos((p.fovDeg * Math.PI) / 360);
    this.range[id] = p.visionRange;
    this.interval[id] = 1 / Math.max(1, p.thinkHz);
  }

  /** Queues a priority check of the pair (next process() call). */
  request(observer: ActorId, target: ActorId): void {
    if (!this.valid(observer, target)) return;
    this.checkedAt[observer * this.n + target] = -Infinity;
  }

  /** Runs up to `maxChecks` pending line-of-sight checks. Returns the number of rays traced. */
  process(maxChecks: number): number {
    const world = this.world;
    const actors = world.actors;
    const na = Math.min(actors.length, this.n);
    const total = this.observerCount * this.n;
    const now = world.time;
    let checks = 0, rays = 0;
    let k = 0;
    for (; k < total; k++) {
      const slot = (this.cursor + k) % total;
      const o = this.observers[(slot / this.n) | 0]!;
      const t = slot % this.n;
      if (t === o || t >= na || !hostile(world, o, t)) continue;
      const pair = o * this.n + t;
      if (now - this.checkedAt[pair]! < this.interval[o]! - 1e-9) continue;
      const obs = actors[o]!, tgt = actors[t]!;
      if (!obs.alive || !tgt.alive) {
        this.visible[pair] = 0;
        this.checkedAt[pair] = now;
        continue;
      }
      const eye = obs.eyePos;
      const cx = tgt.pos.x, cy = tgt.pos.y + Math.min(LOS_CHEST_HEIGHT, tgt.eyeHeight - 0.3), cz = tgt.pos.z;
      const dx = cx - eye.x, dy = cy - eye.y, dz = cz - eye.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const known = now - this.damagedAt[pair]! <= KNOWN_WINDOW;
      if (!known && dist > this.range[o]!) {
        this.visible[pair] = 0;
        this.checkedAt[pair] = now;
        continue;
      }
      if (!known && dist > PROXIMITY_AWARENESS) {
        const d = obs.aimDir;
        const cos = (d.x * dx + d.y * dy + d.z * dz) / Math.max(dist, 1e-6);
        if (cos < this.fovCos[o]!) {
          this.visible[pair] = 0;
          this.checkedAt[pair] = now;
          continue;
        }
      }
      if (checks >= maxChecks) break;
      checks++;
      _a.copy(eye);
      _b.set(cx, cy, cz);
      world.col.traceRay(_a, _b, _tr);
      rays++;
      let clear = !_tr.startSolid && _tr.fraction >= 1;
      if (!clear) {
        _b.copy(tgt.eyePos);
        world.col.traceRay(_a, _b, _tr);
        rays++;
        clear = !_tr.startSolid && _tr.fraction >= 1;
      }
      this.visible[pair] = clear ? 1 : 0;
      this.checkedAt[pair] = now;
      if (clear) {
        const s = this.seen[pair]!;
        s.time = now;
        s.pos.copy(tgt.pos);
        s.vel.copy(tgt.vel);
      }
    }
    this.cursor = total > 0 ? (this.cursor + k) % total : 0;
    this.raysLastTick = rays;
    this.raysTotal += rays;
    return rays;
  }

  /** Cached visibility (refreshed at the observer's think rate). */
  canSee(observer: ActorId, target: ActorId): boolean {
    if (!this.valid(observer, target)) return false;
    return this.visible[observer * this.n + target] === 1;
  }

  /** Last time / position the observer saw the target, or null if never (record is reused: read it right away). */
  lastSeen(observer: ActorId, target: ActorId): SeenRecord | null {
    if (!this.valid(observer, target)) return null;
    const s = this.seen[observer * this.n + target]!;
    return s.time === -Infinity ? null : s;
  }

  /** A sound at `pos` reached the observer (the caller checks the hearing range). */
  hear(observer: ActorId, pos: Vector3 | readonly [number, number, number], time: number, source: ActorId = -1): void {
    if (observer < 0 || observer >= this.n) return;
    const h = this.heard[observer]!;
    h.time = time;
    if (pos instanceof Vector3) h.pos.copy(pos);
    else h.pos.set(pos[0], pos[1], pos[2]);
    h.source = source;
  }

  /** Latest sound heard by the observer, or null. */
  lastHeard(observer: ActorId): HeardRecord | null {
    if (observer < 0 || observer >= this.n) return null;
    const h = this.heard[observer]!;
    return h.time === -Infinity ? null : h;
  }

  /** `attacker` damaged `victim`: it is known (no FOV / range limit) for KNOWN_WINDOW s; re-check at once. */
  noteDamage(victim: ActorId, attacker: ActorId, time: number): void {
    if (!this.valid(victim, attacker)) return;
    const pair = victim * this.n + attacker;
    this.damagedAt[pair] = time;
    this.checkedAt[pair] = -Infinity;
  }

  /** Seconds since `attacker` last damaged `victim` (Infinity if never). */
  sinceDamage(victim: ActorId, attacker: ActorId, time: number): number {
    if (!this.valid(victim, attacker)) return Infinity;
    return time - this.damagedAt[victim * this.n + attacker]!;
  }

  /** A target died: nobody sees or remembers it any more. */
  forget(target: ActorId): void {
    if (target < 0 || target >= this.n) return;
    for (let o = 0; o < this.n; o++) {
      const pair = o * this.n + target;
      this.visible[pair] = 0;
      this.seen[pair]!.time = -Infinity;
      this.damagedAt[pair] = -Infinity;
    }
  }

  /** An observer (re)spawned: clear what it saw and heard. */
  resetObserver(observer: ActorId): void {
    if (observer < 0 || observer >= this.n) return;
    for (let t = 0; t < this.n; t++) {
      const pair = observer * this.n + t;
      this.visible[pair] = 0;
      this.checkedAt[pair] = -Infinity;
      this.damagedAt[pair] = -Infinity;
      this.seen[pair]!.time = -Infinity;
    }
    this.heard[observer]!.time = -Infinity;
  }

  private valid(o: ActorId, t: ActorId): boolean {
    return o >= 0 && t >= 0 && o < this.n && t < this.n && o !== t;
  }
}
