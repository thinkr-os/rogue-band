/**
 * Spoken or sung? Singing holds pitches, puts them on the semitones of one key and stretches vowels. Speech and rap glide all the time and fall at the
 * end of a line, even when the rapper keeps to a tone. Judged per phrase, with a look at the neighbours, because three words tell little.
 */
export const FEATURES = ['held', 'slope', 'longest', 'focus', 'inKey', 'rate', 'fall', 'spread', 'level'];
/** @param Q steady pitch path (midi per 10 ms, 0 = none) @param syl number of syllables in [a, b) */
export function speechFeatures(Q, a, b, syl, { tune = 0, key = null } = {}) {
  let v = 0, held = 0, sl = 0, sn = 0, x = 0, y = 0, hn = 0, run = 0, long = 0, inK = 0, lo = 200, hi = 0; const p = [], runs = [];
  for (let i = a; i < b; i++) {
    const m = Q[i]; if (!m) { if (run > 4) runs.push(run); run = 0; continue; } v++; p.push(m); if (i > a + 2 && i < b - 3 && Q[i - 3] && Q[i + 3]) { sl += Math.min(60, Math.abs(Q[i + 3] - Q[i - 3]) / .06); sn++; }
    let mn = m, mx = m, ok = true; for (let k = i - 6; k <= i + 6; k += 2) { const q = Q[k]; if (!q) { ok = false; break; } if (q < mn) mn = q; if (q > mx) mx = q; } if (ok && mx - mn < 1.1) { held++; run++; const u = 2 * Math.PI * (m - tune); x += Math.cos(u); y += Math.sin(u); hn++; if (!key || key.has(Math.round(m - tune))) inK++; } else { if (run > 4) runs.push(run); run = 0; }
  } if (run > 4) runs.push(run); if (v < 8) return null; for (const r of runs) if (r > long) long = r; const s = p.sort((q, r) => q - r), mid = s[s.length >> 1]; lo = s[Math.floor(s.length * .1)]; hi = s[Math.floor(s.length * .9)];
  let fall = 0, fn = 0; const tail = Math.max(a, b - 60); for (let i = tail; i < b; i++) if (Q[i]) { fall += Q[i] - mid; fn++; }
  return [held / v, sn ? sl / sn : 30, long * .01, hn > 6 ? Math.hypot(x, y) / hn : .3, hn > 6 ? inK / hn : .6, syl / Math.max(.2, (b - a) * .01), fn ? fall / fn : 0, hi - lo, 0];
}
/** Trained by test/vocals-chart-speech.mjs. Mean, spread, weight per feature, then the offset. */
const MODEL = { m: [.499, 10.155, .48, .353, .898, 3.815, -.369, 5.559, 0], s: [.222, 4.693, .36, .25, .178, 1.157, 2.042, 2.862, 1], w: [-.805, .789, -.263, -.153, -.343, .44, .218, -.173, 0], b: -1.141 };
/** 0 sung .. 1 spoken; .5 when there is nothing to tell. */
export function spokenness(f) { if (!f) return .5; let z = MODEL.b; for (let i = 0; i < f.length; i++) z += MODEL.w[i] * Math.max(-3, Math.min(3, (f[i] - MODEL.m[i]) / MODEL.s[i])); return 1 / (1 + Math.exp(-z)); }
/** Decides all phrases together: changing between rap and singing costs, less so after a long break. */
export function settle(P, turn = 2.2) {
  const n = P.length, B = []; let a = 0, b = 0; const L = (p) => Math.log(Math.max(.02, Math.min(.98, p))); for (let i = 0; i < n; i++) { const w = Math.min(1.6, .5 + P[i].len * .3), c = turn * Math.max(.25, 1 - P[i].gap / 8), x = Math.max(a, b - c), y = Math.max(b, a - c); B.push([a >= b - c, b >= a - c]); a = x + w * L(1 - P[i].p); b = y + w * L(P[i].p); }
  const out = new Array(n); let s = b > a; for (let i = n - 1; i >= 0; i--) { out[i] = s; s = s ? !B[i][1] ? false : true : !B[i][0] ? true : false; } return out;
}
