// Every microphone's signal ends here: samples in, voice frames out, nothing kept.
import { Listener } from './dsp/listener.js';
import { Decimator } from './dsp/decimate.js';
import { Crosstalk } from './dsp/crosstalk.js';
import { roundTrip } from './dsp/roundtrip.js';
import { Channels } from './dsp/channels.js';
import { HOP, HOP48, dB } from './dsp/constants.js';
const singers = new Map(), cross = new Crosstalk(), dl = new Decimator(), dr = new Decimator(), M = new Float32Array(HOP), S = new Float32Array(HOP); let port = null, off = NaN, late = 0, count = 0, busy = 0;
function block({ f, b, c, mics }) {
  const now = performance.timeOrigin + performance.now(), t0 = performance.now(), end = (f + HOP48) / 48, o = now - end;
  // the earliest any block ever arrived is the audio thread's own clock; messages can only be later than that
  if (!(off <= o + 80)) { off = o; } else if (o < off) off = o; else { off += .001; late = o - off > 60 ? late + 1 : 0; if (late > 25) { off = o; late = 0; } }
  dl.run(b.subarray(0, HOP48), HOP48, M); dr.run(b.subarray(HOP48, 2 * HOP48), HOP48, S); for (let i = 0; i < HOP; i++) { const l = M[i], r = S[i]; M[i] = (l + r) * .5; S[i] = (l - r) * .5; }
  const v = [];
  for (const [player, q] of singers) {
    if (q.slot >= mics) continue; const at = (2 + 2 * q.slot) * HOP48, x = q.ch.pick(b.subarray(at, at + HOP48), b.subarray(at + HOP48, at + 2 * HOP48), c >> q.slot + 1 & 1), L = q.L, r = L.step(x, M, S); cross.push(player, L.e, r);
    if (q.cal) measure(q, player, L);
    if (L.zeros === 190) postMessage({ t: 'mute', player, on: true }); else if (q.dead && L.zeros === 0) postMessage({ t: 'mute', player, on: false }); q.dead = L.zeros >= 190;
    v.push({ player, t: off + end - L.lag * 1000, midi: r.midi, clarity: r.clarity, level: r.level, onset: r.onset, ago: r.ago, voiced: r.voiced, shout: r.shout });
  }
  if (singers.size > 1) { cross.judge(); for (const m of v) { if (cross.hushed(m.player)) { m.shout = false; m.onset = 0; } if (cross.copies(m.player)) { m.voiced = false; m.clarity = 0; } } }
  if (v.length) postMessage({ t: 'v', v }); port.postMessage(b, [b.buffer]); busy = Math.max(busy, performance.now() - t0);
  if (++count % 50 === 0) { for (const [player, { L }] of singers) postMessage({ t: 'room', player, playing: L.refDb > -60, bleedDb: L.bleedDb, leftDb: L.restDb, voiceDb: L.voiceDb, noiseDb: noiseOf(L), delay: L.find.delay, sure: L.find.sure, same: L.find.same, found: !!L.find.found, busy }); busy = 0; }
}
const noiseOf = (L) => { let n = 0; for (const x of L.room.v) n += x; return dB(n); };
/** Calibration: half a second of the room alone, then the sweeps. */
function measure(q, player, L) {
  const c = q.cal; if (c.n < c.quiet) { let e = 0; for (const v of L.d) e += v * v; c.levels.push(e / HOP); } else { c.ref.set(M, c.at); c.mic.set(L.d, c.at); c.at += HOP; }
  if (++c.n < c.quiet + c.len) return; q.cal = null; c.levels.sort((a, b) => a - b); const r = roundTrip(c.ref, c.mic); if (r.sure > 14) L.align(r.delay); postMessage({ t: 'cal', player, noiseDb: dB(c.levels[c.levels.length >> 1]), ...r, heardRef: c.ref.some(v => Math.abs(v) > .003) });
}
onmessage = ({ data: m }) => {
  if (m.t === 'port') { port = m.port; port.onmessage = (e) => block(e.data); }
  else if (m.t === 'open') singers.set(m.player, { L: new Listener({ delay: m.delay ?? NaN }), slot: m.slot, ch: new Channels(m.side), cal: null, dead: false });
  else if (m.t === 'path') singers.get(m.player)?.L.moved(m.delay);
  else if (m.t === 'close') { singers.delete(m.player); cross.drop(m.player); }
  else if (m.t === 'cal') { const q = singers.get(m.player), len = Math.ceil(m.seconds * 125); if (q) q.cal = { n: 0, quiet: 60, len, levels: [], ref: new Float32Array(len * HOP), mic: new Float32Array(len * HOP), at: 0 }; }
};
