/**
 * From a pitch path to notes a singer would recognise. A slide or a wide vibrato belongs to its note; a new note starts where the voice settles on
 * another pitch or where a new syllable begins. Works in frames of 10 ms.
 */
const PC = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17], SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
const med = (a) => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

/** How far the singer's (or the record's) semitones sit from A = 440, -0.5..0.5, found where the voice holds still. {tune, focus 0..1} focus: how sharply pitches gather on semitones. */
export function tuning(P, from = 0, to = P.length) {
  let x = 0, y = 0, n = 0; for (let i = Math.max(from, 4); i < Math.min(to, P.length - 4); i++) { const a = P[i - 4], b = P[i], c = P[i + 4]; if (!a || !b || !c || Math.abs(a - b) > .35 || Math.abs(c - b) > .35) continue; const p = 2 * Math.PI * b; x += Math.cos(p); y += Math.sin(p); n++; }
  return { tune: n > 20 ? Math.atan2(y, x) / (2 * Math.PI) : 0, focus: n > 20 ? Math.hypot(x, y) / n : 0, n };
}
/** Key from note lengths, optionally helped by the pitch classes of the band. {root, mode, conf, has(pc)} */
export function findKey(notes, chroma = null) {
  const h = new Float64Array(12); for (const n of notes) h[((n.semi % 12) + 12) % 12] += Math.min(1.5, (n.b - n.a) * .01); let t = 0; for (const v of h) t += v; if (chroma) { let c = 0; for (const v of chroma) c += v; for (let k = 0; k < 12; k++) h[k] += chroma[k] / (c || 1) * Math.max(4, t * .5); }
  const cor = (prof, r) => { let mx = 0, my = 0; for (const k of PC) { mx += h[k] / 12; my += prof[k] / 12; } let a = 0, b = 0, c = 0; for (const k of PC) { const u = h[(k + r) % 12] - mx, v = prof[k] - my; a += u * v; b += u * u; c += v * v; } return b ? a / Math.sqrt(b * c) : 0; }; const all = []; for (const r of PC) { all.push({ root: r, mode: 'major', s: cor(MAJOR, r) }, { root: r, mode: 'minor', s: cor(MINOR, r) }); } all.sort((a, b) => b.s - a.s);
  const [k] = all, other = all.find(q => set(q) !== set(k)), S = SCALE[k.mode].map(d => (d + k.root) % 12); return { root: k.root, mode: k.mode, conf: Math.max(0, Math.min(1, (k.s - (other?.s ?? 0)) * 5)) * Math.min(1, t / 12), has: (pc) => S.includes(((pc % 12) + 12) % 12) };
}
const set = (k) => SCALE[k.mode].map(d => (d + k.root) % 12).sort((a, b) => a - b).join();

/** Pitch path with holes of up to 60 ms bridged and jitter removed; 0 stays 0 where nobody sings. */
export function steady(P, bridge = 6) {
  const n = P.length, q = Float32Array.from(P); for (let i = 1; i < n; i++) if (!q[i] && q[i - 1]) { let j = i; while (j < n && !q[j]) j++; if (j < n && j - i <= bridge && Math.abs(q[j] - q[i - 1]) < 5) for (let k = i; k < j; k++) q[k] = q[i - 1] + (q[j] - q[i - 1]) * (k - i + 1) / (j - i + 1); i = j; }
  const m = Float32Array.from(q), w = []; for (let i = 0; i < n; i++) if (q[i]) { w.length = 0; for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) if (q[k]) w.push(q[k]); m[i] = med(w); }
  const o = new Float32Array(n), g = [.06, .24, .4, .24, .06]; for (let i = 0; i < n; i++) if (m[i]) { let s = 0, t = 0; for (let k = -2; k <= 2; k++) { const v = m[i + k]; if (v && Math.abs(v - m[i]) < 3) { s += g[k + 2] * v; t += g[k + 2]; } } o[i] = s / t; } return o;
}
/**
 * Cuts [a, b) into notes. Q = steady path, tune = offset of the semitones, cuts = frames where a syllable starts (always a new note), push(i) = 0..1 how much a new attack is heard at i.
 * @returns {{a, b, semi, pitch}[]} semi = semitone number, pitch = what was sung (midi, fractional)
 */
export function noteSpans(Q, a, b, { tune = 0, cuts = [], push = null, key = null, lam = 7, least = 13 } = {}) {
  while (a < b && !Q[a]) a++; while (b > a && !Q[b - 1]) b--; if (b - a < 3) return []; let lo = 200, hi = 0; for (let i = a; i < b; i++) if (Q[i]) { lo = Math.min(lo, Q[i]); hi = Math.max(hi, Q[i]); } lo = Math.floor(lo - tune) - 1; hi = Math.ceil(hi - tune) + 1;
  const S = hi - lo + 1, n = b - a, back = new Int16Array(n * S), forced = new Uint8Array(n + 1); for (const c of cuts) if (c > a && c < b) forced[c - a] = 1; let prev = new Float64Array(S), cur = new Float64Array(S);
  for (let i = 0; i < n; i++) {
    const q = Q[a + i], slope = i > 2 && i < n - 3 && Q[a + i + 3] && Q[a + i - 3] ? Math.abs(Q[a + i + 3] - Q[a + i - 3]) / 6 : 0, w = q ? 1 / (1 + slope * 9) : 0; let m = 0; for (let k = 1; k < S; k++) if (prev[k] < prev[m]) m = k; const step = i ? (forced[i] ? 0 : lam * (1 - .55 * (push ? push(a + i) : 0))) : 0;
    for (let k = 0; k < S; k++) { let v = prev[k], from = k; if (i && prev[m] + step < v) { v = prev[m] + step; from = m; } const d = q ? Math.abs(q - tune - lo - k) : 0; cur[k] = v + w * Math.min(1.7, d < .3 ? d * .4 : d - .18) + (key && w && !key.has(lo + k) ? .06 * key.conf : 0); back[i * S + k] = from; } [prev, cur] = [cur, prev];
  }
  let k = 0; for (let j = 1; j < S; j++) if (prev[j] < prev[k]) k = j; const path = new Int16Array(n); for (let i = n - 1; i >= 0; i--) { path[i] = k; k = back[i * S + k]; }
  const out = []; for (let i = 0; i < n;) { let j = i + 1; while (j < n && path[j] === path[i] && !forced[j]) j++; out.push({ a: a + i, b: a + j, semi: path[i] + lo, cut: i === 0 || !!forced[i] }); i = j; }
  tidy(out, Q, tune, key, least); return out;
}
/** Settles pitches from the still middle of each note, then folds away scoops, falls and passing blips that are no notes of their own. */
function tidy(N, Q, tune, key, least) {
  const settle = (s) => { const L = s.b - s.a, e = L > 24 ? 5 : L > 12 ? 3 : L > 6 ? 1 : 0, v = [], c = []; for (let i = s.a + e; i < s.b - e; i++) if (Q[i]) { const sl = Q[i + 2] && Q[i - 2] ? Math.abs(Q[i + 2] - Q[i - 2]) : 1; v.push(Q[i]); if (sl < .5) c.push(Q[i]); } s.pitch = med(c.length > L * .3 ? c : v) || s.semi + tune; const x = s.pitch - tune; s.semi = Math.round(x); if (key?.conf > .25 && !key.has(s.semi)) { const f = x - s.semi, o = f > 0 ? s.semi + 1 : s.semi - 1; if (Math.abs(f) > .3 && key.has(o)) s.semi = o; } };
  N.forEach(settle);
  for (let r = 0; r < 3; r++) for (let i = 0; i < N.length; i++) {
    const s = N[i], L = s.b - s.a, p = N[i - 1], x = N[i + 1], joinP = p && p.b === s.a && !s.cut, joinX = x && x.a === s.b && !x.cut; if (joinP && p.semi === s.semi) { p.b = s.b; N.splice(i--, 1); settle(p); continue; }
    if (L >= least) continue; if (!joinP && !joinX) continue; // too short to be sung as a note of its own: a scoop goes to the note it leads into, a fall to the note it leaves
    if (joinX && (!joinP || Math.abs(x.pitch - s.pitch) <= Math.abs(p.pitch - s.pitch) || x.b - x.a > (p.b - p.a) * 1.5)) { x.a = s.a; x.cut = s.cut; N.splice(i--, 1); } else if (joinP) { p.b = s.b; N.splice(i--, 1); }
  }
}
/** Shape of a note as [[dt, cents]…] around its pitch, few points, within 15 cents. Nothing when the note is simply held. */
export function curveOf(Q, s, midi, tol = 15) {
  const pts = []; for (let i = s.a; i < s.b; i++) if (Q[i]) pts.push([(i - s.a) * .01, (Q[i] - midi) * 100]); if (pts.length < 3) return undefined; const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let m = 0, w = -1; for (let i = a + 1; i < b; i++) { const y = pts[a][1] + (pts[b][1] - pts[a][1]) * (i - a) / (b - a), d = Math.abs(pts[i][1] - y); if (d > m) { m = d; w = i; } } if (m > tol) { keep[w] = 1; st.push([a, w], [w, b]); } }
  const c = pts.filter((_, i) => keep[i]).map(([t, v]) => [Math.round(t * 1000) / 1000, Math.round(Math.max(-1200, Math.min(1200, v)))]); return c.every(p => Math.abs(p[1]) <= 25) ? undefined : c;
}
