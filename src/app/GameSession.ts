// GameSession: everything that lives for one match (ARCHITECTURE §5): collision, world, event bus, views, fx.
// App owns the renderer, rig, input and the frame loop; the session owns the match and its presentation objects.
import { Vector3, type Object3D } from 'three';
import { MAX_ACTORS, MAX_STEPS_PER_FRAME, SIM_DT } from '../config/constants';
import { BotManager } from '../ai/BotManager';
import { Acoustics } from '../audio/acoustics';
import { GameAudio } from '../audio/GameAudio';
import { generateNavGraph } from '../ai/navgraph/generate';
import { NavGraph } from '../ai/navgraph/NavGraph';
import { PLAYER_COLOR, setBotPalette } from '../config/botNames';
import { ANCHOR_RADIUS } from '../config/campaign';
import { PICKUPS } from '../config/pickups';
import type { MatchConfig } from '../config/match';
import type { Settings } from '../config/settings';
import type { MatchResult } from '../config/records';
import type { ClimbEntry, ClimbRecord, ClimbResult } from '../config/climbRecords';
import { FALL_TIME } from '../config/climb';
import { GhostRecorder, GhostTrack } from '../config/ghost';
import type { RunRecord, RunResult, SurvivalEntry } from '../config/survivalRecords';
import { VARIANTS, type VariantId } from '../config/variants';
import { EventBus } from '../core/events';
import { FixedStepper } from '../core/loop';
import type { Hand, MapId, Vec3T } from '../core/types';
import type { InputActions } from '../input/InputActions';
import { DebugDraw } from '../debug/DebugDraw';
import { buildColliders } from '../maps/builders/colliders';
import { MAPS } from '../maps/registry';
import { BotViews } from '../render/BotViews';
import { CourseView } from '../render/course/CourseView';
import { DroneView } from '../render/course/DroneView';
import { SkylineView } from '../render/course/SkylineView';
import { FxDirector } from '../render/effects/FxDirector';
import { interpVec3 } from '../render/interp';
import { LevelView } from '../render/LevelView';
import type { GameRenderer } from '../render/Renderer';
import { Reticle } from '../render/Reticle';
import { THEMES } from '../render/themes';
import { Viewmodel } from '../render/viewmodels/Viewmodel';
import { Announcements, subtitleFor } from '../ui/Announcements';
import { Hud, hudResolution } from '../ui/Hud';
import { placeBoard, placeRect } from '../ui/hud/layout';
import { createHudStyle } from '../ui/hud/tokens';
import { KillFeed } from '../ui/KillFeed';
import type { Panel, PanelSurface } from '../ui/Panel';
import { matchText, runText } from '../ui/MatchSetup';
import { decisionText, ResultsScreen, type OwnSummary } from '../ui/ResultsScreen';
import { SCORE_SIZE, Scoreboard } from '../ui/Scoreboard';
import { yawOfForward } from '../ui/Pointer';
import { HitIndicators } from '../ui/HitIndicators';
import { EnemyLocator } from '../ui/EnemyLocator';
import { SurvivalResults } from '../ui/SurvivalResults';
import { ClimbResults } from '../ui/ClimbResults';
import { t } from '../i18n/i18n';
import { WeaponWheel } from '../ui/WeaponWheel';
import type { CampaignResults } from '../ui/CampaignResults';
import type { ArenaPreviews } from '../ui/menu/previews';
import { CampaignSession } from './CampaignSession';
import type { Actor } from '../sim/Actor';
import type { GameEvent } from '../sim/events';
import { CollisionWorld } from '../sim/collision/CollisionWorld';
import { autoSwitchOnPickup } from '../sim/weapons';
import { addCore, botSlots, campaignGuide } from '../sim/campaign';
import { climbTime } from '../sim/climb';
import { addDrones } from '../sim/posts';
import { lastEnemy } from '../sim/survival';
import { World } from '../sim/World';
import { FADE_BLACK, Fader } from '../xr/Fader';
import { applyRecenter, type PlayerRig } from '../xr/PlayerRig';
import { Vignette, type VignetteState } from '../xr/Vignette';
import { GameHaptics } from '../xr/GameHaptics';
import type { Haptics } from '../xr/haptics';
import type { AppAudio } from './AppAudio';
import { MatchTally } from './matchTally';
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
  /** The grip space of the off hand (wrist HUD mount). */
  getOffhandGrip: () => Object3D;
  /** App-wide audio (engine, ambience, announcer); null in tests. */
  audio: AppAudio | null;
  /** Canvas and texture shared by all menus (results screen); an own one without it. */
  menuSurface?: PanelSurface;
  /** Pictures of the arenas, for the briefing after a chapter. */
  previews?: ArenaPreviews;
}

/** Per-map data that survives rematches: static collision and the bot navigation graph (generated once per map load). */
export interface MapAssets {
  mapId: MapId;
  /** Gravity the graph was made for (VariantDef.gravity). */
  gravity: number;
  col: CollisionWorld;
  nav: NavGraph;
  /** Wall-clock cost of the nav generation in ms (diagnostics). */
  navMs: number;
}

export function buildMapAssets(mapId: MapId, variant: VariantId): MapAssets {
  const map = MAPS[mapId];
  const col = new CollisionWorld(buildColliders(map));
  const t0 = performance.now();
  const nav = map.course === undefined ? generateNavGraph(map, col, { variant }) : new NavGraph([], []); // nobody walks the course: guards keep their posts, drones fly
  return { mapId, gravity: VARIANTS[variant].gravity, col, nav, navMs: performance.now() - t0 };
}

const DEG = Math.PI / 180;
const DUMMY_COLOR = 0xff8a3d;
/** Seconds the finished match stays on screen (announcement, last kill) before the results screen opens. */
export const RESULTS_DELAY = 2.5;
const FOLLOW_SNAP = (35 * Math.PI) / 180;
const FOLLOW_RATE = 8;
const PANEL_ORDER = 50;

/** XR placement around the lazily following view: direction (rad, left / up positive), distance (m), size factor. */
interface FollowedPanel { yaw: number; pitch: number; dist: number; scale: number }
const MESSAGES_XR: FollowedPanel = { yaw: 0, pitch: 0.24, dist: 2, scale: 1.35 };
const FEED_XR: FollowedPanel = { yaw: -0.39, pitch: 0.17, dist: 2, scale: 1.6 };
/** The radio stands where subtitles do, below the line of sight. */
const RADIO_XR: FollowedPanel = { yaw: 0, pitch: -0.34, dist: 2, scale: 1.35 };
/** Announcer lines whose sim event has no on-screen announcement (`announcementFor`): shown as a subtitle when enabled. */

/** Debug override for the weapon wheel (desktop has no wheel input). */
export interface WheelOverride {
  held: boolean;
  x: number;
  y: number;
}

/** High-water marks of the effect pools (perf review). */
export interface FxPeaks {
  additive: number;
  alpha: number;
  beams: number;
}

export class GameSession {
  readonly bus = new EventBus<GameEvent>();
  readonly world: World;
  readonly level: LevelView;
  readonly botViews: BotViews;
  readonly viewmodel: Viewmodel;
  readonly reticle: Reticle;
  readonly fx: FxDirector;
  readonly gameAudio: GameAudio | null;
  private readonly gameHaptics: GameHaptics | null;
  readonly bots: BotManager;
  /** Shared look of all HUD panels; `applySettings` changes it in place. */
  private readonly hudStyle = createHudStyle();
  readonly hud: Hud;
  readonly wheel = new WeaponWheel(this.hudStyle);
  readonly killFeed: KillFeed;
  readonly announcements: Announcements;
  readonly scoreboard = new Scoreboard(this.hudStyle);
  readonly results: ResultsScreen;
  /** Survival only: the end of the run, and the arrow to the last enemy of a wave. */
  readonly runResults: SurvivalResults | null;
  readonly locator: EnemyLocator | null;
  /** Climb only: what moves on the course, the city below, and the screen at the end. */
  readonly course: CourseView | null;
  private readonly skyline: SkylineView | null;
  private readonly drones: DroneView | null;
  readonly climbResults: ClimbResults | null;
  /** Campaign only: radio, the Core and the screen after a chapter. */
  readonly campaign: CampaignSession | null;
  private readonly ghost = new GhostRecorder();
  readonly hitIndicators: HitIndicators;
  readonly vignette: Vignette;
  readonly fader = new Fader();
  readonly debugDraw: DebugDraw;
  readonly builder: PlayerCommandBuilder;
  readonly stepper = new FixedStepper(SIM_DT, MAX_STEPS_PER_FRAME);
  readonly eventCounts: Record<string, number> = {};
  scripted: ScriptedInput | null = null;
  /** Debug / screenshots: desktop camera pitch (rad) that replaces the mouse pitch while set. */
  pitchOverride: number | null = null;
  wheelOverride: WheelOverride | null = null;
  /** Debug: force the scoreboard on / off (null = follow the input). */
  scoreboardOverride: boolean | null = null;
  /** Set by the `matchEnd` event; the App opens the results screen RESULTS_DELAY seconds later. */
  matchEnded: { winner: number; draw: boolean } | null = null;
  readonly tally = new MatchTally();
  /** Set by the App when it has stored the finished match. */
  own: OwnSummary | null = null;
  /** The same for a survival run; `extraLives`: it had too many lives to count. */
  ownRun: { best: SurvivalEntry; news: readonly RunRecord[] } | null = null;
  extraLives = false;
  /** The same for a climb; `before`: best time until then. */
  ownClimb: { best: ClimbEntry; news: readonly ClimbRecord[]; before: number | null } | null = null;
  private overtime = false;
  /** Kill events / suicides seen on the bus (smoke test). */
  killCount = 0;
  suicideCount = 0;
  readonly peaks: FxPeaks = { additive: 0, alpha: 0, beams: 0 };
  /** Builder suppression is applied by the App (pause / menus). */
  xr = false;

  private readonly recent: (GameEvent | undefined)[] = new Array<GameEvent | undefined>(EVENT_RING);
  private recentHead = 0;
  private recentCount = 0;
  private readonly tickEvents: GameEvent[] = [];
  private readonly unsubs: (() => void)[] = [];
  private disposed = false;
  private followYaw = 0;
  private followActive = false;
  private followInit = false;
  private scoreboardShown = false;
  /** Desktop panels are placed; reset when the layout has to be computed again. */
  private placed = false;
  private hudScale = 1;
  private menuOpen = false;
  private lastWheelHighlight: string | null = null;
  /** The first `spawn` of the match (inside `start()`) must not blink: the App fade covers it. */
  private started = false;
  /** Dominant hand the viewmodel / wrist HUD are currently attached for. */
  private attachedHand: Hand = 'right';
  /** `renderer.info.programs.length` right after the precompile (set by the App; smoke compares it with the match end). */
  programsAtStart = 0;

  private readonly o = new Vector3();
  private readonly d = new Vector3();
  private readonly head = new Vector3();
  private readonly fwd = new Vector3();
  private readonly scoreHeader = { title: '', fragLimit: 0, clock: 0, overtime: false, line: undefined as string | undefined };
  private lineKey = -1;
  private readonly vignetteState: VignetteState = { speed: 0, moveSpeed: 1, turnRate: 0, airborne: false };

  /** `level`: the arena's visible part when the caller built it already (loading screen); the session owns it from then on. */
  constructor(private readonly deps: SessionDeps, readonly config: MatchConfig, assets: MapAssets, level?: LevelView) {
    const { gr, rig } = deps;
    const map = MAPS[config.mapId];
    const ss = hudResolution(gr.renderer.domElement.height, gr.renderer.xr.isPresenting);
    this.hud = new Hud(this.hudStyle, ss);
    this.killFeed = new KillFeed(this.hudStyle, ss, map.lava !== undefined);
    this.announcements = new Announcements(this.hudStyle, ss, map.lava !== undefined);
    this.results = new ResultsScreen(this.hudStyle, deps.menuSurface);
    const survival = config.mode === 'survival';
    this.runResults = survival ? new SurvivalResults(deps.menuSurface) : null;
    this.world = new World(map, assets.col, config);
    this.wheel.endless = this.world.variant.weapon !== null;
    this.builder = new PlayerCommandBuilder(deps.getSettings);

    // Actors in id order: player (0), bots, dummies. BotManager before world.start() (T3.9 wiring notes).
    const world = this.world;
    if (!config.spectate) world.addActor('player', 'YOU', PLAYER_COLOR);
    const botPalette = deps.getSettings().botPalette; // arena-aware identity colours (T5.3), fixed for the match
    setBotPalette(botPalette, map.theme);
    this.bots = new BotManager(world, assets.nav, config.difficulty, config.seed);
    this.bots.addBots(botSlots(config)); // a wave only wakes them up, nothing is built during a run
    const spots = map.dummySpots ?? [];
    const nd = Math.min(config.dummies, spots.length, Math.max(0, MAX_ACTORS - world.actors.length));
    for (let i = 0; i < nd; i++) {
      const spot = spots[i]!;
      const d = world.addActor('dummy', `DUMMY ${i + 1}`, DUMMY_COLOR);
      d.home.set(spot.pos[0], spot.pos[1], spot.pos[2]);
      d.homeYaw = spot.yawDeg * DEG;
    }

    gr.setEnvironment(THEMES[map.theme]);
    this.level = level ?? new LevelView(map, deps.getSettings().quality);
    gr.scene.add(this.level.group);
    this.course = world.climb === null ? null : new CourseView(gr.scene, world.climb, deps.getSettings().quality);
    this.skyline = world.climb === null ? null : new SkylineView(THEMES[map.theme].sky.day!);
    if (this.skyline !== null) gr.scene.add(this.skyline.mesh);
    this.climbResults = world.climb === null ? null : new ClimbResults(deps.menuSurface);
    if (world.climb !== null) this.announcements.climb = { splits: [], clock: config.clock, targets: world.climb.hit.length };
    if (world.climb !== null && world.climb.posts !== null) addDrones(world, world.climb.posts);
    if (world.campaign !== null) addCore(world, world.campaign); // before the views: they need every actor
    this.debugDraw = new DebugDraw(gr.scene);
    this.debugDraw.setMap(map);
    this.debugDraw.setNav(assets.nav);
    const christmas = deps.getSettings().christmas; // look of the whole match
    this.botViews = new BotViews(gr.scene, this.bus, world, christmas);
    this.botViews.setPatterns(botPalette === 'colorblind');
    this.viewmodel = new Viewmodel(this.bus);
    this.reticle = new Reticle(gr.scene, gr.camera);
    this.fx = new FxDirector(gr.scene, gr.camera, this.bus, christmas);
    this.campaign = world.campaign === null ? null : new CampaignSession({
      scene: gr.scene, camera: gr.camera, world, bus: this.bus, audio: deps.audio, getSettings: deps.getSettings, style: this.hudStyle, resolution: ss,
      menuSurface: deps.menuSurface, previews: deps.previews ?? null, announcements: this.announcements, fx: this.fx,
    });
    this.drones = world.climb === null || world.climb.posts === null ? null : new DroneView(gr.scene, gr.camera, world, world.climb.posts, this.bus, this.fx);
    this.fx.setQuality(deps.getSettings().quality); // before the precompile: the pooled light changes the light count
    this.fx.playerMuzzle = (out, frame): boolean => this.viewmodel.getMuzzleWorld(out, frame);
    this.fx.actorMuzzle = (id, out, frame): boolean => this.botViews.getMuzzleWorld(id, out, frame);
    this.reticle.connect(this.bus, 0);
    // Audio: GameAudio must exist BEFORE `world.start()` drains the first events (countdown 3 / spawn).
    const audio = deps.audio;
    this.gameAudio = audio === null ? null : new GameAudio(audio.engine, this.bus, world, { getOwnMuzzle: (o): boolean => this.viewmodel.getMuzzleWorld(o), acoustics: new Acoustics(world.map, world.col) });
    this.hitIndicators = new HitIndicators(gr.camera, this.bus, 0);
    this.locator = survival || world.campaign !== null ? new EnemyLocator(gr.camera) : null;
    this.vignette = new Vignette(deps.getSettings().vignette);
    this.vignette.attachTo(gr.camera);
    this.fader.attachTo(gr.camera);
    for (const p of this.panels()) {
      p.mesh.renderOrder = PANEL_ORDER;
      p.setDepthTest(false);
    }
    this.scoreboard.mesh.renderOrder = PANEL_ORDER + 5;
    this.attachToRig(false);

    this.unsubs.push(this.bus.onAny((e) => this.record(e)));
    const nameOf = (id: number): string => this.world.actors[id]?.name ?? '?';
    this.unsubs.push(
      this.bus.onAny((e) => this.announcements.onEvent(e, nameOf, this.world.player()?.id ?? -1)),
      this.bus.on('kill', (e) => { if (this.world.actors[e.victim]?.orb === ANCHOR_RADIUS) return; this.killFeed.pushKill(e, this.world.actors, this.world.player()?.id ?? -1); }),
      this.bus.onAny((e) => {
        const id = this.world.player()?.id ?? -1;
        if (world.campaign !== null) {
          if (e.type === 'chapter' && e.part === 'commander') audio?.announcer?.enqueue('wave_boss');
          if (e.type === 'matchEnd' && e.winner < 0) { audio?.announcer?.onEvent({ ...e, winner: id + 1 }, id); return; } // a defeat, not a run
        }
        audio?.announcer?.onEvent(world.climb !== null && e.type === 'matchEnd' ? { ...e, winner: id } : e, id); // whoever is back down has won
      }),
      this.bus.on('kill', (e) => this.tally.onKill(e, this.world.player()?.id ?? -1, this.world.player()?.spree ?? 0)),
      this.bus.on('matchEnd', (e) => {
        this.matchEnded = { winner: e.winner, draw: e.draw };
      }),
      this.bus.on('matchPhase', (e) => {
        if (e.phase === 'overtime') this.overtime = true;
      }),
    );
    this.unsubs.push(
      this.bus.on('spawn', (e) => {
        const p = this.world.player();
        if (p === null || e.actor !== p.id) return;
        // New body: drop effects, rig smoothing and the vertical spring; stick locomotion faces the spawn direction.
        this.builder.anchorBodyToHead();
        this.fx.clear();
        this.hitIndicators.clear();
        rig.resetSmoothing();
        // Respawn blink (not for the match-start spawn: the App fade-in covers that).
        if (this.started) void this.fader.respawn();
      }),
      this.bus.on('fall', () => void this.fader.fadeTo(FADE_BLACK, 1, FALL_TIME * 0.8)), // the depth never comes closer than this
      this.bus.on('courseStart', () => this.ghost.clear()),
      this.bus.on('kill', (e) => {
        const p = this.world.player();
        if (p !== null && e.victim === p.id) void this.fader.death();
      }),
      this.bus.on('dryFire', (e) => {
        if (e.actor === this.world.player()?.id) this.hud.weapon.dry.fire();
      }),
      this.bus.on('pickup', (e) => {
        const p = this.world.player();
        if (p === null || e.actor !== p.id) return;
        const w = PICKUPS[e.kind].weapon;
        if (w !== undefined) autoSwitchOnPickup(p, w, deps.getSettings().autoSwitch);
      }),
      this.bus.on('damage', (e) => {
        const p = this.world.player();
        if (p === null || e.victim !== p.id) return;
        // `amount` = health + armor actually removed (armor absorbs part of every hit); floor keeps chip damage felt.
        this.vignette.damageFlash(e.amount);
      }),
    );
    this.gameHaptics = deps.haptics === null ? null : new GameHaptics(deps.haptics, this.bus, world, (): Hand => deps.getSettings().dominantHand);
    if (audio !== null) {
      audio.onSubtitle = (text, id): void => {
        const sub = subtitleFor(id, text, this.deps.getSettings().subtitles);
        if (sub !== null) this.announcements.show(sub.text, sub.style, sub.seconds);
      };
    }
    this.applySettings();
  }

  /** Enter the countdown. Drains the start events (spawn, matchPhase, countdown) onto the bus. */
  start(): void {
    this.world.start();
    this.drain();
    this.started = true;
  }

  private record(e: GameEvent): void {
    this.eventCounts[e.type] = (this.eventCounts[e.type] ?? 0) + 1;
    if (e.type === 'kill') {
      this.killCount++;
      if (e.suicide || e.killer === e.victim || e.killer < 0) this.suicideCount++;
    }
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
    this.bots.onEvents(ev); // hearing, damage, deaths, spawns: every tick
    ev.length = 0;
  }

  /** Locomotion is simulated: alive and neither countdown nor match end (`World.step`). */
  private playerCanMove(p: { readonly alive: boolean }): boolean {
    const phase = this.world.match.phase;
    return p.alive && phase !== 'countdown' && phase !== 'ended';
  }

  /** Writes the local player's command for the next tick (scripted input or the builder). */
  private writePlayerCommand(): void {
    const p = this.world.player();
    if (p === null) return;
    const s = this.scripted;
    if (s === null) {
      this.builder.writeTo(p.cmd, this.playerCanMove(p));
      const rc = this.builder.takeRecenter();
      if (rc !== null) applyRecenter(p, rc);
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
      this.bots.update();
      world.step();
      this.drain();
      this.recordWay();
    }
  }

  /** The way of this climb, kept as the ghost if it becomes the best one. */
  private recordWay(): void {
    const s = this.world.climb, p = this.world.actors[0];
    if (s !== null && p !== undefined && s.phase === 'run') this.ghost.add(s.seconds, p.pos.x, p.pos.y, p.pos.z, p.viewYaw);
  }

  /** The best climb so far: its ghost climbs along, its times stand beside the checkpoints. */
  setBestClimb(best: ClimbEntry | null): void {
    if (this.course === null || best === null || !this.config.clock) return;
    this.course.track = GhostTrack.unpack(best.ghost);
    this.announcements.climb = { splits: best.splits, clock: true, targets: this.world.climb!.hit.length };
  }

  /** Real-time advance: frameDt → ticks via the fixed stepper. Returns the tick count. */
  advance(frameDt: number): number {
    const n = this.stepper.advance(frameDt);
    this.stepSim(n);
    return n;
  }

  /**
   * Re-mounts everything that depends on the presentation mode: viewmodel (camera / dominant controller), wrist HUD
   * (camera / off-hand grip), weapon wheel (camera / scene) and the comfort vignette level.
   */
  attachToRig(xr: boolean): void {
    this.xr = xr;
    this.attachedHand = this.deps.getSettings().dominantHand;
    this.viewmodel.detach();
    if (xr) {
      this.viewmodel.attachToController(this.deps.getDominantRay());
      this.hud.attachToGrip(this.deps.getOffhandGrip());
      this.wheel.attachToScene(this.deps.gr.scene);
    } else {
      this.viewmodel.attachToCamera(this.deps.gr.camera);
      this.hud.attachToCamera(this.deps.gr.camera);
      this.wheel.attachToCamera(this.deps.gr.camera);
    }
    this.mountPanels(xr);
    this.applySettings();
  }

  /**
   * Kill feed, announcements and scoreboard: desktop = camera children at fixed screen positions (set per frame from the
   * aspect), XR = world-space panels placed by `updatePanels` (lazy yaw follow, scoreboard world-locked while held).
   */
  private mountPanels(xr: boolean): void {
    const { gr } = this.deps;
    for (const p of this.panels()) {
      p.mesh.removeFromParent();
      if (xr) gr.scene.add(p.mesh);
      else gr.camera.add(p.mesh);
      p.mesh.rotation.set(0, 0, 0);
    }
    this.hitIndicators.setXr(xr);
    this.locator?.setXr(xr);
    this.placed = false;
    this.followInit = false;
    this.scoreboardShown = false;
    this.scoreboard.setVisible(false);
  }

  private panels(): Panel[] {
    const list: Panel[] = [this.killFeed, this.announcements, this.scoreboard];
    if (this.campaign !== null) list.push(this.campaign.panel);
    return list;
  }

  /** Per frame: panel placement, scoreboard hold, redraws. */
  private updatePanels(dt: number, actions: InputActions | null): void {
    const { gr } = this.deps;
    const cam = gr.camera;
    if (this.xr) {
      cam.getWorldPosition(this.head);
      cam.getWorldDirection(this.fwd);
      const yaw = yawOfForward(this.fwd);
      if (!this.followInit) {
        this.followInit = true;
        this.followYaw = Number.isNaN(yaw) ? 0 : yaw;
        this.followActive = false;
      } else if (!Number.isNaN(yaw)) {
        let diff = yaw - this.followYaw;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        if (Math.abs(diff) > FOLLOW_SNAP) this.followActive = true;
        if (this.followActive) {
          this.followYaw += diff * Math.min(1, dt * FOLLOW_RATE);
          if (Math.abs(diff) < 0.03) this.followActive = false;
        }
      }
      // Above and to the upper right of the line of sight: the central field stays free for the fight.
      this.placeFollowed(this.announcements.mesh, MESSAGES_XR);
      this.placeFollowed(this.killFeed.mesh, FEED_XR);
      if (this.campaign !== null) this.placeFollowed(this.campaign.panel.mesh, RADIO_XR);
    } else {
      if (this.hud.placeDesktop(cam.fov, cam.aspect) || !this.placed) {
        this.placed = true;
        placeRect(this.announcements.mesh, 'announce', this.hud.layout, cam.fov);
        placeRect(this.killFeed.mesh, 'feed', this.hud.layout, cam.fov);
        if (this.campaign !== null) placeRect(this.campaign.panel.mesh, 'radio', this.hud.layout, cam.fov);
        placeBoard(this.scoreboard.mesh, SCORE_SIZE, this.hud.layout, cam.fov);
      }
    }

    const held = !this.menuOpen && this.world.climb === null && (this.scoreboardOverride ?? (actions !== null && actions.scoreboardHeld));
    if (held !== this.scoreboardShown) {
      this.scoreboardShown = held;
      this.scoreboard.setVisible(held);
      if (held && this.xr) {
        // World-locked 1.5 m ahead of the head, facing it.
        cam.getWorldPosition(this.head);
        cam.getWorldDirection(this.fwd);
        const yaw = yawOfForward(this.fwd);
        const y = Number.isNaN(yaw) ? this.followYaw : yaw;
        const m = this.scoreboard.mesh;
        m.position.set(this.head.x - Math.sin(y) * 1.5, this.head.y - 0.05, this.head.z - Math.cos(y) * 1.5);
        m.rotation.set(0, y, 0);
        m.scale.setScalar(1);
      }
    }
    if (held) {
      const world = this.world;
      const m = world.match;
      this.scoreHeader.title = MAPS[this.config.mapId].name;
      this.scoreHeader.fragLimit = this.config.mode === 'deathmatch' ? this.config.fragLimit : 0;
      this.syncSurvivalLine();
      this.syncClimbLine();
      this.scoreHeader.overtime = m.phase === 'overtime';
      this.scoreHeader.clock = this.hud.match.clock.seconds;
      this.scoreboard.sync(world.actors, world.player()?.id ?? -1, this.scoreHeader);
      this.scoreboard.update(dt);
    }
    this.killFeed.update(dt);
    this.announcements.update(dt);
    // Empty panels cost no draw call.
    this.killFeed.mesh.visible = this.killFeed.active;
    this.announcements.mesh.visible = this.announcements.active && !this.menuOpen && !held;
    if (this.campaign !== null) {
      this.campaign.radio.update(dt);
      this.campaign.panel.update(dt);
      this.campaign.panel.mesh.visible = this.campaign.panel.active && !this.menuOpen && !held;
    }
  }

  /** Footer of the scoreboard in survival: the wave and what is left of it. */
  private syncSurvivalLine(): void {
    const s = this.hud.match.survival;
    if (!s.on) return;
    const key = s.shownWave * 1000 + s.enemies;
    if (key === this.lineKey) return;
    this.lineKey = key;
    this.scoreHeader.line = `${s.title} - ${t('{n} ENEMY|{n} ENEMIES', { n: s.enemies })}`;
  }

  /** The same on the climb: how far, how many falls, how many targets. */
  private syncClimbLine(): void {
    const s = this.world.climb;
    if (s === null) return;
    const key = (s.checkpoint * 1000 + s.falls) * 100 + s.hits;
    if (key === this.lineKey) return;
    this.lineKey = key;
    // nobody to compare with on a climb: no scoreboard there
  }

  /** "Checkpoint 4/15, 2 falls" */
  climbLine(): string {
    const s = this.world.climb;
    return s === null ? '' : `${t('Checkpoint {n}/{all}', { n: s.checkpoint, all: s.course.checkpoints.length - 1 })}, ${t('{n} fall|{n} falls', { n: s.falls })}`;
  }

  /** A modal menu (pause / results) is up: HUD, announcements and scoreboard step aside, the kill feed stays. */
  setMenuOpen(open: boolean): void {
    this.menuOpen = open;
    if (open) this.gameHaptics?.clear();
    this.hud.setVisible(!open);
    this.announcements.mesh.visible = !open && this.announcements.active;
    if (this.campaign !== null) this.campaign.panel.mesh.visible = !open && this.campaign.panel.active;
    if (open) this.scoreboard.setVisible(false);
    this.scoreboardShown = false;
  }

  private placeFollowed(m: Object3D, at: FollowedPanel): void {
    const yaw = this.followYaw + at.yaw, flat = at.dist * Math.cos(at.pitch);
    m.position.set(this.head.x - Math.sin(yaw) * flat, this.head.y + Math.sin(at.pitch) * at.dist, this.head.z - Math.cos(yaw) * flat);
    m.rotation.set(at.pitch, yaw, 0, 'YXZ'); // faces the head, so both edges are equally far away
    m.scale.setScalar(at.scale * this.deps.getSettings().hudScale);
  }

  /** The player's finished match for the record book; null without a player, or before the end. */
  matchResult(): MatchResult | null {
    const p = this.world.player(), e = this.matchEnded;
    return p === null || e === null ? null : this.tally.result(p, !e.draw && e.winner === p.id, this.world.match.playTime);
  }

  /** The survival run so far; null in a deathmatch and before the first wave. */
  runResult(): RunResult | null {
    const p = this.world.player(), s = this.world.survival;
    if (p === null || s === null || s.wave === 0) return null;
    const r = this.tally.result(p, false, this.world.match.playTime);
    return { wave: s.wave, kills: r.frags, seconds: r.seconds, shots: r.shots, accuracy: r.accuracy };
  }

  /** The finished climb; null on a walk, before the end and for anybody without a body. */
  climbResult(): ClimbResult | null {
    const s = this.world.climb;
    if (s === null || s.phase !== 'done' || this.world.player() === null) return null;
    return { time: climbTime(s), falls: s.falls, targets: s.hits, splits: Array.from(s.splits), ghost: this.ghost.pack() };
  }

  /** The screen after the end of this match. */
  get endScreen(): ResultsScreen | SurvivalResults | ClimbResults | CampaignResults {
    return this.campaign?.results ?? this.climbResults ?? this.runResults ?? this.results;
  }

  private fillRun(screen: SurvivalResults): void {
    const c = this.config, r = this.runResult(), p = this.world.player();
    screen.setRun({
      arena: MAPS[c.mapId].name, rules: runText(c), wave: Math.max(1, r?.wave ?? 1), kills: r?.kills ?? 0, seconds: r?.seconds ?? this.world.match.playTime,
      accuracy: r?.accuracy ?? 0, damage: Math.round(p?.damageDealt ?? 0), spree: this.tally.spree, livesBack: this.world.survival?.livesBack ?? 0,
      news: this.ownRun?.news ?? [], best: this.ownRun?.best ?? null, extraLives: this.extraLives,
    });
  }

  /** Fills the results panel from the final standings. */
  fillResults(): void {
    const climb = this.world.climb;
    if (this.campaign !== null) {
      const r = this.runResult();
      this.campaign.fill(r?.kills ?? 0, r?.accuracy ?? 0);
      return;
    }
    if (this.climbResults !== null && climb !== null) {
      this.climbResults.setClimb({
        place: MAPS[this.config.mapId].name, speed: this.config.moveSpeed, time: climbTime(climb), falls: climb.falls, targets: climb.hits, total: climb.hit.length,
        kills: climb.posts?.kills ?? 0, enemies: climb.posts?.list.length ?? 0,
        news: this.ownClimb?.news ?? [], best: this.ownClimb?.best ?? null, before: this.ownClimb?.before ?? null,
      });
      return;
    }
    if (this.runResults !== null) {
      this.fillRun(this.runResults);
      return;
    }
    const world = this.world;
    const e = this.matchEnded;
    const c = this.config, winner = world.actors.find((a) => a.id === e?.winner), draw = e?.draw ?? true;
    this.results.setResults(world.actors, world.player()?.id ?? -1, e?.winner ?? -1, draw, {
      own: this.own, arena: MAPS[c.mapId].name, opponents: matchText(c), overtime: this.overtime,
      decision: decisionText(draw, this.overtime, winner?.frags ?? 0, c.fragLimit),
    });
  }

  /** The language changed: every panel draws its texts again. */
  redrawTexts(): void {
    this.hud.redraw();
    this.lineKey = -1;
    for (const p of [this.wheel, ...this.panels()]) p.markDirty();
    if (this.matchEnded !== null) this.fillResults();
  }

  /** XR reference space reset (recenter): the next head sample's pose change is absorbed by the rig, not the body. */
  onRecenter(): void {
    this.builder.markRecenter();
  }

  /** Applies settings that can change at runtime: vignette level (XR only), player knockback scale, dominant hand. */
  applySettings(): void {
    const st = this.deps.getSettings();
    if (this.xr && st.dominantHand !== this.attachedHand) this.attachToRig(true); // viewmodel / wrist HUD move to the other hand
    this.vignette.setLevel(this.xr ? st.vignette : 'off');
    this.reticle.configure({ style: st.reticleStyle, xr: this.xr, reducedMotion: st.reducedMotion });
    const look = createHudStyle(st.hudContrast, st.reducedMotion), now = this.hudStyle;
    if (st.hudScale !== this.hudScale || look.plateAlpha !== now.plateAlpha || look.reducedMotion !== now.reducedMotion) {
      this.hudScale = st.hudScale;
      Object.assign(now, look);
      this.hud.applyStyle(st.hudScale);
      this.placed = false;
      for (const p of [this.wheel, ...this.panels(), this.results]) p.markDirty();
    }
    this.world.config.playerKnockbackScale = st.knockback === 'full' ? 1 : st.knockback === 'reduced' ? 0.5 : 0;
  }

  /** Pause dim (XR: the overlay is a DOM element that headsets do not show). */
  setPauseDim(paused: boolean): void {
    void this.fader.fadeTo(FADE_BLACK, paused ? 0.4 : 0, 0.15);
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

  /** Moves any actor (debug / screenshots): bots re-plan from the new spot. */
  teleportActor(id: number, x: number, y: number, z: number): void {
    const a = this.world.actors[id];
    if (a === undefined) return;
    if (a.kind === 'player') {
      this.teleportPlayer(x, y, z);
      return;
    }
    a.pos.set(x, y, z);
    a.prevPos.copy(a.pos);
    a.lastFreePos.copy(a.pos);
    a.vel.set(0, 0, 0);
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
   * Per render frame, after the sim: rig follow, desktop pitch, view sync/update, reticle, HUD, wheel, comfort.
   * `pitch` is the desktop camera pitch (ignored in XR); `actions` the sampled input of this frame (null for forced
   * renders). No allocations.
   */
  updateViews(alpha: number, dt: number, pitch: number, actions: InputActions | null = null): void {
    const { rig, gr } = this.deps;
    const world = this.world;
    const player = world.player();
    if (player !== null) {
      rig.followActor(player, alpha, dt);
      if (!this.xr) rig.setPitch(this.pitchOverride ?? pitch);
    } else {
      this.spectate(dt);
    }
    rig.root.updateMatrixWorld(true);

    this.botViews.sync(world, alpha, dt);
    this.viewmodel.sync(world, alpha);
    this.botViews.update(dt);
    this.viewmodel.update(dt);
    // after both weapon views: projectiles, tracers and flashes start at the muzzles as drawn in this very frame
    this.campaign?.boss?.sync(alpha, dt, world.time);
    this.drones?.sync(alpha, dt, world.time);
    this.fx.sync(world, alpha);
    this.fx.update(dt);
    const pk = this.peaks;
    pk.additive = Math.max(pk.additive, this.fx.particles.additiveCount);
    pk.alpha = Math.max(pk.alpha, this.fx.particles.alphaCount);
    pk.beams = Math.max(pk.beams, this.fx.beams.activeCount);

    gr.camera.getWorldPosition(this.head);
    if (this.course !== null) {
      this.course.sync(alpha, dt, this.head);
      this.deps.audio?.ambience.setLevel(Math.min(1, Math.max(0, (this.head.y - world.map.bounds.min[1] - 50) / 65))); // the wind grows with the height
    }
    if (player !== null) {
      if (this.xr) {
        const ray = this.deps.getDominantRay();
        ray.getWorldPosition(this.o);
        ray.getWorldDirection(this.d);
        this.d.negate(); // three's getWorldDirection returns +Z; the controller ray points down −Z
      } else {
        this.o.copy(this.head);
        gr.camera.getWorldDirection(this.d);
      }
      const show = this.deps.getSettings().reticle !== 'off';
      if (show) this.reticle.update(world, this.o, this.d, player.id);
      else this.reticle.setVisible(false);
    } else {
      this.reticle.setVisible(false);
    }

    // HUD / wheel / hit indicators. `this.d` holds the aim direction; the HUD look-to-expand needs the head forward.
    if (this.xr) gr.camera.getWorldDirection(this.fwd);
    this.hud.sync(dt, world, player?.id ?? -1, this.xr ? this.fwd : null);
    const wo = this.wheelOverride;
    const held = wo !== null ? wo.held : actions !== null && actions.wheelHeld;
    const sx = wo !== null ? wo.x : actions !== null ? actions.wheelStick.x : 0;
    const sy = wo !== null ? wo.y : actions !== null ? actions.wheelStick.y : 0;
    this.wheel.sync(dt, held, sx, sy, player ?? undefined, this.xr ? this.o : null, this.xr ? this.head : null);
    this.viewmodel.setDisplayVisible(!held || !this.xr);
    this.hitIndicators.update(dt);
    if (this.locator !== null) this.locateLast(this.locator, player, dt);
    this.gameHaptics?.update(dt);
    const hl = held ? this.wheel.highlighted : null;
    if (hl !== this.lastWheelHighlight) {
      this.lastWheelHighlight = hl;
      if (hl !== null && this.xr) this.deps.haptics?.wheelDetent(this.deps.getSettings().dominantHand);
    }
    this.updatePanels(dt, actions);

    // Comfort: vignette from player horizontal speed / turn rate / airborne; fader.
    if (player !== null) {
      const speed = world.climb === null ? Math.hypot(player.vel.x, player.vel.z) : player.vel.length(); // the way down is the fast one there
      let turnRate = 0;
      if (actions !== null && dt > 0) {
        if (actions.snapTurn && actions.turnDelta !== 0) {
          this.vignette.snapTurnPulse();
          if (this.xr && this.deps.getSettings().snapBlink) this.vignette.snapTurnBlink();
        }
        else turnRate = Math.abs(actions.turnDelta + (this.playerCanMove(player) ? actions.gazeTurnDelta : 0)) / dt;
      }
      this.vignetteState.speed = speed;
      this.vignetteState.moveSpeed = world.moveSpeed;
      this.vignetteState.turnRate = turnRate;
      this.vignetteState.airborne = !player.grounded;
      this.vignette.update(dt, this.vignetteState);
    }
    this.fader.update(dt);
  }

  /** The way to the last enemy, as long as the player is alive to go there. */
  private locateLast(locator: EnemyLocator, player: Actor | null, dt: number): void {
    const id = player !== null && player.alive && !this.menuOpen ? (this.world.campaign !== null ? campaignGuide(this.world, this.world.campaign) : lastEnemy(this.world)) : -1, a = id < 0 ? null : this.world.actors[id]!;
    if (a !== null) interpVec3(this.o, a.prevPos, a.pos, this.stepper.alpha);
    locator.update(dt, a === null ? null : this.o, a?.eyeHeight ?? 0, this.hudStyle.reducedMotion);
  }

  /** No player actor (autotest / smoke): chase camera behind the first living bot. */
  private spectate(dt: number): void {
    const { rig } = this.deps;
    let target: (typeof this.world.actors)[number] | null = null;
    for (const a of this.world.actors) {
      if (a.alive && a.kind !== 'dummy') { target = a; break; }
    }
    if (target === null) return;
    const k = Math.min(1, dt * 6);
    const sy = Math.sin(target.viewYaw), cy = Math.cos(target.viewYaw);
    const tx = target.pos.x + sy * 3.2, tz = target.pos.z + cy * 3.2, ty = target.pos.y + 0.9;
    const p = rig.root.position;
    if (k >= 1 || p.distanceToSquared(this.o.set(tx, ty, tz)) > 400) p.set(tx, ty, tz);
    else p.lerp(this.o, k);
    rig.root.rotation.y = target.viewYaw;
    if (!this.xr) rig.setPitch(-0.12);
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
    this.gameAudio?.dispose();
    this.gameHaptics?.dispose();
    if (this.deps.audio !== null) {
      this.deps.audio.onSubtitle = null;
      this.deps.audio.announcer?.reset();
    }
    this.fx.dispose();
    this.killFeed.dispose();
    this.announcements.dispose();
    this.scoreboard.dispose();
    this.results.dispose();
    this.runResults?.dispose();
    this.climbResults?.dispose();
    this.campaign?.dispose();
    this.course?.dispose();
    this.skyline?.mesh.removeFromParent();
    this.skyline?.dispose();
    this.drones?.dispose();
    this.locator?.dispose();
    this.hud.dispose();
    this.wheel.dispose();
    this.hitIndicators.dispose();
    this.vignette.mesh.removeFromParent();
    this.vignette.dispose();
    this.fader.mesh.removeFromParent();
    this.fader.dispose();
    this.reticle.dispose();
    this.viewmodel.dispose();
    this.botViews.dispose();
    this.debugDraw.dispose();
    this.level.dispose();
    this.bus.clear();
  }
}
