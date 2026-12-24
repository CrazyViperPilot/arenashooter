import { describe, expect, it } from 'vitest';
import { addMatch, emptyWeaponKills, loadRecords, RECORDS_KEY, saveRecords } from '../../src/config/records';
import {
  addRun, loadSurvivalRecords, runCounts, saveSurvivalRecords, SURVIVAL_RECORDS_KEY, survivalRecordOf, validateSurvivalRecords, type RunResult,
} from '../../src/config/survivalRecords';

const HERE = { mapId: 'spire', difficulty: 'easy', variant: 'classic' } as const;
const run = (o: Partial<RunResult> = {}): RunResult => ({ wave: 8, kills: 30, seconds: 400.7, shots: 200, accuracy: 35, ...o });
const memory = (): { data: Map<string, string>; getItem(k: string): string | null; setItem(k: string, v: string): void } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

describe('survival records', () => {
  it('the first run sets the best values, later only better ones are news', () => {
    const first = addRun({}, HERE, run());
    expect(first.news).toEqual([]);
    expect(first.entry).toEqual({ runs: 1, bestWave: 8, bestKills: 30, bestSeconds: 400, bestAccuracy: 35 });
    expect(addRun(first.book, HERE, run()).news).toEqual([]);
    const next = addRun(first.book, HERE, run({ wave: 9, kills: 29, seconds: 401, accuracy: 20 }));
    expect(next.news).toEqual(['wave', 'seconds']);
    expect(next.entry).toEqual({ runs: 2, bestWave: 9, bestKills: 30, bestSeconds: 401, bestAccuracy: 35 });
    expect(survivalRecordOf(first.book, HERE)!.runs).toBe(1); // the old book stays as it was
  });

  it('a few lucky shots are no hit rate', () => {
    expect(addRun({}, HERE, run({ shots: 3, accuracy: 100 })).entry.bestAccuracy).toBe(0);
  });

  it('keeps arenas, difficulties and variants apart', () => {
    const { book } = addRun({}, HERE, run());
    expect(survivalRecordOf(book, { ...HERE, mapId: 'temple' })).toBeNull();
    expect(survivalRecordOf(book, { ...HERE, difficulty: 'hard' })).toBeNull();
    expect(survivalRecordOf(book, { ...HERE, variant: 'lowGravity' })).toBeNull();
  });

  it('lives beside the deathmatch records and leaves them untouched', () => {
    const store = memory();
    saveRecords(addMatch({}, HERE, { won: true, frags: 15, shots: 100, accuracy: 30, spree: 4, seconds: 300, weaponKills: emptyWeaponKills() }).book, store);
    const before = store.data.get(RECORDS_KEY);
    expect(loadSurvivalRecords(store)).toEqual({});
    const { book } = addRun({}, HERE, run());
    saveSurvivalRecords(book, store);
    expect(SURVIVAL_RECORDS_KEY).not.toBe(RECORDS_KEY);
    expect(store.data.get(RECORDS_KEY)).toBe(before);
    expect(loadSurvivalRecords(store)).toEqual(book);
    expect(Object.keys(loadRecords(store))).toHaveLength(1);
  });

  it('drops broken and foreign data instead of throwing', () => {
    for (const raw of [null, 3, 'x', [], { nonsense: {} }]) expect(validateSurvivalRecords(raw)).toEqual({});
    const { book } = addRun({}, HERE, run()), key = Object.keys(book)[0]!;
    expect(validateSurvivalRecords({ [key]: { runs: 2, bestWave: -4, bestKills: 'a', bestSeconds: NaN, bestAccuracy: 900 } }))
      .toEqual({ [key]: { runs: 2, bestWave: 0, bestKills: 0, bestSeconds: 0, bestAccuracy: 100 } });
    const store = memory();
    store.setItem(SURVIVAL_RECORDS_KEY, '{broken');
    expect(loadSurvivalRecords(store)).toEqual({});
  });

  it('counts runs with the lives of the difficulty or fewer', () => {
    expect(runCounts({ lives: 0, difficulty: 'hard' })).toBe(true);
    expect(runCounts({ lives: 1, difficulty: 'hard' })).toBe(true);
    expect(runCounts({ lives: 5, difficulty: 'hard' })).toBe(false);
    expect(runCounts({ lives: 5, difficulty: 'medium' })).toBe(true);
  });
});
