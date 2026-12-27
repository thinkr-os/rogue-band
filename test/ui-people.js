/**
 * The characters' screens inside the real App, UI, modes and InputManager. Everything of ui.js (or, with &band=1, of ui-band.js) works here too.
 *   build: node tools/build.mjs --entry=test/ui-people.js --out=test/out/ui-people.html      ALWAYS with --out: without it the build replaces the game itself
 *   ?at=characters|person|skills|wardrobe|menu|setup  &n=5 (people)  &lv=9 (level of the first)  &learnt=5  &fresh=1  &fake=1 (a flat figure instead of the engine)
 */
import './wardrobe-all.mjs'; import { DYES } from '../src/render/characters/wardrobe/index.js'; import { CLOTHES } from '../src/modes/closet.js'; import { isOpen, treeOf, xpFor } from '../src/modes/people/skills.js';
(async () => {
const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) ? +q.get(k) : d; await (q.has('band') ? import('./ui-band.js') : import('./ui.js')); await new Promise(r => { const f = () => window.ready ? r() : setTimeout(f, 20); f(); }); const { app, ui } = window, p = app.profile, R = p.roster, v = p.v;
if (q.has('fake')) {
  const e = document.createElement('div'); e.id = 'fake'; e.style.cssText = 'position:absolute;pointer-events:none;display:none;z-index:0'; document.getElementById('stage').append(e); let now = null; app.engine ??= {}; window.looks = [];
  const place = () => { const r = ui.viewport; e.style.display = now && r ? '' : 'none'; if (r) e.style.cssText += `;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`; };
  app.previewLook = (item) => { window.looks.push(item); now = item; if (item) { const w = item.wear || {}, d = DYES[w.dye] || {}; e.innerHTML = `<svg viewBox="0 0 100 200" style="width:100%;height:100%"><ellipse cx="50" cy="192" rx="34" ry="6" fill="#0008"/><path fill="${d.main || '#4b4252'}" d="M26 70q24-14 48 0l8 70H64l-3 50H52l-2-46-2 46h-9l-3-50H18Z"/><circle cx="50" cy="42" r="18" fill="#cdb79a"/><text x="50" y="105" font-size="6" text-anchor="middle" fill="#fff">${item.who}</text></svg>`; } place(); return !!item; }; ui.on?.('viewport', place);
}
for (const id of ['villain:stitch', 'villain:boiler', 'villain:static', ...CLOTHES.map(i => i.id)]) if (!v.owned.includes(id)) v.owned.push(id);
const N = ['Moira', 'Big Tim', 'The Landlord', 'Soggy Dave', 'Wilhelmina Fog', 'Nan'], B = ['vane', 'stitch', 'static', 'boiler'], D = Object.keys(DYES); for (let i = R.list.length; i < num('n', 5); i++) { const c = R.create({ name: N[i % 6], base: B[i % 4] }).character; c.seed = 77 + i * 13 + num('seed', 0); if (i) { c.xp = xpFor(2 + i * 3) + 20; c.songs = i * 9; c.wear[c.base] = { ...R.wearing(c), dye: D[i * 3 % D.length] }; } }
const c = R.list[0]; if (c) { c.xp = xpFor(num('lv', 9)) + 57; c.songs = 41; for (let i = 0; i < num('learnt', 6); i++) { const l = treeOf(c.seed).filter(n => !c.picks.includes(n.id) && isOpen(n, new Set(c.picks))); c.picks.push((l.find(n => n.big) || l.at(-1)).id); } } p.emit('change'); app.room?.sync();
const at = q.get('at'); if (at) ui.router.reset(at === 'menu' ? ['menu'] : at === 'characters' || at === 'band' || at === 'setup' ? ['menu', at] : ['menu', 'characters', at], at === 'wardrobe' ? { char: c.id } : at === 'person' || at === 'skills' ? { id: c.id, fresh: q.has('fresh') } : undefined); window.dressed = 1;
})();
