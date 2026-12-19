// Bot identities (ARCHITECTURE §8.6): name + identity colour (trim, kill feed, scoreboard). The colours are the §8.6
// palette; the names are original call signs (T3.9 replaced several §8.6 placeholder names that collide with
// characters / items of existing games, see the task report). The player is PLAYER_COLOR.

export interface BotIdentity {
  readonly name: string;
  readonly color: number;
}

export const BOT_ROSTER: readonly BotIdentity[] = [
  { name: 'Kerf', color: 0xff9f3a },
  { name: 'Gloam', color: 0x9a6bff },
  { name: 'Patina', color: 0x34d6c4 },
  { name: 'Shim', color: 0xffd23a },
  { name: 'Ostra-9', color: 0xff5fb7 },
  { name: 'Halcyon', color: 0x5ab8ff },
  { name: 'Lichen', color: 0x7be05a },
  { name: 'Scoria', color: 0xff5a4a },
];

/** The local player's identity colour (§8.6). */
export const PLAYER_COLOR = 0xe8f4ff;

/** Identity for the i-th bot of a match (wraps around the roster). */
export function botIdentity(i: number): BotIdentity {
  const n = BOT_ROSTER.length;
  return BOT_ROSTER[((i % n) + n) % n]!;
}
