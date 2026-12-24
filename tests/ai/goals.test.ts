// T3.9 item goals: the §8.5 need table, the score formula, cost tables, filters, easy-bot awareness and item timers.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  EASY_ITEM_RANGE, GOAL_DISTANCE_SCALE, GoalTables, POWER_WAIT_WINDOW, bestItem, createItemChoice, goalScore,
  isPowerItem, pickupNeed,
} from '../../src/ai/goals';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import { DIFFICULTY, type DifficultyProfile } from '../../src/config/difficulty';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { PICKUPS } from '../../src/config/pickups';
import { WEAPONS } from '../../src/config/weapons';
import type { PickupKind } from '../../src/core/types';
import { buildColliders } from '../../src/maps/builders/colliders';
import { box } from '../../src/maps/helpers';
import type { MapDef, PickupSpot } from '../../src/maps/MapDef';
import { Actor } from '../../src/sim/Actor';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { World } from '../../src/sim/World';

function fresh(): Actor {
  const a = new Actor(1, 'bot', 'T', 0);
  a.resetLoadout();
  return a;
}

describe('pickupNeed (§8.5)', () => {
  it('health and mega', () => {
    const a = fresh();
    a.health = 50;
    expect(pickupNeed(a, 'health')).toBeCloseTo(0.5, 9);
    expect(pickupNeed(a, 'mega')).toBeCloseTo(0.6 + 150 / 200, 9);
    a.health = 100;
    expect(pickupNeed(a, 'health')).toBe(0); // cannot take it
    expect(pickupNeed(a, 'mega')).toBeCloseTo(1.1, 9);
    a.health = 200;
    expect(pickupNeed(a, 'mega')).toBe(0);
  });

  it('armor', () => {
    const a = fresh();
    expect(pickupNeed(a, 'armorLight')).toBe(1);
    a.armor = 100;
    expect(pickupNeed(a, 'armorHeavy')).toBeCloseTo(0.5, 9);
    expect(pickupNeed(a, 'armorShard')).toBeCloseTo(0.5, 9);
    a.armor = 200;
    expect(pickupNeed(a, 'armorShard')).toBe(0);
  });

  it('weapons and ammo', () => {
    const a = fresh();
    expect(pickupNeed(a, 'weaponRocket')).toBe(1);
    expect(pickupNeed(a, 'ammoRockets')).toBeCloseTo(0.1, 9); // ammo without the weapon
    const s = a.weapons.rocket;
    s.owned = true;
    s.reserve = WEAPONS.rocket.maxAmmo;
    expect(pickupNeed(a, 'weaponRocket')).toBe(0); // full: cannot take it
    expect(pickupNeed(a, 'ammoRockets')).toBe(0);
    s.reserve = Math.floor(WEAPONS.rocket.maxAmmo * 0.3);
    expect(pickupNeed(a, 'weaponRocket')).toBeCloseTo(0.2, 9);
    expect(pickupNeed(a, 'ammoRockets')).toBeCloseTo(1 - s.reserve / WEAPONS.rocket.maxAmmo, 9);
    s.reserve = Math.ceil(WEAPONS.rocket.maxAmmo * 0.6);
    expect(pickupNeed(a, 'weaponRocket')).toBe(0); // owned with ≥ 50 % ammo
  });

  it('power items', () => {
    expect(isPowerItem('mega')).toBe(true);
    expect(isPowerItem('armorHeavy')).toBe(true);
    expect(isPowerItem('weaponRail')).toBe(false);
  });
});

describe('goalScore', () => {
  it('botValue · need · awareness / (1 + cost / 15)', () => {
    const def = PICKUPS.armorLight;
    expect(goalScore(def, 1, 1, 0)).toBeCloseTo(def.botValue, 12);
    expect(goalScore(def, 0.5, 0.6, 0)).toBeCloseTo(def.botValue * 0.3, 12);
    expect(goalScore(def, 1, 1, GOAL_DISTANCE_SCALE)).toBeCloseTo(def.botValue / 2, 12);
    expect(goalScore(def, 1, 1, 45)).toBeCloseTo(def.botValue / 4, 12);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Scenario: one 60 x 60 floor with a handful of pickups; the bot stands at the origin.

const SPOTS: PickupSpot[] = [
  { kind: 'health', pos: [5, 0, 0] }, // 0
  { kind: 'health', pos: [-20, 0, 0] }, // 1
  { kind: 'armorLight', pos: [0, 0, 8] }, // 2
  { kind: 'weaponRocket', pos: [10, 0, 10] }, // 3
  { kind: 'mega', pos: [-8, 0, -8] }, // 4 (initial delay: unavailable at start)
  { kind: 'ammoRockets', pos: [0, 0, -5] }, // 5
  { kind: 'weaponRail', pos: [-24, 0, 22] }, // 6 (path cost > EASY_ITEM_RANGE)
];

function scenario(): { world: World; tables: GoalTables; bot: Actor; node: number } {
  const map: MapDef = {
    id: 'proto', name: 'TEST', description: 'goals test', theme: 'grey',
    bounds: { min: [-32, -10, -32], max: [32, 20, 32] }, killY: -20,
    prims: [box([-30, -1, -30], [30, 0, 30], 'floor')],
    spawns: [{ pos: [0, 0, 0], yawDeg: 0 }], pickups: SPOTS, jumpPads: [], lights: [], recommendedBots: [1, 3],
  };
  const col = new CollisionWorld(buildColliders(map));
  const nav = generateNavGraph(map, col);
  const world = new World(map, col, validateMatchConfig({ ...DEFAULT_MATCH, botCount: 1, spectate: true }));
  const bot = world.addActor('bot', 'T', 0);
  world.start();
  bot.pos.set(0, 0, 0);
  bot.resetLoadout();
  const tables = new GoalTables(nav, world.pickups.length);
  return { world, tables, bot, node: nav.nearest(new Vector3(0, 0, 0)) };
}

describe('GoalTables', () => {
  it('match the nav path cost from every node to every pickup node', () => {
    const map = scenario();
    const nav = generateNavGraph(map.world.map, map.world.col);
    const tables = new GoalTables(nav, map.world.pickups.length);
    for (let p = 0; p < SPOTS.length; p++) {
      const goal = nav.pickupNode[p]!;
      expect(goal).toBeGreaterThanOrEqual(0);
      for (const n of [0, 7, Math.floor(nav.nodeCount / 2), nav.nodeCount - 1]) {
        expect(tables.costTo(p, n)).toBeCloseTo(nav.pathCost(n, goal), 3);
      }
      expect(tables.costTo(p, goal)).toBe(0);
    }
    expect(tables.costTo(-1, 0)).toBe(Infinity);
    expect(tables.costTo(0, -1)).toBe(Infinity);
    expect(tables.costTo(SPOTS.length, 0)).toBe(Infinity);
  });
});

describe('bestItem', () => {
  const choice = createItemChoice();
  const SPEED = 4;

  function best(p: DifficultyProfile, setup: (bot: Actor, w: World) => void, filter: Parameters<typeof bestItem>[8] = null): number {
    const { world, tables, bot, node } = scenario();
    setup(bot, world);
    bestItem(bot, p, world.pickups, world.time, tables, node, SPEED, choice, filter);
    return choice.pickup;
  }

  it('bots that overlook most items go for power-ups only when the match is about them', () => {
    const { world, tables, bot, node } = scenario();
    world.pickups.forEach((p) => { p.available = false; });
    const spot = world.pickups.findIndex((p, i) => PICKUPS[p.kind].ammo !== undefined && tables.costTo(i, node) < EASY_ITEM_RANGE);
    Object.assign(world.pickups[spot]!, { kind: 'powerDamage', available: true });
    bestItem(bot, DIFFICULTY.easy, world.pickups, world.time, tables, node, SPEED, choice);
    expect(choice.pickup).toBe(-1);
    bestItem(bot, DIFFICULTY.easy, world.pickups, world.time, tables, node, SPEED, choice, null, true);
    expect(choice.pickup).toBe(spot);
  });

  it('picks the highest §8.5 score among the available items', () => {
    const { world, tables, bot, node } = scenario();
    bot.health = 40;
    const p = DIFFICULTY.medium;
    bestItem(bot, p, world.pickups, world.time, tables, node, SPEED, choice);
    let bestI = -1, bestS = 0;
    world.pickups.forEach((st, i) => {
      if (!st.available) return;
      const s = goalScore(PICKUPS[st.kind], pickupNeed(bot, st.kind), p.itemAwareness, tables.costTo(i, node));
      if (s > bestS) {
        bestS = s;
        bestI = i;
      }
    });
    expect(choice.pickup).toBe(bestI);
    expect(choice.score).toBeCloseTo(bestS, 9);
    expect(choice.cost).toBeCloseTo(tables.costTo(bestI, node), 9);
  });

  it('nearer copies of an item win (distance discount)', () => {
    const p = DIFFICULTY.medium;
    const pick = best(p, (b) => {
      b.health = 30;
      b.armor = 200;
      b.weapons.rocket.owned = true;
      b.weapons.rocket.reserve = WEAPONS.rocket.maxAmmo;
      b.weapons.rail.owned = true;
      b.weapons.rail.reserve = WEAPONS.rail.maxAmmo;
    }, { healthOnly: true });
    expect(pick).toBe(0); // the 5 m health, not the 20 m one
  });

  it('filters: healthOnly, weaponsOnly, maxCost, exclude', () => {
    const p = DIFFICULTY.hard;
    const kindOf = (i: number): PickupKind => SPOTS[i]!.kind;
    const h = best(p, (b) => { b.health = 30; }, { healthOnly: true });
    expect(['health', 'armorLight', 'mega']).toContain(kindOf(h));
    const w = best(p, () => {}, { weaponsOnly: true });
    expect(PICKUPS[kindOf(w)].weapon).toBeDefined();
    expect(best(p, () => {}, { weaponsOnly: true, maxCost: 3 })).toBe(-1);
    const first = best(p, (b) => { b.health = 30; });
    const second = best(p, (b) => { b.health = 30; }, { exclude: first });
    expect(second).not.toBe(first);
    expect(second).toBeGreaterThanOrEqual(0);
  });

  it('skips items the bot cannot use and needs a start node', () => {
    const { world, tables, bot } = scenario();
    bestItem(bot, DIFFICULTY.hard, world.pickups, world.time, tables, -1, SPEED, choice);
    expect(choice.pickup).toBe(-1);
    const pick = best(DIFFICULTY.hard, (b) => {
      b.armor = 200; // health is full, armor full: only weapons / ammo remain
    });
    expect(PICKUPS[SPOTS[pick]!.kind].health).toBeUndefined();
    expect(PICKUPS[SPOTS[pick]!.kind].armor).toBeUndefined();
  });

  it('easy awareness: health and weapons only, within EASY_ITEM_RANGE', () => {
    const p = DIFFICULTY.easy;
    expect(p.itemAwareness).toBeLessThan(0.5);
    // Healthy and armorless: a medium bot wants the armor, an easy bot does not see armor or ammo at all.
    const easy = best(p, () => {});
    expect(['health', 'mega', 'armorLight', 'armorShard', 'ammoRockets']).not.toContain(SPOTS[easy]?.kind);
    expect(SPOTS[best(DIFFICULTY.medium, (b) => { b.weapons.rocket.owned = true; b.weapons.rocket.reserve = 99; })]!.kind)
      .toBe('armorLight');
    // Only the far rail is left: medium walks there, easy ignores it.
    const onlyRail = (b: Actor): void => {
      b.armor = 200;
      b.weapons.rocket.owned = true;
      b.weapons.rocket.reserve = WEAPONS.rocket.maxAmmo;
    };
    const { tables, node } = scenario();
    expect(tables.costTo(6, node)).toBeGreaterThan(EASY_ITEM_RANGE);
    expect(best(DIFFICULTY.medium, onlyRail)).toBe(6);
    expect(best(p, onlyRail)).toBe(-1);
  });

  it('item timers: only timer-tracking bots count items that respawn before they arrive', () => {
    const soon = (b: Actor, w: World): void => {
      b.health = 20;
      for (const st of w.pickups) {
        if (st.kind !== 'health') {
          st.available = false;
          st.respawnAt = w.time + 1000;
        }
      }
      const near = w.pickups[0]!;
      near.available = false;
      near.respawnAt = w.time + 1; // back before (or right when) the bot arrives at 4 m/s
      const far = w.pickups[1]!;
      far.available = false;
      far.respawnAt = w.time + 1000;
    };
    expect(best(DIFFICULTY.medium, soon)).toBe(-1);
    expect(best(DIFFICULTY.hard, soon)).toBe(0);
  });

  it('power items: worth walking to and waiting for up to POWER_WAIT_WINDOW s (hard+)', () => {
    const { world, tables, bot, node } = scenario();
    bot.armor = 200;
    for (const st of world.pickups) {
      if (st.kind !== 'mega') {
        st.available = false;
        st.respawnAt = 1e6;
      }
    }
    const mega = world.pickups[4]!;
    const arrive = tables.costTo(4, node) / SPEED;
    mega.available = false;
    mega.respawnAt = world.time + arrive + 5;
    bestItem(bot, DIFFICULTY.hard, world.pickups, world.time, tables, node, SPEED, choice);
    expect(choice.pickup).toBe(4);
    expect(choice.wait).toBeCloseTo(5, 3);
    const undiscounted = goalScore(PICKUPS.mega, pickupNeed(bot, 'mega'), DIFFICULTY.hard.itemAwareness, choice.cost);
    expect(choice.score).toBeLessThan(undiscounted); // waiting discounts the score
    mega.respawnAt = world.time + arrive + POWER_WAIT_WINDOW + 2;
    bestItem(bot, DIFFICULTY.hard, world.pickups, world.time, tables, node, SPEED, choice);
    expect(choice.pickup).toBe(-1);
    mega.respawnAt = world.time + arrive + 5;
    bestItem(bot, DIFFICULTY.medium, world.pickups, world.time, tables, node, SPEED, choice);
    expect(choice.pickup).toBe(-1);
  });
});
