// Lifts of a course: platforms that carry the climber straight up. The broadphase grid is flat (x / z), so a brush that only moves
// up and down keeps its cells and just gets new planes. No allocations per tick.
import { LIFT_BOARD, LIFT_RETURN, LIFT_RETURN_SPEED } from '../config/climb';
import { GROUND_PROBE, HULL_HALF_WIDTH, SIM_DT } from '../config/constants';
import type { LiftDef, MapDef } from '../maps/MapDef';
import type { Actor } from './Actor';
import type { Brush } from './collision/Brush';
import type { CollisionWorld } from './collision/CollisionWorld';
import type { World } from './World';

const SKIN = 0.002; // the rider stands a hair above the plate, where a trace puts him as well

interface Mover { readonly brush: Brush; readonly d: Float64Array; readonly min: number; readonly max: number }

export interface LiftState {
  readonly index: number;
  readonly def: LiftDef;
  readonly movers: readonly Mover[];
  phase: 'down' | 'rising' | 'up' | 'falling';
  /** Height above the lower stop, now and a tick ago. */
  y: number;
  prevY: number;
  /** 0..1 of the current ride, or the seconds somebody has stood on it (down) or nobody has (up). */
  t: number;
}

export function createLifts(map: MapDef, col: CollisionWorld): LiftState[] {
  const defs = map.course?.lifts ?? [];
  let at = col.brushes.length - defs.reduce((n, l) => n + l.prims.length, 0);
  return defs.map((def, index) => {
    const movers = def.prims.map((p): Mover => {
      const brush = col.brushes[at++]!, d = new Float64Array(brush.planeCount);
      // The collision world outlives a match: start from the map's own heights, wherever the last run left the brush.
      const off = brush.min.y - p.min[1];
      for (let i = 0; i < d.length; i++) d[i] = brush.planes[i * 4 + 3]! - brush.planes[i * 4 + 1]! * off;
      return { brush, d, min: p.min[1], max: p.max[1] };
    });
    const lift: LiftState = { index, def, movers, phase: 'down', y: 0, prevY: 0, t: 0 };
    place(lift);
    return lift;
  });
}

function place(l: LiftState): void {
  for (let k = 0; k < l.movers.length; k++) {
    const { brush, d, min, max } = l.movers[k]!, pl = brush.planes;
    for (let i = 0; i < d.length; i++) pl[i * 4 + 3] = d[i]! + pl[i * 4 + 1]! * l.y;
    brush.min.y = min + l.y;
    brush.max.y = max + l.y;
  }
}

function over(l: LiftState, a: Actor): boolean {
  const { min, max } = l.def.floor, x = a.pos.x, z = a.pos.z, r = HULL_HALF_WIDTH;
  return a.alive && x > min[0] - r && x < max[0] + r && z > min[2] - r && z < max[2] + r;
}

function ride(world: World, l: LiftState, moving: boolean): void {
  const { min, max } = l.def.floor;
  world.emit({ type: 'lift', index: l.index, moving, pos: [(min[0] + max[0]) / 2, max[1] + l.y, (min[2] + max[2]) / 2] });
}

/** Before anybody moves: the platform goes on, and the climber on it goes along. */
export function updateLift(world: World, l: LiftState, a: Actor): void {
  const top = l.def.floor.max[1] + l.y, onIt = over(l, a) && a.pos.y > top - 0.05 && a.pos.y < top + GROUND_PROBE + 0.05;
  l.prevY = l.y;
  if (l.phase === 'down') {
    l.t = onIt ? l.t + SIM_DT : 0;
    if (l.t < LIFT_BOARD) return;
    l.phase = 'rising';
    l.t = 0;
    ride(world, l, true);
  } else if (l.phase === 'up') {
    l.t = onIt ? 0 : l.t + SIM_DT;
    if (l.t < LIFT_RETURN) return;
    l.phase = 'falling';
    l.t = 0;
    ride(world, l, true);
  }
  const up = l.phase === 'rising';
  l.t = Math.min(1, l.t + (SIM_DT / l.def.seconds) * (up ? 1 : LIFT_RETURN_SPEED));
  const ease = l.t * l.t * (3 - 2 * l.t); // starts and stops softly
  l.y = l.def.rise * (up ? ease : 1 - ease);
  place(l);
  const now = l.def.floor.max[1] + l.y;
  // On the plate: along with it. In a jump above it: caught by a plate that comes up.
  if (over(l, a) && ((onIt && a.grounded) || (up && a.pos.y > top - 0.05 && a.pos.y < now + SKIN))) {
    const dy = now + SKIN - a.pos.y;
    a.pos.y += dy;
    a.rigOrigin.y += dy;
    a.lastFreePos.copy(a.pos);
  }
  if (l.t < 1) return;
  l.phase = up ? 'up' : 'down';
  l.t = 0;
  ride(world, l, false);
}
