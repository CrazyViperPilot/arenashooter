// Keyboard + mouse + pointer lock → InputActions (ARCHITECTURE §4.3, §6.5). Tracking space = camera at (0, 1.6, 0) with pitch only;
// yaw lives in the rig (turnDelta). Event handlers are plain methods so the logic is testable without a DOM.
import { Euler, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import type { Settings } from '../config/settings';
import { WEAPON_ORDER } from '../core/types';
import { clamp } from '../core/math';
import { createInputActions, resetFrameEdges, type InputActions } from './InputActions';
import { DESKTOP_EYE_HEIGHT, DESKTOP_KEYS, DESKTOP_MAX_PITCH, MOUSE_LEFT, MOUSE_RAD_PER_PIXEL } from './bindings';

type DesktopSettings = Pick<Settings, 'mouseSensitivity' | 'invertY'>;

const FORWARD = new Vector3(0, 0, -1);

export class DesktopInput {
  readonly actions: InputActions = createInputActions();
  /** Called when pointer lock is lost (App opens the pause menu). */
  onPointerLockLost: (() => void) | null = null;

  private locked = false;
  private pitch = 0;
  private readonly keys = new Set<string>();
  private leftHeld = false;
  // Edges collected between samples
  private pFire = false;
  private pJump = false;
  private pQuick = false;
  private pReload = false;
  private pPause = false;
  private pNext = false;
  private pPrev = false;
  private pSelect: (typeof WEAPON_ORDER)[number] | null = null;
  private pSelectClick = false;
  private pTurn = 0;
  private pPitch = 0;
  // Mouse cursor in NDC for the menu ray
  private ndcX = 0;
  private ndcY = 0;
  private camera: PerspectiveCamera | null = null;
  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  private readonly q = new Quaternion();
  private readonly cleanup: (() => void)[] = [];

  constructor(private readonly getSettings: () => DesktopSettings) {
    this.actions.source = 'desktop';
    this.actions.head.valid = true;
    this.actions.aim.valid = true;
  }

  /** Camera used only for its fov / aspect when turning the cursor into a menu ray. */
  setCamera(camera: PerspectiveCamera): void {
    this.camera = camera;
  }

  get isLocked(): boolean {
    return this.locked;
  }
  get currentPitch(): number {
    return this.pitch;
  }
  /** Level the view (menus open straight ahead, not at the floor the last match ended on). */
  resetLook(): void {
    this.pitch = 0;
    this.pPitch = 0;
    this.pTurn = 0;
  }

  /** Wire DOM listeners. `element` receives mouse input and pointer lock. */
  attach(element: HTMLElement): void {
    const doc = element.ownerDocument;
    const win = doc.defaultView ?? window;
    const on = (t: EventTarget, type: string, fn: (e: never) => void): void => {
      t.addEventListener(type, fn as EventListener);
      this.cleanup.push(() => t.removeEventListener(type, fn as EventListener));
    };
    on(win, 'keydown', (e: KeyboardEvent) => {
      if (this.handleKeyDown(e.code, e.repeat)) e.preventDefault();
    });
    on(win, 'keyup', (e: KeyboardEvent) => {
      if (this.handleKeyUp(e.code)) e.preventDefault();
    });
    on(win, 'blur', () => this.releaseAll());
    on(element, 'mousedown', (e: MouseEvent) => this.handleMouseDown(e.button));
    on(win, 'mouseup', (e: MouseEvent) => this.handleMouseUp(e.button));
    on(win, 'mousemove', (e: MouseEvent) => {
      const r = element.getBoundingClientRect();
      this.handleMouseMove(e.movementX, e.movementY, ((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    });
    on(element, 'wheel', (e: WheelEvent) => {
      this.handleWheel(e.deltaY);
      if (this.locked) e.preventDefault();
    });
    on(doc, 'pointerlockchange', () => this.setLocked(doc.pointerLockElement === element));
    on(element, 'contextmenu', (e: Event) => e.preventDefault());
  }

  detach(): void {
    for (const c of this.cleanup) c();
    this.cleanup.length = 0;
    this.releaseAll();
  }

  requestLock(element: HTMLElement): void {
    try {
      const r = element.requestPointerLock() as unknown;
      if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => undefined);
    } catch {
      /* lock may be refused outside a user gesture */
    }
  }

  setLocked(locked: boolean): void {
    const was = this.locked;
    this.locked = locked;
    if (was && !locked) {
      this.leftHeld = false;
      this.onPointerLockLost?.();
    }
  }

  /** Returns true when the key is consumed (caller should preventDefault). */
  handleKeyDown(code: string, repeat = false): boolean {
    const consumed = this.isBound(code);
    if (repeat) return consumed;
    this.keys.add(code);
    switch (code) {
      case DESKTOP_KEYS.jump:
        this.pJump = true;
        break;
      case DESKTOP_KEYS.quickSwitch:
        this.pQuick = true;
        break;
      case DESKTOP_KEYS.reload:
        this.pReload = true;
        break;
      case DESKTOP_KEYS.pause:
        this.pPause = true;
        break;
      default: {
        const i = (DESKTOP_KEYS.weapons as readonly string[]).indexOf(code);
        if (i >= 0) this.pSelect = WEAPON_ORDER[i];
      }
    }
    return consumed;
  }

  handleKeyUp(code: string): boolean {
    this.keys.delete(code);
    return this.isBound(code);
  }

  handleMouseDown(button: number): void {
    if (button !== MOUSE_LEFT) return;
    this.pSelectClick = true;
    this.leftHeld = true;
    if (this.locked) this.pFire = true;
  }

  handleMouseUp(button: number): void {
    if (button === MOUSE_LEFT) this.leftHeld = false;
  }

  handleMouseMove(dx: number, dy: number, ndcX = 0, ndcY = 0): void {
    this.ndcX = ndcX;
    this.ndcY = ndcY;
    if (!this.locked) return;
    const s = this.getSettings();
    const k = MOUSE_RAD_PER_PIXEL * s.mouseSensitivity;
    this.pTurn += -dx * k;
    this.pPitch += -dy * k * (s.invertY ? -1 : 1);
  }

  /** Mouse wheel: up = next weapon, down = previous. */
  handleWheel(deltaY: number): void {
    if (deltaY < 0) this.pNext = true;
    else if (deltaY > 0) this.pPrev = true;
  }

  releaseAll(): void {
    this.keys.clear();
    this.leftHeld = false;
  }

  private isBound(code: string): boolean {
    return (
      code === DESKTOP_KEYS.jump ||
      code === DESKTOP_KEYS.scoreboard ||
      code === DESKTOP_KEYS.forward ||
      code === DESKTOP_KEYS.back ||
      code === DESKTOP_KEYS.left ||
      code === DESKTOP_KEYS.right ||
      (DESKTOP_KEYS.weapons as readonly string[]).includes(code)
    );
  }

  /** Per render frame. Returns the (reused) InputActions. */
  sample(): InputActions {
    const a = this.actions;
    resetFrameEdges(a);
    const k = this.keys;

    // Movement
    let x = 0;
    let y = 0;
    if (k.has(DESKTOP_KEYS.right)) x += 1;
    if (k.has(DESKTOP_KEYS.left)) x -= 1;
    if (k.has(DESKTOP_KEYS.forward)) y += 1;
    if (k.has(DESKTOP_KEYS.back)) y -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    a.move.set(x, y);
    a.moveBasisYaw = 0;

    // Look
    a.turnDelta = this.pTurn;
    a.pitchDelta = this.pPitch;
    this.pitch = clamp(this.pitch + this.pPitch, -DESKTOP_MAX_PITCH, DESKTOP_MAX_PITCH);

    // Buttons
    a.fireHeld = this.locked && this.leftHeld;
    a.jumpHeld = k.has(DESKTOP_KEYS.jump);
    a.wheelHeld = false;
    a.scoreboardHeld = k.has(DESKTOP_KEYS.scoreboard);
    a.firePressed = this.pFire;
    if (this.pFire) a.fireHeld = true; // click shorter than a frame still counts for this frame
    a.jumpPressed = this.pJump;
    a.quickSwitchPressed = this.pQuick;
    a.reloadPressed = this.pReload;
    a.nextWeaponPressed = this.pNext;
    a.prevWeaponPressed = this.pPrev;
    a.pausePressed = this.pPause;
    a.selectWeapon = this.pSelect;

    // Poses (tracking space: pitch only)
    this.euler.set(this.pitch, 0, 0, 'YXZ');
    this.q.setFromEuler(this.euler);
    a.head.position.set(0, DESKTOP_EYE_HEIGHT, 0);
    a.head.quaternion.copy(this.q);
    a.head.valid = true;
    a.aim.origin.copy(a.head.position);
    a.aim.direction.copy(FORWARD).applyQuaternion(this.q);
    a.aim.valid = true;
    a.dominantGrip.valid = false;
    a.offhandGrip.valid = false;

    // Menu pointer: mouse ray through the cursor when unlocked, otherwise the view centre.
    const p = a.pointer;
    p.hand = 'mouse';
    p.origin.copy(a.head.position);
    if (!this.locked && this.camera) {
      const th = Math.tan((this.camera.fov * Math.PI) / 360);
      p.direction.set(this.ndcX * th * this.camera.aspect, this.ndcY * th, -1).normalize().applyQuaternion(this.q);
    } else {
      p.direction.copy(a.aim.direction);
    }
    p.valid = true;
    p.selectPressed = this.pSelectClick && !this.locked;
    p.selectHeld = !this.locked && this.leftHeld;

    this.pFire = this.pJump = this.pQuick = this.pReload = this.pPause = this.pNext = this.pPrev = false;
    this.pSelect = null;
    this.pSelectClick = false;
    this.pTurn = 0;
    this.pPitch = 0;
    return a;
  }
}
