// Campaign (docs/campaign): a chapter is one long fight against the robots of its sector. Lives, reinforcements and who is on whose
// side are those of the survival mode; here is what makes it a chapter: the commander at its end, or the Core.
import { ANCHORS, chapterDef, COMMANDER_AT, togetherNow } from '../config/campaign';
import { GUARDS } from '../config/climb';
import { MAX_BOTS } from '../config/constants';
import type { MatchConfig } from '../config/match';
import { createCore, openingCore, stepCore, type CoreState } from './core';
import { endMatch } from './match';
import { sendBot, takeLosses } from './survival';
import type { World } from './World';

/** s between "engage" and the first robot. */
const FIRST_DELAY = 1.2;

export interface CampaignState {
  readonly chapter: number;
  /** The end of the last chapter; null everywhere else, and before the actors exist. */
  core: CoreState | null;
  started: boolean;
  half: boolean;
  /** The last robot of the sector while it is there, else -1. */
  commander: number;
}

export function createCampaignState(c: MatchConfig): CampaignState | null {
  return c.mode !== 'campaign' ? null : { chapter: c.chapter, core: null, started: false, half: false, commander: -1 };
}

export function hasCore(c: MatchConfig): boolean {
  return c.mode === 'campaign' && chapterDef(c.chapter).commander === null;
}

/** Bots a match needs, whether they stand at the start or not: all of them are created before it. */
export function botSlots(c: MatchConfig): number {
  switch (c.mode) {
    case 'deathmatch': return c.botCount;
    case 'survival': return MAX_BOTS;
    case 'climb': return c.enemies ? GUARDS : 0;
    case 'campaign': return hasCore(c) ? MAX_BOTS - 1 - ANCHORS : MAX_BOTS;
  }
}

/** Last chapter: the Core and its anchors join the actors, after everybody else. */
export function addCore(world: World, c: CampaignState): void {
  if (hasCore(world.config) && c.core === null) c.core = createCore(world);
}

/** Where the arrow of the HUD points: the next anchor, the open Core, or the last robot of a chapter; -1 for nobody. */
export function campaignGuide(world: World, c: CampaignState): number {
  const me = world.actors[0], s = world.survival;
  if (me === undefined || s === null) return -1;
  if (c.core === null) {
    if (s.def.count - s.down > 1 || s.waiting > 0) return -1;
    for (let i = 1; i < world.actors.length; i++) if (world.actors[i]!.alive) return i;
    return -1;
  }
  if (c.core.open) return c.core.actor.alive ? c.core.actor.id : -1;
  let best = -1, near = Infinity;
  for (let i = 0; i < c.core.anchors.length; i++) {
    const a = c.core.anchors[i]!, d = a.pos.distanceToSquared(me.pos);
    if (a.alive && d < near) { near = d; best = a.id; }
  }
  return best;
}

/** After the tick's kills: who fell, who comes, and whether the chapter is over. */
export function stepCampaign(world: World, c: CampaignState): void {
  const s = world.survival, me = world.actors[0];
  if (s === null || me === undefined || world.match.phase !== 'playing') return;
  const now = world.time, chapter = c.chapter;
  if (!c.started) {
    c.started = true;
    s.nextAt = now + FIRST_DELAY;
    if (c.core !== null) openingCore(world, c.core);
    world.emit({ type: 'chapter', part: 'start', chapter });
  }
  const standing = takeLosses(world, s, me);
  if (standing < 0) {
    world.emit({ type: 'chapter', part: 'lost', chapter });
    return;
  }
  if (c.commander >= 0 && !world.actors[c.commander]!.alive) c.commander = -1;
  if (c.core !== null) {
    const stage = c.core.stage;
    stepCore(world, c.core, s.rng);
    if (!c.core.actor.alive) {
      // Without the Core nobody tells them to stand.
      for (let i = 1; i < world.actors.length; i++) {
        const a = world.actors[i]!;
        if (a.alive) { a.alive = false; a.deathTime = now; }
      }
      win(world, chapter);
      return;
    }
    if (c.core.stage !== stage) { // fresh guards with every new shield
      s.waiting = s.def.count;
      s.down = 0;
    }
  }
  const last = s.waiting === 1 && s.def.bosses > 0;
  if (s.waiting > 0 && standing < togetherNow(s.def, s.down) && now >= s.nextAt && me.alive && !(last && standing > COMMANDER_AT)) {
    const bot = sendBot(world, s, me, standing);
    if (last && bot !== null) {
      c.commander = bot.id;
      world.emit({ type: 'chapter', part: 'commander', chapter });
    }
  }
  if (c.core !== null) return;
  if (!c.half && s.down * 2 >= s.def.count) {
    c.half = true;
    world.emit({ type: 'chapter', part: 'half', chapter });
  }
  if (s.down >= s.def.count) win(world, chapter);
}

function win(world: World, chapter: number): void {
  world.emit({ type: 'chapter', part: 'won', chapter });
  endMatch(world, 0, false);
}
