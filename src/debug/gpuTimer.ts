// GPU time of a frame, where the browser offers EXT_disjoint_timer_query_webgl2 (feature detected; otherwise `create` gives null).
// Results arrive some frames later. On a tile based GPU the number covers the work submitted between begin and end, both eyes
// together; the headset's own compositor is not part of it.

interface TimerExt { readonly TIME_ELAPSED_EXT: number; readonly GPU_DISJOINT_EXT: number }

const QUERIES = 8;

export class GpuTimer {
  private readonly queries: WebGLQuery[] = [];
  private head = 0;
  private waiting = 0;
  private running = false;

  static create(gl: WebGL2RenderingContext): GpuTimer | null {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
    return ext === null ? null : new GpuTimer(gl, ext);
  }

  private constructor(private readonly gl: WebGL2RenderingContext, private readonly ext: TimerExt) {
    for (let i = 0; i < QUERIES; i++) this.queries.push(gl.createQuery());
  }

  begin(): void {
    if (this.waiting === QUERIES) return; // all in flight: this frame stays unmeasured
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.queries[this.head]!);
    this.running = true;
  }

  end(): void {
    if (!this.running) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.running = false;
    this.head = (this.head + 1) % QUERIES;
    this.waiting++;
  }

  /** Milliseconds of the oldest finished frame, or -1 when none is ready. Results of a disturbed period are thrown away. */
  poll(): number {
    if (this.waiting === 0) return -1;
    const gl = this.gl, q = this.queries[(this.head - this.waiting + QUERIES) % QUERIES]!;
    if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) !== true) return -1;
    this.waiting--;
    const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
    return gl.getParameter(this.ext.GPU_DISJOINT_EXT) === true ? -1 : ns / 1e6;
  }

  dispose(): void {
    this.end();
    for (const q of this.queries) this.gl.deleteQuery(q);
    this.queries.length = this.waiting = 0;
  }
}
