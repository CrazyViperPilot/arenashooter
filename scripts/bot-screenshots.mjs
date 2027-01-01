// Fixed poses in the actual game renderer. Vite serves source modules to the test page only.
// As with screenshots.mjs, put Playwright on NODE_PATH. No hooks in the shipping game.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const label = process.argv[2] ?? 'current';
if (!/^[\w-]+$/.test(label)) throw Error('Expected a simple output label');
const dir = 'test-results/bots/' + label;
mkdirSync(dir, { recursive: true });

const shots = [
  { name: 'close', angle: -30, distance: 2, eye: 1.49, target: 1.37, fov: 25 },
  ...[0, 90, 180, -46, -90].map((angle, i) => ({
    name: ['front', 'side', 'back', 'three-quarter', 'support'][i], angle, distance: 3, fov: 38,
  })),
  ...[-32, 0, 32].map(pitch => ({
    name: 'weapons-' + (pitch === 0 ? 'level' : pitch > 0 ? 'up' : 'down'), count: 5, angle: -55, distance: 5.3, fov: 40, pitch,
  })),
  { name: 'palette', count: 7, angle: 12, distance: 6.4, fov: 41, patterns: true },
];
for (const map of ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy']) {
  shots.push({ name: map, map, count: 5, angle: 24, distance: 4.7, fov: 43 });
  for (const distance of [2, 5, 10, 15, 25]) {
    shots.push({ name: map + '-' + distance, map, count: 3, distance, fov: 75, range: true });
  }
}
shots.push({ name: 'district-colorblind', map: 'district', count: 5, angle: 24, distance: 4.7, fov: 43, patterns: true });
shots.push({ name: 'caravan-colorblind', map: 'caravan', count: 5, angle: 24, distance: 4.7, fov: 43, patterns: true });
shots.push({ name: 'caldera-colorblind', map: 'caldera', count: 5, angle: 24, distance: 4.7, fov: 43, patterns: true });
shots.push({ name: 'meridian-colorblind', map: 'meridian', count: 5, angle: 24, distance: 4.7, fov: 43, patterns: true });
shots.push({ name: 'canyon-colorblind', map: 'canyon', count: 5, angle: 24, distance: 4.7, fov: 43, patterns: true });
shots.push({ name: 'academy-colorblind', map: 'academy', count: 5, angle: 24, distance: 4.7, fov: 43, patterns: true });
shots.push({ name: 'archive-colorblind', map: 'archive', count: 5, angle: 24, distance: 4.7, fov: 43, patterns: true });
shots.push({ name: 'temple-colorblind', map: 'temple', count: 5, angle: 24, distance: 4.7, fov: 43, patterns: true });

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 4196, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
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
    const { BotViews, botPartTriangles } = await import('/src/render/BotViews.ts');
    const { EventBus } = await import('/src/core/events.ts');
    const { MAPS } = await import('/src/maps/registry.ts');
    const { THEMES } = await import('/src/render/themes.ts');
    const { WEAPON_ORDER } = await import('/src/core/types.ts');
    const { setBotPalette, botColor } = await import('/src/config/botNames.ts');
    const gr = new GameRenderer(document.body);
    const cam = gr.camera;
    let level;
    const rad = Math.PI / 180;
    window.capture = ({ map = 'foundry', count = 1, angle, pitch = 0, distance, fov, range, patterns, eye = 1.12, target = 0.91 }) => {
      if (level?.map.id !== map) {
        level?.dispose();
        gr.setEnvironment(THEMES[map]);
        level = new LevelView(MAPS[map]);
        if (map === 'temple') { // its only 25 m lane runs along x, the cameras look along z; level matrices are frozen
          level.group.rotation.y = Math.PI / 2;
          level.group.updateMatrix();
          level.group.updateMatrixWorld(true);
        }
        gr.scene.add(level.group);
        gr.environment.ensureEnvMap(gr.renderer);
        gr.scene.onBeforeRender = () => {}; // freeze animated level trim at t=0
      }
      const [x, y, z] = {
        foundry: range ? [0, 0, -12] : [0, 0, 11.5],
        reactor: range ? [18.5, 4, -12] : [0, 4, -18.5],
        spire: range ? [17.45, 0, -12] : [18.4, 0, -10.6],
        temple: range ? [1.5, 0, -12] : [0.2, 0, -12],
        district: range ? [0, 0, -12] : [0, 0, 11.5],
        archive: range ? [0, 9, -12] : [9.6, 0, -1.2],
        caravan: range ? [19, 4.5, -5] : [1.6, 0, 7.2],
        caldera: range ? [-9, 0, -9] : [-12.6, 0, 0],
        meridian: range ? [9.4, 0, -10.4] : [10, 0, 14.2],
        canyon: range ? [18.6, 3.6, -8] : [3, 7.8, -17.4],
        academy: range ? [10.6, 4.2, -11] : [10.6, 4.2, 2.6],
      }[map];
      setBotPalette(patterns ? 'colorblind' : 'standard', map);
      const actors = Array.from({ length: count }, (_, i) => {
        const pos = { x: x + (i - (count - 1) / 2) * (range ? 1.21 : 0.99), y, z };
        return {
          kind: 'bot', id: i + 1, alive: true, scale: 1, orb: 0, pos, prevPos: pos, vel: { x: 0, y: 0, z: 0 },
          weapon: WEAPON_ORDER[i % 5], color: botColor(i),
          viewYaw: Math.PI + (range ? i * 90 : angle) * rad, viewPitch: pitch * rad,
        };
      });
      const bots = new BotViews(gr.scene, new EventBus(), { map: level.map, col: new CollisionWorld(buildColliders(level.map)) });
      bots.setPatterns(!!patterns);
      bots.sync({ actors }, 1);
      cam.fov = fov;
      cam.updateProjectionMatrix();
      cam.position.set(x, y + (range ? 1.6 : eye), z + distance);
      cam.lookAt(x, y + target, z);
      gr.render();
      const png = gr.renderer.domElement.toDataURL();
      const { calls, triangles } = gr.stats();
      bots.dispose();
      gr.render();
      return { png, body: botPartTriangles(), calls: calls - gr.stats().calls, triangles: triangles - gr.stats().triangles };
    };
  });
  for (const shot of shots) {
    if (process.argv[3] && !new RegExp(process.argv[3]).test(shot.name)) continue;
    const { png, ...stats } = await page.evaluate(s => window.capture(s), shot);
    if (errors.length) throw Error(errors.join('\n'));
    writeFileSync(dir + '/' + shot.name + '.png', Buffer.from(png.split(',')[1], 'base64'));
    console.log(shot.name, stats);
  }
} finally {
  await browser?.close();
  await server.close();
}
