// Page-side helpers for reproducible browser captures without a headset (see scripts/hud-screenshots.mjs).
//
// installCaptureClock: replaces requestAnimationFrame by a clock the script owns. `__cap.run(true)` lets the page run in
// real time (loading); while stopped, `__cap.frame(ms)` runs exactly one frame. `__cap.draw = false` skips the GPU draw
// calls, so view state (HUD redraws, timers, texture uploads) can advance cheaply between two captures.
//
// installFakeXr: a minimal WebXR device (two views, two tracked controllers) on the normal canvas. The game runs its real
// XR path: session, off-axis stereo projections, controller spaces, wrist HUD, world-space panels. It is a simulation of
// the presentation only and says nothing about frame rate, lens distortion or comfort on a real Quest 3.
// Both functions are self-contained: Playwright serialises them into the page (addInitScript).

export function installCaptureClock() {
  const native = window.requestAnimationFrame.bind(window);
  let queue = [];
  let id = 0, now = 1000, running = true, last = 0;
  const pump = (ms) => {
    now += ms;
    const q = queue;
    queue = [];
    for (const [, cb] of q) cb(now);
    window.__xrDevice?.pump(now);
  };
  const loop = (t) => {
    const dt = last === 0 ? 16 : Math.min(100, t - last);
    last = t;
    if (running) pump(Math.min(100, dt * cap.speed));
    native(loop);
  };
  native(loop);
  window.requestAnimationFrame = (cb) => {
    queue.push([++id, cb]);
    return id;
  };
  window.cancelAnimationFrame = (i) => {
    queue = queue.filter((e) => e[0] !== i);
  };
  const cap = {
    draw: true,
    /** Factor of the running clock (menu-flow.mjs skips waiting times with it). */
    speed: 1,
    run(on) { running = on; },
    frame(ms = 1000 / 60) { pump(ms); },
    /** Clock of the page (ms): what the game has seen pass, however slow the machine is. */
    get now() { return now; },
  };
  window.__cap = cap;
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
    const original = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function (...args) {
      if (cap.draw) original.apply(this, args);
    };
  }
}

export function installFakeXr({ eyeWidth, eyeHeight }) {
  // Quest 3 class view frusta (degrees from the view axis) and lens distance.
  const FOV = { outer: 54, inner: 42, up: 46, down: 52 };
  const IPD = 0.063;
  const rad = Math.PI / 180;

  // Column-major rigid transforms from position + yaw/pitch/roll (applied Y, X, Z).
  function pose({ p = [0, 0, 0], yaw = 0, pitch = 0, roll = 0 }) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), cz = Math.cos(roll), sz = Math.sin(roll);
    return new Float32Array([
      cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz, 0,
      -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz, 0,
      sy * cx, -sx, cy * cx, 0,
      p[0], p[1], p[2], 1,
    ]);
  }
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  }
  // The aim ray of a Touch controller points about 45 degrees below the grip's handle axis.
  const RAY_FROM_GRIP = pose({ pitch: -45 * rad });

  const state = {
    head: pose({ p: [0, 1.6, 0] }),
    left: pose({ p: [-0.22, 1.05, -0.3] }),
    right: pose({ p: [0.2, 1.2, -0.35] }),
    leftRay: null,
    rightRay: null,
  };
  let session = null;

  class Space extends EventTarget {
    constructor(read) { super(); this.read = read; }
  }
  const gamepad = () => ({
    connected: true, mapping: 'xr-standard', hapticActuators: [],
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 7 }, () => ({ pressed: false, touched: false, value: 0 })),
  });
  const source = (hand) => ({
    handedness: hand, targetRayMode: 'tracked-pointer', profiles: ['meta-quest-touch-plus'], gamepad: gamepad(),
    gripSpace: new Space(() => state[hand]),
    targetRaySpace: new Space(() => state[hand + 'Ray'] ?? mul(state[hand], RAY_FROM_GRIP)),
  });
  const sources = [source('left'), source('right')];

  function projection(eye, near, far) {
    const l = -Math.tan((eye === 'left' ? FOV.outer : FOV.inner) * rad) * near;
    const r = Math.tan((eye === 'left' ? FOV.inner : FOV.outer) * rad) * near;
    const t = Math.tan(FOV.up * rad) * near, b = -Math.tan(FOV.down * rad) * near;
    return new Float32Array([
      (2 * near) / (r - l), 0, 0, 0,
      0, (2 * near) / (t - b), 0, 0,
      (r + l) / (r - l), (t + b) / (t - b), -(far + near) / (far - near), -1,
      0, 0, (-2 * far * near) / (far - near), 0,
    ]);
  }
  function transform(m) {
    const t = m[0] + m[5] + m[10];
    let x, y, z, w;
    if (t > 0) {
      const s = 0.5 / Math.sqrt(t + 1);
      w = 0.25 / s; x = (m[6] - m[9]) * s; y = (m[8] - m[2]) * s; z = (m[1] - m[4]) * s;
    } else if (m[0] > m[5] && m[0] > m[10]) {
      const s = 2 * Math.sqrt(1 + m[0] - m[5] - m[10]);
      w = (m[6] - m[9]) / s; x = 0.25 * s; y = (m[4] + m[1]) / s; z = (m[8] + m[2]) / s;
    } else if (m[5] > m[10]) {
      const s = 2 * Math.sqrt(1 + m[5] - m[0] - m[10]);
      w = (m[8] - m[2]) / s; x = (m[4] + m[1]) / s; y = 0.25 * s; z = (m[9] + m[6]) / s;
    } else {
      const s = 2 * Math.sqrt(1 + m[10] - m[0] - m[5]);
      w = (m[1] - m[4]) / s; x = (m[8] + m[2]) / s; y = (m[9] + m[6]) / s; z = 0.25 * s;
    }
    return { matrix: m, position: { x: m[12], y: m[13], z: m[14], w: 1 }, orientation: { x, y, z, w } };
  }

  class FakeSession extends EventTarget {
    constructor() {
      super();
      this.visibilityState = 'visible';
      this.environmentBlendMode = 'opaque';
      this.enabledFeatures = ['local-floor'];
      this.inputSources = sources;
      this.renderState = { depthNear: 0.1, depthFar: 1000, baseLayer: null };
      this.queue = [];
      this.nextId = 0;
      setTimeout(() => {
        const e = new Event('inputsourceschange');
        e.added = sources;
        e.removed = [];
        this.dispatchEvent(e);
      }, 50);
    }
    updateRenderState(s) { Object.assign(this.renderState, s); }
    async requestReferenceSpace() { return new Space(() => pose({})); }
    requestAnimationFrame(cb) { this.queue.push([++this.nextId, cb]); return this.nextId; }
    cancelAnimationFrame(i) { this.queue = this.queue.filter((e) => e[0] !== i); }
    async end() { session = null; this.dispatchEvent(new Event('end')); }
  }
  class FakeLayer {
    constructor() {
      this.framebuffer = null; // the default framebuffer: the visible canvas
      this.framebufferWidth = eyeWidth * 2;
      this.framebufferHeight = eyeHeight;
      this.ignoreDepthValues = true;
      this.fixedFoveation = 0;
    }
    getViewport(view) { return { x: view.eye === 'left' ? 0 : eyeWidth, y: 0, width: eyeWidth, height: eyeHeight }; }
  }
  window.XRWebGLLayer = FakeLayer;
  delete window.XRWebGLBinding;
  WebGL2RenderingContext.prototype.makeXRCompatible = async () => undefined;

  Object.defineProperty(navigator, 'xr', {
    configurable: true,
    value: {
      isSessionSupported: async (mode) => mode === 'immersive-vr',
      requestSession: async () => (session = new FakeSession()),
      addEventListener() {}, removeEventListener() {},
    },
  });

  const eyes = [['left', pose({ p: [-IPD / 2, 0, 0] })], ['right', pose({ p: [IPD / 2, 0, 0] })]];
  window.__xrDevice = {
    pose,
    /** Poses in the local-floor space: { head, left, right, leftRay, rightRay }, each `{ p, yaw, pitch, roll }`. */
    set(poses) { for (const k of Object.keys(poses)) state[k] = poses[k] === null ? null : pose(poses[k]); },
    /** Puts both controllers away or back (the headset then has no input source at all). */
    controllers(on) {
      if (session === null) return;
      session.inputSources = on ? sources : [];
      session.dispatchEvent(Object.assign(new Event('inputsourceschange'), { added: on ? sources : [], removed: on ? [] : sources }));
    },
    /** The running session or null (visibility changes, ending it). */
    get session() { return session; },
    gamepad: (hand) => sources[hand === 'left' ? 0 : 1].gamepad,
    pump(time) {
      const s = session;
      if (s === null || s.queue.length === 0) return;
      const frame = {
        session: s,
        getViewerPose: () => ({
          transform: transform(state.head),
          views: eyes.map(([eye, m]) => ({
            eye, transform: transform(mul(state.head, m)),
            projectionMatrix: projection(eye, s.renderState.depthNear, s.renderState.depthFar),
          })),
        }),
        getPose: (space) => ({ transform: transform(space.read()) }),
      };
      const q = s.queue;
      s.queue = [];
      for (const [, cb] of q) cb(time, frame);
    },
  };
}
