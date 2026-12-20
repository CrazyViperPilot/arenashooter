// Maps simulation events (ARCHITECTURE §4.11 / docs/INTEGRATION_NOTES) to sounds. Construct it BEFORE `world.start()`
// drains its first events (countdown 3 / spawn) or those are missed. The player's own weapon sounds are spatialised at
// the muzzle (controller), the player's footsteps are −12 dB, hit marker / kill confirm / hurt are non-spatial.
import { Vector3 } from 'three';
import type { EventBus } from '../core/events';
import type { PickupKind, SurfaceKind, Vec3T, WeaponId } from '../core/types';
import type { GameEvent } from '../sim/events';
import type { Projectile, World } from '../sim/World';
import type { AudioEngine, PlayOptions, VoiceHandle } from './AudioEngine';
import type { SfxId } from './synth/recipes';

export interface GameAudioOptions {
  /** World position of the player's weapon muzzle (e.g. `Viewmodel.getMuzzleWorld`). False = unavailable. */
  getOwnMuzzle?: ((out: Vector3) => boolean) | null;
}

const FIRE_SFX: Record<WeaponId, SfxId> = {
  pulse: 'pulse_fire', shotgun: 'shotgun_fire', plasma: 'plasma_fire', rocket: 'rocket_fire', rail: 'rail_fire',
};
/** Pitch of the weapon-raise clunk per weapon (heavier guns lower). */
const RAISE_RATE: Record<WeaponId, number> = { pulse: 1.1, shotgun: 0.85, plasma: 1.0, rocket: 0.75, rail: 0.95 };

const PRI_OWN = 90;
const PRI_EXPLOSION = 80;
const PRI_OWN_EXPLOSION = 85;

interface RocketLoop {
  id: number;
  proj: Projectile;
  handle: VoiceHandle;
}

export class GameAudio {
  getOwnMuzzle: ((out: Vector3) => boolean) | null;
  private readonly unsubs: (() => void)[] = [];
  private readonly ownPos = new Vector3();
  private readonly tmp = new Vector3();
  private readonly loops: RocketLoop[] = [];
  private lastHurt = -1;
  private lastHit = -1;
  private impactWindow = -1;
  private impactCount = 0;
  private pendingHit = 0;
  private pendingKill = false;
  private ownPosValid = false;

  constructor(
    private readonly engine: AudioEngine,
    bus: EventBus<GameEvent>,
    private readonly world: World,
    opts: GameAudioOptions = {},
  ) {
    this.getOwnMuzzle = opts.getOwnMuzzle ?? null;
    const u = this.unsubs;
    u.push(
      bus.on('fire', (e) => this.onFire(e)),
      bus.on('hitscan', (e) => this.onHitscan(e)),
      bus.on('projectileFired', (e) => this.onProjectileFired(e)),
      bus.on('projectileHit', (e) => this.onProjectileHit(e)),
      bus.on('damage', (e) => this.onDamage(e)),
      bus.on('kill', (e) => this.onKill(e)),
      bus.on('pickup', (e) => this.onPickup(e)),
      bus.on('pickupRespawn', (e) => this.onPickupRespawn(e)),
      bus.on('jumpPad', (e) => this.onJumpPad(e)),
      bus.on('jump', (e) => this.onJump(e)),
      bus.on('land', (e) => this.onLand(e)),
      bus.on('footstep', (e) => this.onFootstep(e)),
      bus.on('weaponSwitch', (e) => this.onWeaponSwitch(e)),
      bus.on('reload', (e) => this.onReload(e)),
      bus.on('dryFire', (e) => this.onDryFire(e)),
      bus.on('weaponReady', (e) => this.onWeaponReady(e)),
      bus.on('spawn', (e) => this.onSpawn(e)),
      bus.on('countdown', (e) => this.onCountdown(e)),
      bus.on('matchEnd', () => this.onMatchEnd()),
    );
  }

  // -------------------------------------------------------------------------------------------------------------

  /** Per frame after the sim events were drained, before `engine.update`. */
  update(_dt: number): void {
    this.refreshOwnPos();
    // rocket flight loops end with their projectile
    for (let i = this.loops.length - 1; i >= 0; i--) {
      const l = this.loops[i]!;
      if (!l.proj.active || l.proj.id !== l.id || !this.engine.isPlaying(l.handle)) {
        this.engine.stop(l.handle, 0.06);
        this.loops.splice(i, 1);
      }
    }
    // hit feedback is decided per frame: a kill replaces the hit marker
    if (this.pendingKill) {
      this.engine.play('kill_confirm', { bus: 'sfx', priority: PRI_OWN, noJitter: true });
      this.lastHit = this.engine.now;
    } else if (this.pendingHit > 0) {
      const a = this.pendingHit;
      this.engine.play('hit_marker', { bus: 'sfx', priority: PRI_OWN, rate: 0.92 + Math.min(a, 100) / 100 * 0.32, noJitter: true });
      this.lastHit = this.engine.now;
    }
    this.pendingKill = false;
    this.pendingHit = 0;
  }

  /** Stops loops and unsubscribes. */
  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    for (const l of this.loops) this.engine.stop(l.handle, 0.05);
    this.loops.length = 0;
  }

  // -------------------------------------------------------------------------------------------------------------

  private playerId(): number {
    const p = this.world.player();
    return p !== null ? p.id : -1;
  }

  private at(p: Vec3T): Vector3 {
    return this.tmp.set(p[0], p[1], p[2]);
  }

  private refreshOwnPos(): boolean {
    this.ownPosValid = this.getOwnMuzzle !== null && this.getOwnMuzzle(this.ownPos);
    return this.ownPosValid;
  }

  /** Options for a sound coming from the player's own weapon (follows the muzzle; falls back to `fallback`). */
  private own(fallback: Vec3T | null, extra: PlayOptions = {}): PlayOptions {
    if (this.refreshOwnPos()) return { ...extra, followPos: this.ownPos, priority: extra.priority ?? PRI_OWN };
    const p = this.world.player();
    const pos = fallback !== null ? this.at(fallback) : p !== null ? this.tmp.copy(p.eyePos) : this.tmp.set(this.ownPos.x, this.ownPos.y, this.ownPos.z);
    return { ...extra, pos, priority: extra.priority ?? PRI_OWN };
  }

  private actorPos(id: number, out: Vector3, lift = 0): Vector3 {
    const a = this.world.actors[id];
    if (a !== undefined) out.set(a.pos.x, a.pos.y + lift, a.pos.z);
    return out;
  }

  // ---- weapons ----------------------------------------------------------------------------------------------

  private onFire(e: Extract<GameEvent, { type: 'fire' }>): void {
    const sfx = FIRE_SFX[e.weapon];
    if (e.actor === this.playerId()) {
      this.engine.play(sfx, this.own(e.origin, { priority: PRI_OWN }));
      if (e.weapon === 'shotgun') this.engine.play('shotgun_pump', this.own(e.origin, { delay: 0.42, volume: 0.9 }));
      else if (e.weapon === 'rail') this.engine.play('rail_charge', this.own(e.origin, { delay: 0.18, priority: 70, noJitter: true }));
    } else {
      this.engine.play(sfx, { pos: this.at(e.origin) });
    }
  }

  private impactBudget(): boolean {
    const t = this.engine.now;
    if (t - this.impactWindow > 0.08) { this.impactWindow = t; this.impactCount = 0; }
    return ++this.impactCount <= 3;
  }

  private onHitscan(e: Extract<GameEvent, { type: 'hitscan' }>): void {
    if (e.hitActor >= 0) {
      // Flesh hits by others give a soft positional cue; the player's own hits are covered by the hit marker.
      if (e.actor !== this.playerId() && this.impactBudget()) this.engine.play('impact_energy', { pos: this.at(e.to), volume: 0.45 });
      return;
    }
    if (e.surface === null || !this.impactBudget()) return;
    const p = this.at(e.to);
    const mine = e.actor === this.playerId();
    const base: PlayOptions = { pos: p, priority: mine ? 60 : 50 };
    if (e.weapon === 'rail') {
      this.engine.play('impact_energy', { ...base, volume: 1.2, rate: 0.85 });
      if (Math.random() < 0.5) this.engine.play('ricochet', { ...base, volume: 0.9 });
      return;
    }
    this.playSurfaceImpact(e.surface, base, e.weapon === 'shotgun' ? 0.75 : 1);
    if (e.weapon === 'pulse' && Math.random() < 0.1) this.engine.play('ricochet', { ...base, volume: 0.7 });
  }

  private playSurfaceImpact(s: SurfaceKind, base: PlayOptions, vol: number): void {
    switch (s) {
      case 'energy': this.engine.play('impact_energy', { ...base, volume: vol }); break;
      case 'concrete': this.engine.play('impact_metal', { ...base, volume: vol * 0.8, rate: 0.78 }); break;
      case 'grate': this.engine.play('impact_metal', { ...base, volume: vol, rate: 1.12 }); break;
      case 'metal': this.engine.play('impact_metal', { ...base, volume: vol }); break;
    }
  }

  private onProjectileFired(e: Extract<GameEvent, { type: 'projectileFired' }>): void {
    if (e.weapon !== 'rocket') return;
    let proj: Projectile | null = null;
    const list = this.world.projectiles;
    for (let i = 0; i < list.length; i++) {
      const p = list[i]!;
      if (p.active && p.id === e.id) { proj = p; break; }
    }
    if (proj === null) return;
    const mine = e.owner === this.playerId();
    const h = this.engine.play('rocket_flight', { followPos: proj.pos, priority: mine ? 85 : 65, volume: mine ? 0.8 : 1 });
    if (h >= 0) this.loops.push({ id: e.id, proj, handle: h });
  }

  private onProjectileHit(e: Extract<GameEvent, { type: 'projectileHit' }>): void {
    for (let i = this.loops.length - 1; i >= 0; i--) {
      if (this.loops[i]!.id === e.id) {
        this.engine.stop(this.loops[i]!.handle, 0.03);
        this.loops.splice(i, 1);
      }
    }
    const mine = e.owner === this.playerId();
    if (e.weapon === 'rocket') {
      this.engine.play('explosion', { pos: this.at(e.pos), priority: mine ? PRI_OWN_EXPLOSION : PRI_EXPLOSION });
    } else if (e.weapon === 'plasma') {
      this.engine.play('plasma_impact', { pos: this.at(e.pos), priority: mine ? 60 : 50 });
    }
  }

  // ---- damage / kills -----------------------------------------------------------------------------------------

  private onDamage(e: Extract<GameEvent, { type: 'damage' }>): void {
    const me = this.playerId();
    if (me < 0) return;
    const t = this.engine.now;
    if (e.victim === me) {
      if (t - this.lastHurt >= 0.12) {
        this.lastHurt = t;
        this.engine.play('hurt', { bus: 'sfx', priority: PRI_OWN, volume: Math.min(1, 0.5 + e.amount / 60) });
      }
    } else if (e.attacker === me) {
      if (t - this.lastHit >= 0.035) this.pendingHit = Math.max(this.pendingHit, e.amount);
    }
  }

  private onKill(e: Extract<GameEvent, { type: 'kill' }>): void {
    const me = this.playerId();
    if (e.victim === me) {
      this.engine.play('death_bot', { bus: 'sfx', priority: PRI_OWN, volume: 0.6, rate: 0.65 });
      return;
    }
    if (e.killer === me && !e.suicide) this.pendingKill = true;
    this.engine.play('death_bot', { pos: this.actorPos(e.victim, this.tmp, 0.9) });
  }

  // ---- items ------------------------------------------------------------------------------------------------

  private onPickup(e: Extract<GameEvent, { type: 'pickup' }>): void {
    const [id, rate] = pickupSfx(e.kind);
    const mine = e.actor === this.playerId();
    if (mine) {
      this.engine.play(id, { bus: 'sfx', priority: 60, rate, noJitter: false });
      return;
    }
    const pk = this.world.pickups[e.index];
    if (pk !== undefined) this.engine.play(id, { pos: this.tmp.copy(pk.pos), rate, volume: 0.8 });
  }

  private onPickupRespawn(e: Extract<GameEvent, { type: 'pickupRespawn' }>): void {
    const pk = this.world.pickups[e.index];
    if (pk === undefined) return;
    const big = e.kind === 'mega' || e.kind === 'armorHeavy';
    this.engine.play('item_respawn', { pos: this.tmp.copy(pk.pos), volume: big ? 1.6 : 1, ref: big ? 8 : 4, priority: big ? 45 : 30, rate: big ? 0.8 : 1 });
  }

  private onJumpPad(e: Extract<GameEvent, { type: 'jumpPad' }>): void {
    const pad = this.world.pads[e.index];
    if (pad === undefined) return;
    this.engine.play('jumppad', { pos: this.tmp.copy(pad.pos), priority: e.actor === this.playerId() ? 60 : 40 });
  }

  // ---- movement ---------------------------------------------------------------------------------------------

  private onJump(e: Extract<GameEvent, { type: 'jump' }>): void {
    const mine = e.actor === this.playerId();
    this.engine.play('jump', { pos: this.actorPos(e.actor, this.tmp), volume: mine ? 0.5 : 1 });
  }

  private onLand(e: Extract<GameEvent, { type: 'land' }>): void {
    const mine = e.actor === this.playerId();
    const k = Math.min(1, Math.max(0.35, e.speed / 14));
    this.engine.play('land', { pos: this.actorPos(e.actor, this.tmp), volume: (mine ? 0.5 : 1) * k, rate: 1.15 - 0.3 * k });
  }

  private onFootstep(e: Extract<GameEvent, { type: 'footstep' }>): void {
    const mine = e.actor === this.playerId();
    const vol = mine ? 0.25 : 1; // −12 dB for the player's own steps
    const pos = this.actorPos(e.actor, this.tmp);
    switch (e.surface) {
      case 'grate': this.engine.play('footstep_grate', { pos, volume: vol }); break;
      case 'concrete': this.engine.play('footstep_concrete', { pos, volume: vol }); break;
      case 'energy': this.engine.play('footstep_metal', { pos, volume: vol * 0.8, rate: 1.25 }); break;
      case 'metal': this.engine.play('footstep_metal', { pos, volume: vol }); break;
    }
  }

  // ---- weapon handling --------------------------------------------------------------------------------------

  private onWeaponSwitch(e: Extract<GameEvent, { type: 'weaponSwitch' }>): void {
    if (e.actor !== this.playerId()) return;
    const o = this.own(null, { priority: 60 });
    this.engine.play('weapon_switch', { ...o, rate: 1.0 });
    this.engine.play('weapon_raise', { ...o, delay: 0.07, rate: RAISE_RATE[e.weapon] });
  }

  private onReload(e: Extract<GameEvent, { type: 'reload' }>): void {
    const id: SfxId = e.phase === 'start' ? 'reload_start' : 'reload_end';
    if (e.actor === this.playerId()) {
      this.engine.play(id, this.own(null, { priority: 60 }));
    } else {
      this.engine.play(id, { pos: this.actorPos(e.actor, this.tmp, 1.2), volume: 0.7 });
    }
  }

  private onDryFire(e: Extract<GameEvent, { type: 'dryFire' }>): void {
    if (e.actor === this.playerId()) this.engine.play('dry_fire', this.own(null, { priority: 60 }));
  }

  private onWeaponReady(e: Extract<GameEvent, { type: 'weaponReady' }>): void {
    if (e.actor === this.playerId()) this.engine.play('rail_ready', this.own(null, { priority: 60 }));
  }

  // ---- match ------------------------------------------------------------------------------------------------

  private onSpawn(e: Extract<GameEvent, { type: 'spawn' }>): void {
    if (e.actor === this.playerId()) this.engine.play('respawn', { bus: 'sfx', priority: 60, volume: 0.8 });
    else this.engine.play('respawn', { pos: this.at(e.pos), volume: 0.7 });
  }

  private onCountdown(e: Extract<GameEvent, { type: 'countdown' }>): void {
    if (e.seconds > 0) this.engine.play('countdown_beep', { bus: 'ui', noJitter: true, rate: e.seconds === 1 ? 1.12 : 1 });
    else this.engine.play('match_start', { bus: 'ui', noJitter: true });
  }

  private onMatchEnd(): void {
    this.engine.play('match_end', { bus: 'ui', noJitter: true });
  }
}

function pickupSfx(kind: PickupKind): [SfxId, number] {
  switch (kind) {
    case 'health': return ['pickup_health', 1];
    case 'mega': return ['pickup_mega', 1];
    case 'armorShard': return ['pickup_shard', 1];
    case 'armorLight': return ['pickup_armor', 1];
    case 'armorHeavy': return ['pickup_armor', 0.8];
    case 'weaponShotgun': case 'weaponPlasma': case 'weaponRocket': case 'weaponRail': return ['pickup_weapon', 1];
    case 'ammoPulse': case 'ammoShells': case 'ammoCells': case 'ammoRockets': case 'ammoSlugs': return ['pickup_ammo', 1];
  }
}
