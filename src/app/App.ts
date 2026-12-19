// App: owns renderer, rig, input adapters, XR session and the frame loop (ARCHITECTURE §5, §5.1).
// M1 scope: boot → proto match behind a DOM overlay (Enter VR / Play on desktop); no VR menu yet.
import { Vector3, type Object3D } from 'three';
import { DEFAULT_MATCH, validateMatchConfig, type MatchConfig } from '../config/match';
import { loadSettings, type KeyValueStore, type Settings } from '../config/settings';
import { FpsMeter, FrameClock } from '../core/time';
import { GAME_TITLE, type Hand } from '../core/types';
import type { Params } from '../debug/params';
import { StatsPanel } from '../debug/StatsPanel';
import { DesktopInput } from '../input/DesktopInput';
import type { InputActions } from '../input/InputActions';
import { XRInput } from '../xr/XRInput';
import { GameRenderer } from '../render/Renderer';
import { DesktopOverlay } from '../ui/DesktopOverlay';
import { ControllerModels } from '../xr/ControllerModels';
import { PlayerRig } from '../xr/PlayerRig';
import { Haptics } from '../xr/haptics';
import { XRSessionManager } from '../xr/XRSession';
import { GameSession } from './GameSession';

function knockbackScale(s: Settings): number {
  return s.knockback === 'full' ? 1 : s.knockback === 'reduced' ? 0.5 : 0;
}

export type AppState = 'boot' | 'menu' | 'loading' | 'match' | 'results';

function getStore(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export class App {
  state: AppState = 'boot';
  paused = false;
  /** True while a script (smoke test / debug hook) steps the sim itself: the frame loop then never advances it. */
  holdSim = false;
  session: GameSession | null = null;
  lastConfig: MatchConfig;
  simMs = 0;

  readonly settings: Settings;
  readonly gr: GameRenderer;
  readonly rig: PlayerRig;
  readonly xr: XRSessionManager;
  readonly xrInput: XRInput;
  readonly desktopInput: DesktopInput;
  readonly haptics: Haptics;
  readonly fps = new FpsMeter(0.5);

  private readonly controllerModels: ControllerModels;
  private readonly overlay: DesktopOverlay;
  private readonly statsPanel: StatsPanel;
  private readonly clock = new FrameClock();
  private readonly handIndex: (Hand | null)[] = [null, null];
  private readonly canvas: HTMLCanvasElement;
  private xrAutoPaused = false;
  private readonly dbgPos = new Vector3();
  private readonly dbgDir = new Vector3();
  private lastDt = 0;

  constructor(readonly container: HTMLElement, readonly params: Params) {
    this.settings = loadSettings(params.autotest ? null : getStore());
    this.gr = new GameRenderer(container);
    this.canvas = this.gr.renderer.domElement;
    this.rig = new PlayerRig(this.gr.camera, this.gr.renderer.xr);
    this.rig.addTo(this.gr.scene);
    this.controllerModels = new ControllerModels(this.rig, this.settings.dominantHand);
    this.xr = new XRSessionManager(this.gr.renderer);
    this.xrInput = new XRInput(this.gr.renderer.xr, () => this.settings);
    this.haptics = new Haptics((h) => this.xrInput.gamepad(h), () => this.settings);
    this.desktopInput = new DesktopInput(() => this.settings);
    this.desktopInput.setCamera(this.gr.camera);
    this.desktopInput.attach(this.canvas);
    this.desktopInput.onPointerLockLost = (): void => {
      if (this.state === 'match' && !this.xr.presenting) this.setPaused(true);
    };
    this.statsPanel = new StatsPanel(container);
    this.statsPanel.setVisible(params.stats || params.debug || this.settings.showStats);
    this.overlay = new DesktopOverlay(document.body, GAME_TITLE, {
      onEnterVR: (): void => {
        // Must stay synchronous inside the click handler (user gesture).
        document.exitPointerLock?.();
        this.xr.enter(this.settings).catch((err: unknown) => {
          this.overlay.showError(err instanceof Error ? err.message : String(err));
        });
      },
      onPlayDesktop: (): void => this.play(),
    });
    this.lastConfig = this.defaultConfig();

    for (let i = 0; i < 2; i++) {
      const ray = this.rig.controllerRay[i]!;
      ray.addEventListener('connected' as never, ((e: { data?: XRInputSource }) => {
        const d = e.data;
        this.handIndex[i] = d && !d.hand && (d.handedness === 'left' || d.handedness === 'right') ? d.handedness : null;
        this.session?.attachToRig(this.xr.presenting);
      }) as never);
      ray.addEventListener('disconnected' as never, (() => {
        this.handIndex[i] = null;
      }) as never);
    }

    this.canvas.addEventListener('click', () => {
      if (this.state === 'match' && !this.paused && !this.xr.presenting && !this.desktopInput.isLocked) {
        this.desktopInput.requestLock(this.canvas);
      }
    });
    if (params.debug) {
      window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyF' && !e.repeat) this.debugSpawnFx();
      });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'match' && !this.xr.presenting && !this.params.autotest) this.setPaused(true);
    });
    this.xr.on((e) => {
      if (e.type === 'start') this.onXRStart();
      else if (e.type === 'end') this.onXREnd();
      else this.onXRVisibility(e.state);
    });
  }

  private defaultConfig(): MatchConfig {
    const p = this.params;
    return validateMatchConfig({
      ...DEFAULT_MATCH,
      mapId: p.map ?? 'proto', // M1: only the proto map is playable
      botCount: p.bots ?? 0,
      difficulty: p.difficulty ?? DEFAULT_MATCH.difficulty,
      seed: p.seed ?? 1,
      dummies: p.dummies ?? 2,
      spectate: p.autotest && !p.player,
      playerKnockbackScale: knockbackScale(this.settings),
    });
  }

  /** Re-applies runtime-changeable settings to the running match (vignette level, knockback). */
  applySettings(): void {
    this.session?.applySettings();
  }

  /** Boot: environment, a proto session behind the overlay (or straight into the match for ?autotest=1), loop. */
  async boot(): Promise<void> {
    this.xr.isSupported().then((ok) => this.overlay.setVRSupported(ok), () => undefined);
    if (this.params.autotest) {
      await this.loadMatch({}, true);
    } else {
      await this.loadMatch({}, false);
      this.overlay.show();
    }
    this.gr.renderer.setAnimationLoop((time, frame) => this.frame(time, frame));
  }

  /**
   * Builds a new match (replacing the current one). `run` = false leaves it in the menu state (overlay up, sim idle).
   * `cfg` overrides the last used config.
   */
  async loadMatch(cfg: Partial<MatchConfig>, run: boolean): Promise<void> {
    this.state = 'loading';
    this.session?.dispose();
    this.session = null;
    const config = validateMatchConfig({ ...this.lastConfig, ...cfg, playerKnockbackScale: knockbackScale(this.settings) });
    this.lastConfig = config;
    const session = new GameSession(
      {
        gr: this.gr,
        rig: this.rig,
        getSettings: () => this.settings,
        haptics: this.haptics,
        getDominantRay: () => this.dominantRay(),
        getOffhandGrip: () => this.offhandGrip(),
      },
      config,
    );
    session.debugDraw.setVisible(this.params.debug);
    session.attachToRig(this.xr.presenting);
    session.start();
    if (this.params.god) {
      const p = session.world.player();
      if (p !== null) p.god = true;
    }
    this.session = session;
    this.rig.setDesktopMode(!this.xr.presenting);
    this.rig.resetSmoothing();
    session.updateViews(0, 0, 0);
    try {
      await this.gr.precompile();
    } catch {
      // precompile is an optimisation only
    }
    this.clock.reset();
    this.state = run ? 'match' : 'menu';
    this.paused = !run;
    if (run) this.overlay.hide();
  }

  endMatch(): void {
    this.session?.dispose();
    this.session = null;
    this.state = 'menu';
    this.paused = true;
    this.overlay.show();
  }

  /** Overlay "Play on desktop" (also resume): runs the match and grabs the pointer. */
  private play(): void {
    if (this.session === null) {
      void this.loadMatch({}, true).then(() => this.desktopInput.requestLock(this.canvas));
      return;
    }
    this.state = 'match';
    this.paused = false;
    this.session.stepper.reset();
    this.clock.reset();
    this.overlay.hide();
    this.desktopInput.requestLock(this.canvas);
  }

  setPaused(paused: boolean): void {
    if (this.state !== 'match' && this.state !== 'menu') return;
    this.paused = paused;
    this.session?.setPauseDim(paused && this.xr.presenting);
    if (paused) {
      this.session?.builder.setSuppressed({ fire: true, move: true, weapons: true });
      if (!this.xr.presenting) this.overlay.show();
    } else {
      this.session?.builder.setSuppressed({ fire: false, move: false, weapons: false });
      this.session?.stepper.reset();
      this.clock.reset();
      if (this.state === 'match') this.overlay.hide();
    }
  }

  private handSlot(hand: Hand): number {
    const i = this.handIndex.indexOf(hand);
    return i >= 0 ? i : hand === 'left' ? 0 : 1;
  }

  private dominantRay(): Object3D {
    return this.rig.controllerRay[this.handSlot(this.settings.dominantHand)]!;
  }

  private offhandGrip(): Object3D {
    return this.rig.controllerGrip[this.handSlot(this.settings.dominantHand === 'left' ? 'right' : 'left')]!;
  }

  private onXRStart(): void {
    this.rig.setDesktopMode(false);
    this.controllerModels.setDominantHand(this.settings.dominantHand);
    this.session?.attachToRig(true);
    this.overlay.hide();
    this.overlay.showError('');
    this.state = this.session === null ? 'menu' : 'match';
    this.xrAutoPaused = false;
    if (this.session === null) {
      void this.loadMatch({}, true);
    } else {
      this.paused = false;
      this.session.setPauseDim(false);
      this.session.builder.setSuppressed({ fire: false, move: false, weapons: false });
      this.session.stepper.reset();
    }
    this.clock.reset();
  }

  private onXREnd(): void {
    this.rig.setDesktopMode(true);
    this.session?.attachToRig(false);
    this.rig.resetSmoothing();
    this.gr.resize();
    if (this.state === 'match') this.setPaused(true);
    else this.overlay.show();
  }

  private onXRVisibility(state: XRVisibilityState): void {
    if (state !== 'visible') {
      if (this.state === 'match' && !this.paused) {
        this.xrAutoPaused = true;
        this.setPaused(true);
      }
    } else if (this.xrAutoPaused) {
      this.xrAutoPaused = false;
      this.setPaused(false);
    }
  }

  private frame(time: number, xrFrame?: XRFrame): void {
    // Clamp: the XR and window rAF timelines can differ slightly when presentation switches (no negative dt).
    const dt = Math.max(0, Math.min(0.25, this.clock.tick(time)));
    this.lastDt = dt;
    this.fps.push(dt);
    const session = this.session;
    const presenting = this.xr.presenting;
    let actions: InputActions;
    if (presenting) actions = this.xrInput.sample(xrFrame ?? null, dt);
    else actions = this.desktopInput.sample();

    if (session !== null) {
      if (this.state === 'match') {
        if (actions.pausePressed) {
          if (presenting) this.setPaused(!this.paused);
          else if (!this.paused) this.setPaused(true);
        }
        if (!this.paused && !this.holdSim) {
          session.builder.accumulate(actions);
          const t0 = performance.now();
          session.advance(dt);
          this.simMs = performance.now() - t0;
          this.statsPanel.setSimMs(this.simMs);
        }
      }
      session.updateViews(session.stepper.alpha, dt, this.desktopInput.currentPitch, actions);
    }

    this.gr.render();
    this.statsPanel.update(dt, this.gr.stats());
  }

  /** ?debug=1, key F: every effect once in front of the camera. */
  private debugSpawnFx(): void {
    const s = this.session;
    if (s === null) return;
    this.gr.camera.getWorldPosition(this.dbgPos);
    this.gr.camera.getWorldDirection(this.dbgDir);
    s.fx.debugSpawnAll(this.dbgPos, this.dbgDir);
  }

  /** One immediate render with fresh views (debug hook / smoke test); updates render stats. */
  renderNow(): void {
    const s = this.session;
    if (s !== null) s.updateViews(s.stepper.alpha, 1 / 60, this.desktopInput.currentPitch);
    this.gr.render();
  }

  get frameDt(): number {
    return this.lastDt;
  }

  dispose(): void {
    this.gr.renderer.setAnimationLoop(null);
    this.session?.dispose();
    this.session = null;
    this.desktopInput.detach();
    this.xrInput.dispose();
    this.controllerModels.dispose();
    this.statsPanel.dispose();
    this.overlay.dispose();
    this.xr.dispose();
    this.gr.dispose();
  }
}
