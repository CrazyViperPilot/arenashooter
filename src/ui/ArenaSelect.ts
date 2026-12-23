// Arena selection (docs/menu-lobby): one card per arena with a picture from the game, name and tagline; the last cell of the
// grid tells more about the chosen one. A click selects, START MATCH plays.
import type { MapId } from '../core/types';
import { MAPS } from '../maps/registry';
import { opponentsText, type MatchDraft } from './MatchSetup';
import { arenaFacts, ARENA_COLOR, menuMaps, TAGLINES } from './menu/arenaInfo';
import { drawMenuIcon } from './menu/icons';
import { body, button, caption, fact, label, MENU, MENU_COLORS, menuFrame, MenuScreen, menuTitle, PAD, type Look } from './menu/kit';
import { coverRect, type ArenaPreviews } from './menu/previews';
import { getMinimapCanvas } from './minimap';
import type { PanelSurface } from './Panel';
import { blade } from './hud/shapes';
import { rgba } from './hud/tokens';
import type { Widget } from './widgets';

export const ARENA_COLUMNS = 4;
const GAP = 16, TOP = 128, CARD_H = 288, CARD_W = (MENU.w - PAD * 2 - GAP * (ARENA_COLUMNS - 1)) / ARENA_COLUMNS;
const IMAGE_H = 204, CUT = 24;

export interface ArenaSelectLayout { cards: (Widget & { mapId: MapId })[]; info: Widget; back: Widget; start: Widget; proto: Widget | null }

/** Seven cards and the details in the eighth cell. The greybox of `?debug=1` is a plain button in the foot row. */
export function arenaSelectLayout(debug: boolean): ArenaSelectLayout {
  const cell = (i: number): Omit<Widget, 'id'> => ({ x: PAD + (i % ARENA_COLUMNS) * (CARD_W + GAP), y: TOP + Math.floor(i / ARENA_COLUMNS) * (CARD_H + GAP), w: CARD_W, h: CARD_H });
  const cards = menuMaps(false).map((mapId, i) => ({ id: `map:${mapId}`, mapId, ...cell(i) }));
  return {
    cards, info: { id: 'info', ...cell(cards.length) },
    back: { id: 'back', x: PAD, y: 768, w: 280, h: 92 },
    start: { id: 'start', x: MENU.w - PAD - 580, y: 768, w: 580, h: 92 },
    proto: debug ? { id: 'map:proto', x: 340, y: 768, w: 280, h: 92 } : null,
  };
}

export class ArenaSelect extends MenuScreen {
  private readonly layout: ArenaSelectLayout;

  constructor(private readonly draft: MatchDraft, private readonly previews: ArenaPreviews | null, surface?: PanelSurface) {
    super({ name: 'ui.arenaSelect', surface });
    this.layout = arenaSelectLayout(draft.debug);
    const { cards, back, start, proto } = this.layout;
    this.widgets = [...cards, ...(proto === null ? [] : [proto]), back, start];
  }

  get focusStart(): string {
    return `map:${this.draft.config.mapId}`;
  }

  onBack(): void {
    this.draft.close();
  }

  onClick(widget: string): void {
    if (widget === 'back') this.onBack();
    else if (widget === 'start') this.draft.start();
    else if (widget.startsWith('map:')) {
      const mapId = widget.slice(4) as MapId, { config, settings } = this.draft;
      if (mapId !== config.mapId) this.draft.change({ ...config, mapId }, settings);
    }
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const { cards, info, back, start, proto } = this.layout, now = this.draft.config.mapId;
    menuFrame(ctx, 0, 0, MENU.w, MENU.h);
    menuTitle(ctx, 'arena', 'SELECT ARENA', 'Every picture is a view from inside the arena.');
    for (const c of cards) this.drawCard(ctx, c, c.mapId, c.mapId === now, this.look(c.id));
    this.drawInfo(ctx, info, now);
    button(ctx, back, { label: 'BACK', icon: 'back', kind: 'quiet', size: 26 }, this.look('back'));
    if (proto !== null) button(ctx, proto, { label: 'GREYBOX', icon: now === 'proto' ? 'check' : 'arena', size: 24 }, this.look(proto.id));
    button(ctx, start, { label: 'START MATCH', icon: 'play', kind: 'primary', size: 32, sub: `${MAPS[now].name} - ${opponentsText(this.draft.config)}` }, this.look('start'));
  }

  private drawCard(ctx: CanvasRenderingContext2D, w: Widget, id: MapId, on: boolean, look: Look): void {
    const C = MENU_COLORS, { x, y, h } = w, cw = w.w;
    const outline = (g: number): void => {
      ctx.beginPath();
      ctx.moveTo(x - g, y - g);
      ctx.lineTo(x + cw - CUT + g * 0.4, y - g);
      ctx.lineTo(x + cw + g, y + CUT - g * 0.4);
      ctx.lineTo(x + cw + g, y + h + g);
      ctx.lineTo(x + CUT - g * 0.4, y + h + g);
      ctx.lineTo(x - g, y + h - CUT + g * 0.4);
      ctx.closePath();
    };
    ctx.save();
    outline(0);
    ctx.fillStyle = on ? rgba(C.self, 0.88) : rgba(C.steel, look.hover ? 0.4 : 0.16);
    if (look.press) ctx.fillStyle = C.ink;
    ctx.fill();
    ctx.clip();
    drawPreview(ctx, this.previews, id, x, y, cw, IMAGE_H);
    if (!on && !look.hover) {
      ctx.fillStyle = rgba(C.plate, 0.16);
      ctx.fillRect(x, y, cw, IMAGE_H);
    }
    ctx.fillStyle = on || look.press ? C.ink : ARENA_COLOR[id];
    ctx.fillRect(x, y + IMAGE_H, cw, on || look.hover ? 6 : 4);
    ctx.restore();
    const ink = on || look.press ? C.inkDark : C.ink, dim = on || look.press ? rgba(C.inkDark, 0.85) : C.inkDim;
    if (on) {
      blade(ctx, x + cw - 68, y + IMAGE_H - 40, 46, 40, C.self);
      drawMenuIcon(ctx, 'check', x + cw - 53, y + IMAGE_H - 33, 26, C.inkDark);
    }
    label(ctx, MAPS[id].name, x + 22, y + IMAGE_H + 42, 24, cw - 40, ink, { weight: 0.18 });
    body(ctx, TAGLINES[id], x + (on ? 26 : 22), y + IMAGE_H + 70, 15, cw - 36, dim, 1);
    if (look.hover || look.focus) {
      outline(look.focus ? 5 : 3);
      ctx.lineWidth = look.focus ? 5 : 2;
      ctx.strokeStyle = C.ink;
      ctx.stroke();
    }
  }

  private drawInfo(ctx: CanvasRenderingContext2D, w: Widget, id: MapId): void {
    const C = MENU_COLORS, f = arenaFacts(id), x = w.x + 22;
    ctx.fillStyle = ARENA_COLOR[id];
    ctx.fillRect(w.x, w.y, 6, w.h);
    caption(ctx, 'YOUR CHOICE', x, w.y + 22);
    label(ctx, MAPS[id].name, x, w.y + 62, 26, w.w - 30, C.ink, { weight: 0.18 });
    body(ctx, MAPS[id].description, x, w.y + 94, 15, w.w - 24, C.inkDim, 5);
    const y = w.y + w.h - 4;
    fact(ctx, 'bots', f.bots, 'BOTS', x, y - 34, 19);
    fact(ctx, 'pads', String(f.pads), 'JUMP PADS', x + 148, y - 34, 19);
    fact(ctx, 'size', f.size, 'M', x, y, 19);
  }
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
