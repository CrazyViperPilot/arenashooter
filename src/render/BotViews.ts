// BotViews (greybox, M1): every non-player actor is one instance of a capsule-robot body + visor + held weapon.
// Instanced meshes are shared by all actors (draw calls: body, visor, 5 weapons). No per-frame allocations.
import {
  CapsuleGeometry,
  Color,
  BoxGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type Object3D,
} from 'three';
import { BOT_EYE_HEIGHT, HIT_RADIUS, HULL_HEIGHT, MAX_ACTORS } from '../config/constants';
import type { EventBus } from '../core/events';
import type { WeaponId } from '../core/types';
import { WEAPON_ORDER } from '../core/types';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/World';
import { interpVec3 } from './interp';
import { buildBotWeapon } from './viewmodels/weaponModels';

export const HIT_FLASH_TIME = 0.08;
const BODY_SHADE = 0.55;
const AXIS_Y = new Vector3(0, 1, 0);
const AXIS_X = new Vector3(1, 0, 0);
const ONE = new Vector3(1, 1, 1);

export class BotViews {
  private readonly parent: Object3D;
  private readonly body: InstancedMesh;
  private readonly visor: InstancedMesh;
  private readonly weaponMeshes: Record<WeaponId, InstancedMesh>;
  private readonly weaponCounts: Record<WeaponId, number> = { pulse: 0, shotgun: 0, plasma: 0, rocket: 0, rail: 0 };
  private readonly flash = new Float32Array(MAX_ACTORS * 4);
  private readonly unsub: () => void;
  private readonly ownGeometry: (CapsuleGeometry | BoxGeometry)[] = [];
  private readonly ownMaterial: (MeshLambertMaterial | MeshBasicMaterial)[] = [];

  // scratch
  private readonly pos = new Vector3();
  private readonly qYaw = new Quaternion();
  private readonly qPitch = new Quaternion();
  private readonly tmp = new Vector3();
  private readonly mBase = new Matrix4();
  private readonly mHead = new Matrix4();
  private readonly mLocal = new Matrix4();
  private readonly mOut = new Matrix4();
  private readonly color = new Color();
  private readonly white = new Color(1, 1, 1);

  constructor(parent: Object3D, bus: EventBus<GameEvent>) {
    this.parent = parent;
    const cap = MAX_ACTORS;

    const bodyGeo = new CapsuleGeometry(HIT_RADIUS - 0.02, HULL_HEIGHT - 2 * (HIT_RADIUS - 0.02), 3, 10);
    bodyGeo.translate(0, HULL_HEIGHT / 2, 0);
    const visorGeo = new BoxGeometry(0.3, 0.09, 0.12);
    const bodyMat = new MeshLambertMaterial({ color: 0xffffff });
    const visorMat = new MeshBasicMaterial({ color: 0xffffff });
    this.ownGeometry.push(bodyGeo, visorGeo);
    this.ownMaterial.push(bodyMat, visorMat);

    this.body = this.makeInstanced(bodyGeo, bodyMat, cap);
    this.visor = this.makeInstanced(visorGeo, visorMat, cap);
    this.weaponMeshes = {} as Record<WeaponId, InstancedMesh>;
    for (const id of WEAPON_ORDER) {
      const proto = buildBotWeapon(id);
      this.weaponMeshes[id] = this.makeInstanced(proto.geometry, proto.material as MeshLambertMaterial, cap);
    }

    this.unsub = bus.on('damage', (e) => {
      if (e.victim >= 0 && e.victim < this.flash.length) this.flash[e.victim] = HIT_FLASH_TIME;
    });
  }

  private makeInstanced(geometry: InstancedMesh['geometry'], material: InstancedMesh['material'], cap: number): InstancedMesh {
    const m = new InstancedMesh(geometry, material, cap);
    m.count = 0;
    m.frustumCulled = false;
    m.setColorAt(0, this.white); // allocates instanceColor once
    this.parent.add(m);
    return m;
  }

  /** Per render frame: write interpolated transforms/colours for all live non-player actors. */
  sync(world: World, alpha: number): void {
    let n = 0;
    for (const id of WEAPON_ORDER) this.weaponCounts[id] = 0;
    const actors = world.actors;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i]!;
      if (a.kind === 'player' || !a.alive || n >= MAX_ACTORS) continue;
      interpVec3(this.pos, a.prevPos, a.pos, alpha);
      const yaw = a.viewYaw; // viewYaw has no prev value: shown as-is
      const f = a.id < this.flash.length ? this.flash[a.id]! / HIT_FLASH_TIME : 0;

      this.qYaw.setFromAxisAngle(AXIS_Y, yaw);
      this.mBase.compose(this.pos, this.qYaw, ONE);
      this.body.setMatrixAt(n, this.mBase);

      const eye = a.eyeHeight > 0 ? a.eyeHeight : BOT_EYE_HEIGHT;
      this.qPitch.setFromAxisAngle(AXIS_X, a.viewPitch);
      // head frame: base * translate(0, eye - 0.05, 0) * rotX(pitch)
      this.tmp.set(0, eye - 0.05, 0);
      this.mLocal.compose(this.tmp, this.qPitch, ONE);
      this.mHead.multiplyMatrices(this.mBase, this.mLocal);
      // visor sits in front of the face
      this.tmp.set(0, 0, -(HIT_RADIUS - 0.02) * 0.95);
      this.qPitch.identity();
      this.mLocal.compose(this.tmp, this.qPitch, ONE);
      this.mOut.multiplyMatrices(this.mHead, this.mLocal);
      this.visor.setMatrixAt(n, this.mOut);

      // held weapon: shoulder pivot follows pitch, hand offset to the right-front
      this.tmp.set(0.24, -0.22, -0.18);
      this.mLocal.compose(this.tmp, this.qPitch.identity(), ONE);
      this.mOut.multiplyMatrices(this.mHead, this.mLocal);
      const wm = this.weaponMeshes[a.weapon];
      const wi = this.weaponCounts[a.weapon]++;
      wm.setMatrixAt(wi, this.mOut);

      // colours
      this.color.setHex(a.color);
      this.body.setColorAt(n, this.tintFlash(this.color.multiplyScalar(BODY_SHADE), f));
      this.color.setHex(a.color);
      this.visor.setColorAt(n, this.tintFlash(this.color, f));
      n++;
    }
    this.body.count = n;
    this.visor.count = n;
    this.body.instanceMatrix.needsUpdate = true;
    this.visor.instanceMatrix.needsUpdate = true;
    if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true;
    if (this.visor.instanceColor) this.visor.instanceColor.needsUpdate = true;
    for (const id of WEAPON_ORDER) {
      const wm = this.weaponMeshes[id];
      wm.count = this.weaponCounts[id];
      wm.instanceMatrix.needsUpdate = true;
    }
  }

  private tintFlash(c: Color, f: number): Color {
    return f > 0 ? c.lerp(this.white, f) : c;
  }

  update(dt: number): void {
    const fl = this.flash;
    for (let i = 0; i < fl.length; i++) if (fl[i]! > 0) fl[i] = Math.max(0, fl[i]! - dt);
  }

  dispose(): void {
    this.unsub();
    this.parent.remove(this.body, this.visor);
    this.body.dispose();
    this.visor.dispose();
    for (const id of WEAPON_ORDER) {
      this.parent.remove(this.weaponMeshes[id]);
      this.weaponMeshes[id].dispose(); // geometry/material are shared weaponModels caches (disposeWeaponModels())
    }
    for (const g of this.ownGeometry) g.dispose();
    for (const m of this.ownMaterial) m.dispose();
  }
}
