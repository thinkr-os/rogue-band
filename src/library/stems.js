import { encodeWav, encodeWavFloat } from './wav.js';
import { isAudioName } from './filename.js';
const LEAD = /^guitar(_\d)?$/, KNOWN = /^(song|guitar|rhythm|bass|keys|drums(_[1-4])?|vocals(_\d|_explicit(_\d)?)?|crowd|backing)$/;
/**
 * Picks the audio files of a chart folder. Reserved names win; otherwise the paths named in the .chart; otherwise the biggest file.
 * @returns {{lead: Entry[], backing: Entry[]}}
 */
export function pickStems(files, streams = {}) {
  const stem = (f) => f.name.replace(/\.[^.]+$/, '').toLowerCase(), audio = files.filter(f => isAudioName(f.name) && !/^(preview|menu)$/.test(stem(f))), has = (re) => audio.some(f => re.test(stem(f)));
  let use = audio.filter(f => KNOWN.test(stem(f)));
  if (has(/^drums_\d$/)) use = use.filter(f => stem(f) !== 'drums'); if (has(/^vocals_\d$/)) use = use.filter(f => stem(f) !== 'vocals');
  { const seen = new Map(), rank = (f) => ['opus', 'ogg', 'mp3', 'wav', 'flac', 'm4a'].indexOf(f.name.split('.').pop().toLowerCase()); for (const f of use) { const p = seen.get(stem(f)); if (!p || rank(f) < rank(p)) seen.set(stem(f), f); } use = [...seen.values()]; } // same stem in two formats
  if (use.length) { const lead = use.filter(f => LEAD.test(stem(f))), backing = use.filter(f => !LEAD.test(stem(f)) && stem(f) !== 'crowd'); return backing.length ? { lead, backing } : { lead: [], backing: lead.length ? lead : use }; }
  const base = (p) => (p || '').replace(/\\/g, '/').split('/').pop().toLowerCase(), find = (p) => audio.find(f => f.name.toLowerCase() === base(p)), g = find(streams.guitar), rest = Object.entries(streams).filter(([k]) => k !== 'guitar' && k !== 'crowd').map(([, p]) => find(p)).filter(Boolean), uniq = [...new Set(rest)];
  if (uniq.length || g) return g && uniq.length && !uniq.includes(g) ? { lead: [g], backing: uniq } : { lead: [], backing: uniq.length ? uniq : [g] };
  return { lead: [], backing: audio.sort((a, b) => b.size - a.size).slice(0, 1) };
}
const RATE = 48000;
/** Decodes one after the other (a dozen parallel decodes of a long song would need gigabytes) and sums. */
async function decodeSum(files) {
  let out = null, n = 0;
  for (const f of files) {
    const ab = await (await f.getFile()).arrayBuffer(); let buf; try { buf = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(ab); } catch { continue; } n++;
    const len = buf.length, L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
    if (!out || out[0].length < len) { const o = [new Float32Array(len), new Float32Array(len)]; if (out) { o[0].set(out[0]); o[1].set(out[1]); } out = o; }
    for (let i = 0; i < len; i++) { out[0][i] += L[i]; out[1][i] += R[i]; }
  }
  if (files.length && !n) throw new Error('none of the audio files could be decoded'); return out;
}
const peak = (...sets) => { let p = 0; for (const x of sets) for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; } return p; };
/** {mix, lead, backing}: WAV ArrayBuffers; lead + backing = mix, all scaled together so nothing clips. */
export async function mixStems({ lead, backing }, { split = false } = {}) {
  const b = await decodeSum(backing), l = lead.length ? await decodeSum(lead) : null, n = Math.max(b?.[0].length || 0, l?.[0].length || 0), mix = [new Float32Array(n), new Float32Array(n)];
  for (let c = 0; c < 2; c++) { if (b) for (let i = 0; i < b[c].length; i++) mix[c][i] += b[c][i]; if (l) for (let i = 0; i < l[c].length; i++) mix[c][i] += l[c][i]; }
  const p = peak(...mix), g = p > .985 ? .985 / p : 1; if (g < 1) for (const s of [mix, b, l]) if (s) for (const x of s) for (let i = 0; i < x.length; i++) x[i] *= g;
  return { mix: encodeWav(mix, RATE), duration: n / RATE, ...(split && l ? { lead: encodeWavFloat(l, RATE), backing: encodeWavFloat(b, RATE) } : {}) };
}
