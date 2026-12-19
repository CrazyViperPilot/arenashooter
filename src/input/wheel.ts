// Weapon wheel sector selection (pure).
export const WHEEL_INNER_RADIUS = 0.5;

/**
 * Sector index for a stick position (x right, y UP). Sector 0 is centred straight up, sectors run clockwise.
 * Returns -1 while the stick is inside the 0.5 radius.
 */
export function wheelSectorFromStick(x: number, y: number, count: number): number {
  if (count <= 0 || Math.hypot(x, y) < WHEEL_INNER_RADIUS) return -1;
  const step = (Math.PI * 2) / count;
  let a = Math.atan2(x, y); // 0 = up, positive = clockwise
  if (a < 0) a += Math.PI * 2;
  return Math.floor((a + step / 2) / step) % count;
}
