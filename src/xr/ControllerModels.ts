// Simple procedural controller model shown on the off-hand grip (the dominant hand carries the weapon).
import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  TorusGeometry,
  type Material,
  type BufferGeometry,
} from 'three';
import type { Hand } from '../core/types';
import type { PlayerRig } from './PlayerRig';

type Dispatcher = {
  addEventListener(t: string, fn: (e: unknown) => void): void;
  removeEventListener(t: string, fn: (e: unknown) => void): void;
};
type ConnectedEvent = { data?: { handedness?: string; hand?: unknown } };

export class ControllerModels {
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

  private refresh(): void {
    const off: Hand = this.dominant === 'right' ? 'left' : 'right';
    for (let i = 0; i < 2; i++) this.models[i]!.visible = this.handedness[i] === off;
  }

  private build(): Group {
    const g = new Group();
    const body = new MeshBasicMaterial({ color: 0x1b2230, toneMapped: false });
    const accent = new MeshBasicMaterial({ color: 0x35d0ff, toneMapped: false });
    this.mats.push(body, accent);
    const handle = new CylinderGeometry(0.017, 0.02, 0.1, 10);
    const head = new BoxGeometry(0.05, 0.02, 0.07);
    const ring = new TorusGeometry(0.045, 0.006, 6, 16);
    this.geos.push(handle, head, ring);
    const hMesh = new Mesh(handle, body);
    hMesh.rotation.x = Math.PI / 2 - 0.35;
    const topMesh = new Mesh(head, body);
    topMesh.position.set(0, 0.02, -0.07);
    const ringMesh = new Mesh(ring, accent);
    ringMesh.rotation.x = Math.PI / 2 - 0.5;
    ringMesh.position.set(0, 0.03, -0.1);
    g.add(hMesh, topMesh, ringMesh);
    return g;
  }

  dispose(): void {
    for (const c of this.cleanups) c();
    this.cleanups.length = 0;
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
