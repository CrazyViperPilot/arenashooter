// Headless bot matches (ARCHITECTURE §11.1 "bots (integration)"): per arena, 4 medium bots, seed 1, 120 s — total
// frags ≥ 6, every bot travelled ≥ 150 m, no NaN, no bot stuck > 6 s, ≤ 2 ms average per tick. Plus a logged 7-bot
// nightmare match per arena (frags / deaths / accuracy per bot, per-tick cost) and a determinism check.
import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../../src/config/constants';
import { validateMatchConfig } from '../../src/config/match';
import type { DifficultyId, MapId } from '../../src/core/types';
import { BotManager } from '../../src/ai/BotManager';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavGraph } from '../../src/ai/navgraph/NavGraph';
import { buildColliders } from '../../src/maps/builders/colliders';
import { MAPS } from '../../src/maps/registry';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';

const STUCK_RADIUS = 0.5; // m of progress that resets the stuck clock (§8.5)
const TELEPORT = 2; // m in one tick = respawn, not travel

interface BotReport {
  name: string;
  frags: number;
  deaths: number;
  suicides: number;
  accuracy: number;
  shots: number;
  travel: number;
  stuckMax: number;
  voidDeaths: number;
  pads: number;
  states: string;
}

export interface MatchReport {
  map: MapId;
  difficulty: DifficultyId;
  bots: BotReport[];
  totalFrags: number;
  msPerTick: number; // bots + world step, average
  botMsPerTick: number; // BotManager.update + onEvents, average
  worstTickMs: number;
  nan: boolean;
  pathSearches: number;
  pathFailures: number;
  positions: number[]; // final positions (determinism)
}

const navCache = new Map<MapId, { col: CollisionWorld; nav: NavGraph }>();
function navFor(id: MapId): { col: CollisionWorld; nav: NavGraph } {
  let e = navCache.get(id);
  if (e === undefined) {
    const col = new CollisionWorld(buildColliders(MAPS[id]));
    e = { col, nav: generateNavGraph(MAPS[id], col) };
    navCache.set(id, e);
  }
  return e;
}

export function runBotMatch(mapId: MapId, botCount: number, difficulty: DifficultyId, seconds: number, seed = 1): MatchReport {
  const map = MAPS[mapId];
  const { col, nav } = navFor(mapId);
  const config = validateMatchConfig({ mapId, botCount, difficulty, spectate: true, seed, fragLimit: 0, timeLimitMin: 20, dummies: 0 });
  const world = new World(map, col, config);
  const bots = new BotManager(world, nav, difficulty, seed);
  const actors = bots.addBots(botCount);
  world.start();
  const events: GameEvent[] = [];
  const n = actors.length;
  const anchorX = new Float64Array(n), anchorY = new Float64Array(n), anchorZ = new Float64Array(n), anchorT = new Float64Array(n);
  const stuckMax = new Float64Array(n), travel = new Float64Array(n);
  const prevX = new Float64Array(n), prevZ = new Float64Array(n), wasAlive = new Uint8Array(n);
  let total = 0, botTotal = 0, worst = 0, nan = false;
  const ticks = Math.round(seconds / SIM_DT);
  for (let t = 0; t < ticks; t++) {
    const t0 = performance.now();
    bots.update();
    const t1 = performance.now();
    world.step();
    const t2 = performance.now();
    events.length = 0;
    world.drainEvents(events);
    bots.onEvents(events);
    const t3 = performance.now();
    const tickMs = t3 - t0;
    total += tickMs;
    botTotal += (t1 - t0) + (t3 - t2);
    if (t > 600 && tickMs > worst) worst = tickMs;
    const playing = world.match.phase === 'playing' || world.match.phase === 'overtime';
    for (let i = 0; i < n; i++) {
      const a = actors[i]!;
      const p = a.pos;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z) || !Number.isFinite(a.aimDir.x)) nan = true;
      if (!a.alive || !playing) {
        wasAlive[i] = 0;
        continue;
      }
      if (wasAlive[i] === 0) {
        anchorX[i] = p.x; anchorY[i] = p.y; anchorZ[i] = p.z; anchorT[i] = world.time;
        prevX[i] = p.x; prevZ[i] = p.z;
        wasAlive[i] = 1;
        continue;
      }
      const step = Math.hypot(p.x - prevX[i]!, p.z - prevZ[i]!);
      if (step < TELEPORT) travel[i]! += step;
      prevX[i] = p.x;
      prevZ[i] = p.z;
      const d = Math.hypot(p.x - anchorX[i]!, p.y - anchorY[i]!, p.z - anchorZ[i]!);
      if (d >= STUCK_RADIUS) {
        anchorX[i] = p.x; anchorY[i] = p.y; anchorZ[i] = p.z; anchorT[i] = world.time;
      } else {
        stuckMax[i] = Math.max(stuckMax[i]!, world.time - anchorT[i]!);
      }
    }
  }
  const report: BotReport[] = actors.map((a, i) => {
    const b = bots.brainOf(a.id)!;
    const st = b.metrics.stateTime;
    const live = Math.max(1e-6, st.roam + st.seekItem + st.engage + st.chase + st.retreat);
    const pct = (v: number): string => `${Math.round((v / live) * 100)}`;
    return {
      name: a.name, frags: a.frags, deaths: a.deaths, suicides: a.suicides,
      accuracy: a.shotsFired > 0 ? a.shotsHit / a.shotsFired : 0, shots: a.shotsFired,
      travel: travel[i]!, stuckMax: stuckMax[i]!, voidDeaths: b.metrics.voidDeaths, pads: b.metrics.padLaunches,
      states: `roam ${pct(st.roam)} seek ${pct(st.seekItem)} eng ${pct(st.engage)} chase ${pct(st.chase)} ret ${pct(st.retreat)}`,
    };
  });
  return {
    map: mapId, difficulty, bots: report,
    totalFrags: actors.reduce((s, a) => s + a.kills, 0),
    msPerTick: total / ticks, botMsPerTick: botTotal / ticks, worstTickMs: worst, nan,
    pathSearches: bots.paths.searches, pathFailures: bots.paths.failures,
    positions: actors.flatMap((a) => [a.pos.x, a.pos.y, a.pos.z]),
  };
}

export function formatReport(r: MatchReport): string {
  const lines = [
    `[bots] ${r.map} ${r.difficulty} × ${r.bots.length}: kills ${r.totalFrags}, ${r.msPerTick.toFixed(3)} ms/tick ` +
    `(bots ${r.botMsPerTick.toFixed(3)}, worst ${r.worstTickMs.toFixed(2)}), paths ${r.pathSearches} (${r.pathFailures} failed)`,
  ];
  for (const b of r.bots) {
    lines.push(
      `  ${b.name.padEnd(8)} frags ${String(b.frags).padStart(3)} deaths ${String(b.deaths).padStart(3)} ` +
      `(void ${b.voidDeaths}, suicides ${b.suicides}) acc ${(b.accuracy * 100).toFixed(0).padStart(3)}% of ${String(b.shots).padStart(4)} ` +
      `travel ${b.travel.toFixed(0).padStart(4)} m stuck ${b.stuckMax.toFixed(1)} s pads ${b.pads} | ${b.states}`,
    );
  }
  return lines.join('\n');
}

const ARENAS: readonly MapId[] = ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'];

describe('bot matches (headless)', () => {
  for (const id of ARENAS) {
    it(`${id}: 4 medium bots, 120 s — frags, travel, no stuck, budget`, () => {
      const r = runBotMatch(id, 4, 'medium', 120, 1);
      console.log(formatReport(r));
      expect(r.nan).toBe(false);
      expect(r.totalFrags).toBeGreaterThanOrEqual(6);
      for (const b of r.bots) {
        expect(b.travel, `${b.name} travel`).toBeGreaterThanOrEqual(150);
        expect(b.stuckMax, `${b.name} stuck`).toBeLessThan(6);
      }
      expect(r.msPerTick).toBeLessThanOrEqual(2);
    }, 60000);
  }

  for (const id of ARENAS) {
    it(`${id}: 7 nightmare bots, 60 s — logged stats, budget`, () => {
      const r = runBotMatch(id, 7, 'nightmare', 60, 2);
      console.log(formatReport(r));
      expect(r.nan).toBe(false);
      expect(r.totalFrags).toBeGreaterThan(0);
      for (const b of r.bots) expect(b.stuckMax, `${b.name} stuck`).toBeLessThan(6);
      expect(r.msPerTick).toBeLessThanOrEqual(2);
    }, 60000);
  }

  it('is deterministic for a given seed', () => {
    const a = runBotMatch('foundry', 3, 'hard', 20, 7);
    const b = runBotMatch('foundry', 3, 'hard', 20, 7);
    expect(b.positions).toEqual(a.positions);
    expect(b.bots.map((x) => x.frags)).toEqual(a.bots.map((x) => x.frags));
  }, 60000);
});
