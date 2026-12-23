import { InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial, type Object3D } from 'three';
import { MAX_ACTORS } from '../config/constants';
import { smoothstep } from '../core/math';
import type { Contact } from './BotGround';

const CAP = MAX_ACTORS * 2;
/** Drawn floor detail reaches up to 30 mm above the collision floor (tests/render/botShadows.test.ts). */
export const COVER = 0.032;

/** Two soft contacts per actor. Local XY maps to world X,-Z with Y from the
 * receiver plane. Fade to zero just inside each edge, including stair risers. */
export class BotShadows {
  private readonly bounds = new InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
  private readonly opacity = new InstancedBufferAttribute(new Float32Array(CAP), 1);
  private readonly matrix = new Matrix4();
  private readonly material = new ShaderMaterial({
    transparent: true, depthTest: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: `
      attribute vec4 bounds;
      attribute float strength;
      varying vec4 margin;
      varying vec2 offset;
      varying float density;
      void main() {
        offset = position.xy * 2.0;
        margin = bounds + vec4(offset, -offset);
        density = strength;
        mat4 toView = modelViewMatrix * instanceMatrix;
        vec4 p = toView * vec4(position, 1.0);
        // Pull the disc along the line of sight until it lies ${COVER} m higher: floor plates, puddles and marks above the
        // collision floor no longer hide it, and it stays where it was in the picture (for each eye).
        float eye = max(0.0, -dot(toView[3].xyz, viewMatrix[1].xyz));
        p.xyz *= 1.0 - min(${COVER} / max(eye, 0.001), 0.05);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec4 margin;
      varying vec2 offset;
      varying float density;
      void main() {
        float edge = min(min(margin.x, margin.y), min(margin.z, margin.w));
        float r2 = dot(offset, offset);
        float soft = max(0.0, 1.0 - r2);
        float alpha = density * soft * soft * (0.55 + 0.45 * exp(-12.0 * r2));
        gl_FragColor = vec4(0.012, 0.016, 0.026, alpha * smoothstep(0.0, 0.13, edge));
      }`,
  });
  readonly mesh = new InstancedMesh(new PlaneGeometry(), this.material, CAP);

  constructor(parent: Object3D) {
    this.mesh.geometry.setAttribute('bounds', this.bounds);
    this.mesh.geometry.setAttribute('strength', this.opacity);
    this.mesh.name = 'bot.contacts';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }

  begin(): void { this.mesh.count = 0; }

  add(contact: Contact, soleY: number, fade: number): void {
    const { brush, normal, point } = contact;
    if (!brush || fade <= 0) return;
    const h = Math.max(0, soleY - point.y);
    const strength = fade * (1 - smoothstep(0.15, 2.35, h)) / (1 + 3.2 * h);
    if (strength < 0.01) return;
    const { x, y, z } = point;
    let r = 0.49 + h * 0.12;
    // An OBB or a polygonal cylinder also has non-axial vertical planes.
    const pl = brush.planes;
    for (let i = 0; i < pl.length; i += 4) {
      if (pl[i + 1] === 0 && pl[i] && pl[i + 2]) r = Math.min(r, pl[i + 3] - x * pl[i] - z * pl[i + 2]);
    }
    if (r < 0.01) return;
    const slot = this.mesh.count++;
    this.bounds.setXYZW(slot, (x - brush.min.x) / r, (brush.max.z - z) / r,
      (brush.max.x - x) / r, (z - brush.min.z) / r);
    this.opacity.setX(slot, strength * 0.69 * smoothstep(0, 0.23, r));
    const d = 2 * r;
    this.matrix.set(d, 0, 0, x,
      -d * normal.x / normal.y, d * normal.z / normal.y, 1, y + 0.0015,
      0, -d, 0, z,
      0, 0, 0, 1);
    this.mesh.setMatrixAt(slot, this.matrix);
  }

  end(): void {
    this.mesh.instanceMatrix.needsUpdate = this.bounds.needsUpdate = this.opacity.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
