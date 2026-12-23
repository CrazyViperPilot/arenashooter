// Reticle and hit marker geometry (pure three.js data). Every shape is a set of flat bars with a dark contour under a light
// core, so it reads on bright and on dark surfaces. Reticle units are radians: scaled by the distance, a radius of
// `WEAPONS[id].spreadRad` is the weapon's real cone at that distance.
import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { WEAPONS } from '../config/weapons';
import type { WeaponId } from '../core/types';

/** One px on a 1080 px high screen at 75 degrees field of view, in radians. */
const U = 1 / 704;
const CONTOUR = 1.1 * U;
const INK = 0xf6f9ff, ENEMY = 0xff5a36, WARN = 0xffc24a, ARMOR = 0x9cc4ff;

export const PROGRESS_STEPS = 8;

class ShapeBuilder {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  private readonly c = new Color();
  private fills: (() => void)[] = [];

  get count(): number {
    return this.idx.length;
  }

  private quad(p: readonly number[], hex: number, alpha: number): void {
    const o = this.pos.length / 3;
    this.c.setHex(hex); // converts to the linear working space
    for (let i = 0; i < 8; i += 2) {
      this.pos.push(p[i]!, p[i + 1]!, 0);
      this.col.push(this.c.r, this.c.g, this.c.b, alpha);
    }
    this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }

  /** Bar from (x0, y0) to (x1, y1), half width w0 at the start and w1 at the end; `edge` = width of the dark contour. */
  bar(x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, hex: number, edge: number): void {
    const len = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / len, dy = (y1 - y0) / len;
    const at = (e: number): number[] => {
      const ax = x0 - dx * e, ay = y0 - dy * e, bx = x1 + dx * e, by = y1 + dy * e, a = w0 + e, b = w1 + e;
      return [ax + dy * a, ay - dx * a, bx + dy * b, by - dx * b, bx - dy * b, by + dx * b, ax - dy * a, ay + dx * a];
    };
    this.quad(at(edge), 0x04060a, 0.62);
    this.fills.push(() => this.quad(at(0), hex, 0.96));
  }

  /** Arc on radius r between two angles (radians, counter-clockwise from +X). */
  arc(r: number, a0: number, a1: number, w: number, hex: number, edge: number, steps = 5): void {
    const strip = (rad: number, half: number, from: number, to: number, color: number, alpha: number): void => {
      for (let i = 0; i < steps; i++) {
        const p = from + ((to - from) * i) / steps, q = from + ((to - from) * (i + 1)) / steps;
        const c0 = Math.cos(p), s0 = Math.sin(p), c1 = Math.cos(q), s1 = Math.sin(q), i0 = rad - half, i1 = rad + half;
        this.quad([c0 * i0, s0 * i0, c0 * i1, s0 * i1, c1 * i1, s1 * i1, c1 * i0, s1 * i0], color, alpha);
      }
    };
    const pad = edge / r;
    strip(r, w + edge, a0 - pad, a1 + pad, 0x04060a, 0.62);
    this.fills.push(() => strip(r, w, a0, a1, hex, 0.96));
  }

  /** Closes a part: the light cores go on top of all its contours. Returns [first index, index count]. */
  part(draw: () => void): Part {
    const start = this.count;
    draw();
    for (const f of this.fills) f();
    this.fills = [];
    return [start, this.count - start];
  }

  /** Same attribute layout as the beams and damage wedges (position + RGBA colour): one shared shader program. */
  attributes(g: BufferGeometry): void {
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 4));
  }

  indices(): Uint16Array<ArrayBuffer> {
    return new Uint16Array(this.idx);
  }
}

export type Part = readonly [start: number, count: number];

/** Everything the reticle shows at one moment. */
export interface ReticleState {
  weapon: WeaponId;
  style: 'weapon' | 'dot';
  /** The aim ray meets a living opponent within the weapon's range. */
  enemy: boolean;
  /** The weapon can be fired (not reloading, not being switched). */
  ready: boolean;
  /** No ammunition at all. */
  empty: boolean;
  /** Reload / recharge progress 0..PROGRESS_STEPS, -1 = none. */
  step: number;
}

function ticks(b: ShapeBuilder, id: WeaponId, hex: number): void {
  const w = 1.05 * U, bar = (x0: number, y0: number, x1: number, y1: number, half = w): void => b.bar(x0, y0, x1, y1, half, half, hex, CONTOUR);
  const spread = Math.tan(WEAPONS[id].spreadRad);
  switch (id) {
    case 'pulse': // the inner ends mark the real spread
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) bar(x * spread, y * spread, x * (spread + 7 * U), y * (spread + 7 * U));
      break;
    case 'shotgun': // broken ring on the real pellet cone
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        b.arc(spread, a - 0.4, a + 0.4, 1.2 * U, hex, CONTOUR, 7);
      }
      break;
    case 'plasma': // side brackets
      for (const s of [-1, 1]) {
        bar(s * 11 * U, 9 * U, s * 16 * U, 0);
        bar(s * 11 * U, -9 * U, s * 16 * U, 0);
      }
      break;
    case 'rocket': // open V below the centre with side bars
      for (const s of [-1, 1]) {
        bar(s * 13 * U, 0, s * 21 * U, 0, 1.4 * U);
        bar(s * 12 * U, -9 * U, s * 1.6 * U, -17 * U, 1.4 * U);
      }
      break;
    case 'rail': // long hairlines, no spread
      for (const s of [-1, 1]) bar(s * 7 * U, 0, s * 27 * U, 0, 0.75 * U);
      bar(0, -7 * U, 0, -19 * U, 0.75 * U);
      break;
  }
}

function core(b: ShapeBuilder, enemy: boolean): void {
  if (!enemy) {
    b.bar(-1.3 * U, 0, 1.3 * U, 0, 1.3 * U, 1.3 * U, INK, CONTOUR);
    return;
  }
  // Open diamond: shape cue besides the colour; the aim point itself stays visible.
  const r = 6.2 * U, w = 0.95 * U;
  b.bar(r, 0, 0, r, w, w, ENEMY, CONTOUR);
  b.bar(0, r, -r, 0, w, w, ENEMY, CONTOUR);
  b.bar(-r, 0, 0, -r, w, w, ENEMY, CONTOUR);
  b.bar(0, -r, r, 0, w, w, ENEMY, CONTOUR);
  b.bar(-0.8 * U, 0, 0.8 * U, 0, 0.8 * U, 0.8 * U, INK, 0.7 * U);
}

/** One vertex buffer with all variants; the visible combination is written into a small index buffer on state changes. */
export class ReticleGeometry {
  readonly geometry = new BufferGeometry();
  private readonly source: Uint16Array;
  private readonly live: Uint16Array<ArrayBuffer>;
  private readonly index: BufferAttribute;
  private readonly weapons: Record<WeaponId, readonly [Part, Part]>;
  private readonly cores: readonly [Part, Part];
  private readonly empty: Part;
  private readonly progress: Part[] = [];
  private used = 0;

  constructor() {
    const b = new ShapeBuilder();
    const pair = (id: WeaponId): readonly [Part, Part] => [b.part(() => ticks(b, id, INK)), b.part(() => ticks(b, id, ENEMY))];
    this.weapons = { pulse: pair('pulse'), shotgun: pair('shotgun'), plasma: pair('plasma'), rocket: pair('rocket'), rail: pair('rail') };
    this.cores = [b.part(() => core(b, false)), b.part(() => core(b, true))];
    this.empty = b.part(() => { // broken cross bar: nothing to fire
      b.bar(-15 * U, -9 * U, -5 * U, -3 * U, 1.5 * U, 1.5 * U, WARN, CONTOUR);
      b.bar(5 * U, 3 * U, 15 * U, 9 * U, 1.5 * U, 1.5 * U, WARN, CONTOUR);
    });
    for (let i = 0; i < PROGRESS_STEPS; i++) { // arc below the centre, filled from left to right
      const span = 0.25, a = -Math.PI / 2 + (i - (PROGRESS_STEPS - 1) / 2) * span;
      this.progress.push(b.part(() => b.arc(25 * U, a - span * 0.36, a + span * 0.36, 1.4 * U, INK, CONTOUR, 2)));
    }
    b.attributes(this.geometry);
    this.source = b.indices();
    this.live = new Uint16Array(this.source.length);
    this.index = new BufferAttribute(this.live, 1);
    this.geometry.setIndex(this.index);
    this.geometry.setDrawRange(0, 0);
  }

  private add(p: Part): void {
    for (let i = 0; i < p[1]; i++) this.live[this.used + i] = this.source[p[0] + i]!;
    this.used += p[1];
  }

  /** Writes the parts for `s`. Only call on changes. */
  compose(s: ReticleState): void {
    this.used = 0;
    const e = s.enemy && !s.empty ? 1 : 0;
    if (s.empty) this.add(this.empty);
    else if (s.style === 'weapon' && s.ready) this.add(this.weapons[s.weapon][e]);
    this.add(this.cores[e]);
    for (let i = 0; i < s.step && i < PROGRESS_STEPS; i++) this.add(this.progress[i]!);
    this.index.clearUpdateRanges();
    this.index.addUpdateRange(0, this.used);
    this.index.needsUpdate = true;
    this.geometry.setDrawRange(0, this.used);
  }

  /** Smallest radius (rad) of the given weapon's ticks; tests compare it with the spread. */
  innerRadius(id: WeaponId): number {
    const p = this.geometry.getAttribute('position'), [start, count] = this.weapons[id][0];
    let r = Infinity;
    for (let i = start + count / 2; i < start + count; i++) { // second half = light cores
      const v = this.source[i]!;
      r = Math.min(r, Math.hypot(p.getX(v), p.getY(v)));
    }
    return r;
  }
}

export type MarkerKind = 'hit' | 'armor' | 'kill';

/**
 * Hit markers on the diagonals of the unit square (z = 0) with an open centre. They differ in shape: a hit has single ticks,
 * a hit on armour double ticks, an elimination long ticks closed by corner brackets.
 */
export function buildMarkerGeometry(): BufferGeometry & { userData: { parts: Record<MarkerKind, Part> } } {
  const b = new ShapeBuilder(), D = Math.SQRT1_2, edge = 0.055;
  const each = (draw: (x: number, y: number) => void): void => {
    for (const [x, y] of [[D, D], [-D, D], [-D, -D], [D, -D]] as const) draw(x, y);
  };
  const parts: Record<MarkerKind, Part> = {
    hit: b.part(() => each((x, y) => b.bar(x * 0.4, y * 0.4, x * 0.8, y * 0.8, 0.07, 0.045, INK, edge))),
    armor: b.part(() => each((x, y) => {
      for (const o of [-0.1, 0.1]) b.bar(x * 0.5 - y * o, y * 0.5 + x * o, x * 0.82 - y * o, y * 0.82 + x * o, 0.045, 0.045, ARMOR, edge * 0.8);
    })),
    kill: b.part(() => {
      each((x, y) => b.bar(x * 0.36, y * 0.36, x * 0.78, y * 0.78, 0.06, 0.05, ENEMY, edge));
      each((x, y) => {
        const cx = x * 1.12, cy = y * 1.12, sx = Math.sign(x), sy = Math.sign(y);
        b.bar(cx, cy, cx - sx * 0.3, cy, 0.05, 0.05, INK, edge);
        b.bar(cx, cy, cx, cy - sy * 0.3, 0.05, 0.05, INK, edge);
      });
    }),
  };
  const g = new BufferGeometry();
  b.attributes(g);
  g.setIndex(new BufferAttribute(b.indices(), 1));
  return Object.assign(g, { userData: { parts } });
}
