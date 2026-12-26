/** "Your file" → take everything to another computer, or unpack it there. The work is in core/suitcase.js. */
import { CATEGORIES } from './data/options.js';
import { withGesture } from './core/gesture.js';
import { packSuitcase, openSuitcase } from '../core/suitcase.js';
import { db } from '../core/db.js';
import { h } from './core/dom.js';
const rows = CATEGORIES.find(c => c.id === 'save').rows, mb = (n) => n > 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} kB`;
if (!rows.some(r => r.go === 'travel')) rows.splice(rows.findIndex(r => r.run === 'undo') + 1, 0, { name: 'Move to another computer', type: 'action', go: 'travel', text: 'One file with your songs\' parts, scores, money, career and options. Your music folders are not in it: bring them along.' });
export function travel(ctx) {
  let busy = false; const note = h('p', { style: 'min-height:3.2em;margin:1.2rem 0 0' }), say = (t) => { note.textContent = t; };
  const line = (big, small, go) => { const b = h('button.opt', { type: 'button', style: 'display:block;width:100%;text-align:left;margin:.5rem 0;padding:.7rem 1.4rem;font-size:2.4rem' }, big, h('small', { style: 'display:block;opacity:.8;font-size:.72em' }, small)); b.addEventListener('click', () => work(go)); return { el: b, confirm: () => work(go) }; };
  const pack = async () => {
    say('Packing…'); app().analyzeInBackground?.(false); const b = await packSuitcase({ onProgress: (p) => say(`Packing… ${Math.round(p * 100)}%`) }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `rogue-band-${new Date().toISOString().slice(0, 10)}.rogueband`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); ctx.sfx('stamp');
    say(`${a.download} (${mb(b.size)}) is in your downloads folder. Copy it, the game and your music folder to the other computer, open the game there and choose Unpack.`);
  };
  const unpack = () => withGesture(ctx, 'Pick the file you packed on the other computer. Its name ends in .rogueband.', () => new Promise((res, rej) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.rogueband'; i.oncancel = () => res(); i.onchange = async () => {
      const f = i.files[0]; if (!f) return res();
      try {
        if (!await ctx.ask({ title: 'Unpack it here?', text: ['The scores, money, career and options on this computer are replaced by the ones in the file.', 'Its own guitar buttons, timing and picture quality stay.'], options: [{ label: 'Unpack it', value: true }, { label: 'Leave everything', value: false }], initial: 1 })) return res();
        app().analyzeInBackground?.(false); const n = await openSuitcase(f, { onProgress: (p) => say(`Unpacking… ${Math.round(p * 100)}%`) }); db.held = true; Storage.prototype.setItem = () => { }; // the page still holds the old save and would write it back while it closes
        say(`${n.songs} songs, ${n.charts} of them with parts. Starting again. Then connect your music folder.`); setTimeout(() => location.reload(), 1500); res();
      } catch (e) { rej(e); }
    }; i.click();
  }));
  const app = () => ctx.app, work = async (f) => { if (busy) return; busy = true; try { await f(); } catch (e) { ctx.sfx('deny'); say(e?.message || 'That did not work.'); } finally { busy = false; } };
  const items = [line('Pack', 'On this computer: puts one file in your downloads folder.', pack), line('Unpack', 'On the other computer: opens that file.', unpack)];
  const el = h('div', null, h('div.cr', null, h('div.cr-paper.paper', null, h('h2.disp.misreg', null, 'Pack your bags'), h('p', null, 'Takes the parts written for your songs, your scores, money, career and options to another computer.'), h('p', null, 'Your music folders stay where they are. Bring the same folders along, with the same names, and every song finds its parts again. Only songs you dropped in one by one travel in the file.'), ...items.map(i => i.el), note)));
  const focus = ctx.focus(); focus.set(items); return { el, focus, backdrop: 'wall', legend: () => ({ confirm: 'Choose', back: 'Back' }), nav: (d) => busy && d === 'back' };
}
export const TRAVEL = { screens: { travel } };
