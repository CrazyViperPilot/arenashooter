// Title screen (ARCHITECTURE §6.9): DOM layer over the lobby with the word mark, Enter VR (if supported), Play on desktop and
// the controls. Real buttons, because WebXR and audio need a user gesture; lettering and blades are the menus' own.
import { LANGUAGES, LANGUAGE_NAME, type Language } from '../config/language';
import { getLanguage, t, type MessageKey } from '../i18n/i18n';
import { emblemPaths, wordmarkPaths } from './menu/brand';
import { FLAG, FLAG_SHAPES } from './menu/languages';
import { HUD_COLORS as C, LEAN, rgba } from './hud/tokens';
import { textPath, type TypeOptions } from './hud/type';

export interface DesktopOverlayHandlers {
  onEnterVR: () => void;
  onPlayDesktop: () => void;
  onLanguage: (language: Language) => void;
}

const SVG = 'http://www.w3.org/2000/svg';

function svg(width: number, height: number, paths: readonly (readonly [d: string, attrs: string])[]): SVGSVGElement {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', `0 0 ${width} ${height}`);
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = paths.map(([d, attrs]) => `<path d="${d}" ${attrs}/>`).join('');
  return el;
}

const stroke = (color: string, width: number, extra = ''): string => `fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="miter" ${extra}`;

/** `textPath` has its baseline at y = 0. A line of text in the game's typeface; `em` is its cap height in units `--u`. Screen readers get the plain text. */
function lettering(text: string, em: number, color: string, o: TypeOptions = {}): HTMLSpanElement {
  const span = document.createElement('span'), line = textPath(text, 100, { weight: 0.17, ...o });
  span.className = 'lettering';
  const pad = 44, w = Math.ceil(line.width + 24 + (o.lean ?? 0) * 100), art = svg(w, 100 + pad * 2, [[line.d, stroke(color, line.stroke, `transform="translate(0 ${pad + 100})"`)]]);
  art.style.cssText = `width:calc(var(--u)*${(w * em) / 100});margin:calc(var(--u)*${-(pad * em) / 100}) 0`;
  const plain = document.createElement('span');
  plain.className = 'sr';
  plain.textContent = text;
  span.append(plain, art);
  return span;
}

/** The flat flag of the canvas menus as a picture. */
function flagSvg(language: Language): SVGSVGElement {
  return svg(FLAG.w, FLAG.h, FLAG_SHAPES[language].map((s) => {
    const d = s.points.reduce((path, v, i) => path + (i % 2 === 1 ? ` ${v}` : `${i === 0 ? 'M' : 'L'}${v}`), '');
    return [d, s.line === undefined ? `fill="${s.color}"` : `stroke="${s.color}" stroke-width="${s.line}"`] as const;
  }));
}

/** Emblem and word mark as one picture (also in index.html as the very first thing on screen). */
export function brandSvg(): SVGSVGElement {
  const e = emblemPaths(), w = wordmarkPaths(), k = 1.72, at = 100 * k + 38;
  return svg(Math.ceil(at + w.width), 172, [
    [e.ink, `fill="${C.ink}" transform="scale(${k})"`],
    [e.accent, `fill="${C.self}" transform="scale(${k})"`],
    [w.ink, `fill="${C.ink}" fill-rule="evenodd" transform="translate(${at} 36)"`],
    [w.accent, stroke(C.self, w.stroke, `transform="translate(${at + w.dx} 136)"`)],
    [w.leg, stroke(C.self, w.stroke, `transform="translate(${at} 36)"`)],
  ]);
}

const CSS = `
.title{--u:clamp(1px,min(.078vw,.139vh),2.2px);position:fixed;inset:0;z-index:10;display:flex;align-items:center;color:${C.ink};font:16px/1.5 system-ui,sans-serif;
  background:linear-gradient(100deg,${rgba(C.plate, 0.96)} 0,${rgba(C.plate, 0.9)} 34%,${rgba(C.plate, 0.35)} 58%,${rgba(C.plate, 0.1)} 100%)}
.title .column{box-sizing:border-box;width:min(calc(var(--u)*640),100vw);max-height:100vh;overflow:auto;padding:24px 28px 24px clamp(28px,7vw,130px);display:flex;flex-direction:column;gap:calc(var(--u)*13)}
.title h1{margin:0}
.title h1 svg{display:block;width:min(calc(var(--u)*470),100%)}
.title .lettering svg{display:block;max-width:100%}
.title .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.title .tagline{margin:0 0 clamp(8px,4vh,44px)}
.title button{position:relative;isolation:isolate;box-sizing:border-box;width:min(calc(var(--u)*430),100%);height:calc(var(--u)*76);padding:0 40px 0 calc(var(--u)*52);border:0;background:none;color:inherit;
  font:inherit;text-align:left;cursor:pointer;display:flex;flex-direction:column;justify-content:center;gap:calc(var(--u)*11)}
.title button[hidden]{display:none}
.title button::before,.title button::after{content:"";position:absolute;inset:0;z-index:-1;clip-path:polygon(18px 0,calc(100% - 20px) 0,calc(100% - 4px) 20px,calc(100% - 18px) 100%,0 100%)}
.title button::before{background:${C.self};opacity:.9}
.title button.second::before{background:linear-gradient(102deg,${C.self} 0 22px,#263042 22.5px);opacity:1}
.title button::after{inset:-5px;z-index:-2;background:${C.ink};opacity:0}
.title button:hover::before{opacity:1;filter:brightness(1.18)}
.title button:focus{outline:none}
.title button:focus-visible::after{opacity:1}
.title button:active::before{background:${C.ink}}
.title button:active .lettering path{stroke:${C.inkDark}}
.title .error{margin:0;min-height:1.5em;color:${C.warn};max-width:30em}
.title dl{margin:clamp(4px,3vh,34px) 0 0;display:grid;grid-template-columns:max-content 1fr;gap:calc(var(--u)*11) calc(var(--u)*20);align-items:center}
.title dt,.title dd{margin:0}
@media (max-height:560px){.title dl{display:none}}
.title .languages{position:absolute;top:calc(var(--u)*28);right:calc(var(--u)*32);display:flex;gap:calc(var(--u)*4)}
.title .languages button{width:auto;height:max(calc(var(--u)*58),40px);padding:0 calc(var(--u)*26) 0 calc(var(--u)*28);flex-direction:row;align-items:center;gap:calc(var(--u)*13)}
.title .languages button::before,.title .languages button::after{clip-path:polygon(12px 0,calc(100% - 13px) 0,calc(100% - 2px) 11px,calc(100% - 12px) 100%,0 100%)}
.title .languages button::before{background:#1c2635;opacity:.96}
.title .languages button[aria-pressed=true]::before{background:${C.self}}
.title .languages button>svg{display:block;width:calc(var(--u)*37);height:auto;outline:max(1px,calc(var(--u)*1.4)) solid ${rgba(C.ink, 0.9)}}
`;

/** What the hands do; the full lists are in the README. */
const CONTROLS: Readonly<Record<'desktop' | 'vr', readonly (readonly [key: MessageKey, what: MessageKey])[]>> = {
  desktop: [['WASD', 'Move, Space jumps'], ['MOUSE', 'Aim and fire, wheel swaps weapons'], ['1-5 Q R', 'Draw, last weapon, reload'], ['TAB ESC', 'Scores, pause']],
  vr: [['STICKS', 'Move and turn'], ['TRIGGER', 'Fire'], ['A  B', 'Jump, weapon wheel'], ['X  Y', 'Scores, pause']],
};

export class DesktopOverlay {
  readonly el: HTMLDivElement;
  private readonly vrBtn: HTMLButtonElement;
  private readonly deskBtn: HTMLButtonElement;
  private readonly errorEl: HTMLParagraphElement;
  private readonly controls = document.createElement('dl');
  private readonly tagline = document.createElement('p');
  private readonly languages = document.createElement('div');
  private vrLabel: MessageKey = 'Enter VR';
  private vr = false;

  constructor(parent: HTMLElement, title: string, private readonly handlers: DesktopOverlayHandlers) {
    const el = document.createElement('div');
    el.className = 'title';
    el.setAttribute('data-testid', 'overlay');
    const style = document.createElement('style');
    style.textContent = CSS;
    const column = document.createElement('div');
    column.className = 'column';
    const h = document.createElement('h1');
    h.setAttribute('aria-label', title);
    h.append(brandSvg());
    this.tagline.className = 'tagline';
    this.languages.className = 'languages';
    for (const l of LANGUAGES) {
      const b = this.button(`lang-${l}`);
      b.lang = l;
      b.addEventListener('click', () => this.handlers.onLanguage(l));
      this.languages.append(b);
    }
    this.vrBtn = this.button('enter-vr');
    this.vrBtn.hidden = true;
    this.vrBtn.addEventListener('click', () => this.handlers.onEnterVR());
    this.deskBtn = this.button('play-desktop');
    this.deskBtn.addEventListener('click', () => this.handlers.onPlayDesktop());
    this.errorEl = document.createElement('p');
    this.errorEl.className = 'error';
    this.errorEl.setAttribute('role', 'alert');
    this.errorEl.setAttribute('data-testid', 'overlay-error');
    column.append(h, this.tagline, this.vrBtn, this.deskBtn, this.errorEl, this.controls);
    el.append(style, column, this.languages);
    parent.appendChild(el);
    this.el = el;
    this.relabel();
  }

  private button(id: string): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-testid', id);
    return b;
  }

  /**
   * Writes every text in the current language. With a headset VR leads, otherwise the monitor does; the controls below belong
   * to the first button.
   */
  relabel(): void {
    this.tagline.replaceChildren(lettering(t('DEATHMATCH AGAINST BOTS'), 13, C.inkDim, { track: 0.34 }));
    LANGUAGES.forEach((l, i) => {
      const b = this.languages.children[i] as HTMLButtonElement, on = l === getLanguage();
      b.setAttribute('aria-pressed', String(on));
      b.replaceChildren(flagSvg(l), lettering(LANGUAGE_NAME[l], 14, on ? C.inkDark : C.ink, { lean: LEAN, weight: 0.18 }));
    });
    const face = (b: HTMLButtonElement, text: string, note: string, lead: boolean): void => {
      b.className = lead ? '' : 'second';
      b.replaceChildren(
        lettering(text.toUpperCase(), 20, lead ? C.inkDark : C.ink, { lean: LEAN, weight: 0.19 }),
        lettering(note, 11, lead ? C.inkDark : C.inkDim, { mixed: true, weight: 0.14, track: 0.2 }),
      );
    };
    face(this.vrBtn, t(this.vrLabel), t('Headset ready'), true);
    face(this.deskBtn, t('Play on desktop'), t('Mouse and keyboard'), !this.vr);
    this.controls.replaceChildren(...CONTROLS[this.vr ? 'vr' : 'desktop'].flatMap(([key, what]) => {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.append(lettering(t(key), 11, C.self, { lean: LEAN }));
      dd.append(lettering(t(what), 11, C.inkDim, { mixed: true, weight: 0.14, track: 0.2 }));
      return [dt, dd];
    }));
  }

  setVRSupported(supported: boolean): void {
    this.vr = supported;
    this.vrBtn.hidden = !supported;
    this.relabel();
  }

  setVRLabel(label: MessageKey): void {
    this.vrLabel = label;
    this.relabel();
  }

  showError(msg: string): void {
    this.errorEl.textContent = msg;
  }

  get visible(): boolean {
    return this.el.style.display !== 'none';
  }

  show(): void {
    this.el.style.display = 'flex';
  }

  hide(): void {
    this.el.style.display = 'none';
  }

  dispose(): void {
    this.el.remove();
  }
}
