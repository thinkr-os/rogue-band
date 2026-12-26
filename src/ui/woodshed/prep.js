import { h, fill, text } from '../core/dom.js';
import { fitSize } from '../art/posters.js';
import { DIFFICULTIES, DIFF_NAME, safe, meter, songMeta } from '../screens/common.js';
import { riffStrip, train } from './notes.js';
let minutes = 10;
/** One song under the lamp: how ready you are, what stands in the way, and the few riffs that decide it. */
export function prep(ctx, params = {}) {
  const { app, S } = ctx, T = app.trainer, meta = songMeta(ctx, params.id || params.songId), sub = h('div.sub'), box = h('div.cols.ws'), focus = ctx.focus(); let dead = false, run = 0, diff = params.difficulty || S.get('lastDifficulty') || 'medium';
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Prep Work'), sub), box);
  const lone = (big, small, label, go) => { const b = h('div.opt.btn', null, label); fill(box, h('div.center.grow', null, h('div.disp', { style: 'font-size:5.6rem' }, big), h('p', { style: 'font-size:2.1rem;margin:1.4rem 0;max-width:70rem' }, small), b)); focus.set([{ el: b, confirm: go, legend: { confirm: label } }]); ctx.relegend(); };
  const setDiff = (d) => { const i = DIFFICULTIES.indexOf(diff) + d, q = DIFFICULTIES[Math.max(0, Math.min(4, i))]; if (q === diff) return ctx.sfx('deny'); diff = q; S.set('lastDifficulty', q); ctx.sfx('toggle'); load(2); };
  const load = async (at = 0) => {
    if (!meta) return lone('Prepare what?', 'That song is not in your library any more.', 'Pick another', () => ctx.go('library', { mode: 'train' })); text(sub, meta.artist || 'Unknown artist'); const me = ++run;
    if (!meta.analyzed && T.analyzeSong) lone('Reading the song', 'About five seconds.', 'Wait for it', () => ctx.sfx('deny'));
    let r = null; try { r = await T.songReport(meta.id, diff); } catch (e) { console.warn('prep:', e); } if (dead || me !== run) return;
    if (!r) return lone('No part yet', 'The part is written the first time you play a song. Run it once, badly if you like, and everything it wants from you shows up here.', 'Play it through', () => ctx.play({ songId: meta.id, difficulty: diff, mode: 'quickplay' })); draw(r, at);
  };
  const draw = (r, at) => {
    const val = h('b.ws-val'), W = ctx.narrow ? 26 : 34, len = (d) => { const L = [5, 10, 20], m = L[Math.max(0, Math.min(2, L.indexOf(minutes) + d))]; ctx.sfx(m === minutes ? 'deny' : 'slider'); minutes = m; text(val, `${m} minutes`); }; text(val, `${minutes} minutes`);
    const row = (label, v, o) => ({ el: h('div.opt', { class: o.first ? 'btn ws-first' : '' }, h('span.grow.nowrap', null, label), v), ...o });
    const rows = [
      row('Train for it', val, { first: true, confirm: () => train(ctx, { kind: 'song', songId: meta.id, difficulty: diff, minutes }), alt1: () => len(-1), alt2: () => len(1), legend: { confirm: 'Start', alt1: 'Shorter', alt2: 'Longer' } }),
      row('Just play it', null, { confirm: () => ctx.play({ songId: meta.id, difficulty: diff, mode: 'quickplay' }), legend: { confirm: 'Play' } }),
      row('Difficulty', h('b.ws-val', null, DIFF_NAME[diff]), { confirm: () => { diff = DIFFICULTIES[(DIFFICULTIES.indexOf(diff) + 1) % 5]; S.set('lastDifficulty', diff); ctx.sfx('toggle'); load(2); }, alt1: () => setDiff(-1), alt2: () => setDiff(1), legend: { confirm: 'Next', alt1: 'Easier', alt2: 'Harder' } }),
      row('Loop a section', null, { confirm: () => ctx.go('practice', { id: meta.id, difficulty: diff }), legend: { confirm: 'Open' } }),
    ];
    const riffs = (r.riffs || []).slice(0, ctx.narrow ? 2 : 3).map((f, i) => { const e = h('div.opt.ws-riff', null, h('div.grow', null, h('div.row', null, h('b.grow.nowrap', null, f.name), h('span.dim', null, `${f.count > 1 ? `${f.count} times, ` : ''}about ${Math.round(f.percent)}%`)), riffStrip(f, { height: 150 }))), keep = async (quiet) => { const s = await T.saveRiff({ songId: meta.id, start: f.song.start, end: f.song.end, difficulty: diff, name: `${meta.title}: ${f.name}` }); if (!quiet) ctx.toast(s ? 'It is in your riff book now.' : 'That one is too short to keep.', s ? 'good' : 'warn'); return s; }; return { el: e, confirm: async () => { const s = await keep(true); if (s) train(ctx, { kind: 'book', id: s.id }); }, alt1: () => { ctx.sfx('stamp'); keep(); }, legend: { confirm: 'Drill this riff', alt1: 'Keep in the book' } }; });
    const ready = Math.round((r.ready || 0) * 100), guess = r.sure < .4;
    fill(box, h('div.ws-list', null, h('div.disp.misreg.ws-song', { style: `font-size:${fitSize(meta.title, W + 6, 'disp', 5.4)}rem` }, meta.title), rows.map(x => x.el)),
      h('div.paper.ws-ready', { style: '--rot:-.8deg' }, h('div.ws-pc', null, h('b', null, `${ready}%`), h('span', null, 'ready')), meter((r.ready || 0), 'var(--blood-ink)'), h('p.ws-say', null, r.text), h('div.kv', null, h('span.dim', null, 'You would hit about'), h('b', null, `${Math.round(r.percent)}% of ${r.notes} notes`)), guess ? h('p.dim.ws-sure', null, 'A guess so far: there is little on file about you.') : null, r.holdingBack?.length ? [h('div.sten.ws-hd', null, 'What stands in the way'), r.holdingBack.slice(0, ctx.narrow ? 2 : 3).map(x => h('div.ws-block', null, h('b', null, x.name), h('p', null, x.text)))] : null),
      riffs.length ? h('div.paper.ink.ws-riffs', { style: '--rot:.5deg' }, h('div.sten.ws-hd', null, riffs.length > 1 ? 'The riffs that decide it' : 'The riff that decides it'), riffs.map(x => x.el)) : null);
    focus.set([...rows, ...riffs], at); ctx.relegend();
  };
  load();
  return { el, focus, backdrop: 'wall', leave: () => { dead = true; }, legend: () => ({ back: 'Back', move: focus.items.length > 1 ? 'Move' : '', ...focus.current?.legend }) };
}
