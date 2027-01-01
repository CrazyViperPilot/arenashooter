// Arena preview images for the menus (arena cards, lobby viewport, loading screen), rendered by the game's own renderer
// from the shipped arenas in the quality preset: geometry, baked light, items and jump pads exactly as in a match.
//   node scripts/arena-previews.mjs [map regexp]                 writes public/previews/<id>.jpg
//   node scripts/arena-previews.mjs [map regexp] --try=<file> --out=<dir>   candidate cameras ({ map: { name: shot } })
// Run it again after an arena changed its looks. The images are drawn at twice the size and scaled down.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const value = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const only = new RegExp(args.find((a) => !a.startsWith('--')) ?? '');
const port = Number(value('port') ?? 4220);
const out = value('out') ?? 'public/previews';
const WIDTH = 1280, HEIGHT = 800, QUALITY = 0.86;

// Eye, target, vertical field of view, clock for the animated materials. Every view stands where a player can look from.
const SHOTS = {
  foundry: { eye: [1.5, -0.7, 3.2], at: [-0.1, 1.1, -9], fov: 74 }, // glowing melt in the pit, blast furnace above it
  reactor: { eye: [13.8, 5.7, 6.3], at: [-1, 6.6, 0], fov: 80 }, // fusion core in its trench, magnet ring overhead
  spire: { eye: [20.5, 3.4, 13.5], at: [0, 4.1, 0], fov: 52 }, // floating islands, gravity spindle, planet
  temple: { eye: [6.9, 6.1, 6.4], at: [-1, 8.4, -1], fov: 85 }, // wind wheel over the hall, turbine column
  district: { eye: [17, 5.6, 1.8], at: [0, 6, -0.6], fov: 75 }, // neon street, footbridge, hologram fish
  archive: { eye: [9.4, 9.4, -9.4], at: [0, 4.9, 0], fov: 78 }, // globe over the flooded reading room, dome
  caravan: { eye: [-17.6, 6.4, 17.2], at: [-0.6, 6.6, 0], fov: 66 }, // broken freighter, wind wheel, torn engine
  meridian: { eye: [11.6, 1.7, 16.2], at: [1.2, 6.2, 0], fov: 76 }, // courtyard, observatory with the telescope, northern lights
  caldera: { eye: [7.2, 5.4, 13.2], at: [0.5, 7, 0], fov: 76 }, // rock needle with the lava fall, six levels around the shaft
  canyon: { eye: [15.6, 9.4, 13.2], at: [0, 5.4, -2.5], fov: 74 }, // rock arch over the turquoise river, skywalk, table mountains
  academy: { eye: [6.6, 5.9, 17.2], at: [-2, 7.4, -6], fov: 76 }, // great hall under candles and stars, high bridge, moon
  highline: { eye: [-14, 45.7, 12.5], at: [3, 45.5, -4], fov: 72 }, // roof, beam over the abyss, crane, city
};
const candidates = value('try');
const jobs = Object.entries(candidates ? JSON.parse(readFileSync(candidates, 'utf8')) : Object.fromEntries(Object.entries(SHOTS).map(([m, s]) => [m, { [m]: s }])));

mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port, strictPort: true, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: WIDTH * 2, height: HEIGHT * 2 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/preview.html', (r) => r.fulfill({ contentType: 'text/html', body: '<body style="margin:0"></body>' }));
  await page.goto(server.resolvedUrls.local[0] + 'preview.html');
  await page.evaluate(async ([w, h, q]) => {
    const load = (p) => import(p);
    const { GameRenderer } = await load('/src/render/Renderer.ts');
    const { LevelView } = await load('/src/render/LevelView.ts');
    const { PickupViews } = await load('/src/render/PickupViews.ts');
    const { JumpPadViews } = await load('/src/render/JumpPadViews.ts');
    const { Particles } = await load('/src/render/effects/Particles.ts');
    const { GlowSprites } = await load('/src/render/effects/GlowSprites.ts');
    const { FloorDiscs } = await load('/src/render/effects/FloorDiscs.ts');
    const { createPickupStates } = await load('/src/sim/pickups.ts');
    const { createPadStates } = await load('/src/sim/jumpPads.ts');
    const { EventBus } = await load('/src/core/events.ts');
    const { MAPS } = await load('/src/maps/registry.ts');
    const { THEMES } = await load('/src/render/themes.ts');
    const { SkylineView } = await load('/src/render/course/SkylineView.ts');
    const { CourseView } = await load('/src/render/course/CourseView.ts');
    const { createClimbState } = await load('/src/sim/climb.ts');
    const { DEFAULT_MATCH } = await load('/src/config/match.ts');
    const { CollisionWorld } = await load('/src/sim/collision/CollisionWorld.ts');
    const { buildColliders } = await load('/src/maps/builders/colliders.ts');
    const { setLevelTime } = await load('/src/render/materials.ts');
    const gr = new GameRenderer(document.body), cam = gr.camera;
    gr.scene.onBeforeRender = () => {}; // manual clock
    const small = document.createElement('canvas');
    small.width = w; small.height = h;
    const ctx = small.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    let level, course = [];
    window.loadArena = async (id) => {
      gr.releasePrograms();
      level?.dispose();
      for (const c of course) c.dispose();
      course = [];
      gr.setEnvironment(THEMES[id]);
      level = new LevelView(MAPS[id], 'quality');
      gr.scene.add(level.group);
      if (MAPS[id].course) {
        const sky = new SkylineView(THEMES[id].sky.day), way = new CourseView(gr.scene, createClimbState(MAPS[id], new CollisionWorld(buildColliders(MAPS[id])), { ...DEFAULT_MATCH, mode: 'climb', mapId: id }), 'quality');
        gr.scene.add(sky.mesh);
        way.sync(1, 0, cam.position);
        course = [sky, way];
      }
      await gr.precompile();
    };
    window.plate = ({ eye, at, fov, time }) => {
      cam.fov = fov;
      cam.updateProjectionMatrix();
      cam.position.set(...eye);
      cam.lookAt(...at);
      cam.updateMatrixWorld();
      const particles = new Particles(gr.scene);
      const items = new PickupViews(gr.scene, cam, particles, new EventBus());
      const glow = new GlowSprites(gr.scene, particles.atlas), discs = new FloorDiscs(gr.scene);
      const pads = new JumpPadViews(particles, new EventBus());
      const pickups = createPickupStates(level.map);
      for (const p of pickups) p.available = true;
      items.update(time);
      items.sync({ map: level.map, pickups, time, powerup: { slot: -1, changeAt: 0 } }, 1);
      pads.sync({ map: level.map, pads: createPadStates(level.map) }, 1);
      pads.update(time);
      glow.begin();
      discs.begin(time);
      pads.write(discs, glow);
      items.write(glow, discs);
      glow.end();
      discs.end();
      setLevelTime(time);
      gr.render();
      ctx.drawImage(gr.renderer.domElement, 0, 0, w, h);
      const image = small.toDataURL('image/jpeg', q);
      for (const r of [items, pads, glow, discs, particles]) r.dispose();
      return image;
    };
  }, [WIDTH, HEIGHT, QUALITY]);
  for (const [map, shots] of jobs) {
    if (!only.test(map)) continue;
    await page.evaluate((id) => window.loadArena(id), map);
    for (const [name, shot] of Object.entries(shots)) {
      const image = await page.evaluate((s) => window.plate(s), { fov: 70, time: 2, ...shot });
      if (errors.length) throw Error(errors.join('\n'));
      const bytes = Buffer.from(image.split(',')[1], 'base64');
      writeFileSync(`${out}/${name}.jpg`, bytes);
      console.log(`${out}/${name}.jpg ${(bytes.length / 1024).toFixed(0)} KB`);
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
