// Bot item goals (ARCHITECTURE §8.5 "Goals"): need per pickup kind, the score formula, item-timer handling for
// tracksItemTimers profiles, and per-match cost-to-item tables so scoring every pickup costs a few array reads.
//
// score = botValue · need · itemAwareness / (1 + pathCost / 15)
// need: health (100 − hp)/100 · mega 0.6 + (200 − hp)/200 · armor (200 − armor)/200 ·
//       weapon 1 if not owned / 0.2 if owned with < 50 % ammo / else 0 · ammo 1 − ammo/max (0.1 without the weapon) ·
//       random power-up 1;
//       0 whenever the pickup could not be taken (`canTakePickup`).
// Easy-style awareness (itemAwareness < 0.5): only health (incl. mega) and weapons within EASY_ITEM_RANGE path cost.
// Timers (tracksItemTimers): an item that respawns before the bot can arrive counts as available; power items
// (mega, heavy armor) respawning up to POWER_WAIT_WINDOW s after arrival are worth walking to and waiting at.
import { PICKUPS, type PickupDef } from '../config/pickups';
import type { DifficultyProfile } from '../config/difficulty';
import { WEAPONS } from '../config/weapons';
import type { PickupKind } from '../core/types';
import type { Actor } from '../sim/Actor';
import { canTakePickup } from '../sim/pickups';
import { totalAmmo } from '../sim/weapons';
import type { PickupState } from '../sim/World';
import type { NavGraph } from './navgraph/NavGraph';

export const GOAL_DISTANCE_SCALE = 15; // m of path cost that halves a score
export const SEEK_ITEM_THRESHOLD = 0.35; // §8.4: best goal score ≥ this → seekItem
export const EASY_ITEM_RANGE = 25;
export const TIMER_SLACK = 1.0; // s: respawning this long after arrival still counts as "available"
export const POWER_WAIT_WINDOW = 10; // s of waiting a timer-tracking bot accepts for a power item
const POWER_WAIT_SCALE = 8;

export function isPowerItem(kind: PickupKind): boolean {
  return kind === 'mega' || kind === 'armorHeavy';
}

/** §8.5 need (0..1.6) of `actor` for a pickup of `kind`; 0 if it could not take it. */
export function pickupNeed(actor: Actor, kind: PickupKind): number {
  const d = PICKUPS[kind];
  if (!canTakePickup(actor, d)) return 0;
  if (d.health !== undefined) {
    if (kind === 'mega') return 0.6 + Math.max(0, 200 - actor.health) / 200;
    return Math.max(0, d.health.cap - actor.health) / d.health.cap;
  }
  if (d.armor !== undefined) return Math.max(0, 200 - actor.armor) / 200;
  if (d.weapon !== undefined) {
    const s = actor.weapons[d.weapon];
    if (!s.owned) return 1;
    return totalAmmo(actor, d.weapon) < WEAPONS[d.weapon].maxAmmo * 0.5 ? 0.2 : 0;
  }
  if (d.ammo !== undefined) {
    if (!actor.weapons[d.ammo].owned) return 0.1;
    return Math.max(0, 1 - totalAmmo(actor, d.ammo) / WEAPONS[d.ammo].maxAmmo);
  }
  return d.power !== undefined ? 1 : 0;
}

/** §8.5 goal score. */
export function goalScore(def: PickupDef, need: number, awareness: number, pathCost: number): number {
  return (def.botValue * need * awareness) / (1 + pathCost / GOAL_DISTANCE_SCALE);
}

/** Item kinds an easy-style bot (itemAwareness < 0.5) considers at all. */
export function lowAwarenessKind(kind: PickupKind): boolean {
  const d = PICKUPS[kind];
  return d.health !== undefined || d.weapon !== undefined;
}

/**
 * Path cost from every nav node to every pickup node (reverse Dijkstra per pickup, computed once per match;
 * ~40 pickups × ~400 nodes). Index: `pickup * nodeCount + node`. Infinity = unreachable.
 */
export class GoalTables {
  readonly nodeCount: number;
  readonly pickupCount: number;
  private readonly cost: Float32Array;

  constructor(nav: NavGraph, pickupCount: number) {
    const n = nav.nodeCount;
    this.nodeCount = n;
    this.pickupCount = pickupCount;
    this.cost = new Float32Array(Math.max(1, pickupCount * n)).fill(Infinity);
    // Reverse CSR: for node v, the links u → v (u, cost).
    const links = nav.links;
    const start = new Int32Array(n + 1);
    for (const l of links) start[l.to + 1]!++;
    for (let i = 1; i <= n; i++) start[i]! += start[i - 1]!;
    const from = new Int32Array(links.length);
    const cost = new Float64Array(links.length);
    const fill = start.slice(0, n);
    for (const l of links) {
      const k = fill[l.to]!++;
      from[k] = l.from;
      cost[k] = l.cost;
    }
    const dist = new Float64Array(n);
    const heapNode = new Int32Array(links.length + n + 1);
    const heapKey = new Float64Array(links.length + n + 1);
    for (let p = 0; p < pickupCount; p++) {
      const goal = p < nav.pickupNode.length ? nav.pickupNode[p]! : -1;
      if (goal < 0) continue;
      dist.fill(Infinity);
      dist[goal] = 0;
      let size = 0;
      const push = (node: number, key: number): void => {
        let i = size++;
        while (i > 0) {
          const parent = (i - 1) >> 1;
          if (heapKey[parent]! <= key) break;
          heapNode[i] = heapNode[parent]!;
          heapKey[i] = heapKey[parent]!;
          i = parent;
        }
        heapNode[i] = node;
        heapKey[i] = key;
      };
      push(goal, 0);
      while (size > 0) {
        const v = heapNode[0]!, dv = heapKey[0]!;
        // pop
        size--;
        if (size > 0) {
          const lastNode = heapNode[size]!, lastKey = heapKey[size]!;
          let i = 0;
          for (;;) {
            const l = 2 * i + 1;
            if (l >= size) break;
            const r = l + 1;
            const c = r < size && heapKey[r]! < heapKey[l]! ? r : l;
            if (heapKey[c]! >= lastKey) break;
            heapNode[i] = heapNode[c]!;
            heapKey[i] = heapKey[c]!;
            i = c;
          }
          heapNode[i] = lastNode;
          heapKey[i] = lastKey;
        }
        if (dv > dist[v]!) continue;
        for (let k = start[v]!, kEnd = start[v + 1]!; k < kEnd; k++) {
          const u = from[k]!;
          const du = dv + cost[k]!;
          if (du < dist[u]!) {
            dist[u] = du;
            push(u, du);
          }
        }
      }
      const base = p * n;
      for (let i = 0; i < n; i++) this.cost[base + i] = dist[i]!;
    }
  }

  /** Path cost node → pickup `p` (Infinity if unreachable or unknown). */
  costTo(p: number, node: number): number {
    if (node < 0 || node >= this.nodeCount || p < 0 || p >= this.pickupCount) return Infinity;
    return this.cost[p * this.nodeCount + node]!;
  }
}

export interface ItemChoice {
  pickup: number; // index into world.pickups, -1 = none
  score: number;
  cost: number; // path cost
  wait: number; // expected seconds of waiting at the item after arrival (timed power items)
}

export function createItemChoice(): ItemChoice {
  return { pickup: -1, score: 0, cost: Infinity, wait: 0 };
}

export interface ItemFilter {
  /** Only health / armor items (retreat). */
  healthOnly?: boolean;
  /** Only weapon pickups (fetching a new weapon during a fight). */
  weaponsOnly?: boolean;
  /** Maximum path cost (m). */
  maxCost?: number;
  /** Pickup index to skip (e.g. a goal that just failed). */
  exclude?: number;
}

/**
 * Best pickup for `actor` from nav node `fromNode` (§8.5 score; timers for tracksItemTimers). `speed` = the bot's
 * travel speed (m/s) for arrival estimates. `powersForAll`: a match about power-ups, so bots that overlook most items go
 * for them too. Writes into `out` (pickup -1 if nothing scores > 0) and returns it.
 */
export function bestItem(
  actor: Actor, p: DifficultyProfile, pickups: readonly PickupState[], time: number, tables: GoalTables,
  fromNode: number, speed: number, out: ItemChoice, filter: ItemFilter | null = null, powersForAll = false,
): ItemChoice {
  out.pickup = -1;
  out.score = 0;
  out.cost = Infinity;
  out.wait = 0;
  if (fromNode < 0) return out;
  const low = p.itemAwareness < 0.5;
  const maxCost = Math.min(filter?.maxCost ?? Infinity, low ? EASY_ITEM_RANGE : Infinity);
  const v = Math.max(speed, 0.5);
  for (let i = 0; i < pickups.length; i++) {
    const st = pickups[i]!;
    if (filter !== null && filter.exclude === i) continue;
    const def = PICKUPS[st.kind];
    if (low && !lowAwarenessKind(st.kind) && !(powersForAll && def.power !== undefined)) continue;
    if (filter?.healthOnly === true && def.health === undefined && def.armor === undefined) continue;
    if (filter?.weaponsOnly === true && def.weapon === undefined) continue;
    const cost = tables.costTo(i, fromNode);
    if (!(cost <= maxCost)) continue;
    const need = pickupNeed(actor, st.kind);
    if (need <= 0) continue;
    let score = goalScore(def, need, p.itemAwareness, cost);
    let wait = 0;
    if (!st.available) {
      if (!p.tracksItemTimers) continue;
      const left = st.respawnAt - time;
      const arrive = cost / v;
      if (left > arrive + TIMER_SLACK) {
        if (!isPowerItem(st.kind) || left > arrive + POWER_WAIT_WINDOW) continue;
        wait = left - arrive;
        score /= 1 + wait / POWER_WAIT_SCALE;
      }
    }
    if (score > out.score) {
      out.pickup = i;
      out.score = score;
      out.cost = cost;
      out.wait = wait;
    }
  }
  return out;
}
