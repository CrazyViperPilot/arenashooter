// What the menus tell about an arena: taglines for the cards, facts read from the map data. Pure, Node-safe.
import type { MapId } from '../../core/types';
import type { MessageKey } from '../../i18n/i18n';
import { t } from '../../i18n/i18n';
import { MAPS, MENU_MAPS } from '../../maps/registry';
import type { MenuIconId } from './icons';

/** One line for an arena card. */
export const TAGLINES: Readonly<Record<MapId, MessageKey>> = {
  proto: 'Greybox test arena.',
  foundry: 'Molten slag, heavy steel.',
  reactor: 'Fusion core, cold trench.',
  spire: 'Islands over the void.',
  temple: 'Wind halls, twelve updrafts.',
  district: 'Neon streets, wet roofs.',
  archive: 'Book canyons under the sea.',
  caravan: 'A broken freighter at dusk.',
  caldera: 'Six levels over boiling lava.',
  meridian: 'An observatory in the snow.',
  canyon: 'Skywalks over a deep gorge.',
  academy: 'Magic school under the stars.',
  highline: 'A tower above the clouds.',
};

/** Arenas in menu order; `?debug=1` adds the greybox at the end. */
export function menuMaps(debug: boolean): readonly MapId[] {
  return debug ? [...MENU_MAPS, 'proto'] : MENU_MAPS;
}

export interface ArenaFacts {
  /** Bot count the arena was tuned for, e.g. "3-6". */
  bots: string;
  /** Outer size, e.g. "44 x 44". */
  size: string;
  pads: number;
}

export function arenaFacts(id: MapId): ArenaFacts {
  const m = MAPS[id], { min, max } = m.bounds;
  return {
    bots: `${m.recommendedBots[0]}-${m.recommendedBots[1]}`,
    size: `${Math.round(max[0] - min[0])} x ${Math.round(max[2] - min[2])}`,
    pads: m.jumpPads.length,
  };
}

export type ArenaFact = readonly [icon: MenuIconId, value: string, name: string];
/** The three facts shown beside a name: for an arena bots, size and pads, for the climb what waits on the way. */
export function factList(id: MapId): readonly ArenaFact[] {
  const { course, bounds } = MAPS[id], f = arenaFacts(id);
  if (course === undefined) return [['bots', f.bots, t('BOTS')], ['size', f.size, t('M')], ['pads', String(f.pads), t('JUMP PADS')]];
  const top = Math.max(...course.checkpoints.map((c) => c.spawn.pos[1]));
  return [['size', String(Math.round(top - bounds.min[1])), t('M HIGH')], ['check', String(course.checkpoints.length - 1), t('STAGES')], ['records', String(course.targets.length), t('TARGETS')]];
}

/** Signature colour of an arena in the menus (the light that carries it), readable on dark plates. */
export const ARENA_COLOR: Readonly<Record<MapId, string>> = {
  proto: '#35d6ff', foundry: '#ff8a3c', reactor: '#8fe0ff', spire: '#f07be0', temple: '#e9c877', district: '#c79bff', archive: '#7db4ff', caravan: '#ffa25e', caldera: '#ff5a3c', meridian: '#9fd8ff', canyon: '#ff7ad9', academy: '#d9d2ff', highline: '#ffc21f',
};
