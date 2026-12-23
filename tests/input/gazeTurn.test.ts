import { describe, expect, it } from 'vitest';
import { Euler, Quaternion } from 'three';
import { GAZE_TURN_FULL, GAZE_TURN_STOP, GazeTurnState, gazeTurnRate, handHeadingYaw } from '../../src/input/gazeTurn';

const DEG = Math.PI / 180;
const MAX = 120 * DEG;
const DT = 1 / 72;

/** Runs `seconds` with fixed poses and returns the summed turn (rad). */
function run(s: GazeTurnState, seconds: number, head: number | null, hand: number | null, forward: number, dt = DT): number {
  let sum = 0;
  for (let i = 0; i < Math.round(seconds / dt); i++) sum += s.update(head, hand, forward, MAX, dt);
  return sum;
}

/** Straight look, controller held `hold` rad off the body: the usual start of a match. */
function settled(hold = 0): GazeTurnState {
  const s = new GazeTurnState();
  run(s, 1, 0, hold, 0);
  return s;
}

describe('gazeTurnRate', () => {
  it('is zero when looking ahead, grows with the angle and is capped at the maximum', () => {
    expect(gazeTurnRate(GAZE_TURN_STOP * 0.99, 1, MAX)).toBe(0);
    const a = gazeTurnRate(30 * DEG, 1, MAX);
    const b = gazeTurnRate(45 * DEG, 1, MAX);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(gazeTurnRate(GAZE_TURN_FULL, 1, MAX)).toBeCloseTo(MAX);
    expect(gazeTurnRate(150 * DEG, 1, MAX)).toBeCloseTo(MAX);
  });

  it('turns towards the gaze on both sides', () => {
    expect(gazeTurnRate(-40 * DEG, 1, MAX)).toBeCloseTo(-gazeTurnRate(40 * DEG, 1, MAX));
  });

  it('needs a forward push: scales with it, nothing for standing still, strafing or walking back', () => {
    expect(gazeTurnRate(50 * DEG, 0.5, MAX)).toBeCloseTo(gazeTurnRate(50 * DEG, 1, MAX) / 2);
    expect(gazeTurnRate(50 * DEG, 0, MAX)).toBe(0);
    expect(gazeTurnRate(50 * DEG, -1, MAX)).toBe(0);
  });
});

describe('handHeadingYaw', () => {
  it('keeps the heading for any controller pitch, also hanging down past the vertical or pointing up', () => {
    for (const pitch of [-110, -90, -60, 0, 45, 90]) {
      const q = new Quaternion().setFromEuler(new Euler(pitch * DEG, 0.7, 0, 'YXZ'));
      expect(handHeadingYaw(q), `pitch ${pitch}`).toBeCloseTo(0.7, 5);
    }
  });

  it('ignores roll of a level controller', () => {
    const q = new Quaternion().setFromEuler(new Euler(0, -0.4, 50 * DEG, 'YXZ'));
    expect(handHeadingYaw(q)).toBeCloseTo(-0.4, 5);
  });
});

describe('GazeTurnState', () => {
  it('turning only the head while running forward turns the player to that side', () => {
    expect(run(settled(), 1, 50 * DEG, 0, 1)).toBeGreaterThan(40 * DEG);
    expect(run(settled(), 1, -50 * DEG, 0, 1)).toBeLessThan(-40 * DEG);
  });

  it('turning the whole body (head and controller together) adds no turn', () => {
    expect(run(settled(), 3, 90 * DEG, 90 * DEG, 1)).toBe(0);
    expect(run(settled(), 3, Math.PI, Math.PI, 1)).toBe(0);
  });

  it('stops when the controller catches up with a head that led the body turn', () => {
    const s = settled();
    run(s, 0.3, 80 * DEG, 0, 1);
    run(s, 1, 80 * DEG, 80 * DEG, 1);
    expect(run(s, 2, 80 * DEG, 80 * DEG, 1)).toBeCloseTo(0, 4);
  });

  it('a controller held at an angle does not turn a player who looks straight ahead', () => {
    expect(run(settled(-35 * DEG), 10, 0, -35 * DEG, 1)).toBe(0);
  });

  it('learns a new resting angle of the controller instead of turning forever', () => {
    const s = settled();
    run(s, 40, 0, -40 * DEG, 1);
    expect(run(s, 5, 0, -40 * DEG, 1)).toBeCloseTo(0, 3);
  });

  it('keeps turning through a long curve and does not turn back afterwards', () => {
    const s = settled();
    run(s, 3, 50 * DEG, 0, 1);
    expect(run(s, 1, 50 * DEG, 0, 1)).toBeGreaterThan(30 * DEG);
    run(s, 1, 0, 0, 1); // ease out
    expect(run(s, 3, 0, 0, 1)).toBeCloseTo(0, 3);
  });

  it('running towards a target seen aside brings the neck back to the middle, on every one of several turns', () => {
    const s = settled();
    let rig = 0;
    for (let turn = 1; turn <= 4; turn++) {
      const target = turn * 90 * DEG; // world yaw the player keeps looking at
      let head = target - rig;
      expect(head).toBeGreaterThan(75 * DEG);
      for (let i = 0; i < 4 / DT; i++) {
        head = target - rig; // the head stays on the target while the rig turns under it
        rig += s.update(head, 0, 1, MAX, DT);
      }
      expect(Math.abs(head), `turn ${turn}`).toBeLessThan(10 * DEG);
    }
  });

  it('a look aside below the threshold never starts a turn, one just above it does', () => {
    expect(run(settled(), 5, 14 * DEG, 0, 1)).toBe(0);
    expect(run(settled(), 0.5, 17 * DEG, 0, 1)).toBeGreaterThan(5 * DEG);
  });

  it('starts softly and eases out when the stick is released', () => {
    const s = settled();
    const first = s.update(60 * DEG, 0, 1, MAX, DT);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(MAX * DT * 0.3);
    run(s, 1, 60 * DEG, 0, 1);
    run(s, 1, 60 * DEG, 0, 0);
    expect(s.update(60 * DEG, 0, 0, MAX, DT)).toBe(0);
  });

  it('does not depend on the frame rate', () => {
    const a = run(settled(), 2, 50 * DEG, 0, 1, 1 / 72);
    const b = run(settled(), 2, 50 * DEG, 0, 1, 1 / 90);
    expect(Math.abs(a - b)).toBeLessThan(1 * DEG);
  });

  it('works across the ±180° seam', () => {
    const s = new GazeTurnState();
    run(s, 1, 175 * DEG, 175 * DEG, 0);
    expect(run(s, 1, -135 * DEG, 175 * DEG, 1)).toBeGreaterThan(40 * DEG);
  });

  it('a lost head or controller pose eases out and never starts a turn', () => {
    const s = settled();
    expect(run(s, 1, 60 * DEG, null, 1)).toBe(0);
    expect(run(s, 1, null, 0, 1)).toBe(0);
    expect(run(new GazeTurnState(), 1, 60 * DEG, null, 1)).toBe(0);
  });
});
