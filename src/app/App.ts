// App: owns renderer, rig, input adapters, XR session, the menus and the frame loop (ARCHITECTURE §5, §5.1).
//
// State machine:
//   boot ──► menu (lobby + main menu; desktop: DOM overlay "Enter VR / Play on desktop" on top)
//   menu ──Start──► loading (LoadingScreen over black: drop the old session, colliders + nav, LevelView, session, precompile) ──► match
//   match ──pause──► match[paused] (pause menu: Resume / Settings / Restart / Quit) ──quit──► menu | ──restart──► loading
//   match ──matchEnd + RESULTS_DELAY──► results (world frozen, results panel) ──Rematch (seed+1)──► loading | ──Menu──► menu
// Menus are world-space panels (UiManager) in both XR and desktop mode; the DOM overlay only gates the first entry.
import { PointLight, Vector3, type MeshBasicMaterial, type Object3D } from 'three';
import { DEFAULT_MATCH, validateMatchConfig, type MatchConfig } from '../config/match';
import type { Language } from '../config/language';
import { loadLastMatch, saveLastMatch, saveSettings, type KeyValueStore, type Settings } from '../config/settings';
import { addMatch, loadRecords, pace, saveRecords, type RecordBook } from '../config/records';
import { addClimb, climbRecordOf, loadClimbRecords, saveClimbRecords, type ClimbBook } from '../config/climbRecords';
import { addChapter, loadCampaign, saveCampaign, type CampaignBook } from '../config/campaignRecords';
import { chapterDef, LAST_CHAPTER } from '../config/campaign';
import { climbTime } from '../sim/climb';
import { addRun, loadSurvivalRecords, runCounts, saveSurvivalRecords, type SurvivalBook } from '../config/survivalRecords';
import { VARIANTS } from '../config/variants';
import { FpsMeter, FrameClock } from '../core/time';
import { GAME_TITLE, type Hand } from '../core/types';
import type { Params } from '../debug/params';
import { PerfMonitor } from '../debug/PerfMonitor';
import { StatsPanel } from '../debug/StatsPanel';
import { DesktopInput } from '../input/DesktopInput';
import type { InputActions } from '../input/InputActions';
import { getLanguage, setLanguage, t } from '../i18n/i18n';
import { chapterStory } from '../i18n/story';
import { LevelView } from '../render/LevelView';
import { LOBBY_SPAWN, LobbyView } from '../render/LobbyView';
import { GameRenderer } from '../render/Renderer';
import { MAPS } from '../maps/registry';
import { THEMES } from '../render/themes';
import { DesktopOverlay } from '../ui/DesktopOverlay';
import { readClock, readStanding, createStanding, ordinal, type ClockState } from '../ui/hud/model';
import { LoadingScreen, type LoadStep } from '../ui/LoadingScreen';
import { MainMenu } from '../ui/MainMenu';
import { knockbackScale, limitsText, matchText, opponentsText, rulesText } from '../ui/MatchSetup';
import { levelText } from '../ui/menu/chapters';
import { MENU } from '../ui/menu/kit';
import { menuKeyOf } from '../ui/menu/focus';
import { ArenaPreviews } from '../ui/menu/previews';
import { createPanelSurface } from '../ui/Panel';
import { PauseMenu, type PauseInfo } from '../ui/PauseMenu';
import { SettingsMenu } from '../ui/SettingsMenu';
import { formatClock } from '../ui/theme';
import { UiManager } from '../ui/UiManager';
import { ControllerModels } from '../xr/ControllerModels';
import { Fader, FADE_BLACK } from '../xr/Fader';
import { PlayerRig } from '../xr/PlayerRig';
import { Haptics } from '../xr/haptics';
import { XRInput } from '../xr/XRInput';
import { XRSessionManager } from '../xr/XRSession';
import { AppAudio } from './AppAudio';
import { ControllerNotice } from './ControllerNotice';
import { settingsStore, startSettings } from './startSettings';
import { buildMapAssets, GameSession, RESULTS_DELAY, type MapAssets } from './GameSession';

export type AppState = 'boot' | 'menu' | 'loading' | 'match' | 'results';

/** Seconds without a controller (hand tracking only / none connected) before the notice appears. */
const NOTICE_DELAY = 3;
const FADE_OUT = 0.2;
const FADE_IN = 0.35;
/** Upper bound for a frame wait: headless / hidden tabs may not run requestAnimationFrame. */
const FRAME_FALLBACK_MS = 60;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export class App {
  state: AppState = 'boot';
  paused = false;
  /** True while a script (smoke test / debug hook) steps the sim itself: the frame loop then never advances it. */
  holdSim = false;
  session: GameSession | null = null;
  lastConfig: MatchConfig;
  simMs = 0;
  settings: Settings;
  /** UI sound hook (menu hover / click / back); wired to the audio engine's `ui` bus. */
  onUiSound: ((id: 'ui_hover' | 'ui_click' | 'ui_back') => void) | null = null;
  /** Last map assets (colliders + nav graph): reused by rematches / restarts of the same map. */
  mapAssets: MapAssets | null = null;

  readonly gr: GameRenderer;
  readonly rig: PlayerRig;
  readonly xr: XRSessionManager;
  readonly xrInput: XRInput;
  readonly desktopInput: DesktopInput;
  readonly haptics: Haptics;
  readonly audio: AppAudio;
  readonly fps = new FpsMeter(0.5);
  readonly ui: UiManager;
  readonly lobby: LobbyView;
  readonly mainMenu: MainMenu;
  readonly settingsMenu: SettingsMenu;
  readonly pauseMenu: PauseMenu;
  readonly loading: LoadingScreen;
  readonly previews = new ArenaPreviews();

  /** One canvas and texture for all menus: only one of them is ever on screen. */
  private readonly menuSurface = createPanelSurface(MENU.w, MENU.h, true);
  private readonly standing = createStanding();
  private readonly matchClock: ClockState = { mode: 'countdown', seconds: 0 };
  private readonly controllerModels: ControllerModels;
  private readonly overlay: DesktopOverlay;
  private readonly statsPanel: StatsPanel;
  /** Developer view: only exists while it is switched on. */
  perf: PerfMonitor | null = null;
  private readonly clock = new FrameClock();
  private readonly handIndex: (Hand | null)[] = [null, null];
  private readonly canvas: HTMLCanvasElement;
  private readonly store: KeyValueStore | null;
  private records: RecordBook;
  private runs: SurvivalBook;
  private climbs: ClimbBook;
  private campaign: CampaignBook;
  private readonly appFader = new Fader();
  private readonly notice = new ControllerNotice();
  private readonly frameWaiters: (() => void)[] = [];
  private readonly dbgPos = new Vector3();
  private readonly dbgDir = new Vector3();
  private readonly lobbyPos = new Vector3(LOBBY_SPAWN.x, LOBBY_SPAWN.y, LOBBY_SPAWN.z);
  /** Quality preset the shared environment (env map / ambient boost) currently reflects. */
  private envQuality: Settings['quality'];
  /**
   * `quality` preset, menu only: zero-intensity stand-in for a match's pooled FX PointLight. The light count is part of
   * every program key, so without it the persistent materials (UI, HUD, controllers, lobby) get a second program set in
   * the match (M4 review: 40-41 programs instead of 28-29).
   */
  private readonly menuLight = new PointLight(0xffffff, 0, 1, 2);
  private busy = false;
  private lastDt = 0;
  private endTimer = 0;
  private noControllerFor = 0;
  private lockHintAt = 0;
  private time = 0;

  constructor(readonly container: HTMLElement, readonly params: Params) {
    this.store = settingsStore(params);
    this.records = loadRecords(this.store);
    this.runs = loadSurvivalRecords(this.store);
    this.climbs = loadClimbRecords(this.store);
    this.campaign = loadCampaign(this.store);
    this.settings = startSettings(params, this.store);
    setLanguage(this.settings.language); // before anything draws a text
    document.documentElement.lang = this.settings.language;
    this.gr = new GameRenderer(container);
    // Env map first (T4.1): every program compiled later must already see it. Performance preset: no env map.
    this.envQuality = this.settings.quality;
    this.gr.environment.setQuality(this.envQuality);
    this.gr.environment.ensureEnvMap(this.gr.renderer);
    this.audio = new AppAudio(() => this.settings, params.mute);
    this.onUiSound = (id): void => {
      this.audio.engine.play(id, { bus: 'ui', noJitter: true });
    };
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
      if (this.state === 'match' && !this.paused && !this.xr.presenting && !this.params.autotest) this.setPaused(true);
    };
    this.statsPanel = new StatsPanel(container);
    this.syncStats();
    this.overlay = new DesktopOverlay(document.body, GAME_TITLE, {
      onEnterVR: (): void => {
        // Must stay synchronous inside the click handler (user gesture).
        document.exitPointerLock?.();
        this.audio.unlock();
        this.xr.enter(this.settings).catch((err: unknown) => {
          this.overlay.showError(err instanceof Error ? err.message : String(err));
        });
      },
      onPlayDesktop: (): void => {
        this.audio.unlock();
        this.overlay.showError('');
        this.overlay.hide();
      },
      onLanguage: (language): void => this.changeLanguage(language),
    });
    this.lastConfig = this.defaultConfig();

    // World-space UI (menus, lobby) and app-level fader / notice.
    this.ui = new UiManager({
      desktop: true,
      onHaptic: (hand, kind): void => {
        if (kind === 'hover') this.haptics.uiHover(hand);
        else this.haptics.pulse(hand, 0.3, 25);
      },
      onSound: (id): void => this.onUiSound?.(id),
    });
    this.lobby = new LobbyView(this.lastConfig.mapId, this.previews, this.settings.quality);
    this.gr.scene.add(this.ui.group, this.lobby.group);
    this.appFader.attachTo(this.gr.camera);
    this.notice.attachTo(this.gr.camera);
    this.mainMenu = new MainMenu(
      {
        onStart: (cfg): void => {
          void this.loadMatch(cfg);
        },
        onSettings: (): void => this.openSettings(),
        onOpen: (screen): void => this.ui.push(screen),
        onClose: (): void => void this.ui.pop(),
        onExit: (): void => {
          if (this.xr.presenting) void this.xr.end();
          else this.overlay.show();
        },
        onSettingsChanged: (s): void => this.changeSettings(s, 'main'),
        onConfigChanged: (cfg): void => {
          this.lastConfig = cfg;
          saveLastMatch(cfg, this.store);
          this.lobby.setMap(cfg.mapId);
        },
      },
      this.lastConfig,
      this.settings,
      { debug: params.debug, surface: this.menuSurface, previews: this.previews, campaign: this.campaign },
    );
    this.mainMenu.setRecords(this.records);
    this.mainMenu.setClimbs(this.climbs);
    this.mainMenu.setRuns(this.runs);
    this.settingsMenu = new SettingsMenu(
      { onSettingsChanged: (s): void => this.changeSettings(s, 'settings'), onClose: (): void => void this.ui.pop() },
      this.settings,
      this.menuSurface,
    );
    this.pauseMenu = new PauseMenu({
      onResume: (): void => this.setPaused(false),
      onSettings: (): void => this.openSettings(),
      onRestart: (): void => void this.loadMatch({}),
      onQuit: (): void => void this.goMenu(),
    }, this.previews, this.menuSurface);
    this.loading = new LoadingScreen(this.previews, this.menuSurface);
    this.previews.onReady = (id): void => {
      this.mainMenu.redraw();
      this.pauseMenu.markDirty();
      this.loading.markDirty();
      if (id === this.lobby.currentMap) this.lobby.redraw();
    };
    this.ui.reducedMotion = this.lobby.still = this.settings.reducedMotion;

    // Menus draw over everything else (lobby, announcements, HUD) and are never hidden by nearby walls.
    for (const m of [this.mainMenu, this.mainMenu.arenas, this.mainMenu.chapters, this.mainMenu.briefing, this.mainMenu.rules, this.mainMenu.records, this.settingsMenu, this.pauseMenu]) {
      this.makeModal(m.mesh);
      m.onLanguage = (language): void => this.changeLanguage(language);
    }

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
    // Audio needs a user gesture: the first click / key / pointer press creates (or resumes) the AudioContext.
    const unlockAudio = (): void => void this.audio.unlock();
    for (const type of ['pointerdown', 'click', 'keydown'] as const) window.addEventListener(type, unlockAudio, { capture: true });
    // Menus by keyboard: arrows / WASD move, Enter / Space press. A held key repeats the movement, never the press.
    window.addEventListener('keydown', (e) => {
      if (!this.ui.active || this.xr.presenting || this.overlay.visible || this.desktopInput.isLocked || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.repeat && menuKeyOf(e.code) === 'press') return;
      if (this.ui.key(e.code)) e.preventDefault();
    });
    if (params.debug) {
      window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyF' && !e.repeat) this.debugSpawnFx();
        if (e.code === 'KeyG' && !e.repeat) void this.audio.unlock().then(() => this.audio.engine.playAll());
      });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'match' && !this.xr.presenting && !this.params.autotest) this.setPaused(true);
    });
    this.xr.on((e) => {
      if (e.type === 'start') this.onXRStart();
      else if (e.type === 'end') this.onXREnd();
      else if (e.type === 'recenter') this.onXRRecenter();
      else this.onXRVisibility(e.state);
    });
  }

  private makeModal(mesh: Object3D & { material?: unknown }): void {
    mesh.renderOrder = 100;
    (mesh.material as MeshBasicMaterial).depthTest = false;
  }

  private defaultConfig(): MatchConfig {
    const p = this.params;
    const base = p.autotest ? DEFAULT_MATCH : loadLastMatch(this.store);
    return validateMatchConfig({
      ...base,
      mapId: p.map ?? base.mapId,
      mode: p.mode ?? base.mode,
      chapter: p.chapter ?? base.chapter,
      lives: p.lives ?? base.lives,
      botCount: p.bots ?? (p.autotest ? 3 : base.botCount),
      difficulty: p.difficulty ?? base.difficulty,
      seed: p.seed ?? (p.autotest ? 1 : base.seed),
      dummies: p.dummies ?? (p.autotest ? 0 : base.dummies),
      spectate: p.autotest && !p.player,
      playerKnockbackScale: knockbackScale(this.settings.knockback),
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Settings

  /** Persists and applies a settings object coming from one of the menus; mirrors it into the other menu. */
  changeSettings(s: Settings, from: 'main' | 'settings' | 'script'): void {
    this.settings = s;
    saveSettings(s, this.store);
    if (from !== 'main') this.mainMenu.setSettings(s);
    if (from !== 'settings') this.settingsMenu.setSettings(s);
    this.applySettings();
  }

  /** The language switch on the title screen and at the top of every menu. */
  changeLanguage(language: Language): void {
    this.changeSettings({ ...this.settings, language }, 'script');
  }

  /** Texts are translated while they are drawn, so a new language needs a redraw of everything that is up. */
  private applyLanguage(): void {
    const { language } = this.settings;
    if (language === getLanguage()) return;
    setLanguage(language);
    document.documentElement.lang = language;
    this.audio.syncLanguage();
    this.overlay.relabel();
    this.mainMenu.redraw();
    this.settingsMenu.markDirty();
    this.pauseMenu.markDirty();
    this.notice.markDirty();
    const s = this.session;
    if (s === null) return;
    s.redrawTexts();
    if (this.paused) this.pauseMenu.setInfo(this.pauseInfo(s));
  }

  /** Re-applies runtime-changeable settings (vignette level, knockback, dominant hand, stats panel, seated height). */
  applySettings(): void {
    this.applyLanguage();
    this.session?.applySettings();
    this.ui.reducedMotion = this.lobby.still = this.settings.reducedMotion;
    this.audio.setVolumes(this.settings);
    if (this.xr.presenting) this.xr.setRefreshRate(this.settings.refreshRate);
    // Quality applies in the menu only (the session keeps its preset until the next match is built).
    if (this.state === 'menu') this.syncMenuQuality();
    this.controllerModels.setDominantHand(this.settings.dominantHand);
    this.syncStats();
    if (this.state === 'menu') this.rig.setHeightOffset(this.settings.heightOffset);
  }

  private syncStats(): void {
    const p = this.params, perf = p.perf || this.settings.showStats;
    this.statsPanel.setVisible(p.stats || p.debug || perf);
    if (perf === (this.perf !== null)) return;
    this.perf?.dispose();
    this.perf = perf ? new PerfMonitor(this, this.container) : null;
  }

  // Keep the light count stable during frames between sessions. In Quality
  // even unlit sky/fader programs otherwise compile twice during a map load.
  private syncStandInLight(q: Settings['quality']): void {
    if (q === 'quality') {
      if (!this.menuLight.parent) this.gr.scene.add(this.menuLight);
    } else this.menuLight.removeFromParent();
  }

  /** Menu / lobby: re-apply the quality preset to the shared environment and recompile (a match builds its own). */
  private syncMenuQuality(): void {
    const q = this.settings.quality;
    this.syncStandInLight(q);
    if (q === this.envQuality) {
      this.lobby.setQuality(q); // a match may have dropped the cached level materials
      return;
    }
    this.envQuality = q;
    this.xr.setQuality(q);
    this.gr.environment.setQuality(q);
    this.gr.releasePrograms(); // every program key changed (light count, env map): free the old set (T5.1)
    this.lobby.setQuality(q);
    void this.gr.precompile();
  }

  private openSettings(): void {
    this.settingsMenu.setSettings(this.settings);
    this.ui.push(this.settingsMenu);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Boot, menu, loading

  /** Boot: lobby + main menu behind the DOM overlay (or straight into the match for ?autotest=1), then the loop. */
  async boot(): Promise<void> {
    this.xr.isSupported().then((ok) => this.overlay.setVRSupported(ok), () => undefined);
    this.gr.renderer.setAnimationLoop((time, frame) => this.frame(time, frame));
    void this.audio.prepare();
    if (this.params.autotest) {
      void this.audio.unlock(); // headless: no gesture available; exercises the audio paths in the smoke test
      this.overlay.hide();
      await this.loadMatch({});
    } else {
      this.previews.load(this.lastConfig.mapId);
      this.enterMenu();
      try {
        await this.gr.precompile();
      } catch {
        // precompile is an optimisation only
      }
      this.overlay.show();
      this.clock.reset();
    }
  }

  /** Lobby + main menu (no session). */
  private enterMenu(): void {
    this.state = 'menu';
    this.paused = false;
    this.endTimer = 0;
    const presenting = this.xr.presenting;
    this.audio.setPaused(false);
    this.audio.setTheme('lobby');
    this.syncMenuQuality();
    this.gr.setEnvironment(THEMES.lobby);
    this.lobby.setMap(this.lastConfig.mapId);
    this.lobby.setVisible(true);
    this.rig.setDesktopMode(!presenting);
    this.rig.setFree(this.lobbyPos, LOBBY_SPAWN.yaw);
    this.rig.setHeightOffset(this.settings.heightOffset);
    this.desktopInput.resetLook();
    this.rig.setPitch(0);
    document.exitPointerLock?.();
    this.ui.clear();
    this.mainMenu.setSettings(this.settings);
    this.mainMenu.setConfig(this.lastConfig);
    this.mainMenu.setVr(presenting);
    this.ui.setDesktop(!presenting);
    this.ui.push(this.mainMenu);
    this.ui.recenter();
  }

  /** Resolves after the next rendered frame (or a short timeout when no frames run). */
  nextFrame(): Promise<void> {
    return new Promise((res) => {
      let done = false;
      const f = (): void => {
        if (!done) {
          done = true;
          res();
        }
      };
      this.frameWaiters.push(f);
      setTimeout(f, FRAME_FALLBACK_MS);
    });
  }

  private fade(opacity: number, seconds: number): Promise<void> {
    if (this.params.autotest || seconds <= 0) {
      void this.appFader.fadeTo(FADE_BLACK, opacity, 0);
      return Promise.resolve();
    }
    return Promise.race([this.appFader.fadeTo(FADE_BLACK, opacity, seconds), sleep(seconds * 1000 + 400)]);
  }

  private async waitIdle(): Promise<void> {
    while (this.busy) await sleep(10);
  }

  private disposeSession(): void {
    this.ui.clear();
    if (this.session !== null && this.session.matchEnded === null && this.session.config.mode === 'survival' && (this.session.world.survival?.wave ?? 0) > 1) this.storeRun(this.session); // a run that was left counts as far as it got
    this.session?.dispose();
    this.session = null;
  }

  /** Names the step that starts now on the loading screen and lets one frame show it. */
  private async loadStep(step: LoadStep): Promise<void> {
    this.loading.step(step);
    await this.nextFrame();
  }

  /**
   * Builds a new match (replacing the current one) and starts its countdown. `cfg` overrides the last used config.
   * Steps run behind the fader under the loading screen: drop the old session, colliders + nav graph, visible arena,
   * the session, shader precompile, start, fade in. Safe to call while a load is running (waits for it).
   */
  async loadMatch(cfg: Partial<MatchConfig> = {}): Promise<void> {
    await this.waitIdle();
    this.busy = true;
    let level: LevelView | null = null; // built here, owned by the session once that exists
    try {
      const config = validateMatchConfig({ ...this.lastConfig, ...cfg, playerKnockbackScale: knockbackScale(this.settings.knockback) });
      this.lastConfig = config;
      saveLastMatch(config, this.store);
      this.state = 'loading';
      this.paused = false;
      this.ui.clear();
      if (!this.params.autotest) {
        this.loading.begin(config.mapId, `${opponentsText(config)}, ${rulesText(config)}`, this.xr.presenting, config.seed, config.mode, config.chapter);
        this.loading.show(this.gr.camera, this.xr.presenting ? this.rig.offset : null);
      }
      await this.fade(1, FADE_OUT);
      await this.nextFrame();
      this.disposeSession();
      this.lobby.setVisible(false);
      this.syncStandInLight(this.settings.quality);
      // Direct starts (autotest / URL) can change the preset without passing the menu: free the programs of the old one.
      if (this.settings.quality !== this.envQuality) this.gr.releasePrograms();
      await this.nextFrame();
      if (this.mapAssets === null || this.mapAssets.mapId !== config.mapId || this.mapAssets.gravity !== VARIANTS[config.variant].gravity) {
        await this.loadStep('paths');
        this.mapAssets = null; // free the previous graph first
        this.mapAssets = buildMapAssets(config.mapId, config.variant);
      }
      await this.loadStep('arena');
      level = new LevelView(MAPS[config.mapId], this.settings.quality);
      await this.loadStep('fighters');
      // Hand off synchronously to the single pooled effect light.
      this.menuLight.removeFromParent();
      const session = new GameSession(
        {
          gr: this.gr,
          rig: this.rig,
          getSettings: () => this.settings,
          haptics: this.haptics,
          getDominantRay: () => this.dominantRay(),
          getOffhandGrip: () => this.offhandGrip(),
          audio: this.audio,
          menuSurface: this.menuSurface,
          previews: this.previews,
        },
        config,
        this.mapAssets,
        level,
      );
      level = null;
      session.setBestClimb(climbRecordOf(this.climbs, config.moveSpeed, config.enemies));
      session.debugDraw.setVisible(this.params.debug);
      session.debugDraw.setNavVisible(this.params.debug || this.params.nav);
      this.envQuality = this.settings.quality; // LevelView applied the preset to the shared environment
      this.xr.setQuality(this.envQuality);
      session.attachToRig(this.xr.presenting);
      this.session = session;
      this.rig.setDesktopMode(!this.xr.presenting);
      this.rig.setHeightOffset(0);
      this.rig.resetSmoothing();
      await this.loadStep('shaders');
      // Everything pooled / mounted exists now: compile + upload textures (no shader compile may happen mid-match).
      await this.gr.precompile();
      session.programsAtStart = this.gr.stats().programs;
      this.audio.setPaused(false);
      this.audio.setTheme(MAPS[config.mapId].theme);
      session.start();
      if (this.params.god) {
        const p = session.world.player();
        if (p !== null) p.god = true;
      }
      session.updateViews(0, 0, 0);
      this.clock.reset();
      this.endTimer = 0;
      this.state = 'match';
      this.paused = false;
      this.busy = false;
      this.loading.hide();
      void this.fade(0, FADE_IN);
      if (!this.xr.presenting && !this.params.autotest) this.desktopInput.requestLock(this.canvas);
    } catch (err) {
      console.error('match load failed', err);
      this.busy = false;
      this.loading.hide(true);
      level?.dispose();
      this.disposeSession();
      this.enterMenu();
      void this.fade(0, FADE_IN);
      if (!this.xr.presenting && !this.params.autotest) this.overlay.show();
      this.overlay.showError(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy = false;
    }
  }

  /** Leaves the match (or the results) and returns to the lobby menu. */
  async goMenu(): Promise<void> {
    await this.waitIdle();
    this.busy = true;
    try {
      this.state = 'loading';
      this.ui.clear();
      await this.fade(1, FADE_OUT);
      await this.nextFrame();
      this.disposeSession();
      this.enterMenu();
      await this.nextFrame();
      void this.fade(0, FADE_IN);
    } finally {
      this.busy = false;
    }
  }

  endMatch(): void {
    void this.goMenu();
  }

  /** Same map and settings, seed + 1. */
  rematch(): Promise<void> {
    return this.loadMatch({ seed: (this.lastConfig.seed + 1) >>> 0 });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Pause / results

  setPaused(paused: boolean): void {
    const s = this.session;
    if (this.state !== 'match' || s === null || paused === this.paused) return;
    const presenting = this.xr.presenting;
    this.paused = paused;
    this.audio.setPaused(paused);
    if (paused) {
      s.builder.setSuppressed({ fire: true, move: true, weapons: true });
      s.setMenuOpen(true);
      this.loading.hide(true);
      this.pauseMenu.setInfo(this.pauseInfo(s));
      this.ui.clear();
      this.ui.setDesktop(!presenting);
      this.ui.push(this.pauseMenu);
      this.ui.recenter();
      if (!presenting) document.exitPointerLock?.();
    } else {
      this.ui.clear();
      s.setMenuOpen(false);
      s.builder.setSuppressed({ fire: false, move: false, weapons: false });
      s.stepper.reset();
      this.clock.reset();
      if (!presenting && !this.params.autotest) this.desktopInput.requestLock(this.canvas);
    }
  }

  private pauseInfo(s: GameSession): PauseInfo {
    const st = this.standing, k = this.matchClock, r = st.rival, run = s.world.survival;
    if (run !== null && s.world.campaign !== null) {
      readClock(s.world, k);
      const { chapter, core } = s.world.campaign, lives = t('{n} life left|{n} lives left', { n: run.lives });
      return {
        mapId: s.config.mapId, opponents: levelText(s.config.difficulty), limits: '', goal: chapterStory(chapter).goal, placeLabel: t('CHAPTER {n}', { n: chapter }), place: core !== null ? t('THE CORE') : `${run.down} / ${run.def.count}`,
        score: lives, clockLabel: t('TIME PLAYED'), clock: formatClock(k.seconds),
      };
    }
    if (run !== null) {
      readClock(s.world, k);
      const kills = t('{n} frag|{n} frags', { n: s.world.player()?.frags ?? 0 }), lives = t('{n} life left|{n} lives left', { n: run.lives });
      return {
        mapId: s.config.mapId, opponents: matchText(s.config), limits: limitsText(s.config), placeLabel: t('YOUR RUN'), place: t('WAVE {n}', { n: Math.max(1, run.wave) }),
        score: `${kills}, ${lives}`, clockLabel: t('TIME PLAYED'), clock: formatClock(k.seconds),
      };
    }
    if (s.world.climb !== null) {
      const c = s.world.climb, high = Math.round((s.world.player()?.pos.y ?? 0) - s.world.map.bounds.min[1]);
      return {
        mapId: s.config.mapId, opponents: matchText(s.config), limits: limitsText(s.config), placeLabel: t('YOUR HEIGHT'), place: `${high} ${t('M')}`,
        score: s.climbLine(), clockLabel: s.config.clock ? t('YOUR TIME') : t('TIME ON THE WAY'), clock: formatClock(climbTime(c)),
      };
    }
    readStanding(s.world.actors, s.world.player()?.id ?? -1, st);
    readClock(s.world, k);
    const frags = t('{n} frag|{n} frags', { n: st.frags }), name = r.name;
    return {
      mapId: s.config.mapId, opponents: matchText(s.config), limits: limitsText(s.config),
      place: st.rank === 0 ? '' : t('{place} OF {players}', { place: ordinal(st.rank), players: st.players }),
      score: r.id < 0 ? frags : st.gap === 0 ? t('{frags}, level with {name}', { frags, name })
        : st.gap > 0 ? t('{frags}, {gap} ahead of {name}', { frags, gap: st.gap, name }) : t('{frags}, {gap} behind {name}', { frags, gap: -st.gap, name }),
      clockLabel: t(k.mode === 'overtime' ? 'OVERTIME LEFT' : k.mode === 'elapsed' ? 'TIME PLAYED' : 'TIME LEFT'),
      clock: formatClock(k.seconds),
    };
  }

  /** Enters the player's match in the record book. Not for cheats and the greybox. */
  private storeResult(s: GameSession): void {
    const c = s.config, r = s.matchResult();
    if (r === null || this.params.god || c.mapId === 'proto') return;
    const { book, entry, news } = addMatch(this.records, c, r);
    this.records = book;
    saveRecords(book, this.store);
    this.mainMenu.setRecords(book);
    s.own = { spree: r.spree, pace: pace(r.frags, r.seconds), wins: entry.wins, matches: entry.matches, news };
  }

  /** The same for a survival run, in its own book. */
  private storeRun(s: GameSession): void {
    const c = s.config, r = s.runResult();
    s.extraLives = !runCounts(c);
    if (r === null || s.extraLives || this.params.god || c.mapId === 'proto') return;
    const { book, entry, news } = addRun(this.runs, c, r);
    this.runs = book;
    saveSurvivalRecords(book, this.store);
    this.mainMenu.setRuns(book);
    s.ownRun = { best: entry, news };
  }

  /** And for a climb against the clock. */
  private storeClimb(s: GameSession): void {
    const r = s.climbResult(), { moveSpeed: speed, enemies } = s.config, before = climbRecordOf(this.climbs, speed, enemies)?.bestTime ?? null;
    if (r === null || !s.config.clock || this.params.god) return;
    const { book, entry, news } = addClimb(this.climbs, speed, r, enemies);
    this.climbs = book;
    saveClimbRecords(book, this.store);
    this.mainMenu.setClimbs(book);
    s.ownClimb = { best: entry, news, before };
  }

  /** A chapter of the campaign: a won one opens the next. Lost ones and cheats leave no trace. */
  private storeChapter(s: GameSession): void {
    const w = s.world, { chapter, difficulty } = s.config;
    if (s.campaign === null || w.match.winner !== 0) return;
    if (!this.params.god) {
      const { book, entry, news } = addChapter(this.campaign, chapter, difficulty, { seconds: w.match.playTime, lives: w.survival?.lives ?? 0 });
      this.campaign = book;
      saveCampaign(book, this.store);
      this.mainMenu.setCampaign(book);
      s.campaign.own = { best: entry, news };
    }
    if (chapter < LAST_CHAPTER) {
      this.lastConfig = { ...this.lastConfig, chapter: chapter + 1, mapId: chapterDef(chapter + 1).map }; // the lobby waits with the next one
      saveLastMatch(this.lastConfig, this.store);
    }
  }

  private showResults(): void {
    const s = this.session;
    if (s === null) return;
    this.state = 'results';
    this.paused = false;
    this.audio.announcer?.reset();
    s.builder.setSuppressed({ fire: true, move: true, weapons: true });
    if (s.config.mode === 'climb') this.storeClimb(s);
    else if (s.config.mode === 'campaign') this.storeChapter(s);
    else if (s.config.mode === 'survival') this.storeRun(s);
    else this.storeResult(s);
    s.fillResults();
    s.setMenuOpen(true);
    const end = s.endScreen;
    this.makeModal(end.mesh);
    end.onRematch = (): void => void this.rematch();
    if (s.campaign !== null) {
      const { chapter } = s.config;
      s.campaign.results.onRematch = (): void => void this.loadMatch({ chapter, seed: (s.config.seed + 1) >>> 0 });
      s.campaign.results.onNext = (): void => void this.loadMatch({ chapter: chapter + 1, seed: (s.config.seed + 1) >>> 0 });
    }
    end.onMenu = (): void => void this.goMenu();
    end.onLanguage = (language): void => this.changeLanguage(language);
    document.exitPointerLock?.();
    this.ui.clear();
    this.ui.setDesktop(!this.xr.presenting);
    this.ui.push(end);
    this.ui.recenter();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // XR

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
    this.audio.setXrActive(true);
    void this.audio.unlock();
    this.session?.attachToRig(true);
    this.overlay.hide();
    this.overlay.showError('');
    this.noControllerFor = 0;
    this.ui.setDesktop(false);
    this.ui.recenter();
    this.mainMenu.setVr(true);
    if (this.state === 'menu') {
      this.rig.setFree(this.lobbyPos, LOBBY_SPAWN.yaw);
      this.rig.setHeightOffset(this.settings.heightOffset);
    } else if (this.state === 'match' && this.session !== null) {
      // Entering VR mid-match (from the desktop pause menu): stay paused until the player presses Resume.
      this.setPaused(true);
    }
    this.clock.reset();
  }

  private onXREnd(): void {
    this.audio.setXrActive(false);
    this.rig.setDesktopMode(true);
    this.ui.setDesktop(true);
    this.ui.recenter();
    this.mainMenu.setVr(false);
    this.session?.attachToRig(false);
    this.notice.setVisible(false);
    this.rig.resetSmoothing();
    this.gr.resize();
    if (this.state === 'match') {
      this.setPaused(true);
    }
    if (!this.params.autotest) {
      this.overlay.setVRLabel(this.session !== null ? 'Resume in VR' : 'Enter VR');
      this.overlay.show();
    }
  }

  /** Reference space reset (Meta-button recenter): the rig absorbs the head jump (not the body) and the menu follows the head. */
  private onXRRecenter(): void {
    this.session?.onRecenter();
    this.ui.recenter();
  }

  private onXRVisibility(state: XRVisibilityState): void {
    this.audio.setSuspended(state !== 'visible');
    // System menu / headset off: pause. Resuming needs an explicit click on Resume in the pause menu (ARCHITECTURE §6.9).
    if (state !== 'visible' && this.state === 'match' && !this.paused) this.setPaused(true);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Frame loop

  private frame(time: number, xrFrame?: XRFrame): void {
    this.perf?.begin(time);
    // Clamp: the XR and window rAF timelines can differ slightly when presentation switches (no negative dt).
    const dt = Math.max(0, Math.min(0.25, this.clock.tick(time)));
    this.lastDt = dt;
    this.time += dt;
    this.fps.push(dt);
    const session = this.session;
    const presenting = this.xr.presenting;
    let actions: InputActions;
    if (presenting) actions = this.xrInput.sample(xrFrame ?? null, dt);
    else actions = this.desktopInput.sample();

    this.appFader.update(dt);

    // Pause / back (Y, Esc): toggles the pause menu in a match, otherwise goes one screen back.
    if (actions.pausePressed) {
      if (this.state === 'match') {
        if (!this.paused) this.setPaused(true);
        else this.ui.back();
      } else if (this.state === 'menu' || this.state === 'results') {
        this.ui.back();
      }
    }

    this.controllerModels.setBadge(this.ui.top !== null);
    if (this.state === 'menu') {
      if (presenting) this.rig.applyFreeTurn(actions.turnDelta);
      this.lobby.update(dt);
      if (this.ui.top === this.settingsMenu) this.settingsMenu.setHeadHeight(actions.head.valid ? actions.head.position.y : null);
    }

    // Menus (home, arena, rules, settings, pause, results).
    // Under the title screen they wait unseen: only the lobby (or the paused match) shows through.
    const titled = !presenting && this.overlay.visible;
    this.ui.group.visible = !titled;
    if (!presenting) this.ui.setView(this.gr.camera.fov, this.gr.camera.aspect);
    if (this.ui.active && !titled) this.ui.update(dt, actions, this.rig);
    this.loading.animate(dt);

    if (session !== null) {
      if (this.state === 'match') {
        if (!this.paused && !this.holdSim) {
          session.builder.accumulate(actions);
          const t0 = performance.now();
          session.advance(dt);
          this.simMs = performance.now() - t0;
          this.statsPanel.setSimMs(this.simMs);
          if (session.matchEnded !== null) {
            this.endTimer += dt;
            if (this.endTimer >= RESULTS_DELAY) this.showResults();
          }
        }
        // Desktop: pointer lock could not be taken (no user gesture): tell the player.
        if (!this.paused && !presenting && !this.params.autotest && !this.desktopInput.isLocked && session.matchEnded === null && this.time - this.lockHintAt > 4) {
          this.lockHintAt = this.time;
          session.announcements.show(t('CLICK TO CAPTURE MOUSE'), 'small', 2.5);
        }
      }
      session.updateViews(session.stepper.alpha, dt, this.desktopInput.currentPitch, this.state === 'match' && !this.paused ? actions : null);
    }

    // Audio: listener = camera, then sim-event sounds (own muzzle position), then the engine voices / announcer / ambience.
    this.audio.engine.setListenerFromMatrix(this.gr.camera.matrixWorld);
    session?.gameAudio?.update(dt);
    this.audio.update(dt);

    // "Please use your controllers": a session with hand tracking only (or no controller) for a few seconds.
    if (presenting) {
      this.noControllerFor = this.xrInput.handTrackingOnly || (this.handIndex[0] === null && this.handIndex[1] === null) ? this.noControllerFor + dt : 0;
      this.notice.setVisible(this.noControllerFor > NOTICE_DELAY);
      this.notice.update(dt);
    }

    this.perf?.beginGpu();
    this.gr.render();
    this.perf?.endGpu();
    this.statsPanel.update(dt, this.gr.stats());
    this.perf?.end();

    if (this.frameWaiters.length > 0) {
      const w = this.frameWaiters.splice(0);
      for (const f of w) f();
    }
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
    this.disposeSession();
    this.audio.dispose();
    this.ui.dispose();
    this.lobby.dispose();
    this.mainMenu.dispose();
    this.settingsMenu.dispose();
    this.pauseMenu.dispose();
    this.loading.dispose();
    this.menuSurface.texture.dispose();
    this.notice.dispose();
    this.appFader.mesh.removeFromParent();
    this.appFader.dispose();
    this.desktopInput.detach();
    this.xrInput.dispose();
    this.controllerModels.dispose();
    this.statsPanel.dispose();
    this.perf?.dispose();
    this.overlay.dispose();
    this.xr.dispose();
    this.gr.dispose();
  }
}
