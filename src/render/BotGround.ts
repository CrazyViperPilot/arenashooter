import { Vector3 } from 'three';
import { MIN_WALK_NORMAL_Y } from '../config/constants';
import { clamp, lerp, smoothstep } from '../core/math';
import type { MapDef, StairsPrim } from '../maps/MapDef';
import { brushFromBox, brushFromCylinder, type Brush } from '../sim/collision/Brush';
import { CollisionWorld } from '../sim/collision/CollisionWorld';
import { createTrace, TRACE_EPSILON } from '../sim/collision/trace';

export class Contact {
  readonly normal = new Vector3(0, 1, 0);
  readonly point = new Vector3();
  brush: Brush | null = null;
  stair = false;
}

// Same tread boundaries as addStairs. The movement hull sees a single wedge.
function addTreads(out: Brush[], p: StairsPrim): void {
  const axis = p.up[1] === 'x' ? 0 : 2;
  const n = Math.max(1, Math.floor(p.steps));
  const run = (p.max[axis] - p.min[axis]) / n;
  for (let i = 0; i < n; i++) {
    const min: [number, number, number] = [...p.min];
    const max: [number, number, number] = [...p.max];
    min[axis] += (p.up[0] === '+' ? i : n - i - 1) * run;
    max[axis] = min[axis] + run;
    max[1] = min[1] + (i + 1) * (p.max[1] - min[1]) / n;
    out.push(brushFromBox(min, max, 'metal'));
  }
}

/** Session-owned grid over visible support surfaces. Share the immutable game
 * brushes except where rendering and movement use different geometry. */
export class BotGround {
  private readonly grid: CollisionWorld;
  private readonly firstTread: number;
  private readonly start = new Vector3();
  private readonly end = new Vector3();
  private readonly hit = createTrace();

  constructor(map: MapDef, col: CollisionWorld) {
    const brushes: Brush[] = [];
    let i = 0;
    for (const p of map.prims) {
      if (p.collide === false) continue;
      const brush = col.brushes[i++]; // buildColliders emits one per colliding prim
      if (p.visible === false || p.kind === 'stairs') continue;
      if (p.kind === 'cylinder') {
        const n = p.sides ?? 16;
        const c = Math.cos(Math.PI / n);
        brushes.push(brushFromCylinder(p.base, p.radius * c * c, p.height, n, 'metal'));
      } else brushes.push(brush);
    }
    this.firstTread = brushes.length;
    for (const p of map.prims) {
      if (p.kind === 'stairs' && p.visible !== false && p.collide !== false) addTreads(brushes, p);
    }
    this.grid = new CollisionWorld(brushes);
  }

  /** A planted boot needs room on the tread. Ease out of the inset as it
   * swings. A missing support near a ledge gets one retry under the hull. */
  place(x: number, z: number, root: Vector3, grounded: boolean, swing: number, yaw: number, out: Contact): void {
    this.sample(x, root.y, z, out);
    if (!grounded) return;
    if (!out.brush || root.y - out.point.y > 0.54) {
      this.sample(root.x, root.y, root.z, out);
      if (!out.brush || root.y - out.point.y > 0.54) return;
    }
    const b = out.brush;
    if (b.planeCount !== 6) return;
    const inset = 1 - smoothstep(0.06, 0.67, swing);
    const sx = Math.sin(yaw), sz = Math.cos(yaw);
    const mx = Math.min((b.max.x - b.min.x) / 2, 0.10 + 0.065 * Math.abs(sx));
    const mz = Math.min((b.max.z - b.min.z) / 2, 0.10 + 0.065 * Math.abs(sz));
    const cx = clamp(x - 0.054 * sx, b.min.x + mx, b.max.x - mx) + 0.054 * sx;
    const cz = clamp(z - 0.054 * sz, b.min.z + mz, b.max.z - mz) + 0.054 * sz;
    out.point.x = lerp(x, cx, inset);
    out.point.z = lerp(z, cz, inset);
  }

  sample(x: number, y: number, z: number, out: Contact, depth = 2.4): void {
    const h = this.grid.traceRay(this.start.set(x, y + 0.39, z), this.end.set(x, y - depth, z), this.hit);
    out.brush = null;
    out.stair = false;
    out.point.set(x, y, z);
    out.normal.set(0, 1, 0);
    if (h.startSolid || h.brush < 0 || h.normal.y < MIN_WALK_NORMAL_Y) return;
    out.brush = this.grid.brushes[h.brush];
    out.stair = h.brush >= this.firstTread;
    out.normal.copy(h.normal);
    out.point.y = h.endPos.y - TRACE_EPSILON / h.normal.y;
  }
}
