// Small head-locked readout of the developer view in the headset: one draw call per eye, drawn twice a second.
import { Panel } from '../ui/Panel';

const W = 512, H = 232, LINE = 34;

export class PerfPanel extends Panel {
  private lines: readonly string[] = [];

  constructor() {
    super({ widthPx: W, heightPx: H, widthM: 0.42, maxHz: 2 });
    this.mesh.name = 'debug.perf';
    this.mesh.renderOrder = 101; // above the menus, like them without depth
    this.setDepthTest(false);
    // Low on the left, clear of the reticle and of both hands in their usual place.
    this.mesh.position.set(-0.24, -0.32, -1);
  }

  show(lines: readonly string[]): void {
    this.lines = lines;
    this.markDirty();
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#9fffb0';
    ctx.font = '26px ui-monospace,monospace';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < this.lines.length; i++) ctx.fillText(this.lines[i]!, 14, 14 + LINE * (i + 0.5), W - 28);
  }
}
