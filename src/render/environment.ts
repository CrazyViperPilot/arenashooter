// Scene lighting, fog, sky dome and the shared image-based light (ARCHITECTURE §2.3, §4.16, §9.1).
// - hemi + directional light + linear fog from a theme-like parameter object;
// - `Sky` dome (one draw call, hidden for roofed arenas);
// - ONE PMREM environment map built from `RoomEnvironment` (shared by all themes; scaled per theme with
//   `Scene.environmentIntensity`). It is created lazily at the first `render()` through `Scene.onBeforeRender` (which hands
//   us the renderer) or explicitly with `ensureEnvMap(renderer)` before `precompile()`;
// - the shared animated-emissive clock for the level materials (`materials.ts`), advanced from the same hook.
import { Color, DirectionalLight, Fog, HemisphereLight, PMREMGenerator, Scene } from 'three';
import type { WebGLRenderer, WebGLRenderTarget } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Vec3T } from '../core/types';
import { setLevelTime } from './materials';
import { Sky } from './Sky';

export type EnvQuality = 'performance' | 'balanced' | 'quality';

/** Subset of `Theme` (render/themes.ts) needed here; `Theme` is structurally assignable to it. */
export interface EnvironmentParams {
  sky: { horizon: number; top?: number; bottom?: number; stars?: boolean; dome?: boolean; glow?: number; planet?: boolean; city?: boolean; sea?: boolean; dusk?: Vec3T; ash?: boolean; aurora?: boolean; day?: Vec3T; noon?: Vec3T; moon?: Vec3T };
  /** Far plane of the camera in metres (default CAMERA_FAR). */
  view?: number;
  fog: { color: number; near: number; far: number };
  hemi: { sky: number; ground: number; intensity: number };
  sun: { color: number; intensity: number; dir: Vec3T };
  exposure: number;
  /** Optional scale of the shared environment map (default 0.6). */
  envIntensity?: number;
}

export const DEFAULT_ENVIRONMENT: Readonly<EnvironmentParams> = {
  sky: { horizon: 0x2a3140 },
  fog: { color: 0x2a3140, near: 30, far: 110 },
  hemi: { sky: 0xbfd8ff, ground: 0x303038, intensity: 1.1 },
  sun: { color: 0xfff1dd, intensity: 1.6, dir: [-0.4, -1, -0.3] },
  exposure: 1,
};

/** Hemisphere boost when no image-based light is available (performance preset: Lambert ignores `scene.environment`). */
const NO_IBL_HEMI_BOOST = 1.35;
const DEFAULT_ENV_INTENSITY = 0.6;

let activeEnvironment: Environment | null = null;

/** Called by `LevelView` with the match's quality preset: toggles the environment map and the Lambert ambient boost. */
export function setEnvironmentQuality(q: EnvQuality): void {
  activeEnvironment?.setQuality(q);
}

export class Environment {
  readonly hemi = new HemisphereLight();
  readonly sun = new DirectionalLight();
  readonly sky = new Sky();
  private readonly fog = new Fog(0x000000, 1, 100);
  private readonly bg = new Color();
  private envTarget: WebGLRenderTarget | null = null;
  private quality: EnvQuality = 'balanced';
  private params: EnvironmentParams = DEFAULT_ENVIRONMENT;
  private readonly t0 = typeof performance === 'undefined' ? 0 : performance.now();
  private readonly prevHook: Scene['onBeforeRender'];

  constructor(private readonly scene: Scene) {
    this.sun.castShadow = false;
    scene.add(this.hemi, this.sun, this.sun.target, this.sky.mesh);
    scene.fog = this.fog;
    scene.background = this.bg;
    this.prevHook = scene.onBeforeRender;
    scene.onBeforeRender = (renderer: WebGLRenderer): void => this.onBeforeRender(renderer);
    activeEnvironment = this;
  }

  private onBeforeRender(renderer: WebGLRenderer): void {
    if (this.quality !== 'performance' && this.envTarget === null) this.ensureEnvMap(renderer);
    setLevelTime(((typeof performance === 'undefined' ? 0 : performance.now()) - this.t0) / 1000);
  }

  /** Builds the shared PMREM environment map once (no-op afterwards or in the performance preset). Safe to call early. */
  ensureEnvMap(renderer: WebGLRenderer): void {
    if (this.envTarget !== null || this.quality === 'performance') return;
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.envTarget = pmrem.fromScene(room, 0.04);
    pmrem.dispose();
    room.dispose();
    this.refreshEnvMap();
  }

  private refreshEnvMap(): void {
    const useIbl = this.quality !== 'performance' && this.envTarget !== null;
    this.scene.environment = useIbl ? (this.envTarget as WebGLRenderTarget).texture : null;
    this.scene.environmentIntensity = this.params.envIntensity ?? DEFAULT_ENV_INTENSITY;
    this.applyLights();
  }

  setQuality(q: EnvQuality): void {
    if (q === this.quality) return;
    this.quality = q;
    this.refreshEnvMap();
  }

  /** Returns the tone-mapping exposure the renderer should use. */
  apply(p: EnvironmentParams): number {
    this.params = p;
    this.applyLights();
    this.sun.color.setHex(p.sun.color);
    // Light shines from -dir toward the origin: position = -dir * 50, target at origin.
    this.sun.position.set(-p.sun.dir[0], -p.sun.dir[1], -p.sun.dir[2]).normalize().multiplyScalar(50);
    this.sun.target.position.set(0, 0, 0);
    this.hemi.color.setHex(p.hemi.sky);
    this.hemi.groundColor.setHex(p.hemi.ground);
    this.fog.color.setHex(p.fog.color);
    this.fog.near = p.fog.near;
    this.fog.far = p.fog.far;
    this.bg.setHex(p.sky.horizon);
    this.sky.apply({ top: p.sky.top ?? p.sky.horizon, horizon: p.sky.horizon, bottom: p.sky.bottom, stars: p.sky.stars, dome: p.sky.dome, glow: p.sky.glow, planet: p.sky.planet, city: p.sky.city, sea: p.sky.sea, dusk: p.sky.dusk, ash: p.sky.ash, aurora: p.sky.aurora, day: p.sky.day, noon: p.sky.noon, moon: p.sky.moon });
    this.scene.environmentIntensity = p.envIntensity ?? DEFAULT_ENV_INTENSITY;
    return p.exposure;
  }

  private applyLights(): void {
    const p = this.params;
    const boost = this.scene.environment === null ? NO_IBL_HEMI_BOOST : 1;
    // three r155+ lights are physical (no implicit PI): scale so theme intensities read as albedo multipliers.
    this.hemi.intensity = p.hemi.intensity * Math.PI * boost;
    this.sun.intensity = p.sun.intensity * Math.PI;
  }

  dispose(): void {
    if (activeEnvironment === this) activeEnvironment = null;
    this.scene.onBeforeRender = this.prevHook;
    this.scene.remove(this.hemi, this.sun, this.sun.target);
    this.hemi.dispose();
    this.sun.dispose();
    this.sky.dispose();
    this.envTarget?.dispose();
    this.envTarget = null;
    this.scene.environment = null;
    this.scene.fog = null;
    this.scene.background = null;
  }
}
