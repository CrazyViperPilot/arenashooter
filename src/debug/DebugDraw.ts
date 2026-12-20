// Debug line rendering (?debug=1): collider bounding boxes and the bot navigation graph (one LineSegments each, one draw call each).
import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, type Object3D } from 'three';
import { navDebugColors, navDebugLines, type NavGraph } from '../ai/navgraph/NavGraph';
import { buildColliders } from '../maps/builders/colliders';
import type { MapDef } from '../maps/MapDef';

const EDGES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7],
];

export class DebugDraw {
  private lines: LineSegments | null = null;
  private navLines: LineSegments | null = null;
  private visible = false;
  private navVisible = false;
  // T5.1: the line objects (and their two shader programs) are only built once they are shown (`?debug=1` / `?nav=1`);
  // an invisible object is still compiled by `renderer.compile`, so a hidden pair cost 2 programs in every match.
  private map: MapDef | null = null;
  private graph: NavGraph | null = null;
  private readonly navMaterial = new LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.85 });
  private readonly material = new LineBasicMaterial({ color: 0xff40ff, depthTest: false, transparent: true, opacity: 0.6 });

  constructor(private readonly parent: Object3D) {}

  /** Remembers `map` for the collider wireframes (replaces any previous ones); built on the first `setVisible(true)`. */
  setMap(map: MapDef): void {
    this.clear();
    this.map = map;
    if (this.visible) this.buildLines(map);
  }

  private buildLines(map: MapDef): void {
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

  /** Remembers the nav graph for the debug lines (walk green, drop amber, jump cyan, pad magenta; the `to` end is dimmed). */
  setNav(graph: NavGraph): void {
    this.clearNav();
    this.graph = graph;
    if (this.navVisible) this.buildNav(graph);
  }

  private buildNav(graph: NavGraph): void {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(navDebugLines(graph), 3));
    geo.setAttribute('color', new BufferAttribute(navDebugColors(graph), 3));
    const lines = new LineSegments(geo, this.navMaterial);
    lines.name = 'debug.nav';
    lines.frustumCulled = false;
    lines.renderOrder = 21;
    lines.visible = this.navVisible;
    this.parent.add(lines);
    this.navLines = lines;
  }

  setVisible(v: boolean): void {
    this.visible = v;
    if (v && this.lines === null && this.map !== null) this.buildLines(this.map);
    if (this.lines) this.lines.visible = v;
  }

  setNavVisible(v: boolean): void {
    this.navVisible = v;
    if (v && this.navLines === null && this.graph !== null) this.buildNav(this.graph);
    if (this.navLines) this.navLines.visible = v;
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

  private clearNav(): void {
    if (!this.navLines) return;
    this.navLines.removeFromParent();
    this.navLines.geometry.dispose();
    this.navLines = null;
  }

  dispose(): void {
    this.clear();
    this.clearNav();
    this.map = null;
    this.graph = null;
    this.material.dispose();
    this.navMaterial.dispose();
  }
}
