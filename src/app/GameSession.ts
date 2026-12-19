// GameSession: everything that lives for one match (ARCHITECTURE §5): collision, world, event bus, views, fx.
// App owns the renderer, rig, input and the frame loop; the session owns the match and its presentation objects.
import { Vector3, type Object3D } from 'three';
import { MAX_STEPS_PER_FRAME, SIM_DT } from '../config/constants';
import type { MatchConfig } from '../config/match';
import type { Settings } from '../config/settings';
import { WEAPONS } from '../config/weapons';
import { EventBus } from '../core/events';
import { FixedStepper } from '../core/loop';
import type { Hand, Vec3T } from '../core/types';
import { DebugDraw } from '../debug/DebugDraw';
import { buildColliders } from '../maps/builders/colliders';
import { MAPS } from '../maps/registry';
import { BotViews } from '../render/BotViews';
import { FxDirector } from '../render/effects/FxDirector';
import { LevelView } from '../render/LevelView';
import type { GameRenderer } from '../render/Renderer';
import { Reticle } from '../render/Reticle';
import { THEMES } from '../render/themes';
import { Viewmodel } from '../render/viewmodels/Viewmodel';
import type { GameEvent } from '../sim/events';
import { CollisionWorld } from '../sim/collision/CollisionWorld';
import { World } from '../sim/World';
import type { PlayerRig } from '../xr/PlayerRig';
import { damageHapticIntensity, type Haptics } from '../xr/haptics';
import { PlayerCommandBuilder } from './playerCommand';

const EVENT_RING = 512;

/** Scripted player input (debug hook / smoke test). Replaces the command builder while set. */
export interface ScriptedInput {
  moveForward: number;
  moveRight: number;
  fireHeld: boolean;
  jumpHeld: boolean;
  /** World-space point to aim at (from the player's eye); null keeps the previous aim direction. */
  aimAt: Vec3T | null;
}

export interface SessionDeps {
  gr: GameRenderer;
  rig: PlayerRig;
  getSettings: () => Settings;
  haptics: Haptics | null;
  /** The controller ray (three controller space) of the dominant hand; hands are assigned to indices at runtime. */
  getDominantRay: () => Object3D;
}

export class GameSession {
  readonly bus = new EventBus<GameEvent>();
  readonly world: World;
  readonly level: LevelView;
  readonly botViews: BotViews;
  readonly viewmodel: Viewmodel;
  readonly reticle: Reticle;
  readonly fx: FxDirector;
  readonly debugDraw: DebugDraw;
  readonly builder: PlayerCommandBuilder;
  readonly stepper = new FixedStepper(SIM_DT, MAX_STEPS_PER_FRAME);
  readonly eventCounts: Record<string, number> = {};
  scripted: ScriptedInput | null = null;
  /** Builder suppression is applied by the App (pause / menus). */
  xr = false;

  private readonly recent: (GameEvent | undefined)[] = new Array<GameEvent | undefined>(EVENT_RING);
  private recentHead = 0;
  private recentCount = 0;
  private readonly tickEvents: GameEvent[] = [];
  private readonly unsubs: (() => void)[] = [];
  private lastHealth = 100;
  private disposed = false;

  private readonly o = new Vector3();
  private readonly d = new Vector3();

  constructor(private readonly deps: SessionDeps, readonly config: MatchConfig) {
    const { gr, rig } = deps;
    const map = MAPS[config.mapId];
    const col = new CollisionWorld(buildColliders(map));
    this.world = new World(map, col, config);
    this.builder = new PlayerCommandBuilder(deps.getSettings);

    gr.setEnvironment(THEMES[map.theme]);
    this.level = new LevelView(map, deps.getSettings().quality);
    gr.scene.add(this.level.group);
    this.debugDraw = new DebugDraw(gr.scene);
    this.debugDraw.setMap(map);
    this.botViews = new BotViews(gr.scene, this.bus);
    this.viewmodel = new Viewmodel(this.bus);
    this.reticle = new Reticle(gr.scene, gr.camera);
    this.fx = new FxDirector(gr.scene, gr.camera, this.bus);
    this.fx.playerMuzzle = (out): boolean => this.viewmodel.getMuzzleWorld(out);
    this.attachViewmodel(false);

    this.unsubs.push(this.bus.onAny((e) => this.record(e)));
    this.unsubs.push(
      this.bus.on('spawn', (e) => {
        const p = this.world.player();
        if (p === null || e.actor !== p.id) return;
        // New body: drop effects, rig smoothing and the vertical spring.
        this.fx.clear();
        rig.resetSmoothing();
        this.lastHealth = p.health;
      }),
    );
    if (deps.haptics !== null) this.subscribeHaptics(deps.haptics);
  }

  /** Enter the countdown. Drains the start events (spawn, matchPhase, countdown) onto the bus. */
  start(): void {
    this.world.start();
    this.drain();
    const p = this.world.player();
    if (p !== null) this.lastHealth = p.health;
  }

  private subscribeHaptics(h: Haptics): void {
    const hand = (): Hand => this.deps.getSettings().dominantHand;
    const other = (): Hand => (hand() === 'left' ? 'right' : 'left');
    const isPlayer = (id: number): boolean => {
      const p = this.world.player();
      return p !== null && p.id === id;
    };
    this.unsubs.push(
      this.bus.on('fire', (e) => {
        if (!isPlayer(e.actor)) return;
        const hp = WEAPONS[e.weapon].haptic;
        h.pulse(hand(), hp.intensity, hp.ms);
      }),
      this.bus.on('damage', (e) => {
        if (!isPlayer(e.victim)) return;
        const lost = Math.max(10, this.lastHealth - e.health);
        this.lastHealth = e.health;
        h.pulseBoth(damageHapticIntensity(lost), 80);
      }),
      this.bus.on('pickup', (e) => {
        if (isPlayer(e.actor)) h.pulse(other(), 0.2, 30);
      }),
    );
  }

  private record(e: GameEvent): void {
    this.eventCounts[e.type] = (this.eventCounts[e.type] ?? 0) + 1;
    this.recent[this.recentHead] = e;
    this.recentHead = (this.recentHead + 1) % EVENT_RING;
    if (this.recentCount < EVENT_RING) this.recentCount++;
  }

  /** The last `n` events (oldest first). Allocates; debug use only. */
  recentEvents(n = EVENT_RING): GameEvent[] {
    const count = Math.min(n, this.recentCount);
    const out: GameEvent[] = [];
    for (let i = count; i > 0; i--) {
      const e = this.recent[(this.recentHead - i + EVENT_RING) % EVENT_RING];
      if (e !== undefined) out.push(e);
    }
    return out;
  }

  private drain(): void {
    const ev = this.tickEvents;
    ev.length = 0;
    this.world.drainEvents(ev);
    for (let i = 0; i < ev.length; i++) this.bus.emit(ev[i]!);
    ev.length = 0;
  }

  /** Writes the local player's command for the next tick (scripted input or the builder). */
  private writePlayerCommand(): void {
    const p = this.world.player();
    if (p === null) return;
    const s = this.scripted;
    if (s === null) {
      this.builder.writeTo(p.cmd);
      return;
    }
    const cmd = p.cmd;
    cmd.tracked = true;
    cmd.moveForward = s.moveForward;
    cmd.moveRight = s.moveRight;
    cmd.moveYaw = 0;
    cmd.jumpHeld = s.jumpHeld;
    cmd.firePressed = s.fireHeld && !cmd.fireHeld;
    cmd.fireHeld = s.fireHeld;
    cmd.head.set(0, 1.6, 0);
    cmd.headYaw = 0;
    cmd.aimOrigin.set(0, 1.6, 0);
    cmd.heightOffset = 0;
    if (s.aimAt !== null) {
      // World direction from the eye to the target, rotated into tracking space (inverse of rigYaw).
      this.d.set(s.aimAt[0] - p.eyePos.x, s.aimAt[1] - p.eyePos.y, s.aimAt[2] - p.eyePos.z);
      if (this.d.lengthSq() > 1e-9) {
        this.d.normalize();
        const c = Math.cos(p.rigYaw), sn = Math.sin(p.rigYaw);
        cmd.aimDir.set(c * this.d.x - sn * this.d.z, this.d.y, sn * this.d.x + c * this.d.z);
      }
    }
  }

  /** Runs exactly `n` sim ticks (no rendering). Returns nothing; events go to the bus. */
  stepSim(n: number): void {
    const world = this.world;
    for (let i = 0; i < n; i++) {
      this.writePlayerCommand();
      world.step();
      this.drain();
    }
  }

  /** Real-time advance: frameDt → ticks via the fixed stepper. Returns the tick count. */
  advance(frameDt: number): number {
    const n = this.stepper.advance(frameDt);
    this.stepSim(n);
    return n;
  }

  /** Moves the viewmodel to the camera (desktop) or the dominant controller ray (XR). */
  attachViewmodel(xr: boolean): void {
    this.xr = xr;
    this.viewmodel.detach();
    if (xr) this.viewmodel.attachToController(this.deps.getDominantRay());
    else this.viewmodel.attachToCamera(this.deps.gr.camera);
  }

  /** Teleports the player's body and rig (debug). Keeps the head above the body. */
  teleportPlayer(x: number, y: number, z: number): void {
    const p = this.world.player();
    if (p === null) return;
    p.pos.set(x, y, z);
    p.prevPos.copy(p.pos);
    p.lastFreePos.copy(p.pos);
    p.vel.set(0, 0, 0);
    const h = p.cmd.head;
    const c = Math.cos(p.rigYaw), s = Math.sin(p.rigYaw);
    p.rigOrigin.set(x - (c * h.x + s * h.z), y, z - (-s * h.x + c * h.z));
    p.prevRigOrigin.copy(p.rigOrigin);
    p.prevRigYaw = p.rigYaw;
    this.deps.rig.resetSmoothing();
  }

  /** Points the player at a world yaw (radians, 0 = −Z) by turning the rig; debug / smoke setup. */
  setPlayerYaw(yawRad: number): void {
    const p = this.world.player();
    if (p === null) return;
    const h = p.cmd.head;
    const c0 = Math.cos(p.rigYaw), s0 = Math.sin(p.rigYaw);
    const hx = p.rigOrigin.x + c0 * h.x + s0 * h.z;
    const hz = p.rigOrigin.z - s0 * h.x + c0 * h.z;
    p.rigYaw = yawRad - p.cmd.headYaw;
    const c = Math.cos(p.rigYaw), s = Math.sin(p.rigYaw);
    p.rigOrigin.x = hx - (c * h.x + s * h.z);
    p.rigOrigin.z = hz - (-s * h.x + c * h.z);
    p.prevRigOrigin.copy(p.rigOrigin);
    p.prevRigYaw = p.rigYaw;
  }

  /**
   * Per render frame, after the sim: rig follow, desktop pitch, view sync/update, reticle.
   * `pitch` is the desktop camera pitch (ignored in XR). No allocations.
   */
  updateViews(alpha: number, dt: number, pitch: number): void {
    const { rig, gr } = this.deps;
    const world = this.world;
    const player = world.player();
    if (player !== null) {
      rig.followActor(player, alpha, dt);
      if (!this.xr) rig.setPitch(pitch);
    }
    rig.root.updateMatrixWorld(true);

    this.botViews.sync(world, alpha);
    this.viewmodel.sync(world, alpha);
    this.fx.sync(world, alpha);
    this.botViews.update(dt);
    this.viewmodel.update(dt);
    this.fx.update(dt);

    if (player !== null) {
      if (this.xr) {
        const ray = this.deps.getDominantRay();
        ray.getWorldPosition(this.o);
        ray.getWorldDirection(this.d);
        this.d.negate(); // three's getWorldDirection returns +Z; the controller ray points down −Z
      } else {
        gr.camera.getWorldPosition(this.o);
        gr.camera.getWorldDirection(this.d);
      }
      const show = this.deps.getSettings().reticle !== 'off';
      if (show) this.reticle.update(world, this.o, this.d, player.id);
      else this.reticle.setVisible(false);
    } else {
      this.reticle.setVisible(false);
    }
  }

  /** True if any actor / rig / camera value is NaN or infinite. */
  hasNaN(): boolean {
    const bad = (v: number): boolean => !Number.isFinite(v);
    for (const a of this.world.actors) {
      if (
        bad(a.pos.x) || bad(a.pos.y) || bad(a.pos.z) || bad(a.vel.x) || bad(a.vel.y) || bad(a.vel.z) ||
        bad(a.health) || bad(a.armor) || bad(a.viewYaw) || bad(a.viewPitch) || bad(a.rigOrigin.x) || bad(a.rigOrigin.y) ||
        bad(a.rigOrigin.z) || bad(a.rigYaw)
      ) return true;
    }
    const e = this.deps.gr.camera.matrixWorld.elements;
    for (let i = 0; i < 16; i++) if (bad(e[i]!)) return true;
    return false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.fx.dispose();
    this.reticle.dispose();
    this.viewmodel.dispose();
    this.botViews.dispose();
    this.debugDraw.dispose();
    this.level.dispose();
    this.bus.clear();
  }
}
