// Fixed-step animation sequences in the actual game renderer. Vite serves source modules to the test page only.
// As with screenshots.mjs, put Playwright on NODE_PATH. No hooks in the shipping game.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const label = process.argv[2] ?? 'current';
if (!/^[\w-]+$/.test(label)) throw Error('Expected a simple output label');
const dir = 'test-results/animations/' + label;
mkdirSync(dir, { recursive: true });

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 4197, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 432, height: 360 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/pose.html', route => route.fulfill({ contentType: 'text/html', body: '<body style="margin:0"></body>' }));
  await page.goto(server.resolvedUrls.local[0] + 'pose.html');
  await page.evaluate(async () => {
    const { GameRenderer } = await import('/src/render/Renderer.ts');
    const { LevelView } = await import('/src/render/LevelView.ts');
    const { BotViews } = await import('/src/render/BotViews.ts');
    const { EventBus } = await import('/src/core/events.ts');
    const { MAPS } = await import('/src/maps/registry.ts');
    const { THEMES } = await import('/src/render/themes.ts');
    const { WEAPON_ORDER } = await import('/src/core/types.ts');
    const { setBotPalette, botColor } = await import('/src/config/botNames.ts');
    const gr = new GameRenderer(document.body);
    const cam = gr.camera;
    const { buildMapAssets } = await import('/src/app/GameSession.ts');
    const { World } = await import('/src/sim/World.ts');
    const { DEFAULT_MATCH } = await import('/src/config/match.ts');
    const { BotManager } = await import('/src/ai/BotManager.ts');
    const { FxDirector } = await import('/src/render/effects/FxDirector.ts');
    const { applyDamage, createDamageInfo } = await import('/src/sim/damage.ts');
    const { SIM_DT } = await import('/src/config/constants.ts');
    const { createTrace } = await import('/src/sim/collision/trace.ts');
    const seed = 173;
    let level, assets;
    window.capture = (name) => {
      const match = name.startsWith('match-');
      const map = match ? name.slice(6) : name === 'edge' ? 'spire' : name === 'idle' ? 'reactor' : 'foundry';
      if (level?.map.id !== map) {
        level?.dispose();
        gr.setEnvironment(THEMES[map]);
        level = new LevelView(MAPS[map]);
        assets = buildMapAssets(map);
        gr.scene.add(level.group);
        gr.environment.ensureEnvMap(gr.renderer);
        gr.scene.onBeforeRender = () => {};
      }
      setBotPalette('standard', map);
      const bus = new EventBus();
      const world = new World(MAPS[map], assets.col, { ...DEFAULT_MATCH, mapId: map, seed,
        difficulty: 'nightmare', spectate: true, botCount: 7 });
      const ai = new BotManager(world, assets.nav, 'nightmare', seed);
      const first = gr.scene.children.length;
      const bots = new BotViews(gr.scene, bus, world);
      const children = gr.scene.children.slice(first);
      const fx = match || name === 'seven' ? new FxDirector(gr.scene, cam, bus) : null;
      const count = fx ? 7 : 1;
      if (match) ai.addBots(7);
      else for (let i = 0; i < count; i++) world.addActor('bot', 'fixture', botColor(i));
      world.start();
      world.match.phase = 'playing';
      world.events.length = 0;
      const hero = world.actors[name === 'match-foundry' ? 3 : 0];
      const start = {
        idle: [0, 4, -18.5], pad: [12, 0, -12], fall: [0, 6, 11],
        ramp: [-14, 0.16, -9], stairs: [-16, 3.68, 0], edge: [22.9, 0, 14],
        forward: [0, 0, 9], backward: [0, 0, 14],
      }[name] ?? [-1, 0, 11.5];
      if (!match) for (const [i, a] of world.actors.entries()) {
        a.pos.set(...start);
        if (fx) a.pos.set((i < 4 ? -1 : 1) * 3, 0, (i < 4 ? 8.5 : 10.1) + (i % 4) * 1.65);
        a.pos.y += 0.002;
        a.prevPos.copy(a.pos);
        a.lastFreePos.copy(a.pos);
        a.spawnProtectUntil = 0;
        a.weapon = fx ? WEAPON_ORDER[i % 5] : WEAPON_ORDER.includes(name) ? name : 'pulse';
        Object.assign(a.weapons[a.weapon], { owned: true, reserve: 50, mag: 40 });
      }
      const frames = [], events = {}, ev = [];
      const step = name === 'idle' ? 24 : match ? 30 : name === 'ramp' ? 6 : name === 'pad' ? 5 :
        name === 'fall' || name === 'death' ? 3 :
        WEAPON_ORDER.includes(name) ? 2 : 5;
      const total = name === 'ramp' ? 192 : name === 'pad' ? 104 : name === 'idle' ? 240 :
        name === 'death' || name === 'stairs' ? 85 : WEAPON_ORDER.includes(name) ? 26 : match ? 360 : 65;
      const begin = match ? 120 : name === 'fall' ? 32 : 0;
      let calls = 0, triangles = 0;
      // Simulation commands run at 60 Hz. Sample the interpolated presentation at
      // 120 Hz, rasterizing only the requested ticks, independent of GPU speed.
      for (let tick = 0; tick <= total; tick++) {
        if (match) ai.update();
        else for (const [i, a] of world.actors.entries()) {
          const c = a.cmd;
          c.moveRight = ({ side: 1, strafe: 0.85, reverse: tick < 30 ? 1 : -1,
            stairs: 1, edge: tick < 23 ? 0.26 : 0, jump: 0.55 })[name] ?? 0;
          c.moveForward = ({ forward: -1, backward: 1, ramp: tick < 94 ? 0.85 : -0.85 })[name] ?? 0;
          if (fx) {
            c.moveForward = Math.sin(tick / 13 + i) * 0.45;
            c.aimDir.subVectors(world.actors[i < 4 ? 4 + i % 3 : i - 4].pos, a.pos).normalize();
          } else if (name === 'ramp') c.aimDir.set(0, 0, -1);
          else if (name === 'side' || name === 'stairs' || name === 'jump' || WEAPON_ORDER.includes(name)) c.aimDir.set(1, 0, 0);
          else c.aimDir.set(0, 0, 1);
          c.jumpPressed = name === 'jump' && tick === 9;
          c.fireHeld = !!fx || name === 'strafe' || (tick >= 5 && WEAPON_ORDER.includes(name)) || (name === 'idle' && tick === 0);
          if (name === 'death' && (tick === 8 || tick === 32))
            applyDamage(world, a, { ...createDamageInfo(), amount: tick === 8 ? 38 : 100, dir: a.pos.clone().set(0.7, 0, -0.71) });
        }
        world.step();
        world.drainEvents(ev);
        for (const e of ev) {
          bus.emit(e);
          events[e.type] = (events[e.type] ?? 0) + 1;
        }
        if (match) ai.onEvents(ev);
        ev.length = 0;
        for (const alpha of [0, 0.5]) {
          bots.sync(world, alpha);
          fx?.sync(world, alpha);
          bots.update(SIM_DT / 2);
          fx?.update(SIM_DT / 2);
        }
        if (tick < begin || (tick - begin) % step) continue;
        const { x, y, z } = hero.pos;
        const h = name === 'jump' ? 0.34 : name === 'fall' ? y * 0.83 : y;
        const wide = name === 'jump' || name === 'fall';
        cam.fov = wide ? 52 : 42;
        if (match) {
          const target = hero.pos.clone().setY(y + 0.95);
          const closest = cam.position.clone();
          let longest = 0;
          for (let k = 0; k < 8; k++) {
            const angle = 0.59 + k * Math.PI / 4;
            cam.position.set(x + 3.85 * Math.sin(angle), y + 2.2, z + 3.85 * Math.cos(angle));
            const trace = world.col.traceRay(target, cam.position, createTrace());
            if (trace.fraction > longest) {
              longest = trace.fraction;
              closest.copy(trace.endPos);
            }
            if (longest === 1) break;
          }
          cam.position.copy(closest);
          if (longest < 1) cam.position.lerp(target, 0.1);
          cam.lookAt(x, y + 0.95, z);
        } else if (fx) {
          cam.fov = 74;
          cam.position.set(0, 6.1, 15.75);
          cam.lookAt(0, 0.8, 11);
        } else {
          const dx = ({ ramp: 3, stairs: -2.95, pad: 1.9, edge: 2, death: 2.45, fall: 3.5, idle: 1.2 })[name] ?? 0;
          const dz = name === 'stairs' ? 1.4 : name === 'ramp' ? 0.6 : name === 'edge' ? 2.55 : name === 'death' ? 2.25 : name === 'fall' ? 1.65 : wide ? 4 : 3.2;
          cam.position.set(x + dx, h + (name === 'stairs' ? 2.7 : 1.42), z + dz);
          cam.lookAt(x, h + 0.87, z);
        }
        cam.updateProjectionMatrix();
        gr.render();
        frames.push(gr.renderer.domElement.toDataURL('image/jpeg', 0.94).split(',')[1]);
        if (frames.length === 1) {
          const stats = { ...gr.stats() };
          children.forEach(m => m.visible = false);
          gr.render();
          calls = stats.calls - gr.stats().calls;
          triangles = stats.triangles - gr.stats().triangles;
          children.forEach(m => m.visible = true);
        }
      }
      const end = hero.pos.toArray();
      if (name === 'seven' && (calls > 12 || triangles > 7 * 1500)) throw Error('Bot budget exceeded');
      let timing;
      if (name === 'seven') {
        // Seven live actors on a clear strip, reversing every 60 frames.
        for (const [i, a] of world.actors.entries()) {
          a.alive = a.grounded = true;
          a.pos.set(i - 4, 0.001, 11.5);
          a.vel.set(0, 0, 0);
          a.weapon = WEAPON_ORDER[i % 5];
        }
        const times = [];
        for (let run = 0; run < 25; run++) {
          const t = performance.now();
          for (let i = 0; i < 500; i++) {
            for (const a of world.actors) a.pos.x += ((run * 500 + i) % 120 < 60 ? 1 : -1) * 0.045;
            bots.sync(world, 1);
            bots.update(1 / 90);
          }
          times.push((performance.now() - t) / 500);
        }
        times.sort((a, b) => a - b);
        timing = { medianMs: times[12], p95Ms: times[23] };
      }
      fx?.dispose();
      bots.dispose();
      return { frames, events, calls, triangles, timing, begin, step, end };
    };
  });
  for (const name of ['forward','side','strafe','reverse','backward','jump','pad','fall','ramp','stairs',
    'pulse','shotgun','plasma','rocket','rail','death','seven','match-foundry','idle','match-reactor','edge','match-spire','match-temple','match-district','match-archive','match-caravan','match-caldera','match-meridian','match-canyon']) {
    if (process.argv[3] && !new RegExp(process.argv[3]).test(name)) continue;
    const { frames, ...stats } = await page.evaluate(s => window.capture(s), name);
    if (errors.length) throw Error(errors.join('\n'));
    mkdirSync(dir + '/' + name, { recursive: true });
    frames.forEach((f, i) => writeFileSync(dir + '/' + name + '/' + String(i).padStart(3, '0') + '.jpg', Buffer.from(f, 'base64')));
    writeFileSync(dir + '/' + name + '.json', JSON.stringify(stats, null, 2));
    console.log(name, JSON.stringify(stats));
  }
} finally {
  await browser?.close();
  await server.close();
}
