import { describe, expect, it } from 'vitest';
import { KILLFEED_LIFETIME, KILLFEED_MAX, KillFeedModel, causeGlyph, killPhrase } from '../../src/ui/KillFeed';
import { MAPS } from '../../src/maps/registry';
import { announcementFor, killMessage } from '../../src/ui/Announcements';
import { messageAlpha, MessageLane } from '../../src/ui/hud/messages';
import { accuracyPercent, buildScoreRows, type ScoreActor, type ScoreRow } from '../../src/ui/Scoreboard';
import { resultsBanner } from '../../src/ui/ResultsScreen';

describe('kill feed model', () => {
  it('keeps the last 5 and expires after 6 s', () => {
    const m = new KillFeedModel();
    for (let i = 0; i < 7; i++) m.push(`k${i}`, false, `v${i}`, false, 'pulse', false);
    expect(m.count).toBe(KILLFEED_MAX);
    expect(m.entries[0]!.killer).toBe('k2');
    expect(m.entries[4]!.killer).toBe('k6');
    for (let i = 0; i < 59; i++) m.tick(0.1);
    expect(m.count).toBe(5);
    m.tick(0.2);
    expect(m.count).toBe(0);
    void KILLFEED_LIFETIME;
  });
  it('tick reports no change in the steady middle of the lifetime', () => {
    const m = new KillFeedModel();
    m.push('a', true, 'b', false, 'rail', false);
    m.tick(0.1);
    expect(m.tick(0.5)).toBe(false);
  });
  it('one entry costs only a few redraws over its whole life', () => {
    const m = new KillFeedModel();
    m.push('a', true, 'b', false, 'rail', false);
    m.tick(1 / 72);
    let redraws = 0;
    for (let i = 0; i < 72 * 7; i++) if (m.tick(1 / 72)) redraws++;
    expect(m.count).toBe(0);
    expect(redraws).toBeGreaterThanOrEqual(3); // still a fade, no hard cut
    expect(redraws).toBeLessThanOrEqual(5);
  });
  it('phrasing', () => {
    expect(killPhrase({ cause: 'void', suicide: false })).toBe('fell into the void');
    expect(killPhrase({ cause: 'rocket', suicide: true })).toBe('self-destructed');
    expect(killPhrase({ cause: 'rocket', suicide: false })).toBeNull();
    expect(causeGlyph('rail')).toBe('LANCER');
  });
  it('speaks of lava only in an arena that has some', () => {
    expect(killPhrase({ cause: 'void', suicide: true }, true)).toBe('sank into the lava');
    expect(killPhrase({ cause: 'rocket', suicide: true }, true)).toBe('self-destructed');
    expect([causeGlyph('void'), causeGlyph('void', true)]).toEqual(['VOID', 'LAVA']);
    const kill = { type: 'kill', killer: 1, victim: 0, cause: 'void', suicide: false } as const, name = (): string => 'KERF';
    expect(killMessage(kill, name, 0)!.text).toContain('VOID');
    expect(killMessage(kill, name, 0, true)!.text).toContain('LAVA');
    // Only this one arena sets the field, so all others keep their words, sounds and sparks.
    expect(Object.values(MAPS).filter((m) => m.lava !== undefined).map((m) => m.id)).toEqual(['caldera']);
  });
});

describe('announcements', () => {
  it('maps events', () => {
    const n = (id: number): string => `bot${id}`;
    expect(announcementFor({ type: 'countdown', seconds: 3 }, n, 0)).toEqual({ text: '3', style: 'big', seconds: 0.9 });
    expect(announcementFor({ type: 'countdown', seconds: 0 }, n, 0)!.text).toBe('FIGHT!');
    expect(announcementFor({ type: 'multiKill', actor: 0, count: 2 }, n, 0)!.text).toBe('DOUBLE KILL');
    expect(announcementFor({ type: 'multiKill', actor: 1, count: 2 }, n, 0)).toBeNull();
    expect(announcementFor({ type: 'leadChange', leader: 2, tied: false }, n, 0)!.text).toBe('bot2 TAKES THE LEAD');
    expect(announcementFor({ type: 'fragsLeft', frags: 1 }, n, 0)!.text).toBe('1 FRAG LEFT');
    expect(announcementFor({ type: 'timeWarning', secondsLeft: 60 }, n, 0)!.text).toBe('1 MINUTE REMAINING');
    expect(announcementFor({ type: 'matchEnd', winner: 0, draw: false }, n, 0)!.text).toBe('YOU WIN');
    expect(announcementFor({ type: 'jump' }, n, 0)).toBeNull();
  });
  it('lane lifetime and fade', () => {
    const s = new MessageLane();
    s.push('X', 1);
    expect(s.active).toBe(true);
    let t = 0;
    while (s.active && t < 5) { s.tick(0.05); t += 0.05; }
    expect(t).toBeCloseTo(1, 1);
    expect(messageAlpha(0.5, 1)).toBe(1);
    expect(messageAlpha(0.95, 1)).toBeLessThan(0.2);
  });
});

describe('scoreboard rows', () => {
  const mk = (id: number, kind: string, frags: number, deaths: number, f = 0, h = 0): ScoreActor => ({ id, name: `a${id}`, color: 0, kind, frags, deaths, shotsFired: f, shotsHit: h });
  it('orders like standings, excludes dummies, ties share rank, marks player', () => {
    const out: ScoreRow[] = [];
    const c = { n: 0 };
    const n = buildScoreRows([mk(0, 'player', 5, 2, 10, 4), mk(1, 'bot', 7, 1), mk(2, 'dummy', 99, 0), mk(3, 'bot', 5, 2)], 0, out, c);
    expect(n).toBe(3);
    expect(out.slice(0, 3).map((r) => r.id)).toEqual([1, 0, 3]);
    expect(out.slice(0, 3).map((r) => r.rank)).toEqual([1, 2, 2]);
    expect(out[1]!.isPlayer).toBe(true);
    expect(out[1]!.accuracy).toBe(40);
  });
  it('accuracy clamps', () => {
    expect(accuracyPercent(0, 0)).toBe(0);
    expect(accuracyPercent(4, 9)).toBe(100);
  });
  it('banner', () => {
    expect(resultsBanner('X', true, false)).toBe('VICTORY');
    expect(resultsBanner('X', false, false)).toBe('X WINS');
    expect(resultsBanner('', false, true)).toBe('DRAW');
  });
});
