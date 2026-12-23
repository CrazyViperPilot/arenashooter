// Simple procedural controller model shown on the off-hand grip (the dominant hand carries the weapon).
import {
  BoxGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  TorusGeometry,
  type Material,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Hand } from '../core/types';
import type { PlayerRig } from './PlayerRig';
import { wristBadgeGeometry } from './wristBadge';

type Dispatcher = {
  addEventListener(t: string, fn: (e: unknown) => void): void;
  removeEventListener(t: string, fn: (e: unknown) => void): void;
};
type ConnectedEvent = { data?: { handedness?: string; hand?: unknown } };

/** Wrist HUD tilt (rad) - must equal the HUD's attachToGrip rotation.x + PI/2 (src/ui/Hud.ts). */
export const HUD_TILT = 0.35;
const ACCENT = 0x35d0ff;

export class ControllerModels {
  private bodyGeo: BufferGeometry | null = null;
  private accentGeo: BufferGeometry | null = null;
  private menuGeo: BufferGeometry | null = null; // accents plus the emblem on the dock
  private readonly accents: Mesh[] = [];
  private badge = false;
  private bodyMat: MeshLambertMaterial | null = null;
  private accentMat: MeshBasicMaterial | null = null;
  private readonly models: [Group, Group];
  private readonly handedness: [string, string] = ['none', 'none'];
  private readonly geos: BufferGeometry[] = [];
  private readonly mats: Material[] = [];
  private readonly cleanups: Array<() => void> = [];
  private dominant: Hand;

  constructor(rig: PlayerRig, dominant: Hand = 'right') {
    this.dominant = dominant;
    this.models = [this.build(), this.build()];
    for (let i = 0; i < 2; i++) {
      const gripGroup = rig.controllerGrip[i]!;
      const grip = gripGroup as unknown as Dispatcher;
      gripGroup.add(this.models[i]!);
      this.models[i]!.visible = false;
      const onConn = (e: unknown): void => {
        const d = (e as ConnectedEvent).data;
        // Hand-tracking sources are ignored for gameplay (§6.1).
        this.handedness[i] = d && !d.hand && d.handedness ? d.handedness : 'none';
        this.refresh();
      };
      const onDisc = (): void => {
        this.handedness[i] = 'none';
        this.refresh();
      };
      grip.addEventListener('connected', onConn);
      grip.addEventListener('disconnected', onDisc);
      this.cleanups.push(() => {
        grip.removeEventListener('connected', onConn);
        grip.removeEventListener('disconnected', onDisc);
        gripGroup.remove(this.models[i]!);
      });
    }
  }

  setDominantHand(h: Hand): void {
    this.dominant = h;
    this.refresh();
  }

  /** Emblem on the wrist dock: shown while a menu hides the wrist HUD. Swaps the geometry, so the model stays at two draw calls. */
  setBadge(on: boolean): void {
    if (on === this.badge) return;
    this.badge = on;
    for (const m of this.accents) m.geometry = on ? this.menuGeo! : this.accentGeo!;
  }

  private refresh(): void {
    const off: Hand = this.dominant === 'right' ? 'left' : 'right';
    for (let i = 0; i < 2; i++) this.models[i]!.visible = this.handedness[i] === off;
  }

  /**
   * Stylised original off-hand controller ("bracer wand"), grip space: -Z toward the fingers, +Y out of the back of the
   * hand, +Z toward the wrist (same convention as the wrist HUD). Two shared draw calls per hand: lit body + glowing accents.
   * Wrist-HUD mount: a dark dock plate with a glowing frame, exactly under the HUD quad (`Hud.attachToGrip`:
   * position (0, 0.045, 0.07), rotation.x -PI/2 + 0.35, 0.14 m wide), so the HUD reads as projected from the bracer.
   */
  private build(): Group {
    const g = new Group();
    if (!this.bodyGeo) {
      const body: BufferGeometry[] = [];
      const accent: BufferGeometry[] = [];
      const put = (list: BufferGeometry[], geo: BufferGeometry, x: number, y: number, z: number, rx = 0, color = 1): void => {
        geo.rotateX(rx);
        geo.translate(x, y, z);
        geo.deleteAttribute('uv');
        const n = geo.getAttribute('position').count;
        geo.setAttribute('color', new Float32BufferAttribute(new Float32Array(n * 3).fill(color), 3));
        list.push(geo);
      };
      const hudTilt = -Math.PI / 2 + HUD_TILT;
      const nrm = [0, Math.cos(HUD_TILT), Math.sin(HUD_TILT)] as const; // HUD plane normal in grip space
      // handle: tapered, leaning (long axis mostly along Z), finger ridges
      put(body, new CylinderGeometry(0.02, 0.0165, 0.115, 8), 0, -0.004, 0.02, Math.PI / 2 - 0.3, 0.8);
      put(body, new CylinderGeometry(0.0215, 0.0215, 0.012, 8), 0, 0.003, -0.012, Math.PI / 2 - 0.3, 0.55);
      put(body, new CylinderGeometry(0.0205, 0.0205, 0.012, 8), 0, -0.012, 0.04, Math.PI / 2 - 0.3, 0.55);
      // head: top plate + front nose
      put(body, new BoxGeometry(0.056, 0.02, 0.08), 0, 0.02, -0.05, 0, 1);
      put(body, new BoxGeometry(0.04, 0.026, 0.03), 0, 0.012, -0.1, 0.25, 0.7);
      // trigger
      put(body, new BoxGeometry(0.014, 0.028, 0.012), 0, -0.014, -0.075, -0.3, 0.55);
      // glowing ring (tracking halo) and controls
      put(accent, new TorusGeometry(0.04, 0.005, 5, 20), 0, 0.04, -0.082, Math.PI / 2 - 0.45);
      put(accent, new CylinderGeometry(0.008, 0.008, 0.01, 8), 0, 0.034, -0.04);
      put(accent, new CylinderGeometry(0.0055, 0.0055, 0.008, 6), 0.016, 0.032, -0.068);
      put(accent, new CylinderGeometry(0.0055, 0.0055, 0.008, 6), -0.016, 0.032, -0.068);
      put(accent, new BoxGeometry(0.03, 0.004, 0.006), 0, 0.023, -0.1, 0.25);
      // wrist dock: plate right under the HUD, two posts down to the handle, glowing frame bars around the HUD quad
      const dx = nrm[0], dy = 0.045 - 0.0055 * nrm[1], dz = 0.07 - 0.0055 * nrm[2];
      put(body, new BoxGeometry(0.17, 0.095, 0.007), dx, dy, dz, hudTilt, 0.7);
      put(body, new BoxGeometry(0.014, 0.03, 0.014), 0.05, 0.022, 0.062, 0, 0.6);
      put(body, new BoxGeometry(0.014, 0.03, 0.014), -0.05, 0.022, 0.062, 0, 0.6);
      const fy = 0.045 - 0.0035 * nrm[1], fz = 0.07 - 0.0035 * nrm[2];
      // frame bars live in the plate plane: local x = along the width, local y = along the height (rotated by hudTilt)
      const bar = (w: number, h: number, ox: number, oy: number): void => {
        const geo = new BoxGeometry(w, h, 0.004);
        geo.translate(ox, oy, 0);
        geo.rotateX(hudTilt);
        geo.translate(0, fy, fz);
        geo.deleteAttribute('uv');
        const n = geo.getAttribute('position').count;
        geo.setAttribute('color', new Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
        accent.push(geo);
      };
      bar(0.17, 0.004, 0, 0.0475);
      bar(0.17, 0.004, 0, -0.0475);
      bar(0.004, 0.095, 0.083, 0);
      bar(0.004, 0.095, -0.083, 0);
      this.bodyGeo = mergeGeometries(body, false);
      this.accentGeo = mergeGeometries(accent, false);
      for (const geo of [...body, ...accent]) geo.dispose();
      const badge = wristBadgeGeometry(ACCENT).rotateX(hudTilt).translate(0, 0.045, 0.07); // the plane of the wrist HUD
      this.menuGeo = mergeGeometries([this.accentGeo.toNonIndexed(), badge], false);
      badge.dispose();
      this.geos.push(this.bodyGeo, this.accentGeo, this.menuGeo);
      this.bodyMat = new MeshLambertMaterial({ vertexColors: true, color: 0x6a7a96, emissive: 0x1c2433 });
      this.accentMat = new MeshBasicMaterial({ vertexColors: true, color: ACCENT, toneMapped: false });
      this.mats.push(this.bodyMat, this.accentMat);
    }
    const bodyMesh = new Mesh(this.bodyGeo, this.bodyMat!);
    const accentMesh = new Mesh(this.accentGeo!, this.accentMat!);
    bodyMesh.frustumCulled = accentMesh.frustumCulled = false;
    bodyMesh.name = 'controller.body';
    accentMesh.name = 'controller.accent';
    this.accents.push(accentMesh);
    g.add(bodyMesh, accentMesh);
    g.name = 'controllerModel';
    return g;
  }

  dispose(): void {
    for (const c of this.cleanups) c();
    this.cleanups.length = 0;
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
