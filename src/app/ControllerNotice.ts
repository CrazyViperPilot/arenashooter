// "Please use your controllers" notice (M1 follow-up): shown head-locked in VR when the session only offers hand tracking
// (XRInput ignores hand sources). A tiny canvas panel; mounted on the camera, hidden unless needed.
import type { Object3D } from 'three';
import { t } from '../i18n/i18n';
import { Panel } from '../ui/Panel';
import { HUD_COLORS } from '../ui/hud/tokens';
import { body, label, menuFrame } from '../ui/menu/kit';
import { drawMenuIcon } from '../ui/menu/icons';

export class ControllerNotice extends Panel {
  constructor() {
    super({ widthPx: 768, heightPx: 256, widthM: 0.9, maxHz: 2, transparent: true });
    this.mesh.name = 'ui.controllerNotice';
    this.mesh.visible = false;
    this.mesh.renderOrder = 1001;
    this.material.depthTest = false;
  }

  attachTo(camera: Object3D): void {
    this.mesh.position.set(0, -0.12, -1.4);
    camera.add(this.mesh);
  }

  setVisible(v: boolean): void {
    if (this.mesh.visible !== v) {
      this.mesh.visible = v;
      if (v) this.markDirty();
    }
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const W = this.widthPx, H = this.heightPx;
    menuFrame(ctx, 0, 0, W, H, HUD_COLORS.warn, 44);
    drawMenuIcon(ctx, 'controls', 40, 74, 108, HUD_COLORS.warn);
    label(ctx, t('USE YOUR CONTROLLERS'), 184, 106, 32, W - 224, HUD_COLORS.warn);
    body(ctx, t('Hand tracking is not supported. Pick up your Touch controllers.'), 176, 156, 22, W - 226, HUD_COLORS.ink, 2);
  }
}
