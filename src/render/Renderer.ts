// GameRenderer: classic WebGLRenderer with renderer.xr (ARCHITECTURE §2.1). Owns the scene and canvas.
import {
  ACESFilmicToneMapping,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  type Camera,
  type Material,
  type Texture,
} from 'three';
import { Environment, DEFAULT_ENVIRONMENT, type EnvironmentParams } from './environment';
import { releaseStalePrograms } from './materials';
import { allTextures } from './textures';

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

export class WebGLUnavailableError extends Error {}

function createRenderer(): WebGLRenderer {
  const canvas = document.createElement('canvas');
  // Three throws if only the default context works. Select it here and let Three reuse
  // the canvas's existing context so its opaque clear and XR setup stay unchanged.
  const preferred = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
  if (!preferred && !canvas.getContext('webgl2')) {
    throw new WebGLUnavailableError('WebGL 2 is unavailable.');
  }
  return new WebGLRenderer({ canvas, antialias: !!preferred, alpha: false });
}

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
    this.renderer = createRenderer();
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
    this.camera.far = p.view ?? CAMERA_FAR; // a headset takes it over with the next frame
    this.camera.updateProjectionMatrix();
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

  /**
   * Compile every material in the scene now and upload every texture (ARCHITECTURE §2.4 rule 5). Call after the map, the
   * pooled effects, the views and the viewmodels exist and after the quality preset was applied (light count, env map):
   * `renderer.info.programs.length` must not grow during the match afterwards. Builds the shared env map first so the
   * programs are compiled with it (a late env map would invalidate the lit programs). Never throws.
   */
  async precompile(camera: Camera = this.camera): Promise<void> {
    const r = this.renderer;
    try {
      this.environment.ensureEnvMap(r);
      try {
        await r.compileAsync(this.scene, camera);
      } catch {
        r.compile(this.scene, camera); // no KHR_parallel_shader_compile / async unsupported: blocking compile
      }
      this.finishPrograms();
      this.initTextures();
    } catch (err) {
      console.warn('precompile failed', err);
    }
  }

  /**
   * three reads a program's log and uniforms, and frees its two shader objects, only when the program is first used. Do that
   * now, behind the loading screen: an effect that never shows up in a match otherwise leaves its shaders behind when the
   * match goes (64 of them per tour of all arenas, scripts/final-audit/leaks.mjs), and one that shows up late reads them there.
   */
  private finishPrograms(): void {
    for (const p of this.renderer.info.programs ?? []) p.getUniforms();
  }

  /**
   * Frees every compiled program of the materials in the scene and of the shared module-level materials. three keeps all
   * programs a material ever compiled until it is disposed, so call this when the quality preset / light count changes,
   * then `precompile()` again. Textures are not touched.
   */
  releasePrograms(): void {
    const seen = new Set<Material>();
    this.scene.traverse((o) => {
      const m = (o as { material?: Material | Material[] }).material;
      if (m === undefined) return;
      for (const x of Array.isArray(m) ? m : [m]) seen.add(x);
    });
    for (const m of seen) m.dispose();
    releaseStalePrograms();
  }

  /** `renderer.initTexture` over the shared procedural textures and every texture referenced by a scene material. */
  initTextures(): void {
    const r = this.renderer;
    const seen = new Set<Texture>();
    const init = (t: unknown): void => {
      const tex = t as Texture | null | undefined;
      if (tex === null || tex === undefined || !(tex as { isTexture?: boolean }).isTexture || seen.has(tex)) return;
      seen.add(tex);
      r.initTexture(tex);
    };
    for (const t of allTextures()) init(t);
    const mats = new Set<Material>();
    this.scene.traverse((o) => {
      const m = (o as { material?: Material | Material[] }).material;
      if (m === undefined) return;
      if (Array.isArray(m)) for (const x of m) mats.add(x);
      else mats.add(m);
    });
    for (const m of mats) {
      const mm = m as Material & { map?: unknown; emissiveMap?: unknown; uniforms?: Record<string, { value: unknown }> };
      init(mm.map);
      init(mm.emissiveMap);
      if (mm.uniforms !== undefined) for (const k of Object.keys(mm.uniforms)) init(mm.uniforms[k]!.value);
    }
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
