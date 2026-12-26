/**
 * The wardrobe screen and its ways in, inside the real App, UI, modes and InputManager, with a stand-in for every piece that is not made yet (wardrobe-all.mjs).
 *   build: node tools/build.mjs --entry=test/ui-wardrobe.js --out=test/out/ui-wardrobe.html      ALWAYS with --out: without it the build replaces the game itself
 *   &people=2 the crew page of the Heist (ui-heist-crew.js), otherwise ui.js with all its parameters (&heist=old is the Heist the game uses)
 *   &fake=1 app.previewLook answers with a flat figure in ui.viewport, in the dye it was asked for (the real one is drawn by the engine)
 *   &cash=5000  &own=body:vane.surgeon,dye:rust or all  &wear={"vane":{"body":"surgeon"}}  &unseen=1 what is owned is marked as new
 */
import './wardrobe-all.mjs'; import { DYES } from '../src/render/characters/wardrobe/index.js'; import { CLOTHES, OWN } from '../src/modes/closet.js';
(async () => {
const q = new URLSearchParams(location.search), page = q.has('people') ? import('./ui-heist-crew.js') : import('./ui.js');
await page; const { app, ui, profile } = window, v = profile.v; window.looks = [];
if (q.has('fake')) {
  const e = document.createElement('div'); e.id = 'fake'; e.style.cssText = 'position:absolute;pointer-events:none;display:none;z-index:0'; document.getElementById('stage').append(e); let now = null; app.engine ??= {};
  const place = () => { const r = ui.viewport; e.style.display = now && r ? '' : 'none'; if (r) e.style.cssText += `;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`; };
  app.previewLook = (item) => { window.looks.push(item); now = item; if (item) { const w = item.wear || {}, d = DYES[w.dye] || {}; e.innerHTML = `<svg viewBox="0 0 100 200" style="width:100%;height:100%"><ellipse cx="50" cy="192" rx="34" ry="6" fill="#0008"/><path fill="${d.main || '#4b4252'}" d="M26 70q24-14 48 0l8 70H64l-3 50H52l-2-46-2 46h-9l-3-50H18Z"/><path fill="${d.second || '#a33'}" d="M44 66h12l-3 60h-6Z"/><circle cx="50" cy="42" r="18" fill="#cdb79a"/><path fill="${d.leather || '#222'}" d="M30 34h40l-6-20H36Z"/><text x="50" y="105" font-size="6" text-anchor="middle" fill="#fff">${item.who || item.key}</text><text x="50" y="113" font-size="6" text-anchor="middle" fill="#fff">${item.slot ? w[item.slot] : ''}</text></svg>`; } requestAnimationFrame(place); return !!item; };
  ui.on?.('viewport', place);
}
if (q.has('cash')) v.cash = +q.get('cash'); const own = q.get('own'); if (own) for (const id of own === 'all' ? CLOTHES.map(i => i.id) : own.split(',')) { if (!v.owned.includes(id)) v.owned.push(id); if (!q.has('unseen')) v.seenItems.push(id); }
if (q.has('wear')) for (const [who, w] of Object.entries(JSON.parse(q.get('wear')))) v.wardrobe[who] = { ...OWN, ...w };
const until = () => new Promise(r => { const f = () => window.ready ? r() : setTimeout(f, 20); f(); }); await until(); const id = ui.router.id; if (id !== 'title') ui.router.reset(id === 'menu' ? ['menu'] : ['menu', id], q.has('p') ? JSON.parse(q.get('p')) : undefined); window.dressed = 1;
})();
