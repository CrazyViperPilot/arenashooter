// Lower case and extra signs of the HUD typeface (type.ts) for running text in the menus. Same stroke notation; rows of the
// lower-case table: 0 = cap top, 9 = cap top + chamfer, 8 = top of the t, 1 = x-height, 2 = x-height + chamfer, 3 = middle of
// the x-height, 4 = baseline - chamfer, 5 = baseline, 6 = descender - chamfer, 7 = descender.

export const LOWER_ROW: readonly (readonly [number, number])[] = [
  [0, 0], [0.32, 0], [0.32, 1], [0.66, 0], [1, -1], [1, 0], [1.3, -1], [1.3, 0], [0.1, 0], [0, 1],
];

const W = 0.55;

export const LOWER_SOURCE: Readonly<Record<string, readonly [number, string]>> = {
  a: [W, 'a1 y1 z2 z5 b5 a4 b3 z3'],
  b: [W, 'a0 a5 y5 z4 z2 y1 a1'],
  c: [0.51, 'z1 b1 a2 a4 b5 z5'],
  d: [W, 'z0 z5 b5 a4 a2 b1 z1'],
  e: [W, 'z5 b5 a4 a2 b1 y1 z2 z3 a3'],
  f: [0.42, 'z0 b0 a9 a5|a1 z1'],
  g: [W, 'z5 b5 a4 a2 b1 z1 z6 y7 a7'],
  h: [W, 'a0 a5|a1 y1 z2 z5'],
  i: [0.15, 'm1 m5|m0'],
  j: [0.34, 'z1 z6 y7 a7|z0'],
  k: [0.53, 'a0 a5|z1 b3 z5|a3 b3'],
  l: [0.31, 'a0 a4 b5 z5'],
  m: [0.88, 'a5 a1 y1 z2 z5|m1 m5'],
  n: [W, 'a5 a1 y1 z2 z5'],
  o: [W, 'b1 y1 z2 z4 y5 b5 a4 a2*'],
  p: [W, 'a7 a1 y1 z2 z4 y5 a5'],
  q: [W, 'z7 z1 b1 a2 a4 b5 z5'],
  r: [0.42, 'a5 a1|a2 b1 z1'],
  s: [0.51, 'z1 b1 a2 b3 y3 z4 y5 a5'],
  t: [0.42, 'a8 a4 b5 z5|a1 z1'],
  u: [W, 'a1 a4 b5 z5 z1'],
  v: [0.56, 'a1 m5 z1'],
  w: [0.86, 'a1 a5 m3 z5 z1'],
  x: [0.54, 'a1 z5|z1 a5'],
  y: [W, 'a1 a4 b5 z5|z1 z6 y7 a7'],
  z: [0.53, 'a1 z1 a5 z5'],
};

/** Signs only the menus need, in the notation of the capitals. */
export const EXTRA_SOURCE: Readonly<Record<string, readonly [number, string]>> = {
  '\u00b0': [0.36, 'a0 z0 z2 a2*'],
  '>': [0.4, 'a1 z3 a5'],
  '<': [0.4, 'z1 a3 z5'],
  ';': [0.2, 'z2|z5 a6'],
};
