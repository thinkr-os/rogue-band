// A guitarist with a secret, for the Woodshed: the game's own Rival, playing through the real input path, with planted troubles.
// Runs in Node and in Chrome alike (test/woodshed*.mjs, test/woodshed.js).
import { Rival } from '../src/game/rival.js';
import { maskOf, top } from '../src/training/brain/features.js';
import { shorthand } from '../src/training/brain/notation.js';
import { popcount5 } from '../src/core/math.js';

export const gram = (s) => s.trim().split(/\s+/).map(x => { const m = /^([GRYBO]+|open)([ht]?)$/.exec(x); return { lanes: maskOf(m[1]), kind: m[2] === 'h' ? 1 : m[2] === 't' ? 2 : 0 }; });
/**
 * trouble: {gram:'G B O', v90, hi, steep, how:'late'|'wrong'|'skip', instead:'R'} = the last note of the pattern goes wrong; nine out of ten still work at v90 notes a second.
 * cap: notes a second at which half of everything is lost. learn: how much v90 grows with every clean try near the edge.
 */
export class Student extends Rival {
  constructor({ troubles = [], cap = 0, learn = 0, ...o }) { super(o); this.cap = cap; this.learn = learn; this.troubles = troubles.map(x => ({ hi: .85, steep: .09, how: 'late', ...x, notes: gram(x.gram), tried: 0, lost: 0 })); this.next = null; }
  odds(x, pace) { return x.hi / (1 + Math.exp((Math.log2(x.v90) + x.steep * Math.log(x.hi / .1 - 1) - Math.log2(Math.max(.3, pace))) / x.steep)); }
  /** Does the pattern of x end on note n? */
  ends(x, n, notes) { const k = x.notes; let i = notes.indexOf(n, Math.max(0, this.i - 3)), last = null; for (let j = k.length - 1; j >= 0; j--) { while (i >= 0 && notes[i].leader) i--; const m = notes[i--]; if (!m || m.mask !== k[j].lanes || (j && m.kind !== k[j].kind) || (last && last.t - m.t > 1.2)) return false; last = m; } return true; }
  plan(n, notes, now) {
    const gap = n.t - this.prevT, pace = gap > 0 && gap < 2.5 ? 1 / gap : .5; let why = null;
    for (const x of this.troubles) if (this.ends(x, n, notes)) { x.tried++; if (this.r() < this.odds(x, pace)) { x.lost++; why = x; } else if (this.learn && pace > x.v90 * .8) x.v90 *= 1 + this.learn; break; }
    if (!why && this.cap && this.r() < 1 / (1 + Math.exp((Math.log2(this.cap) - Math.log2(pace)) / .22))) why = { how: this.r() < .5 ? 'late' : 'wrong' };
    if (!why) return super.plan(n, notes, now);
    const was = this.plannedMask, m = n.mask; this.prevT = n.t; ++this.seq; const wrong = why.instead ? maskOf(why.instead) : m ? (m & 16 ? m >> 1 : m << 1) || 1 : 1;
    if (why.how === 'skip') return; if (why.how === 'wrong') { this.plannedMask = wrong; this.push(Math.max(now, n.t - Math.min(.04, gap * .4)), 0, wrong, n); this.push(n.t, 1, 0, n); }
    else { this.plannedMask = m; if (!was || was === m) this.push(Math.max(now, n.t - .03), 0, 0, n); this.push(n.t, 1, 0, n); this.push(n.t + Math.min(.1, gap * .6), 0, m, n); }   // the pick is there, the finger is not
    this.push(n.t + .25, 4, this.seq);
  }
}

/** Everything a player would see and hear of a training session, written down. */
export function record(trainer, player) {
  const log = [], at = () => player.songTime, put = (type, d) => { log.push({ at: +at().toFixed(3), type, ...d }); }, offs = [];
  const on = (o, t, f) => offs.push(o.on(t, f)); let last = null;
  on(trainer, 'state', e => put('state', { state: e.state })); on(trainer, 'coach', e => put('coach', { line: e.line, phase: e.phase, combo: e.combo?.id || null, step: e.step.id }));
  on(trainer, 'riff', e => { const r = e.riff, s = e.step; put('riff', { id: s.id, phase: e.phase, what: s.phase, stage: s.stage || '', name: r.name, style: r.style, key: r.key, bpm: +e.bpm.toFixed(1), bars: r.bars, round: e.round, rounds: e.rounds, t: e.t, end: e.end, hidden: e.hidden, pace: +(s.pace || 0).toFixed(2), needed: +(s.needed || 0).toFixed(2), notes: r.notes.length, crit: r.crit?.length || 0, focus: e.focus.length, source: r.source, combo: s.combo, riff: r, expect: +(s.expect ?? 0).toFixed(3), text: s.id !== last ? shorthand(r) : '', lanes: r.notes.map(n => n.lanes), ts: r.notes.map(n => +(n.t * r.bpm / e.bpm).toFixed(3)), durs: r.notes.map(n => +(n.dur * r.bpm / e.bpm).toFixed(3)), kinds: r.notes.map(n => n.kind), pitch: r.pitches.map(p => p[0]) }); last = s.id; });
  on(trainer, 'result', e => put('result', { id: e.step.id, notes: e.notes, ok: e.ok, percent: +e.percent.toFixed(1), critNotes: e.critNotes, critOk: e.critOk })); on(trainer, 'beaten', c => put('beaten', { id: c.id, name: c.name })); on(trainer, 'found', c => put('found', { id: c.id, name: c.name, text: c.text }));
  on(trainer, 'notice', e => put('notice', { text: e.text })); on(trainer, 'error', e => put('error', { text: String(e.stack || e.message || e) })); on(trainer, 'summary', s => put('summary', { summary: s }));
  on(player, 'vamp', e => put('vamp', { t: e.t })); on(player, 'ended', () => put('ended', {}));
  log.stop = () => { for (const f of offs) f?.(); return log; }; return log;
}

/** Human-readable: one line per step. */
export function transcript(log, { notes = true } = {}) {
  const out = []; let bpm = 0, key = ''; const res = new Map(log.filter(e => e.type === 'result').map(e => [e.id, e])), told = new Map(log.filter(e => e.type === 'coach').map(e => [e.step, e.line])), seen = new Set();
  for (const e of log) {
    if (e.type === 'riff') { if (seen.has(e.id)) continue; seen.add(e.id); const d = bpm ? Math.round((e.bpm / bpm - 1) * 100) : 0, r = res.get(e.id); out.push(`${e.at.toFixed(1).padStart(6)} ${(e.what + (e.stage ? '/' + e.stage : '')).padEnd(15)} ${e.style.padEnd(9)} ${String(e.key).padEnd(20)}${key && key !== e.key ? '*' : ' '} ${String(Math.round(e.bpm)).padStart(3)}${d ? ` (${d > 0 ? '+' : ''}${d}%)` : ''} ${e.bars}b x${e.rounds}${e.phase === 'listen' ? ' listen' : ''}${e.hidden ? ' hidden:' + e.hidden : ''} pace ${e.pace}/${e.needed} exp ${Math.round(e.expect * 100)}  → ${r ? `${r.ok}/${r.notes} crit ${r.critOk}/${r.critNotes}` : '-'}\n         "${told.get(e.id) ?? '(nothing said)'}"  [${e.name}]${notes && e.text ? `\n         ${e.text}` : ''}`); bpm = e.bpm; key = e.key; }
    else if (['vamp', 'notice', 'error', 'beaten', 'found', 'ended'].includes(e.type)) out.push(`${e.at.toFixed(1).padStart(6)} ${e.type.toUpperCase()} ${e.text || e.name || ''}`);
    else if (e.type === 'summary') out.push(`${e.at.toFixed(1).padStart(6)} SUMMARY "${e.summary.text}" ${e.summary.riffs} riffs, ${e.summary.notes} notes, ${e.summary.percent.toFixed(0)}%${e.summary.before != null ? `, before ${e.summary.before} after ${e.summary.after}` : ''}${e.summary.readiness ? `, ready ${e.summary.readiness.before?.toFixed(2)} → ${e.summary.readiness.after.toFixed(2)} "${e.summary.readiness.text}"` : ''}${e.summary.score ? ', score ' + e.summary.score : ''}\n` + e.summary.items.map(i => `         - ${i.name}: ${i.text}`).join('\n'));
  }
  return out.join('\n');
}

const FAST = /quicker|faster|up a notch|\bup\b\.?$|packed closer|full speed now/i, SLOW = /slower|ease off|back a notch/i, SAME = /same speed|^(?!now |take ).*once more\.|nothing to add/i, CLEAN = /^(clean|that holds|that is it|nothing to add|good\.|too easy|easy for you)/i, BAD = /not quite|much slower|too fast, my mistake/i;
/** What a demanding guitarist would complain about. Returns [{t, what}] and numbers. */
export function critique(log, { difficulty = 'hard', hands = { hard: [5, 2, .12], expert: [5, 3, .066], medium: [4, 2, .2], easy: [3, 1, .33], beginner: [3, 1, .5] }[difficulty] } = {}) {
  const bad = [], R = log.filter(e => e.type === 'riff'), res = new Map(log.filter(e => e.type === 'result').map(e => [e.id, e])), lines = new Map(log.filter(e => e.type === 'coach').map(e => [e.step, e.line])), say = (t, what) => bad.push({ t: +t.toFixed(1), what }); let p = null, maxIdle = 0, lastNote = null, wait = 0, same = 0, sig = '', biggest = 0, keyJumps = 0; const paces = [], order = [];
  for (const e of R) {
    if (e.phase === 'listen') { wait += e.end - e.t; continue; }
    e.ts.forEach((x, i) => { const t = e.t + x; if (lastNote != null) { const idle = t - lastNote - wait; if (idle > maxIdle) maxIdle = idle; if (idle > 5) say(t, `${idle.toFixed(1)} s with nothing to play`); } lastNote = t + (e.durs?.[i] || 0); wait = 0; });   // holding a note is playing
    const s = e.bpm.toFixed(0) + e.text + (e.text ? '' : sig.slice(3)); if (e.round === 1) { const k = e.lanes.join() + '|' + e.ts.map(x => Math.round(x * e.bpm / 60 * 12)).join() + '@' + Math.round(Math.log2(e.bpm) * 24); if (k === sig) same += e.rounds; else { same = e.rounds; sig = k; } if (same > 3) say(e.t, `the same riff ${same} times in a row`); order.push({ k, t: e.t }); }
    if (p && e.round === 1) {
      const d = e.bpm / p.bpm; biggest = Math.max(biggest, Math.abs(Math.log2(d))); if (Math.abs(Math.log2(d)) > .5 && Math.abs(Math.abs(Math.log2(d)) - 1) > .25) say(e.t, `tempo ${p.bpm.toFixed(0)} → ${e.bpm.toFixed(0)}`); if (p.key !== e.key && p.source !== 'song' && e.source !== 'song') { keyJumps++; if (p.style === e.style && e.t - p.end < .05) say(e.t, `key ${p.key} → ${e.key} without a turn, same style`); }
      const l = lines.get(e.id) || '', was = res.get(p.id), k = e.bpm / p.bpm, pk = p.pace && e.pace ? e.pace / p.pace : k; if (l) { if (FAST.test(l) && !/little faster than the record|beats a minute/.test(l) && k < 1.004 && pk < 1.004) say(e.t, `"${l}" but tempo ${p.bpm}→${e.bpm}, pace ${p.pace}→${e.pace}`); if (SLOW.test(l) && k > .996 && pk > .996) say(e.t, `"${l}" but tempo ${p.bpm}→${e.bpm}, pace ${p.pace}→${e.pace}`); if (SAME.test(l) && e.what !== 'retest' && Math.min(Math.abs(pk - 1), Math.abs(k - 1)) > (/same speed/i.test(l) ? .03 : .06)) say(e.t, `"${l}" but tempo ${p.bpm}→${e.bpm}, pace ${p.pace}→${e.pace}`); if (CLEAN.test(l) && was && was.percent < 85) say(e.t, `"${l}" after ${was.ok}/${was.notes} (crit ${was.critOk}/${was.critNotes})`); if (BAD.test(l) && was && was.percent > 93 && !(was.critNotes && was.critOk / was.critNotes < .85)) say(e.t, `"${l}" after ${was.ok}/${was.notes} (crit ${was.critOk}/${was.critNotes})`); }
    }
    if (e.source === 'book' && hands[0] < 4 && e.lanes.some(m => !m)) say(e.t, `an open note on ${difficulty}`); if (e.source !== 'song' && e.source !== 'book') for (let i = 0; i < e.lanes.length; i++) { const m = e.lanes[i], c = popcount5(m), g = i ? e.ts[i] - e.ts[i - 1] : 9; if (m && top(m) >= hands[0] && !e.combo) say(e.t, `a fret outside ${difficulty} (${m})`); if (!m && hands[0] < 4) say(e.t, `an open note on ${difficulty}`); if (c > hands[1] && !e.combo) say(e.t, `${c} notes at once on ${difficulty}`); if (g < hands[2] * .82 && !e.combo) say(e.t, `gap ${(g * 1000).toFixed(0)} ms on ${difficulty}`); if (i && m && e.lanes[i - 1] && c > 1 && popcount5(e.lanes[i - 1]) > 1 && m !== e.lanes[i - 1] && g < .12) say(e.t, `chord change in ${(g * 1000).toFixed(0)} ms`); if (i && c === 1 && popcount5(e.lanes[i - 1]) === 1 && Math.abs(top(m) - top(e.lanes[i - 1])) === 4 && g < .1) say(e.t, `green to orange in ${(g * 1000).toFixed(0)} ms`); }
    paces.push(e.ts.length / (e.end - e.t)); p = e;
  }
  const said = log.filter(e => e.type === 'coach').map(e => e.line); for (let i = 1; i < said.length; i++) if (said[i] && said[i] === said[i - 1]) say(log.filter(e => e.type === 'coach')[i].at, `said twice in a row: "${said[i]}"`);
  for (const e of log) if (e.type === 'error' || e.type === 'notice') say(e.at, `${e.type}: ${e.text}`); const starts = R.length ? R[0].t : 0, end = R.length ? R.at(-1).end : 0;
  return { bad, riffs: order.length, distinct: new Set(order.map(o => o.k)).size, vamps: log.filter(e => e.type === 'vamp').length, maxIdle: +maxIdle.toFixed(2), biggestTempoStep: +(2 ** biggest * 100 - 100).toFixed(0) + '%', keyChanges: keyJumps, notesPerSecond: +(paces.reduce((a, b) => a + b, 0) / Math.max(1, paces.length)).toFixed(2), linesDistinct: new Set(said).size, lines: said.length, music: +(end - starts).toFixed(1) };
}
