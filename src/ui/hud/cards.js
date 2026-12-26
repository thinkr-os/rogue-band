import { h, fill, text, toggle, replay } from '../core/dom.js';
import { typeset } from '../art/posters.js';
import { DIFF_NAME } from '../screens/common.js';
import { mult, pct } from '../core/fmt.js';
/** What is about to be played. Slapped on before the first note, torn off when the hands are busy. */
export class TitleCard {
  constructor() { this.el = h('div.hb.htitle', { hidden: true }); }
  song({ meta, rq, narrow, lines = [] }) { const w = narrow ? 25 : 33; fill(this.el, h('div.paper', { style: '--rot:-1.4deg' }, typeset(meta?.title || 'Untitled', w, { maxLines: 2, maxSize: 6, maxHeight: 9.5 }), h('div.sten.ht-by', null, meta?.artist || ''), h('div.ht-terms', null, [DIFF_NAME[rq?.difficulty], ...lines].filter(Boolean).join(' · ')), h('i.scrap', { style: 'top:-2.1rem;left:36%;transform:rotate(3deg)' }))); this.off = false; this.el.hidden = false; this.el.classList.remove('bye'); replay(this.el.firstChild, 'slap'); }
  set(t, until) { if (!this.off && t > until) { this.off = true; this.el.classList.add('bye'); setTimeout(() => { if (this.off) this.el.hidden = true; }, 260); } }
}
/** Practice: which bars, how fast, how the last pass went and what happens next. */
export class LoopCard {
  constructor() { this.name = h('div.sten.nowrap'); this.speed = h('b'); this.pass = h('b'); this.last = h('p'); this.pips = h('div.hl-pips'); this.el = h('div.hb.hloop', null, h('div.paper.ink', null, this.name, h('div.row', null, h('div', null, this.speed, h('span', null, 'speed')), h('div', null, this.pass, h('span', null, 'pass')), this.pips), this.last)); }
  set(pr, last, chart) {
    if (pr.start !== this.a || pr.end !== this.b) { this.a = pr.start; this.b = pr.end; const S = chart?.sections || [], x = S.find(s => s.end > pr.start + .1), y = S.findLast(s => s.t < pr.end - .1); text(this.name, pr.label || (x && y && x !== y ? `${x.name} to ${y.name}` : x?.name || 'Your loop')); }
    text(this.speed, pct(pr.rate || 1)); text(this.pass, (pr.count || 0) + 1);
    if (last !== this.l) { this.l = last; text(this.last, last ? last.text || `${Math.round(last.percent)}% last time.` : pr.autoSpeed ? `Play it at ${pr.target || 95}% twice and it speeds up.` : 'Round and round it goes.'); if (last) { replay(this.el, 'pop'); toggle(this.el, 'clean', last.clean); } }
    const need = pr.autoSpeed ? pr.passes || 2 : 0, k = need + ':' + (pr.clean || 0); if (k !== this.k) { this.k = k; fill(this.pips, Array.from({ length: need }, (_, i) => h('i', { class: i < (pr.clean || 0) ? 'on' : '' }))); }
  }
}
/** A riff score to beat: how far you are, and whether you are ahead of somebody who would just make it. */
export class GoalCard {
  constructor() { this.now = h('b'); this.want = h('span'); this.fill = h('i'); this.mark = h('u'); this.word = h('p'); this.el = h('div.hb.hgoal', { hidden: true }, h('div.paper.ink', null, h('div.sten', null, 'Riff score'), h('div.hg-n', null, this.now, this.want), h('div.hg-bar', null, this.fill, this.mark), this.word)); this.k = ''; }
  /** @returns true the moment the score is beaten */
  set(goal, score, t) {
    if (!goal?.points) { this.el.hidden = true; return false; } this.el.hidden = false; const c = goal.curve, x = Math.max(0, Math.min(c.length - 1, t * 2)), i = Math.floor(x), par = c[i] + ((c[i + 1] ?? c[i]) - c[i]) * (x - i), done = score >= goal.points, by = Math.round((score - par) / 50) * 50, k = `${score}|${goal.points}|${by}|${Math.round(par / goal.points * 200)}`; if (k === this.k) return false; this.k = k;
    text(this.now, score.toLocaleString('en-US')); text(this.want, `of ${goal.points.toLocaleString('en-US')}`); this.fill.style.transform = `scaleX(${Math.min(1, score / goal.points).toFixed(3)})`; this.mark.style.left = `${Math.min(100, par / goal.points * 100).toFixed(1)}%`;
    const st = done ? 'done' : par < goal.points * .03 ? 'wait' : by >= 0 ? 'up' : 'down'; if (st !== this.st) { this.st = st; this.el.dataset.s = st; } text(this.word, done ? 'Beaten' : st === 'wait' ? 'Stay ahead of the line' : by >= 0 ? `${by.toLocaleString('en-US')} ahead` : `${(-by).toLocaleString('en-US')} behind`); const first = done && !this.won; this.won = done; return first;
  }
  reset() { this.k = this.st = ''; this.won = false; this.el.hidden = true; }
}
/** Live mode: is it hearing anything, and how loud. */
const SAY = { waiting: 'Waiting for sound. Press play over there', buffering: 'Got it. Writing the first bars', playing: 'Listening', listening: 'Listening', paused: 'Paused', ended: 'The music stopped' };
export class LiveCard {
  constructor() { this.st = h('span'); this.bar = h('i'); this.note = h('p'); this.el = h('div.hb.hlive', null, h('div.tape.red', null, 'Live'), h('div.hlv-t', null, this.st, h('u', null, this.bar)), this.note); this.off = []; }
  attach(live) { for (const f of this.off) f?.(); this.off = live?.on ? [live.on('level', e => { this.lv = e.level; }), live.on('help', e => { text(this.note, e.message || ''); this.noteT = 9; })] : []; this.live = live; text(this.note, ''); }
  set(dt) { const st = this.live?.state; text(this.st, SAY[st] || 'Listening'); const v = Math.round(Math.min(1, this.lv ?? this.live?.stats?.level ?? 0) * 40) / 40; if (v !== this.v) { this.v = v; this.bar.style.transform = `scaleX(${v})`; } if (this.noteT > 0 && (this.noteT -= dt) <= 0) text(this.note, ''); }
}
export { mult };
