// Page script: counts what the game asks of WebGL (calls, state changes, uploads, living objects) and can show overdraw. Self-contained, runs before the game.
export function installGlProbe({ overdraw = false } = {}) {
  const P = WebGL2RenderingContext.prototype;
  const c = { draws: 0, programs: 0, textures: 0, uniforms: 0, vaos: 0, uploads: 0, uploadBytes: 0, texUploads: 0, compiles: 0, other: 0 };
  const live = {}, made = {};
  const wrap = (name, before) => {
    const original = P[name];
    if (original === undefined) return;
    P[name] = function (...a) { before(a, this); return original.apply(this, a); };
  };
  for (const n of ['uniform1f', 'uniform1i', 'uniform1fv', 'uniform1iv', 'uniform2f', 'uniform2fv', 'uniform3f', 'uniform3fv', 'uniform4f', 'uniform4fv', 'uniformMatrix3fv', 'uniformMatrix4fv']) wrap(n, () => { c.uniforms++; });
  wrap('bindTexture', () => { c.textures++; });
  wrap('bindVertexArray', () => { c.vaos++; });
  wrap('bufferData', (a) => { c.uploads++; c.uploadBytes += typeof a[1] === 'number' ? 0 : a[1]?.byteLength ?? 0; });
  wrap('bufferSubData', (a) => { c.uploads++; const v = a[2]; c.uploadBytes += a[4] ? a[4] * (v.BYTES_PER_ELEMENT ?? 1) : v.byteLength; });
  for (const n of ['texImage2D', 'texSubImage2D', 'texSubImage3D', 'texImage3D']) wrap(n, () => { c.texUploads++; });
  wrap('linkProgram', () => { c.compiles++; });
  for (const n of ['enable', 'disable', 'blendFunc', 'blendFuncSeparate', 'depthMask', 'depthFunc', 'cullFace', 'frontFace', 'viewport', 'activeTexture', 'polygonOffset']) wrap(n, () => { c.other++; });
  for (const kind of ['Buffer', 'Texture', 'Program', 'Shader', 'Framebuffer', 'Renderbuffer', 'VertexArray', 'Query', 'Sampler']) {
    live[kind] = made[kind] = 0;
    const create = P['create' + kind], drop = P['delete' + kind], known = new WeakSet();
    P['create' + kind] = function (...a) { const o = create.apply(this, a); live[kind]++; made[kind]++; if (o) known.add(o); return o; };
    P['delete' + kind] = function (o) { if (o && known.delete(o)) live[kind]--; return drop.call(this, o); };
  }
  const sky = new WeakSet(), use = P.useProgram;
  let current = null, skyProgram = false;
  P.useProgram = function (p) { c.programs++; current = p; skyProgram = p !== null && sky.has(p); return use.call(this, p); };
  const attach = P.attachShader, skyShader = new WeakSet(), source = P.shaderSource;
  P.attachShader = function (p, s) { if (skyShader.has(s)) sky.add(p); return attach.call(this, p, s); };
  P.shaderSource = function (s, text) {
    if (text.includes('uPlanet')) skyShader.add(s);
    if (overdraw && text.includes('pc_fragColor')) {
      const end = text.lastIndexOf('}');
      text = text.slice(0, end) + '\n  pc_fragColor = vec4(8.0 / 255.0);\n}' + text.slice(end + 1);
    }
    return source.call(this, s, text);
  };
  const probe = { c, live, made, only: 'all', skipDraws: false, times: null, reset() { for (const k in c) c[k] = 0; }, isSky: () => skyProgram };
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
    const original = P[name];
    P[name] = function (...a) {
      c.draws++;
      if (probe.skipDraws || (probe.only === 'sky' && !skyProgram) || (probe.only === 'rest' && skyProgram)) return;
      if (!overdraw) return original.apply(this, a);
      // Each fragment that is shaded adds 8 of 255: brightness = how often the pixel was paid for.
      const on = this.isEnabled(this.BLEND), f = [this.BLEND_SRC_RGB, this.BLEND_DST_RGB, this.BLEND_SRC_ALPHA, this.BLEND_DST_ALPHA].map((k) => this.getParameter(k));
      const eq = [this.getParameter(this.BLEND_EQUATION_RGB), this.getParameter(this.BLEND_EQUATION_ALPHA)];
      this.enable(this.BLEND); this.blendEquation(this.FUNC_ADD); this.blendFunc(this.ONE, this.ONE);
      original.apply(this, a);
      this.blendFuncSeparate(...f); this.blendEquationSeparate(...eq);
      if (!on) this.disable(this.BLEND);
    };
  }
  window.__gl = probe;
}
