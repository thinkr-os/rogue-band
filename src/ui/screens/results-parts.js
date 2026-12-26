import { h, fill, text } from '../core/dom.js';
import { num } from '../core/fmt.js';
import { ic } from './common.js';
import { ROOM_ICON } from './heist-offer.js';
import { ROOM_TYPES } from '../../dungeon/raid/index.js';
/** Accuracy per section, in the order the song goes. One hue; only the worst and best sections are singled out. */
export function sectionBars(r, dur) {
  const S = (r.sections || []).filter(s => s.total > 0); if (!S.length) return null; const reach = r.failed && r.failedAt > 0 ? r.failedAt : Infinity, last = S.at(-1), span = (dur || last.end) - S[0].t, best = r.sections[r.best], worst = r.sections[r.worst] === best ? null : r.sections[r.worst];
  const bars = S.map((s, i) => h('i', { class: (s === worst ? 'worst ' : s === best ? 'best ' : '') + (s.t > reach ? 'none' : ''), title: `${s.name}: ${Math.round(s.percent)}%`, style: `flex:${Math.max(.02, (Math.min(s.end, dur || s.end) - s.t) / span).toFixed(4)} 1 0;--h:${(Math.max(1.5, s.percent) / 100).toFixed(3)};--i:${i}` }));
  const note = (s, c, w) => s ? h('div.rs-key', null, h('i', { class: c }), h('span.dim', null, w), h('b.nowrap', null, s.name), h('b', null, Math.round(s.percent) + '%')) : null;
  return h('div.rs-chart', null, h('div.rs-ct.sten', null, 'Section by section'), h('div.rs-plot', null, h('u', { style: 'bottom:100%' }, h('em', null, '100')), h('u', { style: 'bottom:50%' }, h('em', null, '50')), h('div.rs-bars', null, bars)), h('div.rs-keys', null, note(best, 'best', 'Best'), note(worst, 'worst', 'Worst')));
}
/** A Heist song by room: how well each was played, and which ones cost nothing. */
export function roomBars(raid) {
  const L = raid.rooms || []; if (!L.length) return null; const flex = (r) => `flex:${Math.max(3, r.sec || 0).toFixed(1)} 1 0`, top = L.filter(r => r.sec >= 4), best = [...top].sort((a, b) => b.accuracy - a.accuracy)[0], worst = [...top].sort((a, b) => a.accuracy - b.accuracy)[0], clean = L.filter(r => r.clean).length;
  const note = (r, c, w) => r ? h('div.rs-key', null, h('i', { class: c }), h('span.dim', null, w), h('b.nowrap', null, ROOM_TYPES[r.type]?.name || 'A room'), h('b', null, Math.round(r.accuracy) + '%')) : null;
  return h('div.rs-chart.rooms', null, h('div.rs-ct.sten', null, 'Room by room', h('span', null, clean ? `${clean} of ${L.length} clean` : '')), h('div.rs-plot', null, h('u', { style: 'bottom:100%' }, h('em', null, '100')), h('u', { style: 'bottom:50%' }, h('em', null, '50')), h('div.rs-bars', null, L.map((r, i) => h('i', { class: r === worst && worst !== best ? 'worst' : r === best ? 'best' : '', title: `${ROOM_TYPES[r.type]?.name}: ${Math.round(r.accuracy)}%`, style: `${flex(r)};--h:${(Math.max(1.5, r.accuracy) / 100).toFixed(3)};--i:${i}` })))), h('div.rs-rooms', null, L.map(r => h('span', { style: flex(r) }, ic(ROOM_ICON[r.type] || 'door')))), h('div.rs-keys', null, note(best, 'best', 'Best'), worst !== best ? note(worst, 'worst', 'Worst') : null));
}
/** Where the hits landed around the beat. Position says early or late, so one ink is enough; the pale band is the Perfect window. */
export function timingPlot(t) {
  if (!t?.count) return null; const { counts, binMs, from } = t.histogram, top = Math.max(...counts), W = counts.length, x = (ms) => ((ms - from) / (W * binMs) * 100).toFixed(2) + '%', mean = Math.round(t.mean);
  const say = Math.abs(mean) < 4 ? 'Dead centre.' : `${Math.abs(mean)} ms ${mean > 0 ? 'late' : 'early'} on average.`, how = t.sd < 14 ? 'Like a machine.' : t.sd < 24 ? 'Tight hands.' : t.sd < 36 ? 'Loose but charming.' : 'Jazz.';
  return h('div.rs-chart', null, h('div.rs-ct.sten', null, 'Your timing'), h('div.rs-plot.hist', null, h('div.band', { style: `left:${x(-22)};right:calc(100% - ${x(22)})` }), h('div.rs-bars', null, counts.map((c, i) => h('i', { style: `flex:1 1 0;--h:${(c / top).toFixed(3)};--i:${i / 3}`, title: `${from + i * binMs} to ${from + (i + 1) * binMs} ms: ${c}` }))), h('div.mean', { style: `left:${x(Math.max(from, Math.min(-from, t.mean)))}` })), h('div.rs-axis', null, h('span', null, 'early'), h('span', null, 'on the beat'), h('span', null, 'late')), h('p.rs-say', null, h('b', null, say), ' ', how));
}
/** Till receipt. Lines appear one by one; `add` is called by the reveal. */
export function receipt(cash) {
  const box = h('div.rs-lines'), total = h('b'), el = h('div.rs-till.paper', { style: '--rot:1.1deg' }, h('div.row.sten', { style: 'justify-content:space-between;font-size:1.8rem' }, h('span', null, 'Takings'), h('span', null, 'No refunds')), h('hr.rule'), box, h('div.rs-total', null, h('span.sten', null, 'Total'), total)); let sum = 0; text(total, '$0');
  // Long nights are folded into one line so the total is always on the slip.
  let L = cash?.lines || []; const max = 7; if (L.length > max) { const s = [...L].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)), keep = new Set(s.slice(0, max - 1)), rest = L.filter(l => !keep.has(l)); L = [...L.filter(l => keep.has(l)), { label: `${rest.length} smaller items`, amount: rest.reduce((n, l) => n + l.amount, 0) }]; }
  const money = (n) => (n < 0 ? '-$' : '$') + num(Math.abs(n)); return { el, lines: L.map(l => () => { sum += l.amount; box.append(h('div', { class: l.amount < 0 ? 'neg' : '' }, h('span', null, l.label), h('b', null, l.text || money(l.amount)))); text(total, money(sum)); }), done: () => text(total, cash?.text || money(cash?.total || 0)) };
}
export const TIER = { gold: 'brass', silver: 'bone', bronze: 'kraft', villain: 'red' };
/** One prize, slapped on like a sticker. */
export const sticker = ({ icon, name, note, cls = '' }) => h('div.rs-stick.paper', { class: cls }, ic(icon), h('div', { style: 'min-width:0' }, h('b.nowrap', null, name), note ? h('div.nowrap', null, note) : null));
export function vsTable(rows, names) { return h('div.rs-vs', null, h('div.rs-ct.sten', null, 'How it went'), h('div.r.h', null, h('b.nowrap', null, names[0]), h('span'), h('b.nowrap', null, names[1])), rows.map(([label, a, b, f = num]) => h('div.r', null, h('b', { class: a > b ? 'up' : '' }, f(a)), h('span', null, label), h('b', { class: b > a ? 'up' : '' }, f(b))))); }
export { fill };
