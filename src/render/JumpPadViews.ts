// JumpPadViews (ARCHITECTURE §9.1): pads are discs in the shared FloorDiscs mesh (animated rings + rotating chevron
// wedges, no draw call of their own), a faint pulsing light column (two crossed glow sprites per pad) and a stream of
// upward streaks from the shared particle pool; the `jumpPad` event fires a launch burst with a shock ring.
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { EventBus } from '../core/events';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/World';
import type { FloorDiscs } from './effects/FloorDiscs';
import { T_DOT, T_STREAK, T_WAVE } from './effects/FxAtlas';
import type { GlowSprites } from './effects/GlowSprites';
import { fxRand, type Particles } from './effects/Particles';

const MAX_PADS = 24;
const STREAM_RATE = 7; // particles / s / pad
const STREAM_PADS = 6; // idle streams never cost more than six full pads: an arena with more pads thins each of them
const LIFT = 0.04;
const DEFAULT_PAD = {
  disc: [0.12, 0.72, 1], column: [0.12, 0.72, 1], burst: [0.55, 0.95, 1], ring: [0.4, 0.85, 1], streak: [0.45, 0.9, 1], dot: [0.7, 1, 1],
} as const;
const FORGE_PAD = {
  disc: [1, 0.49, 0.065], column: [1, 0.49, 0.065], burst: [1, 0.77, 0.28], ring: [1, 0.64, 0.12], streak: [1, 0.69, 0.18], dot: [1, 0.88, 0.46],
} as const;
/**
 * Jade: darker and bluer than the rail beam (0x6dff7a), more saturated than the health pickups (0x5dffd0). The disc shader
 * mixes 65 % white into bright parts; the negative red and blue take it out again, so the rings stay jade on sunlit stone.
 */
const JADE_PAD = {
  disc: [-1.8, 0.5, -0.45], column: [0.02, 0.5, 0.26], burst: [0.3, 0.95, 0.62], ring: [0.12, 0.8, 0.48], streak: [0.16, 0.78, 0.48], dot: [0.55, 0.95, 0.74],
} as const;
/** Acid yellow, darker than the neon signs: the disc shader whitens bright parts, the negative blue keeps the rings yellow. */
const NEON_PAD = {
  disc: [0.5, 0.62, -1.3], column: [0.5, 0.6, 0.03], burst: [0.88, 1, 0.3], ring: [0.74, 0.88, 0.1], streak: [0.72, 0.86, 0.12], dot: [0.92, 1, 0.5],
} as const;
/** Ultramarine: deeper than the default cyan; the negative red keeps the whitened parts of the disc blue. */
const SEA_PAD = {
  disc: [-0.8, -0.05, 1.5], column: [0.12, 0.26, 1], burst: [0.55, 0.7, 1], ring: [0.24, 0.42, 1], streak: [0.34, 0.5, 1], dot: [0.72, 0.82, 1],
} as const;
/** Ion violet, bluer than the mega pickup; the negative green keeps the whitened parts of the disc violet on orange sand. */
const ION_PAD = {
  disc: [0.05, -0.9, 1.5], column: [0.4, 0.16, 1], burst: [0.78, 0.6, 1], ring: [0.58, 0.32, 1], streak: [0.62, 0.4, 1], dot: [0.86, 0.76, 1],
} as const;
/** Olivine: yellower than the rail beam (0x6dff7a); the negative blue keeps the whitened parts of the disc green above the lava. */
const OLIVINE_PAD = {
  disc: [0.1, 0.72, -1.5], column: [0.26, 0.85, 0.06], burst: [0.72, 1, 0.42], ring: [0.42, 0.95, 0.16], streak: [0.5, 0.95, 0.22], dot: [0.8, 1, 0.55],
} as const;
/** Compass roses of the observatory: gold, brighter and yellower than the oil lamps; the negative blue keeps it gold on snow. */
const ROSE_PAD = {
  disc: [1.2, 0.62, -1.6], column: [1, 0.66, 0.06], burst: [1, 0.9, 0.5], ring: [1, 0.74, 0.16], streak: [1, 0.76, 0.22], dot: [1, 0.92, 0.6],
} as const;
/** Cactus blossom: between the ion violet and the magenta of the spire; the negative green keeps the whitened disc orchid in full daylight. */
const BLOSSOM_PAD = {
  disc: [0.85, -1.1, 1.1], column: [0.9, 0.12, 1], burst: [1, 0.62, 1], ring: [0.96, 0.3, 1], streak: [0.96, 0.36, 1], dot: [1, 0.76, 1],
} as const;
/** Moonlight: the only white pads; a breath of violet keeps them apart from the white of the shards and sparks. */
const MOON_PAD = {
  disc: [0.62, 0.56, 1], column: [0.62, 0.58, 1], burst: [0.92, 0.9, 1], ring: [0.82, 0.78, 1], streak: [0.84, 0.8, 1], dot: [1, 0.98, 1],
} as const;
const COLUMN_HEIGHT = 2.4;
const ROLL90 = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);

export class JumpPadViews {
  private readonly unsub: () => void;
  private readonly stream = new Float32Array(MAX_PADS);
  private readonly flash = new Float32Array(MAX_PADS); // seconds left of the launch column flare
  private time = 0;
  private world: World | null = null;

  private colors: typeof DEFAULT_PAD | typeof FORGE_PAD | typeof JADE_PAD | typeof NEON_PAD | typeof SEA_PAD | typeof ION_PAD | typeof OLIVINE_PAD | typeof ROSE_PAD | typeof BLOSSOM_PAD | typeof MOON_PAD = DEFAULT_PAD;

  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly qFlat = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2); // disc faces +Y
  private readonly qUp = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2); // streak long axis -> +Y
  private readonly qB = new Quaternion();

  static readonly DRAW_CALLS = 0; // draws through FloorDiscs / GlowSprites

  constructor(private readonly particles: Particles, bus: EventBus<GameEvent>) {
    this.unsub = bus.on('jumpPad', (e) => this.burst(e.index));
  }

  private burst(index: number): void {
    const pad = this.world?.pads[index];
    if (!pad) return;
    this.flash[index] = 0.35;
    for (let i = 0; i < 16; i++) {
      const a = fxRand() * Math.PI * 2, rr = fxRand() * pad.radius * 0.8;
      this.particles.emitAdditive(
        pad.pos.x + Math.cos(a) * rr, pad.pos.y + LIFT, pad.pos.z + Math.sin(a) * rr,
        0, 5 + fxRand() * 5, 0, 0.5, 0.07, 0.03, this.colors.burst[0], this.colors.burst[1], this.colors.burst[2], 0.9, 0, 0.8, false, T_STREAK, 0.03,
      );
    }
    // expanding shock ring at the pad
    this.particles.emitAdditive(pad.pos.x, pad.pos.y + 0.1, pad.pos.z, 0, 0.6, 0, 0.35, pad.radius * 0.9, pad.radius * 2.6, this.colors.ring[0], this.colors.ring[1], this.colors.ring[2], 0.8, 0, 0, false, T_WAVE);
  }

  sync(world: World, _alpha: number): void {
    this.world = world;
    this.colors = world.map.id === 'spire' ? FORGE_PAD : world.map.id === 'temple' ? JADE_PAD : world.map.id === 'district' ? NEON_PAD : world.map.id === 'archive' ? SEA_PAD : world.map.id === 'caravan' ? ION_PAD : world.map.id === 'caldera' ? OLIVINE_PAD : world.map.id === 'canyon' ? BLOSSOM_PAD : world.map.id === 'academy' ? MOON_PAD : world.map.id === 'meridian' ? ROSE_PAD : DEFAULT_PAD;
  }

  /** Render-clock update: particle stream + timers. */
  update(dt: number): void {
    this.time += dt;
    const w = this.world;
    if (w === null) return;
    const n = Math.min(w.pads.length, MAX_PADS);
    const rate = STREAM_RATE * Math.min(1, STREAM_PADS / n);
    for (let i = 0; i < n; i++) {
      if (this.flash[i]! > 0) this.flash[i] = Math.max(0, this.flash[i]! - dt);
      this.stream[i]! += dt * rate;
      while (this.stream[i]! >= 1) {
        this.stream[i]! -= 1;
        const pad = w.pads[i]!;
        const a = fxRand() * Math.PI * 2, rr = Math.sqrt(fxRand()) * pad.radius * 0.85;
        this.particles.emitAdditive(
          pad.pos.x + Math.cos(a) * rr, pad.pos.y + LIFT, pad.pos.z + Math.sin(a) * rr,
          0, 1.4 + fxRand() * 1.2, 0, 1.0, 0.05, 0.02, this.colors.streak[0], this.colors.streak[1], this.colors.streak[2], 0.6, 0, 0.2, false, T_STREAK, 0.12,
        );
        if (fxRand() < 0.25) {
          this.particles.emitAdditive(
            pad.pos.x + Math.cos(a) * rr, pad.pos.y + LIFT, pad.pos.z + Math.sin(a) * rr,
            0, 0.8 + fxRand(), 0, 1.3, 0.06, 0.01, this.colors.dot[0], this.colors.dot[1], this.colors.dot[2], 0.8, 0, 0, false, T_DOT,
          );
        }
      }
    }
  }

  /** Writes the pad discs (FloorDiscs) and light columns (GlowSprites); call between their begin() / end(). */
  write(discs: FloorDiscs, glow: GlowSprites): void {
    const w = this.world;
    if (w === null) return;
    const n = Math.min(w.pads.length, MAX_PADS);
    const rgb = this.colors.disc, col = this.colors.column;
    for (let i = 0; i < n; i++) {
      const pad = w.pads[i]!;
      this.p.set(pad.pos.x, pad.pos.y + LIFT, pad.pos.z);
      this.s.set(pad.radius, pad.radius, 1);
      this.m.compose(this.p, this.qFlat, this.s);
      discs.add(this.m, rgb[0], rgb[1], rgb[2], -1);
      // light column: two crossed vertical streaks rising from the pad
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 3 + i * 2.1);
      const k = 0.16 + 0.07 * pulse + this.flash[i]! * 1.6;
      const h = COLUMN_HEIGHT * (1 + this.flash[i]! * 1.5);
      this.p.set(pad.pos.x, pad.pos.y + LIFT + h * 0.5, pad.pos.z);
      this.s.set(h, pad.radius * 1.5, 1);
      this.m.compose(this.p, this.qUp, this.s);
      glow.add(this.m, col[0] * k, col[1] * k, col[2] * k, T_STREAK);
      this.qB.copy(ROLL90).multiply(this.qUp);
      this.m.compose(this.p, this.qB, this.s);
      glow.add(this.m, col[0] * k, col[1] * k, col[2] * k, T_STREAK);
    }
  }

  clear(): void {
    this.flash.fill(0);
  }

  dispose(): void {
    this.unsub();
  }
}
