// Compare the current checkout with a local reference checkout. Both need
// dependencies installed. Only warm CPU construction is measured here.
import { deepStrictEqual } from 'node:assert';
import { resolve } from 'node:path';
import { Raycaster, Vector3 } from 'three';
import { createServer } from 'vite';

if (!process.argv[2]) throw Error('Usage: node scripts/lighting-benchmark.mjs <reference checkout> [--check-layout]');
// Layout-only verification also compares nav and lights. Package 3's
// timing mode still permits intentional lighting changes.
const layoutOnly = process.argv.includes('--check-layout');
const ids = ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'];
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
    const { generateNavGraph } = await server.ssrLoadModule('/src/ai/navgraph/generate.ts');
    const { CollisionWorld } = await server.ssrLoadModule('/src/sim/collision/CollisionWorld.ts');
    return { MAPS, buildColliders, LevelView, generateNavGraph, CollisionWorld };
  } finally {
    await server.close();
  }
}

versions.push(await read(resolve(process.argv[2])), await read(process.cwd()));
// An arena that the reference does not know yet has nothing to be compared with.
for (const id of [...ids]) if (!versions[0].MAPS[id]) { console.log(id, 'is new: not in the reference'); ids.splice(ids.indexOf(id), 1); }
for (const id of layoutOnly ? [...ids, 'proto'] : ids) {
  const snapshots = versions.map(({ MAPS, buildColliders, generateNavGraph, CollisionWorld }) => {
    const { prims, lights, ...gameplay } = MAPS[id];
    const brushes = buildColliders(MAPS[id]);
    if (layoutOnly) {
      const { nodes, links } = generateNavGraph(MAPS[id], new CollisionWorld(brushes));
      Object.assign(gameplay, { lights, nodes, links });
    }
    // Compare actual generated brushes and data across independent module instances.
    return JSON.parse(JSON.stringify({ ...gameplay, brushes }));
  });
  deepStrictEqual(snapshots[0], snapshots[1], id + ' gameplay or collision changed');
  console.log(id, snapshots[0].brushes.length, 'unchanged collision brushes');
  if (layoutOnly) console.log(id, snapshots[0].nodes.length, 'nodes,', snapshots[0].links.length, 'links unchanged');
}

// A gameplay ray ignores non-colliding panels. Test the actual rendered
// triangles too, from each spawn to torso height over every pickup.
function visibility({ MAPS, LevelView }, id, quality) {
  const level = new LevelView(MAPS[id], quality);
  const rays = [];
  for (const spawn of MAPS[id].spawns) {
    const eye = new Vector3(...spawn.pos);
    eye.y += 1.6;
    for (const spot of MAPS[id].pickups) {
      const target = new Vector3(...spot.pos);
      target.y += 1.35;
      const ray = new Raycaster(eye, target.clone().sub(eye).normalize(), 0.05, eye.distanceTo(target) - 0.05);
      rays.push(!ray.intersectObjects(level.meshes, false).length);
    }
  }
  level.dispose();
  return rays;
}

if (layoutOnly) {
  for (const quality of ['balanced', 'performance']) {
    for (const id of ids) {
      const [before, after] = versions.map(v => visibility(v, id, quality));
      deepStrictEqual(after, before, quality + ' ' + id + ' sightlines changed');
      console.log(quality, id, before.length, 'sightlines unchanged,', before.filter(Boolean).length, 'clear');
    }
  }
  process.exit(0);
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
