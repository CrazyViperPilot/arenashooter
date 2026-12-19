// Debug line rendering (?debug=1): collider bounding boxes (one LineSegments, one draw call).
import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, type Object3D } from 'three';
import { buildColliders } from '../maps/builders/colliders';
import type { MapDef } from '../maps/MapDef';

const EDGES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7],
];

export class DebugDraw {
  private lines: LineSegments | null = null;
  private visible = false;
  private readonly material = new LineBasicMaterial({ color: 0xff40ff, depthTest: false, transparent: true, opacity: 0.6 });

  constructor(private readonly parent: Object3D) {}

  /** Builds the collider wireframes for `map` (replaces any previous ones). */
  setMap(map: MapDef): void {
    this.clear();
    const brushes = buildColliders(map);
    const pos = new Float32Array(brushes.length * EDGES.length * 6);
    let o = 0;
    for (const b of brushes) {
      for (const [a, c] of EDGES) {
        pos[o++] = a & 1 ? b.max.x : b.min.x;
        pos[o++] = a & 2 ? b.max.y : b.min.y;
        pos[o++] = a & 4 ? b.max.z : b.min.z;
        pos[o++] = c & 1 ? b.max.x : b.min.x;
        pos[o++] = c & 2 ? b.max.y : b.min.y;
        pos[o++] = c & 4 ? b.max.z : b.min.z;
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    const lines = new LineSegments(geo, this.material);
    lines.name = 'debug.colliders';
    lines.frustumCulled = false;
    lines.renderOrder = 20;
    lines.visible = this.visible;
    this.parent.add(lines);
    this.lines = lines;
  }

  setVisible(v: boolean): void {
    this.visible = v;
    if (this.lines) this.lines.visible = v;
  }

  get isVisible(): boolean {
    return this.visible;
  }

  private clear(): void {
    if (!this.lines) return;
    this.lines.removeFromParent();
    this.lines.geometry.dispose();
    this.lines = null;
  }

  dispose(): void {
    this.clear();
    this.material.dispose();
  }
}
