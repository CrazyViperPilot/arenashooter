// Desktop HUD layout (pure). Design units: px on a 1080 px high screen; panels sit 1 m in front of the camera and are scaled
// to these units, so the HUD keeps its size relative to the screen height at any resolution.

export const DESIGN_HEIGHT = 1080;
export const HUD_MARGIN = 40;
/** Widest area the HUD uses (2.0 : 1): on ultrawide screens the corners stay close enough to glance at. */
export const MAX_SAFE_RATIO = 2.0;
/** Beside the messages the kill feed may shrink to this share before it moves below them. */
const MIN_FEED = 0.8;

export interface Size { readonly w: number; readonly h: number }
export interface Rect { x: number; y: number; w: number; h: number } // upper left corner, design px

export const HUD_SIZES = {
  vitals: { w: 440, h: 172 },
  weapon: { w: 336, h: 312 },
  match: { w: 640, h: 112 },
  feed: { w: 520, h: 200 },
  announce: { w: 760, h: 176 },
  power: { w: 410, h: 64 },
  /** Radio of the campaign: speaker and up to two lines. */
  radio: { w: 780, h: 108 },
} as const satisfies Record<string, Size>;
export type HudPanelId = keyof typeof HUD_SIZES;
export type DesktopLayout = Record<HudPanelId, Rect> & { scale: number; width: number };

export function createLayout(): DesktopLayout {
  const r = (): Rect => ({ x: 0, y: 0, w: 0, h: 0 });
  return { vitals: r(), weapon: r(), match: r(), feed: r(), announce: r(), power: r(), radio: r(), scale: 1, width: 0 };
}

function put(out: Rect, s: Size, k: number, x: number, y: number): void {
  out.w = s.w * k;
  out.h = s.h * k;
  out.x = x;
  out.y = y;
}

/**
 * Places all panels for a screen of `aspect` (width / height) and a user scale. Narrow screens shrink the HUD until the
 * lower corners and the header fit; the kill feed shrinks a little beside the messages or moves below them.
 */
export function layoutDesktop(aspect: number, hudScale: number, out: DesktopLayout): void {
  const W = DESIGN_HEIGHT * aspect, H = DESIGN_HEIGHT;
  const S = HUD_SIZES;
  const fitBottom = (W - HUD_MARGIN * 3) / (S.vitals.w + S.weapon.w);
  const fitTop = (W - HUD_MARGIN * 2) / Math.max(S.match.w, S.announce.w);
  let k = Math.min(hudScale, fitBottom, fitTop);
  placeAll(W, H, k, out);
  // Narrow screen and large HUD: the messages would reach down into the lower corners.
  while (k > 0.5 && (overlaps(out.announce, out.weapon) || overlaps(out.announce, out.vitals) || overlaps(out.feed, out.weapon))) placeAll(W, H, (k *= 0.96), out);
}

function placeAll(W: number, H: number, k: number, out: DesktopLayout): void {
  const S = HUD_SIZES;
  const inset = Math.max(HUD_MARGIN, (W - H * MAX_SAFE_RATIO) / 2);
  out.scale = k;
  out.width = W;
  put(out.vitals, S.vitals, k, inset, H - HUD_MARGIN - S.vitals.h * k);
  put(out.weapon, S.weapon, k, W - inset - S.weapon.w * k, H - HUD_MARGIN - S.weapon.h * k);
  put(out.match, S.match, k, (W - S.match.w * k) / 2, HUD_MARGIN * 0.6);
  put(out.announce, S.announce, k, (W - S.announce.w * k) / 2, out.match.y + out.match.h + 34);
  // Active power-up: bottom centre, on narrow screens above the vitals.
  const from = out.vitals.x + out.vitals.w, gap = out.weapon.x - from, pw = S.power.w * k, ph = S.power.h * k;
  if (gap >= pw + 24) put(out.power, S.power, k, from + (gap - pw) / 2, H - HUD_MARGIN - ph);
  else put(out.power, S.power, k, inset, out.vitals.y - ph - 8);
  const right = W - inset, beside = (right - out.announce.x - out.announce.w - 12) / S.feed.w;
  if (beside >= k * MIN_FEED) {
    const f = Math.min(k, beside);
    put(out.feed, S.feed, f, right - S.feed.w * f, HUD_MARGIN);
  } else put(out.feed, S.feed, k, right - S.feed.w * k, out.announce.y + out.announce.h + 8);
  // Radio: the place of subtitles, above the power-up; on narrow screens above both lower corners, below the feed or on its left.
  const rw = Math.min(k, (gap - 24) / S.radio.w);
  if (rw >= k * 0.7) put(out.radio, S.radio, rw, from + (gap - S.radio.w * rw) / 2, H - HUD_MARGIN - ph - 12 - S.radio.h * rw);
  else {
    const floor = Math.min(out.weapon.y, out.power.y < out.vitals.y ? out.power.y : out.vitals.y) - 8, roof = out.feed.y + out.feed.h + 8;
    const below = Math.min(k, (W - inset * 2) / S.radio.w, (floor - roof) / S.radio.h), left = Math.min(k, (out.feed.x - inset - 8) / S.radio.w);
    if (below >= left) put(out.radio, S.radio, below, (W - S.radio.w * below) / 2, floor - S.radio.h * below);
    else put(out.radio, S.radio, left, inset, floor - S.radio.h * left);
  }
}

/** Scoreboard while held: as large as possible between the header and the vitals. Returns scale and height at 1 m. */
export function placeBoard(mesh: Placed, board: { w: number; h: number; widthM: number }, l: DesktopLayout, fovDeg: number): void {
  const m = (2 * Math.tan((fovDeg * Math.PI) / 360)) / DESIGN_HEIGHT;
  const top = l.match.y + l.match.h + 8, bottom = Math.min(l.vitals.y - 8, DESIGN_HEIGHT * 0.86);
  const h = Math.min(bottom - top, (l.width * 0.94 * board.h) / board.w);
  mesh.position.set(0, (DESIGN_HEIGHT / 2 - (top + bottom) / 2) * m, -1);
  mesh.scale.setScalar(((h * board.w) / board.h) * m / board.widthM);
}

/** Overlap test for tests and debugging. */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

interface Placed { position: { set(x: number, y: number, z: number): unknown }; scale: { setScalar(s: number): unknown } }

/** Puts a panel mesh (HUD_SIZES[id].w / 1000 m wide, camera child) onto its rectangle, 1 m in front of the camera. */
export function placeRect(mesh: Placed, id: HudPanelId, l: DesktopLayout, fovDeg: number): void {
  const m = (2 * Math.tan((fovDeg * Math.PI) / 360)) / DESIGN_HEIGHT; // metres per design px at 1 m
  const r = l[id];
  mesh.position.set((r.x + r.w / 2 - l.width / 2) * m, (DESIGN_HEIGHT / 2 - r.y - r.h / 2) * m, -1);
  mesh.scale.setScalar((r.w * m) / (HUD_SIZES[id].w / 1000));
}
