// Scene lighting + fog from a theme-like parameter object (ARCHITECTURE §2.3, §4.16). Greybox: no sky dome yet.
import { Color, DirectionalLight, Fog, HemisphereLight, Scene } from 'three';
import type { Vec3T } from '../core/types';

/** Subset of `Theme` (render/themes.ts) needed here; `Theme` is structurally assignable to it. */
export interface EnvironmentParams {
  sky: { horizon: number };
  fog: { color: number; near: number; far: number };
  hemi: { sky: number; ground: number; intensity: number };
  sun: { color: number; intensity: number; dir: Vec3T };
  exposure: number;
}

export const DEFAULT_ENVIRONMENT: Readonly<EnvironmentParams> = {
  sky: { horizon: 0x2a3140 },
  fog: { color: 0x2a3140, near: 30, far: 110 },
  hemi: { sky: 0xbfd8ff, ground: 0x303038, intensity: 1.1 },
  sun: { color: 0xfff1dd, intensity: 1.6, dir: [-0.4, -1, -0.3] },
  exposure: 1,
};

export class Environment {
  readonly hemi = new HemisphereLight();
  readonly sun = new DirectionalLight();
  private readonly fog = new Fog(0x000000, 1, 100);
  private readonly bg = new Color();

  constructor(private readonly scene: Scene) {
    this.sun.castShadow = false;
    scene.add(this.hemi, this.sun, this.sun.target);
    scene.fog = this.fog;
    scene.background = this.bg;
  }

  /** Returns the tone-mapping exposure the renderer should use. */
  apply(p: EnvironmentParams): number {
    this.hemi.color.setHex(p.hemi.sky);
    this.hemi.groundColor.setHex(p.hemi.ground);
    // three r155+ lights are physical (no implicit PI): scale so theme intensities read as albedo multipliers.
    this.hemi.intensity = p.hemi.intensity * Math.PI;
    this.sun.color.setHex(p.sun.color);
    this.sun.intensity = p.sun.intensity * Math.PI;
    // Light shines from -dir toward the origin: position = -dir * 50, target at origin.
    this.sun.position.set(-p.sun.dir[0], -p.sun.dir[1], -p.sun.dir[2]).normalize().multiplyScalar(50);
    this.sun.target.position.set(0, 0, 0);
    this.fog.color.setHex(p.fog.color);
    this.fog.near = p.fog.near;
    this.fog.far = p.fog.far;
    this.bg.setHex(p.sky.horizon);
    return p.exposure;
  }

  dispose(): void {
    this.scene.remove(this.hemi, this.sun, this.sun.target);
    this.hemi.dispose();
    this.sun.dispose();
    this.scene.fog = null;
    this.scene.background = null;
  }
}
