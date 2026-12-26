// window.__game debug API (ARCHITECTURE §4.19). Used by scripts/smoke.mjs and by manual debugging in the console.
// Client-only; `any` is not needed here but the debug folder is the only place it would be allowed.
import { Group, Vector3, type PlaneGeometry } from 'three';
import type { App, AppState } from '../app/App';
import type { ScriptedInput } from '../app/GameSession';
import type { MatchConfig } from '../config/match';
import { CORE_STAGES } from '../config/campaign';
import { campaignGuide } from '../sim/campaign';
import { anchorsLeft } from '../sim/core';
import { applyDamage, createDamageInfo } from '../sim/damage';
import { enemiesLeft } from '../sim/survival';
import { nextFocus } from '../ui/menu/focus';
import { validateSettings, type Settings } from '../config/settings';
import type { AudioStats } from '../audio/AudioEngine';
import type { ActorId, DifficultyId, MapId, MatchPhase, Vec3T, WeaponId } from '../core/types';
import type { ActorKind } from '../sim/Actor';
import type { ActorCommand } from '../sim/ActorCommand';
import type { GameEvent } from '../sim/events';
import { giveWeapon, requestWeaponSwitch, totalAmmo } from '../sim/weapons';
import { respawnActor } from '../sim/spawns';
import { resolveView } from '../sim/tracking';
import type { PerfRecord } from './PerfMonitor';
import { MAX_ACTORS, SIM_DT, SIM_HZ } from '../config/constants';
import { WEAPON_ORDER } from '../core/types';

export interface SmokeStats {
  map: MapId; simSeconds: number; ticks: number; msPerSimSecond: number;
  frags: number; kills: number; deaths: number; eventCounts: Record<string, number>;
  nan: boolean; drawCalls: number; triangles: number; programs: number; geometries: number; textures: number;
  /** `renderer.info.programs.length` right after the load-time precompile (before any render of the match); must equal `programs`. */
  programsStart: number;
  /** M3 arena smoke: bots in the match, nav graph generation time and the leak check (renderer.info after load #1 / #2). */
  bots?: number; navMs?: number;
  leak?: { geometries: [number, number]; textures: [number, number] };
  /** Highest draw-call count seen on any smoke render (incl. the effect-heavy ones). */
  drawCallsPeak: number;
  /** High-water marks of the effect pools (capacities: additive 512, alpha 64, beams 32). */
  particlePeak: { additive: number; alpha: number }; beamPeak: number;
  /** Emits dropped / overwritten because a pool was full, over the timed loop of the arena smoke (T5.1). */
  particleDropped?: { additive: number; alpha: number }; particleStolen?: { additive: number; alpha: number };
  errors: string[];
}
/** 60 s scripted firefight on proto (M2 review perf check; `npm run smoke -- --firefight`). */
export interface FirefightStats {
  simSeconds: number; shooters: number; viewHz: number; renders: number;
  msPerSimSecond: number; msPerViewUpdate: number;
  drawCallsPeak: number; drawCallsAvg: number; trianglesPeak: number; programs: number; programsStart: number;
  particlePeak: { additive: number; alpha: number }; particleDropped: { additive: number; alpha: number };
  /** Live particles recycled by high-priority emits (explosions) while a pool was full: graceful, not a failure. */
  particleStolen: { additive: number; alpha: number };
  beamPeak: number; flashPeak: number; projectilePeak: number;
  eventCounts: Record<string, number>; nan: boolean;
}
export interface DebugSnapshot {
  appState: AppState; paused: boolean;
  match: { map: MapId; phase: MatchPhase; time: number } | null;
  actors: { id: ActorId; name: string; kind: ActorKind; alive: boolean; pos: Vec3T; health: number; armor: number; frags: number; weapon: WeaponId }[];
  fps: number; drawCalls: number; triangles: number; programs: number; geometries: number; textures: number;
}
export interface GameDebugApi {
  ready: boolean; version: string;
  getState(): DebugSnapshot;
  startMatch(cfg?: Partial<MatchConfig>): Promise<void>;
  endMatch(): void;
  step(seconds: number): void;
  /** Survival: the next wave is number `n` and comes at once. Only between two waves (also during the countdown). */
  nextWave(n: number): void;
  /** Survival: wave, enemies left, lives, phase and what the arrow to the last enemy does; null in a deathmatch. */
  survival(): { wave: number; phase: string; enemies: number; lives: number; locator: string } | null;
  /** Campaign: how far the chapter is, null in every other mode. */
  campaign(): {
    chapter: number; down: number; count: number; standing: number; lives: number; commander: number; guide: number;
    core: { stage: number; open: boolean; anchors: number; health: number; attack: string | null; phase: string } | null;
  } | null;
  /** Campaign: the player destroys these at once, whatever stands in between: standing robots, anchors, or a third of the open Core. */
  campaignHit(what: 'robots' | 'anchors' | 'core'): void;
  /** Climb: state of the run, null in every other mode. */
  climb(): { phase: string; seconds: number; checkpoint: number; falls: number; hits: number; ghost: boolean; kills: number } | null;
  renderFrame(): void;
  setPaused(paused: boolean): void;
  /** Menus: `{ state, top }` (top = name of the screen on top of the UI stack). */
  /** Scene root children and camera pose (diagnostics). */
  sceneInfo(): { camera: number[]; pitch: number; children: string[] };
  getUi(): { state: AppState; top: string | null; depth: number };
  /** Presses a widget of the top screen (results: 'rematch' | 'menu', in the campaign also 'next'). Returns false when nothing handled it. */
  uiClick(widget: string): boolean;
  /** Centre of a widget of the top screen in client pixels (desktop view), for clicks with the real mouse. */
  uiPoint(widget: string): { x: number; y: number } | null;
  /** The same point in the headset's tracking space, for a simulated laser. */
  uiTracked(widget: string): Vec3T | null;
  /** Widget the keyboard focus stands on. */
  uiFocus(): string | null;
  /** Keys that walk the focus to a widget (KeyboardEvent.code; sliders are only passed up or down), null when it is out of reach. */
  uiRoute(widget: string): string[] | null;
  getSettings(): Settings;
  /** Records of the developer view (`?perf=1` or "Show stats"), null while it is off. */
  perf(): PerfRecord[] | null;
  /** Step the loading screen shows, null while it is not up. */
  getLoading(): string | null;
  /** Forces the scoreboard on / off (null = follow the input). */
  showScoreboard(on: boolean | null): void;
  setPlayerCommand(cmd: Partial<Pick<ActorCommand, 'moveForward' | 'moveRight' | 'fireHeld' | 'jumpHeld'>> & { aimAt?: Vec3T }): void;
  clearPlayerCommand(): void;
  runSmoke(opts?: { map?: MapId; bots?: number; seconds?: number; difficulty?: DifficultyId; renderEverySec?: number }): Promise<SmokeStats>;
  recentEvents(n?: number): GameEvent[];
  give(weapon: WeaponId): void; setGod(on: boolean): void; teleport(x: number, y: number, z: number): void;
  /** Moves any actor by id (bots included). */
  teleportActor(id: ActorId, x: number, y: number, z: number): void;
  /** Extras for scripted screenshots: switch weapon, face a world yaw (rad, 0 = −Z), show the weapon wheel (null hides). */
  selectWeapon(weapon: WeaponId): void;
  setYaw(yawRad: number): void;
  /** Desktop camera pitch in rad (null = mouse); with `holdSim(true)` the frame loop stops stepping the sim (screenshots). */
  setPitch(pitchRad: number | null): void;
  holdSim(on: boolean): void;
  showWheel(stick: { x: number; y: number } | null): void;
  /**
   * Desktop stand-in for a tracked controller (screenshots of weapons and muzzle effects, no headset involved): mounts the
   * weapon at XR size and offset on a hand 0.24 m beside, 0.3 m below and 0.32 m ahead of the camera, aimed at a world point.
   */
  poseHand(hand: 'left' | 'right' | null, aimAt?: Vec3T): void;
  /** Spawns every effect in front of the camera (same as ?debug=1 + F). */
  spawnFx(): void;
  /** One rocket explosion effect at a world point with a surface normal (screenshots; no damage). */
  explodeAt(x: number, y: number, z: number, nx: number, ny: number, nz: number): void;
  /**
   * Perf soak: proto, the god-mode player plus `bots` scripted shooters (kind 'bot', no AI) strafing, jumping and firing
   * every weapon at each other for `seconds` of sim time. Views run at `viewHz` (sim clock), a real render every 4 ticks.
   */
  runFirefight(opts?: { seconds?: number; bots?: number; viewHz?: number }): Promise<FirefightStats>;
  /** Merges into the current settings like a menu change (quality applies to the next match / the lobby). */
  setSettings(partial: Partial<Settings>): void;
  /** Audio engine voice counters (copy). */
  audioStats(): AudioStats;
  /** True once the SFX bank is rendered and the context exists (profiling harnesses wait for it so the boot DSP is not sampled). */
  audioReady(): boolean;
  /** T5.1 diagnostics: every compiled program with its use count and the scene materials currently bound to it. */
  sceneReport(): { matrixUs: number; objects: number; autoUpdate: number; meshes: number; visibleMeshes: number; culled: number; autoNames: string[] };
  programReport(): { count: number; programs: { id: number; name: string; usedTimes: number; key: string; materials: string[] }[]; multi: string[] };
}
declare global { interface Window { __game?: GameDebugApi } }

export const GAME_VERSION = '0.3.0-m3';
const CHEST_HEIGHT = 1.1; // hitscan rays from eye height graze the top of a capsule; aim at the chest instead
const COUNTDOWN_MAX_TICKS = SIM_HZ * 5;
const NAN_CHECK_EVERY = 6;

/** Profiling hook: harnesses may expose `window.__perfMark(label)`; called right before / after the timed loops ('loop-start' / 'loop-end'). */
async function perfMark(label: string): Promise<void> {
  const f = (window as unknown as { __perfMark?: (l: string) => Promise<void> | void }).__perfMark;
  if (f !== undefined) await f(label);
}

function finite(v: number): boolean {
  return Number.isFinite(v);
}

export function installDebugHook(app: App): GameDebugApi {
  const needSession = (): NonNullable<App['session']> => {
    if (app.session === null) throw new Error('no active match');
    return app.session;
  };
  const scripted = (): ScriptedInput => {
    const s = needSession();
    if (s.scripted === null) s.scripted = { moveForward: 0, moveRight: 0, fireHeld: false, jumpHeld: false, aimAt: null };
    return s.scripted;
  };

  const handPose = new Group();

  const widgetCentre = (widget: string): Vector3 | null => {
    const panel = app.ui.top?.panel, w = panel?.widgetList.find((v) => v.id === widget);
    if (panel === undefined || w === undefined) return null;
    const g = (panel.mesh.geometry as PlaneGeometry).parameters;
    return panel.mesh.localToWorld(new Vector3(((w.x + w.w / 2) / panel.widthPx - 0.5) * g.width, (0.5 - (w.y + w.h / 2) / panel.heightPx) * g.height, 0));
  };
  const api: GameDebugApi = {
    ready: false,
    version: GAME_VERSION,

    getState(): DebugSnapshot {
      const s = app.session;
      const stats = app.gr.stats();
      return {
        appState: app.state,
        paused: app.paused,
        match: s === null ? null : { map: s.world.map.id, phase: s.world.match.phase, time: s.world.match.playTime },
        actors: s === null ? [] : s.world.actors.map((a) => ({
          id: a.id, name: a.name, kind: a.kind, alive: a.alive,
          pos: [a.pos.x, a.pos.y, a.pos.z] as const, health: a.health, armor: a.armor, frags: a.frags, weapon: a.weapon,
        })),
        fps: app.fps.fps,
        drawCalls: stats.calls,
        triangles: stats.triangles,
        programs: stats.programs,
        geometries: stats.geometries,
        textures: stats.textures,
      };
    },

    startMatch: (cfg) => app.loadMatch(cfg ?? {}),
    endMatch: () => app.endMatch(),

    step(seconds: number): void {
      needSession().stepSim(Math.max(0, Math.round(seconds * SIM_HZ)));
    },

    nextWave(n: number): void {
      const w = needSession().world, s = w.survival;
      if (s === null || s.phase !== 'pause') throw new Error('not between two waves');
      s.wave = Math.max(1, Math.round(n)) - 1;
      s.nextAt = 0;
    },
    survival() {
      const s = app.session, v = s?.world.survival;
      return s === null || v === null || v === undefined ? null : { wave: v.wave, phase: v.phase, enemies: enemiesLeft(v), lives: v.lives, locator: s.locator?.mode ?? 'off' };
    },
    campaign() {
      const w = app.session?.world, s = w?.survival, c = w?.campaign;
      if (w === undefined || !s || !c) return null;
      const core = c.core;
      return {
        chapter: c.chapter, down: s.down, count: s.def.count, standing: enemiesLeft(s) - s.waiting, lives: s.lives, commander: c.commander, guide: campaignGuide(w, c),
        core: core === null ? null : { stage: core.stage, open: core.open, anchors: anchorsLeft(core), health: core.actor.health, attack: core.attack, phase: core.phase },
      };
    },
    campaignHit(what): void {
      const w = needSession().world, core = w.campaign?.core ?? null, hit = { ...createDamageInfo(), attacker: 0, cause: 'pulse' as const, amount: 5000 };
      if (what === 'core') {
        if (core !== null) applyDamage(w, core.actor, { ...hit, amount: core.actor.maxHealth / CORE_STAGES + 1 });
      } else if (what === 'anchors') for (const a of core?.anchors ?? []) applyDamage(w, a, hit);
      else for (const a of w.actors) if (a.kind === 'bot' && a.alive) { a.spawnProtectUntil = 0; applyDamage(w, a, hit); }
    },
    climb() {
      const s = app.session, c = s?.world.climb;
      return s === null || c === null || c === undefined ? null : { phase: c.phase, seconds: c.seconds, checkpoint: c.checkpoint, falls: c.falls, hits: c.hits, ghost: s.course?.track != null, kills: c.posts?.kills ?? 0 };
    },
    renderFrame: () => app.renderNow(),
    setPaused: (p) => app.setPaused(p),
    sceneInfo() {
      const c = app.gr.camera.getWorldPosition(new Vector3());
      return {
        camera: [c.x, c.y, c.z],
        pitch: app.rig.pitch,
        children: app.gr.scene.children.map((o) => `${o.name || o.type}${o.visible ? '' : '(hidden)'}`),
      };
    },
    getUi: () => ({ state: app.state, top: app.ui.top === null ? null : (app.ui.top.panel.mesh.name || 'screen'), depth: app.ui.depth }),
    uiClick(widget: string): boolean {
      const s = app.session;
      if (app.state === 'results' && s !== null) {
        if (widget === 'rematch') { s.endScreen.onRematch(); return true; }
        if (widget === 'menu') { s.endScreen.onMenu(); return true; }
        if (widget === 'next' && s.campaign !== null) { s.campaign.results.onClick('next'); return true; }
        return false;
      }
      const top = app.ui.top;
      if (top === null || top.onClick === undefined) return false;
      top.onClick(widget, 0, 0);
      return true;
    },
    uiPoint(widget) {
      const p = widgetCentre(widget);
      if (p === null) return null;
      const cv = app.gr.renderer.domElement.getBoundingClientRect();
      p.project(app.gr.camera);
      return { x: cv.left + ((p.x + 1) / 2) * cv.width, y: cv.top + ((1 - p.y) / 2) * cv.height };
    },
    uiTracked(widget) {
      const p = widgetCentre(widget);
      return p === null ? null : app.rig.offset.worldToLocal(p).toArray();
    },
    uiFocus: () => app.ui.top?.panel.focus ?? null,
    uiRoute(widget) {
      const top = app.ui.top, ws = top?.panel.widgetList;
      if (top === null || ws === undefined) return null;
      // Breadth first over the menus' own navigation rule: the way a player finds with the fewest keys.
      const queue: { at: string | null; keys: string[] }[] = [{ at: top.panel.focus, keys: [] }], seen = new Set<string | null>([top.panel.focus]);
      for (let node = queue.shift(); node !== undefined; node = queue.shift()) {
        if (node.at === widget) return node.keys;
        for (const dir of ['down', 'up', 'right', 'left'] as const) {
          if ((dir === 'left' || dir === 'right') && node.at !== null && /^s:[^:]+$/.test(node.at)) continue; // a slider takes these itself
          const to = nextFocus(ws, node.at, dir, top.focusStart);
          if (seen.has(to)) continue;
          seen.add(to);
          queue.push({ at: to, keys: [...node.keys, `Arrow${dir[0]!.toUpperCase()}${dir.slice(1)}`] });
        }
      }
      return null;
    },
    perf: () => app.perf?.report() ?? null,
    getSettings: () => ({ ...app.settings }),
    getLoading: () => app.loading.stepId,
    showScoreboard: (on) => { needSession().scoreboardOverride = on; },

    setPlayerCommand(cmd): void {
      const s = scripted();
      if (cmd.moveForward !== undefined) s.moveForward = cmd.moveForward;
      if (cmd.moveRight !== undefined) s.moveRight = cmd.moveRight;
      if (cmd.fireHeld !== undefined) s.fireHeld = cmd.fireHeld;
      if (cmd.jumpHeld !== undefined) s.jumpHeld = cmd.jumpHeld;
      if (cmd.aimAt !== undefined) s.aimAt = cmd.aimAt;
    },
    clearPlayerCommand(): void {
      needSession().scripted = null;
    },

    recentEvents: (n) => needSession().recentEvents(n),

    give(weapon: WeaponId): void {
      const p = needSession().world.player();
      if (p !== null) giveWeapon(p, weapon, 40);
    },
    setGod(on: boolean): void {
      const p = needSession().world.player();
      if (p !== null) p.god = on;
    },
    teleport: (x, y, z) => needSession().teleportPlayer(x, y, z),
    teleportActor: (id, x, y, z) => needSession().teleportActor(id, x, y, z),
    selectWeapon(weapon: WeaponId): void {
      const p = needSession().world.player();
      if (p !== null) requestWeaponSwitch(p, weapon);
    },
    setYaw: (yawRad) => needSession().setPlayerYaw(yawRad),
    setPitch: (pitchRad) => { needSession().pitchOverride = pitchRad; },
    holdSim: (on) => { app.holdSim = on; },
    showWheel(stick): void {
      needSession().wheelOverride = stick === null ? null : { held: true, x: stick.x, y: stick.y };
    },
    poseHand(hand, aimAt): void {
      const vm = needSession().viewmodel, cam = app.gr.camera;
      handPose.removeFromParent();
      vm.detach();
      if (hand === null) { vm.attachToCamera(cam); return; }
      (cam.parent ?? app.gr.scene).add(handPose);
      handPose.position.set(hand === 'left' ? -0.24 : 0.24, -0.3, -0.32).add(cam.position);
      handPose.quaternion.identity();
      handPose.updateWorldMatrix(true, false);
      if (aimAt !== undefined) {
        const to = handPose.worldToLocal(new Vector3(aimAt[0], aimAt[1], aimAt[2])).normalize();
        handPose.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), to);
      }
      vm.attachToController(handPose);
    },
    spawnFx(): void {
      const s = needSession();
      const cam = app.gr.camera;
      s.fx.debugSpawnAll(cam.getWorldPosition(new Vector3()), cam.getWorldDirection(new Vector3()));
    },

    explodeAt(x, y, z, nx, ny, nz): void {
      needSession().fx.debugExplosion(x, y, z, nx, ny, nz);
    },

    async runSmoke(opts = {}): Promise<SmokeStats> {
      const map = opts.map ?? 'foundry';
      app.holdSim = true; // the sim is stepped here, not by the frame loop
      try {
        return map === 'proto' ? await runProtoSmoke(opts) : await runArenaSmoke(opts);
      } finally {
        app.holdSim = false;
      }
    },

    setSettings(partial): void {
      app.changeSettings(validateSettings({ ...app.settings, ...partial }), 'script');
    },
    audioStats: () => ({ ...app.audio.engine.stats }),
    audioReady: () => app.audio.engine.ready,
    sceneReport() {
      let objects = 0, autoUpdate = 0, meshes = 0, visibleMeshes = 0, culled = 0;
      const autoNames: string[] = [];
      app.gr.scene.traverse((o) => {
        objects++;
        if (o.matrixAutoUpdate) { autoUpdate++; if (autoNames.length < 80) autoNames.push(o.name || o.type); }
        const m = o as { isMesh?: boolean; isLine?: boolean; frustumCulled: boolean };
        if (m.isMesh === true || m.isLine === true) {
          meshes++;
          if (o.visible) visibleMeshes++;
          if (m.frustumCulled) culled++;
        }
      });
      // cost of the per-render `scene.updateMatrixWorld()` (what `renderer.render` does before drawing), microseconds per call
      const N = 2000;
      const t0 = performance.now();
      for (let i = 0; i < N; i++) app.gr.scene.updateMatrixWorld();
      const matrixUs = ((performance.now() - t0) / N) * 1000;
      return { matrixUs, objects, autoUpdate, meshes, visibleMeshes, culled, autoNames };
    },
    programReport() {
      const r = app.gr.renderer;
      const byProgram = new Map<unknown, string[]>();
      const multi = new Set<string>();
      app.gr.scene.traverse((o) => {
        const m = (o as { material?: unknown }).material;
        for (const mat of Array.isArray(m) ? m : m === undefined ? [] : [m]) {
          const props = r.properties.get(mat) as { currentProgram?: unknown; programs?: Map<string, unknown> };
          const cp = props.currentProgram;
          if (cp === undefined) continue;
          if (props.programs !== undefined && props.programs.size > 1) multi.add(`${(mat as { type: string }).type}:${(mat as { name: string }).name || o.name || o.type} x${props.programs.size} [${[...props.programs.keys()].map((k) => k.slice(0, 60) + '...' + k.slice(-70)).join(' || ')}]`);
          const list = byProgram.get(cp) ?? [];
          const mm = mat as { type: string; map?: unknown; vertexColors?: boolean; fog?: boolean; toneMapped?: boolean; side?: number; transparent?: boolean; blending?: number; emissive?: unknown };
          list.push(`${mm.type}:${o.name || o.type}[${mm.map ? 'map ' : ''}${mm.vertexColors ? 'vc ' : ''}${mm.fog === false ? 'nofog ' : ''}${mm.toneMapped === false ? 'notm ' : ''}${mm.side ? 'side' + mm.side + ' ' : ''}${mm.transparent ? 'tr ' : ''}${mm.blending ? 'bl' + mm.blending : ''}]`);
          byProgram.set(cp, list);
        }
      });
      const programs = (r.info.programs ?? []).map((p) => ({
        id: p.id, name: p.name, usedTimes: p.usedTimes, key: (p as unknown as { cacheKey: string }).cacheKey,
        materials: [...new Set(byProgram.get(p) ?? [])],
      }));
      return { count: programs.length, programs, multi: [...multi] };
    },

    async runFirefight(opts = {}): Promise<FirefightStats> {
      app.holdSim = true;
      try {
        return await runFirefightImpl(opts);
      } finally {
        app.holdSim = false;
      }
    },
  };

  /** M1-M2 behaviour: proto map, the player and one dummy, scripted aim + fire (pickup, jump pad, every weapon). */
  const runProtoSmoke = async (opts: { map?: MapId; bots?: number; seconds?: number }): Promise<SmokeStats> => {
      const errors: string[] = [];
      const seconds = opts.seconds ?? 6;
      await app.loadMatch({ mapId: 'proto', botCount: opts.bots ?? 0, dummies: 1, spectate: false, seed: app.params.seed ?? 1 });
      const session = needSession();
      const world = session.world;
      const player = world.player();
      const dummy = world.actors.find((a) => a.kind === 'dummy');
      if (player === null || dummy === undefined) throw new Error('smoke: missing player or dummy');

      const aim: ScriptedInput = { moveForward: 0, moveRight: 0, fireHeld: false, jumpHeld: false, aimAt: null };
      session.scripted = aim;

      const t0 = performance.now();
      let ticks = 0;
      let nan = false;
      let drawCallsPeak = 0;
      const checkNaN = (): void => {
        if (session.hasNaN()) nan = true;
      };
      /** Steps `n` ticks; every `renderEvery` ticks runs the views and a real render and tracks the draw-call peak. */
      const run = (n: number, renderEvery = NAN_CHECK_EVERY, beforeTick?: (i: number) => void): void => {
        for (let i = 0; i < n; i++) {
          beforeTick?.(i);
          session.stepSim(1);
          ticks++;
          if (i % renderEvery === 0) {
            if (renderEvery > NAN_CHECK_EVERY) {
              app.renderNow();
              drawCallsPeak = Math.max(drawCallsPeak, app.gr.stats().calls);
            } else {
              session.updateViews(0, NAN_CHECK_EVERY * SIM_DT, 0); // exercises rig / views / reticle with live state
            }
            checkNaN();
          }
        }
      };
      const arm = (w: WeaponId): void => {
        giveWeapon(player, w, 40);
        requestWeaponSwitch(player, w);
        run(Math.round(0.6 * SIM_HZ)); // lower + raise
      };

      // Countdown (frozen).
      let guard = 0;
      while (world.match.phase === 'countdown' && guard++ < COUNTDOWN_MAX_TICKS) {
        session.stepSim(1);
        ticks++;
      }

      // 1. Pickup: stand on the proto shotgun pickup (floor spot (-4, 0, 9)).
      session.teleportPlayer(-4, 0.01, 9);
      run(Math.round(0.3 * SIM_HZ));
      // 2. Jump pad 1 at (5, 0, 1): launched, lands somewhere sensible.
      session.teleportPlayer(5, 0.01, 1);
      run(Math.round(1.5 * SIM_HZ));

      // 3. Stand 6 m south of the dummy, facing it, and kill it with the pulse rifle.
      requestWeaponSwitch(player, 'pulse');
      session.teleportPlayer(dummy.pos.x, dummy.pos.y + 0.01, dummy.pos.z + 6);
      session.setPlayerYaw(0);
      run(Math.round(0.5 * SIM_HZ));
      const playTicks = Math.round(seconds * SIM_HZ);
      run(playTicks, NAN_CHECK_EVERY, () => {
        aim.aimAt = [dummy.pos.x, dummy.pos.y + CHEST_HEIGHT, dummy.pos.z];
        aim.fireHeld = dummy.alive;
      });
      aim.fireHeld = false;

      // 4. Effect load: rocket (splash), plasma and rail fired at the south wall with real renders along the way.
      session.teleportPlayer(2, 0.01, 6);
      aim.aimAt = [2, 1.5, 15];
      arm('rocket');
      aim.fireHeld = true;
      run(Math.round(1.4 * SIM_HZ), 8);
      arm('plasma');
      aim.fireHeld = true;
      run(Math.round(0.8 * SIM_HZ), 8);
      arm('rail');
      aim.fireHeld = true;
      run(Math.round(0.3 * SIM_HZ), 4);
      aim.fireHeld = false;
      run(Math.round(0.15 * SIM_HZ), 8); // let the last effects play out partway

      session.scripted = null;
      checkNaN();
      const elapsed = performance.now() - t0;

      for (let i = 0; i < 3; i++) app.renderNow();
      const r = app.gr.stats();
      drawCallsPeak = Math.max(drawCallsPeak, r.calls);
      for (const v of [r.calls, r.triangles]) if (!finite(v)) nan = true;
      const simSeconds = ticks * SIM_DT;
      const stats: SmokeStats = {
        map: world.map.id,
        simSeconds,
        ticks,
        msPerSimSecond: elapsed / simSeconds,
        frags: player.frags,
        kills: player.kills,
        deaths: player.deaths,
        eventCounts: { ...session.eventCounts },
        nan,
        drawCalls: r.calls,
        triangles: r.triangles,
        programs: r.programs,
        programsStart: session.programsAtStart,
        geometries: r.geometries,
        textures: r.textures,
        drawCallsPeak,
        particlePeak: { additive: session.peaks.additive, alpha: session.peaks.alpha },
        beamPeak: session.peaks.beams,
        errors,
      };
      return stats;
  };

  const runFirefightImpl = async (opts: { seconds?: number; bots?: number; viewHz?: number }): Promise<FirefightStats> => {
      const seconds = opts.seconds ?? 60;
      const viewHz = opts.viewHz ?? 90;
      await app.loadMatch({ mapId: 'proto', botCount: 0, dummies: 0, spectate: false, seed: 7, fragLimit: 999, timeLimitMin: 0 });
      const session = needSession();
      const world = session.world;
      const player = world.player();
      if (player === null) throw new Error('firefight: no player');
      player.god = true;
      const nBots = Math.max(1, Math.min(opts.bots ?? MAX_ACTORS - 1, MAX_ACTORS - 1));
      const colors = [0xff5a5a, 0x5aff8a, 0x5a9aff, 0xffd25a, 0xd25aff, 0x5affff, 0xff9a5a];
      for (let i = 0; i < nBots; i++) {
        const b = world.addActor('bot', `FF${i + 1}`, colors[i % colors.length]!);
        respawnActor(world, b);
        resolveView(world, b, true);
      }
      let seed = 12345;
      const rnd = (): number => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      const aim: ScriptedInput = { moveForward: 0, moveRight: 0, fireHeld: true, jumpHeld: false, aimAt: null };
      session.scripted = aim;

      let guard = 0;
      while (world.match.phase === 'countdown' && guard++ < COUNTDOWN_MAX_TICKS) session.stepSim(1);
      // Reset the peaks (loading / countdown frames are not part of the firefight).
      session.peaks.additive = session.peaks.alpha = session.peaks.beams = 0;
      const fx = session.fx;
      const drop0 = { additive: fx.particles.additiveDropped, alpha: fx.particles.alphaDropped };
      const steal0 = { additive: fx.particles.additiveStolen, alpha: fx.particles.alphaStolen };
      const counts0 = { ...session.eventCounts };

      const ensure = (a: (typeof world.actors)[number], w: WeaponId): void => {
        if (totalAmmo(a, w) < 10) giveWeapon(a, w, 40);
        if (a.weapon !== w && a.pendingWeapon !== w) requestWeaponSwitch(a, w);
      };
      const ticks = Math.round(seconds * SIM_HZ);
      const frameDt = 1 / viewHz;
      let acc = 0, renders = 0, viewUpdates = 0, viewMs = 0, callsPeak = 0, callsSum = 0, trisPeak = 0;
      let flashPeak = 0, projPeak = 0, nan = false;
      await perfMark('loop-start');
      const t0 = performance.now();
      for (let tick = 0; tick < ticks; tick++) {
        const t = tick * SIM_DT;
        const actors = world.actors;
        // Scripted shooters: rotate targets every 3 s, weapons every 5 s, strafe and hop.
        for (let k = 1; k < actors.length; k++) {
          const b = actors[k]!;
          if (!b.alive) { b.cmd.fireHeld = false; continue; }
          let tgt = actors[(k + 1 + Math.floor(t / 3)) % actors.length]!;
          if (tgt === b || !tgt.alive) tgt = player;
          ensure(b, WEAPON_ORDER[(k + Math.floor(t / 5)) % WEAPON_ORDER.length]!);
          const c = b.cmd;
          c.tracked = false;
          const dx = tgt.pos.x + (rnd() - 0.5) * 1.2 - b.eyePos.x;
          const dy = tgt.pos.y + CHEST_HEIGHT + (rnd() - 0.5) * 0.8 - b.eyePos.y;
          const dz = tgt.pos.z + (rnd() - 0.5) * 1.2 - b.eyePos.z;
          const l = Math.hypot(dx, dy, dz) || 1;
          c.aimDir.set(dx / l, dy / l, dz / l);
          c.moveYaw = Math.atan2(-dx, -dz);
          c.moveForward = Math.sin(t * 0.7 + k) * 0.6;
          c.moveRight = Math.cos(t * 1.3 + k * 2);
          c.jumpHeld = (t + k * 0.7) % 4 < 0.05;
          c.firePressed = !c.fireHeld;
          c.fireHeld = true;
        }
        // Player: nearest living bot, own weapon cycle (6 s), circle-strafe.
        let best = -1, bestD = 1e9;
        for (let k = 1; k < actors.length; k++) {
          const b = actors[k]!;
          if (!b.alive) continue;
          const d = b.pos.distanceToSquared(player.pos);
          if (d < bestD) { bestD = d; best = k; }
        }
        ensure(player, WEAPON_ORDER[Math.floor(t / 6) % WEAPON_ORDER.length]!);
        const tb = best >= 0 ? actors[best]! : null;
        aim.aimAt = tb !== null ? [tb.pos.x, tb.pos.y + CHEST_HEIGHT, tb.pos.z] : null;
        aim.fireHeld = tb !== null;
        aim.moveForward = Math.sin(t * 0.5) * 0.5;
        aim.moveRight = Math.cos(t * 0.9);
        aim.jumpHeld = t % 5 < 0.05;

        session.stepSim(1);
        let active = 0;
        for (const p of world.projectiles) if (p.active) active++;
        projPeak = Math.max(projPeak, active);
        acc += SIM_DT;
        while (acc >= frameDt - 1e-9) {
          acc -= frameDt;
          const v0 = performance.now();
          session.updateViews(1, frameDt, 0);
          viewMs += performance.now() - v0;
          viewUpdates++;
          flashPeak = Math.max(flashPeak, fx.muzzleFlash.activeCount);
        }
        if (tick % 4 === 0) {
          app.gr.render();
          const r = app.gr.stats();
          renders++;
          callsPeak = Math.max(callsPeak, r.calls);
          callsSum += r.calls;
          trisPeak = Math.max(trisPeak, r.triangles);
          if (session.hasNaN()) nan = true;
        }
      }
      const elapsed = performance.now() - t0;
      await perfMark('loop-end');
      session.scripted = null;
      const ev: Record<string, number> = {};
      for (const [k, v] of Object.entries(session.eventCounts)) ev[k] = v - (counts0[k] ?? 0);
      const stats: FirefightStats = {
        simSeconds: ticks * SIM_DT, shooters: nBots + 1, viewHz, renders,
        msPerSimSecond: elapsed / (ticks * SIM_DT), msPerViewUpdate: viewMs / Math.max(1, viewUpdates),
        drawCallsPeak: callsPeak, drawCallsAvg: callsSum / Math.max(1, renders), trianglesPeak: trisPeak,
        programs: app.gr.stats().programs, programsStart: session.programsAtStart,
        particlePeak: { additive: session.peaks.additive, alpha: session.peaks.alpha },
        particleDropped: { additive: fx.particles.additiveDropped - drop0.additive, alpha: fx.particles.alphaDropped - drop0.alpha },
        particleStolen: { additive: fx.particles.additiveStolen - steal0.additive, alpha: fx.particles.alphaStolen - steal0.alpha },
        beamPeak: session.peaks.beams, flashPeak, projectilePeak: projPeak,
        eventCounts: ev, nan,
      };
      return stats;
  };

  /**
   * M3 behaviour: `map` (default foundry), `bots` (default 3), `seconds` (default 90) of spectated sim (no player).
   * The map is loaded twice (leak check: renderer.info geometries / textures after each load), then simulated with the
   * real BotManager; views update at 15 Hz of sim time, a real render every `renderEverySec` (default 5) s of sim time.
   * `difficulty` defaults to medium (`npm run smoke -- --perf`: 7 nightmare bots).
   */
  const runArenaSmoke = async (
    opts: { map?: MapId; bots?: number; seconds?: number; difficulty?: DifficultyId; renderEverySec?: number },
  ): Promise<SmokeStats> => {
    const errors: string[] = [];
    const map = opts.map ?? 'foundry';
    const bots = opts.bots ?? 3;
    const seconds = opts.seconds ?? 90;
    const cfg: Partial<MatchConfig> = {
      mapId: map, botCount: bots, difficulty: opts.difficulty ?? 'medium', spectate: true, dummies: 0, seed: app.params.seed ?? 1,
      fragLimit: 0, timeLimitMin: 20,
    };
    const leakGeo: number[] = [], leakTex: number[] = [];
    let programsStart = 0;
    for (let i = 0; i < 2; i++) {
      await app.loadMatch(cfg);
      if (i === 0) programsStart = needSession().programsAtStart;
      for (let k = 0; k < 3; k++) app.renderNow();
      const r0 = app.gr.stats();
      leakGeo.push(r0.geometries);
      leakTex.push(r0.textures);
    }
    const session = needSession();
    const world = session.world;
    let ticks = 0;
    let nan = false;
    let drawCallsPeak = 0;
    let guard = 0;
    while (world.match.phase === 'countdown' && guard++ < COUNTDOWN_MAX_TICKS) {
      session.stepSim(1);
      ticks++;
    }
    await perfMark('loop-start');
    const fx = session.fx.particles;
    const drop0 = { additive: fx.additiveDropped, alpha: fx.alphaDropped };
    const steal0 = { additive: fx.additiveStolen, alpha: fx.alphaStolen };
    const t0 = performance.now();
    const total = Math.round(seconds * SIM_HZ);
    const viewEvery = 4;
    const renderEvery = Math.max(1, Math.round((opts.renderEverySec ?? 5) * SIM_HZ));
    for (let i = 0; i < total; i++) {
      session.stepSim(1);
      ticks++;
      if (i % viewEvery === 0) {
        session.updateViews(1, viewEvery * SIM_DT, 0);
        if (session.hasNaN()) nan = true;
      }
      if (i % renderEvery === renderEvery - 1) {
        app.renderNow();
        drawCallsPeak = Math.max(drawCallsPeak, app.gr.stats().calls);
      }
    }
    const elapsed = performance.now() - t0;
    await perfMark('loop-end');
    for (let i = 0; i < 3; i++) app.renderNow();
    const r = app.gr.stats();
    drawCallsPeak = Math.max(drawCallsPeak, r.calls);
    for (const v of [r.calls, r.triangles]) if (!finite(v)) nan = true;
    if (session.hasNaN()) nan = true;
    let deaths = 0;
    for (const a of world.actors) deaths += a.deaths;
    const simSeconds = total * SIM_DT;
    return {
      map: world.map.id,
      simSeconds,
      ticks,
      msPerSimSecond: elapsed / simSeconds,
      frags: session.killCount - session.suicideCount,
      kills: session.killCount,
      deaths,
      eventCounts: { ...session.eventCounts },
      nan,
      drawCalls: r.calls,
      triangles: r.triangles,
      programs: r.programs,
      programsStart,
      geometries: r.geometries,
      textures: r.textures,
      drawCallsPeak,
      particlePeak: { additive: session.peaks.additive, alpha: session.peaks.alpha },
      particleDropped: { additive: fx.additiveDropped - drop0.additive, alpha: fx.alphaDropped - drop0.alpha },
      particleStolen: { additive: fx.additiveStolen - steal0.additive, alpha: fx.alphaStolen - steal0.alpha },
      beamPeak: session.peaks.beams,
      bots,
      navMs: app.mapAssets?.navMs ?? 0,
      leak: { geometries: [leakGeo[0]!, leakGeo[1]!], textures: [leakTex[0]!, leakTex[1]!] },
      errors,
    };
  };

  window.__game = api;
  return api;
}
