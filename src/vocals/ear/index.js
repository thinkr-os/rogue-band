import makeWorker from './ear.worker.js?worker';
import tapSource from './tap.worklet.js?worklet';
import { addWorklet } from '../../core/blob.js';
import { Emitter } from '../../core/events.js';
import { chirps } from './dsp/roundtrip.js';
import { Advice } from './dsp/advice.js';
import { bestMic, cleanName, constraints, kindOf, listMics, outputName, rankOf, reason, splitId, STATES } from './devices.js';
export { bestMic, kindOf, rankMics, rankOf, usable } from './devices.js';
const SLOTS = 4, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
/** Until it is measured: what a microphone buffer and the browser's own usually take together, ms. */
const ASSUMED = 25;

/**
 * Microphones to voice frames, for up to four singers at once. The page only passes messages: sampling runs on the audio thread, listening in a worker.
 * Nothing is recorded, stored or sent anywhere; pitch, loudness and timing are all that leaves the worker.
 *
 * Events: 'frame' {t, player, midi, clarity, level, onset, onsetAt, voiced}   t = performance.now() ms when that sound was at the microphone
 *         'shout' {t, player}   once per clear loud shout        'bleed' {player, …bleed[player]}   when the advice changes
 *         'state' {player, code, text, name, …}                  'error' Error with .code and a message for the player
 *         'mics'  {mics, added, better}   devices came or went. better = null | {deviceId, label, name, kind, players}: a microphone that just arrived and suits these singers better.
 *                 Nothing is switched by itself, least of all in a song: offer it, and open({player, deviceId}) on a yes.
 */
export class Ear extends Emitter {
  /** By player: {code, text, name, label, deviceId, kind, side, picked, missing, how, offsetMs, output}. how = 'measured' | 'heard' | 'assumed': where the latency comes from.
   *  picked = 'chosen' (this call named it) | 'remembered' (named earlier) | 'best' (nobody chose; do not store it as a choice). missing = name of the chosen microphone that is not there. */ state = {};
  /** By player: loudness 0..1, about 125 times a second. */ level = {};
  /** By player: how much of the speakers the microphone hears. {db, leftDb (after cancelling), under (dB the music is below the voice), advice: 'ok'|'lower'|'headphones', singer: 0..1 gain for the recording's own voice} */ bleed = {};
  /** By player: the newest frame. */ last = {};
  #audio; #settings; #media; #ctx = null; #tap = null; #worker = null; #devices = new Map(); #singers = new Map(); #poll = 0; #booting = null; #cal = new Map(); #opening = new Map(); #here = null; #out = '';
  constructor({ audio, settings, media = globalThis.navigator?.mediaDevices } = {}) {
    super(); this.#audio = audio; this.#settings = settings; this.#media = media; media?.addEventListener?.('devicechange', () => { this.#recover(); this.#changed(); });
  }
  /** Best first: [{deviceId, name, label, kind, loopback, virtual, channels, isDefault, known, sides:[{deviceId, name}]}]. Names, and with them the order, are known once the player has allowed a microphone. */
  mics() { return listMics(this.#media); }

  /** Call from a click or key press the first time: the browser asks the player. deviceId from mics(). Without one: the microphone this player chose last, else the best one there is
   *  (a real voice microphone before headsets, webcams and sound cards, whatever Windows calls its default; never a loopback or a virtual one). */
  async open({ player = 0, deviceId } = {}) {
    if (!this.#media?.getUserMedia) throw this.#fail(player, 'missing'); const token = {}; this.#opening.set(player, token);
    this.#set(player, 'asking', {}); let dev, first = null, side = null, picked = 'chosen', missing = '', name; const mine = () => this.#opening.get(player) === token;
    try {
      await this.#boot(); let id = deviceId;
      if (!id) {
        // names come with the permission: take what the browser offers, read the names, and only then decide
        let list = await this.mics(); if (!list.some(m => m.known)) { first = await this.#device('default'); list = await this.mics(); } if (!mine()) { if (first) this.#idle(first); return null; }
        const c = this.#choose(player, list); if (!c) throw Object.assign(new Error('only loopbacks'), { name: 'NotFoundError' }); id = c.id; picked = c.picked; missing = c.missing; name = c.name;
      }
      ({ deviceId: id, side } = splitId(id)); dev = first && (first.id === id || first.asked === id) ? first : await this.#device(id);
    } catch (e) { if (first) this.#idle(first); if (!mine()) return null; this.#drop(player); throw this.#fail(player, reason(e), e, name); }
    if (first && first !== dev) this.#idle(first); if (!mine()) { this.#idle(dev); return null; } // closed or opened again meanwhile
    this.#out = await outputName(this.#media, this.#sink()); if (!mine()) { this.#idle(dev); return null; }
    this.#drop(player, dev); this.#singers.set(player, { player, dev, side, picked, missing, how: 'assumed', offsetMs: ASSUMED, monitor: null }); dev.users.add(player); this.level[player] = 0; this.last[player] = null; this.bleed[player] = { db: -99, leftDb: -99, under: 99, advice: 'ok', singer: 1 };
    const tuned = this.#recall(this.#singers.get(player)); this.#worker.postMessage({ t: 'open', player, slot: dev.slot, side, delay: tuned?.delay }); this.#layout();
    // what was only the best at hand must not outlive the day a better one is plugged in, also when a screen hands the same id back
    const st = this.#store(), old = st.players?.[player]; if (picked !== 'best' || !old?.chosen) { st.players = { ...st.players, [player]: { label: dev.label, side, chosen: picked === 'remembered' || (picked === 'chosen' && (old?.label !== dev.label || !!old.chosen)) } }; this.#save(st); }
    if (!this.#here) this.#here = new Set((await this.mics()).map(m => m.deviceId)); if (!mine() || !this.#singers.has(player)) return null; return this.#set(player, dev.track.muted ? 'muted' : 'listening', {});
  }
  /** Lets go of the microphone; the browser's recording sign goes out with the last one. Without a player: all of them. */
  close(player) { if (player === undefined) { for (const p of new Set([...this.#singers.keys(), ...this.#opening.keys()])) this.close(p); return; } this.#opening.delete(player); const had = this.#singers.has(player) || this.state[player]; this.#drop(player); if (had) this.#set(player, 'closed', {}); this.level[player] = 0; this.last[player] = null; }

  /**
   * Two seconds: the room alone, then four chirps from the speakers. Measures how late this microphone is and how loud its silence is, and remembers it by device name.
   * With headphones the microphone cannot hear the chirps; then the usual delay is assumed and `how` says so.
   * @returns {Promise<{offsetMs:number, noise:number, how:'measured'|'assumed', noiseDb:number, bleedDb:number}>} noise = 0..1 on the scale of level: below .3 is a quiet room
   */
  async calibrate(player = 0) {
    const s = this.#singers.get(player); if (!s) throw this.#fail(player, 'closed'); if (this.#cal.has(player)) return this.#cal.get(player).promise; const x = chirps(), seconds = x.length / 48000 + .75; let done; const promise = new Promise((res, rej) => { done = { res, rej }; }); this.#cal.set(player, { promise, ...done });
    const buf = this.#ctx.createBuffer(1, x.length, 48000), src = this.#ctx.createBufferSource(), g = this.#ctx.createGain(); buf.copyToChannel(x, 0); g.gain.value = .3; src.buffer = buf; src.connect(g).connect(this.#audio.nodes.master); src.onended = () => g.disconnect(); this.#worker.postMessage({ t: 'cal', player, seconds }); src.start(this.#ctx.currentTime + .55);
    const guard = setTimeout(() => done.rej(Object.assign(new Error('The microphone stopped sending during the measurement. Try again.'), { code: 'silent' })), 6000);
    try {
      const m = await promise, heard = m.sure > 14, offsetMs = heard ? Math.round((m.delay / 16 - this.#audio.latencyMs) * 10) / 10 : s.offsetMs, out = { offsetMs, how: heard ? 'measured' : s.how, noise: clamp((m.noiseDb + 80) / 60), noiseDb: m.noiseDb, bleedDb: heard ? m.gainDb : -99 };
      if (heard) this.#tune(s, out, m.delay); else { const st = this.#store(), k = this.#pair(s.dev); if (st.tuned?.[k]) { st.tuned = { ...st.tuned, [k]: { ...st.tuned[k], noiseDb: m.noiseDb } }; this.#save(st); } } this.#set(player, this.state[player].code, {}); return out;
    } finally { clearTimeout(guard); this.#cal.delete(player); }
  }
  /** Hear yourself: 0 = off (default). Only for headphones: refused, with a reason, while the microphone hears the speakers. */
  monitor(player, gain = 0) {
    const s = this.#singers.get(player); if (!s) return false; if (s.monitor) { s.monitor.disconnect(); s.dev.source.disconnect(s.monitor); s.monitor = null; } if (!(gain > 0)) return true; if (this.bleed[player].advice !== 'ok') { this.emit('bleed', { player, ...this.bleed[player], reason: 'monitor' }); return false; }
    // straight to the output, not through the game's mix: the canceller would otherwise remove the singer's own voice
    s.monitor = this.#ctx.createGain(); s.monitor.gain.value = clamp(gain, 0, 1.5); s.dev.source.connect(s.monitor); s.monitor.connect(this.#ctx.destination); return true;
  }
  dispose() { this.close(); clearInterval(this.#poll); this.#worker?.terminate(); this.#tap?.port.postMessage({ stop: true }); this.#tap?.disconnect(); this.clear(); }

  // ---------- inside
  #store() { return this.#settings?.v?.micMemory || {}; }
  #save(v) { this.#settings?.set?.('micMemory', { ...v }); }
  #sink() { const id = this.#audio.ctx?.sinkId; return typeof id === 'string' ? id : ''; }
  /** What was measured holds for one microphone together with one loudspeaker or headphone. */
  #pair(dev) { return dev.label + ' → ' + this.#out; }
  /** The delay of this pair, or as a first guess what the same microphone had with another output. */
  #recall(s) { const T = this.#store().tuned || {}, t = T[this.#pair(s.dev)], near = t || Object.entries(T).filter(([k]) => k.startsWith(s.dev.label + ' → ')).sort((a, b) => b[1].at - a[1].at)[0]?.[1]; s.how = t ? t.how : 'assumed'; s.offsetMs = near ? near.offsetMs : ASSUMED; s.seen = 0; s.was = undefined; return t; }
  #choose(player, list) {
    const old = this.#store().players?.[player], m = old?.chosen && list.find(m => m.known && m.label === old.label); if (m) return { id: m.deviceId + (old.side === 0 || old.side === 1 ? m.sides[old.side] ? '#' + old.side : '' : ''), picked: 'remembered', missing: '', name: m.name };
    const b = bestMic(list, [...this.#singers.values()].filter(s => s.player !== player && !s.dev.gone).map(s => s.dev.id)); return b && { id: b.deviceId, picked: 'best', missing: old?.chosen ? cleanName(old.label) : '', name: b.name };
  }
  /** Something was plugged in or pulled out, or Windows moved the sound to another output. */
  async #changed() {
    const list = await this.mics(), was = this.#here, out = await outputName(this.#media, this.#sink()); this.#here = new Set(list.map(m => m.deviceId)); const added = was ? list.filter(m => !was.has(m.deviceId)) : []; let better = null;
    for (const m of added) { const players = [...this.#singers.values()].filter(s => !s.dev.gone && m.label !== s.dev.label && (s.missing === m.name || ((m.kind === 'voice' || m.kind === 'interface') && rankOf(m) < rankOf({ kind: s.dev.kind })))).map(s => s.player); if (players.length) { better = { deviceId: m.deviceId, label: m.label, name: m.name, kind: m.kind, players }; break; } }
    this.emit('mics', { mics: list, added, better }); this.#moved(out);
  }
  /** The sound comes out somewhere else: another delay, another echo. */
  async #moved(name) {
    const out = name ?? await outputName(this.#media, this.#sink()); if (!out || out === this.#out) return; this.#out = out;
    for (const s of this.#singers.values()) { const t = this.#recall(s); this.#worker?.postMessage({ t: 'path', player: s.player, delay: t?.delay }); this.#set(s.player, this.state[s.player].code, {}); }
  }
  #tune(s, { offsetMs, how, noiseDb }, delay) { s.offsetMs = offsetMs; s.how = how; const st = this.#store(), k = this.#pair(s.dev), old = st.tuned?.[k]; st.tuned = { ...st.tuned, [k]: { offsetMs, how, noiseDb: noiseDb ?? old?.noiseDb, delay, at: Date.now() } }; this.#save(st); }
  #boot() { return this.#booting ??= (async () => {
    await this.#audio.init(); const ctx = this.#ctx = this.#audio.ctx; ctx.addEventListener?.('sinkchange', () => this.#moved()); await addWorklet(ctx, tapSource); this.#worker = makeWorker(); this.#worker.onmessage = (e) => this.#hear(e.data); this.#worker.onerror = () => { for (const p of this.#singers.keys()) this.#fail(p, 'error', 'the listener stopped'); };
    const tap = this.#tap = new AudioWorkletNode(ctx, 'gv-ear-tap', { numberOfInputs: 1 + SLOTS, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'max', channelInterpretation: 'discrete' }), c = new MessageChannel(); this.#worker.postMessage({ t: 'port', port: c.port1 }, [c.port1]); tap.port.postMessage({ port: c.port2 }, [c.port2]);
    this.#audio.nodes.limiter.connect(tap, 0, 0); tap.connect(ctx.destination); // its output is silence; a node nobody listens to would not run
  })().catch(e => { this.#booting = null; throw e; }); }
  #layout() { let n = 0; for (const d of this.#devices.values()) n = Math.max(n, d.slot + 1); this.#tap?.port.postMessage({ mics: this.#singers.size ? n : 0 }); }
  /** One stream per device, shared by its singers. */
  async #device(id) {
    for (const d of this.#devices.values()) if (d.id === id || d.asked === id) return d; if (this.#devices.size >= SLOTS) throw Object.assign(new Error('four microphones are the limit'), { name: 'LimitError' });
    const stream = await this.#media.getUserMedia(constraints(id)), track = stream.getAudioTracks()[0], got = track.getSettings?.() || {}, real = got.deviceId || id; for (const d of this.#devices.values()) if (d.id === real) { stream.getTracks().forEach(t => t.stop()); return d; }
    const used = new Set([...this.#devices.values()].map(d => d.slot)); let slot = 0; while (used.has(slot)) slot++; const source = this.#ctx.createMediaStreamSource(stream), d = { id: real, asked: id, stream, track, slot, source, label: track.label || real, kind: kindOf(track.label), users: new Set(), processed: [got.echoCancellation && 'echo cancellation', got.noiseSuppression && 'noise suppression', got.autoGainControl && 'automatic volume'].filter(Boolean) };
    source.connect(this.#tap, 0, 1 + slot); this.#devices.set(real, d); track.onended = () => this.#lost(d); track.onmute = () => { for (const p of d.users) this.#set(p, 'muted', {}); }; track.onunmute = () => { for (const p of d.users) this.#set(p, 'listening', {}); }; return d;
  }
  #release(d) { this.#devices.delete(d.id); d.track.onended = d.track.onmute = d.track.onunmute = null; try { d.source.disconnect(); } catch { } d.stream.getTracks().forEach(t => t.stop()); }
  #idle(d) { if (!d.users.size && this.#devices.get(d.id) === d) { this.#release(d); this.#layout(); } }
  #drop(player, keep = null) { const s = this.#singers.get(player); if (!s) return; s.monitor?.disconnect(); this.#singers.delete(player); this.#worker?.postMessage({ t: 'close', player }); this.#cal.get(player)?.rej(Object.assign(new Error('The microphone was closed.'), { code: 'closed' })); s.dev.users.delete(player); if (s.dev !== keep) this.#idle(s.dev); this.#layout(); }
  /** Unplugged. The singers keep their place and the same microphone takes over again when it is back. */
  #lost(d) { this.#release(d); d.gone = true; for (const p of d.users) { this.level[p] = 0; if (this.last[p]) this.last[p] = { ...this.last[p], voiced: false, level: 0 }; this.#set(p, 'unplugged', {}); } this.#poll ||= setInterval(() => this.#recover(), 1500); }
  #recovering = false;
  async #recover() {
    const lost = [...new Set([...this.#singers.values()].map(s => s.dev).filter(d => d.gone))]; if (!lost.length) { clearInterval(this.#poll); this.#poll = 0; return; } if (this.#recovering) return; this.#recovering = true;
    try { const list = await this.mics(); for (const old of lost) { const m = list.find(m => m.deviceId === old.id) || list.find(m => m.label && m.label === old.label); if (!m) continue; let dev; try { dev = await this.#device(m.deviceId); } catch { continue; } if (dev.label !== old.label) { this.#idle(dev); continue; } for (const s of this.#singers.values()) if (s.dev === old) { s.dev = dev; s.monitor = null; dev.users.add(s.player); this.#worker.postMessage({ t: 'open', player: s.player, slot: dev.slot, side: s.side, delay: this.#recall(s)?.delay }); this.#set(s.player, 'listening', { back: true }); } if (!dev.users.size) this.#idle(dev); this.#layout(); } } finally { this.#recovering = false; }
  }
  #set(player, code, more) { const s = this.#singers.get(player), d = s?.dev, name = more.name || (d ? cleanName(d.label) : 'The microphone'), st = this.state[player] = { player, code, text: STATES[code === 'listening' && d?.kind === 'loopback' ? 'loopback' : code](name, more.detail), name, label: d?.label || '', deviceId: d?.id || '', kind: d?.kind || '', side: s?.side ?? null, picked: s?.picked || '', missing: s?.missing || '', output: this.#out, how: s?.how || 'assumed', offsetMs: s?.offsetMs ?? ASSUMED, processed: d?.processed || [], ...more }; this.emit('state', st); return st; }
  #fail(player, code, e, name) { const st = this.#set(player, code, { detail: String(e?.message || e || ''), ...(name ? { name } : {}) }), err = Object.assign(new Error(st.text), { code, player, cause: e }); this.emit('error', err); return err; }
  #hear(m) {
    if (m.t === 'v') {
      for (const v of m.v) {
        const s = this.#singers.get(v.player); if (!s || s.dev.gone) continue; const t = v.t - performance.timeOrigin - s.offsetMs, f = { t, player: v.player, midi: v.midi, clarity: v.clarity, level: v.level, onset: v.onset, onsetAt: v.onset ? t - LATE - v.ago * 1000 : 0, voiced: v.voiced }; this.level[v.player] = v.level; this.last[v.player] = f; this.emit('frame', f); if (v.shout) this.emit('shout', { t, player: v.player });
      }
    } else if (m.t === 'mute') { const s = this.#singers.get(m.player); if (s && !s.dev.gone) this.#set(m.player, m.on ? 'silent' : 'listening', {}); }
    else if (m.t === 'cal') this.#cal.get(m.player)?.res(m);
    else if (m.t === 'room') this.#room(m);
  }
  #room(m) {
    const s = this.#singers.get(m.player), b = this.bleed[m.player]; if (!s || !b) return; b.busyMs = m.busy; if (!m.playing) return; b.db = m.bleedDb; b.leftDb = m.leftDb; const changed = (s.advice ??= new Advice()).step({ voice: m.voiceDb, bleed: m.bleedDb, rest: m.leftDb }); b.under = s.advice.under;
    if (changed) { b.advice = s.advice.now; b.singer = b.advice === 'ok' ? 1 : b.advice === 'lower' ? .5 : .3; this.emit('bleed', { player: m.player, ...b }); }
    // music that comes back through the air tells the delay without a calibration; one that was measured gives way only to a change that lasts
    if (m.found && m.sure > 9 && m.same >= 3 && !this.#cal.has(m.player)) { const now = m.delay / 16 - this.#audio.latencyMs; s.seen = Math.abs(now - (s.was ?? 1e9)) < 3 ? (s.seen || 0) + 1 : 0; s.was = now; if (s.seen >= (s.how === 'measured' ? 8 : 2) && now > -20 && now < 700 && (s.how === 'assumed' || Math.abs(now - s.offsetMs) > 8)) { this.#tune(s, { offsetMs: Math.round(now * 10) / 10, how: 'heard' }, m.delay); this.#set(m.player, this.state[m.player].code, {}); } }
  }
}
/** A syllable is recognised this long after the time stamp of the sound that started it. Measured in test/ear-eval.mjs. */
const LATE = 25;
/** @returns {Ear} */
export const createEar = (o) => new Ear(o);
