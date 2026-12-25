// The campaign without its fights: progress, radio, messages, the texts themselves and the model of the Core.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANGUAGES, type Language } from '../../src/config/language';
import { CHAPTERS, CORE_RADIUS, LAST_CHAPTER } from '../../src/config/campaign';
import { addChapter, chapterDone, chapterEntry, chapterReached, chaptersDone, loadCampaign, saveCampaign, CAMPAIGN_KEY, type CampaignBook } from '../../src/config/campaignRecords';
import { RADIO_IDS, RADIO_LINES, radioFile, radioLine, radioOf, radioText, type RadioCue, type RadioId } from '../../src/config/radio';
import { EventBus } from '../../src/core/events';
import { CampaignRadio, readingTime } from '../../src/app/CampaignRadio';
import { setLanguage } from '../../src/i18n/i18n';
import { STORY } from '../../src/i18n/story';
import { anchorGeometry, lightGeometry, petalGeometry, PETALS, ringGeometry, shieldGeometry } from '../../src/render/coreArmor';
import type { GameEvent } from '../../src/sim/events';
import { campaignMessage } from '../../src/ui/Announcements';
import { CampaignResults } from '../../src/ui/CampaignResults';
import { hasGlyphs } from '../../src/ui/hud/type';
import { radioLines } from '../../src/ui/RadioPanel';
import { documentStub } from '../ui/canvasStub';

const CLIPS = Object.keys(import.meta.glob('../../public/audio/radio/**/*.ogg')).map((k) => k.replace('../../public/', ''));
afterEach(() => setLanguage('en'));

describe('progress', () => {
  const won = (book: CampaignBook, chapter: number, d: 'easy' | 'medium' | 'hard' = 'medium', seconds = 200, lives = 3): ReturnType<typeof addChapter> => addChapter(book, chapter, d, { seconds, lives });

  it('a won chapter opens the next one, on whatever difficulty', () => {
    let book: CampaignBook = {};
    expect(chapterReached(book)).toBe(1);
    book = won(book, 1, 'easy').book;
    expect(chapterReached(book)).toBe(2);
    book = won(book, 2, 'hard').book;
    expect([chapterReached(book), chaptersDone(book), chapterDone(book, 1), chapterDone(book, 2), chapterDone(book, 3)]).toEqual([3, 2, 'easy', 'hard', null]);
    for (let c = 3; c <= LAST_CHAPTER; c++) book = won(book, c).book;
    expect([chapterReached(book), chaptersDone(book)]).toEqual([LAST_CHAPTER, LAST_CHAPTER]);
  });

  it('keeps the best time and the most lives, and says what was beaten', () => {
    const first = won({}, 1);
    expect(first.news).toEqual([]);
    const worse = won(first.book, 1, 'medium', 250, 2);
    expect(worse.news).toEqual([]);
    expect(worse.entry).toEqual({ wins: 2, bestSeconds: 200, mostLives: 3 });
    const better = won(worse.book, 1, 'medium', 180.9, 5);
    expect(better.news).toEqual(['time', 'lives']);
    expect(better.entry).toEqual({ wins: 3, bestSeconds: 180, mostLives: 5 }); // the clock on screen shows full seconds as well
    expect(chapterEntry(better.book, 1, 'hard')).toBeNull();
  });

  it('survives storage, and broken data is dropped', () => {
    const data = new Map<string, string>(), store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const { book } = won({}, 1);
    saveCampaign(book, store);
    expect(loadCampaign(store)).toEqual(book);
    for (const bad of ['', '{', '[]', '7', 'null', '{"1:medium":5}', '{"99:medium":{"wins":1,"bestSeconds":2,"mostLives":3}}', '{"1:medium":{"wins":"x"}}']) {
      data.set(CAMPAIGN_KEY, bad);
      expect(chapterReached(loadCampaign(store)), bad).toBe(1);
    }
  });
});

describe.each(LANGUAGES)('texts, %s', (l: Language) => {
  it('every chapter has its story, and the typeface can write all of it', () => {
    expect(STORY[l].chapters).toHaveLength(CHAPTERS.length);
    for (const text of [...STORY[l].chapters.flatMap((c, i) => [c.title, ...c.briefing, c.goal, ...(i + 1 < LAST_CHAPTER ? [c.after] : [])]), ...STORY[l].epilogue]) {
      expect(text.length).toBeGreaterThan(2);
      expect(hasGlyphs(text), text).toBe(true);
    }
  });

  it('every radio line fits its panel and has a voice', () => {
    for (const id of RADIO_IDS) {
      const text = radioText(id, l);
      expect(hasGlyphs(text), text).toBe(true);
      expect(radioLines(text).length, text).toBeLessThanOrEqual(2);
      expect(CLIPS).toContain(radioFile(id, l));
    }
  });
});

describe('radio', () => {
  it('every chapter has something to say at its start and its end', () => {
    for (let c = 1; c <= LAST_CHAPTER; c++) for (const cue of ['start', 'won'] as const) expect(radioLine(c, cue), `${c} ${cue}`).not.toBeNull();
    for (let c = 1; c < LAST_CHAPTER; c++) for (const cue of ['half', 'commander'] as const) expect(radioLine(c, cue), `${c} ${cue}`).not.toBeNull();
    for (const cue of ['open', 'closed_2', 'closed_3'] as RadioCue[]) {
      expect(radioLine(LAST_CHAPTER, cue)).not.toBeNull();
      expect(radioLine(1, cue)).toBeNull();
    }
    expect(radioOf(2)).toEqual(expect.arrayContaining(['c2_start', 'lost']));
    expect(radioOf(2).some((id) => id.startsWith('c1_'))).toBe(false);
  });

  const setup = (chapter = 1): { bus: EventBus<GameEvent>; radio: CampaignRadio; said: string[]; played: RadioId[]; stop: ReturnType<typeof vi.fn>; state: { busy: boolean }; run: (s: number) => void } => {
    const bus = new EventBus<GameEvent>(), said: string[] = [], played: RadioId[] = [], stop = vi.fn(), state = { busy: false };
    const radio = new CampaignRadio(bus, chapter, {
      voice: () => ({ play: (id) => { played.push(id); return 3; }, stop }), text: { say: (_who, text) => said.push(text), clear: () => {} }, language: () => 'en', busy: () => state.busy,
    });
    return { bus, radio, said, played, stop, state, run: (s) => { for (let i = 0; i < s * 60; i++) radio.update(1 / 60); } };
  };
  const part = (p: 'start' | 'half' | 'commander' | 'won' | 'lost'): GameEvent => ({ type: 'chapter', part: p } as GameEvent);

  it('waits for the announcer, then shows and speaks the line once', () => {
    const f = setup();
    f.state.busy = true;
    f.bus.emit(part('start'));
    f.run(2);
    expect(f.played).toEqual([]);
    f.state.busy = false;
    f.run(1);
    expect(f.played).toEqual(['c1_start']);
    expect(f.said).toEqual([RADIO_LINES.c1_start.en]);
    f.run(20);
    expect(f.played).toHaveLength(1);
    expect(f.radio.current).toBeNull();
  });

  it('drops news that waited too long, and cuts in when it matters', () => {
    const f = setup();
    f.state.busy = true;
    f.bus.emit(part('half'));
    f.run(9);
    f.state.busy = false;
    f.run(2);
    expect(f.played).toEqual([]);
    f.bus.emit(part('half'));
    f.run(1);
    f.bus.emit(part('commander'));
    f.run(1.5);
    expect(f.played).toEqual(['c1_half', 'c1_commander']);
    expect(f.stop).toHaveBeenCalled();
  });

  it('is quiet once the match is gone', () => {
    const f = setup();
    f.radio.dispose();
    f.bus.emit(part('start'));
    f.run(3);
    expect(f.played).toEqual([]);
  });

  it('leaves time to read', () => {
    for (const l of LANGUAGES) for (const id of RADIO_IDS) expect(readingTime(radioText(id, l))).toBeGreaterThan(radioText(id, l).split(' ').length / 5);
  });
});

describe('results', () => {
  it('NEXT CHAPTER shows the briefing first, and a double click does not skip it', () => {
    vi.stubGlobal('document', documentStub);
    const end = new CampaignResults(null), next = vi.fn();
    end.onNext = next;
    end.setChapter({ chapter: 1, difficulty: 'easy', won: true, seconds: 9, lives: 3, kills: 9, accuracy: 9, left: 0, core: false, news: [], best: null });
    end.onClick('next');
    end.onClick('next');
    expect(next).not.toHaveBeenCalled();
    end.tick(1);
    end.onClick('next');
    expect(next).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe('messages', () => {
  const run = { chapter: LAST_CHAPTER, orbs: 5 };
  it('the campaign speaks its own words, robots fall as everywhere', () => {
    expect(campaignMessage({ type: 'matchEnd', winner: 0 }, run)!.text).toBe('THE CORE IS SILENT');
    expect(campaignMessage({ type: 'matchEnd', winner: 0 }, { ...run, chapter: 1 })!.text).toBe('SECTOR CLEAR');
    expect(campaignMessage({ type: 'matchEnd', winner: -1 }, run)!.text).toBe('MISSION FAILED');
    expect(campaignMessage({ type: 'core', part: 'closed', stage: 0 }, run)).toBeNull();
    expect(campaignMessage({ type: 'kill', victim: 6 }, run)).toBeNull();
    expect(campaignMessage({ type: 'kill', victim: 2 }, run)).toBeUndefined();
  });
});

describe('the model of the Core', () => {
  const parts = { petal: petalGeometry(), ring: ringGeometry(), anchor: anchorGeometry(), light: lightGeometry(), shield: shieldGeometry() };
  const triangles = (g: (typeof parts)['petal']): number => (g.index?.count ?? g.attributes.position!.count) / 3;

  it('is sound geometry', () => {
    for (const [name, g] of Object.entries(parts)) {
      for (const a of Object.values(g.attributes)) expect((a.array as Float32Array).every(Number.isFinite), name).toBe(true);
      expect(triangles(g), name).toBeGreaterThan(20);
    }
  });

  it('costs less than five robots', () => {
    const all = triangles(parts.petal) * PETALS * 2 + triangles(parts.ring) * 2 + triangles(parts.anchor) * 3 + triangles(parts.light) * 5 + triangles(parts.shield);
    expect(all).toBeLessThanOrEqual(5 * 1500);
  });

  it('stands where it is hit: the closed shell fills the ball that shots meet', () => {
    parts.petal.computeBoundingSphere();
    const p = parts.petal.attributes.position!;
    let far = 0;
    for (let i = 0; i < p.count; i++) far = Math.max(far, Math.hypot(p.getX(i), p.getY(i), p.getZ(i)));
    expect(far).toBeGreaterThan(CORE_RADIUS * 0.9);
    expect(far).toBeLessThan(CORE_RADIUS * 1.35);
  });
});
