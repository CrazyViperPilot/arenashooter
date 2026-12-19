// "Please use your controllers" notice (M1 follow-up): shown head-locked in VR when the session only offers hand tracking
// (XRInput ignores hand sources). A tiny canvas panel; mounted on the camera, hidden unless needed.
import type { Object3D } from 'three';
import { Panel } from '../ui/Panel';
import { UI_COLORS, font } from '../ui/theme';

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
    ctx.fillStyle = 'rgba(8,12,20,0.92)';
    ctx.fillRect(0, 0, this.widthPx, this.heightPx);
    ctx.strokeStyle = UI_COLORS.warn;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, this.widthPx - 8, this.heightPx - 8);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = UI_COLORS.warn;
    ctx.font = font(52);
    ctx.fillText('USE YOUR CONTROLLERS', this.widthPx / 2, 80);
    ctx.fillStyle = UI_COLORS.text;
    ctx.font = font(32, false);
    ctx.fillText('Hand tracking is not supported.', this.widthPx / 2, 150);
    ctx.fillText('Pick up your Touch controllers.', this.widthPx / 2, 196);
  }
}
