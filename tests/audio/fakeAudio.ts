// WebAudio fake with every node type the engine uses (engine.test.ts has a smaller one on purpose: the engine must also run on
// contexts without filters and shapers).
export class Param {
  readonly targets: number[] = [];
  constructor(public value = 0) {}
  setValueAtTime(v: number): this { this.value = v; return this; }
  linearRampToValueAtTime(v: number): this { this.value = v; return this; }
  setTargetAtTime(v: number): this { this.targets.push(v); this.value = v; return this; }
  cancelScheduledValues(): this { return this; }
}
export class Node {
  readonly outs: Node[] = [];
  connect(n: Node): Node { this.outs.push(n); return n; }
  disconnect(): void { this.outs.length = 0; }
}
export class Gain extends Node { gain = new Param(1); }
export class Filter extends Node { type = ''; frequency = new Param(350); Q = new Param(1); gain = new Param(0); }
export class Panner extends Node {
  panningModel = 'equalpower'; distanceModel = ''; refDistance = 1; rolloffFactor = 1; maxDistance = 0; coneInnerAngle = 0; coneOuterAngle = 0;
  positionX = new Param(); positionY = new Param(); positionZ = new Param();
}
export class StereoPan extends Node { pan = new Param(); }
export class Buf {
  constructor(readonly numberOfChannels: number, readonly length: number, readonly sampleRate: number) {}
  get duration(): number { return this.length / this.sampleRate; }
  copyToChannel(): void {}
}
export class Source extends Node {
  buffer: Buf | null = null; loop = false; playbackRate = new Param(1); onended: (() => void) | null = null;
  started: number | null = null; stopped: number | null = null;
  start(t = 0): void { this.started = t; }
  stop(t = 0): void { this.stopped = t; }
}
class Comp extends Node { threshold = new Param(); knee = new Param(); ratio = new Param(); attack = new Param(); release = new Param(); reduction = 0; }
class Shaper extends Node { curve: Float32Array | null = null; oversample = 'none'; }
class Delay extends Node { delayTime = new Param(); }
class Ear { positionX = new Param(); positionY = new Param(); positionZ = new Param(); forwardX = new Param(); forwardY = new Param(); forwardZ = new Param(); upX = new Param(); upY = new Param(); upZ = new Param(); }

export class FakeContext {
  static last: FakeContext;
  currentTime = 0; sampleRate = 48000; state = 'suspended'; destination = new Node(); listener = new Ear(); resumes = 0;
  readonly sources: Source[] = []; readonly filters: Filter[] = []; readonly panners: Panner[] = []; readonly pans: StereoPan[] = []; readonly gains: Gain[] = [];
  constructor() { FakeContext.last = this; }
  private add<T>(list: T[], n: T): T { list.push(n); return n; }
  createGain(): Gain { return this.add(this.gains, new Gain()); }
  createPanner(): Panner { return this.add(this.panners, new Panner()); }
  createStereoPanner(): StereoPan { return this.add(this.pans, new StereoPan()); }
  createBiquadFilter(): Filter { return this.add(this.filters, new Filter()); }
  createBufferSource(): Source { return this.add(this.sources, new Source()); }
  createDynamicsCompressor(): Comp { return new Comp(); }
  createWaveShaper(): Shaper { return new Shaper(); }
  createDelay(): Delay { return new Delay(); }
  createChannelSplitter(): Node { return new Node(); }
  createChannelMerger(): Node { return new Node(); }
  createBuffer(c: number, l: number, sr: number): Buf { return new Buf(c, l, sr); }
  resume(): Promise<void> { this.resumes++; this.state = 'running'; return Promise.resolve(); }
  suspend(): Promise<void> { this.state = 'suspended'; return Promise.resolve(); }
  close(): Promise<void> { this.state = 'closed'; return Promise.resolve(); }
  /** Sources that have started and neither ended nor been told to stop. */
  get running(): Source[] { return this.sources.filter((s) => s.started !== null && (s.stopped === null || s.stopped > this.currentTime)); }
}

export function installFakeAudio(): () => void {
  const g = globalThis as unknown as { AudioContext?: unknown };
  const prev = g.AudioContext;
  g.AudioContext = FakeContext;
  return () => { if (prev === undefined) delete g.AudioContext; else g.AudioContext = prev; };
}
