import { LessEqualDepth, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { Sky, SKY_ORDER } from '../../src/render/Sky';

describe('sky dome', () => {
  it('is drawn behind and after the solid scene, so hidden sky is never shaded', () => {
    const sky = new Sky(), m = sky.mesh.material as ShaderMaterial;
    expect(sky.mesh.renderOrder).toBe(SKY_ORDER);
    expect(SKY_ORDER).toBeGreaterThan(100); // modal panels, the highest order of a mesh with depth
    expect(SKY_ORDER).toBeLessThan(1000); // the pointer dot is opaque and ignores depth: it must come later
    expect(m.transparent).toBe(false); // the opaque pass, before every transparent effect
    expect(m.depthTest).toBe(true);
    expect(m.depthFunc).toBe(LessEqualDepth); // the dome lies exactly on the cleared depth
    expect(m.depthWrite).toBe(false);
    expect(m.vertexShader).toContain('p.xyww');
    sky.dispose();
  });
});
