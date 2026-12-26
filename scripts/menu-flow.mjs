// Repeated full round trips through a production build with real input events (build first):
// The language is switched in every menu on the way. One arena of every round is a survival run that ends with the last life, and
// every round has a climb against the clock. Then the first chapter of the campaign, won and followed by the second one.
//   start -> lobby -> arena -> rules -> match -> pause -> settings -> match -> results -> rematch -> pause -> lobby -> ...
//   node scripts/menu-flow.mjs [--device=mouse|keyboard|xr] [--rounds=3] [--port=4223]
// Fails when an input does not do what the button says, when one press triggers twice, when settings are not restored after a
// reload, or when textures, geometries, shader programs, DOM nodes, event listeners or the JS heap grow from round to round.
// Output: test-results/menu/flow-<device>.json. XR is a simulated device (scripts/lib/fakeXr.mjs), not a headset.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';
import { installCaptureClock, installFakeXr } from './lib/fakeXr.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const value = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const DEVICE = value('device', 'mouse'), ROUNDS = Number(value('rounds', 3));
if (!['mouse', 'keyboard', 'xr'].includes(DEVICE) || !(ROUNDS >= 3)) throw Error('Expected --device=mouse|keyboard|xr and at least 3 rounds');
const ARENAS = ['reactor', 'foundry', 'highline', 'temple'];
const SURVIVAL = 'temple', CLIMB = 'highline', VARIANT = { reactor: 'lowGravity', foundry: 'oneHit', temple: 'powerRush', highline: 'classic' };
/** Heap noise after forced garbage collection (MB); a leaked match (level geometry, nav graph) is far above it. */
const HEAP_TOLERANCE = 1.5;
/** In a match every sound that is still playing holds one listener (AudioEngine `onended`); in the lobby none may be left. */
const SOUND_LISTENERS = 4;

const server = await preview({ preview: { host: '127.0.0.1', port: Number(value('port', 4223)), strictPort: true } });
let browser;
const problems = [], rows = [];
const check = (ok, what) => { if (!ok) problems.push(what); };
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', (e) => problems.push('page error: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  await page.addInitScript(installFakeXr, { eyeWidth: 480, eyeHeight: 500 });
  await page.addInitScript(installCaptureClock);
  await page.addInitScript(() => {
    const log = window.__input = [];
    for (const type of ['mousedown', 'mouseup', 'keydown', 'pointerlockchange']) window.addEventListener(type, (e) => { if (log.push(`${type} ${e.code ?? e.clientX ?? ''} ${Math.round(window.__cap.now)} ${window.__game?.getUi().state}/${window.__game?.getUi().top} ${document.pointerLockElement !== null}`) > 40) log.shift(); }, true);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const url = server.resolvedUrls.local[0] + '?mute=1';
  const open = async () => {
    await page.goto(url);
    await page.waitForFunction(() => window.__game?.ready);
    // Nothing here looks at pixels: the software rasteriser is spared and the page's clock runs three times as fast.
    await page.evaluate(() => { window.__cap.draw = false; window.__cap.speed = 3; });
  };
  await open();

  const app = () => page.evaluate(() => window.__game.getState().appState);
  const situation = async () => JSON.stringify(await page.evaluate(() => ({ ...window.__game.getUi(), paused: window.__game.getState().paused, focus: window.__game.uiFocus(), locked: document.pointerLockElement !== null, input: window.__input.slice(-14) })));
  const until = async (state) => page.waitForFunction((s) => window.__game.getState().appState === s, state, { timeout: 25000, polling: 16 })
    .catch(async () => { throw Error(`Never reached ${state}: ${await situation()}`); });
  /** Waits on the page's own clock, so slow frames never shorten it. Default: longer than the press lock after a change of screen. */
  const settle = async (ms = 340) => {
    const until = await page.evaluate((d) => window.__cap.now + d, ms);
    await page.waitForFunction((t) => window.__cap.now >= t, until, { polling: 8 });
  };
  const has = (id) => page.evaluate((w) => window.__game.uiPoint(w) !== null, id);

  // ---- three ways to press a button -------------------------------------------------------------------------------
  const aim = async (id) => {
    const at = await page.evaluate((w) => window.__game.uiTracked(w), id);
    if (at === null) throw Error(`No button ${id}`);
    await page.evaluate(([x, y, z]) => {
      const p = [0.22, 1.15, -0.35], d = [x - p[0], y - p[1], z - p[2]], l = Math.hypot(...d);
      window.__xrDevice.set({ rightRay: { p, yaw: Math.atan2(-d[0], -d[2]), pitch: Math.asin(d[1] / l) } });
    }, at);
    await settle(60);
  };
  const xrButton = async (hand, i, times = 1) => {
    for (let k = 0; k < times; k++) for (const on of [true, false]) {
      await page.evaluate(([h, n, v]) => Object.assign(window.__xrDevice.gamepad(h).buttons[n], { pressed: v, touched: v, value: v ? 1 : 0 }), [hand, i, on]);
      await settle(45);
    }
  };
  /** Moves the focus with real arrow keys until it stands on the button. */
  const walk = async (id) => {
    const keys = await page.evaluate((w) => window.__game.uiRoute(w), id);
    if (keys === null) throw Error(`Keyboard cannot reach ${id}`);
    for (const k of keys) await page.keyboard.press(k);
    const at = await page.evaluate(() => window.__game.uiFocus());
    if (at !== id) throw Error(`Keyboard focus stands on ${at} instead of ${id}`);
  };
  /** `times` = 2 presses twice in quick succession: the second one must not reach the next screen. */
  const press = async (id, times = 1) => {
    if (!(await has(id))) throw Error(`No button ${id}: ${await situation()}`);
    if (DEVICE === 'xr') {
      await aim(id);
      await xrButton('right', 0, times);
    } else if (DEVICE === 'keyboard') {
      await walk(id);
      for (let i = 0; i < times; i++) await page.keyboard.press('Enter');
    } else {
      const p = await page.evaluate((w) => window.__game.uiPoint(w), id);
      await page.mouse.move(p.x, p.y);
      await settle(40);
      await page.mouse.click(p.x, p.y, { clickCount: times, delay: 20 });
    }
    await settle();
  };
  const expectButton = async (id, where) => check(await has(id), `${where}: expected button ${id}`);
  const pauseKey = async () => {
    if (DEVICE === 'xr') await xrButton('left', 5);
    else {
      // Escape leaves the pointer lock in a real browser; the game pauses on either. A headless page may have no lock.
      await page.keyboard.press('Escape');
    }
    await settle();
  };

  // ---- resources ---------------------------------------------------------------------------------------------------
  const measure = async (round, where) => {
    await page.waitForTimeout(120);
    for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
    const { metrics } = await cdp.send('Performance.getMetrics'), m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    const s = await page.evaluate(() => window.__game.getState());
    const row = { round, where, textures: s.textures, geometries: s.geometries, programs: s.programs, listeners: m.JSEventListeners, nodes: m.Nodes, heapMB: +(m.JSHeapUsedSize / 2 ** 20).toFixed(2) };
    rows.push(row);
    return row;
  };
  const finishMatch = () => page.evaluate(() => {
    const w = window.__fx.world;
    w.actors[0].frags = w.match.fragLimit ?? 15;
    for (const a of w.actors) a.frags = Math.min(a.frags, a === w.actors[0] ? 99 : 3);
    w.actors[0].frags = 99;
  });

  /** The player falls out of the arena with the last life. */
  const endRun = async () => {
    await page.waitForFunction(() => window.__game.survival()?.wave === 1, null, { timeout: 20000 });
    await page.evaluate(() => {
      const w = window.__fx.world;
      w.actors[0].god = false;
      w.survival.lives = 1;
      window.__game.teleport(0, -300, 0);
    });
  };

  /** Up and down the tower: from the last checkpoint back to the terrace. */
  const endClimb = async () => {
    for (const at of [[8, 6.01, -8], [0, 51.01, 19.8], [0, 0.01, 25]]) {
      await page.evaluate((p) => window.__game.teleport(...p), at);
      await settle(250);
    }
  };

  // ---- title screen ------------------------------------------------------------------------------------------------
  check(await page.getByTestId('overlay').isVisible(), 'title screen is not visible');
  check((await page.evaluate(() => window.__game.uiPoint('start') !== null)) === true, 'home menu is not prepared behind the title');
  if (DEVICE === 'xr') await page.getByTestId('enter-vr').click();
  else if (DEVICE === 'keyboard') { await page.getByTestId('play-desktop').focus(); await page.keyboard.press('Enter'); }
  else await page.getByTestId('play-desktop').click();
  await settle(600);
  check(!(await page.getByTestId('overlay').isVisible()), 'title screen stays');

  // ---- settings survive a reload -------------------------------------------------------------------------------------
  if (DEVICE !== 'xr') {
    await press('settings');
    await press('tab:access');
    await press('s:hudContrast:high');
    await press('tab:comfort');
    await press('s:snapAngleDeg:60');
    const before = await page.evaluate(() => JSON.stringify(window.__game.getSettings()));
    await open();
    check((await page.evaluate(() => JSON.stringify(window.__game.getSettings()))) === before, 'settings differ after a reload');
    if (DEVICE === 'keyboard') { await page.getByTestId('play-desktop').focus(); await page.keyboard.press('Enter'); } else await page.getByTestId('play-desktop').click();
    await settle(600);
    await press('settings');
    await press('reset');
    check(await page.evaluate(() => window.__game.getSettings().snapAngleDeg === 60), 'reset needs no confirmation');
    await press('reset');
    check(await page.evaluate(() => { const s = window.__game.getSettings(); return s.snapAngleDeg !== 60 && s.hudContrast !== 'high'; }), 'reset does not restore the defaults');
    await press('back');
  }

  // ---- language: one press on a flag, from every menu, back out of a language nobody here can read ----------------------
  const speaks = async (lang, where) => {
    const [set, doc] = await page.evaluate(() => [window.__game.getSettings().language, document.documentElement.lang]);
    check(set === lang && doc === lang, `${where}: expected ${lang}, settings say ${set}, page says ${doc}`);
  };
  await press('lang:pl');
  await speaks('pl', 'home');
  const polish = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.name.includes('/announcer/pl/')).length);
  check(polish > 20, `Polish announcer clips loaded: ${polish}`);
  if (DEVICE !== 'xr') {
    await open();
    await speaks('pl', 'reload');
    await page.getByTestId('lang-de').click();
    await speaks('de', 'title');
    check((await page.getByTestId('overlay').innerText()).includes('Maus') || (await page.getByTestId('play-desktop').getAttribute('aria-label'))?.includes('PC'), 'title texts are not German');
    if (DEVICE === 'keyboard') { await page.getByTestId('play-desktop').focus(); await page.keyboard.press('Enter'); } else await page.getByTestId('play-desktop').click();
    await settle(600);
  }
  for (const [open, close, lang] of [['settings', 'back', 'pl'], ['arena', 'back', 'de'], ['rules', 'back', 'en'], ['records', 'back', 'de']]) {
    await press(open);
    await press('lang:' + lang);
    await speaks(lang, open);
    await press(close);
  }

  // ---- rounds --------------------------------------------------------------------------------------------------------
  const t0 = Date.now();
  for (let round = 1; round <= ROUNDS; round++) for (const arena of ARENAS) {
    const at = `round ${round} ${arena}`;
    await expectButton('start', at + ' home');
    const survival = arena === SURVIVAL, climb = arena === CLIMB, enemies = round > 1; // the first climb is one alone: later rounds are compared with each other
    await press('mode:' + (climb ? 'climb' : survival ? 'survival' : 'deathmatch'));
    if (climb) {
      check(!(await has('arena')), at + ': an arena is offered for the climb');
      await press('clock');
      await press('clock');
    } else {
      await press('arena');
      await press('map:' + arena, 2); // a double click chooses, it does not start
      check((await app()) === 'menu', at + ': double click on a card started a match');
      await press('back');
    }
    await press('rules');
    check(!(await has('mode:climb')), at + ': the mode is offered twice');
    if (!climb) await press('variant:' + VARIANT[arena]);
    if (climb) for (const id of ['clock:on', 'enemies:' + (enemies ? 'on' : 'off'), 'speed:standard']) await press(id);
    else if (survival) {
      for (const id of ['bots:3', 'variant:oneHit', 'variant:rockets']) check(!(await has(id)), `${at}: ${id} is offered in survival`);
      await press('lives:3');
    } else await press('bots:3');
    await press('back');
    // Starts exactly one match, however often the button is hit.
    const loads = await page.evaluate(() => (window.__loads = 0, window.__game.getState().appState));
    check(loads === 'menu', at + ': not in the menu before the start');
    await press('start', 2);
    await until('match');
    await settle(500);
    const picked = await page.evaluate(() => [window.__fx.world.map.id, window.__fx.world.actors.length, window.__fx.world.config.variant]);
    check(picked[0] === arena && picked[1] === (climb ? (enemies ? 11 : 1) : survival ? 11 : 4) && picked[2] === VARIANT[arena], `${at}: match runs with ${picked.join(', ')}`);
    await page.evaluate(() => { window.__fx.world.actors[0].god = true; });
    if (!(await page.evaluate(() => window.__game.getState().paused))) await pauseKey();
    check(await page.evaluate(() => window.__game.getState().paused), at + ': pause key does not pause');
    await press('lang:' + (arena === 'foundry' ? 'en' : 'pl'));
    await speaks(arena === 'foundry' ? 'en' : 'pl', at + ' pause');
    await press('settings');
    await press('tab:audio');
    await press('back');
    await press('resume');
    check(!(await page.evaluate(() => window.__game.getState().paused)), at + ': resume does not resume');
    await measure(round, 'match ' + arena);
    await page.waitForFunction(() => window.__fx.world.match.phase === 'playing', null, { timeout: 20000 });
    await (climb ? endClimb() : survival ? endRun() : finishMatch());
    await until('results');
    await settle(900);
    await press('lang:de');
    await speaks('de', at + ' results');
    await press('rematch', 2);
    await until('match');
    await settle(500);
    if (!(await page.evaluate(() => window.__game.getState().paused))) await pauseKey();
    await press('quit');
    check((await app()) === 'match', at + ': leaving needs no confirmation');
    await press('quit');
    await until('menu');
    await settle(500);
    await measure(round, 'lobby after ' + arena);
  }
  // ---- campaign: chapter 1 is won, its next chapter begins from the results, then back to the lobby -----------------------------
  const finishChapter = () => page.waitForFunction(() => {
    if (window.__game.getState().appState !== 'match') return true;
    window.__game.campaignHit('robots');
    return false;
  }, null, { timeout: 60000, polling: 50 });
  for (let round = 1; round <= ROUNDS; round++) {
    const at = `campaign ${round}`;
    await press('mode:campaign');
    check(!(await has('arena')), at + ': an arena is offered');
    await press('chapters');
    await press('chapter:1');
    if (round === 1) check(await page.evaluate(() => window.__game.uiRoute('chapter:2') === null), at + ': chapter 2 is open from the start');
    await press('back');
    await press('start', 2);
    check((await app()) === 'menu', at + ': the briefing was skipped');
    await press('start', 2);
    await until('match');
    await page.waitForFunction(() => window.__fx.world.match.phase === 'playing', null, { timeout: 20000 });
    check(await page.evaluate(() => window.__fx.world.map.id === 'foundry' && window.__game.campaign()?.chapter === 1), at + ': chapter 1 does not run');
    await page.evaluate(() => { window.__fx.world.actors[0].god = true; });
    await measure(round, 'match campaign');
    await finishChapter();
    await until('results');
    await settle(900);
    await press('next', 2);
    check((await app()) === 'results', at + ': the next briefing was skipped');
    await settle(700);
    await press('next', 2);
    await until('match');
    await settle(500);
    check(await page.evaluate(() => window.__game.campaign()?.chapter === 2), at + ': chapter 2 does not follow');
    if (!(await page.evaluate(() => window.__game.getState().paused))) await pauseKey();
    await press('quit');
    await press('quit');
    await until('menu');
    await settle(500);
    await measure(round, 'lobby after campaign');
  }
  await press('mode:climb');

  // ---- presets: one full turn must end with the same resources -----------------------------------------------------------
  const base = rows.at(-1);
  await page.evaluate(() => { for (const q of ['performance', 'quality', 'balanced']) window.__game.setSettings({ quality: q }); });
  await settle(400);
  for (const q of ['performance', 'balanced']) {
    await page.evaluate((v) => window.__game.setSettings({ quality: v }), q);
    await press('start');
    await until('match');
    await settle(400);
    if (!(await page.evaluate(() => window.__game.getState().paused))) await pauseKey();
    await press('quit');
    await press('quit');
    await until('menu');
    await settle(500);
  }
  const turned = await measure('presets', 'lobby after the presets');

  // The climb keeps its own book, with the best run as a ghost.
  const climbs = await page.evaluate(() => JSON.parse(localStorage.getItem('arenashooter.climb.v1') ?? '{}'));
  check(climbs.standard?.runs === 1 && (climbs['standard:enemies']?.runs ?? 0) === ROUNDS - 1 && climbs.standard.ghost.length > 0, 'climb records: ' + JSON.stringify(climbs).slice(0, 200));

  const campaign = await page.evaluate(() => JSON.parse(localStorage.getItem('arenashooter.campaign.v1') ?? '{}'));
  check(Object.keys(campaign).length === 1 && Object.values(campaign)[0].wins === ROUNDS, 'campaign progress: ' + JSON.stringify(campaign));

  // ---- records: runs have a book of their own beside the deathmatch, both survive a reload ---------------------------------
  if (DEVICE !== 'xr') await open();
  const books = await page.evaluate(() => ['records', 'survival'].map((k) => JSON.parse(localStorage.getItem(`arenashooter.${k}.v1`) ?? '{}')));
  const runs = Object.entries(books[1]);
  check(runs.length === 1 && runs[0][0].startsWith(SURVIVAL) && runs[0][1].runs === ROUNDS, 'survival records: ' + JSON.stringify(books[1]));
  check(Object.keys(books[0]).every((k) => !k.startsWith(SURVIVAL)), 'survival runs among the deathmatch records: ' + Object.keys(books[0]));

  // ---- verdict -----------------------------------------------------------------------------------------------------------
  const KEYS = ['textures', 'geometries', 'programs', 'listeners', 'nodes'];
  for (const where of new Set(rows.filter((r) => typeof r.round === 'number').map((r) => r.where))) {
    // Round 1 fills caches (level textures, weapon models, plans); from round 2 on nothing may grow.
    const [, second, ...later] = rows.filter((r) => r.where === where && typeof r.round === 'number');
    for (const r of later) {
      for (const k of KEYS) check(r[k] <= second[k] + (k === 'listeners' && where.startsWith('match') ? SOUND_LISTENERS : 0), `${where}: ${k} grow from ${second[k]} (round 2) to ${r[k]} (round ${r.round})`);
      check(r.heapMB <= second.heapMB + HEAP_TOLERANCE, `${where}: heap grows from ${second.heapMB} to ${r.heapMB} MB`);
    }
  }
  for (const k of KEYS) check(turned[k] <= base[k], `presets: ${k} grow from ${base[k]} to ${turned[k]}`);
  console.table(rows);
  console.log(`${DEVICE}: ${ROUNDS} rounds over ${ARENAS.length} arenas, ${ROUNDS * ARENAS.length * 2 + ROUNDS * 2 + 2} matches in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} finally {
  await browser?.close();
  await server.close();
}
mkdirSync('test-results/menu', { recursive: true });
writeFileSync(`test-results/menu/flow-${DEVICE}.json`, JSON.stringify({ rows, problems }, null, 1));
if (problems.length > 0) {
  console.error([...new Set(problems)].map((p) => 'FAIL ' + p).join('\n'));
  process.exit(1);
}
console.log('PASS');
