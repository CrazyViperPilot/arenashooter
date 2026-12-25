// HUD package (docs/hud-redesign): design tokens, typeface, layout, state logic, message lanes, scoreboard texts.
import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../../src/config/weapons';
import { BOT_ROSTER } from '../../src/config/botNames';
import { MAPS } from '../../src/maps/registry';
import { WEAPON_ORDER } from '../../src/core/types';
import { copyGunPlate, createGunPlateState, gunPlateEqual } from '../../src/ui/hud/gunPlate';
import { clockLook, gapIcon, MatchState } from '../../src/ui/hud/header';
import { createLayout, DESIGN_HEIGHT, HUD_SIZES, layoutDesktop, overlaps, placeBoard, placeRect, type HudPanelId } from '../../src/ui/hud/layout';
import { MAX_WAIT, messageAlpha, MessageLane, messageMeta, MIN_SHOW, QUEUE_SIZE } from '../../src/ui/hud/messages';
import { actionStep, ammoState, createRack, createStanding, DELTA_SECONDS, gapText, isCritical, ordinal, overhealOf, Pulse, readClock, readRack, readStanding, ValueReaction, type ClockState } from '../../src/ui/hud/model';
import { contrastRatio, createHudStyle, HUD_COLORS, luminance, weaponTint } from '../../src/ui/hud/tokens';
import { fitText, hasGlyphs, textWidth } from '../../src/ui/hud/type';
import { VitalsState } from '../../src/ui/hud/vitals';
import { SWITCH_SECONDS, WeaponState } from '../../src/ui/hud/weapon';
import { announcementFor } from '../../src/ui/Announcements';
import { outcomeOf, resultsFrame, RESULTS_TABLE_TOP } from '../../src/ui/ResultsScreen';
import { MENU } from '../../src/ui/menu/kit';
import { rankLabel, rowHeight, SCORE_SIZE, standingLine, type ScoreRow } from '../../src/ui/Scoreboard';

describe('design tokens', () => {
  it('text and state colours keep WCAG contrast on dark plates, dark ink on filled plates', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    const { plate, ink, inkDim, inkDark, track: _track, ...states } = HUD_COLORS;
    expect(contrastRatio(ink, plate)).toBeGreaterThan(15);
    expect(contrastRatio(inkDim, plate)).toBeGreaterThan(7);
    for (const [name, c] of Object.entries(states)) expect(contrastRatio(c, plate), name).toBeGreaterThan(6.5);
    for (const c of [states.danger, states.warn, states.self]) expect(contrastRatio(inkDark, c), c).toBeGreaterThan(6.5);
    for (const id of WEAPON_ORDER) {
      const tint = weaponTint(WEAPONS[id].color);
      expect(contrastRatio(tint, plate), id).toBeGreaterThan(4.5);
      expect(contrastRatio(inkDark, tint), id).toBeGreaterThan(4.5);
    }
  });

  it('warn and danger differ in brightness, not only in hue (colour vision deficiency)', () => {
    expect(luminance(HUD_COLORS.warn) / luminance(HUD_COLORS.danger)).toBeGreaterThan(1.6);
    expect(luminance(HUD_COLORS.health) / luminance(HUD_COLORS.danger)).toBeGreaterThan(2);
  });

  it('high contrast makes plates denser and outlines stronger', () => {
    const a = createHudStyle(), b = createHudStyle('high', true);
    expect(b.plateAlpha).toBeGreaterThan(a.plateAlpha);
    expect(b.outline).toBeGreaterThan(a.outline);
    expect([a.reducedMotion, b.reducedMotion]).toEqual([false, true]);
  });
});

describe('typeface', () => {
  it('has glyphs for every text of the HUD', () => {
    expect(hasGlyphs('ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789 abcdefghijklmnopqrstuvwxyz')).toBe(true);
    expect(hasGlyphs('+/-:%=.,()!')).toBe(true);
    for (const id of WEAPON_ORDER) expect(hasGlyphs(WEAPONS[id].name), id).toBe(true);
    for (const { name } of BOT_ROSTER) expect(hasGlyphs(name), name).toBe(true);
    for (const m of Object.values(MAPS)) expect(hasGlyphs(m.name), m.id).toBe(true);
    expect(hasGlyphs('日')).toBe(false); // drawn with the fallback font
  });

  it('digits are tabular, so running numbers never jitter', () => {
    const w = textWidth('0', 100);
    for (const d of '123456789') expect(textWidth(d, 100), d).toBe(w);
    expect(textWidth('', 100)).toBe(0);
  });

  it('shortens long names to the available width', () => {
    expect(fitText('KERF', 20, 1000)).toBe('KERF');
    const s = fitText('WANDERING-EXCAVATOR-UNIT-0451', 20, 200);
    expect(s.endsWith('..')).toBe(true);
    expect(textWidth(s, 20)).toBeLessThanOrEqual(200);
    expect(fitText('ABC', 20, 1)).toBe('..');
  });
});

describe('desktop layout', () => {
  const SCREENS: [string, number][] = [['4:3', 4 / 3], ['16:10', 1.6], ['16:9', 16 / 9], ['21:9', 64 / 27], ['32:9', 32 / 9], ['square', 1]];
  const IDS = Object.keys(HUD_SIZES) as HudPanelId[];

  it('no panel overlaps another or leaves the screen, for all formats and sizes', () => {
    const l = createLayout();
    for (const [name, aspect] of SCREENS) {
      for (const scale of [0.8, 1, 1.3]) {
        layoutDesktop(aspect, scale, l);
        for (const [i, a] of IDS.entries()) {
          const r = l[a], tag = `${name} x${scale} ${a}`;
          expect(r.x, tag).toBeGreaterThanOrEqual(0);
          expect(r.y, tag).toBeGreaterThanOrEqual(0);
          expect(r.x + r.w, tag).toBeLessThanOrEqual(l.width);
          expect(r.y + r.h, tag).toBeLessThanOrEqual(DESIGN_HEIGHT);
          for (const b of IDS.slice(i + 1)) expect(overlaps(r, l[b]), `${tag} / ${b}`).toBe(false);
        }
      }
    }
  });

  it('leaves the centre free and keeps the corners reachable on ultrawide screens', () => {
    const l = createLayout();
    layoutDesktop(16 / 9, 1, l);
    const centre = { x: l.width / 2 - 260, y: DESIGN_HEIGHT / 2 - 180, w: 520, h: 360 };
    for (const id of IDS) expect(overlaps(l[id], centre), id).toBe(false);
    layoutDesktop(32 / 9, 1, l);
    expect(l.vitals.x).toBeGreaterThan(DESIGN_HEIGHT * 0.7);
    expect(l.width - l.weapon.x - l.weapon.w).toBeCloseTo(l.vitals.x, 5);
  });

  it('scoreboard fits between header and vitals and inside narrow screens', () => {
    const l = createLayout();
    for (const [name, aspect] of SCREENS) {
      layoutDesktop(aspect, 1, l);
      let y = 0, s = 0;
      placeBoard({ position: { set: (_x, v) => { y = v; } }, scale: { setScalar: (v) => { s = v; } } }, SCORE_SIZE, l, 75);
      const px = (2 * Math.tan((75 * Math.PI) / 360)) / DESIGN_HEIGHT, h = (s * SCORE_SIZE.widthM * SCORE_SIZE.h) / SCORE_SIZE.w / px, mid = DESIGN_HEIGHT / 2 - y / px;
      expect(mid - h / 2, name).toBeGreaterThanOrEqual(l.match.y + l.match.h);
      expect(mid + h / 2, name).toBeLessThanOrEqual(l.vitals.y);
      expect((s * SCORE_SIZE.widthM) / px, name).toBeLessThanOrEqual(l.width);
    }
  });

  it('maps design pixels onto the camera plane', () => {
    const l = createLayout();
    layoutDesktop(16 / 9, 1, l);
    let p = [0, 0, 0], s = 0;
    placeRect({ position: { set: (x, y, z) => { p = [x, y, z]; } }, scale: { setScalar: (v) => { s = v; } } }, 'match', l, 90);
    expect(p[0]).toBeCloseTo(0, 6);
    expect(p[1]).toBeCloseTo(1 - (2 * (l.match.y + l.match.h / 2)) / DESIGN_HEIGHT, 6); // half height at 1 m = tan 45 deg = 1
    expect(p[2]).toBe(-1);
    expect((s * HUD_SIZES.match.w) / 1000).toBeCloseTo((2 * l.match.w) / DESIGN_HEIGHT, 6);
  });
});

describe('vitals', () => {
  const actor = (health: number, armor = 0) => ({ alive: true, health, armor, respawnAt: 0, deathTime: 0 });

  it('a hit leaves a trail that drains; a pickup sums up and fades', () => {
    const v = new ValueReaction();
    v.set(100, 100);
    expect([v.trail, v.delta]).toEqual([100, 0]);
    v.set(60, 100);
    expect(v.trail).toBe(100);
    for (let i = 0; i < 60; i++) v.tick(1 / 60, false);
    expect(v.trail).toBe(60);
    v.set(85, 100);
    v.set(100, 100);
    expect(v.delta).toBe(40);
    v.tick(DELTA_SECONDS + 0.01, false);
    expect(v.delta).toBe(0);
  });

  it('overheal decay is not a hit: no trail while the number counts down', () => {
    const v = new ValueReaction();
    v.set(150, 100);
    for (let h = 149; h >= 100; h--) {
      v.set(h, 100);
      expect(v.trail).toBe(h);
    }
    v.set(99, 100); // below the maximum one point is damage
    expect(v.trail).toBe(100);
    expect([overhealOf(150), overhealOf(80)]).toEqual([50, 0]);
  });

  it('reduced motion: the trail disappears in one step', () => {
    const v = new ValueReaction(), seen = new Set<number>();
    v.set(100, 100);
    v.set(20, 100);
    for (let i = 0; i < 90; i++) { v.tick(1 / 60, true); seen.add(v.trail); }
    expect([...seen]).toEqual([100, 20]);
  });

  it('the critical alarm fires once per drop and never repeats by itself', () => {
    const v = new VitalsState(), a = actor(100);
    v.sync(a, 0);
    a.health = 25;
    v.sync(a, 0);
    expect([v.critical, v.alarm.level]).toEqual([true, 1]);
    for (let i = 0; i < 120; i++) { v.sync(a, i / 60); v.tick(1 / 60, false); }
    expect([v.critical, v.alarm.level]).toEqual([true, 0]);
    a.health = 10;
    v.sync(a, 3);
    expect(v.alarm.level).toBe(0);
    expect([isCritical(0), isCritical(25), isCritical(26)]).toEqual([false, true, false]);
  });

  it('does not count down to a respawn that never comes', () => {
    const v = new VitalsState(), a = actor(100);
    v.sync(a, 0);
    Object.assign(a, { alive: false, health: 0, deathTime: 10, respawnAt: Infinity });
    expect(v.sync(a, 14)).toBe(true);
    expect([v.over, v.respawn, v.ready]).toEqual([true, 0, false]);
  });

  it('shows the respawn countdown after a death and starts the next life without reactions', () => {
    const v = new VitalsState(), a = actor(40);
    v.sync(a, 10);
    Object.assign(a, { alive: false, health: 0, deathTime: 10, respawnAt: 13 });
    v.sync(a, 10.2);
    expect([v.alive, v.respawn, v.ready]).toEqual([false, 3, false]);
    v.sync(a, 12);
    expect([v.respawn, v.ready]).toEqual([1, true]);
    Object.assign(a, { alive: true, health: 100 });
    v.sync(a, 13);
    expect([v.health.value, v.health.trail, v.health.delta]).toEqual([100, 100, 0]);
  });
});

describe('weapon panel state', () => {
  const slot = (mag: number, reserve: number, owned = true) => ({ owned, mag, reserve });
  const actor = () => ({
    alive: true, weapon: 'pulse' as const, pendingWeapon: null as 'rail' | null, weaponPhase: 'idle' as 'idle' | 'reloading' | 'cooldown', weaponTimer: 0,
    weapons: { pulse: slot(40, 80), shotgun: slot(0, 14), plasma: slot(0, 0, false), rocket: slot(0, 9), rail: slot(0, 6) },
  });

  it('ammo states follow the magazine or the stock', () => {
    expect([ammoState('pulse', 40, 0), ammoState('pulse', 10, 80), ammoState('pulse', 0, 0)]).toEqual(['ok', 'low', 'empty']);
    expect([ammoState('rail', 0, 6), ammoState('rail', 0, 1), ammoState('rail', 0, 0)]).toEqual(['ok', 'low', 'empty']);
  });

  it('shows the chosen weapon at once and emphasises the rack for a moment', () => {
    const w = new WeaponState(), a = actor();
    w.sync(a);
    expect(w.switched.level).toBe(0); // spawning is no change
    a.pendingWeapon = 'rail';
    expect(w.sync(a)).toBe(true);
    expect([w.weapon, w.loaded, w.switched.level]).toEqual(['rail', 6, 1]);
    expect(w.sync(a)).toBe(false);
    w.tick(SWITCH_SECONDS + 0.01);
    expect(w.switched.level).toBe(0);
  });

  it('a weapon that never runs dry is a change of the panel', () => {
    const w = new WeaponState(), a = actor();
    w.sync(a);
    expect([w.sync(a, true), w.endless, w.sync(a, true)]).toEqual([true, true, false]);
  });

  it('progress covers reloads and slow recharges only', () => {
    const t = WEAPONS.pulse.reloadTime;
    expect(actionStep('reloading', t, 'pulse', 10)).toBe(0);
    expect(actionStep('reloading', t / 2, 'pulse', 10)).toBe(5);
    expect(actionStep('idle', 0, 'pulse', 10)).toBe(-1);
    expect(actionStep('cooldown', 0.05, 'pulse', 10)).toBe(-1);
    expect(actionStep('cooldown', WEAPONS.rail.cooldown / 2, 'rail', 10)).toBe(5);
  });

  it('rack reports changes only', () => {
    const rack = createRack(), a = actor();
    expect(readRack(a, rack)).toBe(true);
    expect(readRack(a, rack)).toBe(false);
    expect(rack.map((r) => r.owned)).toEqual([true, true, false, true, true]);
    a.weapons.rocket.reserve = 8;
    expect(readRack(a, rack)).toBe(true);
  });

  it('gun plate: every field triggers a redraw', () => {
    const a = createGunPlateState(), b = createGunPlateState();
    expect(gunPlateEqual(a, b)).toBe(true);
    const other = { weapon: 'rail', mag: 3, reserve: 4, reloading: true, step: 2, compact: true, critical: true, endless: true } as const;
    for (const k of Object.keys(other) as (keyof typeof other)[]) {
      Object.assign(a, { [k]: other[k] });
      expect(gunPlateEqual(a, b), k).toBe(false);
      copyGunPlate(a, b);
      expect(gunPlateEqual(a, b), k).toBe(true);
    }
  });

  it('a pulse decays in steps and stays off', () => {
    const p = new Pulse(0.4, 2);
    expect(p.tick(1)).toBe(false);
    p.fire();
    expect(p.level).toBe(1);
    expect(p.tick(0.25)).toBe(true);
    expect(p.level).toBe(0.5);
    p.tick(0.25);
    expect(p.level).toBe(0);
    expect(p.tick(1)).toBe(false);
  });
});

describe('match header', () => {
  const actor = (id: number, frags: number, deaths = 0, kind = 'bot') => ({ id, name: `N${id}`, color: 0, kind, frags, deaths });
  const world = (actors: ReturnType<typeof actor>[], match = {}, config = {}) =>
    ({ actors, time: 0, survival: null, climb: null, match: { phase: 'live', playTime: 0, phaseStart: 0, ...match }, config: { timeLimitMin: 10, fragLimit: 20, ...config } }) as unknown as Parameters<MatchState['sync']>[0];

  it('own place, ties and the relevant opponent', () => {
    const s = createStanding();
    readStanding([actor(0, 5), actor(1, 8), actor(2, 5), actor(3, 1)], 0, s);
    expect(s).toMatchObject({ rank: 2, shared: true, players: 4, gap: -3 });
    expect(s.rival.name).toBe('N1');
    readStanding([actor(0, 9), actor(1, 8), actor(2, 5)], 0, s);
    expect(s).toMatchObject({ rank: 1, shared: false, gap: 1 });
    readStanding([actor(0, 4)], 0, s);
    expect([s.rank, s.rival.id, s.gap]).toEqual([1, -1, 0]);
    expect([gapText(2), gapText(-3), gapText(0)]).toEqual(['+2', '-3', '0']);
    expect([gapIcon(2), gapIcon(-3), gapIcon(0)]).toEqual(['up', 'down', 'tied']);
    expect([1, 2, 3, 4, 11, 12, 13, 21].map(ordinal)).toEqual(['1ST', '2ND', '3RD', '4TH', '11TH', '12TH', '13TH', '21ST']);
  });

  it('a spectator sees the leader against the runner-up', () => {
    const m = new MatchState();
    expect(m.sync(world([actor(0, 3), actor(1, 8), actor(2, 5)]), -1)).toBe(true);
    expect(m.spectated?.name).toBe('N1');
    expect(m.standing).toMatchObject({ rank: 1, frags: 8, gap: 3 });
    expect(m.standing.rival.name).toBe('N2');
  });

  it('redraws once per displayed second', () => {
    const m = new MatchState(), w = world([actor(0, 0), actor(1, 0)]);
    m.sync(w, 0);
    w.match.playTime = 0.4;
    m.sync(w, 0);
    w.match.playTime = 0.9;
    expect(m.sync(w, 0)).toBe(false);
    w.match.playTime = 1.1;
    expect(m.sync(w, 0)).toBe(true);
  });

  it('clock modes: remaining, last minute, last ten seconds, sudden death, no limit', () => {
    const c: ClockState = { mode: 'countdown', seconds: 0 };
    const read = (match: object, config = {}, time = 0): [string, number] => {
      readClock({ ...world([], match, config), time } as never, c);
      return [c.mode, c.seconds];
    };
    expect(read({ playTime: 10 })).toEqual(['remaining', 590]);
    expect(read({ playTime: 545.5 })).toEqual(['minute', 55]);
    expect(read({ playTime: 590.5 })).toEqual(['final', 10]);
    expect(read({ playTime: 61.7 }, { timeLimitMin: 0 })).toEqual(['elapsed', 61]);
    expect(read({ phase: 'countdown' })[0]).toBe('countdown');
    expect(read({ phase: 'overtime', phaseStart: 600 }, {}, 630)).toEqual(['overtime', 90]);
    expect(clockLook({ mode: 'final', seconds: 9 }).fill).not.toBeNull(); // inverted plate, not only another colour
    expect(clockLook({ mode: 'remaining', seconds: 90 })).toMatchObject({ text: '1:30', fill: null });
  });
});

describe('message lanes', () => {
  const meta = (priority: number, group: string) => ({ tone: 'neutral', icon: null, priority, group }) as const;

  it('shows one message at a time; the next one waits for its turn', () => {
    const l = new MessageLane();
    l.push('A', 2, meta(5, 'a'));
    l.push('B', 2, meta(3, 'b'));
    l.push('C', 2, meta(6, 'c'));
    expect([l.current.text, l.waiting]).toEqual(['A', 2]);
    l.tick(MIN_SHOW - 0.1);
    expect(l.current.text).toBe('A');
    l.tick(0.2);
    expect(l.current.text).toBe('C'); // higher priority first
    l.tick(MIN_SHOW + 0.1);
    expect(l.current.text).toBe('B');
    l.tick(2.1);
    expect([l.active, l.alpha()]).toEqual([false, 0]);
  });

  it('news of the same group replaces the old state at once', () => {
    const l = new MessageLane();
    l.push('3', 1, meta(9, 'countdown'));
    l.push('2', 1, meta(9, 'countdown'));
    expect([l.current.text, l.waiting]).toEqual(['2', 0]);
  });

  it('urgent messages clear the queue, stale and surplus ones are dropped', () => {
    const l = new MessageLane();
    l.push('A', 10, meta(5, 'a'));
    for (let i = 0; i < 6; i++) l.push(`Q${i}`, 1, meta(1, `q${i}`));
    expect(l.waiting).toBe(QUEUE_SIZE);
    l.push('SUDDEN DEATH', 2, meta(9, 'phase'));
    expect([l.current.text, l.waiting]).toEqual(['SUDDEN DEATH', 0]);
    l.push('LATE', 1, meta(1, 'late'));
    for (let t = 0; t < 1.5; t += 0.1) l.tick(0.1);
    expect(l.waiting).toBe(1);
    const old = new MessageLane();
    old.push('END', 60, meta(9, 'end'));
    old.push('OLD', 1, meta(1, 'x'));
    old.tick(MAX_WAIT + 0.1);
    expect(old.waiting).toBe(0);
  });

  it('nothing replaces the result of the match', () => {
    const l = new MessageLane(), end = { type: 'matchEnd', winner: 0, draw: false };
    l.push('YOU WIN', 3, messageMeta(end, 0));
    l.push('DOUBLE KILL', 2, messageMeta({ type: 'multiKill', actor: 0, count: 2 }, 0));
    l.push('1', 1, messageMeta({ type: 'countdown', n: 1 }, 0));
    expect([l.current.text, l.waiting]).toEqual(['YOU WIN', 0]);
  });

  it('fades in and out and announces sudden death', () => {
    expect(messageAlpha(0.05, 2)).toBeCloseTo(0.5);
    expect(messageAlpha(1, 2)).toBe(1);
    expect(messageAlpha(1.85, 2)).toBeCloseTo(0.5);
    expect(messageAlpha(2, 2)).toBe(0);
    expect(announcementFor({ type: 'matchPhase', phase: 'overtime' }, () => '', 0)).toMatchObject({ text: 'SUDDEN DEATH' });
  });
});

describe('scoreboard texts', () => {
  const row = (rank: number, name: string, frags: number, isPlayer = false): ScoreRow => ({ rank, name, frags, isPlayer }) as ScoreRow;

  it('marks shared places', () => {
    const rows = [row(1, 'A', 9), row(2, 'B', 5), row(2, 'C', 5), row(4, 'D', 1)];
    expect(rows.map((_, i) => rankLabel(rows, 4, i))).toEqual(['1', '=2', '=2', '4']);
  });

  it('footer names the distance that matters', () => {
    expect(standingLine([row(1, 'KERF', 9), row(2, 'YOU', 7, true)], 2, 20)).toBe('2ND - 2 BEHIND KERF - 13 FRAGS TO WIN');
    expect(standingLine([row(1, 'YOU', 19, true), row(2, 'KERF', 7)], 2, 20)).toBe('12 AHEAD OF KERF - 1 FRAG TO WIN');
    expect(standingLine([row(1, 'YOU', 9, true), row(1, 'KERF', 9)], 2, 0)).toBe('LEVEL WITH KERF');
    expect(standingLine([row(1, 'KERF', 9), row(2, 'SHIM', 7)], 2, 0)).toBe('KERF LEADS BY 2');
    expect(standingLine([], 0, 20)).toBe('');
  });

  it('rows shrink for a full field, but not below a readable height', () => {
    expect(rowHeight(2, 584)).toBeGreaterThan(rowHeight(11, 584));
    expect(rowHeight(11, 584) * 11).toBeLessThanOrEqual(584);
    expect(rowHeight(11, 584)).toBeGreaterThan(40);
  });

  it('results: the frame fits any number of players, buttons below the last row', () => {
    for (const n of [1, 2, 8, 11]) {
      const f = resultsFrame(n);
      expect(f.top, `${n}`).toBeGreaterThanOrEqual(0);
      expect(f.top + f.h, `${n}`).toBeLessThanOrEqual(MENU.h + 1);
      expect(f.buttonY, `${n}`).toBeGreaterThan(f.top + RESULTS_TABLE_TOP + 34 + f.rowH * n);
      expect(f.rowH, `${n}`).toBeGreaterThan(40);
    }
    expect(resultsFrame(2).h).toBeLessThan(resultsFrame(11).h);
  });

  it('outcome from the local point of view', () => {
    expect([outcomeOf(true, true, false), outcomeOf(true, false, false), outcomeOf(true, false, true), outcomeOf(false, false, false)]).toEqual(['victory', 'defeat', 'draw', 'over']);
  });
});
