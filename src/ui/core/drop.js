import { h } from './dom.js';
import { plural } from './fmt.js';
/** Music can be dropped on any menu. Returns a function that removes the listeners. */
export function dropMusic(ctx, gv) {
  const veil = h('div.dropveil', { hidden: true }, h('div.paper', { style: '--rot:-1.6deg' }, h('div.disp.misreg', null, 'Hand it over'), h('p', null, 'Drop a folder or some songs anywhere.'))); gv.append(veil); let out = 0;
  const files = (e) => [...(e.dataTransfer?.types || [])].includes('Files'), idle = () => !['playing', 'loading'].includes(ctx.app.state), hide = () => { veil.hidden = true; };
  const on = {
    dragover: (e) => { if (!files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = idle() ? 'copy' : 'none'; if (idle()) veil.hidden = false; clearTimeout(out); out = setTimeout(hide, 220); },
    drop: async (e) => {
      if (!files(e)) return; e.preventDefault(); hide(); if (!idle()) return; const lib = ctx.app.library, dt = e.dataTransfer; ctx.sfx('open'); ctx.toast('Going through it.');
      try { const r = await (lib.addDrop ? lib.addDrop(dt) : lib.addFiles([...dt.files])), n = typeof r === 'number' ? r : r?.added ?? r?.length; ctx.toast(n === 0 ? 'Nothing playable in there, or you already had it.' : n ? `${plural(n, 'song')} added.` : 'Added.', n === 0 ? 'warn' : 'good'); } catch (err) { ctx.toast(err.message, 'error'); }
    },
  };
  for (const k in on) addEventListener(k, on[k]); return () => { for (const k in on) removeEventListener(k, on[k]); veil.remove(); };
}
