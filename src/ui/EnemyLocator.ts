// Survival: shows the way to the last enemy of a wave (docs/survival). Out of sight, an arrow on the ring around the view centre
// points where to turn; in front of the player, a marker hangs over the enemy, also behind walls. One draw call while there is
// exactly one enemy, none otherwise. Same material parameters as the reticle and the hit indicators: one shared program.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three';
import { HUD_COLORS } from './hud/tokens';

/** Tangent of the angle around the view centre inside which the marker is used instead of the arrow. */
const IN_VIEW = { desktop: 0.62, xr: 0.5 } as const;
/** Ring of the arrow as tangent of the angle: outside the hit indicators, inside what both eyes see. */
const RING = { desktop: 0.36, xr: 0.53 } as const;
/** Desktop: upwards the ring is flatter, the messages stand there. */
const FLAT_TOP = 0.66;
const ARROW_DISTANCE = { desktop: 1, xr: 2 } as const;
const SIZE = { arrow: 0.055, marker: 0.032 } as const; // tangent of the angle
const ABOVE = 0.55; // m over the eyes
/** Beyond this the marker is drawn at this distance in its direction (the far plane is not the point, stereo depth is flat there). */
const FAR = 40;

// Unit shapes, tip at (0, 1): a chevron with a dark contour around it. Triangles as x, y pairs.
const CONTOUR = [0, 1.42, -1.3, -0.72, -0.9, -1.12, 0, 1.42, -0.9, -1.12, 0, -0.32, 0, 1.42, 0, -0.32, 0.9, -1.12, 0, 1.42, 0.9, -1.12, 1.3, -0.72] as const;
const CHEVRON = [0, 1, -1, -0.68, -0.85, -0.84, 0, 1, -0.85, -0.84, 0, 0, 0, 1, 0, 0, 0.85, -0.84, 0, 1, 0.85, -0.84, 1, -0.68] as const;
const SHAPE = [...CONTOUR, ...CHEVRON];
const VERTS = SHAPE.length / 2;

export type LocatorMode = 'off' | 'arrow' | 'marker';

export class EnemyLocator {
  readonly mesh: Mesh;
  mode: LocatorMode = 'off';
  private readonly geometry = new BufferGeometry();
  private readonly material: MeshBasicMaterial;
  private readonly positions = new Float32Array(VERTS * 3);
  private readonly posAttr: BufferAttribute;
  private readonly inv = new Matrix4();
  private readonly p = new Vector3();
  private xr = false;
  private time = 0;

  constructor(private readonly camera: Object3D) {
    const colors = new Float32Array(VERTS * 4), c = new Color(HUD_COLORS.warn);
    for (let v = 0; v < VERTS; v++) colors.set(v < CONTOUR.length / 2 ? [0.002, 0.002, 0.004, 0.8] : [c.r, c.g, c.b, 1], v * 4);
    this.posAttr = new BufferAttribute(this.positions, 3);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', new BufferAttribute(colors, 4));
    this.material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, side: DoubleSide });
    this.material.forceSinglePass = true;
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = 'enemyLocator';
    this.mesh.renderOrder = 997;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    camera.add(this.mesh);
  }

  setXr(xr: boolean): void {
    this.xr = xr;
  }

  /** Per frame. `target`: feet of the enemy, null = nothing to show; `height` its eye height. The camera's matrix is up to date. */
  update(dt: number, target: Vector3 | null, height: number, reducedMotion: boolean): void {
    if (target === null) {
      this.mode = 'off';
      this.mesh.visible = false;
      return;
    }
    this.time += dt;
    const view = this.xr ? 'xr' : 'desktop', p = this.p;
    p.set(target.x, target.y + height + ABOVE, target.z).applyMatrix4(this.inv.copy(this.camera.matrixWorld).invert());
    const ahead = -p.z, side = Math.hypot(p.x, p.y), bob = reducedMotion ? 0 : 0.12 * Math.sin(this.time * 5);
    if (ahead > 0.3 && side < ahead * IN_VIEW[view]) {
      this.mode = 'marker';
      if (ahead > FAR) p.multiplyScalar(FAR / ahead);
      const s = SIZE.marker * -p.z;
      this.write(p.x, p.y + bob * s, p.z, 0, -s); // the tip points down at the head
    } else {
      this.mode = 'arrow';
      // In front the direction on the screen; behind, left or right is what counts, not how it would be mirrored.
      const y = ahead > 0 ? p.y : Math.min(p.y, 0) - Math.abs(ahead), l = Math.hypot(p.x, y);
      const ux = l < 1e-4 ? 0 : p.x / l, uy = l < 1e-4 ? -1 : y / l;
      const d = ARROW_DISTANCE[view], r = RING[view] * (1 + bob * 0.15) * d, s = SIZE.arrow * d;
      this.write(ux * r, uy * r * (uy > 0 && !this.xr ? FLAT_TOP : 1), -d, ux * s, uy * s);
    }
    this.posAttr.needsUpdate = true;
    this.mesh.visible = true;
  }

  /** Shape at (x, y, z), its tip along (ux, uy), whose length is the size. */
  private write(x: number, y: number, z: number, ux: number, uy: number): void {
    for (let v = 0; v < VERTS; v++) {
      const a = SHAPE[v * 2]!, b = SHAPE[v * 2 + 1]!;
      this.positions[v * 3] = x + b * ux + a * uy;
      this.positions[v * 3 + 1] = y + b * uy - a * ux;
      this.positions[v * 3 + 2] = z;
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
