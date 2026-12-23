// German and Polish letters of the typeface (type.ts), in the notation of the capitals and of typeLower.ts. Marks above a
// capital stand outside the cap box (up to 0.3 cap heights), the ogonek hangs 0.2 below the baseline.
import { LOWER_SOURCE } from './typeLower';

type Source = readonly [number, string];

/** Appended to the rows of the capitals: 7 = dots, 8 / 9 = foot and tip of the acute, 10 = tip of the ogonek. */
export const ACCENT_ROW: readonly (readonly [number, number])[] = [[-0.29, 0], [-0.2, 0], [-0.36, 0], [1.24, 0]];
/** Appended to the rows of the lower case: 10 / 11 = foot and tip of the acute, 12 = tip of the ogonek. */
export const ACCENT_LOWER_ROW: readonly (readonly [number, number])[] = [[0.07, 0], [-0.1, 0], [1.24, 0]];

const DOTS = '|c7|x7', ACUTE = '|m8 y9', OGONEK = '|z6 y10 z10';

export const ACCENT_UPPER: Readonly<Record<string, Source>> = {
  'Ä': [0.64, `a6 a1 b0 y0 z1 z6|a4 z4${DOTS}`],
  'Ö': [0.64, `b0 y0 z1 z5 y6 b6 a5 a1*${DOTS}`],
  'Ü': [0.64, `a0 a5 b6 y6 z5 z0${DOTS}`],
  'Ą': [0.64, `a6 a1 b0 y0 z1 z6|a4 z4${OGONEK}`],
  'Ć': [0.64, `z0 b0 a1 a5 b6 z6${ACUTE}`],
  'Ę': [0.58, `z0 a0 a6 z6|a3 y3${OGONEK}`],
  'Ł': [0.68, 'b0 b6 z6|a4 m2'],
  'Ń': [0.68, `a6 a0 z6 z0${ACUTE}`],
  'Ó': [0.64, `b0 y0 z1 z5 y6 b6 a5 a1*${ACUTE}`],
  'Ś': [0.64, `z0 b0 a1 a2 b3 y3 z4 z5 y6 a6${ACUTE}`],
  'Ź': [0.64, `a0 z0 z1 a5 a6 z6${ACUTE}`],
  'Ż': [0.64, 'a0 z0 z1 a5 a6 z6|m7'],
};

const low = (base: string, mark: string): Source => [LOWER_SOURCE[base]![0], LOWER_SOURCE[base]![1] + mark];
const L_DOTS = '|c0|x0', L_ACUTE = '|m10 x11', L_OGONEK = '|z5 y12 z12';

/** Drawn with `mixed` only. */
export const ACCENT_LOWER: Readonly<Record<string, Source>> = {
  'ä': low('a', L_DOTS), 'ö': low('o', L_DOTS), 'ü': low('u', L_DOTS),
  'ß': [0.55, 'a5 a9 b0 y0 z9 z1 y2 z3 z4 y5 m5'],
  'ą': low('a', L_OGONEK), 'ć': low('c', L_ACUTE), 'ę': low('e', L_OGONEK),
  'ł': [0.46, 'm0 m5 z5|a3 z2'],
  'ń': low('n', L_ACUTE), 'ó': low('o', L_ACUTE), 'ś': low('s', L_ACUTE), 'ź': low('z', L_ACUTE),
  'ż': low('z', '|m0'),
  '…': [0.62, 'a5|m5|z5'],
};
