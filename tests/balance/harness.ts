// Balance tournament harness (T5.2): headless, deterministic bot-vs-bot matches with a per-bot difficulty, collecting
// frag shares per difficulty group, kills per weapon, pickups per kind, accuracy and stuck time. No wall clock inside
// the sim; every result is a pure function of (arena, difficulties, seconds, seed).
import { SIM_DT } from '../../src/config/constants';
import { validateMatchConfig } from '../../src/config/match';
import { VARIANTS, type VariantId } from '../../src/config/variants';
import type { DifficultyId, MapId, PickupKind, WeaponId } from '../../src/core/types';
import { WEAPON_ORDER } from '../../src/core/types';
import { WEAPONS } from '../../src/config/weapons';
import { BotManager } from '../../src/ai/BotManager';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavGraph } from '../../src/ai/navgraph/NavGraph';
import { buildColliders } from '../../src/maps/builders/colliders';
import { MAPS } from '../../src/maps/registry';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';
import type { Actor } from '../../src/sim/Actor';

export const ARENAS: readonly MapId[] = ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'];
export const DIFFICULTIES: readonly DifficultyId[] = ['easy', 'medium', 'hard', 'nightmare'];

const STUCK_RADIUS = 0.5;
const TELEPORT = 2;

export interface GroupStats {
  difficulty: DifficultyId;
  bots: number;
  kills: number; // frags earned by killing another bot (no suicides)
  deaths: number;
  shots: number;
  hits: number;
  pulseShots: number; // pulse rifle only (the §8.6 accuracy bands were measured with it)
  pulseHits: number;
  damage: number; // damage dealt to others
  aliveSeconds: number; // summed over the group's bots
  killsByWeapon: Record<WeaponId, number>;
}

export interface TournamentResult {
  map: MapId;
  seconds: number;
  seed: number;
  groups: GroupStats[]; // distinct difficulties in order of first appearance
  killsByWeapon: Record<WeaponId, number>;
  totalKills: number;
  pickups: Partial<Record<PickupKind, number>>;
  stuckMax: number; // longest stretch (s) of a path-following bot without 0.5 m of progress
  brainStuckMax: number; // the bots' own detector (wants to move, no progress)
  stuckGoalResets: number;
  nan: boolean;
  voidDeaths: number;
  positions: number[];
}

const navCache = new Map<string, { col: CollisionWorld; nav: NavGraph }>();
export function navFor(id: MapId, variant: VariantId = 'classic'): { col: CollisionWorld; nav: NavGraph } {
  const key = `${id}:${VARIANTS[variant].gravity}`;
  let e = navCache.get(key);
  if (e === undefined) {
    const col = new CollisionWorld(buildColliders(MAPS[id]));
    e = { col, nav: generateNavGraph(MAPS[id], col, { variant }) };
    navCache.set(key, e);
  }
  return e;
}

export function resetNav(id: MapId): void {
  for (const key of navCache.keys()) if (key.startsWith(`${id}:`)) navCache.delete(key);
}

export function emptyWeaponCounts(): Record<WeaponId, number> {
  return { pulse: 0, shotgun: 0, plasma: 0, rocket: 0, rail: 0 };
}

/**
 * One match: bot i has difficulty `diffs[i]` (2..8 bots, spectate, no player). `weaponOnly` restricts the match to a
 * single weapon (every bot is stripped of the others on every spawn; used for weapon-only variants). `powerups` false: only the
 * fixed items, for tests of an arena's layout.
 */
export function runTournament(mapId: MapId, diffs: readonly DifficultyId[], seconds: number, seed: number, weaponOnly?: WeaponId, trace?: (world: World, bots: BotManager, actors: readonly Actor[]) => void, powerups = true, variant: VariantId = 'classic'): TournamentResult {
  const map = MAPS[mapId];
  const { col, nav } = navFor(mapId, variant);
  const config = validateMatchConfig({
    mapId, botCount: diffs.length, difficulty: diffs[0]!, spectate: true, seed, fragLimit: 0, timeLimitMin: 20, dummies: 0, powerups, variant,
  });
  const world = new World(map, col, config);
  const bots = new BotManager(world, nav, diffs[0]!, seed);
  const actors = diffs.map((d) => bots.addBots(1, d)[0]!);
  world.start();
  const n = actors.length;
  const byId = new Map<number, number>();
  actors.forEach((a, i) => byId.set(a.id, i));
  const anchorX = new Float64Array(n), anchorY = new Float64Array(n), anchorZ = new Float64Array(n), anchorT = new Float64Array(n);
  const stuckMax = new Float64Array(n);
  const wasAlive = new Uint8Array(n);
  const events: GameEvent[] = [];
  const kills = new Float64Array(n);
  const botKillsByWeapon = actors.map(() => emptyWeaponCounts());
  const killsByWeapon = emptyWeaponCounts();
  const pickups: Partial<Record<PickupKind, number>> = {};
  const brains = actors.map((a) => bots.brainOf(a.id)!);
  const pulseShots = new Float64Array(n), pulseHits = new Float64Array(n);
  const aliveTicks = new Float64Array(n);
  let nan = false;
  let totalKills = 0;
  const ticks = Math.round(seconds / SIM_DT);
  for (let t = 0; t < ticks; t++) {
    if (weaponOnly !== undefined) lockWeapon(actors, weaponOnly);
    bots.update();
    world.step();
    events.length = 0;
    world.drainEvents(events);
    bots.onEvents(events);
    for (let k = 0; k < events.length; k++) {
      const e = events[k]!;
      if (e.type === 'kill') {
        if (!e.suicide && e.killer >= 0 && e.cause !== 'void' && e.cause !== 'world') {
          const ki = byId.get(e.killer);
          if (ki !== undefined) {
            kills[ki]!++;
            botKillsByWeapon[ki]![e.cause]++;
            killsByWeapon[e.cause]++;
            totalKills++;
          }
        } else if (!e.suicide && e.killer >= 0) {
          const ki = byId.get(e.killer);
          if (ki !== undefined) { kills[ki]!++; totalKills++; }
        }
      } else if (e.type === 'fire' && e.weapon === 'pulse') {
        const ai = byId.get(e.actor);
        if (ai !== undefined) pulseShots[ai]!++;
      } else if (e.type === 'hitscan' && e.weapon === 'pulse' && e.hitActor >= 0) {
        const ai = byId.get(e.actor);
        if (ai !== undefined) pulseHits[ai]!++;
      } else if (e.type === 'pickup') {
        pickups[e.kind] = (pickups[e.kind] ?? 0) + 1;
      }
    }
    if (trace !== undefined) trace(world, bots, actors);
    const playing = world.match.phase === 'playing' || world.match.phase === 'overtime';
    for (let i = 0; i < n; i++) {
      const a = actors[i]!;
      const p = a.pos;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z) || !Number.isFinite(a.aimDir.x)) nan = true;
      if (!a.alive || !playing) { wasAlive[i] = 0; continue; }
      aliveTicks[i]!++;
      if (wasAlive[i] === 0) {
        anchorX[i] = p.x; anchorY[i] = p.y; anchorZ[i] = p.z; anchorT[i] = world.time;
        wasAlive[i] = 1;
        continue;
      }
      const d = Math.hypot(p.x - anchorX[i]!, p.y - anchorY[i]!, p.z - anchorZ[i]!);
      // Only a bot that is following a path counts as stuck (an engaged bot holding a firing position strafes in place).
      if (d >= STUCK_RADIUS || d >= TELEPORT || brains[i]!.moveMode !== 'path') {
        anchorX[i] = p.x; anchorY[i] = p.y; anchorZ[i] = p.z; anchorT[i] = world.time;
      } else {
        stuckMax[i] = Math.max(stuckMax[i]!, world.time - anchorT[i]!);
      }
    }
  }
  const order: DifficultyId[] = [];
  for (const d of diffs) if (!order.includes(d)) order.push(d);
  const groups: GroupStats[] = order.map((d) => ({
    difficulty: d, bots: 0, kills: 0, deaths: 0, shots: 0, hits: 0, pulseShots: 0, pulseHits: 0, damage: 0, aliveSeconds: 0, killsByWeapon: emptyWeaponCounts(),
  }));
  let voidDeaths = 0, resets = 0, stuck = 0, brainStuck = 0;
  for (let i = 0; i < n; i++) {
    const g = groups[order.indexOf(diffs[i]!)]!;
    const a = actors[i]!;
    const b = bots.brainOf(a.id)!;
    g.bots++;
    g.kills += kills[i]!;
    g.deaths += a.deaths;
    g.shots += a.shotsFired;
    g.hits += a.shotsHit;
    g.pulseShots += pulseShots[i]!;
    g.pulseHits += pulseHits[i]!;
    g.damage += a.damageDealt;
    g.aliveSeconds += aliveTicks[i]! * SIM_DT;
    for (const w of WEAPON_ORDER) g.killsByWeapon[w] += botKillsByWeapon[i]![w];
    voidDeaths += b.metrics.voidDeaths;
    resets += b.metrics.stuckNewGoals;
    brainStuck = Math.max(brainStuck, b.metrics.stuckWorst);
    stuck = Math.max(stuck, stuckMax[i]!);
  }
  return {
    map: mapId, seconds, seed, groups, killsByWeapon, totalKills, pickups, stuckMax: stuck, brainStuckMax: brainStuck, stuckGoalResets: resets,
    nan, voidDeaths, positions: actors.flatMap((a) => [a.pos.x, a.pos.y, a.pos.z]),
  };
}

/** Weapon-only variant: every living actor owns just `w` (full ammo) and keeps it in hand. */
function lockWeapon(actors: readonly Actor[], w: WeaponId): void {
  const def = WEAPONS[w];
  for (const a of actors) {
    if (!a.alive) continue;
    for (const id of WEAPON_ORDER) a.weapons[id].owned = id === w;
    const s = a.weapons[w];
    if (def.magSize > 0) { if (s.mag < def.magSize && a.weaponPhase === 'idle') { const m = Math.min(def.magSize - s.mag, def.maxAmmo); s.mag += m; } s.reserve = Math.max(s.reserve, def.maxAmmo - def.magSize); }
    else s.reserve = def.maxAmmo;
    if (a.weapon !== w) { a.weapon = w; a.pendingWeapon = null; a.weaponPhase = 'idle'; a.weaponTimer = 0; }
  }
}

/** Frag share of the first group in a two-group result (kills / (kills + kills of the other)). */
export function share(r: TournamentResult, group = 0): number {
  let tot = 0;
  for (const g of r.groups) tot += g.kills;
  return tot > 0 ? r.groups[group]!.kills / tot : 0.5;
}

/** n bots of difficulty `a` then n of `b`. */
export function split(a: DifficultyId, b: DifficultyId, n = 4): DifficultyId[] {
  return [...Array<DifficultyId>(n).fill(a), ...Array<DifficultyId>(n).fill(b)];
}
export function uniform(d: DifficultyId, n = 7): DifficultyId[] {
  return Array<DifficultyId>(n).fill(d);
}
