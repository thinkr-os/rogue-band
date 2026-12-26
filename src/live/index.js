import { Emitter } from '../core/events.js';
import { settings } from '../core/settings.js';
import { addWorklet } from '../core/blob.js';
import { bisect, clamp } from '../core/math.js';
import tapSource from './tap.worklet.js?worklet';
import makeWorker from './live.worker.js?worker';
import { captureDisplay, captureDevice, captureStream, listInputs } from './capture.js';
import { LiveChart } from './live-chart.js';
import { LiveClock } from './clock.js';
import { SongTracker } from './songs.js';
import { explain, LiveError, HELP } from './help.js';
import { OutputClock } from '../audio/clock.js';
import { Bands } from '../audio/bands.js';
import { LIMITER_DELAY } from '../audio/dsp/limiter.js';

/** Seconds the charter needs before a note is final, plus transport. The rest of the delay is what the player sees coming. */
const CHART_LAG = 1.55;
const loaded = new WeakMap();

/**
 * Live mode: play along to whatever another tab, app or input is playing. The game hears the source first, writes the chart, and
 * plays the sound back `delay` seconds later, so notes scroll towards music that has not sounded yet.
 *
 * It is a drop-in clock: songTime, songTimeAt, bands, setGuitarMuted, whammy, starFx, setRate, play, pause, resume, stop, on('ended')
 * behave like AudioEngine's, and sfx/crowd/acoustics calls pass through to the engine.
 *
 * Events: state {state, prev} · notes {difficulty, notes, phrases, cues, beats, duration, lookahead} · song {phase:'start'|'end', ...}
 *         help {code, level, title, message, steps, retry} (warnings and hints) · error (same shape, the attempt is over) · ended
 */
export function createLive(deps = {}) { return new Live(deps); }

class Live extends Emitter {
  state = 'idle'; chart = null; source = null; delay = 4; paused = false; stats = null; songs = []; difficulties = ['medium'];
  #audio; #ctx; #own = false; #node; #src; #out; #worker; #clock; #bands; #tracker; #cap; #level = {}; #run = 0; #told = new Set(); #sessions = []; #muted = false; #rate = 1; #offs = []; #ackProbe; #passive;
  constructor({ audio, input } = {}) { super(); this.#audio = audio; this.input = input; }

  static supported() { return !!navigator.mediaDevices?.getDisplayMedia; }
  get supported() { return Live.supported(); }
  /** Line-in and loopback devices. ask:true may show Chrome's permission prompt so the names become readable. */
  listInputs(o) { return listInputs(o); }

  /**
   * Call directly from a click or key handler: Chrome opens its picker only then. Resolves when sound can flow.
   * source 'tab' (default) | 'system' | 'device' (with deviceId) | stream: a MediaStream. autoplay:false waits for play(),
   * which lets the app load the venue first. difficulties: one per local player. probe: force the own-sound check on or off. Rejects with LiveError {code, help}; 'error' fires too.
   */
  async start({ difficulty = settings.get('lastDifficulty') || 'medium', difficulties, source = 'tab', deviceId, stream, delay, autoplay = true, fallback = false, leadSplit = true, probe, reuse = false } = {}) {
    const kept = reuse && this.sharing ? this.#cap : null; if (this.state !== 'idle' && this.state !== 'ended') this.stop({ keep: !!kept }); if (!kept) this.#cap?.stop(); const run = ++this.#run; this.#told.clear(); this.difficulties = [...new Set(difficulties || [difficulty])]; this.songs = []; this.#rate = 1; this.paused = false; this.#muted = false;
    this.#set('choosing');
    try {
      const picking = kept ? kept : stream ? captureStream(stream) : source === 'device' ? captureDevice(deviceId) : captureDisplay(source), ready = Promise.resolve(this.#audio?.init?.()); ready.catch(() => { });
      const cap = await picking; if (run !== this.#run) { cap.stop(); return null; } this.#cap = cap; await ready; this.source = { kind: cap.kind, label: cap.label, muted: cap.muted };
      this.#set('checking'); await this.#build(cap, { delay, fallback, leadSplit }, run); if (run !== this.#run) return null;
      if (probe ?? (['system', 'window', 'device'].includes(cap.kind) && !kept)) { const p = await this.#probe(); if (run !== this.#run) return null; this.source.probe = p; if (p.heard) throw new LiveError('feedback', `own sound came back after ${(p.delay * 1000).toFixed(0)} ms`); }
      if (run !== this.#run) return null; this.#set('ready'); if (autoplay) this.play(); return this;
    } catch (e) { if (run !== this.#run) return null; const err = e instanceof LiveError ? e : new LiveError('failed', e); this.#teardown(); this.#set('idle'); this.emit('error', err.help); throw err; }
  }

  async #build(cap, { delay, fallback, leadSplit }, run) {
    const shared = this.#audio?.ctx; this.#own = !shared; const ctx = this.#ctx = shared || new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }); if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 1500))]);
    if (!loaded.has(ctx)) loaded.set(ctx, addWorklet(ctx, tapSource)); await loaded.get(ctx); if (run !== this.#run) return;
    const seen = 3.2 / (.55 + settings.get('noteSpeed') * .17); this.delay = Math.round(clamp(delay || Math.max(4, seen + CHART_LAG + .3), 2.5, 9) * 100) / 100;
    this.chart = new LiveChart(this.difficulties, 'live-' + Date.now().toString(36));  this.#tracker = new SongTracker((type, e) => { if (e.phase === 'end') this.songs.push(e); this.emit(type, e); }); this.#tracker.attach(this.#sessions[0] || null);
    this.stats = { delay: this.delay, lookahead: 0, lookaheadMin: Infinity, notes: 0, late: 0, popIn: 0, dropouts: 0, dropMs: 0, starved: 0, skipped: 0, level: 0, gain: 1, charter: '', load: 0, chartLag: 0 };
    const node = this.#node = new AudioWorkletNode(ctx, 'gv-live-tap', { numberOfInputs: 1, numberOfOutputs: 3, outputChannelCount: [2, 1, 1], channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers', processorOptions: { delay: this.delay, gate: cap.kind === 'device' ? 4e-3 : 2e-4, minBehind: Math.min(this.delay - .5, seen + CHART_LAG - .4) } });
    this.#src = ctx.createMediaStreamSource(cap.stream); this.#src.connect(node); this.#route(node, ctx);
    const ch = new MessageChannel(), w = this.#worker = makeWorker(); node.port.onmessage = (e) => this.#fromTap(e.data); w.onmessage = (e) => this.#fromWorker(e.data); w.onerror = (e) => this.#fromWorker({ type: 'fatal', why: e.message });
    node.port.postMessage({ type: 'port', port: ch.port1 }, [ch.port1]); w.postMessage({ type: 'init', difficulties: this.difficulties, sampleRate: ctx.sampleRate, frets: settings.v.frets, port: ch.port2, fallback, lead: leadSplit }, [ch.port2]);
    node.onprocessorerror = () => { this.#say('failed', 'audio worklet stopped'); this.#finish(); };
    const t = cap.stream.getAudioTracks()[0]; t.addEventListener('ended', () => { if (this.#cap === cap && run === this.#run) this.#shareEnded(); });
  }
  /** Into the engine's song bus, so volume, room, limiter and Villainy reverb apply. Without an engine: straight to the speakers. */
  #route(node, ctx) {
    const a = this.#audio, bus = a?.liveInput, clock = (after, output) => { this.#clock = new LiveClock(output, { delay: this.delay, sampleRate: ctx.sampleRate, after }); };
    if (bus) { node.connect(bus, 0); if (a.leadSend) node.connect(a.leadSend, 1); if (a.shimmerSend) node.connect(a.shimmerSend, 2); this.#bands = a.bandsReader || new Bands(ctx, node); clock(a.clock ? LIMITER_DELAY / ctx.sampleRate : 0, a.clock || new OutputClock(ctx)); return; }
    const g = this.#out = new GainNode(ctx, { gain: 0 }), set = () => g.gain.setTargetAtTime(settings.get('volMaster') * settings.get('volMusic'), ctx.currentTime, .02); node.connect(g, 0); g.connect(ctx.destination); set(); this.#offs.push(settings.on('volMaster', set), settings.on('volMusic', set)); this.#bands = new Bands(ctx, node); clock(0, new OutputClock(ctx));
  }
  #probe() { return new Promise((res) => { const t = setTimeout(() => res({ heard: false, timeout: true }), 3500); this.#ackProbe = (r) => { clearTimeout(t); res(r); }; this.#node.port.postMessage({ type: 'probe' }); }); }

  // ── transport ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
  /** Start listening: chart time 0 is the first sound after this call, heard `delay` seconds later. */
  play({ rate, force = false } = {}) { if (this.state !== 'ready') return; this.#set('waiting'); this.#since = performance.now(); if (rate && rate !== 1) this.setRate(rate); this.#node.port.postMessage({ type: 'arm', force }); }
  #since = 0;
  /** Freezes the game and the sound. The source keeps being recorded, so resume() carries on at the same spot (up to about 35 s, then the gap is cut out).
   *  resume({leadIn}) steps back that many seconds and fades in, like AudioEngine. */
  pause() { if (!this.#node || this.paused || !this.active) return; this.paused = true; this.#node.port.postMessage({ type: 'pause' }); this.#set('paused'); }
  resume({ leadIn = 0 } = {}) { if (!this.#node || !this.paused) return; this.paused = false; if (leadIn > 0) this.#clock.release(); this.#node.port.postMessage({ type: 'resume', leadIn }); this.#settle(); }
  /** Is the player still sharing? Then start({reuse:true}) begins a fresh chart without the picker and without a click. */
  get sharing() { return this.#cap?.stream.getAudioTracks()[0]?.readyState === 'live'; }
  restart(opts = {}) { return this.start({ difficulties: this.difficulties, delay: undefined, ...opts, reuse: true }); }
  /** Ends everything at once. Returns {duration, songs}. keep: leave the share open for restart(). */
  stop({ keep = false } = {}) { const head = Math.max(0, this.songTime), songs = this.#tracker?.stop(head, this.#countTo) || []; this.#run++; this.#teardown(keep); if (this.state !== 'idle') this.#set('idle'); return { duration: head, songs }; }
  seek() { }
  /** Time-bending powers: slower always works (the delay grows, and shrinks again in the next silence). Faster is limited by the lookahead and returns to 1 by itself. */
  setRate(rate, { glide = 0 } = {}) { this.#rate = clamp(rate, .4, 1.5); this.#node?.port.postMessage({ type: 'rate', rate: this.#rate, glide }); }
  get rate() { return this.#rate; }
  get active() { return !!this.#node && !['idle', 'choosing', 'checking', 'ready', 'ended'].includes(this.state); }
  /** True while there is sound to play along to. */
  get playing() { return this.active && !this.paused; }

  // ── the clock ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
  get songTime() { return this.#clock ? this.#clock.now() : this.#final; }
  songTimeAt(perfNowMs) { return this.#clock ? this.#clock.at(perfNowMs) : this.#final; }
  get duration() { return this.chart?.duration || 0; }
  get bands() { return this.#bands ? this.#bands.read() : (this.#audio?.bands || ZERO); }

  // ── the lead part ──────────────────────────────────────────────────────────────────────────────────────────────────────────
  setGuitarMuted(on) { on = !!on; if (on === this.#muted || !this.#node) return; this.#muted = on; this.#node.port.postMessage({ type: 'fx', muted: on && settings.get('missMute') }); }
  whammy(v) { if (this.#node) this.#node.port.postMessage({ type: 'fx', whammy: settings.get('whammyBend') ? clamp(v) : 0 }); }
  starFx(on) { this.#node?.port.postMessage({ type: 'fx', star: !!on }); this.#audio?.starFx?.(on); }

  // ── engine pass-through ────────────────────────────────────────────────────────────────────────────────────────────────────
  async init() { return this.#audio?.init?.(); }
  sfx(...a) { return this.#audio?.sfx?.(...a); }
  crowd(...a) { return this.#audio?.crowd?.(...a); }
  setAcoustics(...a) { return this.#audio?.setAcoustics?.(...a); }
  updateListener(...a) { return this.#audio?.updateListener?.(...a); }
  menuMusic(...a) { return this.#audio?.menuMusic?.(...a); }
  get ctx() { return this.#ctx || this.#audio?.ctx; }

  /**
   * Hand over the running GameSession (create it with live:true) or one per local player: new notes are fed to it before 'notes' fires,
   * and the first one is scored song by song. Pass null to detach.
   */
  attachSession(session) { this.#sessions = [].concat(session || []); this.#tracker?.attach(this.#sessions[0] || null); for (const s of this.#sessions) s.extend?.(); }
  /** New difficulty from now on, without interrupting the music. */
  setDifficulty(d) { const l = [...new Set([].concat(d))]; for (const k of l) { this.chart.tracks.guitar[k] ??= []; this.chart.trimmed[k] ??= 0; this.chart.rating[k] ??= 0; } this.difficulties = l; this.#worker?.postMessage({ type: 'retune', difficulties: l }); }

  // ── internals ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
  #set(state) { if (state === this.state) return; const prev = this.state; this.state = state; this.emit('state', { state, prev, source: this.source }); }
  #say(code, detail, once = true) { if (once && this.#told.has(code)) return; this.#told.add(code); const h = explain(code, detail); this.emit(h.level === 'error' ? 'error' : 'help', h); }
  #settle() { const t = this.songTime; this.#set(this.#passive ? 'finishing' : t < 0 ? 'buffering' : this.#level.silent ? 'silence' : 'playing'); }
  #countTo = (t) => { const c = this.chart, d = this.difficulties[0]; return c ? bisect(c.tracks.guitar[d], t, n => n.t) + 1 : 0; };
  #shareEnded() { if (this.#passive || !this.#node) return; this.#passive = true; if (!this.active) { this.stop(); this.#say('share-ended'); this.emit('ended', { songs: this.songs }); return; } this.#say('share-ended'); this.#node.port.postMessage({ type: 'end' }); if (!this.paused) this.#set('finishing'); }
  #finish() { this.#tracker?.stop(Math.max(0, this.songTime), this.#countTo); this.#teardown(); this.#set('ended'); this.emit('ended', { songs: this.songs }); }

  #fromTap(m) {
    if (m.type === 'anchor') { this.#clock.anchor(m); if (this.state === 'waiting' || this.state === 'buffering') this.#settle(); }
    else if (m.type === 'stat') this.#tick(m);
    else if (m.type === 'begin') { this.#level.heardAt = performance.now(); this.#set('buffering'); }
    else if (m.type === 'probe') this.#worker?.postMessage(m, [m.rec.buffer, m.chirp.buffer]);
    else if (m.type === 'full') this.#say('buffer-full', null, false);
    else if (m.type === 'rate-limit') { this.#rate = 1; this.emit('rate', { rate: 1 }); }
    else if (m.type === 'drained') this.#finish();
  }
  #tick(m) {
    const s = this.stats, l = this.#level, head = this.songTime, now = performance.now(); s.level = m.level; s.peak = m.peak; s.gain = m.gain; s.delay = m.mode === 'live' ? m.delay : this.delay; s.starved = m.starved; s.skipped = m.lost / this.#ctx.sampleRate; s.dropMs = m.dropMs;
    if (m.dropouts > s.dropouts) { l.drops = (l.drops || []).filter(t => t > now - 10000); for (let i = s.dropouts; i < m.dropouts; i++) l.drops.push(now); if (l.drops.length > 6) this.#say('dropouts'); } s.dropouts = m.dropouts;
    this.emit('level', { level: m.level * m.gain, peak: m.peak, state: this.state });
    if (this.state === 'waiting') { if (now - this.#since > 6000) this.#say('waiting-for-sound'); return; }
    if (m.mode !== 'live') return;
    if (!this.source.muted && (this.source.kind === 'system' || this.source.kind === 'window') && m.w > 3 && m.w < 30 && m.level > .02) this.#say('original-audible');
    // silence is judged at the play head, not at the capture
    if (m.quiet > 1.5) { l.quietFrom ??= m.w - m.quiet; l.back = null; if (m.quiet > 12) { if (!l.told) { l.told = true; this.#say('silence', null, false); } } } else if (l.quietFrom != null) { l.back ??= m.w; if (m.r >= l.back) { l.quietFrom = l.back = null; l.told = false; } }
    l.silent = l.quietFrom != null && m.r > l.quietFrom + 1.2 && !(l.back != null && m.r >= l.back);
    if (!this.paused) this.#settle();
    this.#tracker.tick(head, this.#countTo); if (now - (l.trimAt || 0) > 4000) { l.trimAt = now; this.chart.trim(head); }
  }
  #fromWorker(m) {
    if (m.type === 'batch') {
      const b = m.batch, head = this.songTime, a = this.chart.add(b, head), s = this.stats; s.load = m.load; s.late += a.late; if (b.lead) s.chartLag = m.captured - b.upTo;
      if (a.notes.length) { const look = a.notes[0].t - head; s.notes += a.notes.length; s.lookahead = look; s.lookaheadMin = Math.min(s.lookaheadMin, look); const seen = 3.2 / (.55 + settings.get('noteSpeed') * .17); for (const n of a.notes) if (n.t - head < seen) s.popIn++; }
      if (a.notes.length || a.phrases.length || a.cues.length || a.beats) { for (const x of this.#sessions) x.extend?.(); this.emit('notes', { ...a, duration: this.chart.duration, lookahead: a.notes.length ? a.notes[0].t - head : null }); }
    } else if (m.type === 'segment') { const e = m.event; if (e.type === 'song' && !e.late) this.chart.newSong(e.t); this.#tracker.event(e); }
    else if (m.type === 'ready') this.stats.charter = m.charter;
    else if (m.type === 'probe') { this.#ackProbe?.(m); this.#ackProbe = null; }
    else if (m.type === 'switch') { this.stats.charter = 'fallback'; console.warn('[live] main charter stopped:', m.why); this.#say('charter', m.why); }
    else if (m.type === 'note') console.warn('[live]', m.text);
    else if (m.type === 'fatal') { console.error('[live] worker:', m.why); this.#say('failed', m.why); if (this.active) this.#shareEnded(); }
  }
  #final = -4;
  #teardown(keep = false) {
    if (this.#clock) this.#final = this.#clock.now(); this.#clock = null;
    for (const f of this.#offs.splice(0)) f(); if (!keep) { this.#cap?.stop(); this.#cap = null; } this.#passive = false; this.#level = {};
    if (this.#node) { try { this.#node.port.postMessage({ type: 'kill' }); this.#node.port.onmessage = null; this.#src.disconnect(); const n = this.#node; n.disconnect(); } catch { } } this.#node = this.#src = null; this.#out?.disconnect(); this.#out = null;
    if (this.#worker) { this.#worker.onmessage = null; this.#worker.terminate(); this.#worker = null; } this.#bands = null; this.#ackProbe = null; if (this.#own && this.#ctx) { this.#ctx.close(); loaded.delete(this.#ctx); this.#ctx = null; }
  }
}
const ZERO = { bass: 0, mid: 0, high: 0, rms: 0 };
export { HELP as LIVE_HELP, LiveError };
