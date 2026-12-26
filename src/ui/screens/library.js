import { h, svg, fill, text, toggle } from '../core/dom.js';
import { VList } from '../core/vlist.js';
import { iconMarkup } from '../art/icons.js';
import { songArt, typeset, stockFor, roleFor } from '../art/posters.js';
import { num, plural, time, initial, sortKey, ago } from '../core/fmt.js';
import { hash } from '../../core/rng.js';
import { emblem } from '../art/illustrations.js';
import { DIFF_NAME, skulls, stars, safe, purse, ic } from './common.js';
import { LetterSearch } from './letter-search.js';
import { withGesture } from '../core/gesture.js';
import { albumsOf, bandsOf, findAll } from '../../library/search.js';

/** Every way to look at the crates. `group` and `sort` are Library.query() keys. `shelf`: whole bands or albums, opened one at a time. */
export const VIEWS = [
  { id: 'bands', label: 'Bands', note: 'then their albums', shelf: 'band' }, { id: 'albums', label: 'Albums', shelf: 'album' }, { id: 'artist', label: 'Every song, by artist', q: { sort: 'artist', group: 'artist' } }, { id: 'title', label: 'Every song, A to Z', q: { sort: 'title', group: 'letter' } }, { id: 'rating', label: 'By difficulty', q: { sort: 'rating', group: 'rating' } },
  { id: 'bpm', label: 'By tempo', q: { sort: 'bpm', group: 'bpm' } }, { id: 'duration', label: 'By length', q: { sort: 'duration', group: 'duration' } }, { id: 'folder', label: 'By folder', q: { sort: 'folder', group: 'folder' } },
  { id: 'added', label: 'Fresh in', note: 'newest first', q: { sort: 'added' } }, { id: 'played', label: 'Played lately', q: { sort: 'played' }, where: s => s.lastPlayed || s.plays }, { id: 'fav', label: 'Favourites', q: { sort: 'artist' }, fav: true },
  { id: 'unplayed', label: 'Never played', q: { sort: 'artist', group: 'artist' }, unplayed: true }, { id: 'picks', label: 'Suggested', note: 'picked for you', picks: true }, { id: 'kind', label: 'House band and charts', q: { sort: 'title', group: 'kind' }, where: s => s.kind !== 'file' },
];
const MEM = { id: null };
/** What a row is, so it can be found again after the list has changed. */
const idOf = (r) => r?.s ? r.s.id : r?.more ? r.type + ':' + r.more.key : null;
const letterRows = (l, type) => { const out = []; let at = ''; for (const g of l) { const c = g.key[0] === '\uffff' ? 'Nobody knows' : initial(g.label); if (c !== at) { at = c; out.push({ hdr: c, n: 0 }); } out.push({ type, more: g }); } let k = null; for (const r of out) if (r.hdr) k = r; else k.n++; return out; };
const sizeOf = (r) => r.type === 'band' ? [r.more.albums ? plural(r.more.albums, 'album') : '', plural(r.more.songs.length, 'song')].filter(Boolean).join(', ') : [r.more.by, plural(r.more.songs.length, 'song')].filter(Boolean).join(', ');

export function library(ctx, params = {}) {
  const { app, S } = ctx, lib = app.library, practice = params.mode === 'practice', prep = params.mode === 'train', pick = params.pick; let view = VIEWS.find(v => v.id === S.get('cratesView')) || VIEWS[0], text_ = '', /** the band or album that is open: {type, key} */ inside = null, /** the row it was opened from */ from = null, /** whose songs are on the shelf, when they are all one act's */ owner = '', rows = [], groups = [], count = 0, previewT = 0, posterT = 0;
  const diff = () => S.get('lastDifficulty') || 'medium';
  const purseEl = purse(ctx), sub = h('div.sub'), viewTape = h('span.tape.bone'), posterBox = h('div.l-poster'), strip = h('div.l-strip'), empty = h('div.l-empty', { hidden: true }), search = new LetterSearch({ onText: (t) => { text_ = t; inside = null; rebuild(null); }, onClose: () => { mode = 'list'; toggle(el, 'searching', false); list.measure(); ctx.relegend(); }, sfx: ctx.sfx });
  let mode = 'list';
  const create = () => {
    const r = h('div.l-row.l-crate'); r.thumb = h('div.l-thumb'); r.name = h('div.l-title.nowrap'); r.artist = h('div.l-artist.nowrap.dim'); r.bpm = h('div.l-bpm'); r.len = h('div.l-len'); r.sk = h('div.l-skulls'); r.best = h('div.l-best'); r.hdr = h('div.l-hdr.sten');
    r.main = h('div.l-main', null, r.thumb, h('div.grow', null, r.name, r.artist), r.bpm, r.len, r.sk, r.best); r.append(r.main, r.hdr); return r;
  };
  const best = (s) => safe(() => { const v = app.profile.songView ? app.profile.songView(s.id) : null; return v?.stars?.[diff()] ?? Math.max(0, ...Object.values(v?.stars || {})); }, 0) || 0;
  const render = (r, it) => {
    toggle(r, 'hdr', it.hdr); if (it.hdr) { text(r.hdr, `${it.hdr}`); r.hdr.dataset.n = it.n; return; } toggle(r, 'more', !!it.more); if (it.more) return renderMore(r, it); const s = it.s;
    text(r.name, s.title || 'Untitled'); text(r.artist, owner && (s.artist || '') === owner ? (s.track ? `Track ${s.track}` : '') : inside?.type === 'album' ? s.artist || 'Unknown artist' : [s.artist || 'Unknown artist', s.album].filter(Boolean).join('  /  ')); text(r.bpm, s.bpm ? `${Math.round(s.bpm)}` : ''); text(r.len, s.duration ? time(s.duration) : ''); toggle(r, 'gone', s.available === false);
    const rt = s.rating?.[diff()], key = s.id + rt; if (r._sk !== rt || r._id !== s.id) { r._sk = rt; fill(r.sk, rt === undefined ? h('span.dim', null, s.problem ? 'unreadable' : 'new') : skulls(rt)); const b = best(s); fill(r.best, b ? stars(b) : null); }
    if (r._id !== s.id || r._art !== s.artUrl) { r._id = s.id; r._art = s.artUrl; const x = hash(s.id); r.thumb.className = 'l-thumb t' + x % 4; r.thumb.style.backgroundImage = s.artUrl ? `url("${s.artUrl}")` : ''; text(r.thumb, s.artUrl ? '' : initial(s.title)); }
  };
  const face = (g) => g.songs.find(s => s.artUrl) || g.songs[0];
  const renderMore = (r, it) => {
    const g = it.more, s = face(g), id = idOf(it); text(r.name, g.label); text(r.artist, sizeOf(it)); text(r.bpm, ''); text(r.len, ''); toggle(r, 'gone', false); if (r._id === id && r._art === s.artUrl) return;
    r._id = id; r._art = s.artUrl; fill(r.sk, null); fill(r.best, null); r.thumb.className = 'l-thumb t' + hash(id) % 4; r.thumb.style.backgroundImage = s.artUrl ? `url("${s.artUrl}")` : ''; text(r.thumb, s.artUrl ? '' : initial(g.label));
  };
  let kind = ''; const list = new VList({ create, render, anchor: .42, onFocus: (it) => { if (it.hdr) return; MEM.id = idOf(it); it.more ? posterMore(it) : poster(it.s); if (kind !== (it.type || 'song')) { kind = it.type || 'song'; ctx.relegend(); } } });
  /** The poster of a whole band or album. */
  const posterMore = (it) => {
    clearTimeout(posterT); clearTimeout(previewT); if (previewed) { previewed = null; app.previewSong?.(null); }
    posterT = setTimeout(() => {
      const g = it.more, s = face(g), id = idOf(it), key = [id, g.songs.length, s.artUrl, ctx.narrow].join(); if (key === posted && posterBox.firstChild) return; posted = key; const stock = stockFor(id), years = g.songs.map(s => s.year).filter(Boolean), a = Math.min(...years), z = Math.max(...years), long = g.songs.reduce((n, s) => n + (s.duration || 0), 0), names = it.type === 'band' ? albumsOf(g.songs).map(a => a.label) : [];
      fill(posterBox, h('div.paper.slap', { class: stock, style: { '--rot': ((hash(id) % 30) / 10 - 1.5).toFixed(1) + 'deg' } },
        h('div.lp-art', null, songArt(s, { red: stock === 'red' })), h('div.lp-type', null, typeset(g.label, ctx.narrow ? 25 : 33, { role: roleFor(id), maxLines: 3, maxSize: 7.6, maxHeight: 11 })), h('div.lp-artist.sten.nowrap', null, it.type === 'band' ? plural(g.songs.length, 'song') : g.by || 'Unknown artist'),
        h('hr.rule'), h('div.lp-facts', null, it.type === 'album' ? h('span', null, plural(g.songs.length, 'song')) : null, long ? h('span', null, time(long)) : null, years.length ? h('span', null, a === z ? String(a) : `${a} to ${z}`) : null), h('div.lp-best.lp-albums', null, names.length ? h('span', null, names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : '')) : null), h('i.scrap', { style: 'top:-2.1rem;left:36%;transform:rotate(-3deg)' })));
    }, posterBox.firstChild ? 70 : 0);
  };

  /** The poster on the right: type at once, the halftone print once you stop moving. */
  let posted = '', previewed = null;
  const poster = (s) => {
    // The library changes every few seconds while parts are written in the background. That must not slap the same poster up again or restart the preview.
    clearTimeout(posterT); clearTimeout(previewT); if (previewed !== s.id) previewT = setTimeout(() => { previewed = s.id; app.previewSong?.(s.id); }, 520);
    posterT = setTimeout(() => {
      const v = safe(() => app.profile.songView(s.id)), key = [s.id, s.artUrl, diff(), s.rating?.[diff()], v?.plays, v?.favourite, v?.best?.[diff()]?.score, ctx.narrow].join(); if (key === posted && posterBox.firstChild) return; posted = key; const stock = stockFor(s.id), role = roleFor(s.id), goals = (v?.goals || []).slice(0, 3), b = v?.best?.[diff()], rt = s.rating;
      fill(posterBox, h('div.paper.slap', { class: stock, style: { '--rot': ((hash(s.id) % 30) / 10 - 1.5).toFixed(1) + 'deg' } },
        h('div.lp-art', null, songArt(s, { red: stock === 'red' })), h('div.lp-type', null, typeset(s.title, ctx.narrow ? 25 : 33, { role, maxLines: 3, maxSize: 7.6, maxHeight: 11 })), h('div.lp-artist.sten.nowrap', null, s.artist || 'Unknown artist'),
        h('hr.rule'), h('div.lp-facts', null, s.bpm ? h('span', null, `${Math.round(s.bpm)} BPM`) : null, s.duration ? h('span', null, time(s.duration)) : null, s.year ? h('span', null, String(s.year)) : null, v?.plays ? h('span', null, `${plural(v.plays, 'play')}`) : null, s.kind === 'demo' ? h('span', null, 'House band') : null),
        b ? h('div.lp-best', null, stars(b.stars, { size: '2.3rem' }), h('b', null, num(b.score)), h('span.dim', null, `${DIFF_NAME[diff()]}${b.fc ? ', full combo' : `, ${Math.round(b.percent)}%`}`)) : h('div.lp-best', null, h('span.dim', null, rt ? `Never beaten on ${DIFF_NAME[diff()]}` : 'Not analysed yet. The part is written when you first play it (about 5 seconds).')),
        v?.favourite ? h('div.lp-fav.blood', null, ic('heart')) : null, h('i.scrap', { style: 'top:-2.1rem;left:36%;transform:rotate(-3deg)' })));
    }, posterBox.firstChild ? 70 : 0);
  };
  /** What is open, or the shelves, or what a search found, as rows. null = a plain list of songs. */
  const shelves = () => {
    const all = lib.songs.filter(s => !s.dupeOf);
    owner = '';
    if (inside) {
      const g = (inside.type === 'band' ? bandsOf : albumsOf)(all).find(g => g.key === inside.key); if (!g) inside = null; else {
        owner = g.songs.every(s => s.artist === g.songs[0].artist) ? g.songs[0].artist || '' : inside.type === 'band' ? g.label : '';
        if (inside.type === 'album') return { rows: g.songs.map(s => ({ s })), name: g.label, say: sizeOf({ type: 'album', more: g }), n: g.songs.length };
        const A = albumsOf(g.songs).sort((a, b) => (a.year || 9999) - (b.year || 9999)), loose = g.songs.filter(s => !s.album), out = A.flatMap(a => [{ hdr: a.label, n: a.year || '' }, ...a.songs.map(s => ({ s }))]); if (loose.length) { if (A.length) out.push({ hdr: 'On no album', n: '' }); out.push(...loose.map(s => ({ s }))); }
        return { rows: out, name: g.label, say: sizeOf({ type: 'band', more: g }), n: g.songs.length };
      }
    }
    if (text_) {
      const f = findAll(lib.songs, text_), few = (l, type, n) => l.length ? [{ hdr: type === 'band' ? 'Bands' : 'Albums', n: l.length > n ? `${n} of ${l.length}` : l.length }, ...l.slice(0, n).map(g => ({ type, more: g }))] : [], P = { bands: () => few(f.bands, 'band', 6), albums: () => few(f.albums, 'album', f.meant.size ? 24 : 6), songs: () => f.songs.length ? [{ hdr: 'Songs', n: f.songs.length }, ...f.songs.map(s => ({ s }))] : [] };
      return { rows: f.first.flatMap(k => P[k]()), name: 'Best matches', say: `${[f.bands.length && plural(f.bands.length, 'band'), f.albums.length && plural(f.albums.length, 'album'), plural(f.songs.length, 'song')].filter(Boolean).join(', ')} for "${text_}"`, n: f.songs.length + f.bands.length + f.albums.length };
    }
    if (view.shelf) { const l = (view.shelf === 'band' ? bandsOf : albumsOf)(all); return { rows: letterRows(l, view.shelf), name: view.label, say: `${plural(l.length, view.shelf)}, ${plural(all.length, 'song')}`, n: l.length }; } return null;
  };
  const rebuild = (keep = MEM.id) => {
    const W = shelves(); if (W) {
      rows = W.rows; count = W.n; groups = rows.flatMap((r, i) => r.hdr ? [i + 1] : []); let i = keep ? rows.findIndex(r => idOf(r) === keep) : -1; if (i < 0 && keep) i = rows.findIndex(r => r.more?.songs.some(s => s.id === keep)); if (i < 0) i = rows[0]?.hdr ? 1 : 0;
      kind = ''; list.set(rows, i); fill(viewTape, W.name); text(sub, W.say); return after();
    }
    const D = diff(), q = { ...(view.q || {}), difficulty: D }; let songs, gs = null; kind = '';
    if (view.picks) { const rs = safe(() => ctx.x.recommend.rows(), []) || []; gs = rs.map(r => ({ label: r.title, songs: r.songs.map(c => lib.songs.find(s => s.id === c.id)).filter(Boolean) })).filter(g => g.songs.length); songs = gs.flatMap(g => g.songs); }
    else { const favs = view.fav ? new Set(safe(() => app.profile.v.favourites, [])) : null, where = favs ? s => favs.has(s.id) : view.unplayed ? s => !(safe(() => app.profile.v.songs[s.id]?.plays, 0)) : view.where; const r = (lib.query ? lib.query({ ...q, where }) : localQuery(lib.songs, q, where)); songs = r.songs; gs = r.groups; }
    count = songs.length; rows = []; groups = []; const many = gs && gs.length > 1;
    if (many) for (const g of gs) { groups.push(rows.length + 1); rows.push({ hdr: g.label, n: g.songs.length }); for (const s of g.songs) rows.push({ s }); } else rows = songs.map(s => ({ s }));
    let i = keep ? rows.findIndex(r => r.s?.id === keep) : -1; if (i < 0) i = many ? 1 : 0; list.set(rows, i);
    fill(viewTape, view.label); text(sub, ctx.narrow ? `${plural(count, 'song')}, ${DIFF_NAME[D]}` : `${plural(count, 'song')}. Rated for ${DIFF_NAME[D]}.`); after();
  };
  /** The rest that depends on what is listed now. */
  const after = () => {
    status(lib.songs.reduce((n, s) => n + (s.analyzed ? 1 : 0), 0)); ctx.relegend();
    empty.hidden = !!rows.length; if (!rows.length) { posted = ''; fill(posterBox, lib.songs.length ? null : h('div.paper.kraft', { style: '--rot:1.2deg' }, svg(emblem('disc')))); fill(empty, h('div.disp', { style: 'font-size:5.4rem' }, text_ ? 'Never heard of them' : lib.songs.length ? 'Nothing in this crate' : 'The crates are empty'), h('p', null, text_ ? 'Try fewer letters.' : lib.songs.length ? 'Pick another view with the yellow fret.' : 'Add a folder of music. Nothing is uploaded, nothing is changed.')); }
  };
  const status = (an = 0) => { text(strip, !lib.needsPermission && an < lib.songs.length && S.get('backgroundAnalysis') !== false ? ctx.narrow ? `Parts: ${num(an)} of ${num(lib.songs.length)}` : `Writing parts: ${num(an)} of ${num(lib.songs.length)} done` : ''); strip.hidden = !strip.textContent; };
  const step = (d, n = 1) => { let i = list.index, left = n; while (left > 0) { let j = i + d; if (j < 0 || j >= rows.length) { if (n === 1 && rows.length > 1) j = d > 0 ? 0 : rows.length - 1; else break; } if (rows[j].hdr) j += d; if (j < 0 || j >= rows.length) { if (d < 0 && n === 1) j = rows.length - 1; else break; } i = j; left--; } if (list.to(i)) ctx.sfx('move'); };
  const jump = (d) => { if (!groups.length) return step(d, 10); const i = groups.findIndex((g, k) => list.index >= g && (k + 1 >= groups.length || list.index < groups[k + 1])); const j = d > 0 ? (i + 1) % groups.length : list.index > groups[i] ? i : (i - 1 + groups.length) % groups.length; list.to(groups[j]); ctx.sfx('open'); };
  const openView = async () => { const v = await ctx.ask({ title: 'Sort the crates', options: [...VIEWS.map(v => ({ label: v.label, value: v.id, note: v.note })), { label: 'Add or manage music', value: '+music' }], cancel: null, initial: VIEWS.indexOf(view), body: null }); if (v === '+music') return ctx.go('music'); if (!v) return; view = VIEWS.find(x => x.id === v); S.set('cratesView', v); text_ = ''; inside = null; search.reset(); rebuild(); };
  const openMore = (it) => { from = idOf(it); inside = { type: it.type, key: it.more.key }; ctx.sfx('confirm'); rebuild(null); };
  const open = async (s) => {
    if (s.available === false && lib.needsPermission) return withGesture(ctx, 'The folder this song lives in needs to be unlocked again.', () => lib.reconnect()).then(() => rebuild());
    if (s.available === false) return ctx.toast('That file has moved or been deleted. Rescan the folder under "Add or manage music".', 'warn'); if (s.problem) return ctx.toast(`${s.title}: ${s.problem}`, 'error');
    if (pick) { ctx.sfx('confirm'); params.onPick(s); return; } ctx.go(practice ? 'practice' : prep ? 'prep' : 'song', { id: s.id });
  };
  const listEl = h('div.l-list', null, list.el, empty), lockBar = h('div.l-lock.paper.brass', { hidden: true }, h('span', null, 'Chrome forgot the door code to your music folder.'), h('b', null, 'Press Enter or click here to unlock it.'));
  lockBar.addEventListener('click', () => lib.reconnect?.().then(() => rebuild()));
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, params.title || (practice ? 'Rehearse What?' : prep ? 'Train For What?' : 'The Crates')), h('div.l-sub', null, viewTape, sub, strip), h('div.grow'), purseEl), search.el, lockBar, h('div.cols', null, listEl, h('div.l-side', null, posterBox)));
  const offs = [lib.on?.('change', () => { clearTimeout(chT); chT = setTimeout(() => { if (el.isConnected) rebuild(); }, 250); }), lib.on?.('folders', () => sync()), app.on('analysis', () => { status(lib.songs.reduce((n, s) => n + (s.analyzed ? 1 : 0), 0)); list.refresh(); })]; let chT = 0;
  const sync = () => { const hide = !lib.needsPermission; if (lockBar.hidden !== hide) { lockBar.hidden = hide; if (el.isConnected) list.measure(); } };
  const screen = {
    el, list, search, backdrop: 'wall', repeat: new Set(),
    save: () => ({ text: text_, inside, from }), enter: (was) => { list.measure(); text_ = was?.text || ''; inside = was?.inside || null; from = was?.from || null; search.set(text_); rebuild(); sync(); }, resize: () => { list.measure(); list.refresh(); },
    leave: () => { previewed = null; clearTimeout(previewT); clearTimeout(posterT); app.previewSong?.(null); offs.forEach(f => f?.()); purseEl?._off?.(); },
    tick: (dt) => list.tick(dt), whammy: (v, dt) => { if (list.nudge(v * dt * 46)) { if (rows[list.index]?.hdr) list.move(v > 0 ? 1 : -1); } }, wheel: (e) => { step(Math.sign(e.deltaY), 2); return true; },
    legend: () => mode === 'search' ? search.legend() : !lib.songs.length ? { confirm: 'Add music', back: 'Back' } : { confirm: kind === 'band' ? 'See the band' : kind === 'album' ? 'See the album' : pick || prep ? 'Pick this one' : practice ? 'Rehearse' : 'Open', back: inside ? 'Close it' : text_ ? 'Clear search' : 'Back', alt1: 'Sort', alt2: 'Search', alt3: !groups.length ? 'Skip 10' : inside ? 'Next album' : view.shelf && !text_ ? 'Next letter' : 'Next group', move: kind === 'band' ? 'Bands' : kind === 'album' ? 'Albums' : 'Songs', whammy: 'Scroll' },
    nav: (dir, info) => {
      if (mode === 'search') { if (dir === 'pageup' || dir === 'pagedown') return step(dir === 'pageup' ? -1 : 1, 8), true; return search.nav(dir, { empty: !count }); }
      switch (dir) {
        case 'up': case 'down': step(dir === 'up' ? -1 : 1, info?.step || 1); return true; case 'pageup': step(-1, 8); return true; case 'pagedown': step(1, 8); return true; case 'home': list.to(rows[0]?.hdr ? 1 : 0); return true; case 'end': list.to(rows.length - 1); return true;
        default: if (!lib.songs.length && dir !== 'confirm' && dir !== 'back') return true;
      } switch (dir) {
        case 'left': jump(-1); return true; case 'right': case 'alt3': jump(1); return true; case 'alt1': ctx.sfx('open'); openView(); return true; case 'alt2': startSearch(); return true;
        case 'confirm': { const s = list.current?.s; if (list.current?.more) openMore(list.current); else if (s) open(s); else if (!lib.songs.length) ctx.go('music'); return true; } case 'back': if (inside) { inside = null; ctx.sfx('back'); rebuild(from); return true; } if (text_) { text_ = ''; search.reset(); rebuild(); ctx.sfx('back'); return true; } return false;
      } return false;
    },
    key: (e) => { if (e.key === 'Enter' && lib.needsPermission && !lockBar.hidden && list.current?.s?.available === false) { lib.reconnect().then(() => rebuild()); return true; } if (mode === 'search') return search.key(e); if (e.key === '/') { startSearch(); return true; } return false; },
  };
  const startSearch = () => { mode = 'search'; ctx.sfx('open'); toggle(el, 'searching', true); search.open(lib.songs, { albums: true }); list.measure(); ctx.relegend(); };
  el.querySelector('.vlist').addEventListener('click', (e) => { const r = e.target.closest('.vl-row'); const it = r && rows[r._i]; if (!it || it.hdr) return; list.to(r._i, { scroll: false }); it.more ? openMore(it) : open(it.s); });
  return screen;
}
/** Stand-in for Library.query when the library module does not offer it. */
function localQuery(songs, q, where) { const t = sortKey(q.text || ''); let l = songs.filter(s => (!where || where(s)) && (!t || sortKey(s.title + ' ' + s.artist).includes(t))); const k = { title: s => sortKey(s.title), bpm: s => s.bpm || 999, duration: s => s.duration || 1e9, rating: s => s.rating?.[q.difficulty] ?? 99, added: s => -(s.addedAt || 0) }[q.sort] || (s => sortKey(s.artist) + sortKey(s.title)); l = l.slice().sort((a, b) => k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0); const m = new Map(); if (q.group === 'artist' || q.group === 'letter') for (const s of l) { const g = q.group === 'artist' ? s.artist || 'Unknown artist' : initial(s.title); (m.get(g) || m.set(g, []).get(g)).push(s); } return { songs: l, groups: [...m].map(([label, songs]) => ({ label, songs })) }; }
