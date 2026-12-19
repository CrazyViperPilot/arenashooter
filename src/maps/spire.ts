// STUB (T1.5): proto clone with its own identity; replaced by the real VOID SPIRE arena in M3.
import type { MapDef } from './MapDef';
import { proto } from './proto';

export const spire: MapDef = { ...proto, id: 'spire', name: 'VOID SPIRE', description: 'Spire arena (placeholder layout).', theme: 'spire' };
