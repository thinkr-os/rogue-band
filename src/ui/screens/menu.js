import { h, svg, fill } from '../core/dom.js';
import { MODE_ART, emblem, villain } from '../art/illustrations.js';
import { fitSize } from '../art/posters.js';
import { plural } from '../core/fmt.js';
import { safe, purse } from './common.js';
import { NAME } from '../../core/brand.js';
import { playerStrip } from '../band/slots.js';
import { hasShed } from '../woodshed/index.js';
/**
 * The main menu is the bill on a gig poster. Five lines are what people come here for, each with a few words next to it that say what it is; everything else stands
 * underneath in short rows with a name in front, so nothing has to be selected to find out where it lives.
 */
const BILL = [
  { id: 'heist', name: 'Heist', role: 'disp', max: 10.2, cap: 'The big run: riffs, fights and bosses', art: 'heist', stock: 'kraft', line: 'One run through your library. Pick a route, collect perks, and do not get caught before the boss at the end.', go: c => c.go('heist'), status: c => { const v = safe(() => c.app.heist.hub()); return v?.hasRun ? `Run in progress: ${v.run.actName}, ${v.run.cover} Cover left` : 'A run takes about 30 minutes'; } },
  { id: 'quick', name: 'Quick Play', role: 'body', max: 6.3, cap: 'Any song you own, right now', art: 'quickplay', stock: 'red', line: 'Pick any song you own and play it. The part is written for you on the spot.', go: c => c.go('library', { mode: 'quickplay' }), status: c => { const n = c.app.library?.songs?.length || 0; return n ? `${plural(n, 'song')} on the crates` : 'No music yet. Add a folder first.'; } },
  { id: 'takeover', name: 'Takeover', role: 'disp', max: 6.8, cap: 'The story: win the city, song by song', art: 'takeover', stock: '', line: 'Seven districts, seven Heroes, one of you. Take the city venue by venue with songs from your own library.', go: c => c.go('takeover'), status: c => { const v = safe(() => c.app.career.view()); return !v || v.empty ? v?.text || 'Add some music and the city opens up.' : v.finished ? 'The city is yours. All of it.' : `${v.taken} of ${v.total} districts taken${v.next ? `. Next: ${v.next.name}` : ''}`; } },
  { id: 'practice', name: 'Rehearsal', role: 'body', max: 5.6, cap: 'Practice: loop it, slow it down', art: 'practice', stock: '', line: 'Loop the hard part, slow it down, and let the speed creep back up when you play it clean.', go: c => c.go('library', { mode: 'practice' }), status: c => { const l = safe(() => c.app.profile.v.lastMisses); return l ? 'Your last bad section is waiting' : 'Nobody has to hear this'; } },
];
/** With the trainer on board, rehearsing is one of the things you do in the Woodshed. */
const SHED = { id: 'practice', name: 'The Woodshed', role: 'body', max: 5.6, cap: 'Practice the bits that beat you', art: 'practice', stock: '', line: 'Train on riffs instead of songs. The game knows which notes trip you up and makes music out of exactly those.', go: c => c.go('woodshed'), status: c => { const n = safe(() => c.app.trainer.nemeses(1)[0]); return n ? `Beating you right now: ${n.name.toLowerCase()}` : 'Nobody has to hear this'; } };
/** The short rows under the big lines, and what stands in front of them. */
const ROWS = [['more', 'More ways to play'], ['parts', 'Drums and singing'], ['yours', 'Your stuff'], ['help', 'Help and setup']];
const FINE = [
  { id: 'versus', row: 'more', name: 'Versus', art: 'versus', stock: 'red', line: 'Beat an AI Hero with stolen powers, duel a friend for score, share a stage, or pass the guitar round at a party.', go: c => c.go('versus'), status: () => 'Battle, duel, co-op, party' },
  { id: 'live', row: 'more', name: 'Live Wire', art: 'live', stock: 'ink', line: 'Play along with anything this PC can hear: a video, a stream, a DJ set in another tab.', go: c => c.go('live'), status: () => 'Notes are written a few seconds ahead of you' },
  { id: 'job', row: 'more', name: "Tonight's Job", art: 'job', stock: 'kraft', line: 'One song a day with terms attached. Finish it for cash and keep the streak alive.', go: c => c.go('jobs'), status: c => { const d = safe(() => c.x.challenges?.daily()); return !d ? 'New every midnight' : d.done ? `Done for today. ${d.streakText || ''}` : `${d.song.title}, ${d.goals.length} goals`; } },
  { id: 'shop', row: 'yours', name: 'Black Market', art: 'shop', line: 'Guitars, villains, highways, flames. No receipts.', go: c => c.go('shop'), status: c => safe(() => c.x.shop?.view().tip, '') },
  { id: 'trophies', row: 'yours', name: 'Rap Sheet', icon: 'trophy', line: 'Your record: statistics, achievements and everything you have been accused of.', go: c => c.go('stats'), status: () => '' },
  { id: 'howto', row: 'help', name: 'How to Play', icon: 'book', line: 'Eight short lessons you play with the guitar in your hands.', go: c => c.go('howto'), status: () => '' },
  { id: 'settings', row: 'help', name: 'Settings', icon: 'gear', line: 'Timing, video, sound, controls and accessibility.', go: c => c.go('settings'), status: () => '' },
  { id: 'credits', row: 'help', name: 'Credits', icon: 'mic', line: 'Who to blame.', go: c => c.go('credits'), status: () => '' },
];
const LAST = { id: 'heist' };
/** Lines other modules put on the bill (createUI's plugins): {id, name, line, go(ctx), status?(ctx), icon?|art?, row?, big?: {after, role, max, cap}} `big` puts it among the large lines, after the one with that id; `row` names the short row it stands in. */
export const EXTRA = [];
export function menu(ctx) {
  const artBox = h('div.m-art'), name = h('div.m-name.sten'), line = h('p.m-line'), status = h('div.m-status.mark'), W = 24.5, purseEl = purse(ctx);
  const mk = (b, big) => { const e = big ? h('div.bill-line', { class: b.role, style: `font-size:${fitSize(b.name, W, b.role, b.max).toFixed(2)}rem` }, h('span', null, b.name)) : h('div.fine-line.opt', null, b.name); return { el: e, b, confirm: () => { LAST.id = b.id; b.go(ctx); } }; };
  const bill = BILL.map(b => b.id === 'practice' && hasShed(ctx.app) ? SHED : b), small = [...FINE, ...EXTRA.filter(b => !b.big)], rowOf = b => ROWS.some(r => r[0] === b.row) ? b.row : 'more', fine = ROWS.flatMap(([id]) => small.filter(b => rowOf(b) === id)); for (const b of EXTRA) if (b.big) bill.splice(bill.findIndex(x => x.id === b.big.after) + 1, 0, { ...b, ...b.big });
  const slots = playerStrip(ctx), items = [...bill.map(b => mk(b, true)), ...fine.map(b => mk(b, false))];
  let shown = null, t = 0;
  const show = (b) => {
    if (shown === b.id) return; shown = b.id; fill(name, b.name); fill(line, b.line); fill(status, b.status?.(ctx) || '');
    clearTimeout(t); t = setTimeout(() => { const p = h('div.paper.slap', { class: b.stock || (b.icon ? 'ink' : ''), style: '--rot:1.8deg' }, svg(typeof b.art === 'function' ? b.art() : b.art ? MODE_ART[b.art]() : b.id === 'credits' ? villain() : emblem(b.icon)), h('i.scrap', { style: 'top:-2.1rem;left:38%;transform:rotate(3deg)' })); fill(artBox, p); }, artBox.firstChild ? 55 : 0);
  };
  const focus = ctx.focus({ onChange: (it) => show(it.b) });
  const el = h('div', null,
    h('div.m-bill.paper.on-bone.tilted', { style: '--rot:-.8deg' }, h('div.m-top.sten', null, h('span', null, `${NAME} presents`), h('span.blood', null, 'Loud')), h('hr.rule'), h('div.m-lines', null, items.slice(0, bill.length).map(i => h('div.m-row', null, i.el, h('span.m-cap', null, i.b.cap || '')))), h('hr.rule'), h('div.m-fine', null, ROWS.map(([id, label]) => [label, items.slice(bill.length).filter(i => rowOf(i.b) === id)]).filter(r => r[1].length).map(([label, own]) => h('div.m-frow', null, h('span.m-lab', null, label), own.map(i => i.el))))),
    slots?.el, h('div.m-side', { class: slots ? 'slots' : '' }, artBox, h('div.m-copy', null, name, line, status)), h('div.m-purse', null, purseEl));
  focus.set(items, Math.max(0, items.findIndex(i => i.b.id === LAST.id)));
  return {
    el, focus, backdrop: 'scrim', legend: () => ({ confirm: 'Go', back: 'Quit to title', move: 'Strum to choose', ...(slots ? { alt1: 'Players' } : {}), alt3: 'Surprise me' }), leave: () => { purseEl?._off?.(); slots?.dispose(); },
    back: () => { ctx.sfx('back'); ctx.reset('title'); return true; },
    nav: (d) => { if (d === 'alt1' && slots) { slots.go(); return true; } if (d !== 'alt3') return false; const id = safe(() => ctx.x.recommend?.surprise()) || ctx.app.library?.songs?.[Math.floor(Math.random() * (ctx.app.library.songs.length || 1))]?.id; if (id) ctx.go('song', { id }); else ctx.toast('Nothing to surprise you with yet. Add some music.', 'warn'); return true; },
  };
}
