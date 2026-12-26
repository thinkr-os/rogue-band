import { Emitter } from '../core/events.js';
import { bisect, clamp } from '../core/math.js';
import { settings } from '../core/settings.js';
import { DIFFICULTIES } from '../core/types.js';
import { SaveStore } from '../modes/storage.js';
import { FLAG, Memory } from './brain/memory.js';
import { Combos } from './brain/combos.js';
import { Skills } from './brain/skills.js';
import { Coach, medalFor } from './brain/coach.js';
import { BOOK, bookRiff } from './brain/book.js';
import { fit } from './brain/generator.js';
import { barsOf, passage, songRiffs } from './brain/passages.js';
import { neckView } from './neck.js';

/** Played by somebody else, or by nobody: says nothing about the owner of this profile. */
const NOT_YOU = new Set(['demo', 'tutorial', 'party']);
/** Looks (seven a second) without the song moving. */
const STILL = 21;
const VERSION = 1, clone = (x) => JSON.parse(JSON.stringify(x));

/**
 * The Woodshed, all of it, for the app and the screens.
 *
 * Always on: call attach(session, {songId, mode}) for EVERY GameSession a person plays, right after creating it. That is how it learns; it costs a few microseconds a note.
 * To train:  const { clock, chart, difficulty } = await trainer.start(plan);  make a GameSession from them (noFail), trainer.attach(session, {mode:'training'}),
 *            run it like any song with `clock` instead of the AudioEngine, and listen: 'coach' {line}, 'riff' {...}, 'state', 'summary'. trainer.finish() ends early.
 *
 * Events
 *   state   {state:'idle'|'preparing'|'playing'|'paused'|'over', progress}
 *   coach   {line, phase, combo:Combo|null, step}          one short line, sent as its riff starts to sound (once the riff before it has been judged to its last note); show it until the next one
 *   riff    {step, riff, phase:'listen'|'play', round, rounds, t, end, bpm, hidden, focus:number[], combo, pace, needed, name, progress}   when it starts to sound
 *   result  {step, notes, ok, percent, critNotes, critOk}  after every step
 *   beaten  Combo    · found  Combo   (in any mode)
 *   summary {kind, minutes, riffs, notes, percent, items, beaten, before, after, readiness, score, rank, text}
 *   notice  {text} · error Error
 */
export class Trainer extends Emitter {
  /**
   * analyzeSong(songId) → Promise<Chart>, for songs that have no chart yet (decoding included; the app has both). createPlayer(o) → the riff player (training/sound). store: {read() → {data}, write(data)}. now, timers and seed are for tests.
   */
  constructor({ audio = null, library = null, profile = null, analyzeSong = null, createPlayer = null, store = null, now = Date.now, timers = globalThis, seed = null } = {}) {
    super(); Object.assign(this, { audio, library, profile, analyzeSong, createPlayer, now, timers }); this.store = store || new SaveStore({ key: 'gv.training' }); this.memory = new Memory({ now }); this.combos = new Combos(this.memory, { onBeaten: c => { this.coach.beaten(c); this.emit('beaten', c); this.#dirty(); }, onFound: c => this.emit('found', c) }); this.skills = new Skills(this.memory, this.combos); this.seed = seed ?? (now() % 1e9 | 0);
    let d = null, rev = 0; try { const r = this.store.read(); d = r?.data; rev = r?.rev || 0; } catch { } this.coach = new Coach({ skills: this.skills, combos: this.combos, library, profile, seed: this.seed }); this.saved = []; this.damaged = null; if (d?.v === VERSION) this.#load(d); this.ready = this.#revive(d?.v === VERSION && !this.damaged ? rev : -1);
    this.state = 'idle'; this.player = null; this.session = null; this.capturing = null; this.steps = new Map(); this.plays = []; this.current = null; this.last = null; this.#charts = new Map(); this.renderMs = 900;
  }
  #charts; #run = 0; #timer = 0; #idle = 0; #save = 0; #offs = []; #waiting = null; #opened = new Set();
  /** Each part on its own: one that is damaged costs only itself. */
  #load(d) {
    const part = (f) => { try { f(); } catch (e) { this.damaged = e; } }; part(() => this.memory.load(d.memory)); part(() => this.combos.load(d.combos)); part(() => this.skills.load(d.skills)); part(() => { this.saved = Array.isArray(d.saved) ? d.saved.filter(r => r?.id && r.song && Array.isArray(r.notes) && r.notes.length > 1) : []; }); part(() => this.coach.load(d.coach));
  }
  /** Both slots of the browser's storage gone, damaged, or older than the copy in the database (storage was full)? Then the copy comes back, unless somebody is already playing. */
  async #revive(rev) { const had = this.memory.log.total; try { const b = await this.store.readBackup?.(), n = b?.data?.memory?.log?.total || 0; if (b?.data?.v === VERSION && b.rev > rev && n > this.memory.log.total && (this.memory.log.total === had || !had) && !this.memory.live.size && !this.coach.plan) { this.#load(b.data); this.save(); this.emit('restored', { notes: this.memory.log.total }); } } catch { } }
  toJSON() { return { v: VERSION, at: this.now(), memory: this.memory.toJSON(), combos: this.combos.toJSON(), skills: this.skills.toJSON(), coach: this.coach.toJSON(), saved: this.saved }; }
  /** Writes everything down, which takes some milliseconds: happens by itself after songs and sessions, never while somebody plays; call it when the page is about to go. */
  save() { this.timers.clearTimeout(this.#save); this.#save = 0; try { return this.store.write(clone(this.toJSON())); } catch (e) { this.emit('error', e); return false; } }
  #dirty() { if (!this.#save) this.#save = this.timers.setTimeout(() => { this.#save = 0; if (this.memory.lazy && this.state !== 'paused') this.#dirty(); else this.save(); }, 1500); this.#save?.unref?.(); }

  // ---------- always on
  /**
   * Listen to a session, any mode. Returns {detach()}. mode: 'quickplay', 'heist', 'battle'… or 'training' for the session made from start().
   * It listens to one session at a time: attaching the next lets go of the last, and one that is finished or stands still no longer counts as playing,
   * so detach() is good manners and not a must. blame() works afterwards all the same.
   * Drums, singing, demos, lessons, party guests and everybody but the first player are let through unheard: this is about one player's fretting and picking.
   */
  attach(session, { songId = session?.chart?.songId || '', mode = '' } = {}) {
    if (session.player > 0) return { detach() { }, observer: null }; this.#ear?.(); if (session.drums || session.voice || NOT_YOU.has(mode)) { this.last = null; return { detach() { }, observer: null }; }
    const mine = this.player && session.chart === this.player.chart; if (mine) mode = 'training'; const ob = this.memory.attach(session, { songId, mode, flags: mine ? (n) => this.#playAt(n.t)?.step.drill ? FLAG.DRILL : 0 : null }); session.combosObserver = ob; this.last = ob; const offs = []; let done = false;
    const off = this.#ear = () => { if (done) return; done = true; if (this.#ear === off) this.#ear = null; for (const f of offs) f(); ob.detach(); if (mine) { this.player?.detach?.(); if (this.session === session) this.session = null; } this.#think(false); this.#dirty(); };
    if (mine) { this.session = session; offs.push(session.on('hit', e => this.#judged(e.note, true)), session.on('miss', e => this.#judged(e.note, false))); this.player.attach(session); } const over = () => { this.#still = STILL; this.memory.lazy = false; this.#dirty(); }; offs.push(session.on('end', over), session.on('fail', over)); this.#still = 0; this.#at = NaN; this.#hears = session; this.#think(true); return { detach: off, observer: ob };
  }
  /** What the highway should be given instead of a training session: no notes in rounds played by ear, grey ones while the band shows how it goes. Any other session comes back as it is. */
  view(session) { return session?.chart?.riffs && session.chart.source === 'live' ? neckView(session) : session; }
  #ear = null; #hears = null; #at = NaN; #still = 0;
  /** Looks at the evidence a few milliseconds at a time while somebody plays, so that no frame ever waits for it. A song whose time has stood still for three seconds (paused, over, walked out of) is not being played. */
  #think(on) { this.memory.lazy = on || this.memory.live.size > 0; if (this.memory.lazy) { if (!this.#idle) { this.#idle = this.timers.setInterval(() => { const t = this.#hears?.now; if (t !== this.#at) { this.#at = t; this.#still = 0; } else this.#still++; this.memory.lazy = this.#still < STILL; try { this.memory.think(1.5, 150); } catch (e) { this.emit('error', e); } }, 140); this.#idle?.unref?.(); } } else if (this.#idle) { this.timers.clearInterval(this.#idle); this.#idle = 0; } }
  /** The combination that lost a song: hand it the session (or nothing for the last one) right after the fail. Combo | null; `first` marks a first impression. */
  blame(session = this.last) { const lazy = this.memory.lazy; this.memory.lazy = false; try { return this.combos.blame(session); } finally { this.memory.lazy = lazy; } }

  // ---------- questions the screens ask
  get difficulty() { const h = this.profile?.v?.history?.find(x => DIFFICULTIES.includes(x.difficulty)); return h?.difficulty || 'medium'; }
  nemeses(n = 5, o) { return this.combos.nemeses(n, o); }
  /** Everything the front page of the Woodshed shows, in one go. */
  overview() {
    const e = this.combos.evidence, n = this.nemeses(5), p = this.skills.profile(), day = this.memory.today, days = new Set(this.coach.state.runs.map(r => r.day)); let streak = 0; for (let d = days.has(day) ? day : day - 1; days.has(d); d--) streak++; const due = this.combos.records.filter(r => r.state !== 'beaten' && r.stage >= 4 && r.trainedDay < day).length;
    return { evidence: e, nemeses: n, beaten: this.combos.beaten().slice(0, 12), profile: p, headline: !e.enough ? e.text : n[0] ? n[0].text : p.text, streak, trainedToday: days.has(day), due, runs: this.coach.state.runs.slice(-14), scores: this.coach.state.scores, echoLevel: this.coach.state.echo || 0, difficulty: this.difficulty };
  }
  /** Charts by id, from the library (or a chart handed straight in). analyzeSong is asked when there is none yet. */
  async chart(song) { if (song?.tracks) return song; const id = song?.id || song; if (this.#charts.has(id)) return this.#charts.get(id); let c = await this.library?.getChart?.(id); if (!c && this.analyzeSong) { const r = await this.analyzeSong(id); c = r?.tracks ? r : r?.chart || await this.library?.getChart?.(id); } if (c) { this.#charts.set(id, c); if (this.#charts.size > 8) this.#charts.delete(this.#charts.keys().next().value); } return c || null; }
  /** "The combos this song will beat you with" and how ready you are: {ready, percent, text, holdingBack, combos, riffs}. */
  async songReport(song, difficulty = this.difficulty) { const c = await this.chart(song); if (!c) return null; const est = this.skills.estimate(c, difficulty), { arrays, risk, ...rest } = est; return { ...rest, songId: c.songId, difficulty, combos: this.combos.inChart(c, difficulty), riffs: songRiffs(c, difficulty, this.skills, { arrays, max: 4 }).map(r => ({ id: r.id, name: r.name, song: r.song, bars: r.bars, bpm: r.bpm, count: r.count, weight: r.weight, percent: r.percent, notes: r.notes })) }; }
  /** The Riff Book for a screen: every riff with its record, medal, technique and the tempo each medal asks for. Saved song riffs come first. */
  book() { const rec = this.coach.state.records, row = (r, extra) => { const x = rec[r.id]; return { id: r.id, name: r.name, bpm: r.bpm, style: r.style, technique: extra.technique, blurb: extra.blurb, key: r.key, record: x?.bpm || 0, percent: x?.percent || 0, medal: x ? medalFor(x.bpm, r) : null, medals: { bronze: Math.ceil(r.bpm * .7), silver: Math.ceil(r.bpm * .85), gold: Math.round(r.bpm), villain: Math.ceil(r.bpm * 1.12) }, saved: !!extra.saved, song: r.song || null }; }; return [...this.saved.map(r => row(r, { technique: 'yours', blurb: `From ${r.songTitle || r.song.songId}.`, saved: true })), ...BOOK.map(b => row(b, b))]; }
  riff(id) { return this.saved.find(r => r.id === id) || bookRiff(id); }
  /** Keeps a stretch of a song in the book. start and end in song seconds, rounded to whole bars. */
  async saveRiff({ songId, start, end, difficulty = this.difficulty, name = '' }) {
    const c = await this.chart(songId); if (!c) return null; const A = this.combos.arrays(c, difficulty), S = barsOf(c, A), bar = (t) => (S.tm.beatAt(t) - S.first) / S.per, from = Math.max(0, Math.round(bar(start + 1e-3))), w = clamp(Math.round(bar(end) - from), 1, 8), r = passage(c, S, from, w, { difficulty }); if (r.notes.length < 2) return null;
    const title = this.library?.get?.(songId)?.title || ''; Object.assign(r, { id: `kept-${songId}-${from}-${w}-${difficulty}`, name: name || `${title || 'Riff'}, ${r.name}`, songTitle: title, songId }); delete r.share; delete r.index; this.saved = [r, ...this.saved.filter(x => x.id !== r.id)].slice(0, 60); this.#dirty(); return r;
  }
  removeRiff(id) { this.saved = this.saved.filter(r => r.id !== id); this.#dirty(); }
  /** Play it in: records what is played on the guitar until a pause. Feed InputEvents through input(). `.done` resolves to a Combo (or null when it was too short). */
  capture(o = {}) { this.capturing?.cancel?.(); const c = this.combos.capture({ timer: (f, ms) => this.timers.setTimeout(f, ms), clear: (id) => this.timers.clearTimeout(id), ...o }); this.capturing = c; c.done.then(() => { this.#dirty(); }, () => { }); return c; }
  /** InputEvents from InputManager while a capture is running. Harmless otherwise. */
  input(ev) { this.capturing?.input(ev); }
  stopCapture() { this.capturing?.cancel?.(); this.capturing = null; }

  // ---------- training
  /**
   * plan (see Coach.start): {kind:'set', minutes} · {kind:'combos', ids, minutes} or combos.drill(ids) · {kind:'song', songId, difficulty, minutes} · {kind:'endless', strikes, style}
   *  · {kind:'echo'} · {kind:'book', id}. Must be called from a click or key press the first time (sound).
   * @returns {Promise<{clock, chart, difficulty}>} clock: the riff player, same interface as AudioEngine · chart grows while it plays · difficulty to make the session with
   */
  async start(plan) {
    this.stop({ quiet: true }); const run = ++this.#run; plan = { difficulty: this.difficulty, ...plan }; if (!this.createPlayer) throw new Error('No riff player.'); this.#set('preparing'); this.player ??= this.#wire(this.createPlayer({ audio: this.audio, library: this.library, seed: this.seed }));
    const gate = this.player.init?.(); gate?.catch?.(() => { }); try {
      if (plan.kind === 'song') { plan.chart ??= await this.chart(plan.songId); if (!plan.chart) throw new Error('This song has no chart yet.'); } else if (plan.kind === 'combos' || plan.kind === 'set') plan.charts ??= await this.#songsFor(plan); else if (plan.kind === 'book' && !plan.riff && plan.id) plan.riff = this.saved.find(r => r.id === plan.id);
      if (run !== this.#run) return null; this.plan = plan; const lazy = this.memory.lazy; this.memory.lazy = false; const s = this.coach.start(plan); this.memory.lazy = lazy; if (!s) throw new Error('Nothing to play.'); this.steps.clear(); this.plays = []; this.summary = null; this.#queue(s); await gate; if (run !== this.#run) return null; this.#timer = this.timers.setInterval(() => this.tick(), 60); this.#timer?.unref?.(); return { clock: this.player, chart: this.player.chart, difficulty: plan.difficulty };
    } catch (e) { if (run === this.#run) { this.#set('idle'); } throw e; }
  }
  /** Songs that contain what will be trained, for the last stage of every combination: at most three, already analysed ones only. */
  async #songsFor(plan) {
    const ids = plan.ids?.length ? plan.ids : this.combos.nemeses(3).map(c => c.id), hist = this.profile?.v?.history || [], want = new Map(); for (const id of ids) for (const s of (this.combos.get(id)?.songs || []).slice(0, 2)) if (s.songId && s.songId !== 'training') want.set(s.songId, 1); const out = [];
    for (const id of [...want.keys()].slice(0, 4)) { try { const c = this.#charts.get(id) || await this.library?.getChart?.(id); if (c?.tracks && c.source !== 'live') { this.#charts.set(id, c); out.push({ chart: c, difficulty: hist.find(h => h.songId === id)?.difficulty || this.combos.m.log.segs.find(s => s.songId === id && s.difficulty)?.difficulty || plan.difficulty }); } } catch { } if (out.length >= 3) break; } return out;
  }
  #wire(p) {
    const on = (t, f) => this.#offs.push(p.on(t, f)); on('needRiff', (e) => { this.#waiting = { at: e.at }; this.tick(); }); on('queued', (e) => { const x = this.steps.get(e.id); if (x && e.phase === 'play') { const k = e.riff.notes.length; this.plays.push({ step: x.step, id: e.id, round: e.round, t: e.t, end: e.end, times: null, ok: new Int8Array(k), n: 0, hits: 0, count: k, scale: (e.end - e.t) }); if (this.plays.length > 60) this.plays.splice(0, 20); } });
    on('notes', (e) => { const pl = [...this.plays].reverse().find(q => q.id === e.id && !q.times && Math.abs(q.t - e.t) < .01) || null; const times = e.notes.map(n => n.t); if (pl) pl.times = times; else this.#early = { id: e.id, t: e.t, times }; });
    on('riff', (e) => { const x = this.steps.get(e.id); if (!x) return; if (this.state === 'preparing') this.#set('playing'); this.current = x.step; const c = x.step.combo ? this.combos.get(x.step.combo) : null; if (!x.said) { x.said = true; const before = [...this.steps.values()].filter(y => y !== x && !y.closed && this.plays.some(p => p.id === y.id && p.t < e.t)).at(-1); this.#pending = { x, c, before, by: this.player.songTime + .4 }; if (!before) this.#speak(); } this.emit('riff', { step: x.step, riff: e.riff, phase: e.phase, round: e.round, rounds: e.rounds, t: e.t, end: e.end, bpm: e.bpm, hidden: e.phase === 'play' ? x.step.hidden : x.step.hidden === 'dark', focus: x.step.riff.crit || [], combo: c, pace: x.step.pace, needed: x.step.needed, name: x.step.riff.name, progress: this.coach.progress }); });
    on('riffEnd', (e) => { const x = this.steps.get(e.id); if (!x || e.phase !== 'play' || e.round < e.rounds) return; this.#close(x); }); on('ended', () => this.#over()); on('notice', (e) => this.emit('notice', e)); on('error', (e) => this.emit('error', e)); on('state', (s) => { if (s === 'paused' || (s === 'playing' && this.state === 'paused')) this.#set(s); }); return p;
  }
  #early = null; #pending = null;
  /** The coach waits for the last note of the riff before, a tenth of a second, so that what is said about it is true. */
  #speak() { const w = this.#pending; if (!w) return; this.#pending = null; const { x, c } = w; x.step.line = this.coach.speak(x.step.id) || x.step.line; this.emit('coach', { line: x.step.line, phase: x.step.phase, combo: c, step: x.step }); }
  #set(s) { this.state = s; this.emit('state', { state: s, progress: this.coach.plan ? this.coach.progress : null }); }
  #queue(s) {
    const t0 = this.now(), song = s.riff.source === 'song', q = this.player.queue(s.riff, { bpm: s.bpm, rounds: s.rounds, listenFirst: s.listenFirst, hidden: s.hidden || false, phrase: s.n % 4 === 3, tag: s.id }); this.steps.set(q.id, { step: s, id: q.id, sent: null }); if (this.steps.size > 40) this.steps.delete(this.steps.keys().next().value);
    q.ready.then(ok => { if (ok) { const ms = this.now() - t0; if (!song || this.#opened.has(s.riff.song.songId)) this.renderMs = clamp(this.renderMs * .6 + ms * .4, 300, 3000); if (song) this.#opened.add(s.riff.song.songId); } else if (this.state === 'playing' && !this.#ending) this.#waiting ??= { at: 0 }; });
  }
  #ending = false;
  /** Called a few times a second while training. The next riff is chosen as late as the music allows, so that it can follow from how this one is going. */
  tick() {
    if (this.#pending && this.player.songTime > this.#pending.by) this.#speak(); const w = this.#waiting; if (!w || this.state === 'paused' || this.#ending) return; const p = this.player, t = p.songTime, warn = clamp(3.2 / (.55 + (settings.v.noteSpeed || 5) * .17), 1.3, 3.2) + .15, songs = this.plan?.kind === 'song' && !this.#opened.size ? 3 : 0; if (w.at - t > warn + this.renderMs / 1000 + .5 + songs) return; this.#waiting = null;
    const x = [...this.steps.values()].at(-1), r = x ? this.#result(x) : null, enough = r && this.plan.kind !== 'echo' && r.notes >= Math.max(4, x.step.riff.notes.length * .3); if (enough) { x.sent = r; } let s = null; try { s = this.coach.next(enough ? { step: x.step.id, ...r, open: !x.closed } : null); } catch (e) { this.emit('error', e); } if (s) this.#queue(s); else { this.#ending = true; p.finish(); }
  }
  /** The play a note time belongs to. */
  #playAt(t) { for (let i = this.plays.length - 1; i >= 0; i--) { const p = this.plays[i]; if (t >= p.t - .004 && t < p.end - .001) return p; } return null; }
  #judged(note, hit) { const p = this.#playAt(note.t); if (!p) return; if (!p.times && this.#early?.id === p.id && Math.abs(this.#early.t - p.t) < .01) p.times = this.#early.times; const ts = p.times || (p.times = p.step.riff.notes.map(n => p.t + n.t * (p.scale / (p.step.riff.bars * p.step.riff.beatsPerBar * 60 / p.step.riff.bpm)))); for (let i = Math.max(0, bisect(ts, note.t - .004)); i < ts.length && ts[i] < note.t + .004; i++) if (Math.abs(ts[i] - note.t) < .004 && !p.ok[i]) { p.ok[i] = hit ? 1 : -1; p.n++; if (hit) p.hits++; } }
  #result(x) { let notes = 0, ok = 0, critNotes = 0, critOk = 0; const crit = new Set(x.step.riff.crit || []), k = x.step.riff.notes.length, tried = new Array(k).fill(0), missed = new Array(k).fill(0); for (const p of this.plays) if (p.id === x.id) for (let i = 0; i < p.count; i++) if (p.ok[i]) { notes++; const h = p.ok[i] > 0; tried[i]++; if (h) ok++; else missed[i]++; if (crit.has(i)) { critNotes++; if (h) critOk++; } } return { notes, ok, critNotes, critOk, tried, missed }; }
  /** A step is over: what the coach has not heard about it yet is handed in, the screen gets the whole of it. */
  #close(x) { if (x.closed) return; x.closed = true; const r = this.#result(x), s = x.sent; if (!r.notes) { if (this.#pending?.before === x) this.#speak(); return; } this.coach.late(x.step.id, s ? { notes: r.notes - s.notes, ok: r.ok - s.ok, critNotes: r.critNotes - s.critNotes, critOk: r.critOk - s.critOk, tried: r.tried.map((v, i) => v - s.tried[i]), missed: r.missed.map((v, i) => v - s.missed[i]) } : r, !s); if (this.coach.struck && !this.#ending && this.state === 'playing') { this.#waiting = null; this.#pending = null; this.#ending = true; this.player.finish(); this.emit('coach', { line: this.coach.parting() || 'Good run.', phase: 'over', combo: null, step: x.step }); } else if (this.#pending?.before === x) this.#speak(); this.emit('result', { step: x.step, ...r, percent: r.ok / r.notes * 100, progress: this.coach.progress }); }
  #over() { if (this.state === 'idle' || this.state === 'over') return; for (const x of this.steps.values()) this.#close(x); this.#stopTimer(); const lazy = this.memory.lazy; this.memory.lazy = false; this.summary = this.coach.finish(); this.memory.lazy = lazy; this.#set('over'); this.emit('summary', this.summary); this.#dirty(); }
  #stopTimer() { this.timers.clearInterval(this.#timer); this.#timer = 0; this.#waiting = null; this.#pending = null; this.#ending = false; }
  /** Ends the session on the next bar line with a last chord; 'summary' follows. */
  finish() { if (this.state === 'paused') { this.stop(); return; } if (this.state !== 'playing' && this.state !== 'preparing') return; if (!this.plays.length) return this.stop(); this.#waiting = null; this.#ending = true; this.player.finish(); }
  /** Ends it now. The summary still comes, unless quiet. */
  stop({ quiet = false } = {}) { this.#run++; if (this.state === 'idle') return; const was = this.state; if (was !== 'over' && !quiet && this.plays.some(p => p.n)) this.#over(); this.#stopTimer(); this.player?.stop?.(); this.plays = []; this.steps.clear(); this.current = null; if (this.state !== 'over' || quiet) this.#set('idle'); }
  pause() { this.player?.pause(); }
  resume(o) { return this.player?.resume(o); }
  /** The player's own wishes, any time: 'easier' | 'harder' | 'skip' (something else please) | 'again'. Takes effect with the next riff that is not on the highway yet. */
  wish(what) {
    if (this.state !== 'playing' && this.state !== 'paused' || this.#ending) return; const p = this.player, t = p.songTime; p.clearQueue?.(); const placed = this.plays.at(-1), heard = this.plays.filter(q => q.t <= t + .02).at(-1) || this.plays[0]; if (!placed) return;   // what the highway already shows is played, judged and spoken about like any other riff
    let past = false; for (const id of [...this.steps.keys()]) { if (past) this.steps.delete(id); if (id === placed.id) past = true; } this.coach.wish(what, this.steps.get(placed.id)?.step.id, heard.step.id); this.#waiting ??= { at: this.plays.filter(q => q.id === placed.id).at(-1).end };
  }
  get progress() { return this.coach.progress; }
  dispose() { this.stop({ quiet: true }); this.timers.clearInterval(this.#idle); this.stopCapture(); this.save(); for (const f of this.#offs) f?.(); this.player?.dispose?.(); this.clear(); }
}
