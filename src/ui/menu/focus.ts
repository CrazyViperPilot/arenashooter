// Keyboard focus of the menus: key mapping and spatial navigation between widgets. Pure, Node-safe.
import type { Widget } from '../widgets';

export type FocusDir = 'up' | 'down' | 'left' | 'right';

const KEYS: Readonly<Record<string, FocusDir | 'press'>> = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'press', NumpadEnter: 'press', Space: 'press',
};

/** Menu meaning of a KeyboardEvent.code. */
export function menuKeyOf(code: string): FocusDir | 'press' | null {
  return Object.hasOwn(KEYS, code) ? KEYS[code]! : null;
}

/**
 * Widget that takes the focus when `dir` is pressed on `current`: the nearest one ahead, where a sideways offset counts
 * double and widgets sharing the row (or column) come first. Without a current focus it is `start`, else the first widget.
 * Null when nothing can be focused; `current` when nothing lies ahead.
 */
export function nextFocus(widgets: readonly Widget[], current: string | null, dir: FocusDir, start?: string): string | null {
  const on = widgets.filter((w) => w.enabled !== false);
  const from = on.find((w) => w.id === current);
  if (from === undefined) return (on.find((w) => w.id === start) ?? on[0])?.id ?? null;
  const vertical = dir === 'up' || dir === 'down', sign = dir === 'down' || dir === 'right' ? 1 : -1;
  let best: string | null = null, bestCost = Infinity;
  for (const w of on) {
    if (w === from) continue;
    const ahead = vertical
      ? sign > 0 ? w.y - (from.y + from.h) : from.y - (w.y + w.h)
      : sign > 0 ? w.x - (from.x + from.w) : from.x - (w.x + w.w);
    if (ahead < -1) continue;
    const overlap = vertical ? Math.min(from.x + from.w, w.x + w.w) - Math.max(from.x, w.x) : Math.min(from.y + from.h, w.y + w.h) - Math.max(from.y, w.y);
    const centre = vertical ? Math.abs(w.x + w.w / 2 - from.x - from.w / 2) : Math.abs(w.y + w.h / 2 - from.y - from.h / 2);
    const cost = ahead + (overlap > 0 ? centre * 0.05 : 400 - overlap * 2);
    if (cost < bestCost) {
      bestCost = cost;
      best = w.id;
    }
  }
  return best ?? current;
}
