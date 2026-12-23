// XRSessionManager: support check, session request from a user gesture, quality/refresh settings (ARCHITECTURE §2.5, §6.1, §6.9).
import type { WebGLRenderer } from 'three';
import type { Settings } from '../config/settings';

export type XRSessionEvent =
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'visibility'; state: XRVisibilityState }
  /** The reference space was reset: Meta-button recenter or a floor / guardian change. The tracking origin moved. */
  | { type: 'recenter' };

export type XRSessionSettings = Pick<Settings, 'quality' | 'refreshRate'>;

interface QualityParams { framebufferScale: number; foveation: number }
export const XR_QUALITY: Readonly<Record<Settings['quality'], QualityParams>> = {
  performance: { framebufferScale: 0.9, foveation: 1.0 },
  balanced: { framebufferScale: 1.0, foveation: 0.6 },
  quality: { framebufferScale: 1.2, foveation: 0.3 },
};

type Listener = (e: XRSessionEvent) => void;

export class XRSessionManager {
  session: XRSession | null = null;
  visibility: XRVisibilityState = 'visible';
  private listeners: Listener[] = [];
  private entering = false;
  private refSpace: XRReferenceSpace | null = null;

  constructor(private readonly renderer: WebGLRenderer) {}

  get presenting(): boolean {
    return this.session !== null;
  }

  async isSupported(): Promise<boolean> {
    try {
      const xr = typeof navigator !== 'undefined' ? navigator.xr : undefined;
      if (!xr) return false;
      return await xr.isSessionSupported('immersive-vr');
    } catch {
      return false;
    }
  }

  on(fn: Listener): () => void {
    this.listeners = [...this.listeners, fn];
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  private emit(e: XRSessionEvent): void {
    const ls = this.listeners;
    for (let i = 0; i < ls.length; i++) ls[i]!(e);
  }

  /** Must be called directly from a user gesture (click handler). Rejects with an Error on failure. */
  async enter(settings: XRSessionSettings): Promise<void> {
    if (this.session || this.entering) return;
    const xr = navigator.xr;
    if (!xr) throw new Error('WebXR is not available in this browser.');
    this.entering = true;
    try {
      const q = XR_QUALITY[settings.quality];
      // The scale factor only applies to the next session, so set it before setSession.
      this.renderer.xr.setFramebufferScaleFactor(q.framebufferScale);
      const session = await xr.requestSession('immersive-vr', {
        requiredFeatures: ['local-floor'],
        optionalFeatures: ['layers', 'bounded-floor'],
      });
      session.addEventListener('end', this.onEnd);
      session.addEventListener('visibilitychange', this.onVisibility);
      this.renderer.xr.setReferenceSpaceType('local-floor');
      await this.renderer.xr.setSession(session);
      this.session = session;
      this.watchRecenter();
      this.visibility = session.visibilityState;
      this.renderer.xr.setFoveation(q.foveation);
      this.applyFrameRate(session, settings.refreshRate);
      this.emit({ type: 'start' });
    } finally {
      this.entering = false;
    }
  }

  /** `reset` fires on the reference space when the user recenters (long-press Meta) or the floor changes. */
  private watchRecenter(): void {
    this.unwatchRecenter();
    try {
      const ref = this.renderer.xr.getReferenceSpace();
      if (ref === null) return;
      ref.addEventListener('reset', this.onReset);
      this.refSpace = ref;
    } catch {
      // older runtimes: no reset events, recenter then shows up as a head jump only
    }
  }

  private unwatchRecenter(): void {
    this.refSpace?.removeEventListener('reset', this.onReset);
    this.refSpace = null;
  }

  private readonly onReset = (): void => {
    if (this.session) this.emit({ type: 'recenter' });
  };

  private applyFrameRate(session: XRSession, hz: number): void {
    const rates = session.supportedFrameRates;
    if (!rates || !session.updateTargetFrameRate) return;
    let ok = false;
    for (let i = 0; i < rates.length; i++) if (rates[i] === hz) ok = true;
    if (ok) session.updateTargetFrameRate(hz).catch(() => undefined);
  }

  /** Change refresh rate mid-session (settings menu). */
  setRefreshRate(hz: 72 | 90): void {
    if (this.session) this.applyFrameRate(this.session, hz);
  }

  /** Foveation of a preset, live. Its framebuffer scale is fixed for a running session and waits for the next `enter`. */
  setQuality(quality: Settings['quality']): void {
    if (this.session) this.renderer.xr.setFoveation(XR_QUALITY[quality].foveation);
  }

  async end(): Promise<void> {
    const s = this.session;
    if (!s) return;
    try {
      await s.end();
    } catch {
      this.onEnd();
    }
  }

  private readonly onVisibility = (): void => {
    const s = this.session;
    if (!s) return;
    this.visibility = s.visibilityState;
    this.emit({ type: 'visibility', state: s.visibilityState });
  };

  private readonly onEnd = (): void => {
    const s = this.session;
    if (!s) return;
    s.removeEventListener('end', this.onEnd);
    s.removeEventListener('visibilitychange', this.onVisibility);
    this.unwatchRecenter();
    this.session = null;
    this.visibility = 'visible';
    this.emit({ type: 'end' });
  };

  dispose(): void {
    this.listeners = [];
    if (this.session) void this.end();
  }
}
