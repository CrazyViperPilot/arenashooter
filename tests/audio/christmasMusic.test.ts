import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppAudio } from '../../src/app/AppAudio';
import { LOOPS_PER_SONG, MusicPlayer } from '../../src/audio/MusicPlayer';
import { notesBetween, SONGS, songLengthBeats, type SongId } from '../../src/audio/songs';
import type { AudioEngine } from '../../src/audio/AudioEngine';
import { DEFAULT_SETTINGS } from '../../src/config/settings';

const songIds = Object.keys(SONGS) as SongId[];

/** Records note starts and fades; the audio clock only moves in `run`. */
class FakeContext {
  currentTime = 0;
  starts: number[] = [];
  fades: number[] = [];
  private param = () => ({
    value: 0, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {},
    setTargetAtTime: (v: number) => { this.fades.push(v); },
  });
  private node = () => ({ gain: this.param(), frequency: this.param(), connect: () => {}, stop: () => {}, start: (at: number) => { this.starts.push(at); } });
  createGain = this.node;
  createOscillator = this.node;
  run(seconds: number): void {
    for (let i = 0; i < seconds * 10; i++) {
      this.currentTime += 0.1;
      vi.advanceTimersByTime(100);
    }
  }
}
const make = (): { ctx: FakeContext; player: MusicPlayer } => {
  const ctx = new FakeContext();
  return { ctx, player: new MusicPlayer(ctx as unknown as BaseAudioContext, {} as AudioNode) };
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('songs', () => {
  it.each(songIds)('%s: every bar is full and both voices have the same length', (id) => {
    const { bell, bass, beatsPerBar } = SONGS[id];
    const bars = (lines: readonly string[]): number[] => lines.join('|').split('|')
      .map((bar) => bar.trim().split(/\s+/).reduce((sum, t) => sum + Number(t.split(':')[1] ?? 1), 0));
    for (const voice of [bell, bass]) expect(bars(voice).filter((n) => n !== beatsPerBar)).toEqual([]);
    expect(bars(bell)).toHaveLength(bars(bass).length);
    for (const n of notesBetween(id, 0, songLengthBeats(id))) expect(n.hz).toBeGreaterThan(60); // also catches NaN
  });
});

describe('MusicPlayer', () => {
  it('schedules every note once, in the future, and goes on to the next song', () => {
    const { ctx, player } = make();
    const list: SongId[] = ['jingle-bells', 'we-wish-you'];
    player.play(list);
    const seconds = (songLengthBeats('jingle-bells') * LOOPS_PER_SONG * 60) / SONGS['jingle-bells'].bpm;
    ctx.run(Math.floor(seconds) - 2);
    expect(player.song).toBe('jingle-bells');
    ctx.run(3);
    expect(player.song).toBe('we-wish-you');
    const partials = (id: SongId, to: number): number => notesBetween(id, 0, to).reduce((n, x) => n + (x.voice === 'bell' ? 3 : 1), 0);
    const first = ctx.starts.filter((t) => t < 0.5 + seconds);
    expect(first).toHaveLength(partials('jingle-bells', songLengthBeats('jingle-bells') * LOOPS_PER_SONG));
    player.stop();
  });

  it('drops the notes missed during a stall instead of playing them at once', () => {
    const { ctx, player } = make();
    player.play(['jingle-bells']);
    ctx.run(1);
    const before = ctx.starts.length;
    ctx.currentTime += 8;
    vi.advanceTimersByTime(200);
    for (const t of ctx.starts.slice(before)) expect(t).toBeGreaterThanOrEqual(ctx.currentTime - 1e-6);
    player.stop();
  });

  it('keeps the running playlist, fades out and schedules nothing after stop', () => {
    const { ctx, player } = make();
    const list: SongId[] = ['deck-the-halls'];
    player.play(list);
    ctx.run(2);
    player.play(list);
    expect(ctx.fades).toEqual([]);
    player.stop();
    const n = ctx.starts.length;
    ctx.run(3);
    expect(ctx.starts).toHaveLength(n);
    expect(ctx.fades).toEqual([0]);
    expect(player.song).toBeNull();
  });
});

describe('Christmas mode in AppAudio', () => {
  it('plays only while the setting is on', () => {
    const ctx = new FakeContext();
    const engine = { context: ctx, ready: false, busNode: () => ({}), setVolumes: () => {}, dispose: () => {} } as unknown as AudioEngine;
    let settings = { ...DEFAULT_SETTINGS };
    const audio = new AppAudio(() => settings, false, engine);
    audio.setTheme('foundry');
    ctx.run(2);
    expect(ctx.starts).toHaveLength(0);
    settings = { ...settings, christmas: true };
    audio.setVolumes(settings);
    ctx.run(2);
    const n = ctx.starts.length;
    expect(n).toBeGreaterThan(0);
    settings = { ...settings, christmas: false };
    audio.setVolumes(settings);
    ctx.run(2);
    expect(ctx.starts).toHaveLength(n);
    audio.dispose();
  });
});
