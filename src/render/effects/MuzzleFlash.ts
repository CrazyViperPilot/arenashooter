// Muzzle flashes (ARCHITECTURE §9.1): per flash a star sprite + two crossed quads along the fire direction,
// weapon coloured, ~50 ms, random roll/scale. One additive InstancedMesh (3 instances per flash), one draw call.
import {
  AdditiveBlending,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type DataTexture,
  type Object3D,
} from 'three';
import { fxRand } from './Particles';

export const FLASH_CAPACITY = 8;
export const FLASH_LIFE = 0.05;
const PER_FLASH = 3;

interface Flash {
  x: number; y: number; z: number;
  readonly q: Quaternion; // orientation of the crossed quads (local X along fire dir)
  size: number;
  r: number; g: number; b: number;
  age: number;
}

const X_AXIS = new Vector3(1, 0, 0);

export class MuzzleFlash {
  readonly mesh: InstancedMesh;
  private readonly geo = new PlaneGeometry(1, 1);
  private readonly mat: MeshBasicMaterial;
  private readonly flashes: Flash[] = [];
  private count = 0;
  private overwrite = 0;
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly d = new Vector3();
  private readonly qa = new Quaternion();
  private readonly qb = new Quaternion();
  private readonly qRoll = new Quaternion();
  private readonly c = new Color();
  private static readonly ROLL90 = new Quaternion().setFromAxisAngle(X_AXIS, Math.PI / 2);

  constructor(private readonly parent: Object3D, private readonly camera: Object3D, glow: DataTexture) {
    this.mat = new MeshBasicMaterial({ map: glow, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    this.mesh = new InstancedMesh(this.geo, this.mat, FLASH_CAPACITY * PER_FLASH);
    this.mesh.name = 'fx.muzzle';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.setColorAt(0, this.c.set(0xffffff));
    parent.add(this.mesh);
    for (let i = 0; i < FLASH_CAPACITY; i++) {
      this.flashes.push({ x: 0, y: 0, z: 0, q: new Quaternion(), size: 0.2, r: 1, g: 1, b: 1, age: 0 });
    }
  }

  get activeCount(): number { return this.count; }

  /** (x,y,z): muzzle position, (dx,dy,dz): unit fire direction, size in metres (length of the cross quads). */
  spawn(x: number, y: number, z: number, dx: number, dy: number, dz: number, color: number, size: number): void {
    let f: Flash;
    if (this.count < FLASH_CAPACITY) f = this.flashes[this.count++]!;
    else {
      f = this.flashes[this.overwrite]!;
      this.overwrite = (this.overwrite + 1) % FLASH_CAPACITY;
    }
    f.x = x; f.y = y; f.z = z;
    this.d.set(dx, dy, dz);
    f.q.setFromUnitVectors(X_AXIS, this.d);
    this.qRoll.setFromAxisAngle(X_AXIS, fxRand() * Math.PI);
    f.q.multiply(this.qRoll);
    f.size = size * (0.8 + 0.4 * fxRand());
    this.c.setHex(color);
    f.r = this.c.r; f.g = this.c.g; f.b = this.c.b;
    f.age = 0;
  }

  update(dt: number): void {
    const cq = this.camera.quaternion; // camera is a direct child of the scene
    let i = 0, n = 0;
    while (i < this.count) {
      const f = this.flashes[i]!;
      f.age += dt;
      if (f.age >= FLASH_LIFE) {
        const last = --this.count;
        if (i !== last) { this.flashes[i] = this.flashes[last]!; this.flashes[last] = f; }
        continue;
      }
      const k = 1 - f.age / FLASH_LIFE;
      this.p.set(f.x, f.y, f.z);
      this.c.setRGB(f.r * k, f.g * k, f.b * k);
      // star (billboard)
      const star = f.size * 0.9;
      this.s.set(star, star, 1);
      this.m.compose(this.p, cq, this.s);
      this.mesh.setMatrixAt(n, this.m); this.mesh.setColorAt(n, this.c); n++;
      // crossed quads: long along local X
      this.s.set(f.size * 1.6, f.size * 0.5, 1);
      this.qa.copy(f.q);
      this.m.compose(this.p, this.qa, this.s);
      this.mesh.setMatrixAt(n, this.m); this.mesh.setColorAt(n, this.c); n++;
      this.qb.copy(f.q).multiply(MuzzleFlash.ROLL90);
      this.m.compose(this.p, this.qb, this.s);
      this.mesh.setMatrixAt(n, this.m); this.mesh.setColorAt(n, this.c); n++;
      i++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.count = 0;
    this.mesh.count = 0;
  }

  dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
