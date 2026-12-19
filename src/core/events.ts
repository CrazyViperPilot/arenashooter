// Generic typed event bus (ARCHITECTURE §4.11). Knows nothing about the sim.

type Handler<E> = (e: E) => void;

export class EventBus<E extends { type: string }> {
  // Copy-on-write handler arrays: emit() iterates a captured array, so (un)subscribing during emit is safe
  // and emit() itself allocates nothing.
  private byType = new Map<string, Handler<E>[]>();
  private any: Handler<E>[] = [];

  on<T extends E['type']>(type: T, fn: (e: Extract<E, { type: T }>) => void): () => void {
    const h = fn as Handler<E>;
    this.byType.set(type, [...(this.byType.get(type) ?? []), h]);
    return () => {
      const cur = this.byType.get(type);
      if (cur) this.byType.set(type, cur.filter((x) => x !== h));
    };
  }

  onAny(fn: (e: E) => void): () => void {
    this.any = [...this.any, fn];
    return () => {
      this.any = this.any.filter((x) => x !== fn);
    };
  }

  emit(e: E): void {
    const list = this.byType.get(e.type);
    if (list) for (let i = 0; i < list.length; i++) list[i]!(e);
    const any = this.any;
    for (let i = 0; i < any.length; i++) any[i]!(e);
  }

  clear(): void {
    this.byType.clear();
    this.any = [];
  }
}
