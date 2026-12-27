import { h, fill, text, toggle } from '../core/dom.js';
import { VList } from '../core/vlist.js';
import { num, plural, time, sortKey } from '../core/fmt.js';
import { ic } from './common.js';
import { LetterSearch } from './letter-search.js';
import { fold } from '../../library/text.js';
/** Which songs may turn up in a Heist: one switch per song, per artist, per folder, or everything at once. */
const VIEWS = [{ id: 'artist', label: 'By artist', of: s => s.artist }, { id: 'folder', label: 'By folder', of: s => s.folder || 'No folder' }, { id: 'off', label: 'Switched off', of: s => s.artist, only: s => !s.on }], MEM = { view: 0 };
export function heistsongs(ctx) {
  const H = ctx.app.heist; let all = H.songs(), rows = [], groups = [], query = '', mode = 'list';
  const sub = h('div.sub'), tape = h('span.tape.bone'), side = h('div.hq-side.paper.kraft', { style: '--rot:.7deg' }), empty = h('div.l-empty', { hidden: true }), search = new LetterSearch({ onText: t => { query = t; build(null); }, onClose: () => { mode = 'list'; toggle(el, 'searching', false); list.measure(); ctx.relegend(); }, sfx: ctx.sfx });
  const create = () => { const r = h('div.l-row.hq-row'); r.sw = h('div.hq-sw'); r.name = h('div.l-title.nowrap'); r.by = h('div.l-artist.nowrap.dim'); r.note = h('div.hq-note.dim.nowrap'); r.len = h('div.l-len'); r.append(h('div.l-main', null, r.sw, h('div.grow', null, r.name, r.by), r.note, r.len)); return r; };
  const state = (g) => g.songs.every(s => s.on) ? 'on' : g.songs.some(s => s.on) ? 'some' : 'off';
  const render = (r, it) => {
    const g = it.g, st = g ? state(g) : it.s.on ? 'on' : 'off'; toggle(r, 'grp', !!g); toggle(r, 'out', st === 'off'); if (r._st !== st) { r._st = st; fill(r.sw, st === 'some' ? h('i.hq-dash') : ic(st === 'on' ? 'check' : 'cross')); r.sw.dataset.s = st; }
    if (g) { text(r.name, g.name); text(r.by, ''); text(r.note, `${g.songs.filter(s => s.on).length} of ${g.songs.length} in`); text(r.len, ''); } else { const s = it.s; text(r.name, s.title); text(r.by, VIEWS[MEM.view].id === 'folder' || query ? s.artist : ''); text(r.note, s.spare ? 'only if songs run out' : ''); text(r.len, s.duration ? time(s.duration) : ''); }
  };
  const list = new VList({ create, render, anchor: .42, onFocus: () => { tell(); ctx.relegend(); } });
  const tell = () => {
    const it = list.current, few = all.on < 12; text(sub, `${num(all.on)} of ${plural(all.total, 'song')} can turn up on tour.`);
    fill(side, h('div.disp.hq-n', null, num(all.on)), h('div.sten', null, all.on === 1 ? 'song is in' : 'songs are in'), h('hr.rule'), few ? h('p.blood', null, all.on ? 'That is not many. The same songs will keep coming back.' : 'With nothing switched on there is no tour.') : null, h('p', null, all.only ? 'You picked these by hand. New songs stay out until you switch them on.' : 'New songs you add join in by themselves.'), it ? h('p.dim', null, it.g ? `Green switches all ${plural(it.g.songs.length, 'song')} here ${state(it.g) === 'off' ? 'on' : 'off'}.` : `Green switches "${it.s.title}" ${it.s.on ? 'off' : 'on'}.`) : null, h('p.dim', null, 'This is only about Rogue Tours. Your music folder is never changed.'));
  };
  const build = (keep) => {
    const V = VIEWS[MEM.view], q = fold(query), by = new Map(); let l = V.only && !q ? all.list.filter(V.only) : all.list; if (q) l = l.filter(s => fold(`${s.title} ${s.artist}`).includes(q));
    for (const s of l) { const k = V.of(s); (by.get(k) || by.set(k, []).get(k)).push(s); } rows = []; groups = [];
    for (const [name, songs] of [...by].sort((a, b) => sortKey(a[0]) < sortKey(b[0]) ? -1 : 1)) { songs.sort((a, b) => sortKey(a.title) < sortKey(b.title) ? -1 : 1); groups.push(rows.length); const g = { name, songs }; rows.push({ g }); for (const s of songs) rows.push({ s }); }
    fill(tape, q ? 'Found' : V.label); empty.hidden = !!rows.length; if (!rows.length) fill(empty, h('div.disp', { style: 'font-size:5rem' }, q ? 'Never heard of them' : V.only ? 'Nothing is switched off' : 'No songs yet'), h('p', null, q ? 'Try fewer letters.' : V.only ? 'Every song you have can turn up.' : 'Add some music first.'));
    const i = keep ? rows.findIndex(r => keep.g ? r.g?.name === keep.g.name : r.s?.id === keep.s?.id) : 0; list.set(rows, Math.max(0, i)); tell();
  };
  const again = () => { const on = H.songs(), is = new Map(on.list.map(s => [s.id, s])); all.list.forEach(s => { const n = is.get(s.id); if (n) { s.on = n.on; s.spare = n.spare; } }); Object.assign(all, { on: on.on, total: on.total, only: on.only }); list.refresh(); tell(); ctx.relegend(); };
  const flip = () => { const it = list.current; if (!it) return; const on = it.g ? state(it.g) === 'off' : !it.s.on; H.setSongs((it.g ? it.g.songs : [it.s]).map(s => s.id), on); ctx.sfx(on ? 'stamp' : 'toggle'); again(); };
  const every = async () => { const a = await ctx.ask({ title: 'Every song at once', text: 'Everything out is the way to pick a few by hand.', options: [{ label: 'Everything in', value: 'on', note: 'new songs too' }, { label: 'Everything out', value: 'off', note: 'new songs too' }, { label: 'Never mind', value: null }], cancel: null, initial: all.only ? 0 : 1 }); if (!a) return; H.setAllSongs(a === 'on'); ctx.sfx('stamp'); again(); };
  const jump = (d) => { if (!groups.length) return; let k = groups.findLastIndex(g => g <= list.index); k = d > 0 ? (k + 1) % groups.length : list.index > groups[k] ? k : (k - 1 + groups.length) % groups.length; list.to(groups[k]); ctx.sfx('open'); };
  const step = (d, n = 1) => { const i = list.index + d * n; if (list.to(n === 1 && rows.length ? (i + rows.length) % rows.length : i)) ctx.sfx('move'); }, find = () => { mode = 'search'; ctx.sfx('open'); toggle(el, 'searching', true); search.open(ctx.app.library.songs); list.measure(); ctx.relegend(); };
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Songs For The Tour'), h('div.l-sub', null, tape, sub)), search.el, h('div.cols', null, h('div.l-list', null, list.el, empty), h('div.l-side.hq', null, side)));
  list.el.addEventListener('click', e => { const r = e.target.closest('.vl-row'); if (r && rows[r._i]) { list.to(r._i, { scroll: false }); flip(); } });
  return {
    el, list, search, backdrop: 'wall', enter: () => { list.measure(); all = H.songs(); build(null); }, resize: () => { list.measure(); list.refresh(); }, tick: dt => list.tick(dt), whammy: (v, dt) => { list.nudge(v * dt * 46); }, wheel: e => { step(Math.sign(e.deltaY), 2); return true; },
    legend: () => { if (mode === 'search') return search.legend(); const it = list.current; return { confirm: !it ? '' : it.g ? state(it.g) === 'off' ? 'All of these on' : 'All of these off' : it.s.on ? 'Switch off' : 'Switch on', back: query ? 'Clear search' : 'Done', alt1: VIEWS[(MEM.view + 1) % VIEWS.length].label, alt2: 'Search', alt3: 'All songs', move: 'Songs', whammy: 'Scroll' }; },
    nav: (d, info) => {
      if (mode === 'search') { if (d === 'pageup' || d === 'pagedown') return step(d === 'pageup' ? -1 : 1, 8), true; return search.nav(d, { empty: !rows.length }); }
      switch (d) {
        case 'up': case 'down': step(d === 'up' ? -1 : 1, info?.step || 1); return true; case 'pageup': step(-1, 8); return true; case 'pagedown': step(1, 8); return true; case 'home': list.to(0); return true; case 'end': list.to(rows.length - 1); return true; case 'left': jump(-1); return true; case 'right': jump(1); return true;
        case 'confirm': flip(); return true; case 'alt1': MEM.view = (MEM.view + 1) % VIEWS.length; query = ''; search.reset(); ctx.sfx('open'); build(null); ctx.relegend(); return true; case 'alt2': find(); return true; case 'alt3': every(); return true;
        case 'back': if (query) { query = ''; search.reset(); build(list.current); ctx.sfx('back'); return true; } return false;
      } return false;
    },
    key: e => { if (mode === 'search') return search.key(e); if (e.key === '/') { find(); return true; } return false; },
  };
}
