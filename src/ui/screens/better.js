import { h, fill, text, toggle } from '../core/dom.js';
import { num, plural } from '../core/fmt.js';
import { ic } from './common.js';
/** "Better Notes": the two extras a player can fetch with a button (src/stems/get). Everything on this page also works while it is closed. */
const mb = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`;
const CARDS = [
  { id: 'notes', stock: '', rot: '-.7deg', name: 'Better notes', copy: 'Splits every song into guitar, bass, drums, keys and voice. Your notes then come from the instrument itself, not from a guess at the whole mix.',
    gains: ['Guitar and bass the way they were really played', 'Miss a note and only your part drops out', 'Sing the songs in your library'], from: 'Made by becruily and by Meta AI (Demucs). Comes straight from their pages on Hugging Face, for your own use.' },
  { id: 'words', stock: 'kraft', rot: '.6deg', name: 'Lyrics', copy: 'Listens to the singer and writes the words down, for songs that came without any. Mumblers get what they deserve.',
    gains: ['Words on screen while you sing', 'Timed to the voice, line by line', 'Brings better notes along if you do not have them'], from: 'Whisper by OpenAI, MIT License. Comes from Hugging Face.' },
];
const WRONG = {
  offline: () => 'The connection went away. What has come down is kept, so just carry on.', busy: () => 'Their server is busy. What has come down is kept. Try again in a bit.', gone: () => 'The page it comes from has closed. A newer version of the game may know another one.',
  full: (v) => `Not enough room on this disk. It needs about ${mb(v.total * 2 + 2e8 - v.got)} for a moment, and half of that afterwards.`, damaged: () => 'What came down was damaged, so I threw it away. Try once more.',
};
const PHASE = { download: (v) => `${mb(v.got)} of ${mb(v.total)}`, check: () => 'Checking that it is the right thing', store: () => 'Putting it away' };
export function better(ctx) {
  const { app } = ctx, X = app.extras, focus = ctx.focus(), foot = h('p.bt-foot');
  const cards = CARDS.map(c => {
    const state = h('p.bt-state'), bar = h('i'), meter = h('div.meter', null, bar), stamp = h('div.stamp.blood.bt-stamp', { hidden: true, style: '--rot:-9deg' }, 'Installed'), label = h('span'), note = h('span.dim.nowrap'), btn = h('div.opt.btn.bt-go', null, label, note);
    const el = h('div.bt-card.paper', { class: c.stock, style: `--rot:${c.rot}` }, h('div.disp.bt-name', null, c.name), h('p.bt-copy', null, c.copy), h('ul.bt-gains', null, c.gains.map(g => h('li', null, ic('check'), h('span', null, g)))), h('p.dim.bt-from', null, c.from), h('div.grow'), state, meter, btn, stamp, h('i.scrap', { style: 'top:-2.1rem;left:38%;transform:rotate(3deg)' }));
    const v = () => X?.view(c.id) || { state: 'unknown', got: 0, total: 0 }, busy = () => v().state === 'getting' || v().waiting;
    const act = async () => {
      const s = v(); if (!X || s.state === 'unknown') return ctx.sfx('deny'); if (busy()) { ctx.sfx('back'); return X.stop(c.id); }
      if (s.state === 'have') {
        if (!s.stored) { ctx.sfx('stamp'); return ctx.toast('Nothing to do. It is working already.', 'good'); }
        if (await ctx.ask({ title: `Remove ${c.name.toLowerCase()}?`, text: `Gives back ${mb(s.total)}. ${c.id === 'notes' ? 'Songs that were split already keep their notes, new ones play the old way.' : 'Words that were written down already stay.'}`, options: [{ label: 'Remove it', value: true }, { label: 'Keep it', value: false }], initial: 1, cancel: false })) { ctx.sfx('tear'); await X.remove(c.id).catch(e => ctx.toast(e.message, 'error')); } return;
      }
      if (s.able === false) { ctx.sfx('deny'); return ctx.toast('It needs a graphics card with WebGPU, and I cannot find one here. The game plays without.', 'warn'); }
      ctx.sfx('confirm'); X.get(c.id).catch(() => { }); // what goes wrong stands on the card
    };
    const draw = () => {
      const s = v(), on = busy(), have = s.state === 'have'; toggle(meter, 'off', !on && s.state !== 'part'); bar.style.setProperty('--v', (s.total ? Math.min(1, s.got / s.total) : 0).toFixed(3)); stamp.hidden = !have; toggle(el, 'have', have);
      text(state, s.waiting ? 'Better notes first, then this' : on ? PHASE[s.phase]?.(s) || '' : s.error ? WRONG[s.error.code]?.(s) || s.error.message : have ? s.bare ? 'Working, without the second guitar expert: that page has closed.' : c.id === 'notes' ? split() : 'Words are written down after a song has been split.' : s.state === 'part' ? `${mb(s.got)} of ${mb(s.total)} are here already.` : s.able === false ? 'This computer has no graphics card it could run on.' : ''); toggle(state, 'blood', !!s.error && !on);
      text(label, on ? 'Stop' : have ? s.stored ? 'Remove' : 'Installed' : s.state === 'part' ? 'Carry on' : s.able === false ? 'Not on this computer' : 'Get it'); text(note, on ? s.phase === 'download' && !s.waiting ? `${Math.floor(100 * s.got / s.total)} %` : '' : have ? s.stored ? mb(s.total) : 'came with the game' : s.able === false ? '' : s.state === 'part' ? `${mb(s.total - s.got)} to go` : `${mb(s.total)}, once`);
      it.legend = { confirm: on ? 'Stop' : have ? s.stored ? 'Remove' : 'Fine' : s.state === 'part' ? 'Carry on' : 'Get it' };
    };
    const it = { el: btn, confirm: act, draw, card: el }; return it;
  });
  const split = () => { const L = (app.library?.songs || []).filter(s => s.kind === 'file'), n = L.filter(s => s.parts?.real).length; return !L.length ? 'Working. Bring some music.' : n >= L.length ? 'Every song you have is split.' : ctx.S.get('separateInBackground') === false ? `${num(n)} of ${plural(L.length, 'song')} split. More under The Parts of a song.` : `${num(n)} of ${plural(L.length, 'song')} split, the rest while you are in the menus.`; };
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Better Notes'), h('div.sub', null, 'Two extras. Free, fetched once, and the game plays without them.')), h('div.cols.bt', null, cards.map(c => c.card)), foot);
  text(foot, 'This is the only time the game goes online. Your music stays where it is.'); const draw = () => { for (const c of cards) c.draw(); ctx.relegend(); }; draw(); focus.set(cards, 0); X?.look?.().then(draw, () => { });
  const offs = [X?.on('change', draw), app.on?.('separation', e => { if (e?.done) draw(); })];
  return { el, focus, backdrop: 'wall', leave: () => offs.forEach(f => f?.()), legend: () => ({ back: 'Back', move: 'Extras', ...focus.current?.legend }), nav: (d) => { if (d !== 'left' && d !== 'right') return false; focus.to(d === 'left' ? 0 : 1); return true; } };
}
