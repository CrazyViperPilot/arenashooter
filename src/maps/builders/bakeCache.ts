// Baked light depends on nothing but position and normal. Neighbouring face cells, back-to-back trim and split
// material slots repeat many vertices exactly (31 % in LAST CARAVAN), so each distinct one is traced once.

/** Open-addressing table from (position, normal) to linear light before paint and compression. */
export class BakeCache {
  /** Light of entry i at [3i, 3i + 1, 3i + 2]. Doubles, so a reused vertex gets bit-identical colours. */
  readonly light: Float64Array;
  private readonly keys: Float32Array;
  private readonly table: Int32Array; // entry + 1, 0 = free
  private readonly mask: number;
  private readonly probe = new Float32Array(6);
  private readonly bits = new Uint32Array(this.probe.buffer);
  private count = 0;

  /** `capacity`: upper bound of distinct vertices. */
  constructor(capacity: number) {
    let size = 16;
    while (size < capacity * 2) size *= 2;
    this.mask = size - 1;
    this.table = new Int32Array(size);
    this.keys = new Float32Array(capacity * 6);
    this.light = new Float64Array(capacity * 3);
  }

  /** Entry of vertex `v`: ≥ 0 when its light is known, otherwise `~entry` of a new one the caller has to fill. */
  find(position: Float32Array, normal: Float32Array, v: number): number {
    const { probe, bits, keys, table, mask } = this;
    for (let k = 0; k < 3; k++) {
      probe[k] = position[v * 3 + k]! + 0; // + 0 turns -0 into 0
      probe[k + 3] = normal[v * 3 + k]! + 0;
    }
    let h = 0;
    for (let k = 0; k < 6; k++) {
      h = Math.imul(h ^ bits[k]!, 0x9e3779b1);
      h ^= h >>> 15;
    }
    for (let i = h & mask; ; i = (i + 1) & mask) {
      const e = table[i]! - 1;
      if (e < 0) {
        const n = this.count++;
        table[i] = n + 1;
        keys.set(probe, n * 6);
        return ~n;
      }
      const o = e * 6;
      if (
        keys[o] === probe[0] && keys[o + 1] === probe[1] && keys[o + 2] === probe[2] &&
        keys[o + 3] === probe[3] && keys[o + 4] === probe[4] && keys[o + 5] === probe[5]
      ) return e;
    }
  }
}
