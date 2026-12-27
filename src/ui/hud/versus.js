import { h, svg, text, css, toggle, replay } from '../core/dom.js';
import { Digits } from '../core/digits.js';
import { heroPortrait } from '../art/illustrations.js';
import { playerPortrait } from '../art/goods.js';
import { num } from '../core/fmt.js';
import { fitSize } from '../art/posters.js';
import { Score, Stars, Rock, Tube } from './gauges.js';
import { Status } from './status.js';
/** Battle: one rope, two owners. */
export class Rope {
  constructor(names) { this.you = h('i.hw-you'); this.knot = h('i.hw-knot'); this.el = h('div.hb.hw', null, h('b.nowrap', null, names[0]), h('div.hw-bar', null, this.you, h('u'), this.knot), h('b.nowrap', null, names[1])); this.x = .5; }
  set(tug, dt, sudden) { this.x += (tug - this.x) * Math.min(1, dt * 9); const v = Math.round(this.x * 1000) / 1000; if (v !== this.v) { this.v = v; css(this.you, 'transform', `translateX(${((v - 1) * 100).toFixed(1)}%)`); css(this.knot, 'transform', `translateX(${(v * 100).toFixed(1)}%)`); } toggle(this.el, 'low', tug < .22); toggle(this.el, 'win', tug > .78); toggle(this.el, 'sudden', sudden); }
}
/** The other side of the battle: face, score, what is burning on them, and what they have to say about it. */
export class RivalCard {
  constructor(session, { id, name, powers, human, app }) {
    this.s = session; this.score = new Score(9); this.k = h('span'); this.st = new Status(powers, { rows: 2 }); this.say = h('div.hv-say.paper', { hidden: true }, h('span.mark')); this.face = h('div.hv-face.paper', { class: human ? 'red' : '' }, svg(human ? playerPortrait(app) : heroPortrait(id || 'dex')));
    this.el = h('div.hb.hv', null, h('div.hv-txt', null, h('div.disp.hv-name.misreg', { style: `font-size:${fitSize(name, 22, 'disp', 3.8).toFixed(2)}rem` }, name), h('div.hv-num', null, this.score.el, this.k), this.st.el), this.face, this.say); this.until = 0; this.t = 0;
  }
  speak(line) { text(this.say.firstChild, line); this.say.hidden = false; replay(this.say, 'in'); this.until = this.t + Math.max(2.4, line.length * .062); }
  update(dt, t, battle) { const s = this.s.state; this.t += dt; if (this.until && this.t > this.until) { this.until = 0; this.say.hidden = true; } this.score.set(s.score, dt); text(this.k, s.streak >= 10 ? `${s.streak} in a row` : ''); this.st.set(s.active, battle.state.incoming, this.s.player, t); const b = battle.state.boss; toggle(this.el, 'open', b?.exposed); toggle(this.face, 'hot', s.starActive); }
}
/** Duel: whose turn it is, how long it lasts, who is ahead. */
export class DuelCard {
  constructor(names) { this.names = names; this.who = h('div.disp.hd-who.misreg'); this.what = h('div.sten.hd-what'); this.bar = h('i'); this.nx = h('div.hd-next'); this.lead = h('i.hd-lead'); this.leadTxt = h('div.hd-lt'); this.el = h('div.hb.hd', null, this.what, this.who, h('div.hd-bar', null, this.bar), this.nx, h('div.hd-scale', null, h('u'), this.lead), this.leadTxt); this.turn = -9; }
  set(st, t) {
    if (st.turn !== this.turn) { this.turn = st.turn; this.from = t; const n = st.turn === 2 ? 'Both of you' : this.names[st.turn] || 'Get ready'; text(this.who, n); this.who.style.fontSize = fitSize(n, 22, 'disp', 5).toFixed(2) + 'rem'; text(this.what, st.turn < 0 ? 'Face-off' : st.turn === 2 ? 'Last stretch' : 'Now playing'); replay(this.who, 'in'); toggle(this.el, 'p2', st.turn === 1); }
    css(this.bar, 'transform', `scaleX(${st.turn < 0 ? 1 : Math.max(0, Math.min(1, (st.turnEnd - t) / Math.max(.1, st.turnEnd - this.from))).toFixed(2)})`); const soon = st.nextIn > 0 && st.nextIn < 3.2 && st.next >= 0; text(this.nx, st.next < 0 ? 'No more turns' : soon ? `${st.next === 2 ? 'Both' : this.names[st.next]} in ${Math.ceil(st.nextIn)}` : `Next: ${st.next === 2 ? 'both of you' : this.names[st.next]}`); toggle(this.nx, 'soon', soon);
    css(this.lead, 'transform', `translateX(${(Math.max(-.5, Math.min(.5, -st.margin * 2.5)) * 100).toFixed(0)}%)`); text(this.leadTxt, st.lead < 0 || Math.abs(st.margin) < .01 ? 'Dead level' : `${this.names[st.lead]} ahead by ${Math.round(Math.abs(st.margin) * 100)}%`);
  }
}
/** Co-op: one score, one crowd, one tank. */
export class CoopCard {
  constructor(hint) { this.score = new Score(); this.stars = new Stars(); this.rock = new Rock(); this.tube = new Tube(hint); this.note = h('div.hd-lt'); this.el = h('div.hb.hcoop', null, h('div.hl-score', null, this.score.el), this.stars.el, this.tube.el, this.rock.el, this.note); }
  set(st, dt, names) { this.score.set(st.score, dt); this.stars.set(st.stars, st.starProgress); this.tube.set(st); this.rock.set(st.rock, st.rock < .28 ? 'red' : st.rock > .66 ? 'green' : 'yellow', dt); text(this.note, st.down[0] || st.down[1] ? `${names[st.down[0] ? 0 : 1]} is down. Going Rogue or any power gets them up` : st.locked ? 'Locked in: everything pays 10% more' : ''); toggle(this.note, 'alarm', st.down[0] || st.down[1]); }
}
export { Digits, num };
