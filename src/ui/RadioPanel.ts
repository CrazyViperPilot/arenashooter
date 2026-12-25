// Radio of the campaign (docs/campaign): who speaks and what, for as long as the voice is on. Drawn once per line; the fade is only the
// opacity of the panel, and it costs no draw call while nobody speaks.
import type { Speaker } from '../config/radio';
import { HUD_SIZES } from './hud/layout';
import { blade, plate } from './hud/shapes';
import { createHudStyle, HUD_COLORS, LEAN, rgba, type HudStyle } from './hud/tokens';
import { drawText } from './hud/type';
import { BODY, wrapBody } from './menu/kit';
import { Panel } from './Panel';

const FADE = 0.2, TEXT = 18, TAB = 152;
/** Heights of the bars beside the name: a calm voice and one without any breath in it. */
const VOICE: Readonly<Record<Speaker, readonly number[]>> = { mara: [6, 12, 20, 14, 26, 18, 10, 22, 12, 6], halcyon: [22, 22, 8, 22, 22, 8, 22, 22, 8, 22] };
const COLOR: Readonly<Record<Speaker, string>> = { mara: HUD_COLORS.self, halcyon: HUD_COLORS.danger };
export const SPEAKER_NAME: Readonly<Record<Speaker, string>> = { mara: 'MARA', halcyon: 'HALCYON' };

/** Lines of a message as the panel breaks them. */
export function radioLines(text: string): string[] {
  return wrapBody(text, TEXT, HUD_SIZES.radio.w - TAB - 78);
}

export class RadioPanel extends Panel {
  private who: Speaker = 'mara';
  private text = '';
  private left = 0;
  private alpha = 0;

  constructor(private readonly style: HudStyle = createHudStyle(), private readonly ss = 1) {
    const s = HUD_SIZES.radio;
    super({ widthPx: s.w * ss, heightPx: s.h * ss, widthM: s.w / 1000, maxHz: 10, transparent: true });
    this.mesh.name = 'radio';
  }

  get active(): boolean {
    return this.left > 0 || this.alpha > 0;
  }

  say(who: Speaker, text: string, seconds: number): void {
    this.who = who;
    this.text = text;
    this.left = seconds;
    this.markDirty();
  }

  clear(): void {
    this.left = 0;
  }

  override update(dt: number): boolean {
    this.left = Math.max(0, this.left - dt);
    this.alpha = this.left > 0 ? Math.min(1, this.alpha + dt / FADE) : Math.max(0, this.alpha - dt / FADE);
    this.setOpacity(this.alpha);
    return this.active && super.update(dt);
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const { w, h } = HUD_SIZES.radio, color = COLOR[this.who], x = 4, y = 6, ph = h - 12;
    ctx.scale(this.ss, this.ss);
    plate(ctx, this.style, x, y, w - LEAN * ph - 8, ph, 'none', { notch: 16 });
    blade(ctx, x, y, TAB, ph, rgba(color, 0.2), { notch: 0 });
    blade(ctx, x, y, 7, ph, color);
    drawText(ctx, SPEAKER_NAME[this.who], x + 48, y + 40, 17, color, { lean: LEAN, weight: 0.18 });
    VOICE[this.who].forEach((bar, i) => { ctx.fillStyle = color; ctx.fillRect(x + 38 + i * 9, y + 68 - bar / 2, 5, bar); });
    const lines = radioLines(this.text), step = 34, base = y + ph / 2 + TEXT / 2 - ((lines.length - 1) * step) / 2;
    lines.forEach((line, i) => drawText(ctx, line, x + TAB + 44, base + i * step, TEXT, HUD_COLORS.ink, BODY));
  }
}
