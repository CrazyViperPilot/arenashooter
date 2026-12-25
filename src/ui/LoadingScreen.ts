// Loading screen (docs/menu-lobby): picture, name and description of the arena, one tip, and the steps of the load. The bar
// shows finished steps only; it never moves by time, and nothing waits for it.
import { Vector3, type Object3D, type PerspectiveCamera, type PlaneGeometry } from 'three';
import type { MapId } from '../core/types';
import { t, tr, type MessageKey } from '../i18n/i18n';
import { chapterStory } from '../i18n/story';
import { MAPS } from '../maps/registry';
import { blade } from './hud/shapes';
import { LEAN, rgba } from './hud/tokens';
import { drawText } from './hud/type';
import { ARENA_COLOR, factList } from './menu/arenaInfo';
import { drawEmblem } from './menu/brand';
import { chapterText, chapterTitle } from './menu/chapters';
import { body, caption, fact, label, MENU, MENU_COLORS, MenuScreen, PAD } from './menu/kit';
import { drawPreview, type ArenaPreviews } from './menu/previews';
import type { ModeId } from '../config/survival';
import { tipFor } from './menu/tips';
import type { PanelSurface } from './Panel';
import { yawOfForward } from './Pointer';
import { DESKTOP_FIT } from './UiManager';

/** The real steps of `App.loadMatch`, in order. */
export const LOAD_STEPS = ['clear', 'paths', 'arena', 'fighters', 'shaders'] as const;
export type LoadStep = (typeof LOAD_STEPS)[number];
const STEP_TEXT: Readonly<Record<LoadStep, MessageKey>> = {
  clear: 'Making room', paths: 'Walls and paths for the bots', arena: 'Building and lighting the arena',
  fighters: 'Fighters, weapons and effects', shaders: 'Materials and textures',
};

/** Fade with the black fader of the App: in while the menu goes dark, out while the match appears. */
const FADE_SECONDS = 0.2;
const XR_DISTANCE = 1.9;

export class LoadingScreen extends MenuScreen {
  private alpha = 0;
  private target = 0;
  private readonly at = new Vector3();
  private readonly dir = new Vector3();
  private mapId: MapId = 'foundry';
  private line = '';
  /** Campaign: its chapter, else 0. */
  private chapter = 0;
  private tip = '';
  private current: LoadStep = 'clear';

  constructor(private readonly previews: ArenaPreviews | null, surface?: PanelSurface) {
    super({ name: 'ui.loading', surface });
    // Stands in front of the black fader.
    this.mesh.renderOrder = 1001;
    this.setDepthTest(false);
    this.mesh.visible = false;
  }

  /**
   * Hangs the panel in front of the player: on the desktop camera, or in the headset fixed in the room of the player
   * (`trackingSpace`), so it does not jump when the rig moves from the lobby to the spawn point.
   */
  show(camera: PerspectiveCamera, trackingSpace: Object3D | null): void {
    const p = (this.mesh.geometry as PlaneGeometry).parameters, m = this.mesh;
    if (trackingSpace === null) {
      const t = Math.tan((camera.fov * Math.PI) / 360);
      camera.add(m);
      m.position.set(0, 0, -Math.max(p.height / (2 * t * DESKTOP_FIT.h), p.width / (2 * t * camera.aspect * DESKTOP_FIT.w)));
      m.rotation.set(0, 0, 0);
    } else {
      trackingSpace.updateWorldMatrix(true, false);
      trackingSpace.worldToLocal(camera.getWorldPosition(this.at));
      const yaw = yawOfForward(camera.getWorldDirection(this.dir)), room = yawOfForward(this.dir.set(0, 0, -1).transformDirection(trackingSpace.matrixWorld));
      const y = Number.isNaN(yaw) || Number.isNaN(room) ? 0 : yaw - room;
      trackingSpace.add(m);
      m.position.set(this.at.x - Math.sin(y) * XR_DISTANCE, this.at.y - 0.1, this.at.z - Math.cos(y) * XR_DISTANCE);
      m.rotation.set(0, y, 0);
    }
    this.target = 1;
    this.alpha = 0;
    this.setOpacity(0);
    m.visible = true;
  }

  /** Fades out (`at once` when something else needs the shared surface). */
  hide(atOnce = false): void {
    this.target = 0;
    if (atOnce) this.finish();
  }

  private finish(): void {
    this.alpha = 0;
    this.mesh.visible = false;
    this.mesh.removeFromParent();
  }

  /** Per frame while visible. */
  animate(dt: number): void {
    if (!this.mesh.visible) return;
    if (this.target === 1) this.update(dt);
    const step = dt / FADE_SECONDS;
    this.alpha = this.target === 1 ? Math.min(1, this.alpha + step) : Math.max(0, this.alpha - step * 0.6);
    this.setOpacity(this.alpha);
    if (this.target === 0 && this.alpha === 0) this.finish();
  }

  /** `line` describes the match, `seed` picks the tip. */
  begin(mapId: MapId, line: string, vr: boolean, seed: number, mode: ModeId = 'deathmatch', chapter = 0): void {
    this.chapter = mode === 'campaign' ? chapter : 0;
    this.mapId = mapId;
    this.line = line;
    this.tip = tipFor(vr, seed, mode);
    this.current = 'clear';
    this.refresh();
  }

  /** A step starts; all steps before it are done. */
  step(s: LoadStep): void {
    this.current = s;
    this.refresh();
  }

  /** Step on display, null while the screen is not up. */
  get stepId(): LoadStep | null {
    return this.mesh.visible && this.target === 1 ? this.current : null;
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const C = MENU_COLORS, W = MENU.w, H = MENU.h, id = this.mapId;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W - 72, 0);
    ctx.lineTo(W, 72);
    ctx.lineTo(W, H);
    ctx.lineTo(72, H);
    ctx.lineTo(0, H - 72);
    ctx.closePath();
    ctx.clip();
    drawPreview(ctx, this.previews, id, 0, 0, W, H, 0.5);
    // The lower third turns into the plate that carries the text; the picture above it stays untouched.
    const g = ctx.createLinearGradient(0, H * 0.42, 0, H * 0.72);
    g.addColorStop(0, rgba(C.plate, 0));
    g.addColorStop(1, rgba(C.plate, 0.95));
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.42, W, H * 0.58);
    blade(ctx, -10, 0, 420, 10, ARENA_COLOR[id], { lean: 0.9 });
    ctx.restore();

    drawEmblem(ctx, W - 178, 40, 72);
    const x = PAD + 30, top = 604;
    const story = this.chapter > 0;
    if (story) caption(ctx, `${chapterText(this.chapter)} / ${MAPS[id].name}`, x + 2, top - 84, C.self, 20);
    label(ctx, story ? chapterTitle(this.chapter) : MAPS[id].name, x, top, 62, 900, C.ink, { weight: 0.2, outline: 0.05 });
    body(ctx, story ? chapterStory(this.chapter).goal : tr(MAPS[id].description), x - 8, top + 44, 18, 830, C.ink, 2);
    let fx = x - 20;
    for (const [icon, value, name] of factList(id)) fx += fact(ctx, icon, value, name, fx, top + 128, 20) + 30;

    const tx = 960, tw = W - tx - PAD - 10;
    caption(ctx, t('TIP'), tx, top + 8, C.warn);
    body(ctx, this.tip, tx, top + 44, 18, tw, C.ink, 4);

    const n = LOAD_STEPS.length, at = LOAD_STEPS.indexOf(this.current), by = 806, bh = 22, bx = x + 26, bw = W - bx - PAD - 30, gap = 8, cell = (bw - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const cx = bx + i * (cell + gap);
      blade(ctx, cx, by, cell, bh, rgba(C.steel, 0.18));
      if (i < at) blade(ctx, cx, by, cell, bh, C.self);
      else if (i === at) {
        // running step: only its frame is lit, no invented fill
        blade(ctx, cx, by, 8, bh, C.ink);
        blade(ctx, cx, by + bh - 4, cell, 4, C.ink);
      }
    }
    label(ctx, t(STEP_TEXT[this.current]), bx - 8, by + 58, 18, 700, C.ink, { weight: 0.165 });
    drawText(ctx, `${at + 1} / ${n}`, W - PAD - 36, by + 58, 18, C.inkDim, { lean: LEAN, align: 'right', weight: 0.165 });
    label(ctx, this.line, W - PAD - 150, by + 58, 16, 520, C.inkDim, { align: 'right', weight: 0.155 });
  }
}
