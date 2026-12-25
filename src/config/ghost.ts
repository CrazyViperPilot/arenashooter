// The best run as a line to follow: position and view direction five times a second, packed into a short text for the browser's storage.
// Pure, Node-safe.
export const GHOST_HZ = 5;
const MAX_SECONDS = 600; // a longer run is not worth following
const BYTES = 7; // x, y, z in centimetres (int16), yaw in 1/256 turns

export interface GhostPose { x: number; y: number; z: number; yaw: number; shown: boolean }

export class GhostRecorder {
  private data: number[] = [];
  get samples(): number { return this.data.length / BYTES; }

  clear(): void { this.data.length = 0; }

  /** Call with the seconds since the start; keeps one sample per 1 / GHOST_HZ. */
  add(seconds: number, x: number, y: number, z: number, yaw: number): void {
    if (seconds * GHOST_HZ < this.samples - 1e-6 || seconds > MAX_SECONDS) return;
    for (const v of [x, y, z]) { const c = Math.round(v * 100) & 0xffff; this.data.push(c & 255, c >> 8); }
    this.data.push(Math.round((yaw / (2 * Math.PI)) * 256) & 255);
  }

  /** Empty if the run was too long to keep. */
  pack(): string {
    if (this.samples >= MAX_SECONDS * GHOST_HZ) return '';
    let s = '';
    for (const b of this.data) s += String.fromCharCode(b);
    return btoa(s);
  }
}

export class GhostTrack {
  private constructor(private readonly bytes: Uint8Array, readonly samples: number) {}

  /** Null for anything that is not a recording. */
  static unpack(text: unknown): GhostTrack | null {
    if (typeof text !== 'string' || text.length < 8 || text.length > (MAX_SECONDS * GHOST_HZ + 2) * 10) return null;
    try {
      const raw = atob(text);
      if (raw.length % BYTES !== 0) return null;
      return new GhostTrack(Uint8Array.from(raw, (c) => c.charCodeAt(0)), raw.length / BYTES);
    } catch {
      return null;
    }
  }

  private read(i: number, k: number): number {
    const at = i * BYTES + k * 2, v = this.bytes[at]! | (this.bytes[at + 1]! << 8);
    return (v > 32767 ? v - 65536 : v) / 100;
  }

  /** Where the ghost is `seconds` after the start. Not shown after its end and while a fall takes it back. */
  at(seconds: number, out: GhostPose): void {
    const t = Math.max(0, seconds) * GHOST_HZ, i = Math.min(Math.floor(t), this.samples - 1), j = Math.min(i + 1, this.samples - 1), f = Math.min(1, t - i);
    const [ax, ay, az] = [this.read(i, 0), this.read(i, 1), this.read(i, 2)], [bx, by, bz] = [this.read(j, 0), this.read(j, 1), this.read(j, 2)];
    out.x = ax + (bx - ax) * f;
    out.y = ay + (by - ay) * f;
    out.z = az + (bz - az) * f;
    const a = this.bytes[i * BYTES + 6]!, d = ((this.bytes[j * BYTES + 6]! - a + 384) % 256) - 128;
    out.yaw = ((a + d * f) / 256) * Math.PI * 2;
    out.shown = t < this.samples + GHOST_HZ && Math.hypot(bx - ax, by - ay, bz - az) < 8;
  }
}
