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

// Polar position in the archive: degrees (0 east, 90 north), metres outwards, height, metres sideways.
const pol = (deg, r, y, t = 0) => {
  const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
  return [+(r * c + t * s).toFixed(3), y, +(-r * s + t * c).toFixed(3)];
};
/** Seven bots along the middle line of an aisle between two shelf rows. */
const aisle = (deg) => [12.6, 13.4, 14.4, 15.6, 16.6, 17.8, 19.2].map((r, i) => pol(deg, r, 0, (i % 3 - 1) * (0.2 + r * 0.055)));

// Eye, target, optional bot positions on the floor. Seven weapon poses in the staged crossfire.
const shots = {
  foundry: {
    ego: [[-12.5,1.6,5],[0,4,0],[],true,false,'ego'],
    spill: [[0,-0.9,-1.9],[0,-2.16,-5.48], [[-3.6,-2.5,-4.85],[-2.2,-2.5,-4.95],[-1.3,-2.5,-4.6],[0,-2.5,-4.9],[1.3,-2.5,-4.85],[2.5,-2.5,-4.7],[3.6,-2.5,-4.8]],false,false,'spill'],
    melt: [[0,-0.9,1.9],[0,-1.46,-4.2], [[-4,-2.5,-4.2],[-2.8,-2.5,-3],[-1.4,-2.5,-4],[0,-2.5,-3.7],[1.45,-2.5,-4],[2.8,-2.5,-3.5],[4,-2.5,-4]],true],
    blast: [[0,1.6,-7.2],[0,2.1,-15], [[-4,0,-13],[-2.8,0,-14],[-1.5,0,-12],[0,0,-13],[1.5,0,-12],[2.8,0,-13],[4,0,-11]],true],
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
    ego: [[15,1.6,-8.8],[0,4,0],[],true,false,'ego'],
    white: [[9,1.6,-5.7],[13.5,1.1,-5.5], [[12.4,0,-9.6],[12.6,0,-8.25],[12,0,-6.8],[12,0,-5.55],[12,0,-4.3],[12.6,0,-3],[12.4,0,-1.7]],true],
    tank: [[10,1.6,4.7],[13.5,1.48,5.5],[],true],
    access: [[18.3,5.6,7.8],[19,4.35,3.8],[],true],
    porcelain: [[16.9,5.6,0],[20.6,5.1,0], [[19.8,4,-3.6],[20,4,-2.4],[19.4,4,-1.2],[20,4,0],[19.4,4,1.2],[20,4,2.4],[19.8,4,3.6]],true],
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
    ego: [[-12.5,1.609,-20.5],[0,1.6,0],[],true,false,'ego'],
    spindle: [[0,7.6,4.89],[0,7.3,1.6], [[3.65,6,1.8],[2.45,6,0.15],[1.3,6,1.65],[0,6,1.64],[-1.25,6,1.7],[-2.45,6,0.15],[-3.65,6,1.8]],true],
    pad: [[8.9,4.6,12.7],[5.8,3.76,8.5], [[4,3,10],[4.3,3,8.5],[5,3,7],[6,3,8.5],[7,3,9],[7.8,3,7],[8.9,3,8]],true],
    launcher: [[-1.6,7.3,4.55],[0,6.85,3.6],[],true],
    // Broadside views at the same spin phase as the traversal cameras.
    railPickup: [[0.32,12.22,-0.29],[0,11.51,-1.7],[],true],
    plasmaPickup: [[17.18,1.22,1.27],[16.5,0.51,0],[],true],
    shotgunPickup: [[-15.62,1.22,-1.14],[-16.5,0.51,0],[],true],
    rocketPickup: [[-1.41,7.22,3.28],[0,6.51,3.6],[],true],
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
  district: {
    fight: [[1.6,1.6,14.5],[-0.6,2.6,0], [[-3.2,0,5],[-1.4,0,1.5],[0.4,0,7.5],[1.6,0,2.4],[3.2,0,6.2],[-2.4,0,9],[2.6,0,-4]],true],
    crossing: [[-3.2,1.6,13],[1.6,3.4,-2],[],true],
    streetEast: [[19.8,1.6,2.6],[2,3.2,-0.6],[],true],
    streetNorth: [[-3.4,1.6,-19.6],[0.6,3.4,-3],[],true],
    streetUp: [[3.2,1.6,7.8],[-1.4,8.6,-1.4],[],true],
    fish: [[9.6,9.1,-9.6],[0,13.2,0],[],true],
    alley: [[19.6,1.6,-20.4],[18.4,3.4,0],[],true],
    alleyNorth: [[18.6,1.6,-19.4],[2,2.6,-18.6],[],true],
    noodles: [[15.2,5.6,-5.6],[7,5,-14],[],true],
    laundry: [[5.6,5.6,15.2],[14,5,7],[],true],
    workshop: [[-15.2,5.6,5.6],[-7,5,14],[],true],
    arcade: [[-5.6,5.6,-15.2],[-14,5,-7],[],true],
    noodlesBack: [[5.4,5.6,-15.6],[14,5,-7],[],true],
    window: [[6.4,5.6,-5.9],[0,1.4,6],[],true],
    balcony: [[3,5.6,-8.4],[-1.6,5.4,3],[],true],
    bridge: [[-7,5.6,-10.3],[8,5,-10.4],[],true],
    roofEast: [[15.4,9.1,-15.4],[2,8,1],[],true],
    roofWest: [[-15.4,9.1,-5.4],[2,8.6,-3],[],true],
    roofBridge: [[6,9.1,-14.7],[-9,8.6,-13.6],[],true],
    car: [[-6.4,9.1,0.8],[5,8.2,-0.4],[],true],
    underpass: [[-2.2,-1.6,2.6],[6.4,-1.8,-0.6],[],true],
    ramp: [[12.6,1.6,0.6],[2,-1.8,0],[],true],
    skyline: [[14.6,9.1,-14.6],[40,11,-30],[],true],
    apexCar: [[-1.55,10.2,-3.2],[4,7,1.6],[],true],
    apexRoof: [[12.4,12.3,-16.4],[4,7,-4],[],true],
    overview: [[20,21,21],[0,1.5,0],[],true],
  },
  temple: {
    // Rooms from the ring entrance and from the gallery: turbine NE, cistern SE, archive SW, bells NW.
    turbine: [[10.2,1.6,-18.9],[17.2,3.9,-14],[],true],
    turbineUpper: [[10.4,6.1,-20.8],[20,7,-15],[],true],
    cistern: [[18.9,1.6,10.2],[14,3.9,17.2],[],true],
    cisternUpper: [[20.8,6.1,10.4],[15,7,20],[],true],
    archive: [[-10.2,1.6,18.9],[-17.2,3.9,14],[],true],
    archiveUpper: [[-10.4,6.1,20.8],[-20,7,15],[],true],
    bells: [[-18.9,1.6,-10.2],[-14,3.9,-17.2],[],true],
    bellsUpper: [[-20.8,6.1,-10.4],[-15,7,-20],[],true],
    corridorEast: [[19.6,1.6,-8.2],[18.6,3.6,6],[],true],
    corridorNorth: [[4.4,1.6,-17.4],[-8,4.4,-19.4],[],true],
    catwalkEast: [[20.2,6.1,-3.9],[19.6,6.2,9],[],true],
    catwalkSouth: [[4,6.1,20.4],[-9,6.6,19.4],[],true],
    corridorUp: [[18.2,1.6,1.8],[19.4,8.6,-6],[],true],
    hall: [[6.6,1.6,6.6],[-1.5,6.2,-2.5],[],true],
    hallGallery: [[-6.8,6.1,-5.4],[1,7.6,1],[],true],
    hallUp: [[4.4,1.6,5.2],[-0.4,13,-0.8],[],true],
    platform: [[-2.3,10.6,2.2],[8,10,-1.4],[],true],
    longLine: [[20.4,1.6,1],[0,1.5,1.3],[],true],
    stubNorth: [[1.6,1.6,-19.8],[0.6,4.6,-7],[],true],
    // Head cameras at the apex of a ring flight, a corridor flight and a hall flight.
    apexRing: [[18.51,9.15,-8.25],[19.7,5.4,0.5],[],true],
    apexNorth: [[1.6,8.1,-11.2],[1,6.2,0],[],true],
    apexHall: [[2.9,12.4,1.85],[-1.5,9,-0.6],[],true],
    bot: [[19.2,1.6,-6.5],[18.6,1,-1],[[18.6,0,-1.6]],true],
    fight: [[6.5,1.6,5.55],[-0.6,1.7,-1.5], [[2.2,0,2.6],[-1.6,0,3.4],[4.6,0,-0.6],[2.9,0,-3.6],[-3.4,0,0.8],[-4.6,0,3.8],[5.6,0,2]],true],
    fightCorridor: [[18.7,1.6,-7.6],[18.8,2,2], [[17.4,0,-2],[18.6,0,-0.4],[19.9,0,-3.2],[17.2,0,2.6],[18.8,0,3.4],[20.2,4.5,-1.6],[20.3,4.5,2.2]],true],
  },
  caldera: {
    // Level by level, then the long views: shore to the sky, crown to the lava, both kinds of pad apex, ten bots.
    island: [[-16.4,1.6,1.6],[2,2.6,-2],[],true],
    dam: [[-6.2,1.6,-11.4],[6,1.4,-8],[],true],
    works: [[-15.8,5.2,-16],[-4,5,-17.6],[],true],
    worksFront: [[2.6,5.2,-13.6],[-16,4,-4],[],true],
    needle: [[1.4,8.8,-5.2],[12,8.4,-14],[],true],
    corner: [[19.6,8.8,-19.4],[2,7.6,0],[],true],
    lab: [[15.4,12.4,3.6],[19,12.2,-8],[],true],
    shelf: [[16.2,12.4,12.6],[2,8,-2],[],true],
    ring: [[14.8,16,19.4],[-2,15.6,19.6],[],true],
    ringCorner: [[18.4,16,18.6],[-6,11,-8],[],true],
    crown: [[-3.4,19.6,-1.6],[14,13,6],[],true],
    crownDown: [[2.7,19.6,-3.1],[7.4,0,-8.6],[],true],
    shoreUp: [[-14.8,1.6,1.2],[-1,13.5,-3],[],true],
    shoreUp2: [[10.8,1.6,-6.4],[4,11.5,3.4],[],true],
    fall: [[12.6,1.6,3.4],[3.4,6.4,3.4],[],true],
    pads: [[13.9,1.6,-1.6],[4.6,5.4,0.2],[],true],
    padWorks: [[5.6,1.6,-6.6],[-2.6,3.8,-13.4],[],true],
    lake: [[-9.6,1.6,2],[-13,-1.2,14],[],true],
    apexNeedle: [[7,10.7,0],[0,7.4,1],[],true],
    apexRing: [[-3.95,18,-13.4],[-5,14.6,-20],[],true],
    apexCrown: [[7.8,21.2,-1],[0,18,0],[],true],
    fight: [[-15,1.6,-0.6],[-6,1.4,-6], [[-11.4,0,-1.6],[-10.6,0,1.2],[-9.6,0,-5.2],[-8.4,0,-8],[-12.4,0,2.6],[-6.6,0,-10],[-13,0,-3],[-3,3.6,-13.4],[-1.5,7.2,-5.2],[-5,7.2,2.2]],true],
    fightDown: [[1.8,16,18.6],[4,7,4], [[3.4,7.2,3.8],[5,7.2,-1],[9.4,7.2,-9.6],[1.4,18,2.8],[16,10.8,6],[12,0,2.6],[-1.6,7.2,6.8],[2.6,3.6,13.4],[-1,0,10.8],[15.2,10.8,-1]],true],
    contrast: [[15.6,1.6,2],[11,0.6,3], [[11.4,0,1.6]],true,true],
  },
  academy: {
    // The hall from its ends and its galleries, the wings, the cellar; then the long views and the pad apexes.
    hall: [[1.6,1.6,13.4],[-0.6,5.4,-8],[],true],
    hallUp: [[-2.6,1.6,9.6],[1,12,-6],[],true],
    dais: [[0,2.4,-16.4],[1,5,6],[],true],
    fire: [[2.4,1.6,-11.4],[-0.6,3.6,-21],[],true],
    table: [[7,1.6,-6],[2.4,1.6,-13.6],[],true],
    aisle: [[10.6,1.6,-1.2],[10.9,2.4,-14],[],true],
    well: [[4.8,1.6,3.6],[-1.6,-1.4,-1],[],true],
    gallery: [[10.4,5.8,13.2],[1.4,6.6,-6],[],true],
    galleryWall: [[8.9,5.8,-6],[13,6.6,-11.6],[],true],
    loft: [[-6,5.8,-18.6],[4,6.6,4],[],true],
    bridge: [[0.4,10,4.6],[2,10.6,-14],[],true],
    bridgeArm: [[3,10,7.2],[17,10.2,7],[],true],
    tower: [[15.4,5.8,-3.6],[18.4,6.8,8],[],true],
    towerDown: [[14.8,10,7],[18.6,3.4,-3],[],true],
    stairs: [[15.4,1.6,-13.6],[19,3.6,-4],[],true],
    court: [[15.2,1.6,-13.6],[19,5.4,-21],[],true],
    courtUp: [[19.6,1.6,-19.4],[14,9,-8],[],true],
    workshop: [[14.6,1.6,13.4],[18.6,1.8,21],[],true],
    library: [[14.6,5.8,13.4],[19,7,21],[],true],
    cellar: [[14.6,-2.4,2.6],[0,-2.9,-0.8],[],true],
    cellarPads: [[-5.4,-2.4,-2.8],[1.4,-3.4,0.6],[],true],
    cellarWall: [[12.6,-2.4,1.6],[15,-2.6,-5],[],true],
    cellarStairs: [[14.4,-2.4,-3],[19.6,-1.4,8],[],true],
    west: [[-10.6,1.6,1.2],[-10.9,2.4,14],[],true],
    bird: [[-10,34,31],[1,2,-2],[],true],
    plan: [[0.01,48,1],[0,0,0],[],false],
    clock: [[-9,14,2],[-34,20,-30],[],true],
    apexHall: [[-2.4,11.9,-9],[0,6,6],[],true],
    apexCellar: [[-7.6,7.8,0],[6,4,-6],[],true],
    fight: [[3.2,1.6,13.2],[-1,1.8,-4], [[0.8,0,7.8],[-1.6,0,5.6],[2.6,0,4.4],[-6.8,0,4],[-3.6,0,0.6],[6.8,0,-1.6],[-1,0,-5.4],[1.8,0,-10],[-9.4,4.2,-3],[0.6,8.4,1.6]],true],
    fightDown: [[1.2,10,-6.6],[-1,0.8,6], [[-6.8,0,1],[-1.2,0,4.6],[2.2,0,6.4],[-2.4,0,9.6],[7,0,3],[0.4,0,11.6],[-9.4,4.2,3],[9.4,4.2,6],[2,4.2,17.4],[-0.6,8.4,3.2]],true],
    fightCellar: [[13,-2.4,0.4],[0,-3,0], [[8.8,-4,1.8],[5.6,-4,-1.4],[4.2,-4,3.2],[0,-4,-3.4],[-4.6,-4,0.8],[-6,-4,-3.6],[-10,-4,2],[9.6,-4,-3],[2,-4,3.8],[-12,-4,-2]],true],
    contrast: [[-2.6,1.6,-10],[-6.4,1,-13], [[-2,0,-13]],true,true],
  },
  canyon: {
    // Spawns and ways of the north bend, then the river, the long views and the pad apexes.
    shelf: [[19.4,5.2,-11.4],[4,5,-2],[],true],
    ruin: [[10.6,5.2,-10.4],[15,4.6,-15],[],true],
    rim: [[8,9.4,-19.4],[-12,7,-14],[],true],
    rimSouth: [[-1.4,9.4,-18.8],[0.6,7.4,2],[],true],
    skywalk: [[-9.4,9.4,-13.1],[-15.4,6.6,-16.6],[],true],
    skywalkOut: [[-14.6,9.4,-13.4],[-13,1.5,-30],[],true],
    neck: [[1.6,9.4,-13.4],[-0.4,8.4,0],[],true],
    archTop: [[0.8,9.4,2.6],[-16,2,-14],[],true],
    ford: [[0.6,1.6,-3.8],[0,3.4,6],[],true],
    fordOut: [[0,1.6,0],[-9,2.4,-3.4],[],true],
    bank: [[7.8,1.6,-4.6],[-3,5.4,1],[],true],
    bankWest: [[-4.8,1.6,-5],[8,4,-9],[],true],
    cave: [[5.2,1.6,-11],[-3,1.6,-11],[],true],
    gully: [[7.8,1.6,-13.6],[2,4.6,-4],[],true],
    beach: [[19.2,1.6,19.6],[6,5,3],[],true],
    beachUp: [[17,1.6,15.8],[19,5,-4],[],true],
    strip: [[18.8,5.2,6.6],[4,6,-6],[],true],
    stripRiver: [[16.8,5.2,2.6],[2,1,0],[],true],
    bridge: [[-17.4,5.2,-3.4],[-6,5,-4],[],true],
    south: [[14.8,9.4,17.4],[14,2,40],[],true],
    bird: [[-11,20,17],[1,2,-3],[],true],
    plan: [[0.01,46,1],[0,0,0],[],false],
    apexStrip: [[18.6,9.2,10],[16,4,-8],[],true],
    apexRim: [[13.2,13.7,-11],[2,6,-10],[],true],
    apexBeach: [[-12.4,12.3,-19.9],[-19,0,-14],[],true],
    fight: [[3.6,1.6,-3.9],[-4,2,-7], [[-1,0,-5.2],[-3.4,0,-6.4],[0.8,0,-7.4],[-5.6,0,-4.4],[2.4,0,-8.8],[-2,0,-9],[-8.6,3.6,-4],[0,7.8,-3],[-5.6,0,-9.6],[4.4,0,-9.6]],true],
    fightFar: [[18.4,5.2,3],[-6,5,-6], [[0,7.8,-2],[-8.6,3.6,-4],[1,7.8,3],[8.4,3.6,4],[-3.4,0,-6.4],[3.4,0,-6],[-6,7.8,-16],[6,7.8,-17],[12,3.6,-11],[-13,3.6,-4]],true],
    contrast: [[-2.6,1.6,-6],[-6.4,1,-8], [[-5.6,0,-7.6]],true,true],
  },
  meridian: {
    // Courts, station, ice, ramparts; then the drum, the long views and the pad apexes.
    south: [[10.6,1.6,15.4],[1,5.6,0],[],true],
    north: [[13.4,1.6,-9.2],[-1,5.4,-3],[],true],
    west: [[-10.6,1.6,-15.4],[-1,5.6,0],[],true],
    gate: [[7.6,1.6,14.4],[-6,2.2,13.4],[],true],
    hall: [[19.4,1.6,-19.6],[10,2,-12.6],[],true],
    stairs: [[18.4,1.6,-3.4],[17.6,4.6,-14],[],true],
    yard: [[8.4,1.6,-15.4],[15,3.6,-15.4],[],true],
    crag: [[9.4,1.6,19.4],[17.6,3.4,15],[],true],
    cragTop: [[19.6,4.3,19.4],[4,5,2],[],true],
    bridge: [[19.4,1.6,6.6],[16,1.6,-6],[],true],
    cleft: [[13.6,-2.6,2.6],[2,-2.4,-0.6],[],true],
    cleftOut: [[6.6,-2.6,1.4],[20,-1.6,-1],[],true],
    cave: [[4.6,-2.6,3.6],[-1,-2.8,-0.6],[],true],
    caveUp: [[2.8,-2.6,2.4],[-0.8,6,-1.6],[],true],
    trench: [[13.3,-2.4,3.4],[13.3,-0.4,14],[],true],
    abyss: [[18.9,1.6,3.2],[17.4,-6,-2],[],true],
    drum: [[5.6,1.6,4.6],[-3,3.2,-3],[],true],
    drumUp: [[-5.4,1.6,4.4],[1.4,9.4,-3],[],true],
    gallery: [[5.4,7,-3.4],[-3,7.4,2],[],true],
    galleryUp: [[-5.2,7,-3.2],[1,12.4,2],[],true],
    rampart: [[1.2,7,-9.6],[-0.6,5.8,-21],[],true],
    rampartDrum: [[0.6,7,17.2],[-0.4,8.4,0],[],true],
    terrace: [[19.4,7,-19.2],[3,7,-2],[],true],
    walkway: [[2.6,7,-19.8],[14,6,-17],[],true],
    balcony: [[10.6,7,1.8],[18,3,14],[],true],
    lights: [[10.2,7,-1.4],[-9,17,-26],[],true],
    lightsSouth: [[12,1.6,8.4],[3,13,30],[],true],
    apexCave: [[0.4,8.6,0],[-6,5.6,0],[],true],
    apexBalcony: [[14.4,8.2,0],[7,5.8,0],[],true],
    apexGate: [[3,8.4,10.6],[-1,5.4,10.4],[],true],
    fight: [[12.6,1.6,14.2],[3.4,1.8,8.6], [[8.4,0,9.4],[6.6,0,12.6],[4.2,0,10.2],[3.4,0,14.4],[8.9,0,6.4],[5.2,0,17.2],[0,5.4,10],[10.4,0,11],[9.8,5.4,1.4],[2.6,0,12]],true],
    fightYard: [[4.4,1.6,-9.8],[12,1.6,-14.4], [[7.4,0,-12.2],[9,0,-14.8],[10.8,0,-10.2],[12.6,0,-15.6],[14.6,0,-12.4],[8.4,0,-17.4],[13.4,5.4,-12.2],[16,0,-9],[19.2,0,-6],[11.4,5.4,-14.2]],true],
    fightCave: [[8.2,-2.6,0.6],[-1.6,-2.8,-0.6], [[5.4,-4.2,-1.8],[4,-4.2,1.6],[2.2,-4.2,-0.8],[1.2,-4.2,2.6],[-0.8,-4.2,-2.4],[-2.4,-4.2,0.8],[-4.4,-4.2,-1.4]],true],
    fightDrum: [[6.4,1.6,1.2],[-3,2.6,-1], [[3.6,0,-3],[0.6,0,-5.4],[-2.6,0,-4.6],[-5,0,-1.6],[-4.6,0,2.4],[-1.6,0,5.2],[2.4,0,4.8],[-5.6,5.4,-1.6],[0.4,5.4,-5.6],[-3.8,5.4,4.2]],true],
    ego: [[10.6,1.6,15.4],[1,4.6,0],[],true,false,'ego'],
    bot: [[9.6,1.6,14.2],[7,1,13],[[7,0,13]],true],
    overview: [[23,24,24],[0,1,-1],[],true],
    overviewNorth: [[-20,21,-25],[0,2,0],[],true],
    plan: [[0.1,46,0.4],[0,0,0],[],true],
  },
  caravan: {
    // Four areas from the ground, then level by level.
    market: [[13.6,1.6,-15.2],[7,3.4,-5.5],[],true],
    marketWest: [[0.2,1.6,-15.4],[13,3,-9.4],[],true],
    stern: [[17,1.6,-5.6],[9.4,4.4,1.8],[],true],
    water: [[-13.6,1.6,15.2],[-7,3.6,5.5],[],true],
    waterEast: [[-0.2,1.6,15.4],[-13,3,9.4],[],true],
    bow: [[-17,1.6,5.6],[-9.4,4.4,-1.8],[],true],
    stripNW: [[-14.6,1.6,-13.4],[1,2.6,-10.8],[],true],
    stripSE: [[14.8,1.6,13.4],[-1,2.6,10.4],[],true],
    break: [[-3.4,1.6,8.4],[1,4.4,-3],[],true],
    ledgeNorth: [[-13.4,6.1,-19.4],[8,3.4,-12],[],true],
    ledgeEast: [[19.2,6.1,-2.2],[-6,3,-2],[],true],
    ledgeWest: [[-19.2,6.1,1.6],[6,5,-3],[],true],
    ledgeSouth: [[9.6,6.1,19],[-2,5.4,2],[],true],
    platformNE: [[18.6,6.1,-18.4],[2,4,0],[],true],
    platformSW: [[-18.6,6.1,18.4],[-2,4,0],[],true],
    hub: [[-2,9.6,0.9],[13,8.6,-1.4],[],true],
    backBow: [[-4.4,9.6,-3],[-22,8.6,5.4],[],true],
    backStern: [[8.6,9.6,2],[-10,6.4,-1],[],true],
    engine: [[4.6,9.6,1.4],[19.5,11.8,3.2],[],true],
    holdBow: [[-4.2,1.6,-3.4],[-14,1.5,-4],[],true],
    holdStern: [[4.2,1.6,3.4],[14,1.5,4],[],true],
    deckBow: [[-4.4,5.6,-5],[-14,5,-3],[],true],
    deckStern: [[4.4,5.6,5],[14,5,3],[],true],
    bridgeNorth: [[-10.4,6.1,-18.4],[-10.4,4.6,-6],[],true],
    cleftEast: [[18.8,1.6,-9.8],[4,2.6,-9],[],true],
    overview: [[17,24,-19],[-1,0,1],[],true],
    overviewWest: [[-19,22,18],[0,1,-1],[],true],
    // Head cameras near the apex of the three kinds of flights.
    apexSand: [[10,10.9,0.4],[4,7,2.8],[],true],
    apexStrip: [[-2.6,7.6,-15.4],[8,4,-14],[],true],
    apexCorner: [[-13.2,13,-9.6],[4,5,2],[],true],
    fight: [[5.2,1.6,-2.6],[13,2.6,-9.4], [[10.4,0,-3],[12.4,0,-5],[7.6,0,-7.6],[10.2,0,-7.8],[13,0,-7.8],[18.4,4.5,-5.5],[9.1,4.5,-18.6]],true],
    fightShade: [[-5.2,1.6,2.6],[-13,2.6,9.4], [[-10.4,0,3],[-12.4,0,5],[-7.6,0,7.6],[-10.2,0,7.8],[-13,0,7.8],[-18.4,4.5,5.5],[-9.1,4.5,18.6]],true],
    fightLedge: [[-18.6,6.1,15.6],[-18.4,5,2], [[-18.2,4.5,9],[-19.8,4.5,7.2],[-18.6,4.5,5.4],[-20,4.5,3.4],[-18.4,4.5,1.4],[-19.8,4.5,-0.6],[-10,8,-3.2]],true],
    fightHold: [[-4.4,1.6,-4.6],[-13,1.4,-3.4], [[-7.6,0,-5.4],[-8,0,-3.6],[-9.6,0,-5],[-10.6,0,-3.4],[-12.4,0,-4.4],[-12.6,0,-2.4],[-13.8,0,-0.8]],true],
    ten: [[-1,9.6,-1.2],[9,1.5,-12], [[11.6,0,-13.4],[8.4,0,-10.6],[4.6,0,-6.6],[9.4,0,-6.4],[1.4,0,-8.8],[6,0,-13.6],[2.6,4.5,-18.9],[15.4,0,-8.6],[7.4,4.5,-19.2],[13.4,0,-3.2]],true],
    bot: [[-9.6,1.6,12.2],[-8.6,1,8.6],[[-8.6,0,8.6]],true],
  },
  archive: {
    hall: [pol(-78,16.4,1.6),[0.4,4.4,0],[],true],
    fight: [pol(12,15.4,1.6),[-2,2.2,-1], [[9.4,0,-0.6],[8.6,0,1.9],[-8.6,0,2],[-9.4,0,-2.4],[7.6,9,0.4],pol(-22.5,9.2,0),pol(22.5,9.6,0,0.6)],true],
    room: [[6.4,-0.4,-3.2],[-2,-1,1.6],[],true],
    roomFight: [[7.9,1.6,-1.1],[-1.6,-0.8,0.6], [[3.8,-2,-1.6],[1.8,-2,3.4],[-1.4,-2,3.6],[-3.6,-2,1.6],[-4.9,-2,-1],[-1.6,-2,-3.6],[2.2,-2,-3]],true],
    globe: [[10.2,1.6,8.4],[0,4.6,0],[],true],
    globeNear: [[6.6,5.2,5.2],[0,4.9,0],[],true],
    stairs: [[-3.4,1.6,-8.6],[0.4,4.6,-18],[],true],
    walkEast: [[19.4,1.6,8.4],[19,1.9,-6],[],true],
    walkNorth: [[-7.4,1.6,-19.2],[7,1.9,-19],[],true],
    // Between the rows, from the hub outwards, one per collection; the fights look along every aisle.
    rowsNE: [pol(33.75,9.4,1.6),pol(33.75,20,1.9),[],true],
    rowsSE: [pol(-33.75,9.4,1.6),pol(-33.75,20,1.9),[],true],
    rowsSW: [pol(213.75,9.4,1.6),pol(213.75,20,1.9),[],true],
    rowsNW: [pol(146.25,9.4,1.6),pol(146.25,20,1.9),[],true],
    rowsBack: [pol(56.25,20,1.6),pol(56.25,6,2.6),[],true],
    ...Object.fromEntries([11, 33.75, 56.25, 79, -11, -33.75, -56.25, -79].map((d) => ['aisle' + (d > 0 ? 'N' : 'S') + Math.abs(Math.round(d)), [pol(d, 9.4, 1.6), pol(d, 17, 1.2), aisle(d), true]])),
    // A full match in one aisle and around the reading room: every identity colour against wood, stone and water.
    tenAisle: [pol(-33.75,7.6,1.9),pol(-33.75,16,0.9), [[18.6,-0.5],[18.4,1.5],[16.4,0.6],[16.2,-1.2],[14.6,-0.35],[14.4,1.45],[12.8,-1.15],[12.6,0.55],[10.8,-0.55],[10.6,1.2]].map(([r,t]) => pol(-33.75,r,0,t)),true],
    tenHub: [[9.6,1.6,-5.6],[-3,0.4,2], [[7.6,0,-1.9],[8.8,0,0.6],[4.4,-2,-2],[2.2,-2,2.8],[3.8,-2,0.6],[-2.2,-2,-3.4],[-4.2,-2,2.4],[0.2,-2,5],[-8.8,0,-1.6],[-8.6,0,3]],true],
    tops: [pol(22.5,11.2,4.6),pol(56,14,3.2),[],true],
    galleryEast: [[18.4,6.1,8.2],[19.4,6.6,-6],[],true],
    galleryNorth: [[-7.8,6.1,-18.2],[6,7.2,-20.4],[],true],
    galleryNE: [pol(45,18.2,6.1,7.4),pol(45,20.6,6.9,-2),[],true],
    galleryNW: [pol(135,18.2,6.1,-7.4),pol(135,20.6,6.9,2),[],true],
    longLine: [[4.6,6.1,18.6],[3.4,5.2,-18],[],true],
    window: [[1.4,6.1,-17.6],[-0.4,8.2,-24],[],true],
    studyNE: [pol(45,21.9,6.1,3.3),pol(45,25.4,5.7,-1.6),[],true],
    studySE: [pol(-45,21.9,6.1,3.3),pol(-45,25.4,5.7,-1.6),[],true],
    studySW: [pol(225,21.9,6.1,3.3),pol(225,25.4,5.7,-1.6),[],true],
    studyNW: [pol(135,21.9,6.1,3.3),pol(135,25.4,5.7,-1.6),[],true],
    span: [[0.6,10.6,-16],[0,9.4,0],[],true],
    hub: [[-2.4,10.6,2.3],[7,9.6,-1],[],true],
    balcony: [[3.2,10.6,-20],[-3,8.6,4],[],true],
    dome: [[2,10.6,-9.5],[-1.4,16.2,2.6],[],true],
    down: [[7,10.6,0.9],[-3,2,9],[],true],
    up: [[-10.4,1.6,1.4],[2,9.4,-4],[],true],
    sea: [[18,6.1,-4.6],[30,9.5,3],[],true],
    // Head cameras near the apex of the three kinds of flights.
    apexBalcony: [[-3.2,12.1,-15.6],[0,8,-2],[],true],
    apexGallery: [pol(-45,13.2,9.4,-1),pol(-45,24,5),[],true],
    apexAisle: [[16.8,8.6,-2.95],[21,6,1.5],[],true],
    galleryFight: [[19.6,6.1,-8],[18.8,5.4,4], [[18.1,4.5,-4.6],[20,4.5,-3],[18.6,4.5,-1.4],[20.4,4.5,0],[18,4.5,1.4],[19.6,4.5,3],[18.6,4.5,5]],true],
    bot: [[9.4,1.6,-2.6],[12.6,1,-0.4],[[12.6,0,-0.4]],true],
    overview: [[15,16.4,15],[-2,1,-2],[],true],
  },
};
// Optional package 7 inspection shots. Use the same meshes as the controller,
// rotated towards the camera to reveal the bore and the underside of the grip.
if (process.argv[4]?.includes('inspect')) {
  for (const id of ['pulse','shotgun','plasma','rocket','rail'])
    shots.spire['inspect-' + id] = [[12.5,1.6,20.5],[0,4,0],[],false,false,id];
}
if (process.argv[4]?.includes('equipped')) {
  for (const id of ['shotgun','plasma','rocket','rail'])
    shots.spire['equipped-' + id] = [...shots.spire.ego.slice(0,5), 'ego-' + id];
}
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
    const { Viewmodel } = await import('/src/render/viewmodels/Viewmodel.ts');
    const { buildViewmodel, weaponModelTriangles } = await import('/src/render/viewmodels/weaponModels.ts');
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
      return { map, preset, buildMs, bakeMs: level.bake.ms, calls: level.meshes.length, triangles: level.triangleCount,
        weapons: WEAPON_ORDER.map(id => [id,weaponModelTriangles(id,'full'),weaponModelTriangles(id)]) };
    };
    window.capture = ([[eye, target, positions = [], showItems = false, originalColours = false, inspect], step]) => {
      const actors = positions.map(([x,y,z], i) => {
        const pos = { x,y,z };
        return {
          kind: 'bot', id: i+1, alive: true, scale: 1, orb: 0, pos, prevPos: pos, vel: { x:0, y:0, z:0 },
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
        items.sync({ map: level.map, pickups, time: 2, powerup: { slot: -1, changeAt: 0 } },1);
        glow.begin();
        discs.begin(2);
        if (level.map.id === 'spire' || level.map.id === 'temple' || level.map.id === 'district' || level.map.id === 'archive' || level.map.id === 'caravan' || level.map.id === 'caldera' || level.map.id === 'meridian' || level.map.id === 'canyon' || level.map.id === 'academy') {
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
      if (inspect?.startsWith('ego')) {
        const weapon = inspect.split('-')[1] ?? 'pulse';
        const vm = new Viewmodel(new EventBus());
        vm.attachToCamera(cam);
        vm.sync({ player: () => ({ id:0, alive:true, weapon, weaponPhase:'idle', weapons:{[weapon]:{mag:40,reserve:weapon === 'pulse' ? 80 : 20}} }) },1);
        vm.update(1/60);
        resources.push(vm);
      } else if (inspect && inspect !== 'spill') {
        const { root } = buildViewmodel(inspect);
        root.rotation.set(0.14, 2.5, 0.14);
        root.position.set(0.19, 0.03, inspect === 'rail' ? -0.92 : -0.75);
        cam.add(root);
        resources.push({ dispose: () => root.removeFromParent() });
      }
      const beams = new Beams(gr.scene,cam);
      if (positions.length >= 7) {
        for (const i of [1,4]) {
          const [x,y,z] = positions[i];
          beams.spawn(x,y+1.25,z,eye[0]+(i-2),eye[1]-0.3,eye[2],{
            color: i===1 ? 0x55ddff : 0xff9922, width:0.055, life:0.15, speed:0, streakLen:0, alpha:0.9,
          });
        }
        if (inspect === 'spill') {
          // A low orange streak crosses the hot spillway behind the boots.
          beams.spawn(-2.7,-2.32,-5.45,2.7,-2.41,-5.45,{
            color: 0xff9922, width: 0.048, life: 0.15, speed: 0, streakLen: 0, alpha: 0.9,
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
