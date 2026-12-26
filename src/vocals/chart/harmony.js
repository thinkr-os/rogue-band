import { candidates, follow } from './pitch.js';
import { curveOf, noteSpans, steady } from './notes.js';
/**
 * Second and third voices. The lead's overtones are taken out of the spectrum and the rest is listened to again; what is wide in the stereo picture is
 * heard with the middle removed. A voice is only kept where it runs beside the lead at a singable interval for whole lines. Doubles in unison or an
 * octave apart are the lead, so they give nothing.
 */
const FR = 100, r3 = (x) => Math.round(x * 1000) / 1000, r2 = (x) => Math.round(x * 100) / 100, HZ = 16000 / 2048;
const mean = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;

export function secondVoices(H, lead, { tune, key }) {
  const sung = lead.phrases.filter(p => lead.notes[p.first].kind === 'sung'); if (!sung.length) return []; const frames = sung.reduce((s, p) => s + p.end - p.t, 0); if (frames < 6) return [];
  let em = 0, es = 0; if (H.side) for (const p of sung) for (let i = Math.round(p.t * 16000); i < p.end * 16000; i += 5) { em += H.x[i] ** 2; es += H.side[i] ** 2; } const wide = es > em * .02, x = wide ? H.side : H.x, floor = H.T.floor + (wide ? -8 : 3), out = [], taken = [H.Q];
  for (let v = 0; v < 2; v++) {
    const lines = [], drop = maskOf(taken); for (const p of sung) { const from = Math.round(p.t * FR), to = Math.min(H.n, Math.round(p.end * FR) + 1); if (to - from < 30) continue; const C = candidates(x, { from, to, mask: drop }); for (let i = 0; i < C.n; i++) C.level[i] = residual(C, i, C.level[i]); lines.push({ p, from, T: follow(C, { floor, on: .5, jump: .7 }) }); }
    const got = []; for (const { p, from, T } of lines) { const r = beside(T, H.Q, from, taken); if (r.share > .5) got.push({ p, from, T, r }); }
    const total = got.reduce((s, g) => s + g.p.end - g.p.t, 0); if (total < Math.max(5, frames * .07) || got.length < 2) break;
    const up = mean(got.map(g => g.r.gap)) > 0, V = write(H, lead, got, { name: up ? 'High harmony' : 'Low harmony', tune, key }); if (!V) break; out.push(V.voice); taken.push(V.path); if (wide === false && v === 0 && total < frames * .15) break;
  } if (out.length === 2 && out[0].name === out[1].name) out[1].name = out[0].name.replace(' harmony', ' harmony 2'); return out;
}
const residual = (C, i, l) => C.s[i * 7] ? l : -99;
/** Removes the overtones of the voices already found from a power spectrum. */
function maskOf(paths) { return (i, P) => { for (const Q of paths) { const m = Q[i]; if (!m) { if (Q === paths[0]) { P.fill(0); return; } continue; } const f = 440 * 2 ** ((m - 69) / 12) / HZ; for (let h = 1; h * f < 560; h++) { const c = h * f, r = 4 + h * f * .006; for (let k = Math.max(0, Math.ceil(c - r)); k <= c + r; k++) P[k] = 0; } } }; }
/** Share of the lead's sung frames that this voice accompanies at a musical interval, and the mean interval. */
function beside(T, Q, from, taken) {
  let v = 0, ok = 0, gap = 0, sm = 0; for (let i = 0; i < T.n; i++) { const a = Q[from + i]; if (!a) continue; v++; const m = T.midi[i]; if (!m || T.voiced[i] < .5) { T.midi[i] = 0; continue; } const d = m - a, o = Math.abs(d - 12 * Math.round(d / 12)); let dup = o < 1.6 || Math.abs(d) > 13.5; for (const P of taken) if (P[from + i]) { const e = Math.abs(P[from + i] - m) % 12; if (e < 1 || e > 11) dup = true; } if (dup || Math.abs(d - Math.round(d)) > .42) { T.midi[i] = 0; continue; } ok++; gap += d; if (i && T.midi[i - 1] && Math.abs(T.midi[i] - T.midi[i - 1]) < .5) sm++; }
  return { share: v > 20 ? ok / v * Math.min(1, sm / Math.max(1, ok) * 1.15) : 0, gap: ok ? gap / ok : 0 };
}
function write(H, lead, got, { name, tune, key }) {
  const path = new Float32Array(H.n), notes = [], phrases = []; for (const { from, T } of got) for (let i = 0; i < T.n; i++) if (T.midi[i]) path[from + i] = T.midi[i]; const Q = steady(path, 12);
  for (const { p } of got) {
    const L = lead.notes.slice(p.first, p.last + 1), first = notes.length; L.forEach((n, k) => {
      const a = Math.round(n.t * FR), b = Math.min(H.n, Math.round((n.t + n.dur) * FR)); let v = 0; for (let i = a; i < b; i++) if (Q[i]) v++; if (v < 5 || v < (b - a) * .4) return; const S = []; for (let i = a; i < b;) { if (!Q[i]) { i++; continue; } let j = i; while (j < b && Q[j]) j++; if (j - i > 4) S.push(...noteSpans(Q, i, j, { tune, key, lam: 16 })); i = j; } if (!S.length) return; const s = S.reduce((x, y) => y.b - y.a > x.b - x.a ? y : x), midi = s.semi + tune, c = curveOf(Q, { a: s.a, b: s.b }, midi, 25), q = { t: n.t, dur: n.dur, midi: r2(midi), text: n.text, kind: 'sung', join: n.join && notes.length > first }; // one note per note of the lead: people sing harmony by following
      if (c) q.curve = c.map(([dt, x]) => [r3(dt + s.a / FR - n.t), x]); notes.push(q);
    }); if (notes.length - first >= Math.max(2, L.length * .4)) { const l = notes.at(-1); phrases.push({ t: notes[first].t, end: r3(l.t + l.dur), first, last: notes.length - 1, star: false }); } else notes.length = first;
  } return phrases.length > 1 ? { voice: { name, notes, phrases }, path: Q } : null;
}
