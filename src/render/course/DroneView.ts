// The drones on HIGHLINE as one sees them (docs/highline): they turn to the climber, lean into their flight, and their eye tells every
// salvo before it comes. Shot down, one tumbles into the depth. Reads the sim state only. Three draw calls whose materials are twins
// of the robots', so no shader program comes on top. Nothing is allocated after the constructor.
import {
  Color, DynamicDrawUsage, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3, type BufferGeometry, type Material, type Object3D,
} from 'three';
import type { EventBus } from '../../core/events';
import { clamp, wrapAngle } from '../../core/math';
import type { Actor } from '../../sim/Actor';
import type { GameEvent } from '../../sim/events';
import { charge, type Post, type PostsState } from '../../sim/posts';
import type { World } from '../../sim/World';
import { armorMaterial } from '../botArmor';
import type { FxDirector } from '../effects/FxDirector';
import { T_GLOW, T_RING } from '../effects/FxAtlas';
import type { GlowSprites } from '../effects/GlowSprites';
import { interpVec3 } from '../interp';
import { EYE_Z, hullGeometry, lampGeometry, ROTORS, rotorGeometry } from './droneShape';

const FLASH = 0.12;
const FALL = 3.2; // s a wreck is seen
const TURN = 4; // 1/s: how fast it turns to the climber
const LEAN = 0.09, LEAN_MAX = 0.4; // rad per m/s
const SIZE = 1.2; // the shape is drawn for a radius of half a metre
const SPIN = 38; // rad/s of the rotors
const Y = new Vector3(0, 1, 0);

interface Drone { readonly post: Post; readonly actor: Actor; yaw: number; pitch: number; roll: number; flash: number; dead: number; readonly at: Vector3; readonly turn: Quaternion; readonly eye: Vector3 }

export class DroneView {
  private readonly hulls: InstancedMesh;
  private readonly rotors: InstancedMesh;
  private readonly lamps: InstancedMesh;
  private readonly drones: Drone[] = [];
  private readonly response: InstancedBufferAttribute[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private readonly unsubs: (() => void)[];
  private time = 0;
  private readonly m = new Matrix4();
  private readonly frame = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler(0, 0, 0, 'YXZ');
  private readonly v = new Vector3();
  private readonly w = new Vector3();
  private readonly cam = new Vector3();
  private readonly camQ = new Quaternion();
  private readonly color = new Color();

  constructor(private readonly parent: Object3D, private readonly camera: Object3D, private readonly world: World, posts: PostsState, bus: EventBus<GameEvent>, private readonly fx: FxDirector) {
    for (const post of posts.list) {
      if (post.def.kind !== 'drone' || post.actor === null) continue;
      this.drones.push({ post, actor: post.actor, yaw: 0, pitch: 0, roll: 0, flash: 0, dead: -1, at: new Vector3(), turn: new Quaternion(), eye: new Vector3() });
    }
    const n = this.drones.length, armor = armorMaterial(), light = new MeshBasicMaterial({ vertexColors: true });
    this.hulls = this.instanced('drone.hulls', hullGeometry(), armor, n, true);
    this.rotors = this.instanced('drone.rotors', rotorGeometry(), armor, n * ROTORS.length, true);
    this.lamps = this.instanced('drone.lamps', lampGeometry(), light, n, false);
    this.drones.forEach((d, i) => { this.hulls.setColorAt(i, this.color.setHex(d.actor.color)); });
    this.owned.push(armor, light);
    if (armor.map !== null) this.owned.push(armor.map);
    fx.moreGlow = (glow): void => this.writeGlow(glow);
    this.unsubs = [
      bus.on('damage', (e) => { for (const d of this.drones) if (d.actor.id === e.victim) d.flash = FLASH; }),
      bus.on('kill', (e) => { for (const d of this.drones) if (d.actor.id === e.victim) { d.dead = 0; fx.blast(d.at.x, d.at.y, d.at.z, 1.3); } }),
    ];
  }

  private instanced(name: string, geometry: BufferGeometry, material: Material, n: number, armor: boolean): InstancedMesh {
    if (armor) {
      const still = new InstancedBufferAttribute(new Float32Array(n * 4), 4), response = new InstancedBufferAttribute(new Float32Array(n * 2), 2);
      for (let i = 0; i < n; i++) { still.setXYZW(i, 0, 0, 0, 1); response.setXY(i, 0, 1); }
      geometry.setAttribute('kneeRotation', still);
      geometry.setAttribute('ankleRotation', still);
      geometry.setAttribute('response', response.setUsage(DynamicDrawUsage));
      this.response.push(response);
    }
    const mesh = new InstancedMesh(geometry, material, n);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < n; i++) { mesh.setColorAt(i, this.color.setRGB(1, 1, 1)); mesh.setMatrixAt(i, this.m); }
    this.parent.add(mesh);
    this.owned.push(geometry);
    return mesh;
  }

  /** Per rendered frame, before the effects. */
  sync(alpha: number, dt: number, now: number): void {
    this.time += dt;
    this.camera.getWorldPosition(this.cam);
    this.camera.getWorldQuaternion(this.camQ);
    const me = this.world.actors[0]!, k = 1 - Math.exp(-dt * TURN);
    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i]!, a = d.actor;
      if (a.alive) this.fly(d, a, me, alpha, k);
      else if (d.dead >= 0) this.tumble(d, dt);
      d.flash = Math.max(0, d.flash - dt);
      const shown = a.alive || (d.dead >= 0 && d.dead < FALL), f = d.flash / FLASH;
      d.turn.setFromEuler(this.e.set(d.pitch, d.yaw, d.roll));
      this.frame.compose(d.at, d.turn, this.w.setScalar(shown ? SIZE : 1e-4));
      this.hulls.setMatrixAt(i, this.frame);
      this.response[0]!.setXY(i, f, a.alive ? 1 : 0.45);
      for (let r = 0; r < ROTORS.length; r++) {
        const [x, y, z] = ROTORS[r]!;
        this.q.setFromAxisAngle(Y, (a.alive ? this.time * SPIN : d.dead * 9) * (r % 3 === 0 ? 1 : -1) + r);
        this.rotors.setMatrixAt(i * ROTORS.length + r, this.m.compose(this.v.set(x, y, z), this.q, this.w.setScalar(1)).premultiply(this.frame));
      }
      this.lamps.setMatrixAt(i, this.frame);
      const build = a.alive ? charge(d.post, now) : 0;
      this.lamps.setColorAt(i, a.alive ? this.color.setRGB(1.5, 0.3, 0.9).lerp(WHITE, Math.max(build * 0.85, f * 0.6)) : this.color.setRGB(0.05, 0.04, 0.05));
      d.eye.set(0, 0.005, EYE_Z - 0.04).applyMatrix4(this.frame);
    }
    this.hulls.instanceMatrix.needsUpdate = this.rotors.instanceMatrix.needsUpdate = this.lamps.instanceMatrix.needsUpdate = true;
    this.response[0]!.needsUpdate = true;
    if (this.lamps.instanceColor !== null) this.lamps.instanceColor.needsUpdate = true;
  }

  private fly(d: Drone, a: Actor, me: Actor, alpha: number, k: number): void {
    d.dead = -1;
    interpVec3(d.at, a.prevPos, a.pos, alpha);
    d.at.y += a.orb;
    const x = me.pos.x - d.at.x, y = me.pos.y + 1.2 - d.at.y, z = me.pos.z - d.at.z, flat = Math.hypot(x, z);
    d.yaw = wrapAngle(d.yaw + wrapAngle(Math.atan2(-x, -z) - d.yaw) * k);
    // Nose to the climber, leaning to the side it flies to.
    const side = a.vel.x * Math.cos(d.yaw) - a.vel.z * Math.sin(d.yaw);
    d.pitch += (clamp(Math.atan2(y, Math.max(flat, 1)), -0.6, 0.6) - d.pitch) * k;
    d.roll += (clamp(-side * LEAN, -LEAN_MAX, LEAN_MAX) - d.roll) * k;
  }

  private tumble(d: Drone, dt: number): void {
    d.dead += dt;
    d.at.y -= (1.5 + 9.8 * d.dead) * dt;
    d.pitch += dt * 5.2;
    d.roll += dt * 3.1;
  }

  private writeGlow(glow: GlowSprites): void {
    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i]!;
      if (!d.actor.alive) continue;
      const build = charge(d.post, this.world.time);
      this.sprite(glow, d.eye, 1.2 + 0.8 * build, 0.55 + 0.4 * build, 0.1 + 0.3 * build, 0.32 + 0.3 * build, T_GLOW);
      if (build > 0) this.sprite(glow, d.eye, 2.1 - 1.5 * build, 0.7 * build, 0.22 * build, 0.5 * build, T_RING); // draws together
    }
  }

  /** Camera-facing quad of `size` m, a little nearer than what it surrounds. */
  private sprite(glow: GlowSprites, at: Vector3, size: number, r: number, g: number, b: number, tile: number): void {
    const l = this.v.copy(this.cam).sub(at).length(), fade = clamp(l / 2, 0.3, 1);
    this.w.copy(at).addScaledVector(this.v, Math.min(0.12, l * 0.5) / Math.max(l, 1e-6));
    glow.add(this.m.compose(this.w, this.camQ, this.v.setScalar(size)), r * fade, g * fade, b * fade, tile);
  }

  dispose(): void {
    for (const off of this.unsubs) off();
    this.fx.moreGlow = null;
    for (const m of [this.hulls, this.rotors, this.lamps]) { m.removeFromParent(); m.dispose(); }
    for (const o of this.owned) o.dispose();
  }
}

const WHITE = new Color(2.4, 1.9, 2.3);
