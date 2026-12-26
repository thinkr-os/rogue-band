// What the band does wrong, in numbers. node [--expose-gc] test/characters.motion.mjs [villain,...]   SRC=<other source tree> compares an older version.
import { makeBand, play, JI, DRUMS, CYMBALS, VILLAINS, fakeChart } from './characters.lab.mjs'; import { pathToFileURL } from 'node:url';
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = a => Math.hypot(...a), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = len(a) || 1; return a.map(x => x / l); };
const qrot = (q, v) => { const [x, y, z, w] = q, t = cross([x, y, z], v).map(k => k * 2), u = cross([x, y, z], t); return [0, 1, 2].map(i => v[i] + w * t[i] + u[i]); }, inv = q => [-q[0], -q[1], -q[2], q[3]];
const inside = (O, x, y) => { let c = false; for (let i = 0, j = O.length - 1; i < O.length; j = i++) { const a = O[i], b = O[j]; if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
export const FINGERS = ['in', 'mi', 'ri', 'pi'];
/** One number per question and performer; `worst` says when. */
export async function audit(look, o = {}) {
  const { guitarParts } = await import('./characters.lab.mjs'), band = await makeBand(look), R = {}, chart = o.chart || fakeChart(), ms = [], state = {}; const roles = ['lead', 'bass', 'singer', 'drums'];
  for (const r of roles) { R[r] = { slide: 0, slideMax: 0, elbowMax: 0, elbowBig: 0, handStep: 0, headStep: 0, reach: 0, through: 0, tip: [], drag: 0 }; state[r] = {}; }
  const D = { hits: 0, miss: [], late: [] }, stick = {}, pickX = [];
  const watchHits = []; const kit = band.performers.drums.kit, hit0 = kit.hit.bind(kit); kit.hit = (n, ...a) => { watchHits.push(n); return hit0(n, ...a); };
  play(band, { chart, fps: 120, ...o, each(s, t, dt, cost, i) {
    ms.push(cost); o.each?.(band, s, t, dt, i); if (i < 60) return;
    for (const r of roles) { const p = band.performers[r], b = p.fig.body, P = b.p, st = state[r], q = R[r], first = !st.on; st.on = 1;
      const n = Math.max(0, Math.min(chart.duration, t)); void n;
      if (r !== 'drums') for (const k of 'LR') { const f = p.feet.f[k], planted = f.t < 0 && p.P['F' + k].w < .02 && p.P.air < .001, toe = P[JI['toe' + k]].slice(), low = toe[1]; const key = 'toe' + k; if (planted && st[key] && st[key + 'p'] && !(p.move && p.move.m.root)) { const d = Math.hypot(toe[0] - st[key][0], toe[2] - st[key][2]) / dt; if (low < .06) { q.slide += d * dt; if (d > q.slideMax) { q.slideMax = d; q.slideAt = t; } } } st[key] = toe; st[key + 'p'] = planted; }
      for (const k of 'LR') { const S = P[JI['arm' + k]], E = P[JI['fore' + k]], H = P[JI['hand' + k]], ax = unit(sub(H, S)), e = sub(E, S), sw = unit(sub(e, ax.map(x => x * dot(e, ax)))), hq = inv(b.w[JI.chest]), sl = qrot(hq, sw), bent = len(sub(H, S)) < .97 * (b.limb['arm' + k].la + b.limb['arm' + k].lb); if (!first && st['sw' + k] && bent) { const a = Math.acos(Math.max(-1, Math.min(1, dot(sl, st['sw' + k])))) / dt; if (a > q.elbowMax) { q.elbowMax = a; q.elbowAt = t; q.elbowSide = k; q.elbowMove = p.move?.name; } if (a > 14) q.elbowBig++; } st['sw' + k] = bent ? sl : null;
        const hl = qrot(hq, sub(H, P[JI.chest])); if (!first) { const v = sub(hl, st['h' + k]).map(x => x / dt); if (st['v' + k]) { const jump = len(sub(v, st['v' + k])); if (jump > q.handStep) { q.handStep = jump; q.handAt = t; q.handSide = k; q.handMove = p.move?.name; } } st['v' + k] = v; } st['h' + k] = hl; }
      { const w = qrot(b.w[JI.head], [0, 0, 1]); if (st.w) { const v = sub(w, st.w).map(x => x / dt); if (st.wv) { const j = len(sub(v, st.wv)); if (j > q.headStep) { q.headStep = j; q.headAt = t; q.headMove = p.move?.name; } } st.wv = v; } st.w = w; }
      if (p.guitar) { const h = p.hold, g = guitarParts(p.guitar.userData.id), toL = (x) => qrot(inv(p.gq), sub(x, p.gp)).map(v => v / p.gs), part = p.part;
        for (const k of 'LR') { const A = p.P[k].w; const E = toL(P[JI['fore' + k]]), H = toL(P[JI['hand' + k]]); let deep = 0; for (let j = 2; j <= 10; j++) { const c = E.map((x, m) => x + (H[m] - x) * j / 10); const rad = .030 / p.gs; if (inside(g.O, c[0], c[1])) deep = Math.max(deep, Math.min(.021 + rad - c[2], c[2] + .021 + rad)); } q['deep' + k] = Math.max(q['deep' + k] || 0, deep); if (deep > .012) { q['in' + k] = (q['in' + k] || 0) + dt; q['in' + k + 'move'] ??= p.move?.name || 'groove'; } void A; }
        if (p.P.L.w < .01 && !p.P.gfree && !p.P.pump) { let used = 0, best = 0; for (let f = 0; f < 4; f++) { const j = JI[FINGERS[f] + '3L'], F = b.handL.f[FINGERS[f]], tip = toL(sub(P[j], qrot(b.w[j], F.dir.map(x => -x * F.len[2])))); st['tip' + f] = tip; used++; void best; } if (o.fret) o.fret(r, p, t, dt, [0, 1, 2, 3].map(f => st['tip' + f]), s); }
      }
    }
    // sticks: where is the tip when a stroke lands?
    const dr = band.performers.drums; for (const k of 'LR') { const h = dr.prev?.[k], T = kit.stick[k], tip = sub(T.p, qrot(T.q, [-.346, 0, 0])); if (h && h !== stick[k]) { stick[k] = h; if (h.d !== 'click' && s.beat - h.b < .2) { const g = DRUMS[h.d] || CYMBALS[h.d]; D.hits++; const c = sub(tip, g.p), out = Math.hypot(c[0], c[2]) - g.r; D.miss.push(Math.max(0, out)); D.high = Math.max(D.high || 0, c[1]); (D.y ||= []).push(c[1]); } } for (const d in DRUMS) if (d !== 'kick') { const g = DRUMS[d], c = sub(tip, g.p), y = dot(c, g.n); if (Math.hypot(...sub(c, g.n.map(v => v * y))) < g.r * .95 && y < -.02 && y > -g.len) { D.under = (D.under || 0) + dt; D.deep = Math.max(D.deep || 0, -y); } } }
  } });
  ms.sort((a, b) => a - b); return { cast: band.cast, R, D: { hits: D.hits, off: Math.max(0, ...D.miss), high: D.high, yMean: (D.y || [0]).reduce((a, b) => a + b, 0) / (D.y?.length || 1), under: D.under || 0, deep: D.deep || 0 }, ms: ms[ms.length >> 1], p99: ms[ms.length * .99 | 0], mean: ms.reduce((a, b) => a + b, 0) / ms.length, band };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = (x, n = 2) => (x ?? 0).toFixed(n); for (const v of (process.argv[2] || Object.keys(VILLAINS).join()).split(',')) {
    const a = await audit({ villain: v }); console.log(`\n${v}: ${f(a.mean, 3)} ms mean, ${f(a.ms, 3)} median, ${f(a.p99, 3)} p99 | drums ${a.D.hits} strokes, tip off the rim ${f(a.D.off * 1000, 0)} mm, above at landing mean ${f(a.D.yMean * 1000, 0)} max ${f(a.D.high * 1000, 0)} mm, inside a drum ${f(a.D.under)} s, ${f(a.D.deep * 1000, 0)} mm`);
    for (const r in a.R) { const q = a.R[r]; console.log(`  ${r.padEnd(6)} ${a.cast[r].padEnd(8)} planted feet slid ${f(q.slide)} m, peak ${f(q.slideMax)} m/s @${f(q.slideAt)} | elbow swing ${f(q.elbowMax, 0)} rad/s ${q.elbowSide || ''} @${f(q.elbowAt)} ${q.elbowMove || ''} (${q.elbowBig} frames) | hand jerk ${f(q.handStep, 1)} m/s ${q.handSide} @${f(q.handAt)} ${q.handMove || ''} | head ${f(q.headStep, 0)} @${f(q.headAt)} ${q.headMove || ''} | through guitar L ${f(q.inL)} s ${f((q.deepL || 0) * 1000, 0)} mm ${q.inLmove || ''}, R ${f(q.inR)} s ${f((q.deepR || 0) * 1000, 0)} mm ${q.inRmove || ''}`); }
  }
}
