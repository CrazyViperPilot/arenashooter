// DOM overlay (ARCHITECTURE §6.9): Enter VR (if supported), Play on desktop, loading and error text.
export interface DesktopOverlayHandlers {
  onEnterVR: () => void;
  onPlayDesktop: () => void;
}

export class DesktopOverlay {
  readonly el: HTMLDivElement;
  private readonly vrBtn: HTMLButtonElement;
  private readonly deskBtn: HTMLButtonElement;
  private readonly errorEl: HTMLParagraphElement;
  private readonly loading = document.createElement('div');

  constructor(parent: HTMLElement, title: string, private readonly handlers: DesktopOverlayHandlers) {
    const el = document.createElement('div');
    el.setAttribute('data-testid', 'overlay');
    el.style.cssText =
      'position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
      'gap:14px;background:rgba(5,8,14,0.82);color:#dff6ff;font-family:system-ui,sans-serif;z-index:10;text-align:center';
    const h = document.createElement('h1');
    h.textContent = title;
    h.style.cssText = 'margin:0 0 12px;letter-spacing:0.18em;font-weight:700';
    this.vrBtn = this.button('Enter VR', 'enter-vr');
    this.vrBtn.hidden = true;
    this.vrBtn.addEventListener('click', () => this.handlers.onEnterVR());
    this.deskBtn = this.button('Play on desktop', 'play-desktop');
    this.deskBtn.addEventListener('click', () => this.handlers.onPlayDesktop());
    this.errorEl = document.createElement('p');
    this.errorEl.setAttribute('data-testid', 'overlay-error');
    this.errorEl.style.cssText = 'margin:8px 0 0;color:#ff7a7a;max-width:32em;min-height:1.2em';
    el.append(h, this.vrBtn, this.deskBtn, this.errorEl);
    parent.appendChild(el);
    this.el = el;
    this.loading.setAttribute('role', 'status');
    this.loading.style.cssText = 'position:fixed;inset:50% 0 auto;text-align:center;color:#dff6ff;pointer-events:none;z-index:10';
    this.loading.textContent = 'Loading arena…';
    this.loading.hidden = true;
    parent.appendChild(this.loading);
  }

  private button(label: string, id: string): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute('data-testid', id);
    b.style.cssText =
      'min-width:240px;padding:14px 28px;font-size:18px;border:1px solid #35d0ff;border-radius:6px;' +
      'background:#0d1a26;color:#dff6ff;cursor:pointer';
    return b;
  }

  setVRSupported(supported: boolean): void {
    this.vrBtn.hidden = !supported;
  }

  setVRLabel(label: string): void {
    this.vrBtn.textContent = label;
  }

  showError(msg: string): void {
    this.errorEl.textContent = msg;
  }

  setLoading(loading: boolean): void {
    this.loading.hidden = !loading;
  }

  show(): void {
    this.el.style.display = 'flex';
  }

  hide(): void {
    this.el.style.display = 'none';
  }

  dispose(): void {
    this.loading.remove();
    this.el.remove();
  }
}
