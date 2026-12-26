// Precision, recall, notes needed and false alarms of the combo detective, over many simulated players. node test/brain-eval.mjs [seeds]
import { Memory, OUT } from '../src/training/brain/memory.js';
import { Combos, anatomy, kin, scan } from '../src/training/brain/combos.js';
import { FACETS, T, facetIndex, gramKey, letters, unpackKey } from '../src/training/brain/features.js';
import { rng } from '../src/core/rng.js';
import { SimPlayer, arraysOf, demoCharts, makeSong, parseGram, perform, plantProblem } from './brain-sim.mjs';

export const nameKey = (key) => key < 0 ? FACETS[-1 - key].id : (() => { const u = unpackKey(key); return ['', '', '>', '*', 'rhythm ', 'held '][u.type] + (u.type === T.RHYTHM ? u.codes.join('-') : u.codes.map(c => letters(c & 31) + ['', 'h', 't', '%'][c >> 5]).join(' ')); })();
export const keyOfGram = (s) => gramKey(T.LAST, parseGram(s).map((n, i) => n.lanes | (i ? n.kind : 0) << 5)), facetKey = (id) => -1 - facetIndex(id);
/** A shelf of songs, like a small library: invented ones at different tempos plus the house band. */
export function shelf(seed, { plant = [], n = 8, demos = true, level = 'expert', ...song } = {}) {
  const out = []; for (let i = 0; i < n; i++) { const c = makeSong(seed * 50 + i, { plant, ...song }); out.push({ c, A: arraysOf(c, 'expert') }); }
  if (demos) for (const c of demoCharts().slice(0, 3)) out.push({ c, A: arraysOf(c, level === 'expert' ? 'hard' : level) }); return out;
}
/** Plays `songs` songs from the shelf; asks for the nemeses after each. truth(record) says whether a report is right. */
export function evening({ seed, songs = 20, lib, player, truth, day0 = 20000 }) {
  /** How much worse than its surroundings a pattern really is for this player. */
  const real = (key) => { let a = 0, b = 0, n = 0; for (const { A } of lib) scan(A, new Map([[key, 1]]), (v, i) => { const q = P.quirks; a += P.risk(A, i); P.quirks = 0; b += P.basic(A, i); P.quirks = q; n++; }); return n ? { risk: a / n, base: b / n, n } : { risk: 0, base: 0, n: 0 }; };
  let now = day0 * 864e5 + 72e6; const m = new Memory({ now: () => now }), combos = new Combos(m), r = rng(seed * 31 + 5), P = new SimPlayer({ seed, ...player }); let notes = 0, found = -1, secs = 0, planted = 0, fails = 0; const alarms = new Set(), trail = []; let firstAt = -1;
  for (let s = 0; s < songs; s++) {
    const { c, A } = r.pick(lib), o = perform(P, A, { log: m.log, features: m.features, songId: c.songId, day: m.today, onNote: (li) => combos.note(li) }); notes += o.notes; secs += c.duration + 20; now += (c.duration + 40) * 1000; planted += o.planted; fails += o.fails;
    const list = combos.nemeses(12), rec = list.map(v => combos.find(v.id)); if (truth && found < 0 && rec.some(truth)) found = planted; if (truth && firstAt < 0 && rec.some(truth)) firstAt = notes; for (const x of rec) if (!truth || !truth(x)) alarms.add(x.key); trail.push(rec.length);
  }
  const rec = combos.nemeses(12).map(v => combos.find(v.id)); return { real, m, combos, rec, notes, found: firstAt, foundAfterFails: found, alarms, hours: secs / 3600, planted, fails, right: truth ? rec.filter(truth).length : 0, wrong: truth ? rec.filter(x => !truth(x)).length : rec.length };
}
/** A combination that really occurs in these songs, not too rarely: [gram string, count]. */
export function pickGram(lib, r, k, { min = 14, max = 200, kinds = null } = {}) {
  const n = new Map(); for (const { A } of lib) for (let i = k - 1; i < A.n; i++) { let ok = true, s = []; for (let j = i - k + 1; j <= i; j++) { if (j > i - k + 1 && (!A.gap[j] || A.gap[j] > 700)) ok = false; s.push(letters(A.lanes[j]) + (j > i - k + 1 ? ['', 'h', 't', '%'][A.kind[j]] : '')); } if (ok && !s.join('').includes('%') && new Set(s.map(x => x.replace(/[ht]/, ''))).size > 1) { const g = s.join(' '); n.set(g, (n.get(g) || 0) + 1); } }
  const c = [...n].filter(([g, x]) => x >= min && x <= max && (!kinds || kinds(g))); return c.length ? r.pick(c) : null;
}
export const gramTruth = (gram) => { const key = keyOfGram(gram); return (rec) => kin(rec.key, key) || shapeOf(rec.key, gram); };
const shapeOf = (key, gram) => { if (key < 0) return false; const u = unpackKey(key); if (u.type !== T.SHAPE) return false; const n = parseGram(gram).slice(-u.k), low = Math.min(...n.map(x => x.lanes & -x.lanes)); return n.length === u.k && n.every((x, i) => x.lanes / low === (u.codes[i] & 31) && (!i || x.kind === u.codes[i] >> 5)); };

const median = (a) => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN;
if (process.argv[1]?.endsWith('brain-eval.mjs')) {
  const seeds = +(process.argv[2] || 10), only = process.argv[3], rows = [];
  const scen = {
    'no problem, good player': (s) => ({ lib: shelf(s) }),
    'no problem, struggling': (s) => ({ lib: shelf(s), player: { cap: 7.5, floor: .04, sd: 26 } }),
    'no problem, beginner on easy charts': (s) => ({ lib: shelf(s, { nL: 4, hopo: 0, dense: .2, level: 'medium' }), player: { cap: 6, floor: .05, sd: 32, bias: 14 } }),
    'no problem, uneven hands': (s) => ({ lib: shelf(s), player: { quirks: .5, floor: .025, cap: 10 } }),
    '3 notes, steps fine, any speed': (s, r) => { const lib = shelf(s), g = pickGram(lib, r, 3); return { lib, player: { problems: [{ gram: g[0], hi: r.range(.4, .75), how: OUT.LATE }] }, truth: gramTruth(g[0]) }; },
    '3 notes, breaks above a speed': (s, r) => { const lib = shelf(s, { n: 12 }), g = pickGram(lib, r, 3, { min: 24 }); return { lib, songs: 26, v90: r.range(3.5, 6), player: { problems: [{ gram: g[0], hi: .8, v90: 0 }] }, truth: gramTruth(g[0]) }; },
    '2 notes, a move': (s, r) => { const lib = shelf(s), g = pickGram(lib, r, 2, { min: 25, max: 300, kinds: g => /^[GRYBO] [GRYBO]$/.test(g) }); return { lib, player: { problems: [{ gram: g[0], hi: r.range(.35, .6), how: OUT.LATE, late: 12 }] }, truth: gramTruth(g[0]) }; },
    'chord change, wrong shape': (s, r) => { const lib = shelf(s, { chords: .5 }), g = pickGram(lib, r, 2, { min: 10, kinds: g => /^[GRYBO]{2} [GRYBO]{2}$/.test(g) }); if (!g) return null; return { lib, player: { problems: [{ gram: g[0], hi: .65, how: OUT.WRONG, instead: parseGram(g[0])[0].lanes }] }, truth: gramTruth(g[0]), instead: parseGram(g[0])[0].lanes }; },
    'one pull-off not caught': (s, r) => { const lib = shelf(s, { hopo: .5 }), g = pickGram(lib, r, 2, { min: 14, kinds: g => { const n = parseGram(g); return n[1].kind === 1 && n[1].lanes < n[0].lanes; } }); if (!g) return null; return { lib, player: { problems: [{ gram: g[0], hi: .6, how: OUT.UNCAUGHT }] }, truth: gramTruth(g[0]) }; },
    '4 notes, middle one fails': (s, r) => { const lib = shelf(s), g = pickGram(lib, r, 4, { min: 14 }); if (!g) return null; const short = g[0].split(' ').slice(0, 3).join(' '); return { lib, player: { problems: [{ gram: g[0], at: 2, hi: .65, how: OUT.LATE }] }, truth: (rec) => { const k = keyOfGram(g[0]), u = rec.key >= 0 && unpackKey(rec.key); return kin(rec.key, keyOfGram(short)) || (u && u.type === T.AHEAD && u.codes.join() === unpackKey(k).codes.slice(-u.k).join()); } }; },
    'orange itself': (s, r) => ({ lib: shelf(s), player: { problems: [{ when: (A, i) => !!(A.lanes[i] & 16), hi: r.range(.18, .35), how: OUT.LATE }] }, truth: (x) => x.key === facetKey('lane:O') }),
    'all pull-offs': (s) => ({ lib: shelf(s, { hopo: .5 }), player: { problems: [{ when: (A, i) => A.kind[i] === 1 && A.lanes[i] < A.lanes[i - 1], hi: .4, how: OUT.UNCAUGHT }] }, truth: (x) => x.key === facetKey('hopo:down') }),
    'two combos at once': (s, r) => { const lib = shelf(s), a = pickGram(lib, r, 3), b = pickGram(lib, r, 3), ta = gramTruth(a[0]), tb = gramTruth(b[0]); return { lib, player: { problems: [{ gram: a[0], hi: .6 }, { gram: b[0], hi: .6, how: OUT.WRONG, instead: 3 }] }, truth: (x) => ta(x) || tb(x), both: [ta, tb] }; },
  };
  for (const [name, make] of Object.entries(scen)) {
    if (only && !name.includes(only)) continue; let tp = 0, fp = 0, fn = 0, runs = 0, al = 0, hrs = 0, ms = 0; const at = [], pf = [], speedErr = [], lines = []; let insOk = 0, insN = 0, acc = 0, just = 0, seen = 0, seenHit = 0;
    for (let s = 1; s <= seeds; s++) {
      const r = rng(s * 977 + name.length), o = make(s, r); if (!o) continue; runs++; if (o.v90) o.player.problems[0].v90 = o.v90; if (process.env.QUIRKS && o.truth) o.player = { quirks: +process.env.QUIRKS, floor: .025, cap: 10, ...o.player }; const e = evening({ seed: s, ...o }); hrs += e.hours; al += e.alarms.size;
      if (o.truth) { const need = o.both ? o.both.filter(t => e.rec.some(t)).length : e.right > 0 ? 1 : 0; tp += need; fn += (o.both ? 2 : 1) - need; fp += e.wrong; if (e.found > 0) { at.push(e.found); pf.push(e.foundAfterFails); } const hit = e.rec.find(o.truth); if (o.v90 && hit) speedErr.push(Math.log2(hit.breaks / o.v90)); if (o.instead && hit) { insN++; if (hit.instead === o.instead) insOk++; } } else fp += e.wrong;
      for (const x of e.rec) if (!o.truth || !o.truth(x)) { const q = e.real(x.key); acc++; if (q.risk - q.base > .05 && q.risk > 1.5 * q.base) just++; } if (o.truth && !o.both && e.planted >= 10) { seen++; if (e.right) seenHit++; }
      const t = performance.now(); e.m.job = null; e.m.result = null; e.m.think(); ms += performance.now() - t; if (seeds <= 12 || process.argv[4]) lines.push(`   ${s}: ${e.notes} notes ${(100 * e.fails / e.notes).toFixed(1)}% missed${o.truth ? `, planted ${o.player.problems.map(p => p.gram || 'rule').join(' | ')} (${e.planted} misses${o.v90 ? ', v90 ' + o.v90.toFixed(1) : ''}), found after ${e.found} notes / ${e.foundAfterFails} misses` : ''} → ${e.rec.map(x => (o.truth ? (o.truth(x) ? '+' : '!') : '!') + nameKey(x.key) + ` ${(x.actual * 100).toFixed(0)}%v${(x.expected * 100).toFixed(0)}% @${x.breaks.toFixed(1)} s${x.sure.toFixed(2)}` + (o.truth?.(x) ? '' : ` [really ${(100 * e.real(x.key).risk).toFixed(0)}% v ${(100 * e.real(x.key).base).toFixed(0)}%, n ${x.n} f ${x.fails} cost ${x.cost.toFixed(1)}]`)).join(', ') || '-'}`);
    }
    console.log(`${name}: ${runs} players` + (tp + fn ? ` · recall ${tp}/${tp + fn} · precision ${tp + fp ? (100 * tp / (tp + fp)).toFixed(0) : '-'}% · found after median ${median(at)} notes, ${median(pf)} planted misses` : ` · still accused at the end: ${fp}`) + ` · false alarms ${(al / hrs).toFixed(2)}/h` + (speedErr.length ? ` · speed error median ${(100 * (2 ** median(speedErr.map(Math.abs)) - 1)).toFixed(0)}%, bias ${(100 * (2 ** (speedErr.reduce((a, b) => a + b, 0) / speedErr.length) - 1)).toFixed(0)}%` : '') + (insN ? ` · wrong shape named ${insOk}/${insN}` : '') + (seen && seen < runs ? ` · with ten or more planted misses ${seenHit}/${seen}` : '') + (acc ? ` · ${acc} unplanted accusations, ${just} of them true all the same` : '') + ` · full look ${(ms / runs).toFixed(0)} ms`); if (process.argv[4] || seeds <= 12) console.log(lines.join('\n'));
  }
}
