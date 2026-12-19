// Procedural CanvasTextures (ARCHITECTURE §9.1). M1: `plain` and `grid`; other patterns fall back to `plain` until M4.
import { CanvasTexture, LinearMipmapLinearFilter, LinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import type { TexturePattern } from './themes';

const SIZE = 512;
const cache = new Map<TexturePattern, CanvasTexture>();

function makeCanvas(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function finish(canvas: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(canvas);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  return t;
}

function drawPlain(): CanvasTexture {
  const c = makeCanvas(4);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 4, 4);
  return finish(c);
}

/** Mid-grey with 1 m grid lines (the texture spans 2 m at the default uvScale, so one line per half). */
function drawGrid(): CanvasTexture {
  const c = makeCanvas(SIZE);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#c4c4c4';
  g.fillRect(0, 0, SIZE, SIZE);
  g.fillStyle = '#8c8c8c';
  const half = SIZE / 2;
  for (const o of [0, half]) {
    g.fillRect(o - 3, 0, 6, SIZE);
    g.fillRect(0, o - 3, SIZE, 6);
  }
  g.fillRect(SIZE - 3, 0, 3, SIZE);
  g.fillRect(0, SIZE - 3, SIZE, 3);
  return finish(c);
}

/** Cached texture for a pattern (browser only: needs `document`). */
export function getTexture(pattern: TexturePattern): CanvasTexture {
  const key: TexturePattern = pattern === 'grid' ? 'grid' : 'plain';
  let t = cache.get(key);
  if (!t) {
    t = key === 'grid' ? drawGrid() : drawPlain();
    cache.set(key, t);
  }
  return t;
}

export function disposeTextures(): void {
  for (const t of cache.values()) t.dispose();
  cache.clear();
}
