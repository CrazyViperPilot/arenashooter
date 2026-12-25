// Arena preview images (public/previews, made by scripts/arena-previews.mjs) for cards, lobby viewport and loading screen.
// They load in the background after start; until one is there, its place shows the arena's floor plan.
import type { MapId } from '../../core/types';
import { CLIMB_MAP } from '../../config/climb';
import { MAPS, MENU_MAPS } from '../../maps/registry';
import { getMinimapCanvas } from '../minimap';

const FILES: ReadonlySet<MapId> = new Set([...MENU_MAPS, CLIMB_MAP]);

export class ArenaPreviews {
  private readonly images = new Map<MapId, HTMLImageElement>();
  private readonly ready = new Set<MapId>();
  /** Called whenever another image can be drawn. */
  onReady: ((id: MapId) => void) | null = null;

  /** Starts loading all images, the given arena first. Safe to call again. */
  load(first: MapId): void {
    for (const id of [first, ...FILES]) {
      if (!FILES.has(id) || this.images.has(id)) continue;
      const img = new Image();
      this.images.set(id, img);
      img.decoding = 'async';
      img.src = `${import.meta.env.BASE_URL}previews/${id}.jpg`;
      img.decode().then(() => {
        this.ready.add(id);
        this.onReady?.(id);
      }, () => undefined); // offline: the floor plan stays
    }
  }

  get(id: MapId): HTMLImageElement | null {
    return this.ready.has(id) ? this.images.get(id)! : null;
  }
}

/** Source rectangle of an image that fills `w` x `h` without distortion; `focusY` 0..1 picks the cut (0.5 = middle). */
export function coverRect(iw: number, ih: number, w: number, h: number, focusY = 0.5): { x: number; y: number; w: number; h: number } {
  const k = Math.min(iw / w, ih / h), sw = w * k, sh = h * k;
  return { x: (iw - sw) / 2, y: (ih - sh) * focusY, w: sw, h: sh };
}

/** The arena's picture filling a rectangle; its floor plan while the picture is still loading. */
export function drawPreview(ctx: CanvasRenderingContext2D, previews: ArenaPreviews | null, id: MapId, x: number, y: number, w: number, h: number, focusY = 0.45): void {
  const img = previews?.get(id) ?? null;
  if (img !== null) {
    const r = coverRect(img.naturalWidth, img.naturalHeight, w, h, focusY);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, r.x, r.y, r.w, r.h, x, y, w, h);
    return;
  }
  ctx.fillStyle = '#0c1420';
  ctx.fillRect(x, y, w, h);
  const s = Math.min(w, h) * 0.9;
  ctx.drawImage(getMinimapCanvas(MAPS[id], 256, 'card'), x + (w - s) / 2, y + (h - s) / 2, s, s);
}
