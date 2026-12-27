import { h, fill, text } from '../core/dom.js';
import { fitSize } from '../art/posters.js';
import { ITEM } from '../../modes/catalog.js';
import { OWN, SLOTS, wearId } from '../../modes/closet.js';
import { levelBar, pointsText, rosterOf, stand } from './shared.js';
import { Pen } from './names.js';
const MEM = { at: 0 };
/** One character: name, body, clothes, skills. params.fresh: just made, so red may also throw them away again. */
export function person(ctx, params = {}) {
  const R = rosterOf(ctx), id = params.id, fresh = !!params.fresh, S = stand(ctx, () => el), name = h('div.sh-name.disp.misreg'), what = h('div.pp-what'), focus = ctx.focus(); let c = R.one(id), pen = null;
  const gone = !c; if (gone) queueMicrotask(() => ctx.router.back()); c ||= { name: '', base: 'vane', wear: {}, level: 1, progress: 0, into: 0, need: 1, points: 0, body: '' };
  const val = () => h('b.pp-val.nowrap.grow'), V = { name: val(), body: val(), wear: val(), skills: val() }, row = (label, v, o) => ({ el: h('div.opt.pp-row', null, h('span.pp-lab', null, label), v), ...o });
  const rename = (n) => { const r = R.change(id, { name: n }); if (!r.ok) { ctx.sfx('deny'); ctx.toast(r.text, 'warn'); } draw(); }, idea = () => { ctx.sfx('toggle'); rename(R.idea(c.name)); };
  const write = () => { ctx.sfx('open'); V.name.classList.add('writing'); V.name._t = undefined; pen = new Pen({ box: V.name, sfx: ctx.sfx, name: fresh ? '' : c.name, done: (n) => { pen = null; V.name.classList.remove('writing'); V.name._t = undefined; if (n) rename(n); else draw(); ctx.relegend(); } }); ctx.relegend(); };
  const body = (d) => { const l = R.bodies().filter(b => b.open), i = l.findIndex(b => b.id === c.base); if (l.length < 2) { ctx.sfx('deny'); return ctx.toast('One body so far. The Gear Shop has more, and so do the Rogue Tours.'); } R.change(id, { base: l[(i + d + l.length) % l.length].id }); ctx.sfx('toggle'); draw(); };
  const finish = () => { ctx.sfx('stamp'); if (fresh) ctx.toast(`${c.name} is on the list.`, 'good'); ctx.router.back(); };
  const rows = [
    row('Name', V.name, { confirm: write, alt1: idea, alt2: idea, legend: { confirm: 'Write one', alt1: 'Another idea', alt2: 'Another idea' } }),
    row('Body', V.body, { confirm: () => body(1), alt1: () => body(-1), alt2: () => body(1), legend: { confirm: 'Next', alt1: 'Previous', alt2: 'Next' } }),
    row('Clothes', V.wear, { confirm: () => ctx.go('wardrobe', { char: id }), legend: { confirm: 'Open the wardrobe' } }),
    row('Skills', V.skills, { confirm: () => ctx.go('skills', { id }), legend: { confirm: 'Open the tree' } }),
    { el: h('div.opt.btn.pp-done', null, fresh ? 'That is them' : 'Done'), confirm: finish, legend: { confirm: 'Done' } } ];
  function draw() {
    c = R.one(id) || c; text(V.name, c.name); text(V.body, c.body); const on = SLOTS.filter(s => (c.wear[s] ?? OWN[s]) !== OWN[s]).map(s => ITEM[wearId(c.base, s, c.wear[s])]?.name).filter(Boolean); text(V.wear, on.length > 2 ? `${on[0]} and ${on.length - 1} more` : on.join(', ') || 'As they always were');
    fill(V.skills, c.points ? h('span.brass', null, pointsText(c.points)) : c.learnt ? `${c.learnt} learnt` : 'None yet'); name.style.fontSize = fitSize(c.name || 'A', 40, 'disp', 5) + 'rem'; text(name, c.name); fill(what, levelBar(c), h('p', null, ITEM[`villain:${c.base}`]?.text || '')); S.show(c.base, c.wear);
  }
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, fresh ? 'New Character' : 'Character'), h('div.sub', null, fresh ? 'A name, a body and something to wear. All of it can be changed later.' : 'Clothes are bought once, and everybody may wear them.'), h('div.grow')), h('div.cols.sh', null, h('div.col.sh-left', null, h('div.pp-rows.paper.ink', null, rows.map(r => r.el))), h('div.sh-right', null, S.hole, S.art, h('div.sh-card', null, name, what))));
  if (!gone) draw(); focus.set(rows, MEM.on === id ? MEM.at : 0); const more = R.list.length > 1;
  return {
    el, focus, viewport: S.hole, get backdrop() { return ctx.app.engine && ctx.app.previewLook ? 'scrim' : 'wall'; }, repeat: new Set(['alt1', 'alt2']), legend: () => pen ? pen.legend : { back: fresh && more ? 'Never mind' : 'Back', move: 'Move', ...focus.current?.legend }, leave: () => { MEM.on = id; MEM.at = focus.index; S.end(); },
    nav: (d) => { if (pen) { pen.nav(d); return true; } if (d === 'left' && focus.current.alt1) { focus.current.alt1(); return true; } if (d === 'right' && focus.current.alt2) { focus.current.alt2(); return true; } return false; }, key: (e) => { if (!pen) return false; const used = pen.key(e); if (used) e.preventDefault?.(); return used; },
    back: () => { if (pen) { pen.nav('back'); return true; } if (!fresh || !more) return false; ctx.ask({ title: `Keep ${c.name}?`, text: 'They are on the list already.', options: [{ label: 'Keep them', value: true }, { label: 'Never mind them', value: false }], cancel: null }).then(a => { if (a === null) return; if (!a) { R.remove(id); ctx.sfx('rip'); } ctx.router.back(); }); return true; },
  };
}
