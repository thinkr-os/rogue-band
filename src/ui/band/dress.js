import { h, fill, text, toggle } from '../core/dom.js';
import { library as crates } from '../screens/library.js';
import { song as songPage } from '../screens/song.js';
import { num, pct } from '../core/fmt.js';
import { mark } from './icons.js';
import { followText, partState, singable } from './parts.js';
import { metaOf, partChips, sumsOf } from './shared.js';
/**
 * What the song list and the song page say about parts, put onto the screens that exist. They keep working if those screens change: whatever is not found is left out.
 */
const jobText = (ctx, e) => { if (!e || e.done) return ''; const m = metaOf(ctx, e.songId); return `Taking apart: ${m?.title || 'a song'}, ${pct(e.progress || 0)}${e.left > 1 ? `. ${num(e.left - 1)} waiting` : ''}`; };
/** The crates: four marks per song, and what is on the table right now. */
export function library(ctx, params, entry) {
  const s = crates(ctx, params, entry), { app } = ctx, sums = sumsOf(ctx), o = s.list?.o; if (!o?.create || !o.render) return s; const { create, render } = o, strip = h('div.l-strip.bd-apart', { hidden: true }), head = s.el.querySelector('.l-sub');
  o.create = () => { const r = create(); r.parts = h('div.l-parts'); (r.sk || r.best)?.before(r.parts); return r; }; o.render = (r, it, i) => { render(r, it, i); if (it.hdr || !it.s || !r.parts) return; const p = it.s.parts, k = it.s.id + (p ? 1 : 0) + (p?.real ? 1 : 0) + p?.vocals; if (k === r._pk) return; r._pk = k; const st = partState(it.s, p); fill(r.parts, st === 'new' ? null : partChips(it.s, p || undefined)); toggle(r.parts, 'mix', st !== 'real'); };
  const say = (e) => { const t = jobText(ctx, e); strip.hidden = !t; text(strip, t); toggle(s.el, 'apart', !!t); }; head?.append(strip); const off = app.on?.('separation', e => { if (e?.done) sums.forget(e.songId); say(e); }); say(app.separating); const { leave } = s; s.leave = () => { off?.(); leave?.(); }; return s;
}
/** The song page: one more line under the difficulties, about what is in the song, and one for the voice. */
export function song(ctx, params, entry) {
  const s = songPage(ctx, params, entry), { app } = ctx, meta = metaOf(ctx, params?.id), mid = s.el.querySelector('.sg-diffs'), f = s.focus; if (!meta || !mid || !f?.items?.length) return s; const sums = sumsOf(ctx), chips = h('span.sg-chips'), say = h('span.nowrap.grow'), row = { el: h('div.opt.sg-parts', null, h('b.nowrap', null, 'The parts'), chips, say), confirm: () => ctx.go('parts', { id: meta.id }), legend: { confirm: 'Open' } };
  const sing = { el: h('div.opt.sg-parts.sg-sing', { hidden: true }, mark('mic'), h('b.nowrap', null, 'Sing it'), h('span.nowrap.grow')), confirm: () => ctx.go('sing', { id: meta.id }), legend: { confirm: 'Open' } }, band = { el: h('div.opt.sg-parts.sg-band', null, mark('people'), h('b.nowrap', null, 'Play it as a band')), confirm: () => ctx.go('band', { id: meta.id }), legend: { confirm: 'Open' } }, box = h('div.sg-more', null, row.el, h('div.sg-two', null, sing.el, band.el));
  const draw = (sum, job) => { const m = metaOf(ctx, meta.id) || meta, st = partState(m, sum), v = sum ? sum.vocals : singable(m); fill(chips, partChips(m, sum || undefined)); text(say, job || (st === 'real' ? followText(sum) : st === 'mix' ? 'Still in one piece' : st === 'odd' ? 'Written by hand' : '')); const on = !!v && v !== 'maybe'; if (sing.el.hidden === on) { sing.el.hidden = !on; const cur = f.current; f.set([...base, row, ...(on ? [sing] : []), band], 0); f.toItem(cur, { silent: true }); } text(sing.el.lastChild, v === 'spoken' ? 'mostly spoken' : ''); };
  // with more than one player in the places, a song from here is a song for all of them
  for (const it of f.items) if (it.legend?.confirm === 'Play') { const alone = it.confirm; it.confirm = () => app.room?.size > 1 ? ctx.go('band', { id: meta.id }) : alone(); }
  const base = [...f.items], at = f.index; mid.after(box); f.set([...base, row, band], at); draw(sums.of(meta)); sums.ask(meta).then(x => { if (s.el.isConnected) draw(x); }); const off = app.on?.('separation', e => { if (e?.songId !== meta.id) return; if (e.done) { sums.forget(meta.id); sums.ask(metaOf(ctx, meta.id)).then(x => draw(x)); } else draw(sums.of(meta), `Taking it apart, ${pct(e.progress || 0)}`); });
  const { legend, leave } = s; s.legend = () => { const l = legend(), it = s.focus === f && f.current; return it === row || it === sing || it === band ? { ...l, confirm: 'Open' } : l; }; s.leave = () => { off?.(); leave?.(); }; return s;
}
