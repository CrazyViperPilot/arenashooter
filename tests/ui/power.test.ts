// Random power-ups in the HUD: messages and the countdown of the own effect.
import { PerspectiveCamera } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POWER_KINDS } from '../../src/config/powerups';
import { LANGUAGES } from '../../src/config/language';
import { setLanguage } from '../../src/i18n/i18n';
import { announcementFor } from '../../src/ui/Announcements';
import { Hud } from '../../src/ui/Hud';
import { messageMeta } from '../../src/ui/hud/messages';
import { POWER_NAME_CAP, POWER_NAME_ROOM, powerName, PowerState } from '../../src/ui/hud/power';
import { textWidth } from '../../src/ui/hud/type';
import { makeWorld } from '../sim/testWorld';
import { documentStub } from './canvasStub';

afterEach(() => setLanguage('en'));
const nameOf = (id: number): string => `BOT${id}`;

describe('power-up messages', () => {
  it('tell everyone when one appears and who took it', () => {
    expect(announcementFor({ type: 'pickupRespawn', index: 3, kind: 'powerShield' }, nameOf, 0)).toMatchObject({ text: 'POWER-UP: INVULNERABLE', style: 'small' });
    expect(announcementFor({ type: 'pickup', actor: 0, index: 3, kind: 'powerDamage' }, nameOf, 0)).toMatchObject({ text: 'DOUBLE DAMAGE', style: 'big' });
    const other = { type: 'pickup', actor: 2, index: 3, kind: 'powerDrain' };
    expect(announcementFor(other, nameOf, 0)).toMatchObject({ text: 'BOT2: LIFE DRAIN', style: 'small' });
    expect(messageMeta(other, 0)).toMatchObject({ tone: 'warn', icon: 'powerDrain' });
  });

  it('normal items stay silent', () => {
    for (const type of ['pickup', 'pickupRespawn']) expect(announcementFor({ type, actor: 0, index: 0, kind: 'mega' }, nameOf, 0)).toBeNull();
  });

  it('every name fits its line in the panel in all languages', () => {
    for (const l of LANGUAGES) {
      setLanguage(l);
      for (const k of POWER_KINDS) expect(textWidth(powerName(k), POWER_NAME_CAP), `${l} ${k}`).toBeLessThanOrEqual(POWER_NAME_ROOM);
    }
  });
});

describe('PowerState', () => {
  it('counts whole seconds down and changes once per second', () => {
    const s = new PowerState();
    const a = { alive: true, power: 'powerShield' as const, powerUntil: 6 };
    expect(s.sync(a, 0)).toBe(true);
    expect(s.seconds).toBe(6);
    expect(s.sync(a, 0.5)).toBe(false);
    expect(s.sync(a, 1.01)).toBe(true);
    expect(s.seconds).toBe(5);
    expect(s.sync({ ...a, alive: false }, 1.02)).toBe(true);
    expect(s.kind).toBeNull();
    expect(s.sync(undefined, 2)).toBe(false);
  });
});

describe('panel of the own effect', () => {
  it('is drawn only while an effect runs, also in the first match', () => {
    vi.stubGlobal('document', documentStub);
    const { world, player } = makeWorld();
    const hud = new Hud(), camera = new PerspectiveCamera();
    hud.attachToCamera(camera);
    const shown = (): boolean => { hud.sync(0.016, world, player.id, null); return camera.getObjectByName('hud.power')!.visible; };
    expect(shown()).toBe(false);
    player.power = 'powerAmmo';
    player.powerUntil = world.time + 5;
    expect(shown()).toBe(true);
    player.power = null;
    expect(shown()).toBe(false);
    hud.dispose();
    vi.unstubAllGlobals();
  });
});
