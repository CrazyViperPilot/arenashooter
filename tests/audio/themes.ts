import { ARENA_SCENES } from '../../src/audio/arenaSounds';
import type { ArenaScene } from '../../src/audio/arenaSounds';

export const THEMES_WITH_SCENE: ArenaScene[] = Object.values(ARENA_SCENES).filter((s): s is ArenaScene => s !== undefined);
