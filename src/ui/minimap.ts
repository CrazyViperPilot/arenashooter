// Top-down map thumbnail drawn from a MapDef (ARCHITECTURE §3 `ui/minimap.ts`).
// `buildMinimap` is a pure function producing draw commands (Node-testable); `drawMinimap` replays them on a 2D context
// and `getMinimapCanvas` caches one canvas per (map, size, style) for the menu cards and the lobby hologram.
import type { PickupKind, Vec3T } from '../core/types';
import type { MapDef, Prim, PrismPrim } from '../maps/MapDef';

export type MinimapStyle = 'card' | 'holo';

export type MinimapCmd =
  | { op: 'fill'; color: string }
  | { op: 'rect'; x: number; y: number; w: number; h: number; color: string; stroke?: string }
  | { op: 'poly'; pts: readonly number[]; color: string; stroke?: string }
  | { op: 'circle'; x: number; y: number; r: number; color: string; stroke?: string }
  | { op: 'line'; x0: number; y0: number; x1: number; y1: number; width: number; color: string };

export interface MinimapOptions {
  style?: MinimapStyle;
  /** Border around the map in px (default 6% of size). */
  pad?: number;
  pickups?: boolean; // default true
  pads?: boolean; // default true
  spawns?: boolean; // default false
}

export interface MinimapTransform { scale: number; ox: number; oy: number; minX: number; minZ: number }

/** Uniform fit of the map's XZ bounds into a `size` x `size` square (north = -z at the top). */
export function minimapTransform(map: MapDef, size: number, pad = size * 0.06): MinimapTransform {
  const { min, max } = map.bounds;
  const w = Math.max(1e-6, max[0] - min[0]);
  const d = Math.max(1e-6, max[2] - min[2]);
  const scale = (size - pad * 2) / Math.max(w, d);
  return { scale, ox: (size - w * scale) / 2, oy: (size - d * scale) / 2, minX: min[0], minZ: min[2] };
}

/** World (x, z) to minimap pixels. */
export function worldToMinimap(t: MinimapTransform, x: number, z: number, out: { x: number; y: number }): void {
  out.x = t.ox + (x - t.minX) * t.scale;
  out.y = t.oy + (z - t.minZ) * t.scale;
}

type Rgb = readonly [number, number, number];

const RAMPS: Record<MinimapStyle, { bg: string; lo: Rgb; hi: Rgb; edge: string; pad: string; spawn: string }> = {
  card: { bg: '#0a1220', lo: [26, 48, 78], hi: [150, 232, 255], edge: 'rgba(255,255,255,0.35)', pad: '#4dff88', spawn: '#ffffff' },
  holo: { bg: 'rgba(0,0,0,0)', lo: [16, 92, 120], hi: [150, 255, 255], edge: 'rgba(200,255,255,0.7)', pad: '#7dffb0', spawn: '#ffffff' },
};

function heightColor(style: MinimapStyle, t: number): string {
  const r = RAMPS[style];
  const c = Math.min(1, Math.max(0, t));
  const ch = (a: number, b: number): number => Math.round(a + (b - a) * c);
  return `rgb(${ch(r.lo[0], r.hi[0])},${ch(r.lo[1], r.hi[1])},${ch(r.lo[2], r.hi[2])})`;
}

function topOf(p: Prim): number {
  switch (p.kind) {
    case 'cylinder': return p.base[1] + p.height;
    case 'obb': return p.center[1] + p.half[1];
    case 'prism': return Math.max(...p.a.map((v) => v[1]), ...p.b.map((v) => v[1]));
    default: return p.max[1];
  }
}

function botOf(p: Prim): number {
  switch (p.kind) {
    case 'cylinder': return p.base[1];
    case 'obb': return p.center[1] - p.half[1];
    case 'prism': return Math.min(...p.a.map((v) => v[1]), ...p.b.map((v) => v[1]));
    default: return p.min[1];
  }
}

/** Outline of a prism from above: the wider of two level outlines, else the rectangle around it. */
function planOf(p: PrismPrim): readonly Vec3T[] {
  const spread = (o: readonly Vec3T[]): number => Math.max(...o.map((v) => v[0])) - Math.min(...o.map((v) => v[0]));
  if (p.a.every((v) => Math.abs(v[1] - p.a[0]![1]) < 1e-6)) return spread(p.a) >= spread(p.b) ? p.a : p.b;
  const all = [...p.a, ...p.b], xs = all.map((v) => v[0]), zs = all.map((v) => v[2]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  return [[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]];
}

function areaOf(p: Prim): number {
  switch (p.kind) {
    case 'cylinder': return Math.PI * p.radius * p.radius;
    case 'obb': return 4 * p.half[0] * p.half[2];
    case 'prism': {
      const o = planOf(p);
      return Math.abs(o.reduce((s, v, i) => s + v[0] * o[(i + 1) % o.length]![2] - o[(i + 1) % o.length]![0] * v[2], 0)) / 2;
    }
    default: return (p.max[0] - p.min[0]) * (p.max[2] - p.min[2]);
  }
}

/** Overhead cover (ceiling slabs) would hide the whole map from above: raised prims covering most of the bounds are skipped. */
export const CEILING_MIN_HEIGHT = 4;
export const CEILING_AREA_FRACTION = 0.5;

function pickupColor(kind: PickupKind): string {
  if (kind === 'health' || kind === 'mega') return '#4dff88';
  if (kind.startsWith('armor')) return '#4aa8ff';
  if (kind.startsWith('weapon')) return '#ffd23e';
  return '#aab6c8';
}

/** Draw commands for the map seen from above. Prims are painted low to high; clip brushes (`visible: false`) and ceiling slabs are skipped. */
export function buildMinimap(map: MapDef, size: number, opts: MinimapOptions = {}): MinimapCmd[] {
  const style = opts.style ?? 'card';
  const ramp = RAMPS[style];
  const t = minimapTransform(map, size, opts.pad);
  const cmds: MinimapCmd[] = [{ op: 'fill', color: ramp.bg }];
  const p = { x: 0, y: 0 };
  const q = { x: 0, y: 0 };

  const boundsArea = (map.bounds.max[0] - map.bounds.min[0]) * (map.bounds.max[2] - map.bounds.min[2]);
  const visible = map.prims.filter(
    (pr) => pr.visible !== false && botOf(pr) < (map.minimapTop ?? Infinity) &&
      !(botOf(pr) >= CEILING_MIN_HEIGHT && areaOf(pr) > boundsArea * CEILING_AREA_FRACTION),
  );
  let maxTop = 1;
  for (const pr of visible) maxTop = Math.max(maxTop, topOf(pr));
  const order = visible.map((pr, i) => ({ pr, i })).sort((a, b) => topOf(a.pr) - topOf(b.pr) || a.i - b.i);

  for (const { pr } of order) {
    const top = topOf(pr);
    const color = heightColor(style, top / maxTop);
    if (pr.kind === 'box' || pr.kind === 'ramp' || pr.kind === 'stairs') {
      worldToMinimap(t, pr.min[0], pr.min[2], p);
      worldToMinimap(t, pr.max[0], pr.max[2], q);
      cmds.push({ op: 'rect', x: p.x, y: p.y, w: q.x - p.x, h: q.y - p.y, color, stroke: pr.kind === 'box' ? ramp.edge : undefined });
    } else if (pr.kind === 'cylinder') {
      worldToMinimap(t, pr.base[0], pr.base[2], p);
      cmds.push({ op: 'circle', x: p.x, y: p.y, r: pr.radius * t.scale, color, stroke: ramp.edge });
    } else if (pr.kind === 'prism') {
      const pts: number[] = [];
      for (const v of planOf(pr)) {
        worldToMinimap(t, v[0], v[2], p);
        pts.push(p.x, p.y);
      }
      cmds.push({ op: 'poly', pts, color, stroke: ramp.edge });
    } else {
      // Obb: local +x maps to (cos, -sin) in (x, z), local +z to (sin, cos) (Object3D rotation.y sense).
      const yaw = (pr.yawDeg * Math.PI) / 180;
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const pts: number[] = [];
      const corners: ReadonlyArray<readonly [number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [sx, sz] of corners) {
        const lx = sx * pr.half[0];
        const lz = sz * pr.half[2];
        worldToMinimap(t, pr.center[0] + lx * c + lz * s, pr.center[2] - lx * s + lz * c, p);
        pts.push(p.x, p.y);
      }
      cmds.push({ op: 'poly', pts, color, stroke: ramp.edge });
    }
  }

  if (opts.pads !== false) {
    for (const jp of map.jumpPads) {
      worldToMinimap(t, jp.pos[0], jp.pos[2], p);
      worldToMinimap(t, jp.target[0], jp.target[2], q);
      cmds.push({ op: 'line', x0: p.x, y0: p.y, x1: q.x, y1: q.y, width: Math.max(1, size / 160), color: 'rgba(77,255,136,0.55)' });
      cmds.push({ op: 'circle', x: p.x, y: p.y, r: Math.max(2.5, jp.radius * t.scale), color: ramp.pad });
    }
  }
  if (opts.pickups !== false) {
    const r = Math.max(1.5, size / 90);
    for (const pk of map.pickups) {
      worldToMinimap(t, pk.pos[0], pk.pos[2], p);
      cmds.push({ op: 'circle', x: p.x, y: p.y, r, color: pickupColor(pk.kind) });
    }
  }
  if (opts.spawns === true) {
    const r = Math.max(1.5, size / 110);
    for (const sp of map.spawns) {
      worldToMinimap(t, sp.pos[0], sp.pos[2], p);
      cmds.push({ op: 'circle', x: p.x, y: p.y, r, color: ramp.spawn });
    }
  }
  return cmds;
}

/** Replay commands on a context (browser only). */
export function drawMinimap(ctx: CanvasRenderingContext2D, cmds: readonly MinimapCmd[], size: number): void {
  for (const c of cmds) {
    switch (c.op) {
      case 'fill':
        ctx.clearRect(0, 0, size, size);
        ctx.fillStyle = c.color;
        ctx.fillRect(0, 0, size, size);
        break;
      case 'rect':
        ctx.fillStyle = c.color;
        ctx.fillRect(c.x, c.y, c.w, c.h);
        if (c.stroke !== undefined) {
          ctx.strokeStyle = c.stroke;
          ctx.lineWidth = Math.max(1, size / 256);
          ctx.strokeRect(c.x, c.y, c.w, c.h);
        }
        break;
      case 'poly':
        ctx.beginPath();
        ctx.moveTo(c.pts[0]!, c.pts[1]!);
        for (let i = 2; i + 1 < c.pts.length; i += 2) ctx.lineTo(c.pts[i]!, c.pts[i + 1]!);
        ctx.closePath();
        ctx.fillStyle = c.color;
        ctx.fill();
        if (c.stroke !== undefined) {
          ctx.strokeStyle = c.stroke;
          ctx.lineWidth = Math.max(1, size / 256);
          ctx.stroke();
        }
        break;
      case 'circle':
        ctx.beginPath();
        ctx.arc(c.x, c.y, Math.max(0.5, c.r), 0, Math.PI * 2);
        ctx.fillStyle = c.color;
        ctx.fill();
        if (c.stroke !== undefined) {
          ctx.strokeStyle = c.stroke;
          ctx.lineWidth = Math.max(1, size / 256);
          ctx.stroke();
        }
        break;
      case 'line':
        ctx.beginPath();
        ctx.moveTo(c.x0, c.y0);
        ctx.lineTo(c.x1, c.y1);
        ctx.lineWidth = c.width;
        ctx.strokeStyle = c.color;
        ctx.stroke();
        break;
    }
  }
}

const cache = new Map<string, HTMLCanvasElement>();

/** Cached square canvas with the map drawn once (browser only). Do not draw on or dispose the returned canvas. */
export function getMinimapCanvas(map: MapDef, size: number, style: MinimapStyle = 'card'): HTMLCanvasElement {
  const key = `${map.id}:${size}:${style}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('2D canvas context unavailable');
  drawMinimap(ctx, buildMinimap(map, size, { style, spawns: style === 'holo' }), size);
  cache.set(key, canvas);
  return canvas;
}

/** Drops cached canvases (page end / tests). */
export function clearMinimapCache(): void {
  cache.clear();
}
