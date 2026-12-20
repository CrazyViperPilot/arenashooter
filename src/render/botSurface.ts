import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat } from 'three';
import { Rng } from '../core/rng';

// One 512 x 256 single-channel albedo atlas. 8 px of padding around each tile
// keep paint, seams and fasteners local until they are a few pixels across.
export const PLAIN = 0, PLATE = 1, SHIELD = 2, VENT = 3, CUFF = 4, PISTON = 5, HELM = 6, KNUCKLE = 7;
const SIZE = 128;
const PAD = 8;

export function panelUV(uv: number[], tile: number, u: number, v: number): void {
  const x = (tile % 4) * SIZE + PAD + u * (SIZE - PAD * 2);
  const y = Math.floor(tile / 4) * SIZE + PAD + v * (SIZE - PAD * 2);
  uv.push(Math.round(65535 * x / (SIZE * 4)), Math.round(65535 * y / (SIZE * 2)));
}

// Values are linear multipliers with headroom for exposed edges.
function finish(tile: number, u: number, v: number, noise: number): number {
  if (tile === PLAIN) return 1;
  const x = Math.abs(u - 0.5);
  const border = Math.min(0.5 - x, v, 1 - v);
  const nick = noise > 0.86 && border < 0.05;
  if (border < 0.014) return nick ? 1.65 : 0.26;
  if (border < 0.028) return nick ? 0.55 : 1.65;
  if (tile === PISTON || tile === KNUCKLE) {
    const t = (v * (tile === PISTON ? 5 : 4)) % 1;
    return t < 0.18 ? 0.15 : t < 0.28 ? 1.68 : 0.5 + t * 0.6;
  }

  // Countersunk fasteners in opposing pairs.
  const dx = x - 0.405, dy = Math.abs(v - 0.5) - 0.39;
  const d = dx * dx + dy * dy;
  if (d < 0.002) return d < 0.00055 ? 0.09 : dy < 0 ? 1.75 : 0.37;
  let value = 0.84 + 0.16 * v + 0.10 * (noise - 0.5);
  if (tile === SHIELD || tile === HELM) {
    // Split V beneath the pauldrons and across the brow.
    const line = v - x * (tile === HELM ? 0.46 : 0.62);
    if (line < 0.12) return 0.13;
    if (line < 0.14) return 1.72;
    if (line > 0.19 && line < 0.22) return 0.38;
    if (tile === SHIELD && x < 0.15 && v > 0.76 && v < 0.84) return 0.15;
  } else if (tile === VENT) {
    const t = v - u * 0.11;
    if (x < 0.29 && t > 0.19 && t < 0.67) {
      const row = ((t - 0.19) / 0.12) % 1;
      if (row < 0.5) return 0.08;
      if (row < 0.65) return 1.7;
    }
  } else {
    const t = tile === CUFF ? v + (u - 0.5) * 0.24 : v - Math.max(0, x - 0.2) * 0.47;
    if (t < 0.17) value *= 0.45;
    if (t > 0.16 && t < 0.19) return 0.095;
    if (t > 0.19 && t < 0.21) return 1.85;
    if (tile === CUFF && t > 0.67 && t < 0.75) return 0.24;
  }
  return value;
}

export function buildArmorAtlas(): DataTexture {
  const w = SIZE * 4, h = SIZE * 2;
  const pixels = new Uint8Array(w * h);
  const rng = new Rng(7123);
  const unit = (p: number): number => Math.max(0, Math.min(1, (p % SIZE + 0.5 - PAD) / (SIZE - 2 * PAD)));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tile = Math.floor(x / SIZE) + Math.floor(y / SIZE) * 4;
      pixels[y * w + x] = Math.round(127 * finish(tile, unit(x), unit(y), rng.float()));
    }
  }
  const atlas = new DataTexture(pixels, w, h, RedFormat);
  atlas.name = 'bot:armor';
  atlas.generateMipmaps = true;
  atlas.minFilter = LinearMipmapLinearFilter;
  atlas.magFilter = LinearFilter;
  atlas.needsUpdate = true;
  return atlas;
}
