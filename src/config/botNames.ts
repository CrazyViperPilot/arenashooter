// Bot identities (ARCHITECTURE §8.6): name + identity colour (trim, kill feed, scoreboard). The names are original call
// signs (T3.9 replaced several §8.6 placeholder names that collide with characters / items of existing games). The player
// is PLAYER_COLOR.
//
// Colours are ARENA-AWARE (T5.3, M4 review): the §8.6 roster colours (orange / gold / teal / blue / pink ...) sit right
// next to the arena accents (foundry amber, reactor cyan, spire magenta + gold), so every arena has its own identity
// table whose hues keep >= 35 degrees away from that arena's accent / secondary / pad colours (tests/config/botNames.test.ts
// enforces it). A second, colour-blind-safe table per arena (Okabe-Ito based: blue / orange-yellow axis, white, light /
// dark steps) is selected by `Settings.botPalette === 'colorblind'`; in that mode BotViews also draws a per-identity
// stripe pattern (`botPatternOf`) so bots stay distinguishable without colour.
//
// `GameSession` calls `setBotPalette(settings.botPalette, map.theme)` before it creates the bots; `botIdentity(i)` and
// `botPatternOf(color)` read that state (defaults: standard palette, grey theme = the original roster).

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
  { name: 'Alder', color: 0x5ab8ff },
  { name: 'Lichen', color: 0x7be05a },
  { name: 'Scoria', color: 0xff5a4a },
  { name: 'Ferrule', color: 0xe83cff },
  { name: 'Tarn', color: 0xfff0a8 },
];

export type BotPaletteId = 'standard' | 'colorblind';
export type BotPaletteTheme = 'default' | 'foundry' | 'reactor' | 'spire' | 'temple' | 'district' | 'archive' | 'caravan' | 'caldera' | 'meridian' | 'canyon' | 'academy';
/** One colour per roster entry. */
type Ten = readonly [number, number, number, number, number, number, number, number, number, number];

/** Identity colours per arena (index = roster index). `default` = grey proto / lobby = the original roster. */
export const BOT_PALETTES: Readonly<Record<BotPaletteId, Readonly<Record<BotPaletteTheme, Ten>>>> = {
  standard: {
    default: [0xff9f3a, 0x9a6bff, 0x34d6c4, 0xffd23a, 0xff5fb7, 0x5ab8ff, 0x7be05a, 0xff5a4a, 0xe83cff, 0xfff0a8],
    // amber arena: no oranges or golds, the only red is a crimson
    foundry: [0x4aa8ff, 0x9a6bff, 0x34d6c4, 0xf0f4ff, 0xff5fb7, 0x2f7bff, 0x7be05a, 0xb4ff3a, 0xff1f4a, 0xff3cff],
    // cyan arena: warm colours, violets and greens
    reactor: [0xff9f3a, 0x9a6bff, 0xff5fb7, 0xffd23a, 0xd25cff, 0xfff0d8, 0x9be84a, 0xff5a4a, 0xc8b4ff, 0xc07a68],
    // magenta / gold arena: cool colours and reds
    spire: [0x35d6ff, 0x5ae070, 0x2fe0b0, 0xe8f4ff, 0xb0ff4a, 0x4a7aff, 0xb8ffd8, 0xff4a3a, 0xa040ff, 0xc87070],
    // sandstone / bronze / jade arena: blues, violets, reds and one acid yellow-green, no oranges, golds or teals
    temple: [0x2f6bff, 0x9a3dff, 0x18b4ff, 0xf4f8ff, 0xff2fae, 0x1a2f9c, 0xb4f02a, 0xff2448, 0xc890b0, 0x3a8a1c],
    // night-blue arena, acid yellow neon, warm windows: light blues, pinks, crimson and greens, no yellows, oranges or dark tones
    district: [0xff3fa8, 0xb06cff, 0x24dcb8, 0xf4f8ff, 0x3f8cff, 0x74dcff, 0x54e068, 0xff2a58, 0xff99aa, 0xff20ff],
    // ultramarine sea, warm lamps, dark wood: greens, violets and pinks, all bright, no blues, ambers or browns
    archive: [0xff3fa8, 0xb455ff, 0x24dcb8, 0xf4f8ff, 0xb8f02e, 0xc8ffe0, 0x2cc84a, 0xff2a55, 0xd0b0ff, 0xff20ff],
    // red rock, orange dusk, violet engines: cyans, blues, greens and pinks, no reds, oranges, ambers or violets
    caravan: [0xff3fc0, 0x1fd8a8, 0x74dcff, 0xf4f8ff, 0xffa8dc, 0x2f8cff, 0x54e040, 0xff2a78, 0xa0ffe0, 0xdcff5a],
    // black basalt, red-orange lava, olivine green: blues, violets, pinks and pale tones, no reds, oranges, ambers or yellow-greens
    caldera: [0xff48c4, 0xa86cff, 0x1fd8c4, 0xf4f8ff, 0x3f8cff, 0x8fe4ff, 0xffb0e4, 0xe020ff, 0x5a5cff, 0xf6ffa8],
    // snow, blue ice, amber lamps, golden pads: crimson, greens, blues and violets, nothing between orange and lime
    meridian: [0xff2a55, 0x9a5cff, 0x18d8b8, 0xf4f8ff, 0x2f6bff, 0x5ad0ff, 0x3ecb3a, 0xd83cff, 0xb4ffb8, 0xc4aaff],
    // red, orange and cream rock, green shale, turquoise water, blue sky: strong blues, violet, crimson and pink, white, lime, no reds, oranges, browns or teals
    canyon: [0x1f68ff, 0x7a4cff, 0xb4ff2e, 0xf4f8ff, 0xff8fb0, 0x00b4ff, 0x18e05a, 0xff1f50, 0xb8b0ff, 0x2a1ea8],
    // honey stone, brown oak, amber candles, violet night, white pads: strong cool colours, greens, pinks and one crimson, no ambers, browns or whites
    academy: [0x2f8cff, 0xff3fb4, 0x18e0c0, 0xb8f02e, 0xc050ff, 0x7ee0ff, 0x2ccc48, 0xff2450, 0xffa0d8, 0x4848ff],
  },
  colorblind: {
    default: [0xe69f00, 0x56b4e9, 0x00c896, 0xf0e442, 0xcc79a7, 0x3a86ff, 0xf4f4ff, 0xd55e00, 0xff335c, 0xa3ff8c],
    foundry: [0x56b4e9, 0x3a6bff, 0x00c896, 0xf4f4ff, 0xe089c0, 0x9a8cff, 0xb8ffd8, 0x7fe8ff, 0xff2048, 0x78ff38],
    reactor: [0xe69f00, 0xf0e442, 0xd55e00, 0xcc79a7, 0xfff4e0, 0x7a5cff, 0xb8e04a, 0xff3a5a, 0x9477d9, 0xc2c8ff],
    spire: [0x56b4e9, 0x00c896, 0x3a7bff, 0xf4f4ff, 0xe0443a, 0xb8ffd8, 0x9be84a, 0x2a4cd0, 0x33ff85, 0x49b8b8],
    temple: [0x1f8fe0, 0x2a3fd0, 0x9ad8ff, 0xf4f4ff, 0xd060b0, 0x5a1fa0, 0xc8f060, 0xd81e50, 0x3a10ff, 0x9bcc9b],
    district: [0x56b4e9, 0x3a6bff, 0x00c896, 0xf4f4ff, 0xe089c0, 0xa89cff, 0xb8ffd8, 0xd8286e, 0x60ff40, 0xff2040],
    archive: [0xc8f060, 0x9a50ff, 0x00c896, 0xf4f4ff, 0xe089c0, 0xb8ffd8, 0x2a9a48, 0xd8286e, 0x60ff40, 0xff2040],
    caravan: [0x56b4e9, 0x00c896, 0xf4f4ff, 0xe089c0, 0xb8ffd8, 0x1f6fd0, 0xd8f060, 0xd8286e, 0x60ff40, 0x1c8a6a],
    caldera: [0x56b4e9, 0x3a6bff, 0x00c8b4, 0xf4f4ff, 0xe089c0, 0xa89cff, 0xb8fff0, 0xd8286e, 0xf4ffa0, 0x8a3cff],
    meridian: [0x56b4e9, 0x2a48e0, 0x00c896, 0xf4f4ff, 0xb08cff, 0xb8ffd8, 0xff3060, 0x5a1fa0, 0x60ff40, 0x1c8a6a],
    canyon: [0x2f6fff, 0x1a2f9c, 0x8ad8ff, 0xf4f4ff, 0xd8ff50, 0x6a3cff, 0xb8ffd8, 0xe0204a, 0x40ff60, 0xb0a8ff],
    academy: [0x3f9cff, 0x2a3ce0, 0x00c896, 0xc8f060, 0xe880c0, 0x8ad8ff, 0xa8ffd0, 0xd8204c, 0x50ff40, 0x9656ff],
  },
};

let activePalette: BotPaletteId = 'standard';
let activeTheme: BotPaletteTheme = 'default';
const patternByColor = new Map<number, number>();

function rebuildPatterns(): void {
  patternByColor.clear();
  const t = BOT_PALETTES[activePalette][activeTheme];
  for (let i = 0; i < t.length; i++) if (!patternByColor.has(t[i]!)) patternByColor.set(t[i]!, i);
}

/** Selects the identity colours for the next bots: palette (settings) and map theme id (`MapDef.theme`, unknown = default). */
export function setBotPalette(palette: BotPaletteId, themeId: string): void {
  activePalette = palette;
  activeTheme = themeId === 'foundry' || themeId === 'reactor' || themeId === 'spire' || themeId === 'temple' || themeId === 'district' || themeId === 'archive' || themeId === 'caravan' || themeId === 'caldera' || themeId === 'meridian' || themeId === 'canyon' || themeId === 'academy' ? themeId : 'default';
  rebuildPatterns();
}

export function activeBotPalette(): BotPaletteId {
  return activePalette;
}

/** Colour of roster slot `i` in the active palette / arena. */
export function botColor(i: number): number {
  const t = BOT_PALETTES[activePalette][activeTheme];
  return t[((i % t.length) + t.length) % t.length]!;
}

/** Stripe pattern id 0..9 of an identity colour in the active palette (0 for unknown colours: player, dummies). */
export function botPatternOf(color: number): number {
  return patternByColor.get(color) ?? 0;
}

/** The local player's identity colour (§8.6). */
export const PLAYER_COLOR = 0xe8f4ff;

/** Identity for the i-th bot of a match (wraps around the roster; colour from the active palette / arena). */
export function botIdentity(i: number): BotIdentity {
  const n = BOT_ROSTER.length;
  const base = BOT_ROSTER[((i % n) + n) % n]!;
  return { name: base.name, color: botColor(i) };
}
