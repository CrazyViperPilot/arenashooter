// Lobby (ARCHITECTURE §9.6, docs/menu-lobby): ready room of the fighters with a large display that shows the chosen arena, the
// five weapons on a rack and the floor plan as a hologram. Room, fittings and baked light come from `render/lobby/*`; here they
// get the level materials (theme `lobby`), so the lobby needs no shader program of its own. Browser only (canvas textures).
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshBasicMaterial,
  PlaneGeometry, SRGBColorSpace, type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapId } from '../core/types';
import type { MatSlot } from '../maps/MapDef';
import { MAPS } from '../maps/registry';
import { ARENA_COLOR } from '../ui/menu/arenaInfo';
import { drawPreview, type ArenaPreviews } from '../ui/menu/previews';
import { getMinimapCanvas } from '../ui/minimap';
import { buildArmory } from './lobby/armory';
import { buildLobbyGeometry } from './lobby/build';
import { DISPLAY, displayPoly, TABLE } from './lobby/fittings';
import { ROOM } from './lobby/room';
import { getLevelMaterials, shareGlowProgram, type Quality } from './materials';

/** Where to put the rig: middle of the deck, facing −Z (menus open in front of the head). */
export const LOBBY_SPAWN = { x: 0, y: 0, z: 0, yaw: 0 } as const;

/** Edge length of the light grid: finer than in the arenas, the room is small and seen from close by. */
const LIGHT_CELL = 0.65;
const PICTURE = { w: 1024, h: 552 } as const;
/** The picture drifts slowly inside the display, as if a camera hovered in the arena. */
const DRIFT = { zoom: 0.93, x: 0.05, y: 0.031 } as const;
const HOLO_SPIN = 0.16; // rad/s
const HOLO_TILT = -0.85;
const RING_SPIN = 0.006;
const FADE = 0.45; // s

export class LobbyView {
  readonly group = new Group();
  /** Setting "reduced motion": hologram, picture and the station outside stand still. */
  still = false;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly slots = new Map<MatSlot, Mesh>();
  private readonly signal: MeshBasicMaterial;
  private readonly picture: CanvasTexture;
  private readonly pictureCtx: CanvasRenderingContext2D;
  private readonly pane: MeshBasicMaterial;
  private readonly plan: CanvasTexture;
  private readonly planCtx: CanvasRenderingContext2D;
  private readonly holo: Mesh;
  private readonly station: Mesh;
  private time = 0;
  private fade = 1;
  private mapId: MapId;

  constructor(mapId: MapId, private readonly previews: ArenaPreviews | null, quality: Quality = 'balanced') {
    this.mapId = mapId;
    this.group.name = 'lobby';
    this.signal = this.own(new MeshBasicMaterial({ vertexColors: true }));
    shareGlowProgram(this.signal);
    const materials = getLevelMaterials('lobby', quality);
    for (const [slot, geo] of buildLobbyGeometry(LIGHT_CELL)) this.slots.set(slot, this.add(slot, this.own(geo), slot === 'pad' ? this.signal : materials[slot]));

    const arms = buildArmory();
    this.add('weapons', this.own(arms.lit), arms.litMaterial);
    this.add('weaponGlow', this.own(arms.glow), arms.glowMaterial);

    // Display: the pane is cut like the menus, the picture is a canvas that is redrawn when the choice changes.
    [this.picture, this.pictureCtx] = this.canvas(PICTURE.w, PICTURE.h);
    this.picture.repeat.setScalar(DRIFT.zoom);
    this.pane = this.own(new MeshBasicMaterial({ map: this.picture, toneMapped: false, transparent: true }));
    this.add('display', this.own(paneGeometry()), this.pane);

    // Floor plan above the table, turned towards the player.
    [this.plan, this.planCtx] = this.canvas(512, 512);
    const holoMat = this.own(new MeshBasicMaterial({ map: this.plan, transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false, toneMapped: false, side: DoubleSide }));
    holoMat.forceSinglePass = true;
    const a = (TABLE.az * Math.PI) / 180, root = new Group();
    root.position.set(Math.sin(a) * TABLE.dist, TABLE.holo, -Math.cos(a) * TABLE.dist);
    root.rotation.set(0, -a, 0);
    const tilt = new Group();
    tilt.rotation.x = HOLO_TILT;
    this.holo = new Mesh(this.own(new PlaneGeometry(TABLE.size, TABLE.size)), holoMat);
    this.holo.name = 'lobby.hologram';
    tilt.add(this.holo);
    root.add(tilt);
    this.group.add(root);

    // Outer ring of the station, seen through the windows and the skylight.
    this.station = this.add('station', this.own(stationGeometry()), materials.accent);
    this.station.matrixAutoUpdate = true;
    this.station.rotation.set(0.16, 0, 0.1);
    this.show(mapId);
  }

  private own<T extends { dispose(): void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  private add(name: string, geo: BufferGeometry, mat: Material): Mesh {
    const m = new Mesh(geo, mat);
    m.name = `lobby.${name}`;
    m.matrixAutoUpdate = false;
    this.group.add(m);
    return m;
  }

  private canvas(w: number, h: number): [CanvasTexture, CanvasRenderingContext2D] {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d'), tex = this.own(new CanvasTexture(c));
    if (ctx === null) throw new Error('2D canvas context unavailable');
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 4;
    return [tex, ctx];
  }

  get currentMap(): MapId {
    return this.mapId;
  }

  /** The level materials are cached per quality and dropped when the preset changes: fetch the current ones. */
  setQuality(q: Quality): void {
    const materials = getLevelMaterials('lobby', q);
    for (const [slot, m] of this.slots) if (slot !== 'pad') m.material = materials[slot];
    this.station.material = materials.accent;
  }

  /** Shows another arena on the display and on the table. */
  setMap(id: MapId): void {
    if (id === this.mapId) return;
    this.mapId = id;
    this.fade = 0;
    this.show(id);
  }

  /** Draws the current arena again (its picture has arrived). */
  redraw(): void {
    this.show(this.mapId);
  }

  private show(id: MapId): void {
    const { w, h } = PICTURE, g = this.pictureCtx;
    drawPreview(g, this.previews, id, 0, 0, w, h, 0.42);
    // Glass: darker towards the rim, fine lines of the panel.
    const edge = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.62);
    edge.addColorStop(0, 'rgba(6,10,18,0)');
    edge.addColorStop(1, 'rgba(6,10,18,0.5)');
    g.fillStyle = edge;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(6,10,18,0.09)';
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    this.picture.needsUpdate = true;

    const c = this.planCtx;
    c.clearRect(0, 0, 512, 512);
    c.drawImage(getMinimapCanvas(MAPS[id], 512, 'holo'), 0, 0);
    this.plan.needsUpdate = true;
    this.signal.color = new Color(ARENA_COLOR[id]);
    this.light();
  }

  private light(): void {
    this.pane.color.setScalar(0.12 + 0.88 * this.fade * this.fade * (3 - 2 * this.fade));
  }

  /** Once per frame while the lobby is visible. */
  update(dt: number): void {
    if (this.fade < 1) {
      this.fade = this.still ? 1 : Math.min(1, this.fade + dt / FADE);
      this.light();
    }
    if (this.still) return;
    this.time += dt;
    const room = 1 - DRIFT.zoom;
    this.picture.offset.set(room * (0.5 + 0.5 * Math.sin(this.time * DRIFT.x)), room * (0.5 + 0.5 * Math.sin(this.time * DRIFT.y + 1)));
    this.holo.rotation.z = this.time * HOLO_SPIN;
    this.station.rotation.y = this.time * RING_SPIN;
  }

  setVisible(v: boolean): void {
    this.group.visible = v;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}

function paneGeometry(): BufferGeometry {
  const poly = displayPoly(), g = new BufferGeometry(), idx: number[] = [];
  g.setAttribute('position', new BufferAttribute(new Float32Array(poly.flatMap(([x, y]) => [x, y, -ROOM.half + DISPLAY.depth])), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(poly.flatMap(([x, y]) => [(x - DISPLAY.x) / DISPLAY.w, (y - DISPLAY.y) / DISPLAY.h])), 2));
  for (let i = 2; i < poly.length; i++) idx.push(0, i - 1, i);
  g.setIndex(idx);
  return g;
}

const TINT = [0.62, 0.84, 1.35] as const;
/** A ring of modules with gaps and small lamps, 58 m away. */
function stationGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [], n = 44, r = 58;
  const module = (w: number, h: number, d: number, y: number, a: number, k: number): void => {
    const g = new BoxGeometry(w, h, d).translate(0, y, r).rotateY(a), c = new Float32Array(g.getAttribute('position').count * 3).map((_, i) => k * TINT[i % 3]!);
    g.deleteAttribute('normal');
    g.setAttribute('color', new BufferAttribute(c, 3));
    parts.push(g);
  };
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    // Two hull bands with a dark joint, a truss line below, lamps on every fourth module.
    module(7.4, 0.5, 1.4, 0.32, a, i % 4 === 0 ? 0.3 : 0.2);
    module(7.4, 0.42, 1.4, -0.22, a, 0.11);
    if (i % 4 === 0) module(2.2, 2.1, 1.6, 0, a, 0.16);
    module(8.3, 0.1, 0.6, -0.8, a, 0.13);
    module(0.5, 0.12, 1.5, 0.3, a + 0.035, i % 4 === 0 ? 2.2 : 0.9);
  }
  const g = mergeGeometries(parts);
  if (g === null) throw new Error('station ring: merge failed');
  for (const p of parts) p.dispose();
  return g;
}
