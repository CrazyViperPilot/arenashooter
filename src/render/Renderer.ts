// GameRenderer: classic WebGLRenderer with renderer.xr (ARCHITECTURE §2.1). Owns the scene and canvas.
import {
  ACESFilmicToneMapping,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  type Camera,
} from 'three';
import { Environment, DEFAULT_ENVIRONMENT, type EnvironmentParams } from './environment';

export interface RenderStats {
  calls: number;
  triangles: number;
  programs: number;
  geometries: number;
  textures: number;
}

export const CAMERA_NEAR = 0.05;
export const CAMERA_FAR = 150;
export const DESKTOP_FOV = 75;

export class GameRenderer {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly environment: Environment;
  private readonly _stats: RenderStats = { calls: 0, triangles: 0, programs: 0, geometries: 0, textures: 0 };
  private readonly onResize = (): void => this.resize();
  /** three restores the pre-session canvas size on session end; re-fit in case the window changed meanwhile. */
  private readonly onSessionEnd = (): void => this.resize();

  constructor(readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({
      antialias: true,
      alpha: false,
      stencil: false,
      depth: true,
      powerPreference: 'high-performance',
    });
    const r = this.renderer;
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = ACESFilmicToneMapping;
    r.toneMappingExposure = 1;
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.xr.enabled = true;
    r.xr.setReferenceSpaceType('local-floor');
    r.info.autoReset = true; // info.render.* then describes the last render() call (per eye on desktop)
    container.appendChild(r.domElement);

    this.camera = new PerspectiveCamera(DESKTOP_FOV, 1, CAMERA_NEAR, CAMERA_FAR);
    this.scene.add(this.camera);
    this.environment = new Environment(this.scene);
    this.setEnvironment(DEFAULT_ENVIRONMENT);

    this.resize();
    window.addEventListener('resize', this.onResize);
    r.xr.addEventListener('sessionend', this.onSessionEnd);
  }

  setEnvironment(p: EnvironmentParams): void {
    this.renderer.toneMappingExposure = this.environment.apply(p);
  }

  /** Desktop canvas sizing; while presenting, three manages the XR framebuffer. */
  resize(): void {
    if (this.renderer.xr.isPresenting) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(camera: Camera = this.camera): void {
    this.renderer.render(this.scene, camera);
  }

  /** Reused object; values describe the most recent render() call (per eye on desktop). */
  stats(): Readonly<RenderStats> {
    const i = this.renderer.info;
    const s = this._stats;
    s.calls = i.render.calls;
    s.triangles = i.render.triangles;
    s.programs = i.programs ? i.programs.length : 0;
    s.geometries = i.memory.geometries;
    s.textures = i.memory.textures;
    return s;
  }

  /** Compile every material in the scene now (ARCHITECTURE §2.4 rule 5). */
  async precompile(camera: Camera = this.camera): Promise<void> {
    await this.renderer.compileAsync(this.scene, camera);
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.renderer.xr.removeEventListener('sessionend', this.onSessionEnd);
    this.environment.dispose();
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
