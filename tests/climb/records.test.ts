// Best times, medals and the recorded way of the best run.
import { describe, expect, it } from 'vitest';
import { MEDAL_TIMES, MEDALS, medalOf } from '../../src/config/climb';
import { addClimb, CLIMB_RECORDS_KEY, climbRecordOf, loadClimbRecords, saveClimbRecords, validateClimbRecords, type ClimbResult } from '../../src/config/climbRecords';
import { GHOST_HZ, GhostRecorder, GhostTrack, type GhostPose } from '../../src/config/ghost';
import { MOVE_SPEED_IDS } from '../../src/core/types';

const pose = (): GhostPose => ({ x: 0, y: 0, z: 0, yaw: 0, shown: false });
function recorded(seconds: number): GhostRecorder {
  const g = new GhostRecorder();
  for (let i = 0; i <= seconds * 60; i++) g.add(i / 60, i / 60, -61.5 + i / 30, -i / 120, 3 + i / 200);
  return g;
}
const run = (over: Partial<ClimbResult> = {}): ClimbResult => ({ time: 100, falls: 2, targets: 5, splits: [0, 10.004, -1], ghost: recorded(4).pack(), ...over });

describe('ghost', () => {
  it('comes back where it was recorded, also between two samples', () => {
    const track = GhostTrack.unpack(recorded(20).pack())!, p = pose();
    expect(track.samples).toBe(20 * GHOST_HZ + 1);
    for (const at of [0, 0.1, 3.33, 12.05, 19.9]) {
      track.at(at, p);
      expect(p.shown).toBe(true);
      expect(p.x).toBeCloseTo(at, 1);
      expect(p.y).toBeCloseTo(-61.5 + at * 2, 1);
      expect(p.z).toBeCloseTo(-at / 2, 1);
      expect(Math.cos(p.yaw - (3 + at * 0.3))).toBeGreaterThan(0.999);
    }
    track.at(25, p);
    expect(p.shown).toBe(false);
  });

  it('is not seen while a fall takes it back', () => {
    const g = new GhostRecorder();
    for (let i = 0; i < 10; i++) g.add(i / GHOST_HZ, 0, i < 5 ? 40 : 20, 0, 0);
    const track = GhostTrack.unpack(g.pack())!, p = pose();
    track.at(4.5 / GHOST_HZ, p);
    expect(p.shown).toBe(false);
    track.at(6 / GHOST_HZ, p);
    expect(p.shown).toBe(true);
  });

  it('a run over ten minutes is not kept, one of three minutes fits into a few kilobytes', () => {
    expect(recorded(605).pack()).toBe('');
    expect(recorded(180).pack().length).toBeLessThan(9000);
  });

  it('refuses what is no recording', () => {
    for (const bad of [null, 5, '', 'abc', '%%%%%%%%%%%%', btoa('123456789'), 'A'.repeat(100000)]) expect(GhostTrack.unpack(bad)).toBeNull();
  });
});

describe('records', () => {
  it('the first run sets everything without a record, later ones keep the best of each value', () => {
    const a = addClimb({}, 'standard', run());
    expect(a.news).toEqual([]);
    expect(a.entry).toMatchObject({ runs: 1, bestTime: 100, fewestFalls: 2, mostTargets: 5, splits: [0, 10, -1] });
    const slower = addClimb(a.book, 'standard', run({ time: 120, falls: 0, targets: 3, splits: [0, 5], ghost: 'x' }));
    expect(slower.news).toEqual(['falls']);
    expect(slower.entry).toEqual({ ...a.entry, runs: 2, fewestFalls: 0 }); // times and ghost stay those of the best run
    const faster = addClimb(slower.book, 'standard', run({ time: 80, falls: 4, targets: 9, splits: [0, 7] }));
    expect(faster.news).toEqual(['time', 'targets']);
    expect(faster.entry).toMatchObject({ runs: 3, bestTime: 80, fewestFalls: 0, mostTargets: 9, splits: [0, 7] });
    expect(climbRecordOf(faster.book, 'fast')).toBeNull();
  });

  it('runs with and without enemies are kept apart, and what was stored before there were enemies stays a run without', () => {
    const old = validateClimbRecords({ standard: { runs: 3, bestTime: 90, fewestFalls: 1, mostTargets: 4 } });
    expect(climbRecordOf(old, 'standard')).toMatchObject({ bestTime: 90 });
    expect(climbRecordOf(old, 'standard', true)).toBeNull();
    const both = addClimb(old, 'standard', run({ time: 140 }), true);
    expect(both.news).toEqual([]);
    expect(climbRecordOf(both.book, 'standard', true)).toMatchObject({ runs: 1, bestTime: 140 });
    expect(climbRecordOf(both.book, 'standard')).toEqual(climbRecordOf(old, 'standard'));
    expect(validateClimbRecords(JSON.parse(JSON.stringify(both.book)))).toEqual(both.book);
  });

  it('survives the storage, and broken data is dropped', () => {
    const data = new Map<string, string>(), store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const { book } = addClimb({}, 'fast', run());
    saveClimbRecords(book, store as never);
    expect(loadClimbRecords(store as never)).toEqual(book);
    data.set(CLIMB_RECORDS_KEY, '{oops');
    expect(loadClimbRecords(store as never)).toEqual({});
    for (const bad of [null, [], 'x', { standard: 3 }, { standard: { runs: 0, bestTime: 5 } }, { standard: { runs: 2 } }, { sprint: book.fast }]) expect(validateClimbRecords(bad)).toEqual({});
    expect(validateClimbRecords({ standard: { runs: 2, bestTime: 9, splits: [1, 'x'], ghost: '!' } }).standard).toMatchObject({ splits: [], ghost: '' });
  });
});

it('medals: gold is the hardest, every speed has its own times', () => {
  for (const s of MOVE_SPEED_IDS) {
    const [g, si, b] = MEDALS.map((m) => MEDAL_TIMES[s][m]) as [number, number, number];
    expect(g).toBeLessThan(si);
    expect(si).toBeLessThan(b);
    expect([g, si, b, b + 1].map((v) => medalOf(s, v))).toEqual(['gold', 'silver', 'bronze', null]);
  }
  expect(MEDAL_TIMES.fast.gold).toBeLessThan(MEDAL_TIMES.comfort.gold);
});
