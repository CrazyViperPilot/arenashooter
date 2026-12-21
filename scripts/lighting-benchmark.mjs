// Compare the current checkout with a local reference checkout. Both need
// dependencies installed. Only warm CPU construction is measured here.
import { deepStrictEqual } from 'node:assert';
import { resolve } from 'node:path';
import { createServer } from 'vite';

if (!process.argv[2]) throw Error('Usage: node scripts/lighting-benchmark.mjs <reference checkout>');
const ids = ['foundry', 'reactor', 'spire'];
const profiles = ['performance', 'balanced', 'quality'];
const versions = [];

async function read(root) {
  const server = await createServer({
    root, configFile: false, optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  try {
    const { MAPS } = await server.ssrLoadModule('/src/maps/registry.ts');
    const { buildColliders } = await server.ssrLoadModule('/src/maps/builders/colliders.ts');
    const { LevelView } = await server.ssrLoadModule('/src/render/LevelView.ts');
    return { MAPS, buildColliders, LevelView };
  } finally {
    await server.close();
  }
}

versions.push(await read(resolve(process.argv[2])), await read(process.cwd()));
for (const id of ids) {
  const snapshots = versions.map(({ MAPS, buildColliders }) => {
    const { prims, lights, ...gameplay } = MAPS[id];
    // Compare actual generated brushes and data across independent module instances.
    return JSON.parse(JSON.stringify({ ...gameplay, brushes: buildColliders(MAPS[id]) }));
  });
  deepStrictEqual(snapshots[0], snapshots[1], id + ' gameplay or collision changed');
  console.log(id, snapshots[0].brushes.length, 'unchanged collision brushes');
}

const samples = [];
for (let run = 0; run < 8; run++) {
  for (const version of run % 2 ? [0, 1] : [1, 0]) {
    const { LevelView, MAPS } = versions[version];
    for (const profile of profiles) {
      for (const id of ids) {
        const start = performance.now();
        const level = new LevelView(MAPS[id], profile);
        const build = performance.now() - start;
        if (run > 0) samples.push({ version, profile, id, build, bake: level.bake.ms });
        level.dispose();
      }
    }
  }
}
for (const profile of profiles) {
  for (const id of ids) {
    const median = (key, version) => {
      const rows = samples.filter(r => r.version === version && r.id === id && r.profile === profile);
      return Math.round(rows.map(r => r[key]).sort((a, b) => a - b)[3]);
    };
    console.log(JSON.stringify({ profile, id, bake: [median('bake', 0), median('bake', 1)], build: [median('build', 0), median('build', 1)] }));
  }
}
