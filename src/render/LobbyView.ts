// Menu environment (ARCHITECTURE §9.6): an 8 m round platform with an emissive rim, starfield sky, a title sign and a slowly
// rotating holographic top-down minimap of the selected arena. About ten draw calls; no locomotion (turning only).
// Lighting / fog come from `THEMES.lobby` via `GameRenderer.setEnvironment`. Browser only (canvas textures).
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Points, PointsMaterial, RingGeometry, SRGBColorSpace, TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GAME_TITLE, type MapId } from '../core/types';
import { Rng } from '../core/rng';
import { MAPS } from '../maps/registry';
import { getMinimapCanvas } from '../ui/minimap';
import { UI_FONT } from '../ui/theme';

const ACCENT = 0x35d6ff;
export const LOBBY_PLATFORM_RADIUS = 4;
/** Where to put the rig: platform centre, facing −Z (menus open in front of the head). */
export const LOBBY_SPAWN = { x: 0, y: 0, z: 0, yaw: 0 } as const;

const AZIMUTH = (40 * Math.PI) / 180;
const SIGN_AZIMUTH = (33 * Math.PI) / 180;
const HOLO_DISTANCE = 3.5;
const HOLO_HEIGHT = 1.95;
const HOLO_SIZE = 1.5;
const HOLO_SPIN = 0.28; // rad/s

function platformTexture(): CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d');
  if (g === null) throw new Error('2D canvas context unavailable');
  g.fillStyle = '#0c1322';
  g.fillRect(0, 0, s, s);
  g.strokeStyle = 'rgba(53,214,255,0.22)';
  g.lineWidth = 2;
  for (let i = 1; i < 16; i++) {
    g.beginPath();
    g.moveTo((i * s) / 16, 0);
    g.lineTo((i * s) / 16, s);
    g.moveTo(0, (i * s) / 16);
    g.lineTo(s, (i * s) / 16);
    g.stroke();
  }
  g.strokeStyle = 'rgba(53,214,255,0.7)';
  g.lineWidth = 4;
  for (const r of [0.2, 0.36, 0.5]) {
    g.beginPath();
    g.arc(s / 2, s / 2, r * s * 0.96, 0, Math.PI * 2);
    g.stroke();
  }
  g.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(s / 2 + Math.cos(a) * s * 0.2, s / 2 + Math.sin(a) * s * 0.2);
    g.lineTo(s / 2 + Math.cos(a) * s * 0.34, s / 2 + Math.sin(a) * s * 0.34);
    g.stroke();
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function signTexture(): CanvasTexture {
  const w = 1024;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g === null) throw new Error('2D canvas context unavailable');
  g.clearRect(0, 0, w, h);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold 120px ${UI_FONT}`;
  g.shadowColor = '#35d6ff';
  g.shadowBlur = 36;
  g.fillStyle = '#d8faff';
  g.fillText(GAME_TITLE, w / 2, h / 2 - 8);
  g.shadowBlur = 0;
  g.fillStyle = '#35d6ff';
  g.fillRect(w * 0.12, h - 38, w * 0.76, 6);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class LobbyView {
  readonly group = new Group();
  private readonly disposables: { dispose(): void }[] = [];
  private readonly holoTextures = new Map<MapId, CanvasTexture>();
  private readonly holoMat: MeshBasicMaterial;
  private readonly holoSpin: Mesh;
  private readonly rimGlow: MeshBasicMaterial;
  private time = 0;
  private mapId: MapId;

  constructor(mapId: MapId = 'foundry') {
    this.mapId = mapId;
    this.group.name = 'lobby';

    // Platform (top cap carries the texture) + rims.
    const platTex = platformTexture();
    this.disposables.push(platTex);
    const platGeo = new CylinderGeometry(LOBBY_PLATFORM_RADIUS, 2.6, 0.7, 64, 1).translate(0, -0.35, 0);
    const platMat = new MeshStandardMaterial({ map: platTex, roughness: 0.55, metalness: 0.35 });
    const platform = new Mesh(platGeo, platMat);
    platform.name = 'lobby.platform';
    this.group.add(platform);
    this.disposables.push(platGeo, platMat);

    const rimGeo = new TorusGeometry(LOBBY_PLATFORM_RADIUS, 0.05, 6, 96).rotateX(Math.PI / 2).translate(0, 0.02, 0);
    const rimMat = new MeshBasicMaterial({ color: ACCENT, toneMapped: false });
    const rim = new Mesh(rimGeo, rimMat);
    rim.name = 'lobby.rim';
    this.group.add(rim);
    this.disposables.push(rimGeo, rimMat);

    const glowGeo = new TorusGeometry(LOBBY_PLATFORM_RADIUS + 0.02, 0.22, 6, 96).rotateX(Math.PI / 2).translate(0, 0.02, 0);
    this.rimGlow = new MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.18, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    const glow = new Mesh(glowGeo, this.rimGlow);
    glow.name = 'lobby.rimGlow';
    this.group.add(glow);
    this.disposables.push(glowGeo, this.rimGlow);

    // Pylons around the platform (one merged body mesh + one merged emissive strip mesh) incl. pedestals for hologram and sign.
    const bodies: BufferGeometry[] = [];
    const strips: BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const h = i % 2 === 0 ? 3.4 : 2.2;
      const x = Math.sin(a) * 4.9;
      const z = -Math.cos(a) * 4.9;
      bodies.push(new BoxGeometry(0.5, h, 0.5).translate(x, h / 2 - 0.2, z));
      strips.push(new BoxGeometry(0.1, h * 0.8, 0.52).rotateY(-a).translate(x, h / 2 - 0.2, z));
    }
    const hx = Math.sin(AZIMUTH) * HOLO_DISTANCE;
    const hz = -Math.cos(AZIMUTH) * HOLO_DISTANCE;
    bodies.push(new CylinderGeometry(0.28, 0.4, 1.05, 16).translate(hx, 0.525, hz));
    strips.push(new CylinderGeometry(0.3, 0.3, 0.05, 16).translate(hx, 1.05, hz));
    const sx = -Math.sin(SIGN_AZIMUTH) * 3.6;
    const sz = -Math.cos(SIGN_AZIMUTH) * 3.6;
    bodies.push(new BoxGeometry(0.12, 2.0, 0.12).translate(sx, 1.0, sz));
    const bodyGeo = mergeGeometries(bodies);
    const stripGeo = mergeGeometries(strips);
    for (const g of [...bodies, ...strips]) g.dispose();
    if (bodyGeo === null || stripGeo === null) throw new Error('lobby geometry merge failed');
    const bodyMat = new MeshStandardMaterial({ color: 0x1a2233, roughness: 0.5, metalness: 0.5 });
    const stripMat = new MeshBasicMaterial({ color: ACCENT, toneMapped: false });
    const bodyMesh = new Mesh(bodyGeo, bodyMat);
    const stripMesh = new Mesh(stripGeo, stripMat);
    bodyMesh.name = 'lobby.pylons';
    stripMesh.name = 'lobby.pylonStrips';
    this.group.add(bodyMesh, stripMesh);
    this.disposables.push(bodyGeo, stripGeo, bodyMat, stripMat);

    // Title sign (left) and hologram (right), both turned toward the rig origin.
    const signTex = signTexture();
    const signGeo = new PlaneGeometry(2.0, 0.5);
    const signMat = new MeshBasicMaterial({ map: signTex, transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide });
    const sign = new Mesh(signGeo, signMat);
    sign.name = 'lobby.sign';
    sign.position.set(sx, 2.35, sz);
    sign.lookAt(0, 2.0, 0);
    this.group.add(sign);
    this.disposables.push(signTex, signGeo, signMat);

    const holoRoot = new Group();
    holoRoot.name = 'lobby.hologram';
    holoRoot.position.set(hx, HOLO_HEIGHT, hz);
    holoRoot.lookAt(0, 1.5, 0);
    this.group.add(holoRoot);
    const holoGeo = new PlaneGeometry(HOLO_SIZE, HOLO_SIZE);
    this.holoMat = new MeshBasicMaterial({
      map: this.holoTexture(mapId), transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false, toneMapped: false, side: DoubleSide,
    });
    this.holoSpin = new Mesh(holoGeo, this.holoMat);
    holoRoot.add(this.holoSpin);
    const frameGeo = new RingGeometry(HOLO_SIZE * 0.78, HOLO_SIZE * 0.8, 64);
    const frameMat = new MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false, toneMapped: false, side: DoubleSide });
    holoRoot.add(new Mesh(frameGeo, frameMat));
    this.disposables.push(holoGeo, this.holoMat, frameGeo, frameMat);

    // Sky: stars + a tilted ring.
    const rng = new Rng(7);
    const n = 700;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const tint = new Vector3();
    for (let i = 0; i < n; i++) {
      const u = rng.range(-1, 1);
      const phi = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - u * u);
      pos[i * 3] = Math.cos(phi) * r * 95;
      pos[i * 3 + 1] = u * 95;
      pos[i * 3 + 2] = Math.sin(phi) * r * 95;
      const k = rng.range(0.45, 1);
      tint.set(k, k, k).lerp(rng.chance(0.3) ? new Vector3(0.5, 0.9, 1) : new Vector3(1, 1, 1), 0.5);
      col[i * 3] = tint.x;
      col[i * 3 + 1] = tint.y;
      col[i * 3 + 2] = tint.z;
    }
    const starGeo = new BufferGeometry();
    starGeo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    starGeo.setAttribute('color', new Float32BufferAttribute(col, 3));
    const starMat = new PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false, toneMapped: false });
    const stars = new Points(starGeo, starMat);
    stars.name = 'lobby.stars';
    stars.frustumCulled = false;
    this.group.add(stars);
    this.disposables.push(starGeo, starMat);

    const ringGeo = new TorusGeometry(70, 0.45, 6, 160).rotateX(Math.PI / 2 - 0.35).rotateY(0.6).translate(0, 10, 0);
    const ringMat = new MeshBasicMaterial({ color: 0x2a5aa8, fog: false, toneMapped: false });
    const skyRing = new Mesh(ringGeo, ringMat);
    skyRing.name = 'lobby.skyRing';
    skyRing.frustumCulled = false;
    this.group.add(skyRing);
    this.disposables.push(ringGeo, ringMat);
  }

  get currentMap(): MapId {
    return this.mapId;
  }

  private holoTexture(id: MapId): CanvasTexture {
    let tex = this.holoTextures.get(id);
    if (tex === undefined) {
      tex = new CanvasTexture(getMinimapCanvas(MAPS[id], 512, 'holo'));
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = 4;
      this.holoTextures.set(id, tex);
    }
    return tex;
  }

  /** Show another arena on the hologram (the menu calls this when a card is selected). */
  setMap(id: MapId): void {
    if (id === this.mapId) return;
    this.mapId = id;
    this.holoMat.map = this.holoTexture(id);
    this.holoMat.needsUpdate = true;
  }

  /** Once per frame while the lobby is visible. */
  update(dt: number): void {
    this.time += dt;
    this.holoSpin.rotation.z = this.time * HOLO_SPIN;
    this.rimGlow.opacity = 0.16 + 0.08 * Math.sin(this.time * 1.6);
  }

  setVisible(v: boolean): void {
    this.group.visible = v;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    for (const t of this.holoTextures.values()) t.dispose();
    this.holoTextures.clear();
  }
}
