import { Emitter } from '../../core/events.js';
import { settings } from '../../core/settings.js';
import { SR } from '../../audio/dsp/constants.js';
import { Timeline } from '../../audio/dsp/timeline.js';
import { Bandleader, riffKey } from './arrange.js';
import { RiffChart } from './chart.js';
import { Studio } from './studio.js';

const Q = 128, NEAR = .03, PRE = 960, KEEP = 5 * SR, RUN = -Math.round(.3 * SR), HIT = 1, MISS = 2, DROP = 3, STRUM = 4, ZERO = Object.freeze({ bass: 0, mid: 0, high: 0, rms: 0 }), clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, grid = (sec) => Math.ceil(sec * SR / Q) * Q;

/** A safe copy: sorted notes with their pitches, whole bars, sane numbers. */
export function cleanRiff(r) {
  const bpb = Math.max(1, Math.round(r.beatsPerBar || 4)), bpm = clamp(+r.bpm || 110, 30, 300), order = (r.notes || []).map((n, i) => ({ n, i, p: r.pitches?.[i] })).filter(x => Number.isFinite(x.n?.t) && x.n.t > -.01).sort((a, b) => a.n.t - b.n.t), last = order.at(-1), need = last ? Math.floor((last.n.t * bpm / 60 + 1e-3) / bpb) + 1 : 1;
  return { ...r, id: r.id ?? 'riff', name: r.name || 'Riff', bpm, beatsPerBar: bpb, bars: Math.max(1, Math.round(r.bars || 0), r.source === 'song' ? 1 : need), notes: order.map(({ n }) => ({ ...n, t: Math.max(0, n.t), dur: n.dur > 0 ? n.dur : 0, lanes: (n.lanes ?? 0) & 31, kind: n.kind >= 0 && n.kind <= 3 ? n.kind : 0 })), pitches: order.map(x => x.p), at: r.at && order.map(x => r.at[x.i]), art: r.art && order.map(x => r.art[x.i]) };
}

/**
 * Plays riffs back to back with a band, forever, without a gap.
 *
 *   const player = createRiffPlayer({ audio, library });
 *   player.queue(riff, { bpm, listenFirst })        // the first one starts the music by itself, after a count-in
 *   player.on('needRiff', () => player.queue(next)) // asked for while the last queued riff is starting
 *   player.attach(session)                          // the guitar then sounds exactly as it is played
 *
 * The clock is the AudioEngine's: songTime is the chart time leaving the speakers now, songTimeAt(ms) the same for an input timestamp.
 * If no riff arrives in time the band keeps vamping bar by bar, so a slow answer never stops the music.
 *
 * States: idle · loading (first riff on its way) · playing · paused · ended (after finish(); queue() then starts afresh, like after stop()).
 * Events: riff {id, riff, phase:'listen'|'play', round, rounds, t, end, bpm, hidden, tag} when it starts to be heard ·
 *   riffEnd (same) once its last note has been judged · bar {bar, t, bpm, beatsPerBar, phase, id} · needRiff {at, ahead} ·
 *   notes {notes, id, t} when notes joined the chart · queued {id, t, end} · vamp {t} · ended {t} · notice {text, id} · error(Error) · state(state)
 */
export class RiffPlayer extends Emitter {
  state = 'idle'; chart = new RiffChart(); error = null;
  #tl = new Timeline(); #seg = 0; #floor = { key: '', t: -1e9 }; #tickets = []; #items = []; #cur = -1; #end = 0; #asked = -1; #lead = null; #run = 0; #clip = 0; #seq = 0; #ids = 0; #session = null; #offs = []; #whammy = 0; #grace = 0; #bar = null; #graceAt = 0; #vamps = []; #songs = new Map(); #ending = false; #begun = false; #stop = null; #star = false; #open = null;
  /** host: what plays the sound (./host.js in a browser, a simulated one in tests) */
  constructor({ audio, library = null, getSong, host, seed = (Date.now() ^ 0x5bd1e995) >>> 0 } = {}) {
    super(); this.audio = audio; this.seed = seed; this.getSong = getSong || (library ? (id) => library.getAudio(id) : null); this.host = host; this.#jump(RUN, null); this.studio = new Studio({ run: (j) => this.host.run(j), drop: (ids) => this.host.post({ t: 'drop', ids }) }); this.#lead = new Bandleader(seed);
    this.#offs.push(settings.on('missMute', () => this.#judge()), settings.on('whammyBend', (v) => { if (!v) this.whammy(0); }));
  }
  /** Needs a user gesture the first time, like AudioEngine.init(). queue() calls it. */
  init() { return this.#open ??= this.host.open((e) => this.#fail(e)).then(() => { this.#stop = this.host.every(20, () => this.tick()); this.#judge(); }).catch(e => { this.#open = null; throw e; }); }
  /** Gets the drums of a style ready ahead of time; without it the first riff in a style takes about a quarter of a second longer. */
  warm(style) { return this.init().then(() => { this.host.warm?.(style); }); }
  #fail(e) { this.error = e; this.emit('error', e); }
  #set(s) { if (s !== this.state) { this.state = s; this.emit('state', s); } }

  // ---------- what to play
  /**
   * Adds a riff to the end of the line. Opts: bpm (default the riff's own) · listenFirst (the band plays it once with the guitar, then it is your
   * turn) · rounds (how many turns in a row) · hidden (true: a round played by ear, 'dark': the listen pass shows no ghosts
   * either; both are handed through to `riff` events and chart.riffs) · listenOnly
   * · phrase (a clean turn earns Villainy) · tag (anything, handed back in events).
   * @returns {{id:number, ready:Promise<boolean>}} ready: true once it is scheduled, false if it was dropped
   */
  queue(riff, opts = {}) {
    if (this.state === 'ended') this.stop(); const r = cleanRiff(riff), id = ++this.#ids, song = r.source === 'song' && r.song && this.getSong ? { ...r.song } : null; let rate = 1, bpm = clamp(+opts.bpm || r.bpm, 30, 300); if (song) { rate = clamp(bpm / r.bpm, .4, 1.5); bpm = r.bpm * rate; }
    const t = { id, riff: r, bpm, rate, song, opts, passes: [], run: this.#run, ok: false }; const ready = new Promise(res => { t.res = res; }); this.#tickets.push(t); this.#ending = false; if (this.state === 'idle') this.#set('loading');
    this.#prepare(t).then(() => { t.ok = true; this.#pump(); }, (e) => { this.#forget(t); if (t.run !== this.#run) return; this.#tickets = this.#tickets.filter(x => x !== t); this.#asked = -1; t.res(false); if (this.state === 'loading' && !this.#tickets.length) this.#set('idle'); this.#fail(new Error(`"${r.name}" could not be played: ${e.message}`)); this.#pump(); }); return { id, ready };
  }
  /** Plans in the order of the queue, because the band's next move depends on its last one; the rendering itself runs side by side. */
  async #prepare(t) {
    const before = this.#line; let free; this.#line = new Promise(r => { free = r; }); let wait; try { await this.init(); await before; if (t.run === this.#run) wait = await this.#plan(t); } finally { free(); } if (wait) await Promise.all(wait); if (t.run !== this.#run) this.#forget(t);
  }
  #line = null;
  /** Lets go of the sound of a riff that will not be played. */
  #forget(t) { for (const e of [t.bridge?.back, ...t.passes.map(p => p.back), ...t.passes.map(p => p.both)]) if (e && !e.refs) this.studio.free(this.studio.hold(e)); t.passes = []; t.bridge = null; }
  async #plan(t) {
    const { riff, bpm, opts } = t, rounds = opts.listenOnly ? 0 : Math.max(1, Math.round(opts.rounds || 1)), kinds = [...(opts.listenFirst || opts.listenOnly ? ['listen'] : []), ...Array(rounds).fill('play')];
    if (t.song) try { return await this.#planSong(t, kinds); } catch (e) { if (t.run !== this.#run) return; this.#forget(t); t.song = null; t.bpm = bpm; this.emit('notice', { id: t.id, text: 'The recording could not be opened, so the band plays it.', error: e }); }
    const key = riffKey(riff) + '@' + bpm.toFixed(3), lead = this.studio.get('L' + key, { op: 'lead', riff, bpm }, { keep: true }), wait = [lead.done];
    kinds.forEach((kind, k) => { const { bridge, dir } = this.#lead.direct(riff, { bpm, kind }); if (bridge && !k) t.bridge = this.#bridge(riff, bpm, dir, bridge); const back = this.studio.get('B' + key + JSON.stringify(dir), { op: 'back', riff, bpm, dir }); t.passes.push({ kind, back, lead, level: dir.e, round: kind === 'listen' ? 0 : ++t.rounds || (t.rounds = 1) }); wait.push(back.done); });
    if (t.bridge) wait.push(t.bridge.back.done); this.#vampFor(t, false); return wait;
  }
  #bridge(riff, bpm, dir, bridge, bare = false) { const job = { op: 'back', riff: { ...riff, notes: [], pitches: [], bars: bridge.bars }, bpm, dir, bridge, bare }; return { ...bridge, bpm, back: this.studio.get('J' + JSON.stringify([riff.key, riff.style, bpm, dir.seed, bridge]), job) }; }
  #vampFor(t, bare) { const { riff } = t, one = { ...riff, notes: [], pitches: [], bars: 1 }, dir = this.#lead.vamp(riff, { bpm: t.bpm, bare }), key = 'V' + JSON.stringify([riff.key, dir, t.bpm.toFixed(2), riff.beatsPerBar, bare]); t.vamp = { back: this.studio.get(key, { op: 'back', riff: one, bpm: t.bpm, dir, bare, later: true }, { keep: true }), bpm: t.bpm, riff }; t.vamp.back.done.catch(() => { }); }
  async #planSong(t, kinds) {
    const { riff, rate, song } = t, id = song.songId; if (!(song.end - song.start > .2)) throw new Error('empty passage');
    if (!this.#songs.has(id)) { const p = (async () => { const buf = await this.getSong(id), r = await this.host.run({ op: 'open', songId: id, buffer: buf }, buf instanceof ArrayBuffer ? [buf] : []); if (r.whole) { const pcm = await this.host.decode(r.buffer); await this.host.run({ op: 'pcm', songId: id, ...pcm }, pcm.channels.map(c => c.buffer)); } })(); this.#songs.set(id, p); p.catch(() => this.#songs.delete(id)); while (this.#songs.size > 2) this.#songs.delete(this.#songs.keys().next().value); }
    await this.#songs.get(id); if (t.run !== this.#run) return; const len = (song.end - song.start) / rate, bpm = t.bpm = riff.bars * riff.beatsPerBar * 60 / len, notes = riff.notes.map(n => n.t / rate), pre = Math.min(.6, 60 / bpm), both = this.studio.get('S' + [id, song.start, song.end, rate.toFixed(4), riffKey(riff)].join('|'), { op: 'song', songId: id, start: song.start, end: song.end, rate, pre, tail: .35, notes }, { keep: true, ids: 2 });
    const { bridge, dir } = this.#lead.direct(riff, { bpm, kind: 'song' }); if (bridge) t.bridge = this.#bridge(riff, bpm, dir, bridge, true); for (const kind of kinds) t.passes.push({ kind, both, song: true, pre: Math.round(pre * SR), level: 3, round: kind === 'listen' ? 0 : ++t.rounds || (t.rounds = 1) }); this.#vampFor(t, true); await both.done; return [t.bridge?.back.done];
  }
  /** Forgets riffs that are queued but not scheduled yet. What is already on the highway plays out. */
  clearQueue() { for (const t of this.#tickets.splice(0)) { t.run = -1; if (t.ok) this.#forget(t); t.res(false); } this.#asked = -1; }
  /** Winds up with a last chord after what is scheduled; `ended` follows when it has rung out. */
  finish() { this.clearQueue(); this.#ending = true; if (!this.#items.length) { this.stop(); this.emit('ended', { t: 0 }); } else this.#pump(); }

  // ---------- the line of music
  /** Seconds of warning a note needs: as long as the highway shows, so nothing pops up in the middle of it. */
  get #warning() { return clamp(3.2 / (.55 + (settings.v.noteSpeed || 5) * .17), 1.3, 3.2) + .15; }
  #pump() {
    if (this.state === 'paused') return; const live = this.state === 'playing';
    while (this.#tickets[0]?.ok) {
      const t = this.#tickets[0], cue = t.bridge ? t.bridge.bars * t.riff.beatsPerBar * 60 / t.bridge.bpm : 0; if (live) { const now = this.#ahead(); while (this.#end / SR + cue - now < this.#warning || this.#end / SR - now < .3) if (!this.#fillBar()) break; }
      this.#tickets.shift(); this.#place(t); t.res(true); if (!live && this.state === 'loading') { this.#begin(); return this.#pump(); }
    }
    if (this.#ending && !this.#tickets.length && this.#items.length && this.#items.at(-1).kind !== 'end') this.#close();
  }
  /** Chart second the audio thread has reached. */
  #ahead() { return this.#tl.pos(this.host.frame) / SR; }
  #push(it) { const seq = ++this.#seq; Object.assign(it, { seq, t0: this.#end / SR, t1: (this.#end + it.len) / SR, p: this.#end, beat0: this.chart.tempo.beats.length, held: [] }); this.#items.push(it); this.#end += it.len; return it; }
  #put(it, e, o) { it.held.push(this.studio.hold(e)); const id = ++this.#clip; this.host.post({ t: 'clip', c: { id, seq: it.seq, buf: e.ids[0], at: it.p, from: it.p - PRE, to: it.p + (e.info?.end ?? it.len), ...o } }); return id; }
  #place(t) {
    const { riff, bpm } = t, bpb = riff.beatsPerBar, info = { id: t.id, riff, bpm, beatsPerBar: bpb, tag: t.opts.tag, rounds: t.passes.filter(p => p.kind === 'play').length };
    if (t.bridge) { const b = t.bridge, it = this.#push({ ...info, kind: b.kind, bpm: b.bpm, name: b.kind === 'count' ? 'Count-in' : riff.name, beats: b.bars * bpb, len: Math.round(b.bars * bpb * 60 / b.bpm * SR), level: 1 }); this.#put(it, b.back, { at: it.p - PRE }); this.chart.add(it); }
    for (const p of t.passes) {
      const len = Math.round((t.song ? (t.song.end - t.song.start) / t.rate : riff.bars * bpb * 60 / bpm) * SR), it = this.#push({ ...info, kind: p.kind, name: riff.name, song: !!p.song, hidden: p.kind === 'play' ? t.opts.hidden || false : t.opts.hidden === 'dark', phrase: t.opts.phrase, round: p.round, beats: riff.bars * bpb, len, level: p.level }), listen = p.kind === 'listen', scale = t.song ? 1 / t.rate : riff.bpm / bpm;
      if (p.song) { this.#put(it, p.both, { at: it.p - p.pre, from: it.p - p.pre, in: p.pre, to: it.p + len + 480, out: 960, raw: true }); it.clip = this.#put(it, p.both, { buf: p.both.ids[1], lead: true, auto: listen, raw: true, rigid: true, notes: riff.notes.length, at: it.p, from: it.p - p.pre, to: it.p + len + 480, in: p.pre, out: 960 }); }
      else { this.#put(it, p.back, { at: it.p - PRE }); if (riff.notes.length) it.clip = this.#put(it, p.lead, { lead: true, auto: listen, notes: riff.notes.length, fx: p.lead.info.fx, at: it.p }); }
      const notes = riff.notes.map(n => ({ t: it.t0 + n.t * scale, dur: n.dur * scale, lanes: n.lanes, kind: n.kind })); if (!listen) it.notes = notes; this.chart.add(it, listen ? [] : notes, listen && !it.hidden ? notes.map(n => ({ ...n, id: t.id })) : []);
      if (!listen && notes.length) { this.#session?.extend?.(); this.emit('notes', { notes, id: t.id, t: it.t0 }); } this.emit('queued', { id: t.id, riff, phase: p.kind, t: it.t0, end: it.t1 });
    }
    if (t.vamp.back !== this.#vamps[0]?.back) { this.studio.hold(t.vamp.back); this.#vamps.unshift(t.vamp); if (this.#vamps.length > 2) this.studio.free(this.#vamps.pop().back); }
  }
  /** One more bar of groove. */
  #fillBar() { const v = this.#vamps.find(v => v.back.info); if (!v) return false; const { riff, bpm } = v, it = this.#push({ kind: 'vamp', name: 'Breather', riff, bpm, beatsPerBar: riff.beatsPerBar, beats: riff.beatsPerBar, len: Math.round(riff.beatsPerBar * 60 / bpm * SR), level: 1 }); this.#put(it, v.back, { at: it.p - PRE }); this.chart.add(it); this.emit('vamp', { t: it.t0 }); return true; }
  #close() { const v = this.#vamps[0], dir = { ...this.#lead.vamp(v.riff, { bpm: v.bpm }), seed: 3 }, b = this.#bridge(v.riff, v.bpm, dir, { kind: 'end', bars: v.riff.beatsPerBar * 60 / v.bpm < 1.6 ? 2 : 1, line: 0 }), run = this.#run; if (this.#closing) return; this.#closing = true; b.back.done.catch(() => { }).then(() => { this.#closing = false; if (run !== this.#run || !this.#ending) return; const it = this.#push({ kind: 'end', name: 'Out', riff: v.riff, bpm: v.bpm, beatsPerBar: v.riff.beatsPerBar, beats: b.bars * v.riff.beatsPerBar, len: Math.round(b.bars * v.riff.beatsPerBar * 60 / v.bpm * SR), level: 2 }); if (b.back.info) this.#put(it, b.back, { at: it.p - PRE }); this.chart.add(it); }); }
  #closing = false;

  // ---------- transport
  #segment(o) { return { id: ++this.#seg, f0: 0, p0: 0, r0: 0, r1: 0, glide: 0, loop: null, fade: null, jump: false, on: false, ...o }; }
  #jump(p0, s) { this.#tl.clear(); this.#tl.segs[0].p0 = p0; this.#tl.segs[0].id = ++this.#seg; if (s) this.#tl.push(s); }
  #begin() { this.#begun = true; this.#set('playing'); const p0 = RUN, s = this.#segment({ f0: grid(this.host.frame / SR + .08), p0, r0: 1, r1: 1, jump: true, on: true }); this.#jump(p0, s); this.host.post({ t: 'seg', s }); }
  /** Starts by itself once the first riff is ready; calling it early only asks for one. */
  async play() { await this.init(); if (this.state === 'idle') { this.#set('loading'); if (!this.#tickets.length) this.emit('needRiff', { at: 0, ahead: 0 }); } else if (this.state === 'paused') await this.resume(); }
  pause() { if (this.state === 'loading') this.#set('paused'); if (this.state !== 'playing') return; this.#set('paused'); const f0 = grid(this.host.frame / SR + NEAR), s = this.#segment({ f0: Math.max(f0, this.#tl.last.f0 + Q), p0: this.#tl.pos(f0) }); this.#tl.push(s); this.host.post({ t: 'seg', s }); }
  /** leadIn: seconds to back up. The run-up fades in and replays what you played; notes already judged stay judged. */
  async resume({ leadIn = 0 } = {}) {
    if (this.state !== 'paused') return; const run = this.#run; await this.host.wake?.(); if (this.state !== 'paused' || run !== this.#run) return; if (!this.#begun) { this.#set('loading'); return this.#pump(); } const p = this.#tl.last.p0, p0 = Math.max(RUN, Math.round(p - Math.min(4, leadIn) * SR)), back = p0 < p; this.#set('playing');
    const s = this.#segment({ f0: grid(this.host.frame / SR + NEAR), p0: back ? p0 : p, r0: 1, r1: 1, jump: back, on: true, fade: back && p > 0 ? [p0, p] : null }); if (back) this.#jump(p0, s); else this.#tl.push(s); this.host.post({ t: 'seg', s }); this.#cur = back ? this.#items.findLastIndex(i => i.p <= p0) : this.#cur; this.#pump();
  }
  /** Silence and a fresh chart. The next queue() starts over with a count-in. Holders of the old chart keep it. */
  stop() {
    this.#run++; for (const t of this.#tickets.splice(0)) t.res(false); const s = this.#segment({ f0: this.host.ready ? grid(this.host.frame / SR + .012) : 0, p0: RUN, jump: true }); if (this.host.ready) { this.host.post({ t: 'seg', s: { ...s } }); this.host.post({ t: 'clear' }); } this.#jump(RUN, null); this.#floor = { key: '', t: -1e9 };
    for (const v of this.#vamps.splice(0)) this.studio.free(v.back); for (const it of this.#items) for (const e of it.held) this.studio.free(e); this.#items = []; this.#cur = -1; this.#end = 0; this.#asked = -1; this.#bar = null; this.#ending = this.#begun = false; this.studio.clear(); this.detach(); this.whammy(0); this.starFx(false); this.chart = new RiffChart(); this.#lead = new Bandleader(this.seed = (this.seed * 16807 + 1) >>> 0); this.#set('idle');
  }
  /** Riffs keep their own tempo (queue them at another bpm); time-bending powers do nothing here. */
  rate = 1; setRate() { } seek() { } get duration() { return this.chart.duration; }

  // ---------- clock
  /** Chart second leaving the speakers now. Before the music starts it waits at -0.3, a breath before the count-in, and never runs backwards except for a run-up. */
  get songTime() {
    const h = this.host; if (!h.ready) return RUN / SR; h.poll(this.state === 'playing'); const f = h.heard(h.now()), t = this.#tl.pos(f) / SR, key = this.#tl.segs[0].id; if (key === this.#floor.key && t < this.#floor.t) return this.#floor.t; this.#floor.key = key; this.#floor.t = t; return t;
  }
  /** Chart second that was audible at performance.now() == ms. */
  songTimeAt(ms) { return this.host.ready ? this.#tl.pos(this.host.heard(ms)) / SR : RUN / SR; }
  /** AudioContext time at which chart second t leaves the player, NaN while paused. */
  contextTimeOf(t) { if (!this.host.ready || !this.#tl.last.on) return NaN; const now = this.host.frame; return (now + t * SR - this.#tl.pos(now)) / SR + (this.host.after ?? 96 / SR); }
  get latencyMs() { return this.host.ready ? this.host.latency * 1000 : 0; }
  get playing() { return this.state === 'playing'; }
  get bands() { return this.audio?.bands || ZERO; }

  // ---------- your guitar
  /** From now on the guitar follows this session note by note: hits sound, misses do not, dropped sustains stop. Returns detach(). */
  attach(session) {
    this.detach(); this.#session = session; const at = (e, how) => this.#played(e.note, how), off = [session.on('hit', e => at(e, HIT)), session.on('miss', e => at(e, MISS)), session.on('rollTick', e => at(e, STRUM)), session.on('sustainEnd', e => { if (!e.complete) at(e, DROP); })]; this.#unhook = () => { for (const f of off) f(); }; this.#judge(); return () => { if (this.#session === session) this.detach(); };
  }
  #unhook = null;
  detach() { this.#unhook?.(); this.#unhook = null; this.#session = null; this.#judge(); }
  #judge() { if (this.host.ready) this.host.post({ t: 'judged', v: !!this.#session && settings.v.missMute }); }
  #played(note, how) {
    const t = note.t; let it = null; for (let i = this.#items.length - 1; i >= 0; i--) if (this.#items[i].t0 <= t + .004) { it = this.#items[i]; if (it.notes) break; if (it.t0 < t - .004) return; } if (!it?.notes) return;
    const ns = it.notes; let lo = 0, hi = ns.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ns[m].t < t - .003) lo = m + 1; else hi = m; } for (; lo < ns.length && ns[lo].t < t + .003; lo++) this.host.post({ t: 'note', clip: it.clip, i: lo, how });
  }
  /** For callers without a session: silences the guitar until it is switched on again. With a session attached the notes decide. */
  setGuitarMuted(on) { if (!this.#session && this.host.ready) this.host.post({ t: 'gate', v: on && settings.v.missMute ? 0 : 1 }); }
  /** Bends the note being held, and nothing else. */
  whammy(v) { v = settings.v.whammyBend ? clamp(+v || 0) : 0; if (!this.host.ready || v === this.#whammy || (Math.abs(v - this.#whammy) < .004 && v !== 0)) return; this.#whammy = v; this.host.post({ t: 'whammy', v }); }
  starFx(on) { if (!!on === this.#star) return; this.#star = !!on; if (this.host.ready) this.host.post({ t: 'fx', v: !!on }); this.audio?.starFx?.(on); }

  // ---------- every 20 ms
  tick() {
    if (!this.host.ready) return; const t = this.songTime; if (this.state !== 'playing') return; const L = this.host.latency; if (Math.abs(L - this.#grace) > .004) { this.#grace = L; this.host.post({ t: 'grace', v: Math.round((L + .04) * SR) }); }
    while (this.#cur + 1 < this.#items.length && t >= this.#items[this.#cur + 1].t0) { const it = this.#items[++this.#cur]; if (it.told) continue; it.told = true; this.chart.now(it); if (it.kind === 'play' || it.kind === 'listen') this.emit('riff', this.#event(it)); this.#bar = { it, k: 0 }; }
    const b = this.#bar; if (b) { const per = (b.it.t1 - b.it.t0) / Math.round(b.it.beats / b.it.beatsPerBar); while (b.k * per < b.it.t1 - b.it.t0 - .01 && t >= b.it.t0 + b.k * per) { this.emit('bar', { bar: Math.floor((b.it.beat0 + b.k * b.it.beatsPerBar) / b.it.beatsPerBar), t: b.it.t0 + b.k * per, bpm: b.it.bpm, beatsPerBar: b.it.beatsPerBar, phase: b.it.kind, id: b.it.id }); b.k++; } }
    for (const it of this.#items) if (it.told && !it.over && t >= it.t1 + .13) { it.over = true; if (it.kind === 'play' || it.kind === 'listen') this.emit('riffEnd', this.#event(it)); else if (it.kind === 'end' && it === this.#items.at(-1) && !this.#tickets.length) { this.#set('ended'); this.emit('ended', { t: it.t1 }); return; } } else if (!it.told) break;
    while (this.#cur > 0 && this.#items[0].over && this.#items[0].p + this.#items[0].len + KEEP + 3 * SR < t * SR) { const it = this.#items.shift(); this.#cur--; for (const e of it.held) this.studio.free(e); }
    this.#pump(); const last = this.#items.at(-1), left = this.#end / SR - this.#ahead(); if (last?.kind === 'end') return;
    if (!this.#ending && !this.#tickets.length && this.#asked !== this.#end && (last?.told || left < this.#warning + 1.6)) { this.#asked = this.#end; this.emit('needRiff', { at: this.#end / SR, ahead: left }); }
    if (left < .8 && !this.#fillBar()) this.#end = Math.max(this.#end, Math.ceil((this.#ahead() + .4) * SR));
  }
  #event(it) { return { id: it.id, riff: it.riff, phase: it.kind, round: it.round, rounds: it.rounds, t: it.t0, end: it.t1, bpm: it.bpm, hidden: it.hidden, song: it.song, tag: it.tag }; }
  /** Render times, shelf and audio thread, for tests and the curious. */
  async inspect() { const m = this.studio.ms; return { shelf: this.studio.bytes, shelfPeak: this.studio.peak, renders: this.studio.made, reused: this.studio.hits, ms: m.length ? { mean: m.reduce((a, b) => a + b, 0) / m.length, worst: Math.max(...m) } : null, ...this.host.stats, ...(await this.host.inspect?.()) }; }
  dispose() { this.stop(); for (const f of this.#offs) f?.(); this.#stop?.(); this.host.close?.(); this.clear(); }
}
