import { bisect, clamp } from '../../core/math.js';
/** Everything about a chart that is not notes: section kinds, energy curve, cues, star phrases. Used when no audio analysis exists. */
const KINDS = [[/solo|shred|lead\b|lick/i, 'solo'], [/pre[- ]?chorus|build|rise|riser|crescendo/i, 'build'], [/break ?down|break\b|bridge|interlude|quiet|clean|mellow|half ?time/i, 'breakdown'], [/drop|mosh/i, 'drop'], [/chorus|hook|refrain/i, 'chorus'], [/intro|start|opening|count/i, 'intro'], [/outro|ending|end\b|finale|coda|fade/i, 'outro']];
export const sectionKind = (name) => KINDS.find(([re]) => re.test(name))?.[1] || 'verse';

export function densityEnergy(notes, duration, hop = .1) {
  const n = Math.max(1, Math.ceil(duration / hop)), v = new Float32Array(n + 1); for (const a of notes) { const i = Math.floor(a.t / hop); if (i >= 0 && i <= n) v[i] += a.kind === 3 ? 2 : 1; for (let k = i + 1; k <= Math.min(n, i + a.dur / hop); k++) v[k] += .12; }
  const out = smooth(v, 20), top = [...out].sort((a, b) => a - b)[Math.floor(out.length * .97)] || 1; return { hop, values: Array.from(out.subarray(0, n), x => +clamp(.18 + .82 * x / top).toFixed(3)) };
}
function smooth(v, r) { const o = new Float32Array(v.length); let s = 0; for (let i = -r; i < v.length; i++) { if (i + r < v.length) s += v[i + r]; if (i - r - 1 >= 0) s -= v[i - r - 1]; if (i >= 0) o[i] = s / (2 * r + 1); } return o; }
/** Loudness curve from PCM, for imported charts once their audio has been decoded. */
export function audioEnergy(channels, sampleRate, hop = .1) {
  const step = Math.round(hop * sampleRate), n = Math.ceil(channels[0].length / step), v = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (const ch of channels) for (let k = i * step, e = Math.min(ch.length, k + step); k < e; k += 3) { s += ch[k] * ch[k]; c++; } v[i] = Math.sqrt(s / Math.max(1, c)); }
  const o = smooth(v, 3), sorted = [...o].sort((a, b) => a - b), lo = sorted[Math.floor(n * .05)], hi = sorted[Math.floor(n * .97)] || 1; return { hop, values: Array.from(o, x => +clamp((x - lo * .8) / Math.max(1e-6, hi - lo * .8)).toFixed(3)) };
}
const meanEnergy = (en, a, b) => { let s = 0, c = 0; for (let i = Math.max(0, Math.floor(a / en.hop)); i < Math.min(en.values.length, Math.ceil(b / en.hop)); i++) { s += en.values[i]; c++; } return c ? s / c : .5; };

/** marks: [{t,name}] sorted. Returns contiguous sections covering 0..duration with kinds and energies. */
export function buildSections(marks, duration, energy, solos = [], beats = []) {
  marks = marks.filter(m => m.t < duration - .25).sort((a, b) => a.t - b.t).filter((m, i, a) => !i || m.t - a[i - 1].t > .3);
  if (!marks.length) { const bar = 32, step = beats.length > bar ? bar : 0; if (step) for (let i = 0; i < beats.length - 8; i += step) marks.push({ t: beats[i], name: '' }); else marks.push({ t: 0, name: '' }); }
  if (marks[0].t > 4 || marks[0].t > .3 && marks[0].name && sectionKind(marks[0].name) !== 'intro') marks.unshift({ t: 0, name: 'Intro' }); else marks[0] = { ...marks[0], t: 0 };
  const s = marks.map((m, i) => { const end = marks[i + 1]?.t ?? duration, e = meanEnergy(energy, m.t, end); return { t: +m.t.toFixed(4), end: +end.toFixed(4), name: m.name, kind: m.name ? sectionKind(m.name) : '', energy: +e.toFixed(3) }; });
  const by = s.map(x => x.energy).sort((a, b) => a - b), q = (p) => by[Math.floor((by.length - 1) * p)];
  s.forEach((x, i) => { const inSolo = solos.reduce((a, o) => a + Math.max(0, Math.min(x.end, o.end) - Math.max(x.t, o.t)), 0) > (x.end - x.t) * .5; if (inSolo) x.kind = 'solo'; if (!x.kind) x.kind = i === 0 ? 'intro' : i === s.length - 1 && s.length > 3 ? 'outro' : x.energy >= q(.7) ? 'chorus' : x.energy <= q(.2) ? 'breakdown' : 'verse'; if (!x.name) x.name = x.kind[0].toUpperCase() + x.kind.slice(1) + ' ' + (1 + s.slice(0, i).filter(y => y.kind === x.kind).length); });
  return s;
}
export function buildCues(sections) {
  const c = []; sections.forEach((s, i) => { const p = sections[i - 1], jump = p ? s.energy - p.energy : 0; if (s.kind === 'build') c.push({ t: s.t, type: 'build', strength: .8 }); else if (s.kind === 'drop' || p?.kind === 'build') c.push({ t: s.t, type: 'drop', strength: 1 }); else if (s.kind === 'breakdown') c.push({ t: s.t, type: 'break', strength: .7 }); else if (p && (s.kind === 'chorus' || s.kind === 'solo')) c.push({ t: s.t, type: jump > .22 ? 'drop' : 'hit', strength: +clamp(.5 + jump).toFixed(2) }); }); return c;
}
/** One star phrase roughly every 9 bars over busy, unambiguous runs that contain notes at every difficulty. */
export function autoPhrases(track, tempo, duration) {
  const { beats, beatsPerBar: bpb, firstDownbeat: fd } = tempo, out = [], list = Object.values(track), count = (n, a, b) => bisect(n, b - 1e-6, x => x.t) - bisect(n, a - 1e-6, x => x.t); let next = fd + bpb * 4;
  while (next + bpb * 2 < beats.length) { let best = null; for (let k = next; k < next + bpb * 5 && k + bpb * 2 < beats.length; k += bpb) { const a = beats[k], b = beats[k + bpb * 2]; if (b > duration - 1) break; const c = list.map(n => count(n, a, b)); if (Math.min(...c) >= 3 || (c.at(-1) >= 6 && Math.min(...c) >= 2)) { const v = Math.min(c.at(-1), 24) + (k - next < bpb * 2 ? 3 : 0); if (!best || v > best.v) best = { v, k, t: a, end: b }; } } if (best) { out.push({ t: +(best.t - .01).toFixed(4), end: +(best.end - .02).toFixed(4) }); next = best.k + bpb * 9; } else next += bpb * 5; }
  return out;
}
