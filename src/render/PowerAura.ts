// Glow around everybody who carries a power-up, so opponents see it before they shoot: a halo in the colour of the effect,
// a ring on the floor, two circling sparks, and for the invulnerable a closed ring as an extra shape. It fades during the last second and a half.
// Only quads in the shared GlowSprites mesh: no draw call, no material, no allocation per frame.
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { POWER_COLORS } from '../config/powerups';
import { BOSS_COLOR } from '../config/survival';
import type { Actor } from '../sim/Actor';
import type { World } from '../sim/World';
import { T_DOT, T_GLOW, T_RING } from './effects/FxAtlas';
import type { GlowSprites } from './effects/GlowSprites';
import { hexRgb } from './effects/Particles';
import { interpVec3 } from './interp';

const FADE_OUT = 1.5; // s
const BODY = 1; // m above the feet
const ORBIT = 0.62;
/** The halo sits this far in front of the body, so it lights up the figure and not only its outline. */
const FRONT = 0.55;
const FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);

export class PowerAura {
  private world: World | null = null;
  private alpha = 0;
  private time = 0;
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly at = new Vector3();
  private readonly s = new Vector3();
  private readonly q = new Quaternion();
  private readonly rgb = { r: 1, g: 1, b: 1 };
  private readonly boss = { r: 1, g: 1, b: 1 };

  constructor(private readonly camera: Object3D) {
    hexRgb(BOSS_COLOR, this.boss);
  }

  sync(world: World, alpha: number): void {
    this.world = world;
    this.alpha = alpha;
  }

  /** Between `glow.begin()` and `glow.end()`. */
  write(dt: number, glow: GlowSprites): void {
    this.time += dt;
    const w = this.world;
    if (w === null) return;
    const actors = w.actors;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i]!;
      if (a.scale > 1 && a.alive && a.kind !== 'player') this.writeBoss(glow, a, i);
      if (a.power === null || !a.alive || a.kind === 'player') continue; // the player reads the own effect on the HUD
      const k = Math.min(1, Math.max(0.15, (a.powerUntil - w.time) / FADE_OUT));
      hexRgb(POWER_COLORS[a.power], this.rgb);
      const { r, g, b } = this.rgb;
      const pulse = 1 + 0.06 * Math.sin(this.time * 5 + i);
      const cq = this.camera.getWorldQuaternion(this.q);
      interpVec3(this.at, a.prevPos, a.pos, this.alpha);
      this.p.set(this.at.x, this.at.y + 0.05, this.at.z);
      this.quad(glow, this.p, FLAT, 1.9 * pulse, r * k, g * k, b * k, T_RING);
      this.at.y += BODY;
      this.camera.getWorldPosition(this.p).sub(this.at);
      const far = this.p.length();
      this.p.multiplyScalar(Math.min(FRONT, far * 0.3) / Math.max(far, 1e-3)).add(this.at);
      this.quad(glow, this.p, cq, 2.7 * pulse, r * 0.75 * k, g * 0.75 * k, b * 0.75 * k, T_GLOW);
      if (a.power === 'powerShield') this.quad(glow, this.at, cq, 2.3, r * 0.9 * k, g * 0.9 * k, b * 0.9 * k, T_RING);
      for (let j = 0; j < 2; j++) {
        const ang = this.time * 4 + i + j * Math.PI;
        this.p.set(this.at.x + Math.cos(ang) * ORBIT, this.at.y + 0.35 * Math.sin(this.time * 2.3 + j * 2), this.at.z + Math.sin(ang) * ORBIT);
        this.quad(glow, this.p, cq, 0.24, r * k, g * k, b * k, T_DOT);
      }
    }
  }

  /** A giant stands out from afar: a red double ring on the floor and a glow behind the body, no larger than needed. */
  private writeBoss(glow: GlowSprites, a: Actor, i: number): void {
    const { r, g, b } = this.boss, pulse = 1 + 0.05 * Math.sin(this.time * 3 + i);
    interpVec3(this.at, a.prevPos, a.pos, this.alpha);
    this.at.y += 0.05;
    this.quad(glow, this.at, FLAT, 2.6 * pulse, r, g, b, T_RING);
    this.quad(glow, this.at, FLAT, 1.7 * pulse, r * 0.7, g * 0.7, b * 0.7, T_RING);
    this.at.y += BODY * a.scale;
    this.quad(glow, this.at, this.camera.getWorldQuaternion(this.q), 2.6, r * 0.45, g * 0.45, b * 0.45, T_GLOW);
  }

  private quad(glow: GlowSprites, at: Vector3, q: Quaternion, size: number, r: number, g: number, b: number, tile: number): void {
    this.s.set(size, size, 1);
    glow.add(this.m.compose(at, q, this.s), r, g, b, tile);
  }
}
