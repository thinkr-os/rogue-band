import { BLOCK, SEP_MARGIN, SR } from '../../audio/dsp/constants.js';
import { Player } from '../../audio/dsp/player.js';
import { Resampler } from '../../audio/dsp/resample.js';
import { Separator } from '../../audio/dsp/separate.js';
import { PacketDecoder, sliceIndex, webcodecs } from '../../audio/media/decode.js';
import { indexPackets } from '../../audio/media/packets.js';
import { lufs } from '../../library/demo/master.js';
/**
 * Passages of the player's own songs, cut out and slowed down ahead of time with the song engine's own separator and stretcher, so a
 * passage is just another riff: it starts on the bar, loops, and its lead can be silenced note by note.
 */
const songs = new Map(); let sep = null;
/** Keep the compressed file (it is small) of the last few songs. @returns {Promise<{duration, whole}>} whole: the caller must decode it (a format that cannot be cut) */
export async function openSong(id, buffer) {
  const ix = indexPackets(new Uint8Array(buffer)); if (ix?.unsupported) throw new Error(`This song is ${ix.unsupported}, which the browser cannot decode.`);
  if (!ix || !await webcodecs(ix)) return { whole: true, buffer }; songs.delete(id); songs.set(id, { ix, buffer }); while (songs.size > 2) songs.delete(songs.keys().next().value); return { duration: ix.duration };
}
export function openPcm(id, channels, rate) { songs.delete(id); songs.set(id, { pcm: channels, rate }); while (songs.size > 2) songs.delete(songs.keys().next().value); }
export const hasSong = (id) => songs.has(id);
/** Stereo 48 kHz PCM of [from, from+n) samples of the song; outside the song it is silent. */
async function pcmOf(id, from, n) {
  const s = songs.get(id); if (!s) throw new Error('song not open'); let ch, start, rate;
  if (s.pcm) { ch = s.pcm; start = 0; rate = s.rate; }
  else {
    const { ix, buffer } = s, sl = (a, b) => { const c = sliceIndex(ix, buffer, a, b), bytes = new Uint8Array(c.bytes); return { first: c.first, dec: new PacketDecoder({ ...ix, offset: c.offset, size: c.size, count: c.count }, i => bytes.subarray(c.offset[i], c.offset[i] + c.size[i])) }; };
    if (!s.real) { const p = sl(0, 8).dec; await p.probe(); s.real = { rate: p.rate, spf: p.spf }; } rate = s.real.rate; const { spf } = s.real, skip = Math.round(ix.skip * rate / ix.sampleRate), [a, b] = new Resampler(rate, SR).need(from, n), pa = Math.max(0, Math.floor((a + skip) / spf)), pb = Math.min(ix.count, Math.ceil((b + skip) / spf)); if (pb <= pa) return [new Float32Array(n), new Float32Array(n)];
    const c = sl(pa - ix.warm - 1, pb), d = await c.dec.decode(pa - c.first, pb - c.first); ch = d.ch; start = pa * spf - skip;
  }
  const rs = new Resampler(rate, SR), L = rs.run(ch[0], start, new Float32Array(n), from, n), R = ch[1] ? rs.run(ch[1], start, new Float32Array(n), from, n) : L; return [L, R];
}
const F0 = 8192;
/**
 * job = {songId, start, end (song seconds), rate, pre, tail (real seconds), notes: onsets in real seconds from the start, target LUFS}
 * @returns {{back:{L, R, pre}, lead:{voices}}} back + lead is the recording; back alone is what the song engine plays after a miss.
 */
export async function renderSong({ songId, start, end, rate, pre, tail, notes, target = -10.5 }) {
  const preS = Math.ceil(pre * rate * SR), from = Math.round(start * SR) - preS, body = Math.round((end - start) / rate * SR), out = Math.round(pre * SR) + body + Math.round(tail * SR), need = Math.ceil((body / SR + tail) * rate * SR) + preS + 8192, blocks = Math.ceil(need / BLOCK), n = blocks * BLOCK;
  const [L, R] = await pcmOf(songId, from - SEP_MARGIN, n + 2 * SEP_MARGIN); sep ??= new Separator(); const s = sep.run(L, R, n), make = () => { const p = new Player(); for (let i = 0; i < blocks; i++) { const a = i * BLOCK, z = a + BLOCK, m = SEP_MARGIN; p.setBlock(i, L.slice(m + a, m + z), R.slice(m + a, m + z)); p.setSide(i, s.percL.slice(a, z), s.percR.slice(a, z), s.lead.slice(a, z), s.hits.filter(h => h >= a && h < z).map(h => h - a)); } p.length = n; return p; };
  const run = (gate) => { const p = make(), lead0 = Math.round(pre * SR), f0 = F0 + lead0; p.gate = p.gateTo = p.gateU = gate; p.map.push({ id: 1, f0: F0, p0: preS - lead0 * rate, r0: rate, r1: rate, glide: 0, loop: null, fade: null, jump: true, on: true }); const N = Math.ceil(out / 128) * 128, l = new Float32Array(N), r = new Float32Array(N); for (let f = 0; f < F0 + N; f += 128) { p.process(f, a, b, null, null); if (f >= F0) { l.set(a, f - F0); r.set(b, f - F0); } } return [l.subarray(0, out), r.subarray(0, out)]; }, a = new Float32Array(128), b = new Float32Array(128);
  const mix = run(1), rest = run(0), P = Math.round(pre * SR), body1 = (x) => x.subarray(P, P + body), loud = lufs(body1(mix[0]), body1(mix[1])), g = Math.pow(10, Math.max(-9, Math.min(9, (loud > -60 ? target - loud : 0))) / 20), back = rest.map(x => x.map(v => v * g)), lead = mix.map((x, c) => x.map((v, i) => v * g - back[c][i]));
  // the string of a recording has no gaps: before the first note and between notes it follows the last thing that happened
  const at = notes.map(t => Math.round(t * SR)), regions = [{ i: -1, a: -P, b: at[0] ?? Infinity, e: at[0] ?? Infinity, hold: false, roll: false }, ...at.map((t, i) => ({ i, a: t, b: at[i + 1] ?? Infinity, e: Infinity, hold: true, roll: false }))];
  return { back: { L: back[0], R: back[1], pre: P }, lead: { voices: [{ L: lead[0], R: lead[1], at: -P, regions }] }, loudness: loud };
}
