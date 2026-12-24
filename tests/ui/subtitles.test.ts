// Subtitles (T5.3): every announcer line is either shown by an on-screen announcement or becomes a subtitle when the
// setting is on; nothing is subtitled twice, and the setting off silences only the subtitles.
import { describe, expect, it } from 'vitest';
import { ANNOUNCER_LINES, ANNOUNCER_LINE_IDS, type AnnouncerLineId } from '../../src/config/announcer';
import { announcementFor, SUBTITLE_ONLY, SUBTITLE_SECONDS, subtitleFor } from '../../src/ui/Announcements';

const name = (id: number): string => `bot${id}`;
const P = 0;
/** Representative sim event per announcer line that has on-screen text. */
const ON_SCREEN: Partial<Record<AnnouncerLineId, { type: string; [k: string]: unknown }>> = {
  three: { type: 'countdown', seconds: 3 }, two: { type: 'countdown', seconds: 2 }, one: { type: 'countdown', seconds: 1 },
  engage: { type: 'countdown', seconds: 0 },
  first_blood: { type: 'firstBlood', actor: P },
  double_kill: { type: 'multiKill', actor: P, count: 2 }, triple_kill: { type: 'multiKill', actor: P, count: 3 },
  quad_kill: { type: 'multiKill', actor: P, count: 4 }, massacre: { type: 'multiKill', actor: P, count: 5 },
  streak_5: { type: 'spree', actor: P, count: 5 }, streak_10: { type: 'spree', actor: P, count: 10 }, streak_15: { type: 'spree', actor: P, count: 15 },
  lead_taken: { type: 'leadChange', leader: P, tied: false }, lead_tied: { type: 'leadChange', tied: true }, lead_lost: { type: 'leadChange', leader: 3, tied: false },
  frags_3: { type: 'fragsLeft', frags: 3 }, frags_2: { type: 'fragsLeft', frags: 2 }, frags_1: { type: 'fragsLeft', frags: 1 },
  time_5min: { type: 'timeWarning', secondsLeft: 300 }, time_1min: { type: 'timeWarning', secondsLeft: 60 }, time_10s: { type: 'timeWarning', secondsLeft: 10 },
  sudden_death: { type: 'matchPhase', phase: 'overtime' },
  victory: { type: 'matchEnd', winner: P, draw: false }, defeat: { type: 'matchEnd', winner: 3, draw: false }, draw: { type: 'matchEnd', winner: -1, draw: true },
  wave_new: { type: 'waveStart', wave: 2, kind: 'normal', count: 3 }, wave_special: { type: 'waveStart', wave: 5, kind: 'swarm', count: 9 },
  wave_boss: { type: 'waveStart', wave: 10, kind: 'boss', count: 1 }, wave_clear: { type: 'waveClear', wave: 2, lifeBack: false, lives: 3 },
  life_back: { type: 'waveClear', wave: 5, lifeBack: true, lives: 3 }, last_enemy: { type: 'lastEnemy', actor: 3 },
  last_life: { type: 'lifeLost', lives: 1 }, run_over: { type: 'matchEnd', winner: -1, draw: false },
};

describe('subtitles', () => {
  it('every announcer line has exactly one visible form', () => {
    for (const id of ANNOUNCER_LINE_IDS) {
      const ev = ON_SCREEN[id];
      const onScreen = ev !== undefined && announcementFor(ev, name, P) !== null;
      const subtitled = SUBTITLE_ONLY.has(id);
      expect(onScreen !== subtitled, `${id}: on-screen ${onScreen}, subtitle-only ${subtitled}`).toBe(true);
    }
  });

  it('subtitle-only lines show their text when the setting is on and nothing when it is off', () => {
    for (const id of SUBTITLE_ONLY) {
      const on = subtitleFor(id, ANNOUNCER_LINES[id].text, true)!;
      expect(on.text).toBe(ANNOUNCER_LINES[id].text);
      expect(on.style).toBe('small');
      expect(on.seconds).toBe(SUBTITLE_SECONDS);
      expect(subtitleFor(id, ANNOUNCER_LINES[id].text, false)).toBeNull();
    }
    expect(subtitleFor('victory', 'Victory', true)).toBeNull(); // already on screen as YOU WIN
  });
});
