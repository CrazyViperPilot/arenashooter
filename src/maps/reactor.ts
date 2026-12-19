// STUB (T1.5): proto clone with its own identity; replaced by the real CRYO REACTOR arena in M3.
import type { MapDef } from './MapDef';
import { proto } from './proto';

export const reactor: MapDef = { ...proto, id: 'reactor', name: 'CRYO REACTOR', description: 'Reactor arena (placeholder layout).', theme: 'reactor' };
