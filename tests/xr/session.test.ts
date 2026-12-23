import type { WebGLRenderer } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { XR_QUALITY, XRSessionManager, type XRSessionEvent } from '../../src/xr/XRSession';

class Session extends EventTarget {
  visibilityState = 'visible';
  rates: number[] = [];
  supportedFrameRates: Float32Array | undefined = new Float32Array([72, 80, 90, 120]);
  updateTargetFrameRate: ((hz: number) => Promise<void>) | undefined = async (hz) => void this.rates.push(hz);
  async end(): Promise<void> { this.dispatchEvent(new Event('end')); }
}

function setup(session = new Session()) {
  const calls: string[] = [], space = new EventTarget();
  const xr = {
    setFramebufferScaleFactor: (v: number) => calls.push(`scale ${v}`),
    setReferenceSpaceType: (v: string) => calls.push(v),
    setSession: async () => void calls.push('session'),
    setFoveation: (v: number) => calls.push(`foveation ${v}`),
    getReferenceSpace: () => space,
  };
  const requested: XRSessionInit[] = [];
  vi.stubGlobal('navigator', { xr: { isSessionSupported: async () => true, requestSession: async (_: string, init: XRSessionInit) => { requested.push(init); return session; } } });
  const manager = new XRSessionManager({ xr } as unknown as WebGLRenderer), events: XRSessionEvent['type'][] = [];
  manager.on((e) => events.push(e.type));
  return { manager, session, calls, events, space, requested };
}

afterEach(() => vi.unstubAllGlobals());

describe('XR session', () => {
  it('sets the scale before the session, foveation and refresh rate after it', async () => {
    const s = setup();
    await s.manager.enter({ quality: 'balanced', refreshRate: 90 });
    expect(s.calls).toEqual([`scale ${XR_QUALITY.balanced.framebufferScale}`, 'local-floor', 'session', `foveation ${XR_QUALITY.balanced.foveation}`]);
    expect(s.session.rates).toEqual([90]);
    expect(s.events).toEqual(['start']);
    // Only the floor is required: layers and bounds may be missing.
    expect(s.requested[0]!.requiredFeatures).toEqual(['local-floor']);
    expect(s.requested[0]!.optionalFeatures).toContain('layers');
  });

  it('runs on devices without a choice of refresh rates', async () => {
    const device = new Session();
    device.supportedFrameRates = undefined;
    const s = setup(device);
    await s.manager.enter({ quality: 'performance', refreshRate: 90 });
    device.supportedFrameRates = new Float32Array([72]);
    s.manager.setRefreshRate(90); // not offered: stays as it is
    device.updateTargetFrameRate = undefined;
    s.manager.setRefreshRate(72);
    expect(device.rates).toEqual([]);
    expect(s.manager.presenting).toBe(true);
  });

  it('a new preset changes the foveation of a running session, and only of a running one', async () => {
    const s = setup();
    s.manager.setQuality('quality');
    expect(s.calls).toEqual([]);
    await s.manager.enter({ quality: 'balanced', refreshRate: 72 });
    s.calls.length = 0;
    s.manager.setQuality('performance');
    expect(s.calls).toEqual([`foveation ${XR_QUALITY.performance.foveation}`]);
  });

  it('leaves nothing behind at the end', async () => {
    const s = setup();
    await s.manager.enter({ quality: 'balanced', refreshRate: 72 });
    s.space.dispatchEvent(new Event('reset'));
    await s.manager.end();
    s.space.dispatchEvent(new Event('reset'));
    s.session.dispatchEvent(new Event('end'));
    expect(s.events).toEqual(['start', 'recenter', 'end']);
    expect(s.manager.presenting).toBe(false);
  });
});
