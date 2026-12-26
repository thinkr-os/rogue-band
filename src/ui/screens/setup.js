import { h, svg, fill } from '../core/dom.js';
import { villain } from '../art/illustrations.js';
import { plural } from '../core/fmt.js';
import { safe } from './common.js';
/** First night. Five things on a contract; the player can do them in order or walk straight past. */
export function setup(ctx) {
  const { app, S } = ctx, inp = app.input;
  const files = () => app.library?.songs?.filter(s => s.kind !== 'demo').length || 0, demo = () => app.library?.songs?.find(s => s.kind === 'demo');
  const STEPS = [
    { id: 'guitar', name: 'Plug in the guitar', done: () => ['ready', 'asleep'].includes(st().state) || !!S.get('keyboardOnly'), text: () => { const s = st(); return S.get('keyboardOnly') && s.state !== 'ready' ? 'You are on the keyboard. No judgement. Some judgement.' : s.text || 'Switch the guitar on and press any fret.'; }, go: () => ctx.go(st().state === 'unmapped' ? 'mapping' : 'connect', { deviceKey: st().deviceKey, from: 'setup' }) },
    { id: 'timing', name: 'Set the timing', done: () => !!S.get('calibrated'), text: () => S.get('calibrated') ? `Sound ${sign(S.get('audioOffsetMs'))}, picture ${sign(S.get('videoOffsetMs'))}.` : 'One minute of strumming to a click. Every screen and speaker is late; this finds out by how much.', go: () => ctx.go('calibrate', { from: 'setup' }) },
    { id: 'music', name: 'Bring your music', done: () => files() > 0, text: () => files() ? `${plural(files(), 'song')} in the crates.` : 'Point me at a folder of songs. Nothing is uploaded, nothing is changed. The house band has a few numbers ready too.', go: () => ctx.go('music', { from: 'setup' }) },
    { id: 'lesson', name: 'Learn the trade', done: () => !!S.get('lessonsDone'), text: () => 'Eight short lessons with the guitar in your hands. Skip it if you have done this before.', go: () => ctx.go('howto', { from: 'setup' }) },
    { id: 'play', name: 'Go and be terrible', done: () => false, text: () => { const d = demo(); return d && !files() ? `Straight on stage with "${d.title}", played by the house band.` : 'To the main menu. You can come back here from Settings.'; }, go: () => { S.set('onboarded', true); const d = demo(); if (d && !files() && !(safe(() => app.profile.v.stats.songs, 0) > 0)) { ctx.router.stack.splice(0, ctx.router.stack.length, { id: 'menu' }, { id: 'song', params: { id: d.id } }); ctx.router.reload(); ctx.sfx('start'); } else { ctx.sfx('start'); ctx.reset('menu'); } } },
  ];
  const st = () => safe(() => inp.status(), null) || { state: inp?.devices?.some(d => d.transport !== 'keyboard') ? 'ready' : 'none', text: '' }, sign = (x) => `${x > 0 ? '+' : ''}${x || 0} ms`;
  const focus = ctx.focus(), rows = STEPS.map((s, i) => { const text = h('div.su-text'), mark = h('div.su-mark'), el = h('div.opt.su-row', null, h('div.su-no.disp', null, i + 1), h('div.grow', null, h('div.sten.su-name', null, s.name), text), mark); return { el, s, text, mark, confirm: () => { ctx.sfx('confirm'); s.go(); } }; });
  const draw = () => { for (const r of rows) { r.text.textContent = r.s.text(); const d = r.s.done(); r.el.classList.toggle('done', d); if (r.was !== d) { r.was = d; fill(r.mark, d ? h('span.stamp.blood', { style: '--rot:-8deg' }, 'Done') : null); } } };
  const next = () => { const i = rows.findIndex(r => !r.s.done()); return i < 0 ? rows.length - 1 : i; };
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'First Night'), h('div.sub', null, 'Five things, then the city.')), h('div.cols.su', null, h('div.su-art.paper.red', { style: '--rot:-1.8deg' }, svg(villain()), h('i.scrap', { style: 'top:-2.1rem;left:38%;transform:rotate(-3deg)' })), h('div.su-list', null, rows.map(r => r.el))));
  const offs = [inp?.on?.('devices', draw), app.library?.on?.('change', draw)];
  draw(); focus.set(rows, next());
  return { el, focus, backdrop: 'wall', leave: () => offs.forEach(f => f?.()), enter: () => { draw(); focus.to(next(), { silent: true }); }, legend: () => ({ confirm: 'Do this', back: 'Title', move: 'Steps', alt3: 'Skip all of it' }), nav: (d) => { if (d !== 'alt3') return false; S.set('onboarded', true); ctx.reset('menu'); return true; }, back: () => { ctx.sfx('back'); ctx.reset('title'); return true; } };
}
