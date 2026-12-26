import workletSource from './player.worklet.js?worklet';
import { addWorklet } from '../core/blob.js';
import { Emitter } from '../core/events.js';
import { settings } from '../core/settings.js';
import { SR } from './dsp/constants.js';
import { LIMITER_DELAY } from './dsp/limiter.js';
import { Timeline } from './dsp/timeline.js';
import { Outlet } from './outlet.js';
import { OutputClock } from './clock.js';
import { SongLoader } from './media/loader.js';
import { Renderer } from './renderer.js';
import { Sounds } from './sounds.js';
import { Space } from './space.js';
import { Crowd } from './crowd.js';
import { Bands } from './bands.js';
import { PartMeter } from './part-meter.js';
import { BAND, PARTS } from './dsp/compact.js';
export { PARTS } from './dsp/compact.js';
export { SFX_NAMES } from './synth/sfx.js';

const Q = 128, NEAR = .028, FAR = .095, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, taper = (v) => clamp(v) ** 1.5;
const grid = (sec) => Math.ceil(sec * SR / Q) * Q;

/**
 * @typedef {Object} LoadedSong  @property {number} duration  @property {'buffer'|'stream'} kind
 * @property {{channels:Float32Array[], sampleRate:number}} analysis
 *
 * Song transport, effects, crowd, venue acoustics and menu music behind one object.
 * Transport commands are written onto a Timeline a few milliseconds ahead; songTime reads the same Timeline at the moment the
 * loudspeaker is playing, so it never depends on when a message arrived or a frame was drawn.
 */
export class AudioEngine extends Emitter {
  ctx = null; state = 'idle'; duration = 0; kind = null; rate = 1; ready = false;
  /** Diagnostics. */ stats = { late: 0, starved: 0, limiterDb: 0 };
  #tl = new Timeline(); #seg = 0; #run = 0; #loop = null; #floor = { key: '', t: 0 }; #init = null; #ended = false; #chart = null; #menu = null; #menuOn = false; #sticks = []; #whammy = new Float32Array(PARTS.length); #ticker = 0; #lastTick = 0;
  constructor() {
    super(); this.renderer = new Renderer(); this.sounds = new Sounds(this.renderer);
    // Synthesis runs in workers and needs no gesture, so menus have sound from the first click.
    this.sounds.warm(); this.renderer.get('menu', 'theme', 1).catch(() => { });
  }

  /** Call from a user gesture. Safe to call again: it resumes a context the browser suspended. */
  init() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return this.#init ??= this.#boot().catch(e => { this.#init = null; throw e; }); }
  async #boot() {
    const ctx = this.ctx = new AudioContext({ sampleRate: SR, latencyHint: 'interactive' }), resume = ctx.resume(), G = (v = 1, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    await addWorklet(ctx, workletSource); this.clock = new OutputClock(ctx); this.outlet = new Outlet(ctx, (x) => this.emit('output', x));
    const limiter = new AudioWorkletNode(ctx, 'gv-limiter', { outputChannelCount: [2] }); limiter.port.onmessage = (e) => { this.stats.limiterDb = 20 * Math.log10(e.data); }; limiter.connect(ctx.destination);
    const master = G(0, limiter), music = G(1, master), sfx = G(1, master), menu = G(1, master), world = G(1, master), crowd = G(1, master), venue = G(1, master);
    // Song path. At rest every node in it is at unity, so the mix reaches the limiter untouched.
    const songIn = G(1), low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter(), veil = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 95; low.gain.value = 0; high.type = 'highshelf'; high.frequency.value = 6500; high.gain.value = 0; veil.type = 'highshelf'; veil.frequency.value = 2600; veil.gain.value = 0; songIn.connect(low).connect(high).connect(veil).connect(music);
    this.space = new Space(ctx, this.renderer, { out: venue, world }); this.space.hrtf = settings.v.spatialAudio;
    const hallHp = ctx.createBiquadFilter(); hallHp.type = 'highpass'; hallHp.frequency.value = 260; const hall = G(.16, this.space.input); music.connect(hallHp).connect(hall); this.space.attachMusic(music, venue);
    // Villainy: the lead and its octave dissolve into a long bright tail
    const shimmer = ctx.createConvolver(), tail = G(.55, music), shimHp = ctx.createBiquadFilter(), leadSend = G(0, shimHp), octaveSend = G(0, shimHp); shimmer.normalize = false; shimHp.type = 'highpass'; shimHp.frequency.value = 380; shimHp.connect(shimmer).connect(tail); this.renderer.get('shimmer', 0, 2).then(([b]) => { shimmer.buffer = b; }).catch(() => { });
    const player = this.player = new AudioWorkletNode(ctx, 'gv-player', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2] }), split = ctx.createChannelSplitter(2); player.connect(songIn, 0); player.connect(split, 1); split.connect(leadSend, 0); split.connect(octaveSend, 1);
    player.port.onmessage = ({ data: m }) => { if (m.t === 'late') this.stats.late++; else if (m.t === 'stat') this.emit('stat', m); else if (m.t === 'starved') this.stats.starved += m.quanta; }; player.onprocessorerror = () => this.emit('error', new Error('The song player stopped. Reload the page.'));
    this.bandsReader = new Bands(ctx, songIn); this.nodes = { master, music, sfx, menu, world, crowd, venue, songIn, low, high, veil, limiter, hall };
    /** Extra inputs for live mode: a stereo song bus and the two Villainy sends. */
    this.liveInput = songIn; this.leadSend = leadSend; this.shimmerSend = octaveSend;
    this.sounds.attach({ ctx, dry: sfx, send: this.space.input, space: this.space, menu: G(1, sfx) });
    this.crowdLife = new Crowd(ctx, this.sounds, this.space, { out: crowd, send: this.space.input, clock: this.clock });
    this.loader = new SongLoader(ctx, player.port, { onError: (e) => this.emit('error', e) }); this.space.set(this.acoustics);
    this.#volumes(0); for (const k of ['volMaster', 'volMusic', 'volSfx', 'volCrowd', 'volMenu']) settings.on(k, () => this.#volumes(.03));
    settings.on('missMute', (v) => { if (!v) for (const p of PARTS) this.setPartMuted(p, false); }); settings.on('whammyBend', (v) => { if (!v) for (const p of PARTS) this.whammy(0, p); }); settings.on('spatialAudio', (v) => { this.space.hrtf = v; for (const f of this.space.listeners) f(); });
    if (this.#chart) this.setChart(this.#chart); this.#ticker = setInterval(() => this.#tick(), 40);
    // Without a gesture resume() stays pending; do not hang the caller on it.
    await Promise.race([resume, new Promise(r => setTimeout(r, 1500))]); this.ready = true; if (this.#menuOn) { this.#menuOn = false; this.menuMusic(true); }
  }
  #volumes(tc) { const v = settings.v, t = this.ctx.currentTime, n = this.nodes, set = (g, x) => tc ? g.gain.setTargetAtTime(x, t, tc) : (g.gain.value = x); set(n.master, taper(v.volMaster)); set(n.music, taper(v.volMusic)); set(n.sfx, taper(v.volSfx)); set(n.crowd, taper(v.volCrowd)); set(n.world, taper(v.volCrowd)); set(n.menu, taper(v.volMenu)); }

  // ---------- song
  /**
   * Makes a song ready to play. The ArrayBuffer is consumed (its memory moves to the decoder).
   * Pass {analysis:false} when a chart is cached: long mixes then open in well under a second.
   * stems: the song's separate parts (see docs/BAND.md), or an (async) iterable of Stems with a few parts each, so they need not all be in memory at once.
   * They are copied, packed and played in step with the mix; `parts` in the result lists what arrived. A song that streams (over 12 minutes) plays without them.
   * @returns {Promise<LoadedSong>}
   */
  async load(buffer, { onProgress, analysis = true, stems = null } = {}) {
    await this.init(); this.stop(); this.setChart(null); this.setKey(0); this.#gotParts(); this.#gains.fill(1); const song = await this.loader.load(buffer, { onProgress, analysis, stems }); this.duration = song.duration; this.kind = song.kind; this.state = 'ready'; this.#gotParts(song.parts); if (song.stemsProblem === 'mismatch') this.emit('stems', { ok: false, problem: 'mismatch' }); return song;
  }
  /** Same as load(…, {stems}) for parts that become ready after the song did. Safe while it plays: they take over at a moment nobody hears. */
  async setStems(stems, { onProgress } = {}) { if (!this.kind) return { ok: false, parts: [], problem: 'no song' }; const r = await this.loader.setStems(stems, { onProgress }); if (r.ok) this.#gotParts(r.parts); return r; }
  #gotParts(list = []) { this.parts = list; this.meter.set(this.loader.env, list); this.#follow(); }
  #post(s) { this.player.port.postMessage({ t: 'seg', s }); }
  #segment(o) { return { id: ++this.#seg, f0: 0, p0: 0, r0: 0, r1: 0, glide: 0, loop: this.#loop, fade: null, jump: false, on: false, ...o }; }
  /** Discontinuous move. songTime reads `p0` from this instant on, so nothing downstream ever sees a stale position. */
  #jump(p0, seg) { this.#tl.clear(); this.#tl.segs[0].p0 = p0; this.#tl.segs[0].id = ++this.#seg; if (seg) this.#tl.push(seg); }
  #soon(rate) { return grid(this.ctx.currentTime + (rate === 1 && this.rate === 1 ? NEAR : FAR)); }

  /**
   * Starts the loaded song. songTime runs from at-leadIn; music before `at` fades in as a run-up.
   * countIn: stick clicks on the four beats before the first one (needs setChart, on by default when starting from the top).
   */
  async play({ at = 0, leadIn = 3, rate = 1, countIn = at === 0 } = {}) {
    const run = ++this.#run, p0 = Math.round((at - leadIn) * SR), pa = Math.round(at * SR); this.state = 'playing'; this.#ended = false; this.#still(p0); this.#rest();
    if (this.kind === 'stream') { await this.loader.ensure(Math.max(0, p0), this.#loop ? [this.#loop[0]] : []); if (run !== this.#run) return; if (this.state === 'paused') { this.#pending = { p0, pa, rate, countIn }; return; } }
    this.#begin({ p0, pa, rate, countIn });
  }
  #pending = null;
  #begin({ p0, pa, rate, countIn }) { const f0 = this.#soon(rate); this.rate = rate; const s = this.#segment({ f0, p0, r0: rate, r1: rate, jump: true, on: true, fade: pa > 0 && p0 < pa ? [p0, pa] : null }); this.#jump(p0, s); this.#post(s); this.#pending = null; if (countIn) this.#countIn(s, pa); }
  /** Silence the player at once and hold songTime at p. */
  #still(p) { const s = this.#segment({ f0: grid(this.ctx.currentTime + NEAR), p0: p, jump: true }); this.#jump(p, null); this.#post(s); for (const v of this.#sticks) try { v?.src.stop(); } catch { } this.#sticks = []; }
  #countIn(s, pa) {
    const b = this.#chart?.tempo?.beats; if (!b || b.length < 2) return; const gap = b[1] - b[0]; let first = b[0]; while (first - gap > pa / SR + .01) first -= gap; while (first < pa / SR - .01) first += gap;
    for (let k = 4; k >= 1; k--) { const t = first - k * gap, when = (s.f0 + (t * SR - s.p0) / s.r0) / SR; if (t * SR > s.p0 + 2400 && gap < 1.2) this.#sticks.push(this.sounds.play('sticks', { when, gain: k === 4 || k === 2 ? 1 : .8 })); }
  }
  pause() {
    if (this.state !== 'playing') return; this.state = 'paused'; if (!this.#tl.last.on) return; // still waiting for the stream: play() parks itself
    const f0 = grid(this.ctx.currentTime + NEAR), p = this.#tl.pos(f0), s = this.#segment({ f0: Math.max(f0, this.#tl.last.f0 + Q), p0: p }); this.#tl.push(s); this.#post(s); for (const v of this.#sticks) try { v?.src.stop(); } catch { } this.#sticks = [];
  }
  /** leadIn seconds: back up and fade in, so the player gets a run at the spot where they stopped. */
  async resume({ leadIn = 0 } = {}) {
    if (this.state !== 'paused') return; if (this.ctx.state !== 'running') await this.ctx.resume(); this.state = 'playing'; const run = ++this.#run; if (this.#pending) return this.#begin(this.#pending);
    const p = this.#tl.last.p0, p0 = Math.round(p - leadIn * SR); if (leadIn > 0) this.#jump(p0, null); if (this.kind === 'stream') { await this.loader.ensure(Math.max(0, p0), this.#loop ? [this.#loop[0]] : []); if (run !== this.#run) return; }
    const s = this.#segment({ f0: this.#soon(this.rate), p0: leadIn > 0 ? p0 : p, r0: this.rate, r1: this.rate, jump: leadIn > 0, on: true, fade: leadIn > 0 && p > 0 ? [p0, p] : null });
    if (leadIn > 0) this.#jump(p0, s); else this.#tl.push(s); this.#post(s);
  }
  stop() { this.#run++; this.#pending = null; this.#loop = null; if (!this.ctx) return; this.#still(0); this.state = this.kind ? 'ready' : 'idle'; this.rate = 1; this.#rest(); this.starFx(false); this.crowdLife?.set({ clap: false }); }
  /** Jump to song second t. Keeps playing if it was playing. */
  async seek(t, { leadIn = 0 } = {}) {
    if (!this.ctx || !this.kind) return; const p = Math.round((t - leadIn) * SR), run = ++this.#run; this.#ended = false; if (this.crowdLife) this.crowdLife.next = 0; if (this.#pending) { this.#pending.p0 = p; this.#pending.pa = Math.round(t * SR); }
    if (this.state !== 'playing') { this.#still(p); return; }
    if (this.kind === 'stream') { this.#still(p); await this.loader.ensure(Math.max(0, p), this.#loop ? [this.#loop[0]] : []); if (run !== this.#run || this.state !== 'playing') return; }
    const s = this.#segment({ f0: this.#soon(this.rate), p0: p, r0: this.rate, r1: this.rate, jump: true, on: true, fade: leadIn > 0 && t > 0 ? [p, Math.round(t * SR)] : null }); this.#jump(p, s); this.#post(s);
  }
  /** Tempo without pitch, 0.4 to 1.5. glide = seconds of real time to get there. */
  setRate(r, { glide = .15 } = {}) {
    r = clamp(+r || 1, .4, 1.5); const was = this.rate; if (!this.#tl.last.on || this.state !== 'playing') { this.rate = r; if (this.#pending) this.#pending.rate = r; return; } if (r === was) return;
    const f0 = Math.max(grid(this.ctx.currentTime + FAR), this.#tl.last.f0 + Q), tl = this.#tl, prev = tl.at(f0), s = this.#segment({ f0, p0: tl.pos(f0), r0: tl.rate(f0), r1: r, glide: Math.max(Q, Math.round(glide * SR)), on: true, fade: prev.fade }); this.rate = r; tl.push(s); this.#post(s);
  }
  /** Move the whole song up or down by up to 7 semitones, tempo untouched, for singers who need another key. Stays until load() or setKey(0). */
  setKey(semitones = 0) { const k = clamp(Math.round((+semitones || 0) * 2) / 2, -7, 7); if (k === this.key || !this.player) return; this.key = k; this.player.port.postMessage({ t: 'key', v: k }); }
  key = 0;
  /** Repeat song seconds a..b seamlessly; loop(null) ends it. Emits 'loop' with the pass number. stop() and load() clear it. */
  loop(a, b) {
    const on = Number.isFinite(a) && b - a > .25; this.#loop = on ? [Math.round(a * SR), Math.round(b * SR)] : null; if (on && this.kind === 'stream') this.loader.ensure(Math.max(0, this.#tl.pos(this.#frame(performance.now()))), [this.#loop[0]]); if (this.state !== 'playing' || !this.#tl.last.on) return;
    const tl = this.#tl, f0 = Math.max(grid(this.ctx.currentTime + NEAR), tl.last.f0 + Q), g = tl.at(f0), left = Math.max(0, g.f0 + g.glide - f0), s = this.#segment({ f0, p0: tl.pos(f0), r0: tl.rate(f0), r1: g.r1, glide: left, on: true, fade: g.fade }); tl.push(s); this.#post(s);
  }

  // ---------- clock
  /** Output frame of the player that reaches the ear at performance.now() == ms. */
  #frame(ms) { return this.clock.at(ms) * SR - LIMITER_DELAY; }
  /** Song seconds of the sound leaving the speakers now. Never runs backwards except across a seek, loop or restart. */
  get songTime() {
    if (!this.ctx) return 0; const now = performance.now(); this.clock.holdSnap = this.state === 'playing'; this.clock.poll(now); const f = this.#frame(now), s = this.#tl.at(f), t = this.#tl.pos(f) / SR, key = this.#tl.segs[0].id + ':' + this.#tl.laps(f) + ':' + (s.loop ? s.id : 0);
    if (key === this.#floor.key && t < this.#floor.t) return this.#floor.t; this.#floor.key = key; this.#floor.t = t; return t;
  }
  /** Every player's instrument back to normal. */
  #rest() { for (const p of PARTS) { this.setPartMuted(p, false); this.whammy(0, p); } }
  /** Song seconds that were audible at performance.now() == ms. Use it for input timestamps. */
  songTimeAt(ms) { return this.ctx ? this.#tl.pos(this.#frame(ms)) / SR : 0; }
  /** Context time to start a sound at so it is heard together with song second t, or NaN while paused. */
  contextTimeOf(t) { if (!this.#tl.last.on || this.state !== 'playing') return NaN; const now = this.ctx.currentTime * SR, r = this.#tl.rate(now) || 1; return (now + (t * SR - this.#tl.pos(now)) / r) / SR; }
  /** Total delay from the audio thread to the speaker in ms, as the browser reports it. */
  get latencyMs() { return this.ctx ? (this.ctx.currentTime - this.clock.at(performance.now())) * 1000 : 0; }
  get playing() { return this.state === 'playing'; }
  get bands() { return this.bandsReader ? this.bandsReader.read() : ZERO; }

  // ---------- your guitar
  /** Names of the parts this song came with: any of PARTS. Empty = the mix only, and the guitar is guessed from its middle as ever. */
  parts = []; meter = new PartMeter(); #gains = new Float32Array(PARTS.length).fill(1); #down = new Uint8Array(PARTS.length);
  /** The player of `part` missed (true) or is back (false). What drops out is what their chart follows right now. Returns whether this song can do it. */
  setPartMuted(part, on) {
    const i = PARTS.indexOf(part); if (i < 0 || !this.player || (on && !settings.v.missMute)) return false; const can = this.parts.length > 0 || i === 0; if (!can || this.#down[i] === +!!on) return can;
    this.#down[i] = +!!on; this.player.port.postMessage({ t: 'gate', part: i, v: on ? 0 : 1 }); return true;
  }
  setGuitarMuted(on) { this.setPartMuted('guitar', on); }
  /** Loudness of one part of the recording, 0 to 1.5. Turns the original singer down for karaoke; not affected by misses. Needs stems. */
  setPartGain(part, g) { const i = PARTS.indexOf(part); if (i < 0 || !this.parts.includes(part)) return false; g = clamp(+g || 0, 0, 1.5); if (this.#gains[i] !== g) { this.#gains[i] = g; this.player.port.postMessage({ t: 'gain', part: i, v: g }); } return true; }
  /** How loud each part is right now as you hear it, 0..1 against its own loudest passages. All 0 without stems. The same object every time. */
  get partLevels() { return this.meter.read(this.state === 'playing' ? this.songTime : NaN, this.#gains, this.#down); }
  /** Tells the audio thread what each player's part follows, section by section (chart.parts). Without it every part is its own stem. */
  #follow() {
    if (!this.player || !this.parts.length) return; const bit = (name) => name === 'mix' ? BAND : 1 << PARTS.indexOf(name);
    for (const [i, name] of PARTS.entries()) { const from = this.#chart?.parts?.[name]?.from, list = []; if (from) for (const s of from) if (s.source === 'mix' || PARTS.includes(s.source)) list.push(Math.round(s.t * SR), bit(s.source)); this.player.port.postMessage({ t: 'follow', part: i, list: list.length ? list : null }); if (this.#chart?.tracks?.[name]) this.player.port.postMessage({ t: 'arm', part: i }); }
  }
  whammy(v, part = 'guitar') { v = settings.v.whammyBend ? clamp(+v || 0) : 0; const i = PARTS.indexOf(part), was = this.#whammy[i]; if (!this.player || i < 0 || (i && !this.parts.length) || Math.abs(v - was) < .004 && v !== 0 || v === was) return; this.#whammy[i] = v; this.player.port.postMessage({ t: 'whammy', part: i, v }); }
  /** Villainy: the lead blooms into an octave-up shimmer, lows and highs lift a touch. The tail rings out when it ends. */
  starFx(on) { if (!this.player) return; const t = this.ctx.currentTime, n = this.nodes, k = on ? .12 : .35; this.player.port.postMessage({ t: 'fx', v: !!on }); for (const g of [n.low.gain, n.high.gain]) g.cancelScheduledValues(t); this.leadSend.gain.setTargetAtTime(on ? .85 : 0, t, k); this.shimmerSend.gain.setTargetAtTime(on ? .8 : 0, t, k); n.low.gain.setTargetAtTime(on ? 1.6 : 0, t, k); n.high.gain.setTargetAtTime(on ? 2 : 0, t, k); if (!on) { n.low.gain.setValueAtTime(0, t + 3); n.high.gain.setValueAtTime(0, t + 3); } }

  // ---------- everything else
  sfx(name, opts) { return this.sounds.play(name, opts) ? true : false; }
  crowd(o) { this.crowdLife?.set(o); }
  /** Gives claps and the count-in their beat grid. */
  setChart(chart) { this.#chart = chart; this.#follow(); const t = chart?.tempo; this.crowdLife?.setBeats(t?.beats, t?.beatsPerBar || 4, t?.firstDownbeat || 0); }
  setAcoustics(a) { this.acoustics = a || {}; return this.space?.set(this.acoustics); }
  updateListener(camera) { if (!this.space?.updateListener(camera)) return; const b = this.space.behind; if (Math.abs(b - (this.veiled || 0)) > .02) { this.veiled = b; const t = this.ctx.currentTime; this.nodes.veil.gain.setTargetAtTime(-3.5 * b, t, .12); this.nodes.hall.gain.setTargetAtTime(.16 + .12 * b, t, .12); } }
  thunder(gain = 1, delay = 0) { return this.space?.thunder(undefined, gain, delay); }
  async menuMusic(on) {
    on = !!on; if (on === this.#menuOn) return; this.#menuOn = on; if (!this.ctx || !this.ready) return; const m = this.#menu, t = this.ctx.currentTime;
    if (!on) { if (m?.src) { m.g.gain.cancelScheduledValues(t); m.g.gain.setTargetAtTime(0, t, .14); m.src.stop(t + .9); this.#menuAt = (m.from + t - m.t0) % m.src.buffer.duration; this.#menu = null; } return; }
    const [buf] = await this.renderer.get('menu', 'theme', 0); if (!this.#menuOn || this.#menu) return; const src = this.ctx.createBufferSource(), g = this.ctx.createGain(), t0 = this.ctx.currentTime; src.buffer = buf; src.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(1, t0, .35); src.connect(g).connect(this.nodes.menu); src.onended = () => g.disconnect(); src.start(t0, this.#menuAt); this.#menu = { src, g, t0, from: this.#menuAt };
  }
  #menuAt = 0;
  #tick() {
    const now = performance.now(), dt = Math.min(.25, (now - this.#lastTick) / 1000); this.#lastTick = now; this.outlet.tick(now); const t = this.songTime; this.space.tick();
    const playing = this.state === 'playing' && this.#tl.last.on; this.crowdLife.tick(dt, { playing, paused: this.state === 'paused', pos: t, rate: this.rate, lead: (x) => this.contextTimeOf(x) });
    if (!playing) return; this.#tl.prune(this.#frame(now) - 3 * SR); const laps = this.#tl.laps(this.#frame(now)), id = this.#tl.last.id; if (id !== this.#lapSeg) { this.#lapSeg = id; this.#lap = laps; } else if (laps !== this.#lap) { this.#lap = laps; this.crowdLife.next = 0; this.emit('loop', laps); }
    if (!this.#ended && !this.#loop && t >= this.duration) { this.#ended = true; this.emit('ended'); }
  }
  #lap = 0; #lapSeg = 0;
  /** What the audio thread holds right now: {blocks, side, hits, stretching}. */
  inspect() { return new Promise(r => { this.once('stat', r); this.player.port.postMessage({ t: 'stat' }); }); }
  dispose() { clearInterval(this.#ticker); this.ctx?.close(); }
}
const ZERO = Object.freeze({ bass: 0, mid: 0, high: 0, rms: 0 });
/** @returns {AudioEngine} */
export const createAudio = () => new AudioEngine();
