import { h, fill, text, toggle } from '../core/dom.js';
import { OutputClock } from '../../audio/clock.js';
import { big, needSound, say } from '../drums/parts.js';
import { pct } from '../core/fmt.js';
import { TuneView } from './voice.js';
import { micsOf } from './mics.js';
import { lines, span } from './parts.js';
import { seed } from './options.js';
import { singRequest } from './karaoke.js';
import { dial, headphonesOnce, metaOf, sumsOf, wakeMic } from './shared.js';
/**
 * One line at a time. Strum to a line, hear its tune as slowly as you like and sing over it, then loop it with the band at the same speed.
 * params: {id, line?}
 */
const MEM = { id: null, line: 0, many: 1, speed: .7 }, MANY = [1, 2, 4];
export function phrase(ctx, params = {}) {
  seed(ctx.S); const { app, S } = ctx, rig = micsOf(ctx), meta = metaOf(ctx, params.id), sub = h('div.sub', null, meta ? `${meta.title}, ${meta.artist || 'unknown artist'}` : ''), scroller = h('div.scroll.fade-y.ph-list'), rowsEl = h('div.dk-rows'), note = h('div.ph-note'), view = new TuneView(), lineFocus = ctx.focus({ scroller }), rowFocus = ctx.focus(), offs = []; if (MEM.id !== params.id) Object.assign(MEM, { id: params.id, line: 0 }); if (params.line !== undefined) MEM.line = params.line;
  let L = [], side = 'lines', dead = false, playing = null, live = [], clock = null, busy = false; const key = () => (S.get('vocalKeys') || {})[meta?.id] || 0;
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Line by Line'), sub), h('div.cols.ph', null, scroller, h('div.col.ph-side', null, h('div.bd-scope.paper.ink', { style: '--rot:.4deg' }, view.el, h('i.scrap', { style: 'top:-2.1rem;left:20%;transform:rotate(-4deg)' })), note, rowsEl)));
  const show = () => { const s = span(L, MEM.line, MEM.many), N = L.slice(MEM.line, MEM.line + MEM.many).flatMap(l => l.notes); stop(); view.key = key(); view.set(N, s.from - .1, s.to + .1); lineFocus.items.forEach((x, i) => toggle(x.el, 'in', i >= MEM.line && i < MEM.line + MEM.many)); text(note, L[MEM.line].spoken ? 'Spoken. Only the moment counts, not the note.' : ''); };
  const stop = () => { for (const o of live.splice(0)) try { o.stop(); o.disconnect(); } catch { } if (playing) { playing = null; view.at = null; view.dirty = true; } };
  /** The tune on something between an organ and a toy, on the audio clock. */
  const hearIt = async () => {
    if (playing) { stop(); ctx.sfx('toggle'); return; } if (!await needSound(ctx) || dead) return; const c = app.audio?.ctx || app.audio?.context; if (!c) return; if (await rig.permission() === 'granted') rig.ensure(0); if (dead) return; app.previewSong?.(null);
    clock ??= new OutputClock(c); for (let i = 0; i < 3; i++) clock.poll(); const s = span(L, MEM.line, MEM.many), r = MEM.speed, t0 = performance.now(), now = t0 + 380, base = clock.at(t0) + .38, vol = .5 * (S.get('volMaster') ?? 1), out = new GainNode(c, { gain: vol }), low = new BiquadFilterNode(c, { type: 'lowpass', frequency: 2400 }); low.connect(out).connect(c.destination); live.push({ stop() { out.disconnect(); }, disconnect() { low.disconnect(); } });
    for (const n of L.slice(MEM.line, MEM.line + MEM.many).flatMap(l => l.notes)) { const t = base + (n.t - s.from) / r, d = Math.max(.07, n.dur / r - .02), spoken = n.kind === 'spoken', o = new OscillatorNode(c, { type: spoken ? 'square' : 'triangle', frequency: spoken ? 190 : 440 * 2 ** ((n.midi + key() - 69) / 12) }), g = new GainNode(c, { gain: 0 }); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(spoken ? .12 : .5, t + .012); g.gain.setTargetAtTime(0, t + (spoken ? .03 : d - .03), .02); o.connect(g).connect(low); o.start(t); o.stop(t + d + .15); live.push(o); }
    view.reset(); playing = { at: now, from: s.from, to: s.to, r }; ctx.relegend();
  };
  const loop = async () => { if (busy) return; busy = true; try { stop(); if (!await wakeMic(ctx, 0) || dead) return; rig.used(rig.seat(0).label); await headphonesOnce(ctx); if (dead) return; const s = span(L, MEM.line, MEM.many); ctx.play(singRequest(ctx, meta, { mode: 'practice', practice: { start: s.start, end: s.end, rate: MEM.speed, autoSpeed: false, loop: true } })); } finally { busy = false; } };
  const many = () => { MEM.many = MANY[(MANY.indexOf(MEM.many) + 1) % 3]; ctx.sfx('toggle'); show(); rows.forEach(r => r.draw?.()); ctx.relegend(); }; let rows = [];
  const to = (s) => { side = s; toggle(el, 'picked', s === 'rows'); (s === 'rows' ? lineFocus : rowFocus).current?.el.classList.remove('is-focus'); const f = s === 'rows' ? rowFocus : lineFocus; f.current?.el.classList.add('is-focus'); ctx.relegend(); };
  const lone = (t, p, b) => { scroller.hidden = true; fill(rowsEl, h('div.dk-title.disp.misreg', null, t), say('dk-p', p), b.el); rowFocus.set([b]); side = 'rows'; ctx.relegend(); };
  const build = async () => {
    L = lines(meta && await sumsOf(ctx).chart(meta)); if (dead) return; if (!L.length) return lone('No lines', 'Nobody has written down what the voice does here yet, or there is no voice.', big('Back', () => ctx.back(), { legend: { confirm: 'Back' } }));
    MEM.line = Math.min(MEM.line, L.length - 1); const items = L.map((l, i) => ({ el: h('div.opt.ph-line', { class: l.star ? 'star' : '' }, h('span.ph-t', null, `${Math.floor(l.t / 60)}:${String(Math.floor(l.t % 60)).padStart(2, '0')}`), h('span.nowrap', null, l.text || (l.spoken ? '(spoken)' : 'La la la'))), focus: () => { MEM.line = i; show(); }, confirm: () => { ctx.sfx('confirm'); to('rows'); }, alt1: hearIt, alt2: loop, alt3: many }));
    fill(scroller, items.map(i => i.el)); rows = [big('Sing it with the band', loop, { cls: 'dk-go', note: 'over and over', legend: { confirm: 'Start' } }), big('Hear the tune', hearIt, { note: 'and sing over it', legend: { confirm: 'Play' } }), dial(ctx, { name: 'Speed', icon: 'snail', value: () => MEM.speed < 1 ? `${pct(MEM.speed)}, same pitch` : 'as recorded', step: (d, wrap) => { const v = +(MEM.speed + d * .05).toFixed(2); if (v > 1.001) { if (!wrap) return false; MEM.speed = .5; } else if (v < .499) return false; else MEM.speed = v; stop(); }, legend: { confirm: 'Faster', alt1: 'Slower', alt2: 'Faster' } }), dial(ctx, { name: 'At a time', icon: 'repeat', value: () => MEM.many === 1 ? 'one line' : `${MEM.many} lines`, step: (d, wrap) => { const i = MANY.indexOf(MEM.many) + d; if (!MANY[i] && !wrap) return false; MEM.many = MANY[(i + 3) % 3]; show(); }, legend: { confirm: 'More' } }), big('Another line', () => { ctx.sfx('back'); to('lines'); }, { cls: 'dk-quiet', legend: { confirm: 'Lines' } })];
    rowFocus.set(rows, 0); rowsEl.append(...rows.map(r => r.el)); lineFocus.set(items, MEM.line); to('lines');
  }; build();
  offs.push(rig.on('frame', f => { if (playing && !f.player) view.hear(f, playing.from + (f.t - playing.at) / 1000 * playing.r); }));
  return {
    el, get focus() { return side === 'rows' ? rowFocus : lineFocus; }, backdrop: 'wall', repeat: new Set(['up', 'down', 'alt1', 'alt2']), enter: () => rig.hold('phrase'), leave: () => { dead = true; stop(); offs.forEach(f => f?.()); rig.drop('phrase'); }, resize: () => view.resize(), get playing() { return playing; }, get lines() { return L; },
    legend: () => side === 'rows' ? { back: rows.length ? 'Lines' : 'Back', move: 'Options', ...rowFocus.current?.legend } : { confirm: 'This one', back: 'Back', alt1: playing ? 'Stop' : 'Hear it', alt2: 'Sing it', alt3: MEM.many === 1 ? 'One line' : `${MEM.many} lines`, move: 'Lines' }, back: () => { if (side === 'rows' && rows.length) { ctx.sfx('back'); to('lines'); return true; } return false; },
    nav: (d) => { if (side === 'lines') { if (d === 'right') { to('rows'); ctx.sfx('move'); return true; } if (d === 'left') return true; return false; } const it = rowFocus.current; if (d === 'left') { if (it?.alt1) it.alt1(); else if (rows.length) { to('lines'); ctx.sfx('move'); } return true; } if (d === 'right') { it?.alt2?.(); return true; } return false; },
    tick: () => { if (playing) { const t = playing.from + (performance.now() - playing.at) / 1000 * playing.r; if (t > playing.to + .35) { const s = view.score(); stop(); text(note, s === null ? 'Again, or sing over it.' : s > .85 ? 'That was it. Now with the band.' : s > .6 ? `On the note ${pct(s)} of the way. Nearly.` : `On the note ${pct(s)} of the way. Slower, maybe.`); ctx.relegend(); } else view.at = Math.max(playing.from, t); } view.draw(); },
  };
}
