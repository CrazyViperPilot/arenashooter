import { describe, expect, it } from 'vitest';
import { Announcer, announcerLineFor, WebAudioAnnouncerPlayer, type AnnouncerPlayer } from '../../src/audio/Announcer';
import { ANNOUNCER_LINES, ANNOUNCER_LINE_IDS, type AnnouncerLineId } from '../../src/config/announcer';
import { announcerVoice } from '../../src/config/announcerLocales';
import type { Language } from '../../src/config/language';
import type { GameEvent } from '../../src/sim/events';

function setup() {
  let now = 0;
  const played: AnnouncerLineId[] = [];
  const subs: string[] = [];
  let end: (() => void) | null = null;
  let stops = 0;
  const player: AnnouncerPlayer = { play: (id, cb) => { played.push(id); end = cb; }, stop: () => { stops++; } };
  const a = new Announcer(player, { clock: () => now, onSubtitle: (t) => subs.push(t) });
  return {
    a, played, subs, stops: () => stops,
    advance(s: number) { now += s; a.update(); },
    finish() { const e = end; end = null; e?.(); },
  };
}

describe('Announcer queue', () => {
  it('plays immediately when idle and shows subtitle', () => {
    const t = setup();
    t.a.enqueue('engage');
    expect(t.played).toEqual(['engage']);
    expect(t.subs).toEqual(['Engage!']);
  });

  it('does not cut the playing line; picks highest priority next, then FIFO', () => {
    const t = setup();
    t.a.enqueue('lead_tied'); // playing
    t.a.enqueue('streak_5'); // 6
    t.a.enqueue('time_10s'); // 8
    t.a.enqueue('lead_lost'); // 6
    expect(t.played).toEqual(['lead_tied']);
    t.advance(0.5); t.finish();
    expect(t.played).toEqual(['lead_tied', 'time_10s']);
    t.advance(0.5); t.finish();
    expect(t.played[2]).toBe('streak_5');
    t.advance(0.5); t.finish();
    expect(t.played[3]).toBe('lead_lost');
  });

  it('enforces the min gap between starts', () => {
    const t = setup();
    t.a.enqueue('three'); t.finish();
    t.a.enqueue('two');
    expect(t.played).toEqual(['three']);
    t.advance(0.1); expect(t.played).toEqual(['three']);
    t.advance(0.25); expect(t.played).toEqual(['three', 'two']);
  });

  it('drops stale lines (older than 2 s)', () => {
    const t = setup();
    t.a.enqueue('victory');
    t.a.enqueue('streak_5');
    t.advance(2.5); t.finish(); t.advance(0.5);
    expect(t.played).toEqual(['victory']);
    expect(t.a.queued).toEqual([]);
  });

  it('caps queue length, dropping lowest priority; ignores duplicates', () => {
    const t = setup();
    t.a.enqueue('engage');
    t.a.enqueue('respawn_ready'); // 3
    t.a.enqueue('respawn_ready');
    t.a.enqueue('lead_tied'); // 5
    t.a.enqueue('streak_5'); // 6
    t.a.enqueue('time_1min'); // 7
    expect(t.a.queued).toHaveLength(4);
    t.a.enqueue('victory'); // 10 pushes out lowest (respawn_ready)
    expect(t.a.queued).not.toContain('respawn_ready');
    expect(t.a.queued).toContain('victory');
    expect(t.a.queued).toHaveLength(4);
  });

  it('stale end callback after reset is ignored; reset stops player', () => {
    const t = setup();
    t.a.enqueue('engage');
    const before = t.stops();
    t.a.reset();
    expect(t.stops()).toBe(before + 1);
    t.a.enqueue('three');
    t.finish(); // callback of "three" – real
    expect(t.a.currentLine).toBeNull();
  });

  it('force-finishes a line the player never ends', () => {
    const t = setup();
    t.a.enqueue('engage');
    t.a.enqueue('victory');
    t.advance(1); expect(t.played).toEqual(['engage']);
    t.advance(6); // maxPlay exceeded; victory stale (dropped), nothing else
    expect(t.a.currentLine).toBeNull();
  });

  it('muted and disposed announcers ignore lines', () => {
    const t = setup();
    t.a.muted = true; t.a.enqueue('engage');
    expect(t.played).toEqual([]);
    t.a.muted = false; t.a.dispose(); t.a.enqueue('engage');
    expect(t.played).toEqual([]);
  });
});

describe('Announcer: only the newest news', () => {
  it('a higher multi kill cuts the lower one that is being said', () => {
    const t = setup();
    t.a.enqueue('double_kill');
    t.advance(0.5);
    t.a.enqueue('triple_kill');
    expect(t.stops()).toBe(1);
    expect(t.played).toEqual(['double_kill', 'triple_kill']);
    t.a.enqueue('time_1min'); // anything else waits
    expect(t.stops()).toBe(1);
  });

  it('an outdated line leaves the queue: lead, frags, streak', () => {
    const t = setup();
    t.a.enqueue('engage');
    t.a.enqueue('lead_taken'); t.a.enqueue('lead_lost');
    t.a.enqueue('frags_3'); t.a.enqueue('frags_2');
    expect(t.a.queued).toEqual(['lead_lost', 'frags_2']);
  });

  it('the countdown is on time or silent', () => {
    const t = setup();
    t.a.enqueue('prepare');
    t.a.enqueue('three');
    t.advance(0.8); t.finish(); t.advance(0.1);
    expect(t.played).toEqual(['prepare']);
  });

  it('the result clears what is still waiting', () => {
    const t = setup();
    t.a.enqueue('engage');
    t.a.enqueue('streak_10'); t.a.enqueue('lead_taken');
    t.a.onEvent({ type: 'matchEnd', winner: 1, draw: false }, 1);
    expect(t.a.queued).toEqual(['victory']);
  });

  it('every clip has a trim between 0 and 4 dB', () => {
    for (const id of ANNOUNCER_LINE_IDS) {
      expect(ANNOUNCER_LINES[id].gainDb, id).toBeGreaterThanOrEqual(0);
      expect(ANNOUNCER_LINES[id].gainDb, id).toBeLessThanOrEqual(4);
    }
  });
});

describe('event mapping', () => {
  const P = 1;
  const map = (e: GameEvent) => announcerLineFor(e, P);
  it('countdown', () => {
    expect([3, 2, 1, 0].map((s) => map({ type: 'countdown', seconds: s }))).toEqual(['three', 'two', 'one', 'engage']);
  });
  it('first blood / multi / spree only for the player', () => {
    expect(map({ type: 'firstBlood', actor: P })).toBe('first_blood');
    expect(map({ type: 'firstBlood', actor: 2 })).toBeNull();
    expect([2, 3, 4, 5, 7].map((count) => map({ type: 'multiKill', actor: P, count }))).toEqual(['double_kill', 'triple_kill', 'quad_kill', 'massacre', 'massacre']);
    expect(map({ type: 'multiKill', actor: 2, count: 2 })).toBeNull();
    expect(map({ type: 'spree', actor: P, count: 10 })).toBe('streak_10');
    expect(map({ type: 'spree', actor: 3, count: 10 })).toBeNull();
  });
  it('frags, time, overtime, end', () => {
    expect(map({ type: 'fragsLeft', frags: 2 })).toBe('frags_2');
    expect(map({ type: 'timeWarning', secondsLeft: 300 })).toBe('time_5min');
    expect(map({ type: 'timeWarning', secondsLeft: 10 })).toBe('time_10s');
    expect(map({ type: 'matchPhase', phase: 'overtime' })).toBe('sudden_death');
    expect(map({ type: 'matchPhase', phase: 'playing' })).toBeNull();
    expect(map({ type: 'matchEnd', winner: P, draw: false })).toBe('victory');
    expect(map({ type: 'matchEnd', winner: 2, draw: false })).toBe('defeat');
    expect(map({ type: 'matchEnd', winner: -1, draw: true })).toBe('draw');
    expect(map({ type: 'jump', actor: P })).toBeNull();
  });
  it('lead changes are relative to the player (stateful in Announcer)', () => {
    const t = setup();
    // bots trading the lead: silent
    t.a.onEvent({ type: 'leadChange', leader: 2, tied: false }, P);
    t.a.onEvent({ type: 'leadChange', leader: 3, tied: false }, P);
    expect(t.played).toEqual([]);
    t.a.onEvent({ type: 'leadChange', leader: P, tied: false }, P);
    expect(t.played).toEqual(['lead_taken']);
    t.advance(0.5); t.finish();
    t.a.onEvent({ type: 'leadChange', leader: 2, tied: false }, P);
    expect(t.played).toEqual(['lead_taken', 'lead_lost']);
  });
  it('a pause reset keeps the lead state; the next countdown clears it', () => {
    const t = setup();
    t.a.onEvent({ type: 'leadChange', leader: P, tied: false }, P);
    t.advance(0.5); t.finish();
    t.a.reset(); // pause
    t.advance(0.5);
    t.a.onEvent({ type: 'leadChange', leader: 2, tied: false }, P);
    expect(t.played).toEqual(['lead_taken', 'lead_lost']);
    t.advance(0.5); t.finish();
    t.a.onEvent({ type: 'leadChange', leader: P, tied: false }, P);
    t.advance(0.5); t.finish();
    t.a.onEvent({ type: 'matchPhase', phase: 'countdown' }, P); // new match
    t.advance(0.5);
    t.a.onEvent({ type: 'leadChange', leader: 2, tied: false }, P);
    expect(t.played).toEqual(['lead_taken', 'lead_lost', 'lead_taken']);
  });
});

describe('clips', () => {
  const files = import.meta.glob('/public/audio/announcer/*.ogg', { query: '?url', import: 'default' });
  it('every line id has an existing ogg and matching file path', () => {
    const names = Object.keys(files).map((p) => p.split('/').pop());
    for (const id of ANNOUNCER_LINE_IDS) {
      expect(names, id).toContain(`${id}.ogg`);
      expect(ANNOUNCER_LINES[id].file).toBe(`audio/announcer/${id}.ogg`);
    }
  });
});

describe('languages', () => {
  it('subtitles follow the language of the voice', () => {
    let language: Language = 'de', now = 0;
    const shown: string[] = [];
    const a = new Announcer({ play: (_id, end) => end(), stop: () => {} }, { clock: () => now, language: () => language, onSubtitle: (s) => shown.push(s) });
    a.enqueue('victory');
    language = 'pl';
    now = 10;
    a.enqueue('victory');
    expect(shown).toEqual([announcerVoice('de', 'victory').text, announcerVoice('pl', 'victory').text]);
  });

  it('a change of language loads the other clips once, and only those are played', async () => {
    const urls: string[] = [];
    const node = { connect: () => {}, disconnect: () => {}, gain: { value: 1 } };
    const ctx = {
      currentTime: 0, createGain: () => node, decodeAudioData: () => Promise.resolve({} as AudioBuffer),
      createBufferSource: () => ({ ...node, buffer: null, onended: null, start: () => {}, stop: () => {} }),
    } as unknown as AudioContext;
    const fetchFn = (url: string): Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }> => {
      urls.push(url);
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)) });
    };
    const p = new WebAudioAnnouncerPlayer(ctx, node as unknown as AudioNode, { baseUrl: '/', fetchFn, speech: null, language: 'de' });
    await p.preload();
    expect(urls).toHaveLength(ANNOUNCER_LINE_IDS.length);
    expect(urls.every((u) => u.startsWith('/audio/announcer/de/'))).toBe(true);
    urls.length = 0;
    p.setLanguage('de');
    expect(urls).toEqual([]);
    p.setLanguage('pl');
    p.play('victory', () => {});
    await p.preload();
    expect(urls).toHaveLength(ANNOUNCER_LINE_IDS.length);
    expect(urls).toContain('/audio/announcer/pl/victory.ogg');
  });
});
