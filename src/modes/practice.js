import { clamp } from '../core/math.js';
import { bisect } from '../core/math.js';
import { settings } from '../core/settings.js';
import { latestLog } from './attach.js';
import { mmss } from './songs.js';
import { plural } from './text.js';

export const MIN_SPEED = .4, CLEAN = 95;
const MASTERED = .88, GOOD = [[.02, 'Never tried'], [.3, 'Rough'], [.55, 'Getting there'], [.75, 'Solid'], [MASTERED, 'Nearly yours'], [2, 'Yours']];
export const masteryText = (m, passes) => !passes ? 'Never tried' : GOOD.slice(1).find(([x]) => m < x)[1];
/** What one pass proves: accuracy counts steeply, slow passes count for less. */
export const passValue = (percent, speed) => Math.pow(clamp((percent - 45) / 55), 1.6) * (.45 + .55 * clamp((speed - MIN_SPEED) / (1 - MIN_SPEED)));
const step05 = (x) => Math.round(x * 20) / 20;

/**
 * Practice room. The UI opens it with a chart and prints view(); app.play(practice.request()) starts looping. After every pass the app calls
 * nextRate(plan, results), where plan is request.practice: it records mastery and decides the next speed.
 */
export class Practice {
  constructor({ profile, library } = {}) { this.profile = profile; this.library = library; this.s = null; this.lastPass = null; profile?.use('practice', this); }
  get v() { return this.profile.v.practice; }

  open({ meta, chart, difficulty = settings.v.lastDifficulty, track = 'guitar', drill = false }) {
    const notes = chart.tracks[track]?.[difficulty] || chart.tracks.guitar?.[difficulty] || [], sections = (chart.sections?.length ? chart.sections : [{ t: 0, end: chart.duration, name: 'The Song', kind: 'verse' }]).map((s, index) => ({ index, name: s.name, kind: s.kind, start: s.t, end: s.end, notes: notes.reduce((n, x) => n + (x.t >= s.t - .01 && x.t < s.end - .01 ? 1 : 0), 0) }));
    this.s = { songId: chart.songId || meta?.id, meta, chart, difficulty, track, sections, speed: 1, auto: { on: true, step: .05, passes: 2, clean: 0, target: CLEAN }, drills: this.#findDrills(chart, sections, difficulty, meta?.id || chart.songId), drill: -1 };
    this.lastPass = null; const weak = this.#weakest(); if (drill && this.s.drills.length) this.drill(); else if (weak) { this.select(weak.index, weak.index); this.s.speed = this.#startSpeed(weak); } else this.select(0, sections.length - 1); return this.view();
  }
  #key(songId, difficulty, track) { return `${songId}|${difficulty}${track === 'bass' ? '|bass' : ''}`; }
  #book() { const s = this.s; return this.v[this.#key(s.songId, s.difficulty, s.track)] || {}; }
  #mark(section) { return this.#book()[Math.round(section.start * 10)] || null; }
  #weakest() { const c = this.s.sections.filter(x => x.notes >= 4).map(x => ({ ...x, mark: this.#mark(x) })).filter(x => x.mark); return c.sort((a, b) => a.mark.m - b.mark.m)[0] || null; }
  #startSpeed(sec) { const m = this.#mark(sec); return !m ? .8 : m.m < .3 ? .6 : m.m < .55 ? .75 : m.m < .75 ? .9 : 1; }

  // ---------- the loop
  #beats() { return this.s.chart.tempo?.beats || []; }
  #bar() { const t = this.s.chart.tempo; return 60 / (t?.bpm || 120) * (t?.beatsPerBar || 4); }
  #snap(t) { const b = this.#beats(); if (b.length < 2) return t; const i = clamp(bisect(b, t), 0, b.length - 2); return t - b[i] < b[i + 1] - t ? b[i] : b[i + 1]; }
  /** Room to get your hands ready before the first note that counts. */
  #runUp() { return clamp(this.#bar(), 1.2, 2.5); }
  select(from, to = from) {
    const s = this.s, n = s.sections.length, a = clamp(Math.min(from, to), 0, n - 1), b = clamp(Math.max(from, to), 0, n - 1), A = s.sections[a], B = s.sections[b];
    s.loop = { start: Math.max(0, A.start - (a ? this.#runUp() : 0)), end: Math.min(B.end, s.chart.duration || B.end), from: a, to: b, label: a === b ? A.name : a === 0 && b === n - 1 ? 'The whole song' : `${A.name} to ${B.name}` }; s.drill = -1; s.auto.clean = 0; return this.view();
  }
  /** A-B loop in seconds. Both ends land on beats, and a loop is never shorter than one bar. */
  setLoop(start, end) {
    const s = this.s, max = s.chart.duration || Infinity; let a = clamp(this.#snap(Math.min(start, end)), 0, max), b = clamp(this.#snap(Math.max(start, end)), 0, max); if (b - a < this.#bar()) { b = Math.min(max, a + this.#bar()); a = Math.max(0, Math.min(a, b - this.#bar())); }
    s.loop = { start: a, end: b, from: -1, to: -1, label: `${mmss(a)} to ${mmss(b)}` }; s.drill = -1; s.auto.clean = 0; return this.view();
  }
  setSpeed(x) { this.s.speed = clamp(step05(x), MIN_SPEED, 1); this.s.auto.clean = 0; return this.view(); }
  setAuto(on, { step, passes } = {}) { const a = this.s.auto; a.on = !!on; if (step) a.step = clamp(step, .05, .25); if (passes) a.passes = clamp(Math.round(passes), 1, 5); a.clean = 0; return this.view(); }

  // ---------- drills
  /** Loops around the places where notes were missed last time, worst first. Without a note-by-note log it falls back to the weakest sections. */
  #findDrills(chart, sections, difficulty, songId) {
    const live = latestLog(), saved = this.profile.v.lastMisses, times = (saved?.songId === songId && saved.difficulty === difficulty ? saved.times : live?.songId === songId && live.difficulty === difficulty ? live.misses : []).slice().sort((a, b) => a - b), b = chart.tempo?.beats || [], bar = 60 / (chart.tempo?.bpm || 120) * (chart.tempo?.beatsPerBar || 4), groups = [];
    for (const t of times) { const g = groups.at(-1); if (g && t - g.at(-1) < Math.max(3, bar * 1.5) && t - g[0] < 14) g.push(t); else groups.push([t]); }
    const at = (t) => sections.findLast(s => s.start <= t + .01) || sections[0], snap = (t) => { if (b.length < 2) return t; const i = clamp(bisect(b, t), 0, b.length - 2); return t - b[i] < b[i + 1] - t ? b[i] : b[i + 1]; };
    let out = groups.map(g => { const start = Math.max(0, snap(g[0] - Math.max(1.2, bar))), end = Math.min(chart.duration || Infinity, Math.max(snap(g.at(-1) + bar * .75), start + Math.max(4, bar * 2))); return { start, end, misses: g.length, weight: g.length / Math.sqrt(end - start), sec: at(g[0]) }; }).sort((x, y) => y.weight - x.weight).slice(0, 6);
    if (!out.length) { const book = this.v[this.#key(songId, difficulty, 'guitar')] || {}; out = sections.map(s => ({ s, m: book[Math.round(s.start * 10)] })).filter(x => x.m && x.m.m < .75 && x.s.notes >= 4).sort((x, y) => x.m.m - y.m.m).slice(0, 4).map(({ s }) => ({ start: Math.max(0, s.start - bar), end: s.end, misses: 0, sec: s })); }
    const n = {}; return out.map((d, index) => { n[d.sec.name] = (n[d.sec.name] || 0) + 1; return { index, label: n[d.sec.name] > 1 ? `${d.sec.name}, again` : d.sec.name, start: d.start, end: d.end, misses: d.misses, text: d.misses ? `${plural(d.misses, 'miss', 'misses')} between ${mmss(d.start)} and ${mmss(d.end)}` : `Your weakest section, ${mmss(d.start)} to ${mmss(d.end)}` }; });
  }
  drill(i = 0) { const s = this.s, d = s.drills[i]; if (!d) return this.view(); s.loop = { start: d.start, end: d.end, from: -1, to: -1, label: `Drill: ${d.label}` }; s.drill = i; s.speed = d.misses >= 6 ? .6 : d.misses >= 3 ? .7 : .8; s.auto.on = true; s.auto.clean = 0; return this.view(); }
  nextDrill() { return this.drill((this.s.drill + 1) % Math.max(1, this.s.drills.length)); }

  // ---------- playing
  request() {
    const s = this.s, a = s.auto; return { songId: s.meta?.id || s.songId, difficulty: s.difficulty, track: s.track, mode: 'practice', modifiers: [], loadout: [], practice: { start: s.loop.start, end: s.loop.end, rate: s.speed, autoSpeed: a.on, loop: true, step: a.step, passes: a.passes, target: a.target, clean: 0, count: 0, label: s.loop.label, drill: s.drill }, context: { kind: 'practice', title: `${s.meta?.title || 'Practice'}: ${s.loop.label}` } };
  }
  /**
   * After each pass. `plan` is request.practice and keeps the running count, `r` the session's results for the pass.
   * @returns {number} the speed for the next pass
   */
  nextRate(plan, r) {
    const rate = plan.rate || 1, target = plan.target || CLEAN, need = plan.passes || 2, step = plan.step || .05, judged = (r.hits || 0) + (r.misses || 0), percent = judged ? r.hits / judged * 100 : 0, clean = judged > 0 && percent >= target; let next = rate, text; plan.count = (plan.count || 0) + 1;
    this.#record({ songId: r.songId, difficulty: r.difficulty, track: r.track, sections: r.sections || [], rate, start: plan.start, end: plan.end });
    if (!judged) text = 'Nothing played that time. Take a breath.';
    else if (clean) {
      plan.clean = (plan.clean || 0) + 1; plan.rough = 0; const v = this.profile.v; if (rate >= .995) { v.counters.practiceClean = (v.counters.practiceClean || 0) + 1; this.profile.checkAchievements(); }
      if (rate >= .995) text = plan.clean >= need ? 'Clean at full speed, again. This one is yours.' : 'Clean, at full speed.'; else if (!plan.autoSpeed) text = 'Clean. Nudge the speed up when you are ready.'; else if (plan.clean >= need) { next = Math.min(1, step05(rate + step)); plan.clean = 0; text = `Clean. Up to ${Math.round(next * 100)}%.`; } else text = `Clean. ${plural(need - plan.clean, 'more like that', 'more like that')} and it speeds up.`;
    } else {
      plan.clean = 0; plan.rough = percent < 70 ? (plan.rough || 0) + 1 : 0; if (plan.autoSpeed && plan.rough >= 3 && rate > MIN_SPEED + .01) { next = Math.max(MIN_SPEED, step05(rate - step * 2)); plan.rough = 0; text = `Easing off to ${Math.round(next * 100)}%. Slow is smooth.`; } else text = percent >= target - 6 ? 'So close.' : percent >= 75 ? 'Better. Watch the start of it.' : 'Again. It is only a loop, it has nowhere to be.';
    }
    this.lastPass = { count: plan.count, percent: Math.round(percent * 10) / 10, hits: r.hits || 0, misses: r.misses || 0, clean, rate, next, text }; if (this.s) { this.s.speed = next; this.s.auto.clean = plan.clean || 0; } this.profile.touch(); this.profile.emit('practicePass', this.lastPass); return next;
  }
  /** Normal plays teach the practice room too. */
  absorb({ r, songId, difficulty, track }) { if (r.sections.length && songId !== 'live') this.#record({ songId, difficulty, track, sections: r.sections, rate: 1, start: -1, end: Infinity }); }
  #record({ songId, difficulty, track = 'guitar', sections, rate, start, end }) {
    if (!songId || !difficulty) return; const book = this.v[this.#key(songId, difficulty, track)] ??= {};
    for (const x of sections) {
      const total = x.total || 0; if (total < 3 || x.t < start - .5 && x.end <= start + 3 || x.t >= end - .1) continue; const whole = x.t >= start - .05 && x.end <= end + .05, percent = (x.hits ?? 0) / total * 100, val = passValue(percent, rate) * (whole ? 1 : .8), k = Math.round(x.t * 10), m = book[k] ??= { m: 0, best: 0, speed: 0, passes: 0, trend: [], at: 0 };
      m.m = clamp(m.passes ? m.m + (val - m.m) * (val > m.m ? .5 : .25) : val * .8); m.passes++; m.at = this.profile.now(); m.best = Math.max(m.best, Math.round(percent * 10) / 10); if (percent >= CLEAN) m.speed = Math.max(m.speed, rate); m.trend.push(Math.round(percent)); if (m.trend.length > 12) m.trend.shift();
    }
    if (!Object.keys(book).length) delete this.v[this.#key(songId, difficulty, track)];
  }
  record() { return null; }

  // ---------- view
  view() {
    const s = this.s; if (!s) return null; const secs = s.sections.map(x => { const m = this.#mark(x); return { ...x, length: x.end - x.start, lengthText: mmss(x.end - x.start), mastery: m?.m || 0, masteryText: x.notes ? masteryText(m?.m || 0, m?.passes) : 'Nothing to play', best: m ? m.best : null, bestSpeed: m?.speed || 0, passes: m?.passes || 0, trend: m?.trend || [], selected: s.loop.from >= 0 && x.index >= s.loop.from && x.index <= s.loop.to }; });
    const real = secs.filter(x => x.notes), total = real.reduce((n, x) => n + x.notes, 0), mastery = total ? real.reduce((n, x) => n + x.mastery * x.notes, 0) / total : 0, weak = real.filter(x => x.passes).sort((a, b) => a.mastery - b.mastery)[0], a = s.auto;
    const advice = !real.some(x => x.passes) ? 'Play the whole song once, or pick a section. Everything you do is remembered here.' : weak.mastery >= MASTERED ? 'Nothing left to teach you here. Go and hurt somebody with it.' : `Weakest: ${weak.name} (best ${Math.round(weak.best)}%). Try it at ${Math.round(this.#startSpeed(weak) * 100)}%.`;
    return { songId: s.songId, title: s.meta?.title || '', difficulty: s.difficulty, track: s.track, duration: s.chart.duration, sections: secs, loop: { ...s.loop, text: `${mmss(s.loop.start)} to ${mmss(s.loop.end)}` }, speed: s.speed, speedText: `${Math.round(s.speed * 100)}%`, minSpeed: MIN_SPEED, auto: { ...a, text: a.on ? `${plural(a.passes, 'clean pass', 'clean passes')} (${a.target}%) and it speeds up by ${Math.round(a.step * 100)}%` : 'Speed stays where you put it' }, drills: s.drills, drill: s.drill, mastery, masteryText: `${Math.round(mastery * 100)}% yours`, advice, lastPass: this.lastPass };
  }
}
