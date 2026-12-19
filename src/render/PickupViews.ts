// PickupViews (ARCHITECTURE §9.1): floating, spinning hologram models, one InstancedMesh per model type
// (health, mega, armor, ammo, 4 weapons) + one additive halo InstancedMesh = 9 draw calls. Unavailable pickups are
// not drawn. Respawn / pickup events spawn small sparkle bursts.
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type DataTexture,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WEAPONS } from '../config/weapons';
import type { EventBus } from '../core/events';
import type { PickupKind, WeaponId } from '../core/types';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/World';
import { fxRand, type Particles } from './effects/Particles';
import { buildPickupModel } from './viewmodels/weaponModels';

// PickupState.pos is already the item centre (floor spot + PICKUP_FLOAT_HEIGHT, see sim/pickups.ts).
const SPIN = 1.6; // rad/s
const MAX_PICKUPS = 64;
const GROUPS = ['health', 'mega', 'armor', 'ammo', 'shotgun', 'plasma', 'rocket', 'rail'] as const;
type Group = (typeof GROUPS)[number];

interface KindLook { group: Group; color: number; scale: number; halo: number }

const WEAPON_KIND: Readonly<Partial<Record<PickupKind, WeaponId>>> = {
  weaponShotgun: 'shotgun', weaponPlasma: 'plasma', weaponRocket: 'rocket', weaponRail: 'rail',
  ammoPulse: 'pulse', ammoShells: 'shotgun', ammoCells: 'plasma', ammoRockets: 'rocket', ammoSlugs: 'rail',
};

function look(kind: PickupKind): KindLook {
  switch (kind) {
    case 'health': return { group: 'health', color: 0x5dffd0, scale: 1, halo: 0.9 };
    case 'mega': return { group: 'mega', color: 0xff58e0, scale: 1, halo: 1.6 };
    case 'armorShard': return { group: 'armor', color: 0xffe14a, scale: 0.55, halo: 0.6 };
    case 'armorLight': return { group: 'armor', color: 0xffa83a, scale: 1, halo: 0.9 };
    case 'armorHeavy': return { group: 'armor', color: 0xff3a5a, scale: 1.45, halo: 1.2 };
    case 'weaponShotgun': return { group: 'shotgun', color: 0xffffff, scale: 1, halo: 1 };
    case 'weaponPlasma': return { group: 'plasma', color: 0xffffff, scale: 1, halo: 1 };
    case 'weaponRocket': return { group: 'rocket', color: 0xffffff, scale: 1, halo: 1 };
    case 'weaponRail': return { group: 'rail', color: 0xffffff, scale: 1, halo: 1 };
    default: return { group: 'ammo', color: WEAPONS[WEAPON_KIND[kind] ?? 'pulse'].color, scale: 1, halo: 0.6 };
  }
}

/** Halo colour: weapon colour for weapon pickups, kind colour otherwise. */
function haloColor(kind: PickupKind): number {
  const w = WEAPON_KIND[kind];
  if (w !== undefined) return WEAPONS[w].color;
  return look(kind).color;
}

interface Slot { mesh: InstancedMesh; count: number; offset: Vector3; baseScale: number }

export class PickupViews {
  private readonly slots: Record<Group, Slot>;
  private readonly halos: InstancedMesh;
  private haloCount = 0;
  private readonly geos: BufferGeometry[] = [];
  private readonly mats: Material[] = [];
  private readonly unsub: (() => void)[] = [];
  private time = 0;
  private world: World | null = null;

  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly q = new Quaternion();
  private readonly cq = new Quaternion();
  private readonly tr = new Matrix4();
  private readonly c = new Color();

  constructor(
    private readonly parent: Object3D,
    private readonly camera: Object3D,
    private readonly particles: Particles,
    glow: DataTexture,
    bus: EventBus<GameEvent>,
  ) {
    const solid = new MeshBasicMaterial({ color: 0xffffff });
    this.mats.push(solid);
    const mk = (name: Group, geo: BufferGeometry, mat: Material, offset = new Vector3(), baseScale = 1): Slot => {
      const mesh = new InstancedMesh(geo, mat, MAX_PICKUPS);
      mesh.name = `pickup.${name}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      parent.add(mesh);
      return { mesh, count: 0, offset, baseScale };
    };

    // health: cross of two bars
    const b1 = new BoxGeometry(0.34, 0.1, 0.1), b2 = new BoxGeometry(0.1, 0.34, 0.1), b3 = new BoxGeometry(0.1, 0.1, 0.1);
    const cross = mergeGeometries([b1, b2, b3])!;
    b1.dispose(); b2.dispose(); b3.dispose();
    // mega: large orb
    const orb = new IcosahedronGeometry(0.28, 1);
    // armor: flat octahedron plate
    const plate = new OctahedronGeometry(0.2, 0);
    plate.scale(1, 1.25, 0.45);
    // ammo: small box
    const box = new BoxGeometry(0.22, 0.14, 0.16);
    this.geos.push(cross, orb, plate, box);

    const slots: Partial<Record<Group, Slot>> = {
      health: mk('health', cross, solid),
      mega: mk('mega', orb, solid),
      armor: mk('armor', plate, solid),
      ammo: mk('ammo', box, solid),
    };
    for (const id of ['shotgun', 'plasma', 'rocket', 'rail'] as const) {
      const proto = buildPickupModel(id); // shared geometry/material cache owned by weaponModels: never disposed here
      proto.geometry.computeBoundingBox();
      const bb = proto.geometry.boundingBox!;
      const size = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z, 1e-3);
      const center = bb.getCenter(new Vector3());
      const slot = mk(id, proto.geometry, proto.material as Material, center, 0.6 / size);
      slots[id] = slot;
    }
    this.slots = slots as Record<Group, Slot>;

    const hg = new PlaneGeometry(1, 1);
    const hm = new MeshBasicMaterial({ map: glow, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    this.geos.push(hg);
    this.mats.push(hm);
    this.halos = new InstancedMesh(hg, hm, MAX_PICKUPS);
    this.halos.name = 'pickup.halos';
    this.halos.count = 0;
    this.halos.frustumCulled = false;
    this.halos.renderOrder = 6;
    this.halos.setColorAt(0, this.c.set(0xffffff));
    parent.add(this.halos);

    this.unsub.push(
      bus.on('pickup', (e) => this.burst(e.index, e.kind, 8, 1.6)),
      bus.on('pickupRespawn', (e) => this.burst(e.index, e.kind, 10, 0.8)),
    );
  }

  /** Number of draw calls this component can add (for budgeting). */
  static readonly DRAW_CALLS = 9;

  private burst(index: number, kind: PickupKind, n: number, speed: number): void {
    const pk = this.world?.pickups[index];
    if (!pk) return;
    // particles take display-space values (ShaderMaterial, no colour conversion)
    const hex = haloColor(kind);
    const hr = ((hex >> 16) & 255) / 255, hg = ((hex >> 8) & 255) / 255, hb = (hex & 255) / 255;
    for (let i = 0; i < n; i++) {
      const a = fxRand() * Math.PI * 2, e = fxRand() * 0.8;
      this.particles.emitAdditive(
        pk.pos.x, pk.pos.y, pk.pos.z,
        Math.cos(a) * speed * (0.4 + fxRand()), (0.6 + e) * speed, Math.sin(a) * speed * (0.4 + fxRand()),
        0.5, 0.1, 0.02, hr, hg, hb, 0.9, 2.5, 1.5,
      );
    }
  }

  sync(world: World, _alpha: number): void {
    this.world = world;
    for (const g of GROUPS) this.slots[g].count = 0;
    let nh = 0;
    const cq = this.camera.getWorldQuaternion(this.cq); // world rotation (the camera lives inside the yawed rig)
    const spin = this.time * SPIN;
    const list = world.pickups;
    for (let i = 0; i < list.length && i < MAX_PICKUPS; i++) {
      const pk = list[i]!;
      if (!pk.available) continue;
      const lk = look(pk.kind);
      const slot = this.slots[lk.group];
      const bob = Math.sin(this.time * 2.2 + i * 1.7) * 0.06;
      this.p.set(pk.pos.x, pk.pos.y + bob, pk.pos.z);
      const sc = slot.baseScale * lk.scale * (lk.group === 'mega' ? 1 + 0.12 * Math.sin(this.time * 4 + i) : 1);
      this.s.set(sc, sc, sc);
      this.q.set(0, Math.sin((spin + i) * 0.5), 0, Math.cos((spin + i) * 0.5));
      this.m.compose(this.p, this.q, this.s);
      if (slot.offset.lengthSq() > 0) {
        // recentre the model about its bounding-box centre (offset is in model space, scaled)
        this.m.multiply(this.tr.makeTranslation(-slot.offset.x, -slot.offset.y, -slot.offset.z));
      }
      slot.mesh.setMatrixAt(slot.count, this.m);
      this.c.setHex(lk.color);
      slot.mesh.setColorAt(slot.count, this.c);
      slot.count++;
      // halo
      const hs = lk.halo * (1 + 0.08 * Math.sin(this.time * 3 + i));
      this.s.set(hs, hs, 1);
      this.m.compose(this.p, cq, this.s);
      this.halos.setMatrixAt(nh, this.m);
      this.c.setHex(haloColor(pk.kind));
      this.c.multiplyScalar(0.55);
      this.halos.setColorAt(nh, this.c);
      nh++;
    }
    for (const g of GROUPS) {
      const sl = this.slots[g];
      sl.mesh.count = sl.count;
      sl.mesh.instanceMatrix.needsUpdate = true;
      if (sl.mesh.instanceColor) sl.mesh.instanceColor.needsUpdate = true;
    }
    this.haloCount = nh;
    this.halos.count = nh;
    this.halos.instanceMatrix.needsUpdate = true;
    if (this.halos.instanceColor) this.halos.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    this.time += dt;
  }

  get visibleCount(): number { return this.haloCount; }

  clear(): void {
    for (const g of GROUPS) { this.slots[g].mesh.count = 0; this.slots[g].count = 0; }
    this.halos.count = 0;
    this.haloCount = 0;
  }

  dispose(): void {
    for (const u of this.unsub) u();
    this.unsub.length = 0;
    for (const g of GROUPS) {
      const m = this.slots[g].mesh;
      this.parent.remove(m);
      m.dispose();
    }
    this.parent.remove(this.halos);
    this.halos.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
