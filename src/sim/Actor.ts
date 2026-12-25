// Actor: player, bot or target dummy (ARCHITECTURE §4.5). Plain class, allocated once per match.
import { Vector3 } from 'three';
import { BOT_EYE_HEIGHT, HIT_RADIUS, HULL_HEIGHT, MAX_HEALTH } from '../config/constants';
import { WEAPONS } from '../config/weapons';
import type { BotTrait } from '../config/survival';
import type { ActorId, PowerKind, SurfaceKind, WeaponId } from '../core/types';
import { createCommand, type ActorCommand } from './ActorCommand';

export type ActorKind = 'player' | 'bot' | 'dummy';
export type WeaponPhase = 'idle' | 'cooldown' | 'lowering' | 'raising' | 'reloading';
export interface WeaponSlot { owned: boolean; mag: number; reserve: number }

function emptySlot(): WeaponSlot {
  return { owned: false, mag: 0, reserve: 0 };
}

export class Actor {
  readonly id: ActorId;
  readonly kind: ActorKind;
  name: string;
  color: number;
  alive = false;
  respawnAt = 0;
  deathTime = 0;
  readonly pos = new Vector3(); // feet centre
  readonly prevPos = new Vector3();
  readonly vel = new Vector3();
  grounded = false;
  readonly groundNormal = new Vector3(0, 1, 0);
  groundSurface: SurfaceKind = 'metal';
  lastGroundedTime = -1;
  jumpBufferUntil = -1;
  padLockUntil = -1;
  padCooldownUntil = -1;
  takeoffSpeed = 0;
  // Tracked rig (player only)
  readonly rigOrigin = new Vector3();
  readonly prevRigOrigin = new Vector3();
  rigYaw = 0;
  prevRigYaw = 0;
  heightOffset = 0;
  // Resolved view (world space, every tick, all kinds)
  eyeHeight = BOT_EYE_HEIGHT;
  readonly eyePos = new Vector3();
  readonly aimOrigin = new Vector3();
  readonly aimDir = new Vector3(0, 0, -1);
  viewYaw = 0;
  viewPitch = 0;
  // Status
  health = 0;
  armor = 0;
  readonly weapons: Record<WeaponId, WeaponSlot>;
  weapon: WeaponId = 'pulse';
  pendingWeapon: WeaponId | null = null;
  lastWeapon: WeaponId = 'pulse';
  weaponPhase: WeaponPhase = 'idle';
  weaponTimer = 0;
  ammoRegenTimer = 0;
  spawnProtectUntil = 0;
  lastAttacker: ActorId = -1;
  lastAttackerTime = -1;
  god = false;
  power: PowerKind | null = null; // active random power-up (sim/powerups.ts)
  powerUntil = 0;
  /** Survival: what this bot brings along (sim/survival.ts sets it before the spawn); null in a deathmatch. */
  trait: BotTrait | null = null;
  /** Health it starts with and keeps; more is only for a while. */
  maxHealth = MAX_HEALTH;
  /** Factor on body and hit shape (a boss is larger). The movement hull stays, so it fits through every door. */
  scale = 1;
  /** Radius of a ball that floats (the Core of the campaign and its anchors), 0 for everybody with legs. `pos` is its lowest point. */
  orb = 0;
  // Score / stats
  frags = 0;
  deaths = 0;
  kills = 0;
  suicides = 0;
  shotsFired = 0;
  shotsHit = 0;
  damageDealt = 0;
  spree = 0;
  multiKill = 0;
  lastKillTime = -1;
  stepAccum = 0; // footstep distance accumulator
  readonly cmd: ActorCommand = createCommand();
  readonly home = new Vector3(); // dummies: fixed spot
  homeYaw = 0;
  // Additions (T1.6, not in §4.5): movement bookkeeping and bot speed scale.
  readonly lastFreePos = new Vector3(); // last position known to be outside solid (stuck recovery)
  lastSpawn = -1; // index into map.spawns of the previous spawn (no immediate repeat)
  moveSpeedScale = 1; // bots: DifficultyProfile.moveSpeedScale (set by the AI task); multiplies world.moveSpeed

  constructor(id: ActorId, kind: ActorKind, name: string, color: number) {
    this.id = id;
    this.kind = kind;
    this.name = name;
    this.color = color;
    this.weapons = { pulse: emptySlot(), shotgun: emptySlot(), plasma: emptySlot(), rocket: emptySlot(), rail: emptySlot() };
  }

  savePrev(): void {
    this.prevPos.copy(this.pos);
    this.prevRigOrigin.copy(this.rigOrigin);
    this.prevRigYaw = this.rigYaw;
  }

  /** Spawn loadout: pulse (mag 40, reserve 80) or a full `only` (variants with one weapon), health 100, armor 0. */
  resetLoadout(only: WeaponId | null = null): void {
    for (const id of Object.keys(this.weapons) as WeaponId[]) {
      const s = this.weapons[id];
      s.owned = false;
      s.mag = 0;
      s.reserve = 0;
    }
    const first = only ?? 'pulse', def = WEAPONS[first], slot = this.weapons[first];
    slot.owned = true;
    slot.mag = def.magSize;
    slot.reserve = only === null ? def.spawnAmmo : def.maxAmmo - def.magSize;
    this.weapon = first;
    this.pendingWeapon = null;
    this.lastWeapon = first;
    this.weaponPhase = 'idle';
    this.weaponTimer = 0;
    this.ammoRegenTimer = 0;
    const t = this.trait;
    this.maxHealth = t === null ? MAX_HEALTH : t.health;
    this.scale = t === null ? 1 : t.scale;
    this.health = this.maxHealth;
    this.armor = t === null ? 0 : t.armor;
    this.power = null;
    if (t !== null && t.kit !== null) this.takeKit(t.kit);
  }

  /** Only these weapons, full; `sim/weapons.ts` never lets them run dry. */
  private takeKit(kit: readonly WeaponId[]): void {
    for (const id of Object.keys(this.weapons) as WeaponId[]) {
      const s = this.weapons[id], def = WEAPONS[id];
      s.owned = kit.includes(id);
      s.mag = s.owned ? def.magSize : 0;
      s.reserve = s.owned ? def.maxAmmo - def.magSize : 0;
    }
    this.weapon = this.lastWeapon = kit[0]!;
  }

  get hitRadius(): number {
    return this.orb > 0 ? this.orb : HIT_RADIUS * this.scale;
  }

  hullCenter(out: Vector3): Vector3 {
    return out.set(this.pos.x, this.pos.y + (this.orb > 0 ? this.orb : HULL_HEIGHT / 2), this.pos.z);
  }

  /** Hit capsule segment endpoints (radius r = hitRadius): a = pos + (0, r, 0); b = pos + (0, eyeHeight + 0.1 - r, 0). */
  capsule(outA: Vector3, outB: Vector3): void {
    outA.set(this.pos.x, this.pos.y + this.hitRadius, this.pos.z);
    outB.set(this.pos.x, this.pos.y + this.eyeHeight + 0.1 - this.hitRadius, this.pos.z);
  }
}
