// Estimate of the texture data a scene holds on the GPU: every texture its materials name, once, with its mipmap chain.
// Not included: framebuffers of canvas and headset, and textures no visible material refers to at the moment.
import { FloatType, HalfFloatType, RedFormat, RGFormat, Texture, type Material, type Object3D, type Scene } from 'three';

interface Sized { width?: number; height?: number; depth?: number }

export function textureBytes(t: Texture): number {
  const image = t.image as Sized | null | undefined, w = image?.width ?? 0, h = image?.height ?? 0;
  const channels = t.format === RedFormat ? 1 : t.format === RGFormat ? 2 : 4;
  const base = w * h * Math.max(1, image?.depth ?? 1) * channels * (t.type === FloatType ? 4 : t.type === HalfFloatType ? 2 : 1);
  return Math.round(t.generateMipmaps || t.mipmaps.length > 1 ? base * 4 / 3 : base);
}

/** Visits hidden objects too: their textures are uploaded before the match starts. Allocates; call it once per recording. */
export function sceneTextureBytes(scene: Scene): number {
  // Textures that share an image share the upload, unless they repeat or filter it in another format.
  const seen = new Map<unknown, number>();
  const note = (v: unknown): void => {
    if (v instanceof Texture) seen.set(v.source, Math.max(seen.get(v.source) ?? 0, textureBytes(v)));
  };
  note(scene.environment);
  scene.traverse((o: Object3D) => {
    const m = (o as { material?: Material | Material[] }).material;
    if (m === undefined) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      for (const v of Object.values(mat)) note(v);
      const uniforms = (mat as { uniforms?: Record<string, { value: unknown }> }).uniforms;
      if (uniforms !== undefined) for (const u of Object.values(uniforms)) note(u.value);
    }
    for (const v of Object.values(o)) note(v); // instance and batch matrices, skeletons
  });
  let sum = 0;
  for (const b of seen.values()) sum += b;
  return sum;
}
