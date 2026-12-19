// STUB (T1.5): proto clone with its own identity; replaced by the real SLAGWORKS arena in M3.
import type { MapDef } from './MapDef';
import { proto } from './proto';

export const foundry: MapDef = { ...proto, id: 'foundry', name: 'SLAGWORKS', description: 'Foundry arena (placeholder layout).', theme: 'foundry' };
