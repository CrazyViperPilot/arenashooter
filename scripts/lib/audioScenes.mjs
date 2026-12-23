// Listening examples as event scripts (scripts/audio-record.mjs). They run through the real GameAudio of a revision, so the same
// list gives comparable recordings before and after a change. Player = actor 0 at the origin, looking to −Z.
const N = [0, 0, 1];
const fire = (t, weapon, actor = 0, at = [0.2, 1.4, -0.4]) => ({ t, at: actor === 0 ? {} : { [actor]: at }, e: { type: 'fire', actor, weapon, origin: at, dir: [0, 0, -1] } });
const wall = (t, weapon, surface, to, actor = 0) => ({ t, e: { type: 'hitscan', actor, weapon, from: [0, 1.6, 0], to, hitActor: -1, normal: N, surface } });
const damage = (t, victim, attacker, amount, armor, extra = {}) => ({ t, ...extra, e: { type: 'damage', victim, attacker, cause: 'pulse', amount, health: 50, armor, dir: [0, 0, 1], point: null } });
const pick = (t, kind, actor = 0) => ({ t, e: { type: 'pickup', actor, index: 0, kind } });
const own = (t, type, more = {}) => ({ t, e: { type, actor: 0, ...more } });
const seq = (n, dt, f) => Array.from({ length: n }, (_, i) => f(i * dt, i)).flat();
const boom = (t, id, pos, owner = 1) => [{ t, e: { type: 'projectileFired', id, weapon: 'rocket', owner, pos, vel: [0, 0, 0] } }, { t: t + 0.03, e: { type: 'projectileHit', id, weapon: 'rocket', owner, pos, normal: [0, 1, 0], hitActor: -1, radius: 3.2 } }];

export const SCENES = {
  'weapon-pulse': { seconds: 5, script: [fire(0.2, 'pulse'), fire(0.9, 'pulse'), ...seq(16, 0.0901, (t) => fire(1.7 + t, 'pulse')), { t: 3.3, e: { type: 'reload', actor: 0, weapon: 'pulse', phase: 'start' } }, { t: 4.4, e: { type: 'reload', actor: 0, weapon: 'pulse', phase: 'end' } }] },
  'weapon-breacher': { seconds: 5, script: seq(4, 0.97, (t) => fire(0.2 + t, 'shotgun')) },
  'weapon-ion': { seconds: 4, script: [fire(0.2, 'plasma'), fire(0.9, 'plasma'), ...seq(16, 0.1, (t) => fire(1.7 + t, 'plasma'))] },
  'weapon-hammerhead': { seconds: 6, script: [0.2, 3].flatMap((t, i) => [
    fire(t, 'rocket'), { t: t + 0.001, e: { type: 'projectileFired', id: 40 + i, weapon: 'rocket', owner: 0, pos: [0.2, 1.4, -0.7], vel: [i === 0 ? 0 : 7, 0, -20] } },
    { t: t + (i === 0 ? 0.6 : 1.1), e: { type: 'projectileHit', id: 40 + i, weapon: 'rocket', owner: 0, normal: N, hitActor: -1, radius: 3.2 } }]) },
  'weapon-lancer': { seconds: 5.5, script: [0.2, 1.75, 3.3].flatMap((t) => [fire(t, 'rail'), { t: t + 1.5, e: { type: 'weaponReady', actor: 0, weapon: 'rail' } }]) },
  'hits': { seconds: 8, script: [
    ...seq(3, 0.25, (t) => wall(0.2 + t, 'pulse', 'metal', [2, 1.5, -4])), ...seq(3, 0.25, (t) => wall(1.2 + t, 'pulse', 'concrete', [-2, 1.5, -4])),
    ...seq(4, 0.12, (t) => damage(2.4 + t, 1, 0, 8, 60, { at: { 1: [1, 1.6, -7] } })), ...seq(4, 0.12, (t) => damage(3.6 + t, 1, 0, 8, 0)),
    damage(4.8, 1, 0, 70, 0), { t: 4.8, e: { type: 'kill', victim: 1, killer: 0, cause: 'rail', suicide: false } },
    damage(6.2, 0, 2, 25, 60, { at: { 2: [-6, 1.6, 0] } }), damage(7, 0, 2, 25, 0)] },
  'explosions': { seconds: 12, eye: [0, 1.6, 14], script: [...boom(0.2, 1, [1.5, 0.3, 11]), ...boom(3, 2, [3, 0.3, 2]), ...boom(6, 3, [-6, 0.3, -10]), ...boom(9, 4, [2, 4, -19.5])] },
  'pickups': { seconds: 13, script: ['health', 'armorShard', 'armorLight', 'armorHeavy', 'ammoShells', 'ammoCells', 'weaponShotgun', 'weaponRail', 'mega'].map((k, i) => pick(0.2 + i * 1.2, k)).concat({ t: 11.4, e: { type: 'pickupRespawn', index: 0, kind: 'mega' } }) },
  'movement': { seconds: 9, script: [
    ...seq(5, 0.36, (t) => own(0.2 + t, 'footstep', { surface: 'metal' })), ...seq(5, 0.36, (t) => ({ t: 2.2 + t, at: { 1: [-3 + t * 4, 1.6, 2] }, e: { type: 'footstep', actor: 1, surface: 'grate' } })),
    own(4.3, 'jump'), own(4.9, 'land', { speed: 5.4 }), own(5.6, 'land', { speed: 12 }), own(6.2, 'jumpPad', { index: 0 }), { t: 7.6, e: { type: 'spawn', actor: 0, pos: [0, 0, 0] } }] },
  'around-you': { seconds: 9, script: [[0, -8], [8, -8], [8, 0], [8, 8], [0, 8], [-8, 8], [-8, 0], [-8, -8]].flatMap(([x, z], i) => [0, 0.09, 0.18].map((d) => fire(0.2 + i + d, 'pulse', 1, [x, 1.6, z]))) },
  'announcer': { seconds: 14, script: [3, 2, 1, 0].map((s, i) => ({ t: 0.2 + i, e: { type: 'countdown', seconds: s } })).concat([
    ...seq(40, 0.09, (t) => fire(4.5 + t, 'pulse')), damage(5, 1, 0, 70, 0), { t: 5, e: { type: 'kill', victim: 1, killer: 0, cause: 'rail', suicide: false } }, { t: 5, e: { type: 'firstBlood', actor: 0 } }, { t: 5, e: { type: 'leadChange', leader: 0, tied: false } },
    { t: 6, e: { type: 'multiKill', actor: 0, count: 2 } }, { t: 6.8, e: { type: 'multiKill', actor: 0, count: 3 } }, { t: 7.4, e: { type: 'multiKill', actor: 0, count: 4 } },
    { t: 9.6, e: { type: 'fragsLeft', frags: 2 } }, { t: 10.2, e: { type: 'fragsLeft', frags: 1 } }, { t: 10.8, e: { type: 'matchEnd', winner: 0, draw: false } }]) },
};
