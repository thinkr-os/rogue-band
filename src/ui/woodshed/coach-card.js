import { h, text, toggle, css, fill, replay } from '../core/dom.js';
import { time, num } from '../core/fmt.js';
import { noteSeq, speed } from './notes.js';
const PART = { warmup: 'Warm-up', test: 'First take', work: '', breather: 'Breather', reach: 'Out of reach', cooldown: 'Cool-down', retest: 'Second take' };
/**
 * Training in play: the coach's one line, what is being worked on and at what pace, and how far along the session is.
 * It listens to app.trainer by itself; the HUD only seats the two boxes and calls set() per frame.
 */
export class CoachCard {
  constructor(say) {
    this.say = say; this.off = []; this.part = h('div.sten.hcw-part.nowrap'); this.line = h('p.hcw-line'); this.seq = h('div.hcw-seq'); this.pace = h('span'); this.want = h('span'); this.bar = h('i'); this.goal = h('b'); this.pc = h('div.hcw-pace', null, h('div.bar', null, this.bar, this.goal), h('div.t', null, this.pace, this.want)); this.turn = h('div.hcw-turn.tape');
    this.el = h('div.hb.hcoach', { hidden: true }, h('div.paper.ink', null, this.part, this.line, this.seq, this.pc), this.turn);
    this.fillBar = h('i'); this.name = h('span.sten.nowrap'); this.left = h('span'); this.pts = h('b.sten'); this.x = h('span.hcw-x'); this.top = h('div.hb.hwtop', { hidden: true }, h('div.meter', null, this.fillBar), h('div.hp-txt', null, this.name, this.x, this.pts, this.left)); this.t = 0;
  }
  attach(trainer, on) {
    for (const f of this.off.splice(0)) f?.(); this.el.hidden = this.top.hidden = !on; this.on = on; if (!on || !trainer) return; this.T = trainer; this.t = 1; this.phase = ''; this.strikes = 0; text(this.part, 'The Woodshed'); text(this.line, 'Straight in. Listen for the count.'); this.seq.hidden = this.pc.hidden = true; toggle(this.turn, 'on', false); text(this.name, ''); text(this.pts, ''); text(this.left, ''); fill(this.x); css(this.fillBar, '--v', 0);
    this.off = [trainer.on('coach', e => this.coach(e)), trainer.on('riff', e => this.riff(e)), trainer.on('beaten', c => this.say({ big: 'Beaten', small: c.name, icon: 'crown', cls: 'brass loud', face: 'disp', rank: 7, dur: 2.4 })), trainer.on('result', e => this.result(e)), trainer.on('notice', e => this.say({ big: e.text, cls: 'quiet', face: 'mark', key: 'notice', dur: 1.6 }))];
  }
  coach({ line, phase, combo, step }) { text(this.line, line || ''); replay(this.el, 'pop'); this.show(combo, step, phase); }
  show(c, step, phase) { const part = this.T.progress?.blocks?.find(b => b.id === step?.block)?.title; text(this.part, PART[phase] || part || step?.riff?.name || c?.name || 'New riff'); this.seq.hidden = !c?.notes?.length; if (c?.notes?.length && this.seqId !== c.id) { this.seqId = c.id; fill(this.seq, noteSeq(c.notes, { index: c.fails?.index })); } }
  riff(e) {
    const listen = e.phase === 'listen'; text(this.turn, listen ? 'Listen' : e.hidden ? 'By ear' : 'Your turn'); toggle(this.turn, 'on', listen || this.phase === 'listen' || !!e.hidden); toggle(this.turn, 'red', !listen); if (listen && this.phase !== 'listen') this.say({ big: 'Listen', small: 'Then you', cls: 'quiet', key: 'turn', dur: 1.2 }); else if (!listen && this.phase === 'listen') this.say({ big: e.hidden ? 'Now you, by ear' : 'Now you', cls: 'brass', rank: 3, key: 'turn', dur: 1.2 }); this.phase = e.phase;
    this.pc.hidden = !e.pace; if (e.pace) { const want = e.needed > e.pace * 1.02 ? e.needed : 0, top = Math.max(e.pace, want) * 1.06; css(this.bar, '--v', (e.pace / top).toFixed(3)); this.goal.hidden = !want; if (want) css(this.goal, 'left', (want / top * 100).toFixed(1) + '%'); text(this.pace, `${speed(e.pace)} notes a second`); text(this.want, want ? `goal ${speed(want)}` : ''); }
  }
  result() { this.t = 1; const p = this.T.progress || {}; if (p.strikes > this.strikes) this.say({ big: ['', 'Strike one', 'Strike two', 'Strike three'][Math.min(3, p.strikes)], cls: 'red', rank: 5, key: 'strike', dur: 1.5 }); this.strikes = p.strikes || 0; }
  /** Four times a second is plenty for a session clock. */
  set(dt) {
    if (!this.on || (this.t += dt) < .25) return; this.t = 0; const p = this.T?.progress; if (!p) return; const endless = !Number.isFinite(p.total) || !p.total; css(this.fillBar, '--v', endless ? '1' : Math.min(1, p.elapsed / p.total).toFixed(3)); toggle(this.top, 'endless', endless);
    text(this.name, p.blocks?.find(b => b.id === p.block)?.title || (endless ? time(p.elapsed) : '')); text(this.left, endless ? '' : `${time(Math.max(0, p.total - p.elapsed))} left`); const kind = this.T.plan?.kind; text(this.pts, kind === 'endless' ? num(p.score) : kind === 'echo' ? `${num(p.points)}` : ''); const k = kind === 'endless' && this.T.plan.strikes ? p.strikes : -1; if (k !== this.k) { this.k = k; fill(this.x, k < 0 ? null : [0, 1, 2].map(i => h('i', { class: i < k ? 'on' : '' }, '×'))); }
  }
}
