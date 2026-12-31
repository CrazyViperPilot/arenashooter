// Low-poly fabrication tools. A frame's +Z points into the room, +X to
// the viewer's right. Coordinates and radii are metres. Emit convex faces
// directly into the level streams, without per-part meshes or materials.
import type { MatSlot } from '../MapDef';

export type Point = [number, number, number];
type XY = [number, number];
export type Finish = keyof typeof palette;
/** `uv` (metres / 2, like the box projection) replaces the projected texture coordinates. */
export type Face = (slot: MatSlot, tint: Point, polygon: Point[], vertexTints?: Point[], uv?: XY[]) => void;

// Linear multipliers on package 3's existing steel, plate and lamp slots.
const palette = {
  // Gale temple: dressed stone, bronze and its patina, painted cloth and plaster on the neutral hazard slot, warm lamps
  // and jade for the wind machinery. The dim rotor bronze sits on the unlit lamp slot, which carries the slow spin.
  stone: ['wall', [1, 1, 1]],
  pale: ['wall', [1.24, 1.23, 1.2]],
  shade: ['wall', [0.6, 0.57, 0.54]],
  pave: ['floor', [0.66, 0.63, 0.6]],
  paveLight: ['floor', [1.3, 1.28, 1.24]],
  umber: ['wall', [0.34, 0.31, 0.3]],
  bronze: ['metal', [1.2, 0.92, 0.62]],
  gilt: ['metal', [2.4, 1.95, 1.1]],
  verdigris: ['metal', [0.42, 1.0, 1.62]],
  gunmetal: ['dark', [1, 1, 1]],
  soot: ['dark', [0.4, 0.4, 0.42]],
  jade: ['accent', [1, 1, 1]],
  jadeDim: ['accent', [0.42, 0.46, 0.5]],
  jadeHot: ['accent', [1.5, 1.35, 1.5]],
  sunlamp: ['trim', [1.5, 1.42, 1.28]],
  rotor: ['trim', [0.3, 0.36, 0.5]],
  rotorEdge: ['trim', [0.9, 0.86, 0.82]],
  rotorLight: ['trim', [0.42, 0.5, 0.68]],
  stream: ['trim', [0.55, 0.95, 1.9]],
  ochreCloth: ['hazard', [2.1, 0.98, 0.3]],
  indigo: ['hazard', [0.3, 0.52, 1.25]],
  oxblood: ['hazard', [1.02, 0.3, 0.3]],
  ivory: ['hazard', [1.95, 1.85, 1.6]],
  basalt: ['hazard', [0.3, 0.3, 0.31]],
  water: ['hazard', [0.3, 0.72, 0.98]],
  // Rain district: coated cladding, wet asphalt paint, cloth and wood on the neutral hazard slot, acid neon on the accent slot,
  // every other tube, screen and window on the pale trim slot. Glow slots are not baked: these are the final brightnesses,
  // which `splitGlow` (districtDetails.ts) brings into the vertex colour range.
  clad: ['wall', [1, 1, 1]],
  cladDeep: ['wall', [0.5, 0.56, 0.7]],
  cladPale: ['wall', [1.6, 1.6, 1.56]],
  cladPlum: ['wall', [1.3, 0.82, 1.02]],
  cladTeal: ['wall', [0.62, 1.12, 1.16]],
  kerb: ['floor', [1.7, 1.75, 1.8]],
  asphaltDark: ['floor', [0.6, 0.64, 0.74]],
  frame: ['dark', [1.25, 1.25, 1.3]],
  frameDark: ['dark', [0.6, 0.62, 0.7]],
  pitch: ['dark', [0.32, 0.33, 0.38]],
  chrome: ['metal', [1.75, 1.8, 1.85]],
  zinc: ['metal', [1, 1.02, 1.05]],
  copper: ['metal', [1.7, 0.86, 0.5]],
  enamel: ['metal', [0.62, 1.05, 1.2]],
  roadPaint: ['hazard', [1.5, 1.72, 0.3]],
  linePaint: ['hazard', [1.35, 1.5, 1.72]],
  wood: ['hazard', [1.25, 0.66, 0.4]],
  woodDark: ['hazard', [0.62, 0.38, 0.32]],
  clothCoral: ['hazard', [1.95, 0.56, 0.46]],
  clothTeal: ['hazard', [0.34, 1.2, 1.3]],
  clothCream: ['hazard', [2.1, 1.86, 1.45]],
  clothViolet: ['hazard', [0.82, 0.5, 1.75]],
  rubber: ['hazard', [0.32, 0.32, 0.36]],
  plank: ['dark', [1.5, 0.82, 0.42]],
  plankPale: ['dark', [2.4, 1.3, 0.62]],
  tilePale: ['hazard', [0.42, 0.4, 0.38]],
  tileTeal: ['dark', [0.7, 1.1, 1]],
  carpet: ['dark', [1.25, 0.6, 1.15]],
  carpetPale: ['dark', [2.3, 0.8, 1.5]],
  neon: ['accent', [1, 1, 1]],
  neonDim: ['accent', [0.34, 0.36, 0.5]],
  neonHot: ['accent', [1.3, 1.2, 2.5]],
  tubeCyan: ['trim', [0.12, 1.05, 1.95]],
  tubeCyanDim: ['trim', [0.05, 0.32, 0.62]],
  tubeCoral: ['trim', [1.8, 0.36, 0.3]],
  tubeCoralDim: ['trim', [0.62, 0.12, 0.1]],
  tubeViolet: ['trim', [0.78, 0.34, 1.95]],
  tubeVioletDim: ['trim', [0.24, 0.12, 0.66]],
  tubeWhite: ['trim', [1.05, 1.25, 1.6]],
  bulb: ['trim', [1.45, 1.02, 0.62]],
  paneWarm: ['trim', [0.92, 0.56, 0.26]],
  paneDim: ['trim', [0.36, 0.22, 0.12]],
  paneCool: ['trim', [0.16, 0.3, 0.52]],
  paneDark: ['trim', [0.03, 0.055, 0.12]],
  // Sunken archive: pale stone, oiled oak and brass, cloth, vellum and enamel on the neutral hazard slot (the books use grate), warm
  // reading lamps on trim, ultramarine on accent, and the dim blue pad slot for water, reef and whales.
  flag: ['floor', [1, 1, 1]],
  flagPale: ['floor', [1.42, 1.4, 1.34]],
  flagDeep: ['floor', [0.5, 0.52, 0.62]],
  limestone: ['wall', [1, 1, 1]],
  limePale: ['wall', [1.22, 1.21, 1.18]],
  limeDeep: ['wall', [0.5, 0.52, 0.6]],
  oak: ['dark', [1, 1, 1]],
  oakLight: ['dark', [1.7, 1.55, 1.36]],
  oakDeep: ['dark', [0.46, 0.43, 0.44]],
  brassDim: ['metal', [0.52, 0.52, 0.56]],
  brassWork: ['metal', [1.3, 1.2, 1]],
  brassHot: ['metal', [2.3, 2.05, 1.6]],
  enamelBlue: ['hazard', [0.3, 0.6, 2.3]],
  vellum: ['hazard', [2.2, 1.95, 1.5]],
  clothOchre: ['hazard', [1.75, 0.98, 0.32]],
  clothGreen: ['hazard', [0.36, 0.86, 0.46]],
  clothWine: ['hazard', [1.35, 0.32, 0.34]],
  clothPlum: ['hazard', [0.78, 0.38, 0.98]],
  rugOchre: ['hazard', [0.86, 0.44, 0.16]],
  rugGreen: ['hazard', [0.17, 0.4, 0.24]],
  rugWine: ['hazard', [0.62, 0.16, 0.18]],
  rugPlum: ['hazard', [0.36, 0.19, 0.48]],
  shadow: ['dark', [0.3, 0.3, 0.34]],
  readingLamp: ['trim', [2.1, 1.62, 1.02]],
  lampShade: ['trim', [1.05, 0.66, 0.34]],
  lampDim: ['trim', [0.42, 0.34, 0.3]],
  ultra: ['accent', [1, 1, 1]],
  ultraDim: ['accent', [0.42, 0.42, 0.42]],
  ultraHot: ['accent', [2.4, 1.9, 1.7]],
  tide: ['pad', [0.36, 0.5, 1.15]],
  abyss: ['pad', [0.3, 0.34, 0.62]],
  shoal: ['pad', [0.62, 0.95, 1.75]],
  // Last caravan: red rock and sand (floor, wall), burnt white plating, graphite, weathered planks, cloth and paint on the neutral
  // hazard slot, amber lamps on trim. Violet ion light stands on accent and is used for engines only.
  rust: ['metal', [0.62, 0.3, 0.2]],
  hullWhite: ['metal', [1, 1, 1]],
  hullPale: ['metal', [1.22, 1.2, 1.14]],
  hullSmoke: ['metal', [0.42, 0.4, 0.4]],
  graphite: ['dark', [1, 1, 1]],
  graphiteDeep: ['dark', [0.5, 0.5, 0.52]],
  graphitePale: ['dark', [1.9, 1.85, 1.8]],
  petrol: ['hazard', [0.3, 1, 1.2]],
  petrolPale: ['hazard', [0.7, 1.6, 1.8]],
  driftwood: ['grate', [1, 1, 1]],
  driftwoodDeep: ['grate', [0.52, 0.48, 0.46]],
  driftwoodPale: ['grate', [1.5, 1.44, 1.34]],
  hemp: ['hazard', [1.3, 1, 0.64]],
  canvas: ['hazard', [1.9, 1.6, 1.2]],
  canvasDeep: ['hazard', [1.35, 1, 0.66]],
  saffron: ['hazard', [2.6, 1.25, 0.25]],
  madder: ['hazard', [2, 0.36, 0.26]],
  tar: ['hazard', [0.3, 0.28, 0.28]],
  bone: ['hazard', [2.6, 2.4, 2]],
  clay: ['hazard', [1.6, 0.75, 0.45]],
  lantern: ['trim', [1.9, 1.35, 0.8]],
  lanternDim: ['trim', [0.8, 0.45, 0.3]],
  sail: ['trim', [0.5, 0.45, 0.43]],
  sailEdge: ['trim', [0.44, 0.43, 0.43]],
  ionGlow: ['accent', [1, 1, 1]],
  ionDim: ['accent', [0.4, 0.38, 0.45]],
  ionHot: ['accent', [1.9, 1.8, 1.5]],
  // Deep caldera: pale heat shields with scorched feet, dark station iron, olivine light on accent for pads and routes, cool lamps on
  // trim. Nothing of the station glows red or orange: that is the lava's alone (pad slot, calderaLava.ts).
  heatShield: ['metal', [1.06, 1.04, 1]],
  shieldPale: ['metal', [1.4, 1.38, 1.32]],
  scorched: ['metal', [0.34, 0.29, 0.26]],
  station: ['metal', [0.46, 0.47, 0.5]],
  stationPale: ['metal', [0.7, 0.7, 0.72]],
  stationIron: ['dark', [1, 1, 1]],
  stationDeep: ['dark', [0.5, 0.5, 0.54]],
  tread: ['grate', [1, 1, 1]],
  lining: ['hazard', [2, 1.95, 1.8]],
  liningDeep: ['hazard', [0.9, 0.88, 0.84]],
  olivine: ['accent', [1, 1, 1]],
  olivineDim: ['accent', [0.34, 0.34, 0.4]],
  olivineHot: ['accent', [2.1, 1.5, 2.5]],
  stationLamp: ['trim', [1.6, 1.75, 1.95]],
  stationLampDim: ['trim', [0.3, 0.42, 0.62]],
  stationPane: ['dark', [0.5, 0.62, 0.95]],
  // Frost meridian: snow and bare rock share the floor slot, granite on wall, ice on grate, copper with patina and old brass on metal,
  // larch, paint and cloth on the neutral hazard slot. Oil lamps, windows, ice light and flakes on trim, golden signals on accent.
  snow: ['floor', [1.2, 1.2, 1.2]],
  snowTrod: ['floor', [0.7, 0.75, 0.82]],
  scree: ['floor', [0.2, 0.225, 0.28]],
  granite: ['wall', [1, 1, 1]],
  granitePale: ['wall', [1.55, 1.52, 1.46]],
  graniteDeep: ['wall', [0.55, 0.57, 0.63]],
  ice: ['grate', [1, 1, 1]],
  icePale: ['grate', [1.7, 1.5, 1.32]],
  iceDeep: ['grate', [0.36, 0.56, 0.78]],
  patina: ['metal', [0.4, 0.92, 0.8]],
  patinaPale: ['metal', [0.62, 1.22, 1.06]],
  brassOld: ['metal', [1.45, 1.02, 0.5]],
  brassBright: ['metal', [2.3, 1.62, 0.74]],
  ironwork: ['dark', [1, 1, 1]],
  ironDeep: ['dark', [0.48, 0.5, 0.56]],
  larch: ['hazard', [0.9, 0.7, 0.48]],
  larchPale: ['hazard', [1.75, 1.2, 0.74]],
  crateWood: ['hazard', [1.4, 0.9, 0.54]],
  larchDeep: ['hazard', [0.42, 0.36, 0.28]],
  nightBlue: ['hazard', [0.12, 0.34, 0.95]],
  signalRed: ['hazard', [1.7, 0.22, 0.28]],
  whitewash: ['hazard', [2.1, 2, 1.85]],
  stormLamp: ['trim', [1.75, 1.15, 0.56]],
  stormLampDim: ['trim', [0.8, 0.64, 0.5]],
  windowWarm: ['trim', [1.05, 0.67, 0.37]],
  flake: ['trim', [0.62, 0.97, 1.85]],
  rose: ['accent', [1, 1, 1]],
  roseDim: ['accent', [0.42, 0.4, 0.42]],
  roseHot: ['accent', [1.3, 1.35, 2.4]],
  // Condor canyon: rock is painted by canyonRock.ts on floor and wall. Pale steel and iron, glass, timber, paint and plants on the
  // neutral hazard slot, masonry of the ruin on wall, orchid light on accent for pads only, two oil lamps on trim.
  skySteel: ['metal', [1, 1, 1]],
  skySteelPale: ['metal', [1.35, 1.34, 1.3]],
  skySteelDeep: ['metal', [0.5, 0.53, 0.58]],
  skyIron: ['dark', [1, 1, 1]],
  skyIronDeep: ['dark', [0.6, 0.6, 0.64]],
  skyGrate: ['grate', [1, 1, 1]],
  skyGlass: ['hazard', [0.2, 0.82, 1.02]],
  masonrySand: ['wall', [2.35, 2.3, 1.85]],
  masonryPale: ['wall', [2.9, 2.95, 2.5]],
  masonryDeep: ['wall', [0.95, 0.88, 0.75]],
  viga: ['hazard', [1.05, 0.66, 0.42]],
  timber: ['hazard', [1.12, 0.72, 0.42]],
  timberPale: ['hazard', [1.62, 1.12, 0.68]],
  timberDeep: ['hazard', [0.78, 0.5, 0.34]],
  doryOrange: ['hazard', [2.5, 0.82, 0.1]],
  doryWhite: ['hazard', [2.4, 2.3, 2.1]],
  doryTeal: ['hazard', [0.16, 0.95, 1.05]],
  hempRope: ['hazard', [1.5, 1.18, 0.78]],
  pine: ['hazard', [0.24, 0.5, 0.2]],
  pinePale: ['hazard', [0.42, 0.74, 0.26]],
  agave: ['hazard', [0.42, 0.8, 0.56]],
  agavePale: ['hazard', [0.75, 1.15, 0.72]],
  petroglyph: ['hazard', [2.5, 2.2, 1.75]],
  blossom: ['accent', [1, 1, 1]],
  blossomDim: ['accent', [0.4, 0.42, 0.42]],
  blossomHot: ['accent', [1.1, 2.5, 1.1]],
  caveLamp: ['trim', [2, 1.84, 1.52]],
  // Spellwick hall: honey stone (wall, floor), oak and brass borrow the finishes of the archive. Wax, flames, fire and lit windows on trim,
  // stained glass and brew on the dim pad slot, moonlight on accent for pads and drops only, cloth and slate on the neutral hazard slot.
  wax: ['trim', [0.9, 1.1, 1.4]],
  waxLit: ['trim', [1.7, 1.9, 2.1]],
  flame: ['trim', [2.5, 1.9, 0.7]],
  flameTip: ['trim', [2.5, 2.5, 2.0]],
  blaze: ['trim', [2.5, 1.3, 0.45]],
  blazeDeep: ['trim', [1.8, 0.5, 0.3]],
  hallWindow: ['trim', [1.7, 1.5, 1.05]],
  hallWindowDim: ['trim', [0.62, 0.5, 0.42]],
  glassRose: ['pad', [2.1, 0.5, 0.9]],
  glassBlue: ['pad', [0.45, 0.78, 2.2]],
  glassAmber: ['pad', [2.4, 1.45, 0.45]],
  glassGreen: ['pad', [0.45, 1.45, 0.8]],
  glassViolet: ['pad', [1.15, 0.5, 2.1]],
  glassPale: ['pad', [1.9, 1.9, 1.9]],
  brew: ['pad', [0.5, 2.4, 0.75]],
  moonbeam: ['accent', [1, 1, 1]],
  moonDim: ['accent', [0.4, 0.4, 0.46]],
  housePlum: ['hazard', [0.95, 0.32, 1.35]],
  houseTeal: ['hazard', [0.3, 1.05, 1.2]],
  houseCopper: ['hazard', [2.1, 0.8, 0.3]],
  houseRose: ['hazard', [1.9, 0.72, 0.95]],
  carpetNight: ['hazard', [0.42, 0.32, 1.0]],
  carpetTrim: ['hazard', [1.9, 1.3, 0.5]],
  roofSlate: ['hazard', [0.42, 0.46, 0.86]],
  roofSlateDeep: ['hazard', [0.3, 0.32, 0.6]],
  ivy: ['hazard', [0.3, 0.62, 0.34]],
  ivyPale: ['hazard', [0.5, 0.9, 0.42]],
  parchment: ['hazard', [2.3, 2.0, 1.45]],
  castIron: ['hazard', [0.34, 0.34, 0.42]],
  // Highline: raw concrete (wall, floor), galvanised steel, paint, timber and nets on the neutral hazard slot. Route light stands on
  // accent, sky in the windows and site lamps on trim.
  concrete: ['wall', [1, 1, 1]],
  concretePale: ['wall', [1.24, 1.23, 1.2]],
  concreteDeep: ['wall', [0.6, 0.6, 0.62]],
  concreteDark: ['wall', [0.24, 0.25, 0.28]],
  screed: ['floor', [1, 1, 1]],
  screedPale: ['floor', [1.3, 1.29, 1.25]],
  gravel: ['floor', [0.7, 0.68, 0.66]],
  galvanised: ['metal', [1, 1, 1]],
  galvanisedDeep: ['metal', [0.5, 0.52, 0.56]],
  grating: ['metal', [1.12, 1.1, 1.06]],
  siteIron: ['dark', [1, 1, 1]],
  siteIronDeep: ['dark', [0.45, 0.46, 0.5]],
  siteYellow: ['hazard', [2.3, 1.12, 0.12]],
  siteYellowDeep: ['hazard', [1.2, 0.55, 0.1]],
  primer: ['hazard', [1.35, 0.3, 0.17]],
  primerDeep: ['hazard', [0.75, 0.17, 0.12]],
  siteWhite: ['hazard', [2.2, 2.16, 2.05]],
  siteBlack: ['hazard', [0.14, 0.14, 0.16]],
  netBlue: ['hazard', [0.16, 0.62, 1.35]],
  netBlueDeep: ['hazard', [0.09, 0.36, 0.85]],
  netGreen: ['hazard', [0.2, 0.72, 0.42]],
  board: ['grate', [1.02, 0.6, 0.32]],
  boardPale: ['grate', [1.35, 0.88, 0.5]],
  boardDeep: ['grate', [0.5, 0.29, 0.17]],
  soil: ['grate', [0.16, 0.1, 0.07]],
  leaf: ['grate', [0.13, 0.36, 0.13]],
  leafPale: ['grate', [0.27, 0.46, 0.13]],
  brick: ['wall', [1.3, 0.46, 0.3]],
  brickPale: ['wall', [1.6, 0.66, 0.42]],
  paintYellow: ['floor', [2.3, 1.35, 0.25]],
  paintWhite: ['floor', [2.2, 2.1, 1.9]],
  paintDark: ['floor', [0.22, 0.22, 0.25]],
  cloth: ['hazard', [1, 1, 1]],
  clothBack: ['hazard', [0.7, 0.68, 0.66]],
  clothSun: ['hazard', [2.5, 2.1, 1.35]],
  clothRose: ['hazard', [0.85, 0.24, 0.32]],
  clothNight: ['hazard', [0.1, 0.13, 0.3]],
  clothRoute: ['hazard', [0.2, 1.7, 1.6]],
  clothTealDeep: ['hazard', [0.16, 0.72, 0.78]],
  solar: ['metal', [0.16, 0.3, 0.72]],
  route: ['accent', [1, 1, 1]],
  routeDim: ['accent', [0.4, 0.42, 0.45]],
  paneSky: ['trim', [0.34, 0.5, 0.68]],
  paneDawn: ['trim', [1, 0.66, 0.42]],
  siteLamp: ['trim', [1.6, 1.35, 0.95]],
  siteLampHot: ['trim', [2.5, 2.2, 1.7]],
  festoon: ['trim', [2.4, 1.15, 0.32]],
  poolWater: ['trim', [0.1, 0.85, 1.05]],
  signDark: ['dark', [0.3, 0.3, 0.38]],
  signCoral: ['trim', [1.5, 0.16, 0.12]],
  signAmber: ['trim', [1.7, 0.72, 0.1]],
  signCyan: ['trim', [0.03, 0.92, 1.15]],
  signViolet: ['trim', [0.62, 0.14, 1.5]],
  signRed: ['trim', [2.4, 0.14, 0.1]],
  // Spire inlays. The accent material also carries the cool edge paint.
  nickel: ['metal', [2.85, 2.8, 2.45]],
  slate: ['metal', [0.42, 0.53, 0.72]],
  brass: ['metal', [2.6, 1.24, 0.36]],
  mint: ['accent', [0.3, 1.94, 2.29]],
  arc: ['trim', [1.32, 0.48, 1.6]],
  ion: ['trim', [1.8, 2.5, 2.5]],
  iris: ['trim', [0.39, 0.89, 1.68]],
  chalk: ['accent', [0.48, 0.98, 2.5]],
  gold: ['accent', [1.46, 0.83, 0.3]],
  // Cryo ceramic coatings and luminous inserts. Lamp colours compensate
  // for the blue and amber base colours of the two shared unlit slots.
  ceramic: ['wall', [3.6, 2.95, 2.55]],
  frost: ['wall', [1.32, 1.88, 2.51]],
  titanium: ['metal', [2.4, 2.28, 2.2]],
  cobalt: ['metal', [0.46, 0.82, 1.64]],
  cyan: ['trim', [0.3, 1.24, 1.48]],
  blue: ['trim', [0.3, 0.3, 0.94]],
  plasma: ['trim', [0.84, 2.5, 2.5]],
  white: ['trim', [2.5, 1.44, 1.28]],
  violet: ['trim', [1.64, 0.3, 1.55]],
  amber: ['accent', [1.2, 0.88, 0.55]],
  steel: ['metal', [1, 1.12, 1.24]],
  edge: ['metal', [1.65, 1.86, 2.2]],
  carbon: ['dark', [0.43, 0.45, 0.5]],
  iron: ['dark', [1, 1, 1]],
  cast: ['wall', [0.87, 0.84, 0.84]],
  oxide: ['metal', [1.48, 0.61, 0.32]],
  ochre: ['metal', [2.5, 1.18, 0.31]],
  cold: ['wall', [0.49, 1.27, 1.68]],
  stripe: ['hazard', [0.88, 0.88, 0.88]],
  fire: ['trim', [2.5, 2.5, 1.7]],
  heat: ['trim', [2.1, 0.58, 0.3]],
  ember: ['trim', [0.66, 0.34, 0.3]],
  lamp: ['accent', [2.2, 2.2, 2.2]],
  signal: ['accent', [0.31, 1.14, 1.56]],
  ink: ['accent', [0.83, 0.62, 0.44]],
} satisfies Record<string, [MatSlot, Point]>;

/** Slot and tint of a finish, for faces with a colour of their own at every corner. */
export const finishOf = (m: Finish): readonly [MatSlot, Point] => palette[m];

export class Frame {
  constructor(
    readonly emit: Face,
    readonly origin: Point = [0, 0, 0],
    readonly turn = 0,
    readonly fine = true,
  ) {}

  at(x: number, y: number, z: number): Point {
    const [a, b, c] = this.origin;
    switch (this.turn) {
      case 1:
        return [a + z, b + y, c - x];
      case 2:
        return [a - x, b + y, c - z];
      case 3:
        return [a - z, b + y, c + x];
      default:
        return [a + x, b + y, c + z];
    }
  }

  face(m: Finish, ...points: Point[]): void {
    const [slot, tint] = palette[m];
    this.emit(
      slot,
      tint,
      points.map((p) => this.at(...p)),
    );
  }

  // Winding of the front polygon is CCW. Omit the back on flush plates.
  plate(m: Finish, xy: XY[], back: number, front: number, closed = false): void {
    const rim = (z: number) => xy.map(([x, y]): Point => [x, y, z]);
    const a = rim(back),
      b = rim(front);
    this.face(m, ...b);
    if (back === front) return;
    if (closed) this.face(m, ...a.slice().reverse());
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      this.face(m, a[i], a[j], b[j], b[i]);
    }
  }

  box(m: Finish, x: number, y: number, z: number, w: number, h: number, d: number, closed = true): void {
    this.plate(
      m,
      [
        [x - w / 2, y - h / 2],
        [x + w / 2, y - h / 2],
        [x + w / 2, y + h / 2],
        [x - w / 2, y + h / 2],
      ],
      z - d / 2,
      z + d / 2,
      closed,
    );
  }

  panel(m: Finish, x: number, y: number, z: number, w: number, h: number, cut = 0): void {
    if (!cut) return this.box(m, x, y, z, w, h, 0);
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2;
    this.plate(
      m,
      [
        [l + cut, b],
        [r - cut, b],
        [r, b + cut],
        [r, t - cut],
        [r - cut, t],
        [l + cut, t],
        [l, t - cut],
        [l, b + cut],
      ],
      z,
      z,
    );
  }

  beam(m: Finish, x: number, y: number, u: number, v: number, z: number, width: number, depth: number): void {
    const k = width / (2 * Math.hypot(u - x, v - y)),
      a = (y - v) * k,
      b = (u - x) * k;
    this.plate(
      m,
      [
        [x - a, y - b],
        [u - a, v - b],
        [u + a, v + b],
        [x + a, y + b],
      ],
      z - depth / 2,
      z + depth / 2,
      true,
    );
  }

  // Lathe a profile specified as [axial position, radius, finish to next
  // point]. A reversal along the axis forms the inside of a duct or ring.
  lathe(axis: 'x' | 'y' | 'z', centre: Readonly<Point>, n: number, profile: [number, number, Finish?][], half = false): void {
    const [x, y, z] = centre;
    const rings = profile.map(([h, r]) =>
      Array.from({ length: n + 1 }, (_, i): Point => {
        const theta = ((half ? Math.PI : 2 * Math.PI) * i) / n;
        const a = r * Math.cos(theta),
          b = r * Math.sin(theta);
        if (axis === 'y') return [x - a, y + h, z + b];
        if (axis === 'x') return [x + h, y + a, z + b];
        return [x + a, y + b, z + h];
      }),
    );
    for (let j = 1; j < rings.length; j++) {
      const a = rings[j - 1],
        b = rings[j],
        m = profile[j - 1][2]!;
      for (let i = 0; i < n; i++) {
        const points = [a[i], a[i + 1], b[i + 1], b[i]];
        if (!profile[j][1]) points.pop();
        if (!profile[j - 1][1]) points.shift();
        this.face(m, ...points);
      }
    }
  }

  pipe(m: Finish, axis: 'x' | 'y' | 'z', centre: Readonly<Point>, r: number, length: number, sides = 8): void {
    this.lathe(axis, centre, sides, [
      [-length / 2, r, m],
      [length / 2, r],
    ]);
  }

  // Stencilled serial digits, painted directly on the host plate.
  number(value: string, x: number, y: number, z: number, size: number, m: Finish = 'ink'): void {
    const segments = [0x77, 0x24, 0x5d, 0x6d, 0x2e, 0x6b, 0x7b, 0x25, 0x7f, 0x6f];
    for (let i = 0; i < value.length; i++) {
      const cx = x + (i - (value.length - 1) / 2) * size * 0.77;
      const mask = segments[Number(value[i])];
      for (let j = 0; j < 7; j++) {
        if (!(mask & (1 << j))) continue;
        const h = j % 3 === 0;
        this.panel(
          m,
          cx + (h ? 0 : j % 3 === 1 ? -0.25 : 0.25) * size,
          y + (h ? 1 - j / 3 : j < 3 ? 0.5 : -0.5) * size * 0.5,
          z,
          (h ? 0.45 : 0.135) * size,
          (h ? 0.13 : 0.34) * size,
        );
      }
    }
  }
}

const origin: Point = [0, 0, 0];
// Keep the fabrication tools in local metres for inclined and radial parts.
// +Z points away from the core, +X follows its circumference.
export function radial(f: Frame, angle: number, radius = 0): Frame {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return new Frame(
    (m, t, p) =>
      f.emit(
        m,
        t,
        p.map(([x, y, z]) => f.at(x * c + (z + radius) * s, y, (z + radius) * c - x * s)),
      ),
    origin,
    0,
    f.fine,
  );
}

// Local +Z is the face normal. The same cut plates can face up or down.
export function horizontal(f: Frame, height: number, down = false): Frame {
  const k = down ? -1 : 1;
  return new Frame(
    (m, t, p) =>
      f.emit(
        m,
        t,
        p.map(([x, y, z]) => f.at(x, height + k * z, -k * y)),
      ),
    origin,
    0,
    f.fine,
  );
}
