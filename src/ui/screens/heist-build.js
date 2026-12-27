import { h, fill, text, toggle } from '../core/dom.js';
import { ic, icf } from './common.js';
import { cardEl, crewRow, fretRing, gem, pipsOf, FRET, FRET_NAME } from './heist-parts.js';
/**
 * The workbench: everything that is on the guitar and in the case. Runes are moved the way a guitarist would expect it: pick one up with green,
 * then press the fret it should sit on.
 */
export function buildPage(ctx, { H, v, act, main, focus, keep }) {
  const g = v.gear, uid = (f) => g.on.find(f)?.uid, can = v.canArrange && !!H.arrange, card = h('div.hs-card'), say = h('p.gb-say.mark'), rows = [], groups = [], starts = []; let placing = null;
  const show = (c, empty) => fill(card, c ? cardEl(c, { width: 23 }) : empty);
  const note = (icon, title, ...p) => h('div.choice.paper', { style: '--rot:.6deg' }, h('div.ch-ic', null, icf(icon)), h('div.ch-t.disp', { style: 'font-size:3.2rem' }, title), p.filter(Boolean).map(t => h('p', null, t)));
  const add = (el, it) => { rows.push({ el, ...it }); return el; }, group = (title, cls, els, side) => { starts.push(rows.length - els.length); groups.push(h('section', { class: cls }, h('div.sten.gb-h', null, title, side ? h('span.dim', null, side) : null), h('div.gb-row', null, els))); };
  const put = (id, lane) => { ctx.sfx('equip'); act(() => H.arrange(id, lane), { page: 'build', uid: id }); };
  const lift = (id, name) => { placing = id; ctx.sfx('open'); toggle(main, 'placing', true); text(say, `Press the fret for the ${name}. Strum to leave it.`); ctx.relegend(); };
  const drop = () => { placing = null; ctx.sfx('back'); toggle(main, 'placing', false); text(say, ''); ctx.relegend(); };

  group('Frets', 'gb-frets', g.frets.map((f, i) => {
    const id = uid(o => o.lane === i), c = f.card; const el = h('div.gb-cell.fret', { class: f.dead ? 'dead' : '' }, fretRing(i, c, { off: f.dead && !c }), h('div.gb-n', null, c ? c.name.replace(/ rune$/, '') : f.dead ? 'Not used' : 'Empty'), c ? pipsOf(c.rarity) : null); el.addEventListener('click', (e) => { if (placing) { e.stopPropagation(); drag(i); } }, true);
    return add(el, { uid: id, focus: () => show(c, note('guitar', `${f.laneName} fret`, f.dead ? 'Your difficulty never uses this one, so a rune on it would do nothing.' : 'No rune in this one yet. Its notes still do ordinary damage.')), confirm: c && can ? () => lift(id, c.name) : null, alt2: c && can ? () => put(id, null) : null, legend: c && can ? { confirm: 'Move it', alt2: 'Take it out' } : {} });
  }));
  const cell = (c, over, ghost) => h('div.gb-cell', { class: c ? '' : 'none' }, c ? gem(c) : ic(ghost), h('div.gb-t', null, over ? h('div.dim', null, over) : null, h('div.gb-n', null, c ? c.name : 'Nothing'), c ? pipsOf(c.rarity) : null));
  group('Parts', 'gb-parts', g.slots.map(s => { const id = uid(o => o.slot === s.slot); return add(cell(s.card, s.name, { pickup: 'coil', whammy: 'whammy', strum: 'strum', amp: 'stack', strap: 'belt' }[s.slot] || 'gear'), { uid: id, focus: () => show(s.card, note('gear', s.name, s.text, 'Nothing fitted yet.')), alt2: s.card && can ? () => put(id, null) : null, legend: s.card && can ? { alt2: 'Take it off' } : {} }); }));
  group('Spares', 'gb-case', g.case.length ? g.case.map(c => add(cell(c), { uid: c.uid, focus: () => show(c), confirm: can ? () => c.kind === 'rune' ? lift(c.uid, c.name) : put(c.uid, true) : null, legend: can ? { confirm: c.kind === 'rune' ? 'Solder it in' : 'Fit it' } : {} })) : [h('p.dim', null, 'The case is empty.')], `${g.case.length} of ${g.caseSize}`);
  if (g.relics.length) group('Relics', 'gb-relics', g.relics.map(c => add(h('div.gb-cell.tiny', null, gem(c)), { focus: () => show(c) })));
  if (g.reactions.length) group('Reactions', 'gb-react', g.reactions.slice(0, 10).map(r => add(h('div.gb-re', null, h('span.gb-dots', null, r.lanes.map(l => h('i', { style: `--c:var(--${FRET[l]})` }))), h('span', null, r.name)), { focus: () => show(null, note('flask', r.name, r.text, `Play ${r.laneNames.join(' and ')} together.`, r.flavor)) })));
  if (v.crews?.length) group('Crew', 'gb-crew', v.crews.map(c => add(crewRow(c), { focus: () => show(null, note(c.icon, c.name, ...c.bonuses.map(b => `${b.at}: ${b.text}${b.on ? '. On.' : ''}`))) })));
  if (v.perks?.length) group('Hired', 'gb-relics', v.perks.map(p => add(h('div.gb-cell.tiny', null, gem(p)), { focus: () => show(p) })));

  const board = h('div.gb.scroll', null, h('div.gb-top', null, h('div.gb-name.sten', null, g.name), h('p', null, g.line), say), groups);
  fill(main, h('div.cols.hs-pick', null, board, card)); focus.scroller = board; const at = rows.findIndex(r => r.uid && r.uid === keep); focus.set(rows, at >= 0 ? at : 0);
  const drag = (lane) => { const id = placing; placing = null; toggle(main, 'placing', false); put(id, lane); }, LANE = { confirm: 0, back: 1, alt1: 2, alt2: 3, alt3: 4 };
  return {
    title: 'The Guitar', cls: 'bench', sub: g.villain ? `${g.villain.gauge.name}: ${g.villain.text}` : '', dispose: () => toggle(main, 'placing', false),
    legend: () => placing ? { confirm: 'Green', back: 'Red', alt1: 'Yellow', alt2: 'Blue', alt3: 'Orange', move: 'Leave it' } : { back: 'Back on the road', move: 'Look around', alt1: 'Close', alt3: 'Next row', ...(focus.current?.legend || {}) },
    nav: (d) => { if (placing) { if (d in LANE) drag(LANE[d]); else drop(); return true; } if (d === 'alt3') { const n = starts.find(i => i > focus.index && i < rows.length); focus.to(n ?? 0); ctx.sfx('move'); return true; } return false; },
    key: (e) => { if (!placing) return false; if (e.key === 'Escape') { drop(); return true; } const n = '12345'.indexOf(e.key); if (n >= 0) { drag(n); return true; } return false; }, back: () => { if (!placing) return false; drag(1); return true; },
  };
}
export { FRET_NAME };
