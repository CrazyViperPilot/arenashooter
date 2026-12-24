// Bot steering (ARCHITECTURE §8.5 "Steering"): path following with the per-link traversal recipes of NavGraph.ts,
// skip-ahead along straight walkable stretches, the ledge-safety probe, and stuck detection. Allocation-free.
//
// Link recipes (NavGraph.ts header): walk → steer to `to`, lost when off the link's line with the straight way to `to`
// barred; drop → wish speed ≤ link.speed, push past the ledge (`action`) along the link once within 0.3 m of `to`
// horizontally while still above it, ledge safety off, lost like a walk link and after a jump pad at `to` threw it; jump →
// wish speed ≤ link.speed, press jump within JUMP_TAKEOFF_RADIUS of `action` or once past it, steer to `to`; pad →
// walk onto the pad centre, then zero input until grounded again (landing at `to`).
import { Vector3 } from 'three';
import { HULL_HALF_WIDTH, HULL_HEIGHT, STEP_HEIGHT } from '../config/constants';
import type { Actor } from '../sim/Actor';
import type { CollisionWorld } from '../sim/collision/CollisionWorld';
import { createTrace } from '../sim/collision/trace';
import type { World } from '../sim/World';
import { JUMP_TAKEOFF_RADIUS, type NavGraph, type NavLink } from './navgraph/NavGraph';

export const LEDGE_PROBE_DIST = 1.0; // §8.5: probe the floor 1.0 m ahead ...
export const LEDGE_PROBE_NEAR = 0.55; // ... and once closer (narrow ledges)
export const LEDGE_PROBE_DEPTH = 3.0; // ... tracing down 3 m: no floor = unsafe (void)
/**
 * Probe depth for voluntary movement (path walking, strafing, hold, jump dodges). Walk links never descend more than
 * STEP_HEIGHT per 0.5 m and real drops are drop links, so anything deeper is an edge. With the 3 m void depth a bot
 * strafing on the spire ramps saw the island 2.7 m below as "floor", stepped off the side and overshot the island.
 */
export const LEDGE_WALK_DEPTH = 1.25;
export const ARRIVE_RADIUS = 0.6;
export const PICKUP_ARRIVE_RADIUS = 0.35;
export const DROP_PUSH_RADIUS = 0.3;
const KEEP_LINK_MAX = 2; // links of a new path that are skipped at most to stay on the current one
const DROP_LINE_RADIUS = 0.25; // m off a drop link's line within which the opening is taken straight
export const OFF_PATH_DISTANCE = 2.5; // farther than this from the current link segment → repath
const CORNER_BLEND_RADIUS = 1.1;
const CORNER_BLEND_MAX = 1.0; // the blend target moves at most this far toward the following node
const ARRIVE_DY = 1.2;
const PAD_LAND_RADIUS = 2.0;
const FINAL_APPROACH_MAX = 3.0; // m: past the last node, walk straight to the final point when it is this close
const SKIP_PROBE_STEP = 0.4; // floor probes along a skip-ahead line (sparser probes cut void corners on the spire)
const SKIP_PROBES_MAX = 40;

const _tr = createTrace();
const _s = new Vector3();
const _e = new Vector3();
const HULL = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH);

/** Height of the first floor on a vertical ray from `top` down to `bottom` at (x, z); `top` inside a solid, NaN without one. */
function floorHeight(col: CollisionWorld, x: number, top: number, z: number, bottom: number): number {
  if (!floorBelow(col, x, top, z, bottom)) return NaN;
  return _tr.startSolid ? top : top - (top - bottom) * _tr.fraction;
}

/** True when a vertical ray from `top` down to `bottom` at (x, z) hits something (or starts inside a solid). */
export function floorBelow(col: CollisionWorld, x: number, top: number, z: number, bottom: number): boolean {
  _s.set(x, top, z);
  _e.set(x, bottom, z);
  col.traceRay(_s, _e, _tr);
  return _tr.startSolid || _tr.fraction < 1;
}

/**
 * Ledge probe: true when walking from `pos` (feet) in the unit horizontal direction (dx, dz) keeps a floor within
 * `depth` below (checked `near` and `dist` m ahead). A wall in that direction counts as safe (it stops the walk).
 */
export function ledgeSafe(
  col: CollisionWorld, pos: Vector3, dx: number, dz: number,
  dist = LEDGE_PROBE_DIST, depth = LEDGE_PROBE_DEPTH, near = LEDGE_PROBE_NEAR,
): boolean {
  const y = pos.y;
  // A wall right ahead stops the walk before any edge.
  _s.set(pos.x, y + 0.3, pos.z);
  _e.set(pos.x + dx * dist, y + 0.3, pos.z + dz * dist);
  col.traceRay(_s, _e, _tr);
  const reach = _tr.startSolid ? 0 : _tr.fraction * dist;
  if (reach >= near - 1e-6 && !floorBelow(col, pos.x + dx * near, y + 0.6, pos.z + dz * near, y - depth)) return false;
  if (reach >= dist - 1e-6 && !floorBelow(col, pos.x + dx * dist, y + 0.6, pos.z + dz * dist, y - depth)) return false;
  return true;
}

/** Output of PathFollower.steer (per tick). */
export interface SteerOut {
  dirX: number; // unit horizontal direction (0, 0 = no movement)
  dirZ: number;
  speed: number; // 0..1 wish magnitude
  jump: boolean; // press jump this tick
  safetyOff: boolean; // current link is a drop / jump / pad: ledge safety must not interfere
  hold: boolean; // pad flight: zero input
  committed: boolean; // drop / jump / pad in progress: combat movement must not override
  done: boolean; // path finished (or none)
  lost: boolean; // far off the path / on another level / off the line and the way barred / bad landing: request a new path
}

export function createSteerOut(): SteerOut {
  return { dirX: 0, dirZ: 0, speed: 0, jump: false, safetyOff: false, hold: false, committed: false, done: true, lost: false };
}

function setDir(out: SteerOut, dx: number, dz: number, speed: number): void {
  const l = Math.hypot(dx, dz);
  if (l < 1e-6) {
    out.dirX = 0;
    out.dirZ = 0;
    out.speed = 0;
    return;
  }
  out.dirX = dx / l;
  out.dirZ = dz / l;
  out.speed = speed;
}

/** Horizontal distance from p to segment a–b. */
export function distToSegmentXZ(p: Vector3, a: Vector3, b: Vector3): number {
  const abx = b.x - a.x, abz = b.z - a.z;
  const l2 = abx * abx + abz * abz;
  let t = l2 > 1e-9 ? ((p.x - a.x) * abx + (p.z - a.z) * abz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(p.x - (a.x + abx * t), p.z - (a.z + abz * t));
}

/** The hull, raised by STEP_HEIGHT, fits along the straight line from feet position `p` to (x, y, z). */
function hullPathClear(col: CollisionWorld, p: Vector3, x: number, y: number, z: number): boolean {
  const hy = HULL_HEIGHT / 2 + STEP_HEIGHT;
  _s.set(p.x, p.y + hy, p.z);
  _e.set(x, y + hy, z);
  col.traceBox(_s, _e, HULL, _tr);
  return !_tr.startSolid && _tr.fraction >= 1;
}

/** Follows one nav path (node + link ids) with the documented link recipes. */
export class PathFollower {
  readonly nodes: number[] = [];
  readonly links: number[] = [];
  /** Current link index: moving from nodes[index] to nodes[index + 1]. */
  index = 0;
  active = false;
  /** Tighter arrival at the final node (pickups). */
  finalRadius = ARRIVE_RADIUS;
  private jumped = false;
  private jumpTime = -1;
  private launched = false;
  private padLockSeen = -1;
  linkStart = 0;
  /** Optional exact end point past the last node (a pickup that is not exactly on its node). */
  readonly finalPoint = new Vector3();
  private hasFinal = false;

  clear(): void {
    this.nodes.length = 0;
    this.links.length = 0;
    this.index = 0;
    this.active = false;
    this.hasFinal = false;
    this.resetLink(0);
  }

  /** After set(): walk on to this point once the last node is reached (cleared on arrival or by set / clear). */
  setFinalPoint(x: number, y: number, z: number): void {
    this.finalPoint.set(x, y, z);
    this.hasFinal = this.active;
  }

  /** Final approach past the last node; false (and it ends) once arrived or out of reach (too far, overhead). */
  private approachFinal(p: Vector3, out: SteerOut): boolean {
    if (!this.hasFinal) return false;
    const fx = this.finalPoint.x - p.x, fz = this.finalPoint.z - p.z;
    const d = Math.hypot(fx, fz);
    if (d <= this.finalRadius || d > FINAL_APPROACH_MAX || this.finalPoint.y - p.y > ARRIVE_DY) {
      this.hasFinal = false;
      return false;
    }
    setDir(out, fx, fz, Math.min(1, 0.35 + d));
    return true;
  }

  get goalNode(): number {
    return this.active && this.nodes.length > 0 ? this.nodes[this.nodes.length - 1]! : -1;
  }

  /** Remaining links (0 when done). */
  get remaining(): number {
    return this.active ? Math.max(0, this.links.length - this.index) : 0;
  }

  /** The path is walked to its end, the final approach included (or given up: carried past the item in the air). */
  get finished(): boolean {
    return this.active && this.index >= this.links.length && !this.hasFinal;
  }

  currentLink(nav: NavGraph): NavLink | null {
    if (!this.active || this.index >= this.links.length) return null;
    return nav.links[this.links[this.index]!]!;
  }

  /** Node the bot is heading to (or the goal when done; -1 without a path). */
  nextNode(): number {
    if (!this.active || this.nodes.length === 0) return -1;
    return this.nodes[Math.min(this.index + 1, this.nodes.length - 1)]!;
  }

  /**
   * Starts following `nodes` / `links` (copied). The first node (nearest to the bot) is never walked to: steering
   * starts with the first link's `to` node, and trySkipAhead shortens the path further where that is safe. With
   * `keepLink` a path that soon leads over the link being followed goes on there: starting over would send a bot that
   * is about to drop off an edge back to the node nearest to it, every time its goal moves.
   */
  set(nodes: readonly number[], links: readonly number[], time: number, finalRadius = ARRIVE_RADIUS, keepLink = false): void {
    const current = keepLink && this.active && this.index < this.links.length ? this.links[this.index]! : -1;
    this.nodes.length = 0;
    this.links.length = 0;
    for (let i = 0; i < nodes.length; i++) this.nodes.push(nodes[i]!);
    for (let i = 0; i < links.length; i++) this.links.push(links[i]!);
    this.index = 0;
    this.active = nodes.length > 0;
    this.hasFinal = false;
    this.finalRadius = finalRadius;
    const at = current >= 0 ? this.links.indexOf(current) : -1;
    if (at >= 0 && at <= KEEP_LINK_MAX) {
      this.index = at;
      if (at > 0) return; // still on it: its jump and launch state stays
    }
    this.resetLink(time);
  }

  private resetLink(time: number): void {
    this.jumped = false;
    this.jumpTime = -1;
    this.launched = false;
    this.linkStart = time;
  }

  private advance(time: number): void {
    this.index++;
    this.resetLink(time);
  }

  /**
   * At think rate: skip the next node when the straight line to the one after it is clear for the hull (raised by
   * STEP_HEIGHT) and has floor under it that never rises by more than a step; both links must be walk links.
   * Returns true if it skipped.
   */
  trySkipAhead(actor: Actor, col: CollisionWorld, nav: NavGraph): boolean {
    if (!this.active || !actor.grounded || this.index + 1 >= this.links.length) return false;
    const l0 = nav.links[this.links[this.index]!]!, l1 = nav.links[this.links[this.index + 1]!]!;
    if (l0.kind !== 'walk' || l1.kind !== 'walk') return false;
    const t = nav.nodes[l1.to]!.pos;
    if (nav.nodes[l1.to]!.pad >= 0) return false; // keep the approach to a pad explicit
    const p = actor.pos;
    const dy = t.y - p.y;
    if (Math.abs(dy) > 1.2) return false;
    if (!hullPathClear(col, p, t.x, t.y, t.z)) return false;
    const top = Math.max(p.y, t.y) + 0.6, bottom = Math.min(p.y, t.y) - STEP_HEIGHT - 0.15;
    const n = Math.min(SKIP_PROBES_MAX, Math.max(4, Math.ceil(Math.hypot(t.x - p.x, t.z - p.z) / SKIP_PROBE_STEP)));
    let prev = p.y;
    for (let k = 1; k <= n; k++) {
      const f = k / n;
      const h = k < n ? floorHeight(col, p.x + (t.x - p.x) * f, top, p.z + (t.z - p.z) * f, bottom) : t.y;
      // No floor, or a ledge too high to step up (the slanted hull line above clears its edge from afar).
      if (!(h - prev <= STEP_HEIGHT)) return false;
      prev = h;
    }
    this.index++;
    this.resetLink(this.linkStart);
    return true;
  }

  /** Per tick: movement for the current link. */
  steer(actor: Actor, world: World, nav: NavGraph, out: SteerOut): void {
    out.jump = false;
    out.safetyOff = false;
    out.hold = false;
    out.committed = false;
    out.lost = false;
    out.done = false;
    if (!this.active || this.index >= this.links.length) {
      if (this.active && this.approachFinal(actor.pos, out)) return;
      out.done = true;
      setDir(out, 0, 0, 0);
      return;
    }
    const time = world.time;
    const link = nav.links[this.links[this.index]!]!;
    const from = nav.nodes[link.from]!.pos, to = nav.nodes[link.to]!.pos;
    const p = actor.pos;
    const maxSpeed = Math.max(0.1, world.moveSpeed * actor.moveSpeedScale);
    const isLast = this.index === this.links.length - 1;
    const radius = isLast ? this.finalRadius : ARRIVE_RADIUS;
    const tx = to.x - p.x, tz = to.z - p.z;
    const d = Math.hypot(tx, tz);

    switch (link.kind) {
      case 'pad': {
        if (actor.padLockUntil > this.padLockSeen && actor.padLockUntil > time - 0.05) {
          this.launched = true;
          this.padLockSeen = actor.padLockUntil;
        }
        if (this.launched) {
          out.hold = true;
          out.committed = true;
          out.safetyOff = true;
          setDir(out, 0, 0, 0);
          if (actor.grounded && time >= actor.padLockUntil) {
            if (d <= PAD_LAND_RADIUS && Math.abs(to.y - p.y) < 1.0) this.advance(time);
            else out.lost = true;
          }
          return;
        }
        out.safetyOff = true;
        setDir(out, link.action.x - p.x, link.action.z - p.z, 1);
        return;
      }
      case 'drop': {
        out.safetyOff = true;
        // The drop ends on a jump pad, which throws the bot before it lands: steering back to `to` would mean bouncing
        // on the pad for good. Fly where the pad sends it and plan again from there.
        if (actor.padLockUntil > time) this.launched = true;
        if (this.launched) {
          out.hold = true;
          out.committed = true;
          setDir(out, 0, 0, 0);
          if (actor.grounded && time >= actor.padLockUntil) out.lost = true;
          return;
        }
        const above = p.y - to.y > STEP_HEIGHT;
        if (!above || !actor.grounded) out.committed = true;
        const mag = Math.min(1, link.speed / maxSpeed);
        if (above && d <= DROP_PUSH_RADIUS) setDir(out, to.x - from.x, to.z - from.z, mag);
        else setDir(out, tx, tz, mag);
        if (actor.grounded && !above && d <= radius + 0.15 && Math.abs(to.y - p.y) <= ARRIVE_DY) this.advance(time);
        else if (actor.grounded && to.y - p.y > STEP_HEIGHT + 0.3) out.lost = true; // fell below the drop target
        // Carried past the opening: only the link's own line is known to be clear, beside it a parapet may bar the way.
        else if (actor.grounded && above) {
          const off = distToSegmentXZ(p, from, to);
          if (off > DROP_LINE_RADIUS && !hullPathClear(world.col, p, to.x, p.y, to.z)) {
            // The new path usually starts with this very link: back to its near end first, not on against the parapet.
            if (Math.abs(from.y - p.y) <= STEP_HEIGHT) setDir(out, from.x - p.x, from.z - p.z, 1);
            if (off > ARRIVE_RADIUS) out.lost = true;
          }
        }
        return;
      }
      case 'jump': {
        out.safetyOff = true;
        const mag = Math.min(1, link.speed / maxSpeed);
        setDir(out, tx, tz, mag);
        if (this.jumped) {
          out.committed = !actor.grounded;
          if (actor.grounded && time - this.jumpTime > 0.25) {
            if (d <= radius && Math.abs(to.y - p.y) <= 0.6) {
              this.advance(time);
              return;
            }
            // Landed short or back on the take-off floor: try again from here.
            if (to.y - p.y > STEP_HEIGHT + 1.0) out.lost = true;
            else this.jumped = false;
          }
          return;
        }
        if (actor.grounded) {
          const ux = to.x - from.x, uz = to.z - from.z;
          const ul = Math.hypot(ux, uz) || 1;
          const along = ((p.x - from.x) * ux + (p.z - from.z) * uz) / ul;
          const at = ((link.action.x - from.x) * ux + (link.action.z - from.z) * uz) / ul;
          if (Math.hypot(p.x - link.action.x, p.z - link.action.z) <= JUMP_TAKEOFF_RADIUS || along >= at) {
            out.jump = true;
            this.jumped = true;
            this.jumpTime = time;
          }
        }
        return;
      }
      default: {
        // walk
        if (d <= radius && Math.abs(to.y - p.y) <= ARRIVE_DY) {
          this.advance(time);
          this.steer(actor, world, nav, out);
          return;
        }
        let gx = to.x, gz = to.z;
        // Corner smoothing: start turning toward the following node shortly before arriving.
        if (d < CORNER_BLEND_RADIUS && !isLast) {
          const next = nav.links[this.links[this.index + 1]!]!;
          if (next.kind === 'walk' && nav.nodes[next.to]!.pad < 0) {
            const n = nav.nodes[next.to]!.pos;
            const nx = n.x - to.x, nz = n.z - to.z;
            const nl = Math.hypot(nx, nz);
            if (nl > 1e-6) {
              const w = (0.5 * (1 - d / CORNER_BLEND_RADIUS) * Math.min(nl, CORNER_BLEND_MAX)) / nl;
              gx += nx * w;
              gz += nz * w;
            }
          }
        }
        setDir(out, gx - p.x, gz - p.z, 1);
        if (d > 0.2 && distToSegmentXZ(p, from, to) > OFF_PATH_DISTANCE) out.lost = true;
        // Standing on another level (fell off a balcony): `to` is right above / below and can never be reached.
        else if (actor.grounded && (p.y < Math.min(from.y, to.y) - ARRIVE_DY || p.y > Math.max(from.y, to.y) + ARRIVE_DY)) out.lost = true;
        // Knocked off the side of a ramp or behind a corner: only the link's own line is known to be clear.
        else if (actor.grounded && distToSegmentXZ(p, from, to) > ARRIVE_RADIUS && !hullPathClear(world.col, p, to.x, to.y, to.z)) {
          out.lost = true;
          // The new path can start with this very link: back to its near end, not on against the corner. Not when that
          // is up on the ramp the bot stands beside: it slides along to the ramp's foot better the way it was going.
          if (from.y - p.y <= STEP_HEIGHT) setDir(out, from.x - p.x, from.z - p.z, 1);
        }
      }
    }
  }
}

export const STUCK_NONE = 0;
export const STUCK_JUMP = 1;
export const STUCK_REPATH = 2;
export const STUCK_NEW_GOAL = 3;
export type StuckAction = 0 | 1 | 2 | 3;

/** §8.5 stuck handling: no 0.5 m of progress in 1 s → jump; 2 s → repath; 4 s → new goal (then it escalates again). */
export class StuckDetector {
  readonly anchor = new Vector3();
  /** Time the bot last made 0.5 m of progress (or stopped wanting to move). */
  anchorTime = 0;
  private base = 0; // escalation clock (restarted after a new goal)
  private level = 0;
  private lastJump = -Infinity;
  /** Longest stuck time seen (metrics). */
  worst = 0;
  /** New-goal escalations (metrics). */
  events = 0;

  reset(pos: Vector3, time: number): void {
    this.anchor.copy(pos);
    this.anchorTime = time;
    this.base = time;
    this.level = 0;
  }

  stuckFor(time: number): number {
    return time - this.anchorTime;
  }

  /**
   * `wantsMove` = the bot asks for movement this tick. Returns the action to take now (each escalation once). Height
   * counts as progress only where the bot stands: a jump on the spot (STUCK_JUMP: 0.8 m) must not restart the clock.
   */
  update(pos: Vector3, time: number, wantsMove: boolean, grounded = true): StuckAction {
    const dx = pos.x - this.anchor.x, dy = grounded ? pos.y - this.anchor.y : 0, dz = pos.z - this.anchor.z;
    if (!wantsMove || dx * dx + dy * dy + dz * dz >= 0.25) {
      this.reset(pos, time);
      return STUCK_NONE;
    }
    const t = time - this.anchorTime;
    if (t > this.worst) this.worst = t;
    const e = time - this.base;
    if (e >= 4 && this.level < 3) {
      this.events++;
      this.base = time - 1; // next: repath after 1 s more, new goal after 3 s more
      this.level = 1;
      return STUCK_NEW_GOAL;
    }
    if (e >= 2 && this.level < 2) {
      this.level = 2;
      return STUCK_REPATH;
    }
    if (e >= 1 && time - this.lastJump >= 1) {
      if (this.level < 1) this.level = 1;
      this.lastJump = time;
      return STUCK_JUMP;
    }
    return STUCK_NONE;
  }
}
