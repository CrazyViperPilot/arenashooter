// Runs inside the browser page of scripts/audio-lab.mjs. Loads the game modules of the checked out revision from the vite dev
// server and renders them through a real WebAudio graph in an OfflineAudioContext: same HRTF, compressors and voice pool as in
// the game, but reproducible sample by sample. Needs no change in the game code, so it works on older revisions too.
const RATE = 48000;
const DT = 1 / 60;

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Replaces AudioContext by an offline one and counts what the graph creates and plays. */
function offline(seconds, channels = 2) {
  const ctx = new OfflineAudioContext(channels, Math.ceil(seconds * RATE), RATE);
  const log = { sources: [], nodes: {} };
  for (const k of ['createGain', 'createPanner', 'createBiquadFilter', 'createStereoPanner', 'createDynamicsCompressor', 'createWaveShaper', 'createConvolver', 'createDelay', 'createOscillator', 'createBufferSource']) {
    const make = ctx[k].bind(ctx);
    ctx[k] = (...a) => {
      log.nodes[k] = (log.nodes[k] ?? 0) + 1;
      const n = make(...a);
      if (k === 'createBufferSource') {
        const e = { from: Infinity, to: Infinity };
        log.sources.push(e);
        const start = n.start.bind(n), stop = n.stop.bind(n);
        n.start = (t = 0, ...r) => { e.from = Math.max(t, ctx.currentTime); if (!n.loop) e.to = e.from + n.buffer.duration / n.playbackRate.value; start(t, ...r); };
        n.stop = (t = 0) => { e.to = Math.min(e.to, Math.max(t, ctx.currentTime)); stop(t); };
      }
      return n;
    };
  }
  window.AudioContext = function () { return ctx; };
  return { ctx, log };
}

const bytes = (f32) => { const u = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const channelsOf = (b) => Array.from({ length: b.numberOfChannels }, (_, i) => bytes(b.getChannelData(i)));

/** Calls `step(frame)` every 1/60 s of audio time while the context renders. */
async function renderStepped(ctx, step) {
  const frames = Math.floor((ctx.length / RATE) * 60) - 1;
  const quantum = 128 / RATE;
  let last = 0;
  for (let f = 1; f < frames; f++) {
    const at = Math.ceil((f * DT) / quantum) * quantum;
    if (at <= last || at >= ctx.length / RATE) continue;
    last = at;
    void ctx.suspend(at).then(() => { step(f); return ctx.resume(); });
  }
  return ctx.startRendering();
}

/** Wiring that GameSession does for the revision under test. Revisions without it get none. */
async function wiring(world) {
  const m = await import('/src/audio/acoustics.ts').catch(() => null);
  return m === null ? {} : { acoustics: new m.Acoustics(world.map, world.col) };
}

window.lab = {
  /** Every sound of the bank as rendered (peak −1 dBFS) with its mix values, plus memory and render time. */
  async bank() {
    const { RECIPES, SFX_IDS } = await import('/src/audio/synth/recipes.ts');
    const { SfxBank } = await import('/src/audio/synth/sfxBank.ts');
    const bank = new SfxBank();
    const cost = SFX_IDS.map((id) => { const t = performance.now(); bank.renderNow(id); return [id, performance.now() - t]; });
    const ms = cost.reduce((a, c) => a + c[1], 0), slow = cost.sort((a, b) => b[1] - a[1]).slice(0, 14);
    let samples = 0;
    const sounds = SFX_IDS.map((id) => {
      const e = bank.entry(id), r = RECIPES[id];
      for (const v of e.variants) samples += v.length;
      return { id, sampleRate: e.sampleRate, gain: r.gain ?? 1, priority: r.priority ?? 50, ref: r.ref ?? 2, maxVoices: r.maxVoices ?? 99, loop: r.loop === true, variants: e.variants.map(bytes) };
    });
    return { ms, slow, megabytes: (samples * 4) / 1048576, sounds };
  },

  /** The loudness plan (revisions that have one). */
  async mix() { return (await import('/src/audio/mix.ts')).MIX; },

  /** A match with real bots; the player is scripted: it hunts the nearest opponent in view and changes the weapon every 6 s. */
  async match({ mapId, seconds, seed, bots, difficulty = 'nightmare', fragLimit = 0, settings = {}, weaponSeconds = 6 }) {
    const [{ World }, { CollisionWorld }, { BotManager }, { buildColliders }, { generateNavGraph }, { MAPS }, { EventBus }, { GameAudio }, { AppAudio }, S, { validateMatchConfig }, { giveWeapon, requestWeaponSwitch }] = await Promise.all([
      import('/src/sim/World.ts'), import('/src/sim/collision/CollisionWorld.ts'), import('/src/ai/BotManager.ts'), import('/src/maps/builders/colliders.ts'),
      import('/src/ai/navgraph/generate.ts'), import('/src/maps/registry.ts'), import('/src/core/events.ts'), import('/src/audio/GameAudio.ts'), import('/src/app/AppAudio.ts'),
      import('/src/config/settings.ts'), import('/src/config/match.ts'), import('/src/sim/weapons.ts'),
    ]).catch((e) => { throw Error('lab import: ' + e.message); });
    const random = Math.random, now = performance.now;
    const { ctx, log } = offline(seconds);
    const conf = S.validateSettings({ ...settings });
    const audio = new AppAudio(() => conf);
    await audio.prepare();
    await audio.unlock();
    await audio.player.preload();
    Math.random = seededRandom(seed * 7919 + 1);
    let clock = 0;
    performance.now = () => clock * 1000;
    try {
      const map = MAPS[mapId], col = new CollisionWorld(buildColliders(map));
      const config = validateMatchConfig({ mapId, botCount: bots, difficulty, fragLimit, timeLimitMin: fragLimit === 0 ? 10 : 0, seed, spectate: false, dummies: 0 });
      const nav = generateNavGraph(map, col);
      const world = new World(map, col, config);
      const me = world.addActor('player', 'YOU', 0xffffff);
      const ai = new BotManager(world, nav, difficulty, seed);
      ai.addBots(bots);
      const bus = new EventBus();
      const eye = me.eyePos.clone(), aim = eye.clone().set(0, 0, -1), look = aim.clone(), v = eye.clone();
      const muzzle = (out) => { out.copy(me.eyePos).addScaledVector(look, 0.45); out.y -= 0.18; out.x -= look.z * 0.2; out.z += look.x * 0.2; return true; };
      const extra = await wiring(world);
      const ga = new GameAudio(audio.engine, bus, world, { getOwnMuzzle: muzzle, ...extra });
      const counts = {}, timeline = [];
      bus.onAny((e) => { counts[e.type] = (counts[e.type] ?? 0) + 1; audio.announcer?.onEvent(e, me.id); timeline.push([Math.round(clock * 1000) / 1000, e.type, e.actor ?? e.attacker ?? e.killer ?? e.owner ?? -1]); });
      const lines = [];
      audio.onSubtitle = (_t, id) => lines.push([Math.round(clock * 100) / 100, id]);
      const drain = () => { const ev = []; world.drainEvents(ev); for (const e of ev) bus.emit(e); ai.onEvents(ev); };
      const matrix = new (audioMatrix(me))();
      world.start();
      drain();
      audio.setTheme(map.theme);
      const order = ['pulse', 'shotgun', 'plasma', 'rocket', 'rail'];
      const voices = [], reduction = [], ids = {};
      const play = audio.engine.play.bind(audio.engine);
      audio.engine.play = (id, o) => {
        const st = audio.engine.stats, d = st.dropped, x = st.stolen, q = st.culled, r = play(id, o);
        const n = (ids[id] ??= { asked: 0, stole: 0, dropped: 0, culled: 0 });
        n.asked++; n.stole += st.stolen - x; n.dropped += st.dropped - d; n.culled += st.culled - q;
        return r;
      };
      const step = (f) => {
        clock = ctx.currentTime;
        const w = order[Math.floor(Math.max(0, world.time - 3) / weaponSeconds) % order.length];
        if (me.alive && me.weapon !== w && world.match.phase !== 'countdown') { giveWeapon(me, w, 40); requestWeaponSwitch(me, w); }
        let best = null, bd = 1e9;
        for (const a of world.actors) if (a !== me && a.alive) { const d = a.pos.distanceTo(me.pos); if (d < bd) { bd = d; best = a; } }
        if (best !== null) { aim.copy(best.pos); aim.y += 1.1; aim.sub(me.eyePos).normalize(); }
        const t = world.time;
        const c = me.cmd;
        c.tracked = true; c.moveForward = bd > 7 ? 0.9 : -0.3; c.moveRight = Math.sin(t * 0.9) * 0.7; c.moveYaw = Math.atan2(-look.x, -look.z) - me.rigYaw;
        c.head.set(0, 1.6, 0); c.headYaw = c.moveYaw; c.aimOrigin.set(0, 1.6, 0);
        const cy = Math.cos(me.rigYaw), sy = Math.sin(me.rigYaw);
        c.aimDir.set(cy * aim.x - sy * aim.z, aim.y, sy * aim.x + cy * aim.z);
        const fire = me.alive ? bd < 30 && t % 3 < 2.4 : f % 40 === 0;
        c.firePressed = fire && !c.fireHeld; c.fireHeld = fire;
        c.jumpPressed = f % 150 === 0; c.jumpHeld = f % 150 < 10;
        ai.update();
        world.step();
        drain();
        // the head turns after the target with a delay, so opponents beside and behind are part of the recording
        look.lerp(v.set(aim.x, aim.y * 0.6, aim.z), 0.06).normalize();
        matrix.look(me.eyePos, look);
        audio.engine.setListenerFromMatrix(matrix);
        ga.update(DT);
        audio.update(DT);
        voices.push(audio.engine.stats.active);
        reduction.push(Math.round((audio.engine.comp.reduction + audio.engine.limiter.reduction) * 10) / 10);
      };
      const buf = await renderStepped(ctx, step);
      const active = [];
      for (let i = 0; i * 0.05 < seconds; i++) { const t = i * 0.05; let n = 0; for (const s of log.sources) if (s.from <= t && t < s.to) n++; active.push(n); }
      return { channels: channelsOf(buf), stats: { ...audio.engine.stats }, voices, reduction, ids, sources: active, nodes: log.nodes, counts, lines, timeline, frags: world.actors.map((a) => a.frags) };
    } finally {
      Math.random = random;
      performance.now = now;
    }
  },

  /**
   * Hand-written events through the real GameAudio, for examples that compare like with like between revisions.
   * `script`: [{ t, e, at? }], `at` moves actors first ({ id: [x, y, z] }). The listener stands at `eye` and looks to −Z.
   */
  async scene({ mapId = 'foundry', seconds, eye = [0, 1.6, 0], script, seed = 5, settings = {}, ambience = false }) {
    const [{ World }, { CollisionWorld }, { buildColliders }, { MAPS }, { EventBus }, { GameAudio }, { AppAudio }, S, { validateMatchConfig }] = await Promise.all([
      import('/src/sim/World.ts'), import('/src/sim/collision/CollisionWorld.ts'), import('/src/maps/builders/colliders.ts'), import('/src/maps/registry.ts'),
      import('/src/core/events.ts'), import('/src/audio/GameAudio.ts'), import('/src/app/AppAudio.ts'), import('/src/config/settings.ts'), import('/src/config/match.ts'),
    ]);
    const random = Math.random, now = performance.now;
    const { ctx } = offline(seconds);
    const conf = S.validateSettings({ ...settings });
    const audio = new AppAudio(() => conf);
    await audio.prepare();
    await audio.unlock();
    await audio.player.preload();
    Math.random = seededRandom(seed);
    let clock = 0;
    performance.now = () => clock * 1000;
    try {
      const map = MAPS[mapId];
      const world = new World(map, new CollisionWorld(buildColliders(map)), validateMatchConfig({ mapId, botCount: 7, seed }));
      const me = world.addActor('player', 'YOU', 0xffffff);
      for (let i = 0; i < 7; i++) world.addActor('bot', 'B' + i, 0xffffff);
      world.drainEvents([]);
      me.pos.set(eye[0], eye[1] - 1.6, eye[2]);
      me.eyePos.set(...eye);
      const bus = new EventBus();
      const extra = await wiring(world);
      const ga = new GameAudio(audio.engine, bus, world, { getOwnMuzzle: (o) => { o.set(eye[0] + 0.2, eye[1] - 0.18, eye[2] - 0.45); return true; }, ...extra });
      bus.onAny((e) => audio.announcer?.onEvent(e, me.id));
      const m = new (audioMatrix())();
      m.look(me.eyePos, { x: 0, y: 0, z: -1 });
      if (ambience) audio.setTheme(map.theme);
      const flying = [];
      let next = 0;
      const list = [...script].sort((a, b) => a.t - b.t);
      const buf = await renderStepped(ctx, (f) => {
        clock = ctx.currentTime;
        audio.engine.setListenerFromMatrix(m);
        for (const p of flying) if (p.active) p.pos.addScaledVector(p.vel, DT);
        for (; next < list.length && f * DT >= list[next].t; next++) {
          const { e, at = {}, hp } = list[next];
          for (const [id, p] of Object.entries(at)) { world.actors[id].pos.set(p[0], p[1] - 1.6, p[2]); world.actors[id].eyePos.set(p[0], p[1], p[2]); }
          if (hp) Object.assign(world.actors[hp.id], hp);
          if (e.type === 'projectileFired') {
            const p = world.projectiles[flying.length % world.projectiles.length];
            Object.assign(p, { active: true, id: e.id, weapon: e.weapon, owner: e.owner });
            p.pos.set(...e.pos); p.vel.set(...e.vel); flying.push(p);
          }
          if (e.type === 'projectileHit') for (const p of flying) if (p.id === e.id) { e.pos ??= p.pos.toArray(); }
          bus.emit(e);
          if (e.type === 'projectileHit') for (const p of flying) if (p.id === e.id) p.active = false;
        }
        ga.update(DT);
        audio.update(DT);
      });
      return channelsOf(buf);
    } finally {
      Math.random = random;
      performance.now = now;
    }
  },

  /** One sound at a list of positions around a listener at eye height, each for `slot` seconds. */
  async positions({ id, points, slot = 1, variant = 0, priority }) {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts');
    const { ctx } = offline(points.length * slot + 0.2);
    const engine = new AudioEngine();
    await engine.prepare();
    await engine.init();
    engine.setVolumes({ masterVolume: 1, sfxVolume: 1, announcerVolume: 1, ambienceVolume: 0.5 });
    const { Vector3 } = await window.lab.three();
    const m = new (audioMatrix({ eyePos: new Vector3() }))();
    m.look(new Vector3(0, 1.6, 0), new Vector3(0, 0, -1));
    let next = 0;
    const buf = await renderStepped(ctx, (f) => {
      engine.setListenerFromMatrix(m);
      if (next < points.length && f * DT >= next * slot + 0.05) { const p = points[next++]; engine.play(id, { pos: new Vector3(p[0], p[1], p[2]), variant, noJitter: true, ...(priority === undefined ? {} : { priority }) }); }
      engine.update(DT);
    });
    return channelsOf(buf);
  },

  /** Three as the game sees it (the dev server rewrites the bare import). */
  three: () => import('/@id/three'),
};

/** A minimal stand-in for Matrix4: only `elements` is read by the engine. */
function audioMatrix() {
  return class {
    elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    look(p, d) {
      const l = Math.hypot(d.x, d.y, d.z) || 1, fx = d.x / l, fy = d.y / l, fz = d.z / l, h = Math.hypot(fx, fz) || 1;
      const rx = -fz / h, rz = fx / h, ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
      this.elements = [rx, 0, rz, 0, ux, uy, uz, 0, -fx, -fy, -fz, 0, p.x, p.y, p.z, 1];
      return this;
    }
  };
}
