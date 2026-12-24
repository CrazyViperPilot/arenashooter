// PickupViews (ARCHITECTURE §9.1): floating, spinning hologram models drawn by ONE BatchedMesh (one draw call; every
// model type is a geometry of the batch, unavailable pickups are invisible instances). Halos, power-item light
// shafts (GlowSprites) and pedestal respawn rings (FloorDiscs) add no draw calls of their own. Taking / respawning an
// item spawns sparkle bursts and a shock ring.
import {
  BatchedMesh,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  IcosahedronGeometry,
  Matrix4,
  MeshBasicMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector3,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PICKUP_FLOAT_HEIGHT, PICKUPS } from '../config/pickups';
import { POWER_COLORS, POWER_KINDS, POWER_STAY } from '../config/powerups';
import { WEAPONS } from '../config/weapons';
import { slopeAt } from '../maps/slope';
import type { EventBus } from '../core/events';
import type { PickupKind, WeaponId } from '../core/types';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/World';
import type { FloorDiscs } from './effects/FloorDiscs';
import { T_DOT, T_GLOW, T_STAR, T_STREAK, T_WAVE } from './effects/FxAtlas';
import type { GlowSprites } from './effects/GlowSprites';
import { fxRand, hexRgb, type Particles } from './effects/Particles';
import { buildPowerModel } from './powerModels';
import { buildPickupModel } from './viewmodels/weaponModels';

// PickupState.pos is already the item centre (floor spot + PICKUP_FLOAT_HEIGHT, see sim/pickups.ts).
const SPIN = 1.6; // rad/s
const MAX_PICKUPS = 64;
const PEDESTAL_TOP = 0.09; // pedestal disc is 0.08 m high
// Respawn track (band 0.72..1.0 of the disc) sits on the pedestal's dark inner disc (r 0.33, geometry.ts addPedestal),
// inside the map's accent rim ring (r 0.41): at 0.47 it covered the rim (same hue on foundry) and overhung the 0.45 m edge.
const RING_RADIUS = 0.33;
const GROUPS = ['health', 'mega', 'armor', 'ammo', 'shotgun', 'plasma', 'rocket', 'rail', ...POWER_KINDS] as const;
type Group = (typeof GROUPS)[number];

interface KindLook { group: Group; color: number; scale: number; halo: number; power: boolean; /** Height of the light shaft. */ shaft?: number }

const WEAPON_KIND: Readonly<Partial<Record<PickupKind, WeaponId>>> = {
  weaponShotgun: 'shotgun', weaponPlasma: 'plasma', weaponRocket: 'rocket', weaponRail: 'rail',
  ammoPulse: 'pulse', ammoShells: 'shotgun', ammoCells: 'plasma', ammoRockets: 'rocket', ammoSlugs: 'rail',
};

const LOOKS = new Map<PickupKind, KindLook>();
/** Per-kind look (cached: `look` runs per pickup per frame in sync / write; allocating a fresh object there showed up in the T5.1 sampling). */
function look(kind: PickupKind): KindLook {
  let l = LOOKS.get(kind);
  if (l === undefined) {
    l = buildLook(kind);
    LOOKS.set(kind, l);
  }
  return l;
}

function buildLook(kind: PickupKind): KindLook {
  switch (kind) {
    case 'health': return { group: 'health', color: 0x5dffd0, scale: 1, halo: 0.9, power: false };
    case 'mega': return { group: 'mega', color: 0xff58e0, scale: 1, halo: 1.7, power: true };
    case 'armorShard': return { group: 'armor', color: 0xffe14a, scale: 0.55, halo: 0.6, power: false };
    case 'armorLight': return { group: 'armor', color: 0xffa83a, scale: 1, halo: 0.9, power: false };
    case 'armorHeavy': return { group: 'armor', color: 0xff3a5a, scale: 1.45, halo: 1.3, power: true };
    case 'weaponShotgun': return { group: 'shotgun', color: 0xffffff, scale: 1, halo: 1, power: true };
    case 'weaponPlasma': return { group: 'plasma', color: 0xffffff, scale: 1, halo: 1, power: true };
    case 'weaponRocket': return { group: 'rocket', color: 0xffffff, scale: 1, halo: 1, power: true };
    case 'weaponRail': return { group: 'rail', color: 0xffffff, scale: 1, halo: 1, power: true };
    case 'powerDamage': case 'powerShield': case 'powerDrain': case 'powerAmmo':
      return { group: kind, color: POWER_COLORS[kind], scale: 1.15, halo: 2.3, power: true, shaft: 4.2 };
    default: return { group: 'ammo', color: WEAPONS[WEAPON_KIND[kind] ?? 'pulse'].color, scale: 1, halo: 0.6, power: false };
  }
}

/** Halo colour: weapon colour for weapon pickups, kind colour otherwise. */
function haloColor(kind: PickupKind): number {
  const w = WEAPON_KIND[kind];
  if (w !== undefined) return WEAPONS[w].color;
  return look(kind).color;
}

/** Batch-compatible copy of `src`: position + vertex colour + index only (BatchedMesh needs identical attribute sets). */
function prepare(src: BufferGeometry, tint: number, bake?: { center: Vector3; scale: number }): BufferGeometry {
  const pos = src.getAttribute('position');
  const n = pos.count;
  const out = new BufferGeometry();
  const p = new Float32Array(n * 3);
  const c = new Float32Array(n * 3);
  const col = src.getAttribute('color');
  const k = bake ? bake.scale : 1;
  for (let i = 0; i < n; i++) {
    p[i * 3] = (pos.getX(i) - (bake ? bake.center.x : 0)) * k;
    p[i * 3 + 1] = (pos.getY(i) - (bake ? bake.center.y : 0)) * k;
    p[i * 3 + 2] = (pos.getZ(i) - (bake ? bake.center.z : 0)) * k;
    if (col) { c[i * 3] = col.getX(i); c[i * 3 + 1] = col.getY(i); c[i * 3 + 2] = col.getZ(i); }
    else { c[i * 3] = ((tint >> 16) & 255) / 255; c[i * 3 + 1] = ((tint >> 8) & 255) / 255; c[i * 3 + 2] = (tint & 255) / 255; }
  }
  out.setAttribute('position', new BufferAttribute(p, 3));
  out.setAttribute('color', new BufferAttribute(c, 3));
  const idx = src.getIndex();
  if (idx) out.setIndex(new BufferAttribute(new Uint16Array(idx.array as ArrayLike<number>), 1));
  else {
    const a = new Uint16Array(n);
    for (let i = 0; i < n; i++) a[i] = i;
    out.setIndex(new BufferAttribute(a, 1));
  }
  return out;
}

export class PickupViews {
  private readonly batch: BatchedMesh;
  private readonly material: MeshBasicMaterial;
  private readonly geoId = {} as Record<Group, number>;
  private readonly baseScale = {} as Record<Group, number>;
  private readonly geos: BufferGeometry[] = [];
  private readonly unsub: (() => void)[] = [];
  /** Per pickup index: batch instance id (-1 none) and the kind it was built for. */
  private readonly inst = new Int32Array(MAX_PICKUPS).fill(-1);
  /** Lay of the respawn ring per spot: along the slope on ramps and stairs, else flat on the pedestal. */
  private readonly ringTurn: Quaternion[] = [];
  private readonly ringY: number[] = [];
  private readonly kinds: (PickupKind | null)[] = new Array<PickupKind | null>(MAX_PICKUPS).fill(null);
  private builtCount = 0;
  private builtMap: World['map'] | null = null;
  private visible = 0;
  private time = 0;
  private world: World | null = null;
  // per-frame model transform inputs written by sync, read by write
  private readonly cq = new Quaternion();

  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly q = new Quaternion();
  private readonly qB = new Quaternion();
  private readonly qFlat = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  private readonly qUp = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
  private readonly qCross = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  private readonly c = new Color();
  private readonly rgb = { r: 1, g: 1, b: 1 };

  /** Draw calls this component adds (one batch; halos/rings/shafts ride on shared meshes). */
  static readonly DRAW_CALLS = 1;

  constructor(
    private readonly parent: Object3D,
    private readonly camera: Object3D,
    private readonly particles: Particles,
    bus: EventBus<GameEvent>,
  ) {
    // health: cross of three bars
    const b1 = new BoxGeometry(0.34, 0.1, 0.1), b2 = new BoxGeometry(0.1, 0.34, 0.1), b3 = new BoxGeometry(0.1, 0.1, 0.1);
    const crossG = mergeGeometries([b1, b2, b3])!;
    b1.dispose(); b2.dispose(); b3.dispose();
    // mega: orb; armor: flat octahedron plate; ammo: small box
    const orb = new IcosahedronGeometry(0.28, 1);
    const plate = new OctahedronGeometry(0.2, 0);
    plate.scale(1, 1.25, 0.45);
    const box = new BoxGeometry(0.22, 0.14, 0.16);
    const protos: [Group, BufferGeometry][] = [['health', crossG], ['mega', orb], ['armor', plate], ['ammo', box]];
    for (const k of POWER_KINDS) protos.push([k, buildPowerModel(k)]);
    let nv = 0, ni = 0;
    const prepared: [Group, BufferGeometry][] = [];
    for (const [g, src] of protos) {
      const geo = prepare(src, 0xffffff);
      src.dispose();
      this.baseScale[g] = 1;
      prepared.push([g, geo]);
    }
    for (const id of ['shotgun', 'plasma', 'rocket', 'rail'] as const) {
      const proto = buildPickupModel(id); // shared geometry cache owned by weaponModels: copied, never disposed here
      proto.geometry.computeBoundingBox();
      const bb = proto.geometry.boundingBox!;
      const size = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z, 1e-3);
      const geo = prepare(proto.geometry, 0xffffff, { center: bb.getCenter(new Vector3()), scale: 0.6 / size });
      this.baseScale[id] = 1;
      prepared.push([id, geo]);
    }
    for (const [, g] of prepared) { nv += g.getAttribute('position').count; ni += g.getIndex()!.count; }
    this.material = new MeshBasicMaterial({ vertexColors: true });
    this.batch = new BatchedMesh(MAX_PICKUPS, nv, ni, this.material);
    this.batch.name = 'pickup.batch';
    this.batch.frustumCulled = false;
    this.batch.perObjectFrustumCulled = false;
    this.batch.sortObjects = false;
    this.batch.renderOrder = 2;
    for (const [g, geo] of prepared) {
      this.geoId[g] = this.batch.addGeometry(geo);
      this.geos.push(geo);
    }
    // Create the per-instance colour texture NOW: three keys the program on `batchingColor` (colour texture exists), so
    // creating it lazily in the first `rebuild` (after the load-time precompile, or racing it) compiled a second
    // program for the batch mid-match (T5.1: spire smoke 22 -> 23). A probe instance is added and freed again.
    const probe = this.batch.addInstance(this.geoId[prepared[0]![0]]!);
    this.batch.setColorAt(probe, this.c.setHex(0xffffff));
    this.batch.deleteInstance(probe);
    parent.add(this.batch);

    this.unsub.push(
      bus.on('pickup', (e) => this.taken(e.index, e.kind)),
      bus.on('pickupRespawn', (e) => this.respawned(e.index, e.kind)),
    );
  }

  private taken(index: number, kind: PickupKind): void {
    const pk = this.world?.pickups[index];
    if (!pk) return;
    hexRgb(haloColor(kind), this.rgb);
    const { r, g, b } = this.rgb;
    const P = this.particles;
    P.emitAdditive(pk.pos.x, pk.pos.y, pk.pos.z, 0, 0.4, 0, 0.25, 0.3, 1.1, r, g, b, 0.9, 0, 0, false, T_STAR);
    P.emitAdditive(pk.pos.x, pk.pos.y, pk.pos.z, 0, 0.3, 0, 0.35, 0.3, 1.5, r, g, b, 0.7, 0, 0, false, T_WAVE);
    for (let i = 0; i < 10; i++) {
      const a = fxRand() * Math.PI * 2, e = fxRand() * 0.8;
      P.emitAdditive(
        pk.pos.x, pk.pos.y, pk.pos.z,
        Math.cos(a) * 1.8 * (0.4 + fxRand()), (0.8 + e) * 1.6, Math.sin(a) * 1.8 * (0.4 + fxRand()),
        0.55, 0.06, 0.01, r, g, b, 0.95, 3, 1.2, false, T_STREAK, 0.06,
      );
    }
  }

  private respawned(index: number, kind: PickupKind): void {
    const pk = this.world?.pickups[index];
    if (!pk) return;
    hexRgb(haloColor(kind), this.rgb);
    const { r, g, b } = this.rgb;
    const P = this.particles;
    const fy = pk.pos.y - PICKUP_FLOAT_HEIGHT + PEDESTAL_TOP;
    // ring flash on the pedestal, rising sparkles, a soft pop at the item
    P.emitAdditive(pk.pos.x, pk.pos.y, pk.pos.z, 0, 0, 0, 0.3, 0.2, 1.2, r, g, b, 0.9, 0, 0, false, T_STAR);
    P.emitAdditive(pk.pos.x, fy + 0.05, pk.pos.z, 0, 0.1, 0, 0.45, 0.6, 1.6, r, g, b, 0.6, 0, 0, false, T_WAVE);
    for (let i = 0; i < 8; i++) {
      const a = fxRand() * Math.PI * 2;
      P.emitAdditive(
        pk.pos.x + Math.cos(a) * 0.4, fy, pk.pos.z + Math.sin(a) * 0.4,
        0, 1.2 + fxRand() * 1.2, 0, 0.6, 0.06, 0.01, r, g, b, 0.9, 0, 0.5, false, T_DOT,
      );
    }
  }

  /** Rebuilds the batch instances when the map's pickup kinds changed (new map / restart). */
  private rebuild(list: World['pickups']): void {
    for (let i = 0; i < this.builtCount; i++) {
      const id = this.inst[i]!;
      if (id >= 0) this.batch.deleteInstance(id);
      this.inst[i] = -1;
      this.kinds[i] = null;
    }
    const n = Math.min(list.length, MAX_PICKUPS);
    for (let i = 0; i < n; i++) {
      const pk = list[i]!;
      const lk = look(pk.kind);
      const id = this.batch.addInstance(this.geoId[lk.group]);
      this.batch.setColorAt(id, this.c.setHex(lk.color));
      this.batch.setVisibleAt(id, false);
      this.inst[i] = id;
      this.kinds[i] = pk.kind;
      // On ramps and stairs there is no pedestal: the ring lies along the slope, just above the step edges.
      const pos = this.world?.map.pickups[i]?.pos, slope = pos === undefined ? null : slopeAt(this.world!.map, pos);
      const turn = new Quaternion();
      if (slope !== null) turn.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(-slope.dx, 1, -slope.dz).normalize());
      this.ringTurn[i] = turn.multiply(this.qFlat);
      this.ringY[i] = slope === null ? PEDESTAL_TOP : 0.02 + slope.edge / 2;
    }
    this.builtCount = n;
    this.builtMap = this.world?.map ?? null;
  }

  /** A spot became a power-up or an ammo spot again: only the model and the colour of its instance change. */
  private retype(i: number, kind: PickupKind): void {
    const lk = look(kind), id = this.inst[i]!;
    this.batch.setGeometryIdAt(id, this.geoId[lk.group]);
    this.batch.setColorAt(id, this.c.setHex(lk.color));
    this.kinds[i] = kind;
  }

  sync(world: World, _alpha: number): void {
    this.world = world;
    const list = world.pickups;
    const n = Math.min(list.length, MAX_PICKUPS);
    if (n !== this.builtCount || world.map !== this.builtMap) this.rebuild(list);
    else for (let i = 0; i < n; i++) if (this.kinds[i] !== list[i]!.kind) this.retype(i, list[i]!.kind);
    let vis = 0;
    const spin = this.time * SPIN;
    for (let i = 0; i < n; i++) {
      const pk = list[i]!;
      const id = this.inst[i]!;
      if (!pk.available) { this.batch.setVisibleAt(id, false); continue; }
      vis++;
      this.batch.setVisibleAt(id, true);
      const lk = look(pk.kind);
      const bob = Math.sin(this.time * 2.2 + i * 1.7) * 0.06;
      this.p.set(pk.pos.x, pk.pos.y + bob, pk.pos.z);
      const sc = this.baseScale[lk.group] * lk.scale * (lk.group === 'mega' ? 1 + 0.12 * Math.sin(this.time * 4 + i) : 1);
      this.s.set(sc, sc, sc);
      this.q.set(0, Math.sin((spin + i) * 0.5), 0, Math.cos((spin + i) * 0.5));
      this.m.compose(this.p, this.q, this.s);
      this.batch.setMatrixAt(id, this.m);
    }
    this.visible = vis;
  }

  update(dt: number): void {
    this.time += dt;
  }

  /**
   * Adds halos and light shafts (GlowSprites) and pedestal rings (FloorDiscs) for the current frame;
   * call between their begin() / end() after `sync`.
   */
  write(glow: GlowSprites, discs: FloorDiscs): void {
    const w = this.world;
    if (w === null) return;
    const cq = this.camera.getWorldQuaternion(this.cq);
    const list = w.pickups;
    const n = Math.min(list.length, MAX_PICKUPS);
    for (let i = 0; i < n; i++) {
      const pk = list[i]!;
      const lk = look(pk.kind);
      hexRgb(haloColor(pk.kind), this.rgb);
      const { r, g, b } = this.rgb;
      if (!pk.available) {
        if (pk.respawnAt === Infinity) continue; // left out by the match variant: nothing to wait for
        // pedestal ring refills as the respawn timer runs
        const def = PICKUPS[pk.kind];
        const remaining = Math.max(0, pk.respawnAt - w.time);
        const total = Math.max(def.respawn, remaining, 0.001);
        const fill = Math.min(1, Math.max(0, 1 - remaining / total));
        this.p.set(pk.pos.x, pk.pos.y - PICKUP_FLOAT_HEIGHT + this.ringY[i]!, pk.pos.z);
        this.s.set(RING_RADIUS, RING_RADIUS, 1);
        this.m.compose(this.p, this.ringTurn[i]!, this.s);
        discs.add(this.m, r, g, b, fill);
        continue;
      }
      const bob = Math.sin(this.time * 2.2 + i * 1.7) * 0.06;
      this.p.set(pk.pos.x, pk.pos.y + bob, pk.pos.z);
      const hs = lk.halo * (1 + 0.08 * Math.sin(this.time * 3 + i));
      this.s.set(hs, hs, 1);
      this.m.compose(this.p, cq, this.s);
      glow.add(this.m, r * 0.5, g * 0.5, b * 0.5, T_GLOW);
      if (lk.power) {
        // light shaft from the pedestal up through the item (two crossed vertical streaks)
        const h = lk.shaft ?? 1.9;
        const base = pk.pos.y - PICKUP_FLOAT_HEIGHT + PEDESTAL_TOP;
        this.p.set(pk.pos.x, base + h * 0.5, pk.pos.z);
        this.s.set(h, 0.5, 1);
        const k = 0.2 + 0.06 * Math.sin(this.time * 3 + i);
        this.m.compose(this.p, this.qUp, this.s);
        glow.add(this.m, r * k, g * k, b * k, T_STREAK);
        this.qB.copy(this.qCross).multiply(this.qUp);
        this.m.compose(this.p, this.qB, this.s);
        glow.add(this.m, r * k, g * k, b * k, T_STREAK);
      }
      if (i === w.powerup.slot) {
        // the pedestal ring of a power-up runs down: that long it stays
        this.p.set(pk.pos.x, pk.pos.y - PICKUP_FLOAT_HEIGHT + this.ringY[i]!, pk.pos.z);
        this.s.set(RING_RADIUS, RING_RADIUS, 1);
        discs.add(this.m.compose(this.p, this.ringTurn[i]!, this.s), r, g, b, Math.min(1, Math.max(0, (w.powerup.changeAt - w.time) / POWER_STAY)));
      }
    }
  }

  get visibleCount(): number { return this.visible; }

  /** Instances currently drawn by the batch (for tests / smoke). */
  get batchMesh(): BatchedMesh { return this.batch; }

  clear(): void {
    this.visible = 0;
    for (let i = 0; i < this.builtCount; i++) if (this.inst[i]! >= 0) this.batch.setVisibleAt(this.inst[i]!, false);
  }

  dispose(): void {
    for (const u of this.unsub) u();
    this.unsub.length = 0;
    this.parent.remove(this.batch);
    this.batch.dispose();
    for (const g of this.geos) g.dispose();
    this.material.dispose();
  }
}
