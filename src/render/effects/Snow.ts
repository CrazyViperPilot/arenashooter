// Christmas mode: the snowball model and the balls drawn along hitscan shots. Pure decoration, the shot itself has already hit.
// Rockets and plasma are simulated projectiles; ProjectileViews draws them with the same model.
import { BufferAttribute, Color, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, type BufferGeometry, type Object3D } from 'three';
import type { WeaponId } from '../../core/types';

/** Display-space tint of everything that glows in the weapon's colour otherwise. */
export const SNOW_COLOR = 0xcfe6ff;
/** m/s of the drawn balls; the faint streak behind them (FxDirector) uses the same speed. */
export const SNOWBALL_SPEED = 110;
const CAPACITY = 96;
/** Ball radius per weapon in metres. */
export const SNOWBALL_RADIUS: Readonly<Record<WeaponId, number>> = { pulse: 0.06, shotgun: 0.035, plasma: 0.1, rocket: 0.15, rail: 0.12 };

/** Unit ball, slightly lumpy, unlit: lit from above and one side, blue shade below (linear colours). */
export function buildSnowballGeometry(detail = 1): BufferGeometry {
  const g = new IcosahedronGeometry(1, detail);
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const lump = 1 + 0.07 * Math.sin(x * 7 + y * 3) * Math.cos(z * 6 - y * 4);
    pos.setXYZ(i, x * lump, y * lump, z * lump);
    const k = Math.min(1, Math.max(0, 0.45 + 0.5 * y + 0.22 * x + 0.12 * z));
    colors[i * 3] = 0.16 + 0.76 * k;
    colors[i * 3 + 1] = 0.25 + 0.69 * k;
    colors[i * 3 + 2] = 0.44 + 0.52 * k;
  }
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

export class SnowballTracers {
  /** Same material type as the rockets: no additional shader program. */
  readonly mesh: InstancedMesh;
  // start xyz, unit direction xyz, length, radius, age
  private readonly balls = Array.from({ length: CAPACITY }, () => new Float32Array(9));
  private count = 0;
  private overwrite = 0;
  private readonly m = new Matrix4();

  constructor(private readonly parent: Object3D) {
    this.mesh = new InstancedMesh(buildSnowballGeometry(), new MeshBasicMaterial({ vertexColors: true }), CAPACITY);
    this.mesh.name = 'fx.snowballs';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    const white = new Color(1, 1, 1);
    for (let i = 0; i < CAPACITY; i++) this.mesh.setColorAt(i, white);
    parent.add(this.mesh);
  }

  /** Throws a ball from a to b. When the pool is full the oldest slots are reused. */
  spawn(ax: number, ay: number, az: number, bx: number, by: number, bz: number, weapon: WeaponId): void {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.1) return;
    let b: Float32Array;
    if (this.count < CAPACITY) b = this.balls[this.count++]!;
    else {
      b = this.balls[this.overwrite]!;
      this.overwrite = (this.overwrite + 1) % CAPACITY;
    }
    b[0] = ax; b[1] = ay; b[2] = az;
    b[3] = dx / len; b[4] = dy / len; b[5] = dz / len;
    b[6] = len; b[7] = SNOWBALL_RADIUS[weapon]; b[8] = 0;
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.count) {
      const b = this.balls[i]!;
      b[8]! += dt;
      const s = b[8]! * SNOWBALL_SPEED;
      if (s >= b[6]!) {
        const last = --this.count;
        this.balls[i] = this.balls[last]!;
        this.balls[last] = b;
        continue;
      }
      const r = b[7]!;
      this.m.makeScale(r, r, r).setPosition(b[0]! + b[3]! * s, b[1]! + b[4]! * s, b[2]! + b[5]! * s);
      this.mesh.setMatrixAt(i, this.m);
      i++;
    }
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.count = this.mesh.count = 0;
  }

  dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
  }
}
