// Map registry (ARCHITECTURE §3).
import type { MapId } from '../core/types';
import type { MapDef } from './MapDef';
import { academy } from './academy';
import { archive } from './archive';
import { caldera } from './caldera';
import { canyon } from './canyon';
import { caravan } from './caravan';
import { district } from './district';
import { foundry } from './foundry';
import { highline } from './highline';
import { meridian } from './meridian';
import { proto } from './proto';
import { reactor } from './reactor';
import { spire } from './spire';
import { temple } from './temple';

export const MAPS: Readonly<Record<MapId, MapDef>> = { proto, foundry, reactor, spire, temple, district, archive, caravan, caldera, meridian, canyon, academy, highline };
/** Arenas offered in the menu (proto only with ?debug=1, handled by the UI). The course (`highline`) belongs to a mode of its own. */
export const MENU_MAPS: readonly MapId[] = ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'];
