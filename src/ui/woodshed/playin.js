import { h, fill, text, css } from '../core/dom.js';
import { guitarArt, guitarFollower } from '../art/guitar.js';
import { noteSeq, ladder, songNames, train } from './notes.js';
const HOLD = 1.5;
/** Play the notes that trip you up; the game writes them down. While it listens the frets belong to the music, so the only way out is a long hold of red. */
export function playin(ctx) {
  const T = ctx.app.trainer, sheet = h('div.paper.ws-sheet', { style: '--rot:-.7deg' }), say = h('div.ws-heard.mark'), notes = h('div.ws-chips'), hold = h('i'), art = guitarArt(), follow = guitarFollower(art, -1), rows = h('div.ws-acts'), info = h('div.ws-found'), focus = ctx.focus(); let cap = null, listening = false, red = false, redT = 0, dead = false, n = 0;
  sheet.append(h('i.scrap', { style: 'top:-2.1rem;left:12%;transform:rotate(-4deg)' }), say, notes, info, h('div.meter.ws-hold', null, hold));
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Play It In'), h('div.sub', null, 'Two to five notes, as fast or slow as you like. Then stop.')), h('div.cols.ws', null, h('div.col.grow', null, sheet, h('div.ws-gtr', null, art.el)), rows));
  const heard = (l) => { n = l.length; text(say, n > 5 ? 'That is a lot. The hardest five will do.' : n > 1 ? 'Got it. Stop when that is all of it.' : 'One. Go on.'); fill(notes, noteSeq(l.slice(-14), { cls: 'big' })); };
  const listen = () => { listening = true; n = 0; text(say, 'Listening. Play the bit that goes wrong.'); fill(notes, h('span.ws-ghost', null, 'Strum or hammer, single notes or chords. A second of silence ends it.')); fill(info); fill(rows, h('div.ws-steps', null, ['Play it once. The way it is meant, not the way it goes.', 'Stop for a second.', 'Check that the game heard you, then train it.'].map((x, i) => h('div.ws-step', null, h('b.sten', null, i + 1), h('span', null, x))))); focus.set([], 0);
    const c = cap = T.capture({ onNote: heard, pauseMs: 1100 }); c.done.then(x => { if (!dead && cap === c && x) found(x); }); ctx.relegend(); };
  const found = (c) => {
    listening = false; ctx.sfx('stamp'); css(hold, '--v', 0); text(say, 'Is this it?'); fill(notes, noteSeq(c.notes, { index: c.tries ? c.fails?.index : -1, cls: 'big' })); fill(info, h('div.sten.ws-fname', null, c.name), h('p', null, c.tries > 3 ? c.text : 'New to us. The first bars will show where it breaks.'), c.breaksAt && c.needed ? ladder(c.breaksAt, c.needed, { any: c.anySpeed }) : null, songNames(ctx, c.songs, 2));
    const act = (label, confirm, first, note) => ({ el: h('div.opt', { class: first ? 'btn ws-first' : '' }, h('span.grow.nowrap', null, label), note ? h('span.dim.nowrap', null, note) : null), confirm, legend: { confirm: label } }), items = [act('Train this', () => train(ctx, { kind: 'combos', ids: [c.id], minutes: 6 }), true, '6 minutes'), act('Not quite, again', () => { ctx.sfx('open'); listen(); }), act('Keep it for later', () => { ctx.toast('It is on your list of nemeses.', 'good'); ctx.back(); ctx.sfx('confirm'); })];
    fill(rows, items.map(i => i.el)); focus.set(items, 0); ctx.relegend();
  };
  const leave = () => { ctx.sfx('back'); T.stopCapture(); listening = false; ctx.router.back(); };
  listen();
  return {
    el, focus, backdrop: 'wall', leave: () => { dead = true; T.stopCapture(); }, legend: () => listening ? { back: 'Hold: leave', move: 'Everything you play is written down' } : { back: 'Back', move: 'What now', ...focus.current?.legend },
    nav: (d, info2) => listening && !(d === 'back' && info2?.source === 'mouse'), back: () => { if (listening) { leave(); return true; } return false; }, key: (e) => { if (!listening || e.key !== 'Escape') return false; leave(); return true; },
    raw: (e) => { follow(e); if (!listening) return; if (e.type === 'fret') { const only = e.mask === 2; if (only !== red) { red = only; redT = 0; } } else if (e.type === 'strum') redT = -9; T.input(e); },
    tick: (dt) => { if (!listening) return; if (red) { redT += dt; css(hold, '--v', Math.max(0, Math.min(1, (redT - .3) / (HOLD - .3))).toFixed(3)); if (redT > HOLD) leave(); } else css(hold, '--v', 0); },
  };
}
