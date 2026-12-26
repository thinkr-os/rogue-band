/**
 * The recogniser listens to 30 s at a time. A window is filled with whole breaths of the singer, long silences are shortened, so nothing is cut in a word
 * and nothing is spent on solos. A window = { pieces: [{from, to, at}] } in seconds: from..to of the song sits at `at` in the window.
 */
const LONG = 28.5, PAD = .22, HOLE = 1.6, RATE = 16000;
export function windows(x, runs, { longest = LONG } = {}) {
  const S = []; for (const [a, b] of runs) for (const [p, q] of split(x, a, b, longest - 2 * PAD)) S.push([p, q]); if (!S.length) return [];
  // fewest windows first, then cuts where the silence is longest
  const n = S.length, len = new Float64Array(n + 1), D = new Float64Array(n + 1).fill(1e9), B = new Int32Array(n + 1); D[0] = 0; const hole = (i) => i > 0 ? Math.min(HOLE, Math.max(0, S[i][0] - S[i - 1][1])) : 0; for (let i = 0; i < n; i++) len[i + 1] = len[i] + hole(i) + S[i][1] - S[i][0];
  for (let j = 1; j <= n; j++) for (let i = j - 1; i >= 0; i--) { const L = len[j] - len[i] - hole(i) + 2 * PAD; if (L > longest && i < j - 1) break; const g = i ? S[i][0] - S[i - 1][1] : 9, c = D[i] + 1 + Math.max(0, .7 - g) * .9; if (c < D[j]) { D[j] = c; B[j] = i; } }
  const cuts = []; for (let j = n; j > 0; j = B[j]) cuts.push([B[j], j]); return cuts.reverse().map(([i, j]) => pack(S.slice(i, j), S[i - 1]?.[1] ?? 0, S[j]?.[0] ?? x.length / RATE));
}
function pack(S, before, after) {
  const P = []; let at = 0; S.forEach(([a, b], k) => { const from = k ? 0 : Math.max(before, a - PAD), to = k === S.length - 1 ? Math.min(after, b + PAD) : b; if (!k) { P.push({ from, to, at: 0 }); at = to - from; return; } const p = P.at(-1), g = a - p.to; if (g <= HOLE) { at += to - p.to; p.to = to; return; } p.to += HOLE / 2; const f = a - HOLE / 2; at += HOLE / 2; P.push({ from: f, to, at }); at += to - f; }); return { pieces: P, length: at };
}
/** A voice that never pauses is cut at its quietest moment. */
function split(x, a, b, most) {
  if (b - a <= most) return [[a, b]]; const k = Math.ceil((b - a) / most), want = a + (b - a) / k; let best = want, v = Infinity; for (let t = Math.max(a + 3, want - 4); t < Math.min(want + 4, a + most); t += .03) { let e = 0; const o = Math.round((t - .06) * RATE); for (let i = 0; i < 1920; i += 4) e += (x[o + i] || 0) ** 2; e *= 1 + Math.abs(t - want) * .15; if (e < v) { v = e; best = t; } } return [[a, best], ...split(x, best, b, most)];
}
export function cut(x, w) { const out = new Float32Array(Math.ceil(w.length * RATE)); for (const p of w.pieces) out.set(x.subarray(Math.max(0, Math.round(p.from * RATE)), Math.min(x.length, Math.round(p.to * RATE))).subarray(0, out.length - Math.round(p.at * RATE)), Math.round(p.at * RATE)); return out; }
/** Time in the window → time in the song. */
export function back(w, t) { let p = w.pieces[0]; for (const q of w.pieces) if (q.at <= t + 1e-6) p = q; return Math.min(p.to, p.from + Math.max(0, t - p.at)); }
/** The same sound as two windows, for a second try. */
export function halves(x, w) { const a = w.pieces[0].from, b = w.pieces.at(-1).to; if (w.pieces.length > 1) { const k = Math.ceil(w.pieces.length / 2), o = w.pieces[k].at; return [{ pieces: w.pieces.slice(0, k), length: o }, { pieces: w.pieces.slice(k).map(p => ({ ...p, at: p.at - o })), length: w.length - o }]; } if (b - a < 6) return []; return split(x, a, b, (b - a) * .62).map(([f, t]) => ({ pieces: [{ from: f, to: t, at: 0 }], length: t - f })); }
