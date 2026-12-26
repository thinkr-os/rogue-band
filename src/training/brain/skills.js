import { clamp } from '../../core/math.js';
import { FAIL, FLAG, KEEP } from './log.js';
import { FACETS, F_SLOTS, N_FACETS, SLOTS, facetIndex } from './features.js';
import { Baseline } from './causes.js';
import { BINS, binOf, fitCurve, paceOf } from './curve.js';
import { scan } from './combos.js';
import { FACET_TEXT, cap, facetName, list, speedText } from './words.js';

const sig = (x) => 1 / (1 + Math.exp(-x)), GROUPS = [['technique', 'Technique'], ['lane', 'Frets'], ['move', 'Moves between frets'], ['hand', 'The fretting hand'], ['chord', 'Chords'], ['shape', 'Chord shapes'], ['rhythm', 'Rhythm'], ['stamina', 'Staying power'], ['sustain', 'Held notes']];
const TOP = 11, LOW = 1.5;                                  // notes a second that count as level 1 and level 0
export const levelOf = (pace) => clamp(Math.log2(Math.max(.1, pace) / LOW) / Math.log2(TOP / LOW));
const MIN_TRIES = 25;

/**
 * What this player can do in general. Learned from every note in every mode; a facet is only called weak when the detective (causes.js) needed it
 * to explain misses, so a good player with nothing wrong hears exactly that.
 */
export class Skills {
  constructor(memory, combos) { this.m = memory; this.combos = combos; this.history = {}; this.cache = null; }
  /** Attaches to any GameSession. Returns {detach()}. */
  observe(session, { songId, mode, flags } = {}) { return this.m.attach(session, { songId, mode, flags }); }

  #read() {
    this.m.think(Infinity, this.m.result ? 40 : 1); const { log, features } = this.m, total = log.total, today = this.m.today; if (this.cache && this.cache.today === today && (this.cache.total === total || (this.m.lazy && total - this.cache.total < 120))) return this.cache;
    const n = log.n, base = new Baseline(this.m.beta), segW = log.segs.map(s => .5 ** (Math.max(0, today - s.day) / 12)), F = Array.from({ length: N_FACETS }, () => null), fresh = (total - n);
    let after = [0, 0, 0, 0], off = 0, off2 = 0, on = 0, W = 0, bad = 0, strummed = 0, legato = 0, cut = 0, held = 0; const allN = new Float64Array(BINS), allF = new Float64Array(BINS);
    for (let i = 0; i < n; i++) {
      const fl = log.flags[i]; if (fl & FLAG.MUTE) continue; const w = segW[log.seg[i]] * .5 ** ((n - i) / KEEP) * (fl & FLAG.SHAKY ? .4 : 1), y = FAIL[log.out[i]], g = log.gap[i], prev = i && g ? FAIL[log.out[i - 1]] === 1 : false, b = g ? binOf(1000 / g) : 0, p = Math.max(.02, sig(base.table[Baseline.cell(log, i)]));
      if (i && g && g < 1500) { after[prev ? 2 : 0] += w; if (y) after[prev ? 3 : 1] += w; } if (!y && log.kind[i] !== 3) { off += w * log.off[i]; off2 += w * log.off[i] ** 2; on += w; } if (log.kind[i] === 1 && !y) (fl & FLAG.TAPPED) ? legato += w : strummed += w; if (log.dur[i] > 12 && !y && log.kind[i] !== 3) { held += w; if (fl & FLAG.CUT) cut += w; }
      const k = prev && y ? w * .3 : w; W += w; bad += w * y; allN[b] += k; allF[b] += k * y;
      for (let q = i * SLOTS, e = q + F_SLOTS; q < e; q++) { const id = features.ids[q]; if (id < 0) break; const f = F[id] ??= { n: new Float64Array(BINS), f: new Float64Array(BINS), w: 0, y: 0, p: 0, tries: 0, new: [0, 0], old: [0, 0], t: 0, tn: 0 }; f.n[b] += k; f.f[b] += k * y; f.w += k; f.y += k * y; f.p += k * p; f.tries++; if (!y) { f.t += k * log.off[i]; f.tn += k; } const h = i > n * .62 ? f.new : f.old; h[0] += k; h[1] += k * (y - p); }
    }
    const bias = on ? off / on : 0; return this.cache = { total, today, F, base, W, rate: W ? bad / W : 0, after, bias, spread: on > 20 ? Math.sqrt(Math.max(0, off2 / on - bias * bias)) : 0, on, legato, strummed, cut, held, all: { n: allN, f: allF }, fresh, curves: new Map() };
  }
  #curve(c, key, n, f) { let v = c.curves.get(key); if (!v) c.curves.set(key, v = fitCurve(n, f, new Float64Array(BINS).fill(.015))); return v; }
  /** Notes a second the hands hold nine times out of ten, all in all. Never much more than was really played: nobody holds twenty a second for never having failed at eight. */
  get pace() { const c = this.#read(); if (c.W < 40) return 0; return Math.min(this.#curve(c, 'all', c.all.n, c.all.f).breaks, this.fastest * 1.1); }
  /** The quickest notes a second there is real evidence for. */
  get fastest() { const c = this.#read(), need = clamp(c.W * .02, 6, 14); let s = 0; for (let b = BINS - 1; b > 0; b--) if ((s += c.all.n[b]) >= need) return paceOf(b); return paceOf(0); }

  /**
   * View-model for the profile screen. Facet: {id, group, name, level 0..1, speed, open (never failed fast enough to know the limit), sure 0..1, trend -1..1,
   * state:'weak'|'strong'|'fine'|'unknown', text, tries, actual, expected, history}
   */
  profile() {
    const c = this.#read(), total = this.m.log.total, enough = total >= 350, weak = new Map(); for (const r of this.combos?.records || []) if (r.key < 0 && r.state !== 'beaten' && r.sure >= .6) weak.set(-1 - r.key, r);
    const facets = []; for (let id = 0; id < N_FACETS; id++) {
      const def = FACETS[id], f = c.F[id]; if (def.id.startsWith('swap:') && !weak.has(id)) continue; const tries = f?.tries || 0; if (!tries && (def.group === 'move' || def.group === 'shape')) continue; const e = this.#facet(c, id, f, weak.get(id), enough); facets.push(e);
    }
    facets.push(...this.#measured(c, enough)); this.#remember(facets); const groups = GROUPS.map(([id, name]) => ({ id, name, facets: facets.filter(f => f.group === id) })).filter(g => g.facets.length), timing = this.timing(), known = facets.filter(f => f.state !== 'unknown');
    const pace = this.pace, strongest = known.filter(f => f.state === 'strong').sort((a, b) => b.level * b.sure - a.level * a.sure).slice(0, 4), weakest = this.weakest(5, { hints: false });
    return { notes: total, enough, accuracy: 1 - c.rate, pace, level: levelOf(pace), timing, groups, weakest, strongest, text: !enough ? this.combos?.evidence.text || 'Play a song and this fills itself.' : weakest.length ? `${weakest[0].text}` : `Nothing stands out. Your hands hold about ${speedText(pace)} notes a second.` };
  }
  #facet(c, id, f, r, enough) {
    const def = FACETS[id], n = f?.w || 0, sure = n / (n + 30), base = { id: def.id, group: def.group, name: facetName(def.id), tries: f?.tries || 0, history: this.history[def.id] || [] }; if (n < MIN_TRIES * .5 || !enough) return { ...base, level: 0, speed: 0, open: true, sure, trend: 0, state: 'unknown', actual: n ? f.y / n : 0, expected: 0, text: f?.tries ? 'Not enough yet to say anything honest.' : 'Not played yet.' };
    const cv = this.#curve(c, id, f.n, f.f), actual = f.y / n, expected = f.p / n; let top = 0; for (let b = 0; b < BINS; b++) if (f.n[b] > 1.5) top = b; const seen = paceOf(top), open = cv.breaks > seen * 1.05, speed = r ? r.breaks : Math.min(cv.breaks, seen * 1.25), z = (actual - expected) / Math.sqrt(Math.max(.02, expected) * (1 - expected) / n + 1e-4);
    const dn = f.new[0] > 12 && f.old[0] > 12 ? f.old[1] / f.old[0] - f.new[1] / f.new[0] : 0, se = Math.sqrt(.08 / Math.max(1, f.new[0]) + .08 / Math.max(1, f.old[0])), trend = Math.abs(dn) > 1.6 * se ? clamp(dn * 6, -1, 1) : 0, state = r ? 'weak' : z < -2.2 && f.tries > 60 || (open && speed > this.pace * 1.15 && f.tries > 60) ? 'strong' : 'fine', t = FACET_TEXT[def.id];
    return { ...base, level: levelOf(speed), speed, open, sure, trend, state, actual, expected, text: r ? this.combos.view(r).text : state === 'strong' ? t?.[2] || `Clean, up to ${speedText(speed)} notes a second.` : open ? `Fine at every speed so far, up to ${speedText(seen)} notes a second.` : `Holds up to ${speedText(speed)} notes a second.` };
  }
  /** Things that are not about hitting a note: letting go early, getting back in, the bar, the clock. */
  #measured(c, enough) {
    const out = [], add = (id, group, n, need, level, state, text, extra) => out.push({ id, group, name: FACET_TEXT[id][0], tries: Math.round(n), sure: n / (n + need), level: n < need || !enough ? 0 : clamp(level), speed: 0, open: true, trend: 0, state: n < need || !enough ? 'unknown' : state, actual: 0, expected: 0, history: this.history[id] || [], text: n < need || !enough ? 'Not enough yet to say anything honest.' : text, ...extra });
    const cut = c.held ? c.cut / c.held : 0; add('sustain', 'sustain', c.held, 15, 1 - cut * 2, cut > .22 ? 'weak' : cut < .05 ? 'strong' : 'fine', cut > .22 ? `You let go early on ${Math.round(cut * 100)}% of held notes.` : FACET_TEXT.sustain[2], { actual: cut });
    const s = this.m.sus, wh = s[2] ? s[3] / s[2] : 0; add('whammy', 'sustain', s[2], 12, wh, wh < .1 ? 'fine' : wh > .6 ? 'strong' : 'fine', wh < .1 ? 'The whammy bar is getting dusty. Long notes are what it is for.' : FACET_TEXT.whammy[2], { actual: wh });
    const a = c.after, p1 = a[2] ? a[3] / a[2] : 0, p0 = a[0] ? a[1] / a[0] : 0, over = p1 - p0; add('recover', 'stamina', a[2], 25, 1 - over * 2.2, over > .28 ? 'weak' : over < .08 ? 'strong' : 'fine', over > .28 ? `After a miss the next note goes too, ${Math.round(p1 * 100)} times in a hundred. Let it go and aim for the beat after.` : over < .08 ? FACET_TEXT.recover[2] : 'You recover about as fast as most.', { actual: p1, expected: p0 });
    const R = this.m.rolls, med = R.length ? [...R].sort((x, y) => x - y)[R.length >> 1] : 0, roll = out.length; add('roll', 'technique', R.length, 5, med / 11, med > 8.5 ? 'strong' : 'fine', `About ${speedText(med)} strums a second in a roll.`, { speed: med }); out[roll].id = 'roll:speed'; out[roll].name = 'Roll speed'; return out;
  }
  #remember(facets) { const day = this.m.today; for (const f of facets) { if (f.state === 'unknown' || !f.speed) continue; const h = this.history[f.id] ??= [], l = h[h.length - 1], v = +f.speed.toFixed(2); if (l && l[0] === day) l[1] = v; else h.push([day, v]); if (h.length > 12) h.shift(); f.history = h; } }
  timing() {
    const c = this.#read(), r = this.combos?.records.filter(x => x.timing && x.sure > .6) || [], b = c.bias, enough = c.on > 60; const where = r[0] ? this.combos.view(r[0]).text : '';
    return { biasMs: b, spreadMs: c.spread, sure: c.on / (c.on + 60), enough, state: !enough ? 'unknown' : c.spread > 34 ? 'loose' : c.spread < 16 ? 'tight' : 'fine', text: !enough ? 'Not enough hits yet to judge your timing.' : `${Math.abs(b) < 8 ? 'You sit right on the beat' : b > 0 ? `You drag a little, about ${Math.round(b)} ms` : `You rush a little, about ${Math.round(-b)} ms`}, give or take ${Math.round(c.spread)} ms.${where ? ' ' + where : ''}` };
  }
  /**
   * What to work on in general, worst first: {id, name, text, sure, cost, speed, needed, hint:false}. With hints on, a player without weak spots gets the next
   * steps instead, marked hint:true and worded as such.
   */
  weakest(n = 3, { hints = true } = {}) {
    const c = this.#read(), out = (this.combos?.records || []).filter(r => r.key < 0 && r.state !== 'beaten' && r.sure >= .6).sort((a, b) => b.cost - a.cost).map(r => { const v = this.combos.view(r); return { id: FACETS[-1 - r.key].id, combo: r.id, name: v.name, text: v.text, sure: r.sure, cost: r.cost, speed: r.breaks, needed: r.needed, hint: false }; });
    if (out.length >= n || !hints) return out.slice(0, n); const all = this.pace || 2.5, open = ['chord:change', 'hopo:down', 'hopo:up', 'rhythm:triplet', 'rhythm:sync', 'rhythm:16', 'jump:2', 'jump:3', 'chord', 'rhythm:offbeat', 'repeat', 'stream:12'];
    const cand = open.filter(id => !out.some(o => o.id === id)).map(id => { const f = c.F[facetIndex(id)], w = f?.w || 0; if (w < 8) return { id, v: 1.2, tried: false, speed: all * .7 }; const s = this.#curve(c, facetIndex(id), f.n, f.f).breaks; return { id, v: s / all + (id.startsWith('hopo') ? .1 : 0), tried: true, speed: s }; }).sort((a, b) => a.v - b.v);
    for (const x of cand) { if (out.length >= n) break; out.push({ id: x.id, combo: null, name: facetName(x.id), text: x.tried ? `The next step for you: ${facetName(x.id).toLowerCase()} above ${speedText(x.speed)} notes a second.` : `${facetName(x.id)}: hardly heard you play any so far.`, sure: 0, cost: 0, speed: x.speed, needed: x.speed * 1.2, hint: true }); } return out;
  }
  /** Facets that go well, for the parts of a session that should feel good. */
  strengths(n = 3) { const c = this.#read(), ids = ['strum', 'rhythm:8', 'rhythm:16', 'repeat', 'chord', 'hopo:up', 'hopo:down', 'rhythm:offbeat', 'chord:change', 'rhythm:triplet'], bad = new Set((this.combos?.records || []).filter(r => r.key < 0 && r.state !== 'beaten').map(r => FACETS[-1 - r.key].id)); return ids.map(id => { const f = c.F[facetIndex(id)]; return { id, name: facetName(id), v: f && f.w > 15 ? (f.p - f.y) / f.w + .02 : -9 }; }).filter(x => x.v > -5 && !bad.has(x.id)).sort((a, b) => b.v - a.v).slice(0, n); }

  /** Chance of missing each note of a chart or riff (arrays from chartArrays). why(record, sum) collects what it is due to. */
  risk(A, why = null) {
    const c = this.#read(), p = new Float32Array(A.n), rec = new Map(); for (let i = 0; i < A.n; i++) p[i] = Math.max(.012, sig(c.base.table[Baseline.cell(A, i)])); if (why) why.base = p.slice();
    for (const r of this.combos?.records || []) { if (r.state === 'beaten' || !(r.sure > .4) || r.asked && !(r.sure > .5)) continue; const o = this.combos.own(r); rec.set(r.key, { r, q: o.curve?.q, sum: 0, n: 0 }); }
    if (rec.size) scan(A, rec, (v, i) => { const pace = A.gap[i] ? 1000 / A.gap[i] : 1, q = Math.min(.95, (v.q ? v.q[binOf(pace)] : v.r.excess) * Math.min(1, v.r.sure + .1)); v.sum += q * (1 - p[i]); v.n++; p[i] = 1 - (1 - p[i]) * (1 - q); }); if (why) why.causes = [...rec.values()].filter(v => v.sum > .05).sort((a, b) => b.sum - a.sum); return p;
  }
  /**
   * How a song would go tonight. ready 0..1 (0.5 = you would scrape through, 0.9 = it is yours), percent = notes hit, sure 0..1.
   * holdingBack: [{id, name, text, share, combo?}] where share = part of the expected misses.
   */
  estimate(chart, difficulty = 'medium', { track = 'guitar', arrays = null } = {}) {
    const A = arrays || this.combos.arrays(chart, difficulty, track), why = {}, total = this.m.log.total; if (!A.n) return { ready: 0, percent: 0, sure: 0, holdingBack: [], text: 'Nothing to play here.', notes: 0 }; const p = this.risk(A, why); let miss = 0; for (const x of p) miss += x;
    const acc = 1 - miss / A.n; let worst = { t: 0, end: 0, percent: acc }; for (let i = 0, j = 0, s = 0; i < A.n; i++) { s += p[i]; while (A.notes[i].t - A.notes[j].t > 8) s -= p[j++]; const k = i - j + 1; if (k >= 8 && 1 - s / k < worst.percent) worst = { t: A.notes[j].t, end: A.notes[i].t, percent: 1 - s / k }; }
    const c = this.#read(), odd = []; for (const [id, text] of [['tap', 'taps'], ['hopo:down', 'pull-offs'], ['hopo:up', 'hammer-ons'], ['chord:three', 'three-note chords'], ['rhythm:triplet', 'triplets']]) { const f = c.F[facetIndex(id)]; if ((f?.w || 0) > 10) continue; let n = 0; const seen = new Map([[-1 - facetIndex(id), 1]]); scan(A, seen, () => n++); if (n > A.n * .03 && n > 5) odd.push({ id, text, n }); }
    const sure = total / (total + 500) * (1 - Math.min(.5, odd.reduce((s, o) => s + o.n, 0) / A.n)), held = this.pace; const back = why.causes.map(v => { const w = this.combos.view(v.r); return { id: v.r.id, combo: v.r.id, name: w.name, text: w.text, share: v.sum / miss, count: v.n }; });
    let fast = 0, nf = 0, chords = 0; for (let i = 0; i < A.n; i++) { const pace = A.gap[i] ? 1000 / A.gap[i] : 0; if (held && pace > held) { fast += why.base[i]; nf++; } else if (A.lanes[i] & (A.lanes[i] - 1)) chords += why.base[i]; } if (fast / miss > .12) back.push({ id: 'speed', name: 'Speed', text: `${nf} notes come faster than the ${speedText(held)} a second you hold today.`, share: fast / miss, count: nf }); if (chords / miss > .3) back.push({ id: 'chord', name: 'Chords', text: 'Mostly chords, and there are a lot of them.', share: chords / miss, count: 0 });
    for (const o of odd) back.push({ id: o.id, name: facetName(o.id), text: `${o.n} ${o.text}, and I have hardly heard you play any.`, share: 0, count: o.n, unknown: true }); back.sort((a, b) => b.share - a.share);
    const ready = clamp(sig((acc - .845) / .032) * .65 + sig((worst.percent - .72) / .06) * .35), text = total < 150 ? 'I have not heard enough of you to say.' : ready > .85 ? 'This one is yours.' : ready > .6 ? `Close.${back[0] ? ` ${back[0].name} is what is left.` : ''}` : ready > .35 ? `It would be a fight. ${back.length ? `${cap(list(back.slice(0, 2).map(b => b.name.toLowerCase())))} decide${back.length > 1 ? '' : 's'} it.` : ''}` : 'Not tonight. But that is what training is for.';
    return { ready: total < 60 ? 0 : ready, percent: acc * 100, worst, sure, holdingBack: back.slice(0, 6), text: text.replace('  ', ' '), notes: A.n, expectedMisses: miss, risk: p, arrays: A };
  }
  toJSON() { return { history: this.history }; }
  load(j) { this.history = {}; if (j?.history && typeof j.history === 'object') for (const [id, h] of Object.entries(j.history)) if ((facetIndex(id) >= 0 || Object.hasOwn(FACET_TEXT, id)) && Array.isArray(h)) { const ok = h.filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).slice(-12); if (ok.length) this.history[id] = ok; } this.cache = null; return this; }
}
