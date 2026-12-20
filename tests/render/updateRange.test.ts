import { describe, expect, it } from 'vitest';
import { BufferAttribute } from 'three';
import { persistentRange } from '../../src/render/effects/updateRange';

describe('persistentRange (T5.1)', () => {
  it('keeps ONE range object across uploads and survives clearUpdateRanges()', () => {
    const attr = new BufferAttribute(new Float32Array(30), 3);
    const upload = persistentRange(attr);
    const range = attr.updateRanges[0]!;
    upload(12);
    expect(attr.updateRanges).toHaveLength(1);
    expect(range.start).toBe(0);
    expect(range.count).toBe(12);
    const v = attr.version;
    attr.clearUpdateRanges(); // WebGLAttributes calls this after each upload
    expect(attr.updateRanges[0]).toBe(range);
    upload(6);
    expect(attr.updateRanges).toHaveLength(1);
    expect(attr.updateRanges[0]).toBe(range);
    expect(range.count).toBe(6);
    expect(attr.version).toBeGreaterThan(v);
  });

  it('does nothing for an empty upload', () => {
    const attr = new BufferAttribute(new Float32Array(9), 3);
    const upload = persistentRange(attr);
    const v = attr.version;
    upload(0);
    expect(attr.version).toBe(v);
  });
});
