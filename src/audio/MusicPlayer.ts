// Music-box player for the Christmas songs (Christmas mode), after the player of the owner's Christmas3D project. Notes are
// scheduled ahead on the audio clock, so a suspended context (pause of the XR session, hidden tab) simply holds the music.
import { notesBetween, SONGS, songLengthBeats, type ScheduledNote, type SongId } from './songs';

/** Loud passages (RMS over 0.1 s) at default volumes: -27 dB, 3 dB above the ambience loops, 8 dB below the pulse rifle. */
const MUSIC_GAIN = 0.45;
const FADE_SECONDS = 0.5;
const TICK_MS = 200;
/** Longer than the one second to which browsers slow down timers of hidden pages. */
const LOOK_AHEAD_SECONDS = 1.2;
/** How often a song is played before the next one of the playlist, and the pause between two songs. */
export const LOOPS_PER_SONG = 2;
const SONG_GAP_SECONDS = 1.5;
/** Music-box tines ring on after the key has moved to the next one. */
const MIN_RING_SECONDS = 0.9;

export class MusicPlayer {
  private playlist: readonly SongId[] | null = null;
  private index = 0;
  /** Gain of the running playlist: fading it out also silences notes already scheduled. */
  private out: GainNode | null = null;
  /** Audio time of beat 0 of the current song, and the first beat not scheduled yet. */
  private originTime = 0;
  private nextBeat = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly ctx: BaseAudioContext, private readonly destination: AudioNode) {}

  get song(): SongId | null {
    return this.playlist?.[this.index] ?? null;
  }

  /** Loops through `playlist`; the playlist that is already playing just goes on. */
  play(playlist: readonly SongId[]): void {
    if (playlist === this.playlist || playlist.length === 0) return;
    this.stop();
    this.playlist = playlist;
    this.index = 0;
    this.out = this.ctx.createGain();
    this.out.gain.value = MUSIC_GAIN;
    this.out.connect(this.destination);
    this.originTime = this.ctx.currentTime + FADE_SECONDS;
    this.nextBeat = 0;
    this.timer = setInterval(() => this.scheduleAhead(), TICK_MS);
    this.scheduleAhead();
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    // -43 dB after the fade time; the scheduled notes end by themselves afterwards
    this.out?.gain.setTargetAtTime(0, this.ctx.currentTime, FADE_SECONDS / 5);
    this.out = null;
    this.playlist = null;
  }

  private scheduleAhead(): void {
    const { song, out } = this;
    if (song === null || out === null) return;
    const now = this.ctx.currentTime;
    const spb = 60 / SONGS[song].bpm;
    const endBeat = songLengthBeats(song) * LOOPS_PER_SONG;
    // After a stall (arena load) the missed notes are dropped instead of played in one burst.
    const fromBeat = Math.max(this.nextBeat, (now - this.originTime) / spb);
    const toBeat = Math.min(endBeat, (now + LOOK_AHEAD_SECONDS - this.originTime) / spb);
    if (toBeat > fromBeat) {
      for (const note of notesBetween(song, fromBeat, toBeat)) this.playNote(out, note, this.originTime + note.beat * spb, spb);
    }
    this.nextBeat = Math.max(this.nextBeat, toBeat);
    if (this.nextBeat < endBeat) return;
    this.index = (this.index + 1) % this.playlist!.length;
    this.originTime = Math.max(now, this.originTime + endBeat * spb) + SONG_GAP_SECONDS;
    this.nextBeat = 0;
  }

  private playNote(out: GainNode, note: ScheduledNote, at: number, spb: number): void {
    const length = note.beats * spb;
    if (note.voice === 'bass') {
      this.playPartial(out, 'triangle', note.hz, 0.5, at, Math.max(0.35, length));
      return;
    }
    const ring = Math.max(MIN_RING_SECONDS, length);
    this.playPartial(out, 'sine', note.hz, 0.8, at, ring);
    this.playPartial(out, 'sine', note.hz * 2, 0.2, at, ring * 0.6);
    // the short inharmonic "tink" of a plucked steel tine
    this.playPartial(out, 'sine', note.hz * 5.4, 0.08, at, 0.12);
  }

  private playPartial(out: GainNode, type: OscillatorType, hz: number, volume: number, at: number, seconds: number): void {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(gain);
    gain.connect(out);
    osc.start(at);
    osc.stop(at + seconds + 0.02);
  }
}
