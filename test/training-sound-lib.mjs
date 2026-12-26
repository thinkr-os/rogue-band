// A player without a browser: the real player, the real worker code and the real audio-thread code on a simulated clock.
import { SR } from '../src/audio/dsp/constants.js';
import { LIMITER_DELAY } from '../src/audio/dsp/limiter.js';
import { Stage } from '../src/training/sound/dsp/stage.js';
import { RiffPlayer } from '../src/training/sound/player.js';
const wait = new Map(); let sent = [];
globalThis.onmessage = null; globalThis.postMessage = (m) => { const f = wait.get(m.n); wait.delete(m.n); f?.(m, sent); sent = []; };
await import('../src/training/sound/sound.worker.js'); const toWorker = (m) => globalThis.onmessage({ data: m }); toWorker({ op: 'port', port: { postMessage: (m) => sent.push(m) } });
let serial = 0;
/** @param {{latency?:number (s), slow?:number (times the measured render time), jitter?:number (s), decode?:Function}} o */
export class FakeHost {
  constructor({ latency = .032, slow = 1, jitter = 0, decode, silent = false } = {}) { this.silent = silent; this.lat = latency; this.slow = slow; this.jitter = jitter; this.decode = decode; this.f = 48000; this.s = new Stage(); this.ready = false; this.due = []; this.offs = 0; this.log = []; this.rendered = 0; this.renderMs = 0; }
  async open() { this.ready = true; }
  /** silent: buffers of the right size without the work, to simulate hours in seconds */
  #blank(job) { const n = Math.round(((job.bridge?.bars ?? job.riff.bars) * job.riff.beatsPerBar * 60 / job.bpm + (job.op === 'back' ? 2.1 : .3)) * SR), x = () => new Float32Array(n), v = { L: x(), R: x() }; this.rendered++; this.renderMs += 140; this.s.on({ t: 'buf', id: job.id, ...(job.op === 'back' ? v : { voices: [{ ...v, at: 0, regions: [] }] }) }); return { bytes: n * 8, end: n - 960, ms: 140, fx: job.op === 'lead' ? { delay: .3, fb: .2, echo: .1, verb: .1, time: 1 } : undefined }; }
  run(job) { if (this.silent) return Promise.resolve(this.#blank(job)); const n = ++serial, at = this.f; return new Promise((res, rej) => { wait.set(n, (m, bufs) => { if (m.ok) { this.rendered++; this.renderMs += m.ok.ms || 0; } this.due.push({ f: at + (m.ok?.ms || 0) * this.slow * SR / 1000, go: () => { for (const b of bufs) this.s.on(b); m.err ? rej(new Error(m.err)) : res(m.ok); } }); }); toWorker({ ...structuredClone(job), n }); }); }
  get busy() { return wait.size > 0; }
  post(m) { if (m.t === 'drop') { for (const id of m.ids) this.s.drop(id); return; } this.log.push(m); if (this.log.length > 500) this.log.shift(); this.s.on(structuredClone(m)); }
  get frame() { return this.f; } get latency() { return this.lat + LIMITER_DELAY / SR; } poll() { } now() { return this.f / SR * 1000; } heard(ms) { return ms / 1000 * SR - this.lat * SR - LIMITER_DELAY; }
  every(ms, fn) { this.tick = fn; return () => { this.tick = null; }; } close() { }
}
export const turn = () => new Promise(setImmediate);
/** Runs the clock for `sec` seconds and returns what came out: L, R, lead, shim. each(host) runs every 20 ms or so. */
export async function run(player, sec, { each, keep = true, audio = true } = {}) {
  const h = player.host, n = Math.ceil(sec * SR / 128) * 128, L = new Float32Array(keep ? n : 128), R = L.slice(), D = L.slice(), S = L.slice(), f0 = h.f;
  for (let i = 0; i < n; i += 128) {
    if (i % 896 === 0) { while (h.busy) await turn(); await turn(); if (h.due.length) { const now = h.due.filter(d => d.f <= h.f); if (now.length) { h.due = h.due.filter(d => d.f > h.f); for (const d of now) d.go(); await turn(); } } h.tick?.(); await each?.(h, (h.f - f0) / SR); if (h.f % 12800 < 896) h.s.prune(h.f); }
    if (audio) { const o = keep ? i : 0; h.s.process(h.f, L.subarray(o, o + 128), R.subarray(o, o + 128), D.subarray(o, o + 128), S.subarray(o, o + 128)); } h.f += 128;
  }
  return { L, R, D, S, f0 };
}
export const make = (o = {}) => { const host = o.host || new FakeHost(o); return new RiffPlayer({ audio: null, host, seed: o.seed ?? 5, getSong: o.getSong }); };
/** A pretend GameSession: plan(note, k) -> offset in seconds for a hit, null for a miss, or {hit, drop} to let go of a sustain early. */
export function fakeSession(player, plan) {
  const ev = {}, on = (n, f) => { (ev[n] ??= []).push(f); return () => { ev[n] = ev[n].filter(x => x !== f); }; }, emit = (n, d) => (ev[n] || []).forEach(f => f(d)), s = { on, extended: 0, extend() { s.extended++; }, k: 0, todo: [], log: [], step() { const t = player.songTime, notes = player.chart.notes; while (s.k < notes.length && notes[s.k].t < t + .2) { const n = notes[s.k], r = plan(n, s.k), o = r && typeof r === 'object' ? r : { hit: r }; s.k++; s.todo.push(o.hit === null ? { at: n.t + .085, e: 'miss', d: { note: n } } : { at: n.t + o.hit, e: 'hit', d: { note: n, offsetMs: o.hit * 1000 } }); if (o.drop) s.todo.push({ at: n.t + o.drop, e: 'sustainEnd', d: { note: n, complete: false } }); } s.todo = s.todo.filter(x => { if (x.at > t) return true; emit(x.e, x.d); s.log.push({ ...x, t }); return false; }); } }; return s;
}
export { onset } from './training-sound-lib-onset.mjs';
