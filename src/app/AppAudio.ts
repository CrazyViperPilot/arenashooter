// AppAudio: owns the audio engine, the ambience and the announcer for the whole app lifetime (sessions come and go).
//
// Lifecycle: `prepare()` at boot (pure DSP, no gesture needed) -> `unlock()` from the first user gesture (desktop click /
// key, Enter VR) creates the AudioContext and then the announcer player (clips preloaded). Every call before the gesture
// is a silent no-op, so the rest of the app never has to check.
import type { Settings } from '../config/settings';
import { Announcer, WebAudioAnnouncerPlayer } from '../audio/Announcer';
import { Ambience } from '../audio/Ambience';
import { AudioEngine, volumeTaper } from '../audio/AudioEngine';
import { MusicPlayer } from '../audio/MusicPlayer';
import type { SongId } from '../audio/songs';
import { RadioPlayer } from '../audio/Radio';
import type { AnnouncerLineId } from '../config/announcer';
import type { RadioId } from '../config/radio';
import type { ThemeId } from '../core/types';

/** Christmas mode: the lobby has its own carol, a match starts with the arena's song and then goes through the others. */
const CHRISTMAS_MUSIC: Record<ThemeId, readonly SongId[]> = {
  lobby: ['przybiezeli'],
  foundry: ['jingle-bells', 'deck-the-halls', 'we-wish-you'],
  reactor: ['deck-the-halls', 'we-wish-you', 'jingle-bells'],
  spire: ['we-wish-you', 'jingle-bells', 'deck-the-halls'],
  temple: ['jingle-bells', 'we-wish-you', 'deck-the-halls'],
  district: ['deck-the-halls', 'jingle-bells', 'we-wish-you'],
  archive: ['we-wish-you', 'deck-the-halls', 'jingle-bells'],
  caravan: ['jingle-bells', 'deck-the-halls', 'we-wish-you'],
  caldera: ['deck-the-halls', 'we-wish-you', 'jingle-bells'],
  meridian: ['we-wish-you', 'deck-the-halls', 'jingle-bells'],
  canyon: ['jingle-bells', 'we-wish-you', 'deck-the-halls'],
  academy: ['deck-the-halls', 'jingle-bells', 'we-wish-you'],
  highline: ['we-wish-you', 'jingle-bells', 'deck-the-halls'],
  grey: ['jingle-bells'],
};

export class AppAudio {
  readonly engine: AudioEngine;
  readonly ambience: Ambience;
  /** Null until the AudioContext exists (first gesture). */
  announcer: Announcer | null = null;
  /** Radio of the campaign; exists as long as the announcer. */
  radio: RadioPlayer | null = null;
  private radioLines: readonly RadioId[] = [];
  /** Subtitle sink (the running session's announcement panel); null between matches. */
  onSubtitle: ((text: string, id: AnnouncerLineId) => void) | null = null;

  private unlocking: Promise<void> | null = null;
  private player: WebAudioAnnouncerPlayer | null = null;
  private music: MusicPlayer | null = null;

  /** `muted` (`?mute=1` / autotest): everything runs, but the master volume is forced to 0. */
  constructor(private readonly getSettings: () => Settings, private readonly muted = false, engine: AudioEngine = new AudioEngine()) {
    this.engine = engine;
    this.ambience = new Ambience(engine);
  }

  /** Renders the SFX bank (time-sliced). Safe to call repeatedly; never rejects. */
  prepare(): Promise<void> {
    return this.engine.prepare().catch((err: unknown) => {
      console.warn('audio prepare failed', err);
    });
  }

  /**
   * Call from a user gesture (click / key / Enter VR). Idempotent: the first call creates the context synchronously
   * (browsers require that), later calls only resume it.
   */
  unlock(): Promise<void> {
    if (this.unlocking !== null) {
      void this.engine.resume();
      return this.unlocking;
    }
    // `init()` creates the AudioContext (and the bus graph) synchronously, so the announcer can be built right away; the
    // returned promise only waits for the bank / context resume.
    const init = this.engine.init();
    this.setVolumes();
    this.createAnnouncer();
    this.unlocking = init.then(
      () => this.setVolumes(),
      (err: unknown) => {
        console.warn('audio init failed', err);
      },
    );
    return this.unlocking;
  }

  private createAnnouncer(): void {
    const ctx = this.engine.context;
    const bus = this.engine.busNode('announcer');
    if (ctx === null || bus === null || this.announcer !== null) return;
    this.player = new WebAudioAnnouncerPlayer(ctx, bus, {
      language: this.getSettings().language,
      speechVolume: (): number => {
        const s = this.getSettings();
        return this.muted ? 0 : volumeTaper(s.masterVolume) * volumeTaper(s.announcerVolume);
      },
    });
    void this.player.preload().catch(() => undefined); // missing clips fall back to speechSynthesis
    this.announcer = new Announcer(this.player, {
      language: () => this.getSettings().language,
      onSubtitle: (text, id): void => this.onSubtitle?.(text, id),
    });
    this.radio = new RadioPlayer(ctx, bus);
    if (this.radioLines.length > 0) this.setRadio(this.radioLines);
  }

  /** The radio lines of the running chapter, none in any other match. */
  setRadio(lines: readonly RadioId[]): void {
    this.radioLines = lines;
    if (lines.length === 0) this.radio?.stop();
    void this.radio?.prepare(lines, this.getSettings().language);
  }

  setVolumes(s: Settings = this.getSettings()): void {
    this.engine.setVolumes(this.muted ? { ...s, masterVolume: 0 } : s);
    this.syncMusic(s.christmas);
  }

  /** The announcer speaks the language of the settings. */
  syncLanguage(): void {
    this.player?.setLanguage(this.getSettings().language);
    if (this.radioLines.length > 0) this.setRadio(this.radioLines);
  }

  setTheme(theme: ThemeId | null): void {
    this.ambience.setTheme(theme);
    this.syncMusic(this.getSettings().christmas);
  }

  /** Christmas songs on the ambience bus (volume, pause ducking) while the mode is on. No-op before the first gesture. */
  private syncMusic(on: boolean): void {
    const theme = this.ambience.theme;
    if (!on || theme === null) {
      this.music?.stop();
      return;
    }
    const ctx = this.engine.context;
    const bus = this.engine.busNode('ambience');
    if (ctx === null || bus === null) return;
    this.music ??= new MusicPlayer(ctx, bus);
    this.music.play(CHRISTMAS_MUSIC[theme]);
  }

  /** Match pause: duck sfx / ambience and drop queued announcer lines. */
  setPaused(paused: boolean): void {
    this.engine.setPaused(paused);
    if (!paused) return;
    this.announcer?.reset();
    this.radio?.stop();
  }

  /** XR visibility / tab hidden. */
  setSuspended(suspended: boolean): void {
    this.engine.setSuspended(suspended);
  }

  /** Immersive session presenting: the engine then ignores `document.hidden`. */
  setXrActive(active: boolean): void {
    this.engine.setXrActive(active);
  }

  /** Per frame (menus and matches): engine voices, announcer queue, ambience wander. */
  update(dt: number): void {
    this.engine.update(dt);
    const radio = this.radio?.playing ?? false;
    if (this.announcer !== null) this.announcer.muted = radio; // two voices at once and nobody understands either
    this.announcer?.update();
    this.engine.setVoiceOver(radio || (this.announcer !== null && this.announcer.currentLine !== null));
    this.ambience.update(dt);
  }

  dispose(): void {
    this.announcer?.dispose();
    this.announcer = null;
    this.radio?.stop();
    this.radio = null;
    this.player = null;
    this.music?.stop();
    this.ambience.dispose();
    this.engine.dispose();
  }
}
