// Fixed-capacity pools (ARCHITECTURE §2.4 rule 3). Preallocated; no allocation in acquire/release.

export class Pool<T> {
  readonly items: T[] = [];
  private readonly free: number[] = [];
  private readonly used: boolean[] = [];
  private readonly index = new Map<T, number>();

  constructor(
    readonly capacity: number,
    factory: (i: number) => T,
    private readonly reset?: (item: T) => void,
  ) {
    for (let i = 0; i < capacity; i++) {
      const it = factory(i);
      this.items.push(it);
      this.index.set(it, i);
      this.used.push(false);
    }
    for (let i = capacity - 1; i >= 0; i--) this.free.push(i);
  }

  get activeCount(): number {
    return this.capacity - this.free.length;
  }

  /** Returns a free item (reset() applied), or null when exhausted. */
  acquire(): T | null {
    const i = this.free.pop();
    if (i === undefined) return null;
    this.used[i] = true;
    const it = this.items[i]!;
    this.reset?.(it);
    return it;
  }

  /** Returns false if the item does not belong to the pool or is already free. */
  release(item: T): boolean {
    const i = this.index.get(item);
    if (i === undefined || !this.used[i]) return false;
    this.used[i] = false;
    this.free.push(i);
    return true;
  }

  isActive(item: T): boolean {
    const i = this.index.get(item);
    return i !== undefined && this.used[i] === true;
  }

  releaseAll(): void {
    this.free.length = 0;
    for (let i = this.capacity - 1; i >= 0; i--) {
      this.used[i] = false;
      this.free.push(i);
    }
  }
}

/** Fixed-size ring: push overwrites the oldest entry once full. Index 0 = oldest. */
export class RingBuffer<T> {
  private readonly buf: (T | undefined)[];
  private head = 0; // index of oldest
  private count = 0;

  constructor(readonly capacity: number) {
    this.buf = new Array<T | undefined>(capacity).fill(undefined);
  }

  get length(): number {
    return this.count;
  }

  /** Returns the overwritten entry (if any). */
  push(item: T): T | undefined {
    let dropped: T | undefined;
    if (this.count === this.capacity) {
      dropped = this.buf[this.head];
      this.buf[this.head] = item;
      this.head = (this.head + 1) % this.capacity;
    } else {
      this.buf[(this.head + this.count) % this.capacity] = item;
      this.count++;
    }
    return dropped;
  }

  get(i: number): T | undefined {
    if (i < 0 || i >= this.count) return undefined;
    return this.buf[(this.head + i) % this.capacity];
  }

  last(): T | undefined {
    return this.get(this.count - 1);
  }

  clear(): void {
    this.buf.fill(undefined);
    this.head = 0;
    this.count = 0;
  }
}
