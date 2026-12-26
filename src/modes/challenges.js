import { rng, hash } from '../core/rng.js';
import { settings } from '../core/settings.js';
import { DIFFICULTIES } from '../core/types.js';
import { poolFor } from './songs.js';
import { drawContracts, contractInfo } from './contracts.js';
import { drawGoal, goalText, goalMet, goalValue, JOBS } from './goals.js';
import { TWISTS, TWIST, DISTRICTS } from './career/districts.js';
import { equip } from './attach.js';
import { dayKey, dayNumber, money, plural, num } from './text.js';

const NAMES = [['The', 'A', 'Another'], ['Crooked', 'Velvet', 'Unlicensed', 'Midnight', 'Suspicious', 'Second-Hand', 'Uninsured', 'Loud', 'Regrettable', 'Borrowed', 'Notorious', 'Damp'], ['Alibi', 'Getaway', 'Matinee', 'Handshake', 'Encore', 'Confession', 'Soundcheck', 'Inheritance', 'Ransom Note', 'Lullaby', 'Reunion', 'Omelette']];
const STAKES = { beginner: 70, easy: 95, medium: 130, hard: 175, expert: 230 }, KEEP = 60;

/** The daily: one song, one twist, three goals, the same all day. Plus three side jobs that anything you play can finish. */
export class Challenges {
  constructor({ profile, library }) { this.profile = profile; this.pool = poolFor(library); profile.library ??= library; profile.use('daily', this); profile.use('jobs', { track: (r, c) => this.track(r, c) }); this.profile.emit('challenges'); }
  get v() { return this.profile.v.challenges; }
  get today() { return dayKey(this.profile.now()); }
  #difficulty() { return this.profile.v.career.difficulty || settings.v.lastDifficulty; }

  // ---------- daily
  /** Drawn once per day from the calendar date, then kept, so adding music at noon does not change today's song. */
  #daily() {
    const day = this.today, d = this.v.daily; if (d?.day === day && TWIST[d.twist] && DISTRICTS.some(x => x.id === d.venue) && (this.pool.has(d.songId) || !this.pool.size)) return d; if (!this.pool.size) return null;
    const r = rng(`daily${day}`), from = this.pool.gigs(12), hist = this.profile.v.songs, recent = this.profile.v.history.slice(0, 12).map(h => h.songId), week = [0, 1, 2, 3, 4, 5, 6][new Date(this.profile.now()).getDay()];
    // The week has a shape: gentle on Monday, a showpiece on Saturday.
    const q = [.6, .25, .35, .45, .55, .7, .9][week]; let best = null, bc = Infinity; from.forEach((e, i) => { const c = Math.abs((from.length > 1 ? i / (from.length - 1) : .5) - q) * 6 + (recent.includes(e.id) ? 5 : 0) + (hist[e.id]?.plays ? .6 : 0) + (e.dur > 420 ? 2 : 0) + (hash(day + e.key) % 1000) / 1000 * 3; if (c < bc) { bc = c; best = e; } });
    const twist = r.pick(TWISTS), contracts = r() < .55 ? drawContracts(r, 1, { sting: week === 6 || week === 5 ? 2 : 1 }) : [], first = drawGoal(day + 'a', 'medium', .3, { modifiers: contracts }), second = drawGoal(day + 'b', 'medium', .65, { modifiers: contracts, not: [first.type] });
    return (this.v.daily = { day, songId: best.id, name: NAMES.map(n => r.pick(n)).join(' ').replace(/^A (?=[AEIOU])/, 'An '), twist: twist.id, contracts, goals: [{ type: 'stars', n: 3 }, first, second], done: [false, false, false], best: 0, venue: r.pick(DISTRICTS).id, difficulty: null });
  }
  #scale(g, difficulty) { return g.type === 'streak' ? { ...g, n: Math.max(15, Math.round(g.n * { beginner: .4, easy: .65, medium: 1, hard: 1.45, expert: 2 }[difficulty] / 5) * 5) } : g; }
  daily() {
    const d = this.#daily(); if (!d) return null; const diff = d.difficulty || this.#difficulty(), t = TWIST[d.twist], streak = this.#streak(), now = new Date(this.profile.now()), left = (new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 1000, met = d.done.filter(Boolean).length;
    return { date: d.day, title: d.name, text: `${t.name}: ${t.text}.`, song: this.pool.card(d.songId, diff), difficulty: diff, contracts: d.contracts.map(contractInfo), goals: this.#goals(d, diff), done: d.done[0], met, best: d.best, bestText: d.best ? num(d.best) : 'Not tried yet', streak, streakText: streak ? `${plural(streak, 'day')} in a row${d.done[0] ? '' : '. Do not stop now'}` : 'Finish one to start a run', resetsIn: `${Math.floor(left / 3600)} h ${Math.floor(left / 60) % 60} min` };
  }
  #pay(g, i, diff, day) { return Math.round((i === 0 ? STAKES[diff] + Math.min(7, this.#streak(day)) * 15 : goalValue(g) * 1.2 * STAKES[diff] / 130) / 5) * 5; }
  #streak(day = this.today) { const l = this.v.last; return l && dayNumber(day) - dayNumber(l) <= 1 ? this.v.streak : 0; }
  #goals(d, diff) { return d.goals.map((g, i) => { const cash = this.#pay(g, i, diff, d.day); return { text: goalText(this.#scale(g, diff)), done: d.done[i], cash, cashText: money(cash) }; }); }
  dailyRequest({ difficulty } = {}) {
    const d = this.#daily(); if (!d) throw new Error('Add some music first.'); const diff = DIFFICULTIES.includes(difficulty) ? difficulty : d.difficulty || this.#difficulty(), at = DISTRICTS.find(x => x.id === d.venue);
    return { songId: d.songId, difficulty: diff, mode: 'quickplay', modifiers: [...d.contracts], seed: hash('daily' + d.day), venue: at.venue, dressing: { ...at.dressing }, ...equip([TWIST[d.twist]], hash('daily' + d.day)), context: { kind: 'daily', day: d.day, title: `Daily: ${d.name}` } };
  }
  /** A song that started before midnight counts for the day it was started on. */
  record({ r, c, request }) {
    const d = this.v.daily, extra = [], lines = []; if (!d || d.day !== request.context.day) return { view: { kind: 'daily', title: 'Yesterday\'s news', lines: ['That daily has expired, but the score still counts.'], good: !r.failed } }; d.difficulty = c.difficulty; if (!r.failed) d.best = Math.max(d.best, r.score);
    const late = d.day !== this.today, streakWas = this.#streak(d.day); d.goals.forEach((g, i) => { const k = this.#scale(g, c.difficulty); if (d.done[i] || !goalMet(k, r)) return; const amount = this.#pay(g, i, c.difficulty, d.day); d.done[i] = true; extra.push({ id: 'daily', label: `Daily: ${goalText(k)}`, amount }); lines.push(`Done: ${goalText(k)}.`); if (i === 0) { this.v.streak = streakWas + 1; this.v.last = d.day; this.v.bestStreak = Math.max(this.v.bestStreak, this.v.streak); } });
    const t = this.v.days[d.day] ??= { done: false, best: 0, goals: 0, stars: 0 }; Object.assign(t, { done: d.done[0], best: Math.max(t.best, d.best), goals: d.done.filter(Boolean).length, stars: Math.max(t.stars, r.stars) }); const keys = Object.keys(this.v.days).sort(); while (keys.length > KEEP * 6) delete this.v.days[keys.shift()];
    const left = d.done.filter(x => !x).length; if (!r.failed) lines.push(left ? late ? 'Midnight. The rest of the goals have gone home.' : `${plural(left, 'goal')} left today.` : `All three. ${plural(this.v.streak, 'day')} in a row.`); else lines.push(late ? 'It is past midnight. There is a new one already.' : 'The daily stays open until midnight.');
    return { extra, headline: !left && lines.length > 1 ? 'Daily, Dealt With' : undefined, view: { kind: 'daily', title: d.name, lines, good: !r.failed, goals: this.#goals(d, c.difficulty) }, next: left && !late ? [{ id: 'daily', label: 'Go again for the rest', action: { type: 'play', request: this.dailyRequest({ difficulty: c.difficulty }) } }] : [] };
  }
  /** The last `n` days, oldest first. */
  calendar(n = 28) { const t = dayNumber(this.today), out = []; for (let i = n - 1; i >= 0; i--) { const d = new Date((t - i) * 86400000), key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`, x = this.v.days[key]; out.push({ date: key, day: d.getUTCDate(), today: i === 0, done: !!x?.done, goals: x?.goals || 0, stars: x?.stars || 0 }); } return out; }

  // ---------- side jobs
  #jobs() {
    const day = this.today; if (this.v.jobs?.day === day && Array.isArray(this.v.jobs.list)) return this.v.jobs; const old = (this.v.jobs?.list || []).filter(j => JOBS[j.type]), keep = old.filter(j => !j.paid && j.have > 0 && dayNumber(day) - dayNumber(j.since || day) < 3), r = rng(`jobs${day}`), diff = DIFFICULTIES.indexOf(this.#difficulty()), own = this.pool.all;
    const can = Object.keys(JOBS).filter(t => !old.some(j => j.type === t) && !(t === 'artists' && new Set(own.map(e => e.artist)).size < 4) && !(t === 'fresh' && own.filter(e => !this.profile.v.songs[e.id]?.plays).length < 4) && !(t === 'best' && this.profile.v.stats.clears < 5)); const list = keep.slice(0, 2);
    for (const t of r.shuffle(can)) { if (list.length >= 3) break; list.push({ type: t, n: JOBS[t].n[diff], have: 0, set: [], paid: false, since: day }); } return (this.v.jobs = { day, list });
  }
  jobs() { return this.#jobs().list.map((j, i) => ({ id: `${j.type}${i}`, text: JOBS[j.type].text(j.n), have: Math.min(j.n, j.have), need: j.n, progress: Math.min(1, j.have / j.n), done: j.paid, cash: JOBS[j.type].cash, cashText: money(JOBS[j.type].cash) })); }
  track(r, c) {
    const out = []; for (const j of this.#jobs().list) {
      if (j.paid) continue; const d = JOBS[j.type]; if (d.set) { const x = d.set(r, c); if (x && !j.set.includes(x)) j.set.push(x); j.have = j.set.length; } else j.have += d.add(r, c) || 0;
      if (j.have >= j.n) { j.paid = true; this.v.jobsDone++; out.push({ text: d.text(j.n), cash: d.cash }); }
    } return out;
  }
}
