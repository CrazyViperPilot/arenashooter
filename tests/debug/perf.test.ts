import { CanvasTexture, DataTexture, HalfFloatType, InstancedMesh, BoxGeometry, Mesh, MeshBasicMaterial, RedFormat, Scene, ShaderMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { Counter, Histogram } from '../../src/debug/frameStats';
import { GpuTimer } from '../../src/debug/gpuTimer';
import { parseParams } from '../../src/debug/params';
import { sceneTextureBytes, textureBytes } from '../../src/debug/textureMemory';
import { Rng } from '../../src/core/rng';

describe('frame time histogram', () => {
  it('gives the percentiles of the sorted values to 0.1 ms', () => {
    const rng = new Rng(7), h = new Histogram(), all: number[] = [];
    for (let i = 0; i < 5000; i++) { const v = 8 + rng.float() * 12 + (i % 100 === 0 ? 30 : 0); h.add(v); all.push(v); }
    all.sort((a, b) => a - b);
    for (const p of [0.5, 0.95, 0.99, 1]) expect(Math.abs(h.percentile(p) - all[Math.ceil(p * all.length) - 1]!)).toBeLessThanOrEqual(0.0501);
    expect(h.max).toBe(all[all.length - 1]);
    expect(h.mean).toBeCloseTo(all.reduce((a, b) => a + b, 0) / all.length, 6);
  });

  it('a live window forgets old values', () => {
    const h = new Histogram(10);
    for (let i = 0; i < 10; i++) h.add(100);
    for (let i = 0; i < 10; i++) h.add(13.9);
    expect(h.count).toBe(10);
    expect(h.percentile(1)).toBeCloseTo(13.9, 5);
    expect(h.mean).toBeCloseTo(13.9, 4);
  });

  it('is empty without values, ignores broken ones and keeps values beyond its range', () => {
    const h = new Histogram();
    expect([h.percentile(0.5), h.mean, h.max]).toEqual([0, 0, 0]);
    h.add(NaN);
    expect(h.count).toBe(0);
    h.add(700);
    expect(h.percentile(0.99)).toBe(700);
    h.reset();
    expect(h.count + h.max).toBe(0);
    const c = new Counter();
    c.add(2); c.add(4);
    expect([c.mean, c.max]).toEqual([3, 4]);
  });
});

/** Just enough of a context: queries become ready one poll after they ended. */
function fakeGl(opts: { ext?: boolean; disjoint?: boolean } = {}) {
  const ended = new Set<object>(), log = { created: 0, deleted: 0, begun: 0 };
  let active: object | null = null;
  const gl = {
    QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2, ready: true,
    getExtension: () => (opts.ext === false ? null : { TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 }),
    createQuery: () => { log.created++; return {}; },
    deleteQuery: () => { log.deleted++; },
    beginQuery: (_: number, q: object) => { expect(active).toBeNull(); active = q; log.begun++; },
    endQuery: () => { ended.add(active!); active = null; },
    getQueryParameter: (q: object, what: number) => (what === 1 ? gl.ready && ended.has(q) : 6_500_000),
    getParameter: () => opts.disjoint === true,
  };
  return { gl, log, ctx: gl as unknown as WebGL2RenderingContext };
}

describe('GPU timer', () => {
  it('is absent where the browser does not offer it', () => {
    expect(GpuTimer.create(fakeGl({ ext: false }).ctx)).toBeNull();
  });

  it('returns milliseconds, one result per frame', () => {
    const f = fakeGl(), t = GpuTimer.create(f.ctx)!;
    expect(t.poll()).toBe(-1);
    t.begin(); t.end();
    expect(t.poll()).toBe(6.5);
    expect(t.poll()).toBe(-1);
  });

  it('skips frames instead of piling up queries, and frees them', () => {
    const f = fakeGl(), t = GpuTimer.create(f.ctx)!;
    f.gl.ready = false;
    for (let i = 0; i < 30; i++) { t.begin(); t.end(); expect(t.poll()).toBe(-1); }
    expect(f.log.begun).toBe(f.log.created);
    t.dispose();
    expect(f.log.deleted).toBe(f.log.created);
  });

  it('drops results of a disturbed period', () => {
    const t = GpuTimer.create(fakeGl({ disjoint: true }).ctx)!;
    t.begin(); t.end();
    expect(t.poll()).toBe(-1);
  });
});

describe('texture estimate', () => {
  const image = (w: number, h: number): HTMLCanvasElement => ({ width: w, height: h }) as HTMLCanvasElement;

  it('counts size, format and mipmaps', () => {
    const t = new CanvasTexture(image(512, 512));
    expect(textureBytes(t)).toBe(Math.round(512 * 512 * 4 * 4 / 3));
    t.generateMipmaps = false;
    expect(textureBytes(t)).toBe(512 * 512 * 4);
    const d = new DataTexture(new Uint8Array(64), 8, 8, RedFormat);
    expect(textureBytes(d)).toBe(64);
    d.type = HalfFloatType;
    expect(textureBytes(d)).toBe(128);
    expect(textureBytes(new Texture())).toBe(0);
  });

  it('counts a shared image once and finds uniforms and instance data', () => {
    const scene = new Scene(), t = new CanvasTexture(image(100, 10));
    t.generateMipmaps = false;
    const box = new BoxGeometry();
    scene.add(new Mesh(box, new MeshBasicMaterial({ map: t })), new Mesh(box, new MeshBasicMaterial({ map: t.clone() })));
    expect(sceneTextureBytes(scene)).toBe(4000);
    const u = new DataTexture(new Uint8Array(400), 10, 10);
    u.generateMipmaps = false;
    scene.add(new InstancedMesh(box, new ShaderMaterial({ uniforms: { a: { value: u }, b: { value: 1 } } }), 2));
    expect(sceneTextureBytes(scene)).toBe(4400);
  });
});

it('the developer view is off unless the address asks for it', () => {
  expect(parseParams('').perf).toBe(false);
  expect(parseParams('?perf=1').perf).toBe(true);
});
