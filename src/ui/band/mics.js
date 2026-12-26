import { Emitter } from '../../core/events.js';
import { absent, explain, problem, realMics, micName } from './words.js';
import { earPick, isGood, isPoor, muteSays, pick } from './gear.js';
/**
 * The microphones as the screens see them: one shared session around app.ear (createEar from src/vocals/ear), so moving between singing screens never
 * restarts a microphone, and leaving the last one always lets go of all of them.
 *   seats   Map player → Seat. A Seat is one open microphone, or one input of an interface ('id#1' is its right one). Player numbers are the ones the ear and the game use (0..3)
 *   events  change(seat|null) · mics(list) · frame(voiceFrame)
 * Nothing in here touches sound: only the ear's numbers (pitch, clarity, level) arrive, and none of them is kept longer than a second.
 */
const RIGS = new WeakMap(), LINGER = 900, GONE = 2500, whole = (id) => id.replace(/#[01]$/, ''), safe = (f) => { try { return f(); } catch (e) { console.warn('band ui:', e); } };
export const micsOf = (ctx) => { const app = ctx.app || ctx; let r = RIGS.get(app); if (!r) RIGS.set(app, r = new MicRig(app)); return r; };

/** What one microphone hears right now. phase: 'off' | 'asking' (Chrome's prompt is open) | 'starting' | 'on'. problem: null | {id, title, text[], fix[]} */
export class Seat {
  phase = 'off'; problem = null; deviceId = ''; label = ''; level = 0; peak = 0; midi = 0; clarity = 0; voiced = false; at = 0; run = 0; since = 0; sung = 0; /** label of a microphone that opens here by itself as soon as it is plugged in */ awaits = ''; heardAt = 0;
  constructor(player) { this.player = player; }
  get running() { return this.phase === 'on'; }
  get live() { return this.phase !== 'off'; }
  get name() { return this.label ? micName(this.label) : 'Microphone'; }
  /** One voice frame. `sung` counts up while there is a voice and drains twice as fast, so a cough never claims a place and a breath does not lose one. */
  hear(f, now) {
    // by the clock of the sound, not of its arrival: a busy page gets its frames in handfuls
    const t = Number.isFinite(f.t) ? f.t : now, dt = this.at ? Math.max(0, Math.min(.1, (t - this.heardAt) / 1000)) : .01, v = Math.max(0, Math.min(1, f.level || 0)); this.at = now; this.heardAt = t; this.level = v > this.level ? v : this.level + (v - this.level) * Math.min(1, dt * 12); this.peak = Math.max(this.peak - dt * .6, v);
    this.voiced = !!f.voiced; this.clarity = f.clarity || 0; if (f.voiced && f.midi > 0) this.midi = f.midi; this.sung = Math.max(0, Math.min(1.5, this.sung + (f.voiced && this.clarity > .45 ? dt : -dt * 2)));
  }
}

export class MicRig extends Emitter {
  seats = new Map(); mics = []; allowed = null; /** switched off by hand: only the player, or the next song, switches it on again */ shut = false; #better = null; #no = new Set(); #held = new Set(); #timer = 0; #bound = null; #offs = []; #tick = 0;
  constructor(app) { super(); this.app = app; this.S = app.settings; }
  get ear() { return this.app.ear || null; }
  get open_() { return [...this.seats.values()].filter(s => s.live); }
  /** True while a microphone is held, or about to be: whenever the sign must hang. */
  get live() { return this.open_.length > 0; }
  get running() { return this.open_.some(s => s.running); }
  /** The first thing that is wrong, for screens with room for one message. */
  get problem() { for (const s of this.seats.values()) if (s.problem) return s.problem; return null; }
  seat(player = 0) { let s = this.seats.get(player); if (!s) this.seats.set(player, s = new Seat(player)); return s; }
  #set(s, phase, p = s.problem) { if (s.phase === phase && s.problem === p) return; s.phase = phase; s.problem = p; this.emit('change', s); }

  #bind() {
    const e = this.ear; if (!e || this.#bound === e) return; this.#offs.splice(0).forEach(f => f?.()); this.#bound = e; const add = (f) => this.#offs.push(f);
    add(e.on?.('frame', f => this.#frame(f))); add(e.on?.('error', x => { for (const s of this.#whose(x)) this.#fail(s, x); })); add(e.on?.('state', x => this.#state(x))); add(e.on?.('mics', x => { if (x?.better) this.#better = x.better; this.refresh(); }));   // the ear watches the plugs; a second listener here would act before it has said what the new one is worth
  }
  #whose(x) { const s = Number.isInteger(x?.player) ? this.seats.get(x.player) : null; return s ? [s] : this.open_; }
  #frame(f) { const s = this.seats.get(f.player ?? 0); if (!s || !s.live) return; const now = performance.now(); s.hear(f, now); if (s.phase !== 'on' || s.problem?.id === 'lost') { s.since = now; this.#set(s, 'on', null); } this.emit('frame', f); }
  /** What the ear knows and frames do not show: switched off, silent, unplugged, back again. */
  #state({ player, code }) { const s = this.seats.get(player); if (!s) return; if (['unplugged', 'silent', 'muted'].includes(code)) { if (s.live) this.#fail(s, { code }); } else if (code === 'listening') { if (s.live && s.problem?.live) this.#set(s, s.at ? 'on' : 'starting', null); } else if (code === 'closed' && s.live && s.phase === 'on') this.#set(s, 'off'); }
  #fail(s, e) { if (e?.code === 'closed') return; let p = explain(e?.error || e); const where = p.live && muteSays(s.label); if (where) p = { ...p, text: [where, 'Then I carry on by myself.'] }; this.#set(s, p.id === 'lost' && s.live ? 'starting' : p.live ? s.phase : 'off', p); }

  async permission() { try { const p = await navigator.permissions.query({ name: 'microphone' }); return p.state; } catch { return this.allowed ? 'granted' : 'prompt'; } }
  /** Microphones by name. Chrome gives the names away only once one of them has been allowed. */
  async refresh() { let l = []; try { l = realMics(await this.ear?.mics?.()); } catch { } this.mics = l; if (l.some(m => m.label)) this.allowed = true; this.emit('mics', l); for (const s of this.seats.values()) if (s.awaits && !s.live && !this.shut && this.#held.size && this.find(s.awaits)) this.open(s.player, { label: s.awaits }); return l; }
  /** The microphone to look for first: the one chosen by hand, unless that was a stopgap and the real one is back. */
  get want() { const by = this.S.get('micDevice') || '', used = this.S.get('micUsed') || ''; return by && !(used && isPoor({ label: by }) && this.find(used)) ? by : used; }
  /** The name of the microphone everybody waits for, or ''. */
  get missed() { for (const s of this.seats.values()) if (s.awaits && !s.live) return micName(s.awaits); return ''; }
  /** Somebody sang into this one. Only a real microphone is worth asking for tomorrow. */
  used(label) { if (label && isGood({ label }) && this.S.get('micUsed') !== label) this.S.set('micUsed', label); }
  /** Picked by hand, from a list. */
  choose(label) { this.S.set('micDevice', label); if (isPoor({ label }) && this.find(this.S.get('micUsed'))) this.S.set('micUsed', ''); }
  /** A microphone that was plugged in while this singer uses a lesser one: {deviceId, label, name}, or null. Only ever offered. */
  offer(player = 0) { const b = this.#better, s = this.seats.get(player); return b && s?.live && b.players?.includes(player) && !this.#no.has(b.label) && s.label !== b.label && this.find(b.label) && !this.open_.some(x => x.label === b.label) ? { ...b, name: micName(b.label) } : null; }
  /** "No, thank you." Not asked again until the page is loaded anew. */
  decline(label) { this.#no.add(label); }
  declined(label) { return this.#no.has(label); }
  /** Has the delay of this singer's microphone, with the loudspeakers of today, ever been measured? Until then the ear assumes the usual one. */
  timed(player = 0) { const s = this.seat(player), how = s.live && s.running ? this.ear?.state?.[player]?.how : ''; if (how) return how !== 'assumed'; const label = s.label || this.want; return !!label && (this.check(label)?.offsetMs != null || Object.keys(this.S.get('micMemory')?.tuned || {}).some(k => k.startsWith(label + ' → '))); }
  /** Worth two seconds of beeps without being asked: a new microphone, or a known one whose sound comes out somewhere else today. Not one that could not hear the beeps last time. */
  untried(player = 0) { const c = this.check(this.seat(player).label); return !c || (c.offsetMs != null && !this.timed(player)); }
  #busy(player) { return this.open_.filter(s => s.player !== player).map(s => whole(s.deviceId)); }
  find(label) { return label ? this.mics.find(m => m.label === label) || this.mics.find(m => m.name === micName(label)) || null : null; }

  /** Open one for a player. Best from a click, because Chrome may ask. Resolves true once it hears something, even silence. */
  async open(player = 0, { deviceId, label } = {}) {
    clearTimeout(this.#timer); const e = this.ear, s = this.seat(player); if (!e) { this.#set(s, 'off', problem(globalThis.navigator?.mediaDevices ? 'ear' : 'unsupported')); return false; }
    this.shut = false; this.#bind(); const run = ++s.run; Object.assign(s, { level: 0, peak: 0, midi: 0, voiced: false, at: 0, sung: 0, since: performance.now(), awaits: '' }); this.#set(s, 'starting', null);
    this.permission().then(p => { if (run === s.run && s.phase === 'starting' && !s.at && p === 'prompt') this.#set(s, 'asking', null); });
    try {
      if (!this.mics.length || !this.mics[0].label) await this.refresh(); if (run !== s.run) return false; const want = label || (!deviceId ? this.want : ''), side = /#[01]$/.exec(deviceId || '')?.[0] || '', choice = () => pick(this.mics, { want, busy: this.#busy(player) }), gone = (name) => { s.awaits = want; this.#set(s, 'off', absent(name)); return false; }; let m = deviceId ? this.mics.find(x => x.deviceId === whole(deviceId)) : null;
      // The same microphone on another USB port, or after a restart of a page opened from disk, has a new id and its old name.
      if (deviceId && !m && label) { m = this.find(label); deviceId = m ? m.deviceId + side : undefined; } if (!deviceId) { const c = choice(); if (c.absent) return gone(c.absent); m = c.mic || null; }
      // The ear takes a named microphone for the player's own choice and keeps it. What nobody chose stays unnamed, as long as the ear would come to the same one by itself.
      const id = deviceId || m?.deviceId || undefined, free = !id || ((m?.label || label) !== this.S.get('micDevice') && earPick(this.mics, { busy: this.#busy(player), memory: this.S.get('micMemory'), player }) === id);
      let got = await e.open(free ? { player } : { player, deviceId: id }); if (got && free && id && run === s.run && got.deviceId && got.deviceId !== whole(id)) got = await e.open({ player, deviceId: id }); if (got === null) return false; if (run !== s.run) { safe(() => e.close?.(player)); return false; }
      await this.refresh(); if (run !== s.run) return false;
      // Before the first yes the browser gives no names, and what it opened may be the camera's ear or the wrong socket.
      if (!deviceId && !m) { const c = choice(), have = typeof got === 'object' && got ? got.deviceId : ''; if (c.absent) { safe(() => e.close?.(player)); return gone(c.absent); } if (c.mic && have && c.mic.deviceId !== have) return this.open(player, { deviceId: c.mic.deviceId, label: c.mic.label }); m = c.mic || null; }
      const is = (typeof got === 'object' && got) || {}, dev = m || this.mics.find(x => x.deviceId === is.deviceId) || this.mics[0]; s.deviceId = (is.deviceId || dev?.deviceId || whole(deviceId || '')) + side; s.label = is.label || dev?.label || label || '';
      if (s.phase === 'asking') this.#set(s, 'starting', null); else this.emit('change', s); this.#tick ||= setInterval(() => this.#watch(), 400); return await this.#first(s, run);
    } catch (err) { if (run === s.run) { safe(() => e.close?.(player)); this.#set(s, 'off', explain(err)); } return false; }
  }
  #first(s, run) { return new Promise(res => { const ok = () => run !== s.run || s.running || s.phase === 'off'; if (ok()) return res(s.running); const off = this.on('change', () => { if (ok()) { off(); res(s.running); } }); setTimeout(() => { off(); if (run === s.run && !s.running && !s.problem) this.#set(s, s.phase, problem('ear')); res(s.running); }, 12000); }); }
  /** Open unless this player already has that very microphone. */
  ensure(player = 0, o = {}) { const s = this.seat(player), same = (!o.deviceId || o.deviceId === s.deviceId) && (!o.label || micName(o.label) === s.name); if (s.live && !s.problem && same) { clearTimeout(this.#timer); return Promise.resolve(s.running); } return this.open(player, o); }
  close(player) { const L = player === undefined ? [...this.seats.values()] : [this.seat(player)]; for (const s of L) { s.run++; s.awaits = ''; if (s.phase === 'off' && !s.problem) continue; safe(() => this.ear?.close?.(s.player)); s.level = s.peak = s.sung = 0; s.voiced = false; this.#set(s, 'off', null); } if (!this.live) { clearInterval(this.#tick); this.#tick = 0; } }
  /** Off, because somebody said so. */
  mute() { this.shut = true; this.close(); this.emit('change', null); }
  /** Screens and songs say when they need microphones; when nobody does they are switched off. */
  hold(who) { clearTimeout(this.#timer); this.#held.add(who); }
  drop(who) { this.#held.delete(who); clearTimeout(this.#timer); if (!this.#held.size) this.#timer = setTimeout(() => { if (!this.#held.size) this.close(); }, LINGER); }
  /** Give every singer of a line-up their own microphone, under their own player number, and close all others. players: [{seat, part, device, label}] */
  async cast(players) {
    const L = players.map((p, i) => ({ ...p, seat: p.seat ?? i })).filter(p => p.part === 'vocals' || p.track === 'vocals'), keep = new Set(), id = (p) => p.device || this.find(p.label)?.deviceId || ''; for (const p of L) { this.used(p.label); const s = this.seats.get(p.seat); if (s?.live && !s.problem && (!id(p) || s.deviceId === id(p))) keep.add(p.seat); }
    for (const s of [...this.seats.values()]) if (s.live && !keep.has(s.player)) this.close(s.player); return Promise.all(L.map(p => keep.has(p.seat) || this.open(p.seat, { deviceId: p.device || undefined, label: p.label })));
  }
  /** An ear that stopped talking without saying why. Not while the whole sound engine sleeps: then it has nothing to say. */
  #watch() { const now = performance.now(); if (this.app.audio?.ctx?.state === 'suspended') { for (const s of this.open_) s.at = now; return; } for (const s of this.open_) { if (s.phase !== 'on') continue; if (now - s.at > GONE) this.#set(s, 'on', problem('lost')); } }

  /** Until this singer has been silent for a moment: the end of a note is not the noise of the room. False when `on()` says it is over, or after six seconds of singing on true anyway. */
  async calm(player = 0, on = () => true) { const s = this.seat(player); for (let quiet = 0, n = 0; quiet < 6 && n < 60; n++) { await new Promise(r => setTimeout(r, 100)); if (!on()) return false; quiet = s.voiced ? 0 : quiet + 1; } return true; }
  /** The ear's own calibration, and what this page remembers about it. */
  async calibrate(player = 0) { const r = await this.ear.calibrate(player); return { offsetMs: Math.round(r?.offsetMs ?? 0), noise: r?.noise ?? 0, /** false: it did not hear the beeps, which is what headphones do */ heard: (r?.bleedDb ?? 0) > -90, known: r?.how !== 'assumed' }; }
  /** 0..1: how far the original singer should be turned down because these microphones hear the speakers. 1 = not at all. */
  duck(players) { let g = 1; for (const p of players) { const b = this.ear?.bleed?.[p]; if (b && this.seats.get(p)?.running) g = Math.min(g, b.singer ?? 1); } return g; }
  check(label) { return (this.S.get('micChecks') || {})[micName(label)] || null; }
  remember(label, c) { this.used(label); this.S.set('micChecks', { ...(this.S.get('micChecks') || {}), [micName(label)]: { ...c, at: Date.now() } }); }
}

/** The room without anybody singing, on the ear's scale: 0 = -80 dB, 1 = -20 dB. A quiet living room with a headset is about .2. */
export const gradeNoise = (n) => n < .35 ? 'good' : n < .55 ? 'some' : 'bad';
/** What the ear advises about speakers, as a grade. */
export const gradeBleed = (b) => ({ ok: 'good', lower: 'some', headphones: 'bad' })[b?.advice] || 'good';
