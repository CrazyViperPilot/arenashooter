// Deterministic lighting plates using the game renderer, no game loop or HUD.
// npm run screenshots:lighting -- <label> [preset regexp] [shot regexp] [map regexp]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const label = process.argv[2] ?? 'current';
if (!/^[\w-]+$/.test(label)) throw Error('Expected a simple output label');
const dir = 'test-results/lighting/' + label;
mkdirSync(dir, { recursive: true });

// Eye, target, optional bot positions on the floor. Seven weapon poses in the staged crossfire.
const shots = {
  foundry: {
    furnace: [[1,8.5,0],[0,6.9,-20]],
    fans: [[2,8.55,0],[0,7.3,20]],
    cargo: [[-6,8.5,-1],[-20,6.5,3]],
    pressure: [[7,8.5,0],[20,6,-5]],
    casting: [[1,-0.95,1],[0.2,-1,-5.7]],
    overview: [[-14,5,14],[1,5,-12]],
    ceiling: [[0,2,6],[1,11,-7]],
    hearth: [[-4.1,5.1,-7.2],[0,7.2,-19]],
    refinery: [[7.35,1.58,4.6],[-1.3,4.06,-14]],
    hoist: [[-7,5.05,16],[3,8.05,12.85]],
    // Head cameras at the nearest fixed tick to each launch apex.
    pitNorth: [[-3,11.6003,-1.3043],[-1,7,0]],
    pitSouth: [[3,11.6003,1.3043],[1,7,0]],
    cornerNE: [[15.3432,7.6005,-15.3432],[17.5,3.5,-17.5]],
    cornerSW: [[-15.3432,7.6005,15.3432],[-17.5,3.5,17.5]],
    bridge: [[-12.5,1.6,5],[0,5,0]],
    pit: [[16.5,5.2,9],[-1,-1,0]],
    up: [[-4,-1,3],[1,1,-5]],
    corridor: [[-18,1.5,-10],[-17,1,3]],
    steel: [[-18.3,5,4],[-20,5,3.3]],
    grate: [[4,8.25,0],[5,7,0]],
    bot: [[-13,1.5,-4],[-17.6,1,-4],[[-17.6,0,-4]]],
    fight: [[0,1.6,-15],[0,1,-10], [[-4,0,-12],[-2,0,-10],[0,0,-9.5],[2,0,-11],[4,0,-10],[-1,0,-8],[5,0,-8]]],
  },
  reactor: {
    // 60 Hz simulation, centre launches at rest, 1.6 m camera.
    apexEast: [[6.1622,11.1002,0],[0,8,0],[],true],
    apexWest: [[-6.1622,11.1002,0],[0,8,0],[],true],
    apexNW: [[-14.716,7.1005,-6.1577],[-18.5,4,-6],[],true],
    apexSE: [[14.716,7.1005,6.1577],[18.5,4,6],[],true],
    mega: [[-3,9.6,2.3],[0,8.76,0],[],true],
    armor: [[-7.5,0.1,4],[-6.75,-0.45,0],[],true],
    station: [[18.8,5.6,-0.2],[19,5.3,-7],[],true],
    fusion: [[12.2,1.6,3.8],[0,4.4,0]],
    crown: [[-3,9.6,2],[2,15,-3]],
    deck: [[-6.3,11.1,0],[1,8,0]],
    control: [[-2,9.6,1],[0,8.5,-21]],
    lock: [[2,9.6,0],[0,8.6,21]],
    cryo: [[4,9.6,1],[21,8.5,0]],
    power: [[-4,9.6,-1],[-21,8.5,0]],
    trench: [[-7.5,0.1,4],[-5,0.6,-5]],
    span: [[8.9,1.6,-11],[0,4.4,-9]],
    diagonal: [[11,5.6,-11],[20,8,-20]],
    approach: [[0,5.6,17],[0,8,0]],
    core: [[15,1.6,-8.8],[0,4,0]],
    gallery: [[19.5,5.6,-15],[0,2,0]],
    ramp: [[0,1.5,-14],[0,2,-4]],
    tiles: [[11,1.2,-2.6],[12,0,-2]],
    bot: [[15,1.5,2],[10,1,1],[[10,0,1]]],
    fight: [[15,1.6,-1],[10,1,0], [[10,0,-3],[11,0,-2],[10,0,-1],[11,0,0],[10,0,1],[12,0,2],[10,0,3]]],
  },
  spire: {
    island: [[12.5,1.6,20.5],[0,4,0]],
    bot: [[15,1.2,-15],[10,1.1,-15],[[10,0,-15]]],
    orbit: [[-6.1,4.6,-7.3],[0,2.1,0],[],true],
    route: [[8.9,4.6,12.7],[5.8,2.76,8.5],[],true],
    coils: [[9,-2.5,6.1],[16,-3.3,17],[],true],
    medical: [[-1.6,-2.8,10.5],[0,-1.7,16.5],[],true],
    shield: [[1.6,-2.8,-10.5],[0,-1.7,-16.5],[],true],
    barrels: [[-10.5,-2.8,-1.6],[-16.5,-1.7,0],[],true],
    capacitor: [[10.5,-2.8,1.6],[16.5,-1.7,0],[],true],
    duel: [[0,7.6,4.89],[0,7.3,1.6], [[2.74,6,1.46],[0,6,1.64]],true,true],
    spawn: [[20.5,1.6,12.5],[0,1.6,0],[],true],
    approach: [[-6.2,4.6,11.4],[0,5,0],[],true],
    ramp: [[18.1,1.6,12.5],[9,2,12.5],[],true],
    bridge: [[-9.85,1.6,16.5],[2,0.2,16.5],[],true],
    mega: [[-4.9,1.6,13],[0,-0.05,16.5],[],true],
    armor: [[4.9,1.6,-13],[0,-0.05,-16.5],[],true],
    plasma: [[12.2,1.4,4],[16.5,-0.25,0],[],true],
    shotgun: [[-12.2,1.4,-4],[-16.5,-0.25,0],[],true],
    tower: [[1.8,1.6,13.4],[0,2.4,0],[],true],
    underside: [[7,-4,7],[0,1,0],[],true],
    crown: [[3.842632,9.600306,4.801655],[0,8.5,0],[],true],
    rail: [[2.5,16.6005,0],[0,11,-0.65],[],true],
    above: [[-1.6,12.6,1.7],[-12,0,10],[],true],
    field: [[1.5,-2,8],[15,-2,16],[],true],
    deck: [[-3.85,7.6,4.4],[1,7.1,0],[],true],
    fight: [[20.5,1.6,11.3],[15,1,14.9], [[14,0,10.5],[15.9,0,11.6],[13.2,0,14.6],[15.6,0,14.9],[16.65,0,15.2],[17.55,0,16.3],[18.8,0,17.1]],true],
    contrast: [[-4.7,7.6,3.8],[0,7.2,0], [[-1.15,6,1.6],[2.98,6,0.72]],true,true],
  },
};
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 4198, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/pose.html', route => route.fulfill({ contentType: 'text/html', body: '<body style="margin:0"></body>' }));
  await page.goto(server.resolvedUrls.local[0] + 'pose.html');
  await page.evaluate(async () => {
    const { GameRenderer } = await import('/src/render/Renderer.ts');
    const { LevelView } = await import('/src/render/LevelView.ts');
    const { buildColliders } = await import('/src/maps/builders/colliders.ts');
    const { CollisionWorld } = await import('/src/sim/collision/CollisionWorld.ts');
    const { BotViews } = await import('/src/render/BotViews.ts');
    const { createPickupStates } = await import('/src/sim/pickups.ts');
    const { JumpPadViews } = await import('/src/render/JumpPadViews.ts');
    const { createPadStates } = await import('/src/sim/jumpPads.ts');
    const { BOT_ROSTER } = await import('/src/config/botNames.ts');
    const { PickupViews } = await import('/src/render/PickupViews.ts');
    const { Particles } = await import('/src/render/effects/Particles.ts');
    const { GlowSprites } = await import('/src/render/effects/GlowSprites.ts');
    const { FloorDiscs } = await import('/src/render/effects/FloorDiscs.ts');
    const { Beams } = await import('/src/render/effects/Beams.ts');
    const { EventBus } = await import('/src/core/events.ts');
    const { MAPS } = await import('/src/maps/registry.ts');
    const { THEMES } = await import('/src/render/themes.ts');
    const { WEAPON_ORDER } = await import('/src/core/types.ts');
    const { setLevelTime } = await import('/src/render/materials.ts');
    const { setBotPalette, botColor } = await import('/src/config/botNames.ts');
    const gr = new GameRenderer(document.body);
    const cam = gr.camera;
    gr.scene.onBeforeRender = () => {}; // manual clock
    let level;
    window.loadArena = async ([map, preset]) => {
      gr.releasePrograms();
      level?.dispose();
      gr.setEnvironment(THEMES[map]);
      setBotPalette('standard', map);
      const start = performance.now();
      level = new LevelView(MAPS[map], preset);
      const buildMs = performance.now() - start;
      gr.scene.add(level.group);
      await gr.precompile();
      return { map, preset, buildMs, bakeMs: level.bake.ms, calls: level.meshes.length, triangles: level.triangleCount };
    };
    window.capture = ([[eye, target, positions = [], showItems = false, originalColours = false], step]) => {
      const actors = positions.map(([x,y,z], i) => {
        const pos = { x,y,z };
        return {
          kind: 'bot', id: i+1, alive: true, pos, prevPos: pos, vel: { x:0, y:0, z:0 },
          weapon: WEAPON_ORDER[i%5], color: originalColours ? BOT_ROSTER[i+3].color : botColor(positions.length === 1 ? 3 : i),
          viewYaw: Math.atan2(x-eye[0],z-eye[2]), viewPitch: 0,
        };
      });
      const bots = new BotViews(gr.scene, new EventBus(), { map: level.map, col: new CollisionWorld(buildColliders(level.map)) });
      bots.sync({ actors }, 1);
      cam.position.set(...eye);
      cam.position.x += step * 0.065;
      cam.lookAt(...target);
      cam.updateMatrixWorld();
      const resources = [];
      if (showItems) {
        const particles = new Particles(gr.scene);
        const items = new PickupViews(gr.scene,cam,particles,new EventBus());
        const glow = new GlowSprites(gr.scene,particles.atlas);
        const discs = new FloorDiscs(gr.scene);
        resources.push(items,glow,discs,particles);
        const pickups = createPickupStates(level.map);
        for (const item of pickups) item.available = true;
        items.update(2);
        items.sync({ pickups, time: 2 },1);
        glow.begin();
        discs.begin(2);
        if (level.map.id === 'spire') {
          const pads = new JumpPadViews(particles,new EventBus());
          pads.sync({ map: level.map, pads: createPadStates(level.map) },1);
          pads.update(2);
          pads.write(discs,glow);
          resources.push(pads);
        }
        items.write(glow,discs);
        glow.end();
        discs.end();
      }
      const beams = new Beams(gr.scene,cam);
      if (positions.length === 7) {
        for (const i of [1,4]) {
          const [x,y,z] = positions[i];
          beams.spawn(x,y+1.25,z,eye[0]+(i-2),eye[1]-0.3,eye[2],{
            color: i===1 ? 0x55ddff : 0xff9922, width:0.055, life:0.15, speed:0, streakLen:0, alpha:0.9,
          });
        }
        beams.update(0.02);
      }
      setLevelTime(2 + step/30);
      gr.render();
      const image = gr.renderer.domElement.toDataURL('image/jpeg',0.94);
      const stats = { ...gr.stats() };
      for (const resource of resources) resource.dispose();
      beams.dispose();
      bots.dispose();
      return { image, stats };
    };
  });
  const results = [];
  for (const preset of ['balanced','performance','quality']) {
    if (!new RegExp(process.argv[3] ?? '').test(preset)) continue;
    for (const [map, views] of Object.entries(shots)) {
      if (!new RegExp(process.argv[5] ?? '').test(map)) continue;
      const row = await page.evaluate(args => window.loadArena(args), [map,preset]);
      results.push(row);
      for (const [name, view] of Object.entries(views)) {
        if (!new RegExp(process.argv[4] ?? '').test(name)) continue;
        const motion = ['grate','tiles','bridge'].includes(name) && preset==='balanced';
        for (let step=0; step < (motion ? 5 : 1); step++) {
          const { image, stats } = await page.evaluate(args => window.capture(args), [view, step]);
          if (errors.length) throw Error(errors.join('\n'));
          if (stats.programs > 24 || stats.triangles > 150000 || stats.calls > 80) throw Error(JSON.stringify(stats));
          if (name === 'fight') row.fight = stats;
          const path = [preset,map,name].join('-') + (step ? '-' + step : '');
          writeFileSync(dir + '/' + path + '.jpg', Buffer.from(image.split(',')[1], 'base64'));
        }
      }
      console.log(JSON.stringify(row));
      writeFileSync(dir + '/metrics.json',JSON.stringify(results,null,2));
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
