import { describe, expect, it } from 'vitest';
import {
  addMatch, emptyWeaponKills, favouriteWeapon, loadRecords, pace, recordOf, RECORDS_KEY, saveRecords, totalWins, validateRecords,
  type MatchResult, type RecordScope,
} from '../../src/config/records';

const HERE: RecordScope = { mapId: 'spire', difficulty: 'easy', variant: 'classic' };
const match = (o: Partial<MatchResult> = {}): MatchResult => ({
  won: true, frags: 15, shots: 100, accuracy: 30, spree: 4, seconds: 300, weaponKills: { ...emptyWeaponKills(), rail: 3, rocket: 5 }, ...o,
});

describe('records', () => {
  it('the first match sets the best values without calling them records', () => {
    const { entry, news, book } = addMatch({}, HERE, match());
    expect(news).toEqual([]);
    expect(entry).toMatchObject({ matches: 1, wins: 1, bestSpree: 4, bestAccuracy: 30, bestPace: 3 });
    expect(recordOf(book, HERE)).toEqual(entry);
  });

  it('only a better value is a record, and worse ones change nothing', () => {
    const first = addMatch({}, HERE, match()).book;
    const equal = addMatch(first, HERE, match());
    expect(equal.news).toEqual([]);
    const better = addMatch(first, HERE, match({ won: false, spree: 6, accuracy: 20 }));
    expect(better.news).toEqual(['spree']);
    expect(better.entry).toMatchObject({ matches: 2, wins: 1, bestSpree: 6, bestAccuracy: 30 });
    expect(better.entry.weaponKills).toMatchObject({ rail: 6, rocket: 10, pulse: 0 });
    expect(recordOf(first, HERE)!.matches).toBe(1); // the old book stays as it was
  });

  it('a lucky shot or a match of a few seconds is no record', () => {
    const first = addMatch({}, HERE, match()).book;
    expect(addMatch(first, HERE, match({ shots: 3, accuracy: 100 })).news).toEqual([]);
    expect(addMatch(first, HERE, match({ frags: 5, seconds: 20 })).news).toEqual([]);
    expect(pace(15, 300)).toBe(3);
    expect(pace(-2, 300)).toBe(0);
  });

  it('arena, difficulty and variant each have their own values', () => {
    let book = addMatch({}, HERE, match()).book;
    for (const other of [{ mapId: 'temple' }, { difficulty: 'hard' }, { variant: 'oneHit' }] as const) {
      expect(recordOf(book, { ...HERE, ...other })).toBeNull();
      book = addMatch(book, { ...HERE, ...other }, match()).book;
    }
    expect(Object.keys(book)).toHaveLength(4);
    expect(totalWins(book)).toBe(4);
  });

  it('favourite weapon: the one with the most frags', () => {
    expect(favouriteWeapon(addMatch({}, HERE, match()).entry)).toBe('rocket');
    expect(favouriteWeapon(addMatch({}, HERE, match({ weaponKills: emptyWeaponKills() })).entry)).toBeNull();
  });

  it('survives the storage, and damaged data does no harm', () => {
    const data = new Map<string, string>(), store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const { book } = addMatch({}, HERE, match());
    saveRecords(book, store);
    expect(loadRecords(store)).toEqual(book);
    data.set(RECORDS_KEY, '{broken');
    expect(loadRecords(store)).toEqual({});
    expect(loadRecords(null)).toEqual({});
    for (const bad of [null, 5, [], 'x', { 'spire/easy/classic': 7 }, { 'nowhere/easy/classic': { matches: 3 } }]) expect(validateRecords(bad)).toEqual({});
    const odd = validateRecords({ 'spire/easy/classic': { matches: 2, wins: 9, bestSpree: -1, bestAccuracy: 400, bestPace: NaN, weaponKills: { rail: 'x' } } });
    expect(recordOf(odd, HERE)).toEqual({ matches: 2, wins: 2, bestSpree: 0, bestAccuracy: 100, bestPace: 0, weaponKills: emptyWeaponKills() });
  });
});
