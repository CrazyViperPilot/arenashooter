// Drops and embers where something enters a lava mirror (`MapDef.lava`). Presentation only; particles come from the shared pool.
import { T_DOT, T_STREAK } from './FxAtlas';
import { fxRand, type Particles } from './Particles';

/** `k`: 1 = a rocket; drops rise about `k` metres and fall back into the lava. */
export function lavaSplash(P: Particles, x: number, y: number, z: number, k: number): void {
  const n = Math.max(2, Math.round(9 * k)), v = Math.sqrt(Math.min(2, k));
  for (let i = 0; i < n; i++) {
    const a = fxRand() * Math.PI * 2, out = (0.4 + fxRand() * 1.1) * v, up = (2 + fxRand() * 2.6) * v, hot = 0.5 + 0.35 * fxRand();
    P.emitAdditive(x, y + 0.04, z, Math.cos(a) * out, up, Math.sin(a) * out, up / 5.2, 0.05, 0.02, 1, hot, 0.14, 1, 10, 0.1, false, i % 3 === 0 ? T_DOT : T_STREAK, i % 3 === 0 ? 0 : 0.025);
  }
}
