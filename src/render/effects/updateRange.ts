// Allocation-free partial uploads for dynamic buffer attributes (ARCHITECTURE §2.4 rule 4, T5.1).
//
// `BufferAttribute.addUpdateRange()` pushes a new `{start, count}` object and `clearUpdateRanges()` (also called by
// `WebGLAttributes` after every upload) sets `updateRanges.length = 0`, which makes V8 drop the backing store; every frame
// then re-allocates the array, the range object and a sort comparator, per attribute (~1.3 KB per particle-pool update).
// This helper installs ONE persistent range object and makes `clearUpdateRanges` a no-op, so a partial upload costs nothing
// but two stores. Use it only for attributes that are always uploaded as `[0, count)` through the returned setter.
import type { BufferAttribute } from 'three';

/** Returns `upload(count)`: marks the first `count` array elements of `attr` for upload (no-op for `count <= 0`). */
export function persistentRange(attr: BufferAttribute): (count: number) => void {
  const range = { start: 0, count: 0 };
  attr.updateRanges.length = 0;
  attr.updateRanges.push(range);
  attr.clearUpdateRanges = (): void => undefined;
  return (count: number): void => {
    if (count <= 0) return;
    range.count = count;
    attr.needsUpdate = true;
  };
}
