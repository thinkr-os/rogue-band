import { DEFAULTS } from '../../core/settings.js';
import { lookahead } from '../../render/highway/layout.js';
import { h, fill, text, toggle, css } from '../core/dom.js';
import { withGesture } from '../core/gesture.js';
import { CATEGORIES } from '../data/options.js';
import { safe } from './common.js';
const MEM = { cat: 0, row: {} };
const NAMES = ['Doctor Vane', 'The Neighbours', 'Uncle Loud', 'Madame Feedback', 'The Landlord', 'Sir Clanksalot', 'Nobody', 'Mum'];
const same = (a, b) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-6);
/** Two levels: strum through the categories, green opens one, strum through its rows. Yellow is less, blue is more, orange puts it back. */
export function settings(ctx, params = {}) {
  const { S, app } = ctx, P = app.profile; if (params.category) MEM.cat = Math.max(0, CATEGORIES.findIndex(c => c.id === params.category)); let inside = !!params.category, rows = [];
  const cats = h('div.se-cats'), list = h('div.scroll.se-list'), title = h('div.t.sten'), help = h('p'), dflt = h('p.d.dim'), demo = h('div.se-demo', { hidden: true }), focus = ctx.focus({ scroller: list });
  const def = (r) => r.pref ? r.d : r.key in DEFAULTS ? DEFAULTS[r.key] : r.d, get = (r) => (r.pref ? P?.v?.[r.key] : S.get(r.key)) ?? def(r), put = (r, v) => { if (r.pref) safe(() => P.setPref(r.key, v)); else S.set(r.key, v); if (r.key === 'backgroundAnalysis') app.analyzeInBackground?.(v); };
  const opts = (r) => typeof r.options === 'function' ? r.options(ctx) : r.options;
  const show = (r, el) => {
    const v = r.key && get(r); toggle(el, 'changed', !!r.key && !same(v, def(r))); const box = el._val; if (!box) return;
    if (r.type === 'toggle') { box.firstChild || box.append(h('span'), h('div.sw', null, h('i'))); text(box.firstChild, v ? 'on' : 'off'); toggle(box.lastChild, 'on', v); }
    else if (r.type === 'slider') { box.firstChild || box.append(h('span'), h('div.bar', { class: r.min < 0 ? '' : '' }, h('i'))); text(box.firstChild, r.fmt(v)); css(box.lastChild, '--v', ((v - r.min) / (r.max - r.min)).toFixed(3)); }
    else if (r.type === 'choice') text(box, opts(r).find(o => same(o[0], v))?.[1] ?? String(v)); else if (r.value) text(box, r.value(ctx));
  };
  const step = (it, d, { wrap = false } = {}) => {
    const r = it.r, v = get(r); let n = v; if (r.type === 'toggle') n = wrap ? !v : d > 0; else if (r.type === 'slider') { n = +Math.max(r.min, Math.min(r.max, Math.round((v + d * r.step - r.min) / r.step) * r.step + r.min)).toFixed(4); if (wrap && same(n, v)) n = r.min; } else if (r.type === 'choice') { const o = opts(r), i = o.findIndex(x => same(x[0], v)); let j = i + d; if (wrap) j = (j + o.length) % o.length; n = o[Math.max(0, Math.min(o.length - 1, j))][0]; } else return;
    if (same(n, v)) { ctx.sfx('deny'); return; } put(r, n); show(r, it.el); ctx.sfx(r.type === 'slider' ? 'slider' : 'toggle'); if (r.test) safe(() => app.audio?.sfx?.(r.test)); info(r);
  };
  const reset = (it) => { if (!it.r.key) return ctx.sfx('deny'); put(it.r, def(it.r)); show(it.r, it.el); ctx.sfx('stamp'); info(it.r); };
  const info = (r) => {
    text(title, r.name); text(help, r.text); text(dflt, !r.key ? '' : r.type === 'toggle' ? `Normally ${def(r) ? 'on' : 'off'}.` : `Normally ${(r.type === 'slider' ? r.fmt(def(r)) : opts(r).find(o => same(o[0], def(r)))?.[1] || '').toString().replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())}.`);
    demo.hidden = !r.demo; if (r.demo === 'frets') fill(demo, h('div.row', { style: 'height:100%;justify-content:center;gap:1rem' }, [...'grybo'].map(c => h('i', { style: `width:4rem;height:4rem;border-radius:50%;background:var(--${c})` }))));
    if (r.demo === 'speed') { if (demo._n) return; demo._n = 0; fill(demo, h('i', { style: 'position:absolute;left:2.6rem;top:0;bottom:0;width:.4rem;background:var(--bone)' }), Array.from({ length: 6 }, (_, i) => h('i.n', { style: `position:absolute;left:1.8rem;top:${1 + i * 2 % 7}rem;width:2rem;height:2rem;border-radius:50%;background:var(--${'grybo'[i % 5]})` }))); demo.t = 0; } else demo._n = null;
  };
  const RUN = {
    rename: async () => {
      const box = h('input', { type: 'text', maxlength: 24, value: P?.v?.name || '', style: 'width:100%;font:900 3rem var(--f-body);background:none;border:0;border-bottom:.3rem solid;margin-bottom:1rem;outline:0' }); const p = ctx.ask({ title: 'What do they call you?', text: 'Pick one with the guitar, or type your own on the keyboard and press Enter.', body: box, options: [{ label: 'Keep what I typed', value: 'typed' }, ...NAMES.map(n => ({ label: n, value: n }))], cancel: null }); setTimeout(() => { box.focus(); box.select(); }, 30);
      const v = await p; if (v === null) return; const n = P.rename(v === 'typed' ? box.value : v); ctx.sfx('stamp'); ctx.toast(n ? `${n} it is.` : 'Anonymous. Wise.', 'good'); openCat(focus.index);
    },
    export: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(P.exportBlob()); a.download = P.exportName(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); ctx.sfx('stamp'); ctx.toast(`${a.download} is in your downloads folder.`, 'good'); },
    import: () => withGesture(ctx, 'Pick the save file you copied earlier. Its name starts with rogue-band, or with guitar-villain if it is an old one.', () => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { const f = i.files[0]; if (!f) return res(); const r = await f.text().then(t => P.importJSON(t)).catch(e => ({ ok: false, error: e.message })); ctx.sfx(r.ok ? 'stamp' : 'deny'); ctx.toast(r.ok ? r.summary || 'Loaded.' : r.error, r.ok ? 'good' : 'error'); res(); }; i.oncancel = () => res(); i.click(); })),
    undo: async () => { const r = await P.undoImport(); ctx.sfx(r.ok ? 'stamp' : 'deny'); ctx.toast(r.ok ? r.summary || 'Everything is back.' : r.error, r.ok ? 'good' : 'warn'); },
    restart: async () => { if (await ctx.ask({ title: 'Give the city back?', text: 'All seven districts go back to the Headliners. You keep your money, your scores and your wardrobe.', options: [{ label: 'Give it back', value: true }, { label: 'Never', value: false }], initial: 1 })) { app.career.restart(); ctx.sfx('tear'); ctx.toast('The city is theirs. For now.', 'warn'); } },
    defaults: async () => { if (await ctx.ask({ title: 'Back to normal?', text: 'Every option returns to how it came. Your guitar mapping and timing stay.', options: [{ label: 'Reset the options', value: true }, { label: 'Leave them', value: false }], initial: 1 })) { for (const c of CATEGORIES) for (const r of c.rows) if (r.key && c.id !== 'timing') put(r, def(r)); ctx.sfx('stamp'); openCat(focus.index); } },
    wipe: async () => { if (await ctx.ask({ title: 'Burn everything?', stock: 'red', text: ['Scores, money, career, tour favours and trophies: gone. Your music and settings stay.', 'You get one chance to undo it, from this same page.'], options: [{ label: 'Burn it', value: true }, { label: 'Put the matches down', value: false }], initial: 1 })) { P.reset(); ctx.sfx('tear'); ctx.toast('Ashes. You are nobody again.', 'warn'); openCat(focus.index); } },
  };
  const rowEl = (r) => { const val = h('div.se-val'), el = h('div.opt.se-row', { class: r.danger ? 'danger' : '' }, h('i.dot'), h('span.grow.nowrap', null, r.name), val); el._val = val; show(r, el); return el; };
  const openCat = (at = 0) => {
    const c = CATEGORIES[MEM.cat]; rows = c.rows.map(r => { const it = { r, el: rowEl(r) }; it.confirm = () => r.type === 'action' ? (r.go ? ctx.go(r.go) : RUN[r.run]()) : step(it, 1, { wrap: true }); if (r.type !== 'action') { it.alt1 = () => step(it, -1); it.alt2 = () => step(it, 1); it.alt3 = () => reset(it); }
      it.legend = r.type === 'action' ? { confirm: r.go ? 'Open' : 'Do it' } : r.type === 'toggle' ? { confirm: 'Switch', alt3: 'Reset' } : { confirm: r.type === 'choice' ? 'Next' : 'More', alt1: r.type === 'choice' ? 'Previous' : 'Less', alt2: r.type === 'choice' ? 'Next' : 'More', alt3: 'Reset' }; it.focus = () => { MEM.row[c.id] = focus.items.indexOf(it); info(r); }; return it; });
    fill(list, rows.map(r => r.el)); list.scrollTop = 0; toggle(list, 'preview', !inside); if (inside) focus.set(rows, at); drawCats();
  };
  const drawCats = () => { [...cats.children].forEach((e, i) => toggle(e, 'on', inside && i === MEM.cat)); };
  const catItems = CATEGORIES.map((c, i) => ({ el: h('div.opt.se-cat.sten', null, c.name), confirm: () => { MEM.cat = i; inside = true; ctx.sfx('open'); openCat(MEM.row[c.id] || 0); }, focus: () => { MEM.cat = i; openCat(); text(title, c.name); text(help, c.rows.filter(r => r.key || r.go || r.run).map(r => r.name).slice(0, 7).join(', ') + '.'); text(dflt, ''); demo.hidden = true; }, legend: { confirm: 'Open' } }));
  fill(cats, catItems.map(c => c.el)); const toCats = () => { inside = false; focus.scroller = null; focus.set(catItems, MEM.cat); drawCats(); };
  for (const [i, c] of catItems.entries()) c.el.addEventListener('click', (e) => { if (!inside) return; e.stopPropagation(); MEM.cat = i; toCats(); catItems[i].confirm(); ctx.relegend(); });
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Settings'), h('div.sub', null, 'Everything saves by itself.')), h('div.cols.se', null, cats, list, h('div.se-help.paper', null, title, help, demo, dflt)));
  if (inside) { focus.scroller = list; openCat(MEM.row[CATEGORIES[MEM.cat].id] || 0); } else toCats();
  return {
    el, focus, backdrop: 'wall', repeat: new Set(['alt1', 'alt2']), save: () => ({ inside, cat: MEM.cat }), enter: (saved) => { if (saved?.inside && !inside) { MEM.cat = saved.cat; catItems[MEM.cat].confirm(); } },
    legend: () => ({ back: inside ? 'Categories' : 'Back', move: inside ? 'Options' : 'Categories', ...focus.current?.legend }), back: () => { if (!inside || params.category) return false; ctx.sfx('back'); toCats(); ctx.relegend(); return true; },
    nav: (d) => { if (d !== 'left' && d !== 'right') return false; const it = focus.current; if (!inside) { if (d === 'right') it.confirm(); return true; } if (it.alt1) step(it, d === 'left' ? -1 : 1); return true; },
    tick: (dt) => { if (demo.hidden || demo._n === null) return; const look = lookahead(S.get('noteSpeed')), W = 32; demo.t = (demo.t || 0) + dt; let i = 0; for (const n of demo.querySelectorAll('.n')) { const t = ((i++ * .5 - demo.t) % 3 + 3) % 3; css(n, 'transform', `translateX(${(t / look * W).toFixed(2)}rem)`); } },
  };
}
