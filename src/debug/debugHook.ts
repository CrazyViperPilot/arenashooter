// window.__game debug API (ARCHITECTURE §4.19). Used by scripts/smoke.mjs and by manual debugging in the console.
// Client-only; `any` is not needed here but the debug folder is the only place it would be allowed.
import type { App, AppState } from '../app/App';
import type { ScriptedInput } from '../app/GameSession';
import type { MatchConfig } from '../config/match';
import type { ActorId, MapId, MatchPhase, Vec3T, WeaponId } from '../core/types';
import type { ActorKind } from '../sim/Actor';
import type { ActorCommand } from '../sim/ActorCommand';
import type { GameEvent } from '../sim/events';
import { giveWeapon } from '../sim/weapons';
import { SIM_DT, SIM_HZ } from '../config/constants';

export interface SmokeStats {
  map: MapId; simSeconds: number; ticks: number; msPerSimSecond: number;
  frags: number; kills: number; deaths: number; eventCounts: Record<string, number>;
  nan: boolean; drawCalls: number; triangles: number; programs: number; geometries: number; textures: number;
  errors: string[];
}
export interface DebugSnapshot {
  appState: AppState; paused: boolean;
  match: { map: MapId; phase: MatchPhase; time: number } | null;
  actors: { id: ActorId; name: string; kind: ActorKind; alive: boolean; pos: Vec3T; health: number; armor: number; frags: number; weapon: WeaponId }[];
  fps: number; drawCalls: number; triangles: number;
}
export interface GameDebugApi {
  ready: boolean; version: string;
  getState(): DebugSnapshot;
  startMatch(cfg?: Partial<MatchConfig>): Promise<void>;
  endMatch(): void;
  step(seconds: number): void;
  renderFrame(): void;
  setPaused(paused: boolean): void;
  setPlayerCommand(cmd: Partial<Pick<ActorCommand, 'moveForward' | 'moveRight' | 'fireHeld' | 'jumpHeld'>> & { aimAt?: Vec3T }): void;
  clearPlayerCommand(): void;
  runSmoke(opts?: { map?: MapId; bots?: number; seconds?: number }): Promise<SmokeStats>;
  recentEvents(n?: number): GameEvent[];
  give(weapon: WeaponId): void; setGod(on: boolean): void; teleport(x: number, y: number, z: number): void;
}
declare global { interface Window { __game?: GameDebugApi } }

export const GAME_VERSION = '0.1.0-m1';
const CHEST_HEIGHT = 1.1; // hitscan rays from eye height graze the top of a capsule; aim at the chest instead
const COUNTDOWN_MAX_TICKS = SIM_HZ * 5;
const NAN_CHECK_EVERY = 6;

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
      };
    },

    startMatch: (cfg) => app.loadMatch(cfg ?? {}, true),
    endMatch: () => app.endMatch(),

    step(seconds: number): void {
      needSession().stepSim(Math.max(0, Math.round(seconds * SIM_HZ)));
    },

    renderFrame: () => app.renderNow(),
    setPaused: (p) => app.setPaused(p),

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

    async runSmoke(opts = {}): Promise<SmokeStats> {
      const errors: string[] = [];
      const seconds = opts.seconds ?? 6;
      // M1: proto map, the player and one dummy; the sim is stepped here, not by the frame loop.
      await app.loadMatch({ mapId: 'proto', botCount: opts.bots ?? 0, dummies: 1, spectate: false, seed: app.params.seed ?? 1 }, true);
      app.holdSim = true;
      const session = needSession();
      const world = session.world;
      const player = world.player();
      const dummy = world.actors.find((a) => a.kind === 'dummy');
      if (player === null || dummy === undefined) throw new Error('smoke: missing player or dummy');

      // Stand 6 m south of the dummy, facing it, with a clear line of sight.
      session.teleportPlayer(dummy.pos.x, dummy.pos.y + 0.01, dummy.pos.z + 6);
      session.setPlayerYaw(0);
      const aim: ScriptedInput = { moveForward: 0, moveRight: 0, fireHeld: false, jumpHeld: false, aimAt: null };
      session.scripted = aim;

      const t0 = performance.now();
      let ticks = 0;
      let nan = false;
      const checkNaN = (): void => {
        if (session.hasNaN()) nan = true;
      };
      // Countdown (frozen), then the scripted fire window.
      let guard = 0;
      while (world.match.phase === 'countdown' && guard++ < COUNTDOWN_MAX_TICKS) {
        session.stepSim(1);
        ticks++;
      }
      const playTicks = Math.round(seconds * SIM_HZ);
      for (let i = 0; i < playTicks; i++) {
        aim.aimAt = [dummy.pos.x, dummy.pos.y + CHEST_HEIGHT, dummy.pos.z];
        aim.fireHeld = dummy.alive;
        session.stepSim(1);
        ticks++;
        if (i % NAN_CHECK_EVERY === 0) {
          session.updateViews(0, NAN_CHECK_EVERY * SIM_DT, 0); // exercises rig / views / reticle with live state
          checkNaN();
        }
      }
      session.scripted = null;
      checkNaN();
      const elapsed = performance.now() - t0;

      for (let i = 0; i < 3; i++) app.renderNow();
      const r = app.gr.stats();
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
        geometries: r.geometries,
        textures: r.textures,
        errors,
      };
      app.holdSim = false;
      return stats;
    },
  };

  window.__game = api;
  return api;
}
