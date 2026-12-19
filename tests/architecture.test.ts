import { describe, expect, it } from 'vitest';

// All sources as raw text via Vite (no Node typings needed). Keys look like '../src/core/types.ts'.
const SOURCES = import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const rel = (key: string): string => key.replace(/^\.\.\/src\//, '');
const PURE_DIRS = ['core', 'config', 'sim', 'ai', 'maps'];
// Client-only files exempt from the purity scan (ARCHITECTURE §3.1).
const EXEMPT = new Set(['maps/builders/geometry.ts', 'maps/builders/bake.ts', 'core/time.ts']);
const FORBIDDEN_DIRS = ['render', 'xr', 'input', 'ui', 'audio', 'app', 'debug'];
const FORBIDDEN_GLOBALS: [string, RegExp][] = [
  ['window', /\bwindow\b/],
  ['document', /\bdocument\b/],
  ['localStorage', /\blocalStorage\b/],
  ['performance', /\bperformance\b/],
  ['Math.random', /\bMath\s*\.\s*random\b/],
  ['Date.', /\bDate\s*\./],
  ['new Date', /\bnew\s+Date\b/],
];

/** Remove comments and string/template literal contents so text scans only see code. */
export function stripNonCode(src: string): string {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i]!, d = src[i + 1];
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') out += '\n'; i++; } i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      out += q; i++;
      while (i < n && src[i] !== q) { if (src[i] === '\\') i++; if (src[i] === '\n') out += '\n'; i++; }
      out += q; i++;
      continue;
    }
    out += c; i++;
  }
  return out;
}

function importSpecifiers(raw: string): string[] {
  const specs: string[] = [];
  const re = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\1/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) specs.push(m[2]!);
  return specs;
}

describe('architecture rules', () => {
  const files = Object.keys(SOURCES).filter((k) => PURE_DIRS.includes(rel(k).split('/')[0]!) && !EXEMPT.has(rel(k)));

  it('finds source files to scan', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it('pure layers do not import presentation layers', () => {
    const bad: string[] = [];
    for (const f of files) {
      const code = SOURCES[f]!.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const spec of importSpecifiers(code)) {
        if (!spec.startsWith('.')) continue;
        const segs = spec.split('/');
        if (segs.some((s) => FORBIDDEN_DIRS.includes(s))) bad.push(`${rel(f)} imports ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('pure layers do not use browser or non-deterministic globals', () => {
    const bad: string[] = [];
    for (const f of files) {
      const code = stripNonCode(SOURCES[f]!);
      for (const [name, re] of FORBIDDEN_GLOBALS) if (re.test(code)) bad.push(`${rel(f)} uses ${name}`);
    }
    expect(bad).toEqual([]);
  });

  it('whole source tree: no default exports, no enums', () => {
    const bad: string[] = [];
    for (const f of Object.keys(SOURCES)) {
      if (f.endsWith('.d.ts')) continue;
      const code = stripNonCode(SOURCES[f]!);
      if (/\bexport\s+default\b/.test(code)) bad.push(`${rel(f)}: export default`);
      if (/\b(?:const\s+)?enum\s+[A-Za-z_]/.test(code)) bad.push(`${rel(f)}: enum`);
    }
    expect(bad).toEqual([]);
  });

  it('scanner self-check: strips comments and strings', () => {
    expect(stripNonCode("// window\nconst a = 'document'; /* Date.now */ x")).not.toMatch(/window|document|Date/);
  });
});
