const PA_LEVEL = .3;
const xyz = (p) => Array.isArray(p) ? p : [p.x || 0, p.y || 0, p.z || 0], clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
/**
 * Where things are. The stage edge is z = 0, the crowd stands at +z, PA stacks hang left and right of the stage.
 * Holds the listener, the venue reverb (two convolvers, so venues can crossfade), occlusion and thunder. Nothing here sounds by itself: a place is heard only in what is played in it.
 */
export class Space {
  constructor(ctx, renderer, { out, world }) {
    this.ctx = ctx; this.renderer = renderer; this.input = ctx.createGain(); this.wet = ctx.createGain(); this.wet.gain.value = .3; this.wet.connect(out);
    this.conv = [0, 1].map(() => { const c = ctx.createConvolver(), g = ctx.createGain(); c.normalize = false; g.gain.value = 0; this.input.connect(c).connect(g).connect(this.wet); return { c, g }; }); this.on = 0; this.key = '';
    this.world = world; this.pos = new Float64Array(3); this.fwd = new Float64Array([0, 0, -1]); this.up = new Float64Array([0, 1, 0]); this.last = 0; this.hrtf = true;
    this.crowdAt = [[-8, 1.7, 5], [8, 1.7, 5], [0, 1.7, 10], [-14, 3, 16], [14, 3, 16]]; this.pa = [[-9, 4, .5], [9, 4, .5]]; this.behind = 0; this.outdoor = 0; this.listeners = [];
    this.#place([0, 3, 12], [0, 0, -1], [0, 1, 0]);
  }
  /**
   * The PA as an object in the room: a quiet, slightly late copy of each music channel comes from its own stack, so the mix gains a
   * direction and a distance while the direct signal stays dry, centred and punchy.
   */
  attachMusic(music, out) {
    const { ctx } = this, split = ctx.createChannelSplitter(2); this.paOut = ctx.createGain(); this.paOut.gain.value = this.hrtf ? PA_LEVEL : 0; this.paOut.connect(out); music.connect(split);
    this.stacks = [0, 1].map(ch => { const d = ctx.createDelay(.05), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(); d.delayTime.value = .013 + .004 * ch; hp.type = 'highpass'; hp.frequency.value = 320; lp.type = 'lowpass'; lp.frequency.value = 9000; lp.Q.value = .5; split.connect(d, ch).connect(hp).connect(lp); return { lp, p: null, pos: null }; });
    const place = () => { this.paOut.gain.setTargetAtTime(this.hrtf ? PA_LEVEL : 0, ctx.currentTime, .1); this.stacks.forEach((s, i) => { const pos = this.pa[i % this.pa.length], key = pos.join() + this.hrtf; if (key === s.key) return; s.key = key; s.pos = pos; if (s.p) s.lp.disconnect(); s.p = this.panner(pos, { ref: 9, rolloff: .8 }); s.lp.connect(s.p).connect(this.paOut); }); };
    place(); this.listeners.push(place);
  }
  panner(pos, { ref = 5, rolloff = .7, max = 90 } = {}) { const [x, y, z] = xyz(pos), p = this.ctx.createPanner(); p.panningModel = this.hrtf ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = rolloff; p.maxDistance = max; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; return p; }
  /**
   * @param {{size?:number, wet?:number, damping?:number, outdoor?:boolean|number, rt60?:number, predelay?:number, early?:number, crowd?:any[], pa?:any[]}} a
   * size: 0 closet .. .3 club .. .6 warehouse .. 1 cathedral, or the room's longest side in metres when above 1.
   */
  async set(a) {
    a = a || {}; const size = clamp(a.size > 1 ? Math.log2(a.size / 8) / 4 : a.size ?? .4), damping = clamp(a.damping ?? .5), outdoor = clamp(+(a.outdoor ?? 0)), q = (v) => Math.round(v * 20) / 20;
    this.outdoor = outdoor; if (a.crowd?.length) this.crowdAt = a.crowd.map(xyz); if (a.pa?.length) this.pa = a.pa.map(xyz);
    this.wet.gain.setTargetAtTime(clamp(a.wet ?? .3, 0, 1.2), this.ctx.currentTime, .3); for (const f of this.listeners) f(this);
    const o = { size: q(size), damping: q(damping), outdoor: q(outdoor) }; if (a.rt60 > 0) o.rt60 = clamp(+a.rt60, .15, 7); if (a.predelay >= 0) o.predelay = clamp(+a.predelay, 0, .15); if (a.early >= 0) o.early = clamp(+a.early); const key = JSON.stringify(o); if (key === this.key) return; this.key = key;
    const [ir] = await this.renderer.get('ir', o, 1); if (this.key !== key) return; const n = this.on ^ 1, t = this.ctx.currentTime; this.conv[n].c.buffer = ir; this.conv[n].g.gain.setTargetAtTime(1, t, .25); this.conv[this.on].g.gain.setTargetAtTime(0, t, .25); this.on = n;
  }
  #place(p, f, u) {
    const l = this.ctx.listener; this.pos.set(p); this.fwd.set(f); this.up.set(u);
    if (l.positionX) { l.positionX.value = p[0]; l.positionY.value = p[1]; l.positionZ.value = p[2]; l.forwardX.value = f[0]; l.forwardY.value = f[1]; l.forwardZ.value = f[2]; l.upX.value = u[0]; l.upY.value = u[1]; l.upZ.value = u[2]; } else { l.setPosition(...p); l.setOrientation(...f, ...u); }
  }
  /** Follow a three.js camera (anything with matrixWorld). Cheap enough for every frame, applied at 40 Hz. */
  updateListener(camera) {
    const now = performance.now(); if (now - this.last < 25 || !camera?.matrixWorld) return false; const dt = Math.min(.2, (now - this.last) / 1000); this.last = now;
    const e = camera.matrixWorld.elements, jump = Math.hypot(e[12] - this.pos[0], e[13] - this.pos[1], e[14] - this.pos[2]) > 40, k = jump ? 1 : 1 - Math.exp(-dt / .11), P = this.pos, F = this.fwd, U = this.up;
    if (!Number.isFinite(e[12] + e[13] + e[14] + e[8] + e[4])) return false;
    const m = (a, b) => a + (b - a) * k; let fx = m(F[0], -e[8]), fy = m(F[1], -e[9]), fz = m(F[2], -e[10]), n = Math.hypot(fx, fy, fz); if (n < .05) { fx = -e[8]; fy = -e[9]; fz = -e[10]; n = Math.hypot(fx, fy, fz) || 1; } let ux = m(U[0], e[4]), uy = m(U[1], e[5]), uz = m(U[2], e[6]), q = Math.hypot(ux, uy, uz) || 1;
    this.#place([m(P[0], e[12]), m(P[1], e[13]), m(P[2], e[14])], [fx / n, fy / n, fz / n], [ux / q, uy / q, uz / q]);
    // behind the backdrop the set blocks both the PA and the floor
    this.behind = clamp((-3 - this.pos[2]) / 6) * (this.outdoor > .5 ? .7 : 1); return true;
  }
  /** Low-pass corner for a source at `p`: air absorbs with distance, scenery blocks from behind the stage. */
  cutoff(p) { p = xyz(p); const d = Math.hypot(p[0] - this.pos[0], p[1] - this.pos[1], p[2] - this.pos[2]), air = 19000 * Math.exp(-d / 95), blocked = p[2] > 0 ? this.behind : 0; return Math.max(700, air * (1 - blocked) + 1100 * blocked); }
  tick() { if (this.stacks && this.hrtf) for (const s of this.stacks) s.lp.frequency.setTargetAtTime(Math.min(9000, this.cutoff([s.pos[0], s.pos[1], Math.max(.1, s.pos[2])])), this.ctx.currentTime, .1); }
  /** One roll of thunder, for the weather, in step with a visible flash. delay = seconds from flash to sound. */
  async thunder(i = Math.floor(Math.random() * 4), gain = 1, delay = 0) { const [b] = await this.renderer.get('thunder', i, 3), s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; g.gain.value = .55 * gain; s.connect(g).connect(this.world); s.onended = () => g.disconnect(); s.start(this.ctx.currentTime + delay); }
}
