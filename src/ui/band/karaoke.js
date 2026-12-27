import { h, svg, fill, text, toggle } from '../core/dom.js';
import { VList } from '../core/vlist.js';
import { songArt, typeset, stockFor, roleFor } from '../art/posters.js';
import { num, plural, time, initial } from '../core/fmt.js';
import { hash } from '../../core/rng.js';
import { DIFFICULTIES, DIFF_NAME, safe, stars } from '../screens/common.js';
import { LetterSearch } from '../screens/letter-search.js';
import { big, say } from '../drums/parts.js';
import { mark } from './icons.js';
import { songbookPoster } from './art.js';
import { micsOf } from './mics.js';
import { seed } from './options.js';
import { SHELVES, lines, partState, shelve, singable } from './parts.js';
import { SING_NOTE, guideSays, keySays, noteFull, rangeSays } from './words.js';
import { chooseMic, dial, headphonesOnce, hear, hearing, isAbort, jobBar, metaOf, micLabel, sumsOf, wakeMic } from './shared.js';
import { VOICES } from './lineup.js';
/** The songbook: everything somebody sings on, and one page per song to set yourself up. */
const MEM = { shelf: 'all', id: null };
export const bestOf = (ctx, id, d) => safe(() => ctx.app.profile.scores(id, d, 'karaoke')?.[0], null) || null;

export function karaoke(ctx, params = {}) {
  seed(ctx.S); const { app, S } = ctx, lib = app.library, sums = sumsOf(ctx); let shelf = SHELVES.find(s => s.id === (params.shelf || MEM.shelf)) || SHELVES[0], find = '', rows = [], mode = 'list', posterT = 0, previewT = 0, chT = 0, posted = '', heard = null;
  const best = (m) => { const d = S.get('vocalDifficulty'); return bestOf(ctx, m.id, d)?.stars || 0; }, tape = h('span.tape.bone'), sub = h('div.sub'), side = h('div.l-poster'), empty = h('div.l-empty', { hidden: true });
  const search = new LetterSearch({ onText: (t) => { find = t; rebuild(null); }, onClose: () => { mode = 'list'; toggle(el, 'searching', false); list.measure(); ctx.relegend(); }, sfx: ctx.sfx });
  const create = () => { const r = h('div.l-row.kr-row'); r.thumb = h('div.l-thumb'); r.name = h('div.l-title.nowrap'); r.artist = h('div.l-artist.nowrap.dim'); r.kind = h('div.kr-kind'); r.how = h('div.kr-how.nowrap'); r.best = h('div.l-best'); r.hdr = h('div.l-hdr.sten'); r.append(h('div.l-main', null, r.thumb, h('div.grow', null, r.name, r.artist), r.kind, r.how, r.best), r.hdr); return r; };
  const render = (r, it) => {
    toggle(r, 'hdr', it.hdr); if (it.hdr) { text(r.hdr, it.hdr); r.hdr.dataset.n = it.n; return; } const s = it.s, v = singable(s), p = s.parts; text(r.name, s.title || 'Untitled'); text(r.artist, s.artist || 'Unknown artist'); toggle(r, 'gone', s.available === false);
    text(r.how, v === 'maybe' ? '' : v === 'spoken' ? 'spoken' : p?.range ? `${noteFull(p.range[0])} to ${noteFull(p.range[1])}` : ''); const k = `${v}${p?.voices > 1}`; if (r._k !== k) { r._k = k; fill(r.kind, v === 'maybe' ? null : [mark(v === 'spoken' ? 'words' : 'mic'), p?.voices > 1 ? mark('mic') : null]); }
    if (r._id !== s.id || r._art !== s.artUrl) { r._id = s.id; r._art = s.artUrl; r.thumb.className = 'l-thumb t' + hash(s.id) % 4; r.thumb.style.backgroundImage = s.artUrl ? `url("${s.artUrl}")` : ''; text(r.thumb, s.artUrl ? '' : initial(s.title)); const b = best(s); fill(r.best, b ? stars(b) : null); }
  };
  const list = new VList({ create, render, anchor: .42, onFocus: (it) => { if (it.hdr) return; MEM.id = it.s.id; poster(it.s); } });
  const poster = (s) => {
    clearTimeout(posterT); clearTimeout(previewT); if (heard !== s.id) previewT = setTimeout(() => { heard = s.id; app.previewSong?.(s.id); }, 520); posterT = setTimeout(async () => {
      const key = [s.id, s.artUrl, JSON.stringify(s.parts || 0)].join(); if (key === posted && side.firstChild) return; posted = key; const st = stockFor(s.id), words = h('div.kr-words'), range = s.parts?.range, v = singable(s);
      fill(side, h('div.paper.slap', { class: st, style: `--rot:${((hash(s.id) % 30) / 10 - 1.5).toFixed(1)}deg` }, h('div.lp-art', null, songArt(s, { red: st === 'red' })), h('div.lp-type', null, typeset(s.title, ctx.narrow ? 25 : 33, { role: roleFor(s.id), maxLines: 2, maxSize: 6.4, maxHeight: 8 })), h('div.lp-artist.sten.nowrap', null, s.artist || 'Unknown artist'), h('hr.rule'), h('div.kr-say', null, v === 'maybe' ? 'I have not listened to this one. If somebody sings, I will find the words.' : v === 'spoken' ? 'More talking than singing. The words count, not the notes.' : range ? `${rangeSays(range).replace(/^./, c => c.toUpperCase())}.` : ''), words, h('i.scrap', { style: 'top:-2.1rem;left:36%;transform:rotate(-3deg)' })));
      if (v === 'maybe') return; const L = lines(await sums.chart(s)); if (key !== posted) return; const l = L.find(x => x.star && x.text.length > 12) || L.find(x => x.text.length > 12); if (l) fill(words, h('span.mark', null, l.text.length > 60 ? l.text.slice(0, l.text.lastIndexOf(' ', 58)) + '…' : l.text));
    }, side.firstChild ? 70 : 0);
  };
  const rebuild = (keep = params.id || MEM.id) => {
    const r = shelve(lib.songs, shelf, { find, best }); rows = r.rows; let i = keep ? rows.findIndex(x => x.s?.id === keep) : -1; if (i < 0) i = rows[0]?.hdr ? 1 : 0; list.set(rows, i); fill(tape, find ? 'Best matches' : shelf.label); const ready = r.count - r.waiting;
    text(sub, find ? `${plural(r.count, 'song')} for "${find}"` : `${plural(ready, 'song')} to sing${r.waiting ? `, ${num(r.waiting)} I have not listened to` : ''}.`); empty.hidden = !!rows.length; if (rows.length) return; posted = ''; clearTimeout(posterT); fill(side, h('div.paper.kraft', { style: '--rot:1.2deg' }, svg(songbookPoster())));
    fill(empty, h('div.disp', { style: 'font-size:5.4rem' }, find ? 'Never heard of them' : lib.songs.length ? 'Nothing here' : 'The crates are empty'), h('p', null, find ? 'Try fewer letters.' : lib.songs.length ? 'Pick another shelf with the yellow fret.' : 'Add a folder of music first. Nothing is uploaded, nothing is changed.'));
  };
  const step = (d, n = 1) => { let i = list.index, left = n; while (left > 0) { let j = i + d; if (j < 0 || j >= rows.length) { if (n > 1 || rows.length < 2) break; j = d > 0 ? 0 : rows.length - 1; } if (rows[j].hdr) j += d; if (j < 0 || j >= rows.length) { if (d < 0 && n === 1) j = rows.length - 1; else break; } i = j; left--; } if (list.to(i)) ctx.sfx('move'); };
  const next = (d) => { const G = rows.flatMap((r, i) => r.hdr ? [i + 1] : []); if (G.length < 2) return step(d, 10); let k = G.findLastIndex(g => g <= list.index); k = d > 0 ? (k + 1) % G.length : list.index > G[k] ? k : (k - 1 + G.length) % G.length; list.to(G[k]); ctx.sfx('open'); };
  const shelves = async () => { ctx.sfx('open'); const v = await ctx.ask({ title: 'Which shelf?', options: SHELVES.map(s => ({ label: s.label, value: s.id, note: s.note })), initial: SHELVES.indexOf(shelf), cancel: null }); if (!v) return; shelf = SHELVES.find(s => s.id === v); MEM.shelf = v; find = ''; search.reset(); rebuild(); };
  const open = (s) => { if (s.available === false) return ctx.toast('That file has moved, or its folder is locked. Open The Crates once.', 'warn'); ctx.go('sing', { id: s.id }); }, startSearch = () => { mode = 'search'; ctx.sfx('open'); toggle(el, 'searching', true); search.open(lib.songs.filter(s => singable(s))); list.measure(); ctx.relegend(); };
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'The Songbook'), h('div.l-sub', null, tape, sub), h('div.grow')), search.el, h('div.cols', null, h('div.l-list', null, list.el, empty), h('div.l-side', null, side))), offs = [lib.on?.('change', () => { clearTimeout(chT); chT = setTimeout(() => { if (el.isConnected) rebuild(); }, 250); })];
  list.el.addEventListener('click', (e) => { const r = e.target.closest('.vl-row'); if (r && rows[r._i]?.s) { list.to(r._i, { scroll: false }); open(rows[r._i].s); } });
  return {
    el, list, backdrop: 'wall', repeat: new Set(), enter: () => { list.measure(); rebuild(); }, resize: () => { list.measure(); list.refresh(); }, leave: () => { heard = null; clearTimeout(posterT); clearTimeout(previewT); clearTimeout(chT); app.previewSong?.(null); offs.forEach(f => f?.()); }, tick: (dt) => list.tick(dt),
    whammy: (v, dt) => { if (list.nudge(v * dt * 46) && rows[list.index]?.hdr) list.move(v > 0 ? 1 : -1); }, wheel: (e) => { step(Math.sign(e.deltaY), 2); return true; }, key: (e) => mode === 'search' ? search.key(e) : e.key === '/' ? (startSearch(), true) : false,
    legend: () => mode === 'search' ? search.legend() : !lib.songs.length ? { confirm: 'Add music', back: 'Back' } : { confirm: rows.length ? 'Open' : '', back: 'Back', alt1: 'Shelves', alt2: 'Search', alt3: 'Next group', move: 'Songs', whammy: 'Scroll' },
    nav: (dir, info) => {
      if (mode === 'search') { if (dir === 'pageup' || dir === 'pagedown') return step(dir === 'pageup' ? -1 : 1, 8), true; return search.nav(dir); }
      switch (dir) {
        case 'up': case 'down': if (rows.length) step(dir === 'up' ? -1 : 1, info?.step || 1); return true; case 'pageup': step(-1, 8); return true; case 'pagedown': step(1, 8); return true; case 'home': list.to(rows[0]?.hdr ? 1 : 0); return true; case 'end': list.to(rows.length - 1); return true;
        case 'left': if (rows.length) next(-1); return true; case 'right': case 'alt3': if (rows.length) next(1); return true; case 'alt1': if (lib.songs.length) shelves(); return true; case 'alt2': if (lib.songs.length) startSearch(); return true;
        case 'confirm': { const s = list.current?.s; if (s) open(s); else if (!lib.songs.length) ctx.go('music'); return true; } case 'back': if (find) { find = ''; search.reset(); rebuild(); ctx.sfx('back'); return true; } return false;
      } return false;
    },
  };
}

/** Everything a solo singer brings to a song, as a play request. */
export function singRequest(ctx, meta, extra = {}) {
  const { S, app } = ctx, seat = micsOf(ctx).seat(0), key = (S.get('vocalKeys') || {})[meta.id] || 0, difficulty = S.get('vocalDifficulty'); S.set('vocalKey', key);
  return { songId: meta.id, mode: 'karaoke', difficulty, track: 'vocals', modifiers: [], loadout: [], ...extra, players: [{ seat: 0, part: 'vocals', track: 'vocals', kind: 'mic', device: seat.deviceId, label: seat.label || S.get('micDevice'), input: null, name: app.profile?.v?.name || 'You', color: VOICES[0][0], hex: VOICES[0][1], difficulty, voice: 'any', key, noFail: !!S.get('noFail') }] };
}
/** One song, one singer. params: {id} */
export function sing(ctx, params = {}) {
  seed(ctx.S); const { app, S } = ctx, sums = sumsOf(ctx), meta = metaOf(ctx, params.id), rig = micsOf(ctx), focus = ctx.focus(); if (!meta) return { el: h('div', null, h('div.center.grow', null, h('div.disp', { style: 'font-size:6rem' }, 'That song has left the building'), h('p', null, 'It is no longer in your library. Press red to go back.'))), legend: () => ({ back: 'Back' }) };
  let sum = sums.of(meta), chart = null, dead = false, busy = false; const st = stockFor(meta.id), title = h('div.dk-title.disp.misreg'), copy = h('div.bd-ccopy'), rowsEl = h('div.dk-rows'), words = h('div.kr-sheet.paper', { hidden: true, style: '--rot:.8deg' }), sub = h('div.sub');
  const keys = () => S.get('vocalKeys') || {}, key = () => keys()[meta.id] || 0, real = () => partState(meta, sum) === 'real';
  const poster = h('div.sg-poster.paper.slap', { class: st, style: '--rot:-1.3deg' }, h('div.lp-art', null, songArt(meta, { delay: 0, red: st === 'red' })), h('div.lp-type', null, typeset(meta.title, ctx.narrow ? 22.5 : 31, { role: roleFor(meta.id), maxLines: 3, maxSize: 8, maxHeight: 12 })), h('div.lp-artist.sten.nowrap', null, meta.artist || 'Unknown artist'), h('hr.rule'), h('div.lp-facts', null, meta.bpm ? h('span', null, `${Math.round(meta.bpm)} BPM`) : null, meta.duration ? h('span', null, time(meta.duration)) : null), h('i.scrap', { style: 'top:-2.1rem;left:36%;transform:rotate(4deg)' }));
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Your Turn'), sub), h('div.cols.sg.kr', null, poster, h('div.col.kr-mid', null, title, copy, rowsEl), words));
  const set = (items, i = 0) => { fill(rowsEl, items.map(x => x.el)); focus.set(items, i); ctx.relegend(); }, head = (t, ...p) => { fill(title, t); title.hidden = !t; fill(copy, p.map(x => say('dk-p', x))); copy.hidden = !p.length; };
  const start = async () => { if (busy) return; busy = true; try { rig.hold('sing'); if (!await wakeMic(ctx, 0) || dead) return; rig.used(rig.seat(0).label); await headphonesOnce(ctx); if (!dead) ctx.play(singRequest(ctx, meta)); } finally { busy = false; if (!dead) rig.drop('sing'); } };
  const listen = async () => {
    if (busy) return; if (!app.separateNow && !app.analyze) return start(); busy = true; el.dataset.kind = 'maybe'; sheet(); text(sub, 'Nobody has listened to this one yet.'); head('Listening', 'First I take the band apart, then I write down what the voice does. Wait here, or go: it carries on in the menus.'); const job = jobBar(), show = () => job.set(hearing(meta.id) || { p: 0, phase: 'load' }); set([big('Leave it running', () => { ctx.sfx('back'); ctx.back(); }, { cls: 'dk-quiet', legend: { confirm: 'Leave' } })]); copy.append(job.el);
    try { const wait = hear(ctx, meta, show); show(); chart = await wait; } catch (e) { if (!dead && !isAbort(e)) ctx.toast(e.message, 'error'); } busy = false; if (!dead) { sum = await sums.ask(metaOf(ctx, meta.id) || meta); if (!dead) draw(); }
  };
  const draw = () => {
    const v = sum && sum.vocals !== undefined ? sum.vocals : 'maybe'; el.dataset.kind = v || 'none'; sheet();
    if (v === null) { text(sub, ''); head('Nobody sings', 'I listened to all of it. There is no voice in this song, or none that anybody could follow.'); return set([big('Pick another song', () => ctx.back(), { legend: { confirm: 'Back' } }), big('Play the guitar on it', () => ctx.go('song', { id: meta.id }), { cls: 'dk-quiet', legend: { confirm: 'Open' } })]); }
    if (v === 'maybe' && app.extras && ['none', 'part', 'getting'].includes(app.extras.view('notes').state)) { text(sub, 'Nobody has listened to this one yet.'); head('I need a better ear', 'To find the singer I have to split the song first, and that is a free extra you do not have yet. It comes down once, and then it works for every song.'); return set([big('Get Better Notes', () => ctx.go('better'), { cls: 'dk-go', legend: { confirm: 'Open' } }), big('Pick another song', () => ctx.back(), { cls: 'dk-quiet', legend: { confirm: 'Back' } })]); }
    if (v === 'maybe') { text(sub, 'Nobody has listened to this one yet.'); head('Is anybody singing?', app.separateNow || app.analyze ? 'I have to listen to it once. That takes about half a minute, and it stays done.' : 'I have to listen to it once. That happens while it loads, and it stays done.'); return set([big('Listen to it now', listen, { cls: 'dk-go', legend: { confirm: 'Listen' } }), big('Pick another song', () => ctx.back(), { cls: 'dk-quiet', legend: { confirm: 'Back' } })]); }
    head(''); const b = bestOf(ctx, meta.id, S.get('vocalDifficulty')); text(sub, b ? `Your best: ${num(b.score)} on ${DIFF_NAME[S.get('vocalDifficulty')]}.` : v === 'spoken' ? 'Mostly spoken. Say the words when they pass the line.' : 'Any octave counts. Sing it where it is comfortable.');
    const noVoice = () => real() ? '' : 'This song is still in one piece, so the singer cannot be turned down on their own. Take it apart first, under The Parts.', K = dial(ctx, { name: 'Key', icon: 'note2', value: () => keySays(key()), step: (d) => { const k = key() + d; if (Math.abs(k) > 6) return false; const all = { ...keys() }; if (k) all[meta.id] = k; else delete all[meta.id]; S.set('vocalKeys', all); sheet(); }, legend: { confirm: 'Higher', alt1: 'Lower', alt2: 'Higher' } });
    const J = dial(ctx, { name: 'Judge me as', icon: 'badge', value: () => DIFF_NAME[S.get('vocalDifficulty')], step: (d, wrap) => { let i = DIFFICULTIES.indexOf(S.get('vocalDifficulty')) + d; if (wrap) i = (i + 5) % 5; if (i < 0 || i > 4) return false; S.set('vocalDifficulty', DIFFICULTIES[i]); hint(); }, legend: { confirm: 'Next', alt1: 'Kinder', alt2: 'Harder' } });
    const G = dial(ctx, { name: 'Original singer', icon: 'mic', why: noVoice, value: () => real() ? guideSays(S.get('vocalGuide')) : 'stays in the mix', step: (d, wrap) => { const v = S.get('vocalGuide'), n = +Math.max(0, Math.min(1, v + d * .1)).toFixed(2); if (n === v) { if (!wrap) return false; S.set('vocalGuide', 0); } else S.set('vocalGuide', n); }, legend: { confirm: 'Louder', alt1: 'Quieter', alt2: 'Louder' } });
    const W = dial(ctx, { name: 'Words', icon: 'words', why: () => sum.lyrics === 'none' ? 'There are no words for this one. The tune is there.' : '', value: () => sum.lyrics === 'none' ? 'none found' : S.get('vocalWords') ? 'on screen' : 'I know them', step: () => { S.set('vocalWords', !S.get('vocalWords')); sheet(); }, legend: { confirm: 'Switch' } });
    const late = !rig.timed(0), M = dial(ctx, { name: late ? 'Time the microphone' : 'Microphone', icon: late ? 'metronome' : 'mic', value: () => late ? 'half a minute, once' : micLabel(ctx), confirm: async () => { ctx.sfx('open'); if (late) return ctx.go('miccheck', {}); const v = await ctx.ask({ title: 'The microphone', options: [{ label: 'Check it', value: 'check', note: 'half a minute' }, { label: 'Pick another', value: 'pick' }, { label: 'It is fine', value: null }], cancel: null }); if (v === 'check') ctx.go('miccheck', {}); else if (v === 'pick') { const m = await chooseMic(ctx, { now: rig.seat(0).deviceId }); if (m) { rig.choose(m.label); rig.close(0); M.draw(); } } }, legend: { confirm: late ? 'Time it' : 'Change' } });
    const hint = () => { text(foot, SING_NOTE[S.get('vocalDifficulty')] + '.'); }; J.focus = hint; for (const x of [K, G, W, M]) x.focus = () => text(foot, x === K ? 'The music moves with you.' : x === G ? 'Handy for songs you half know.' : x === W ? 'Off means off. The tune stays.' : late ? 'Nobody has measured how late it is. Singing in time counts better after it.' : 'Never recorded, never sent anywhere.');
    const go = big('Sing it', start, { cls: 'dk-go', legend: { confirm: 'Sing' } }), again = big('Practise a line', () => ctx.go('phrase', { id: meta.id }), { note: 'slowly, as often as you like', legend: { confirm: 'Pick a line' } }), crowd = big('With a band', () => ctx.go('band', { id: meta.id }), { note: sum.voices > 1 ? 'two voices in this one' : 'somebody else plays', legend: { confirm: 'Open' } }); go.focus = again.focus = crowd.focus = () => text(foot, '');
    const parts = real() ? null : big('Take it apart', () => ctx.go('parts', { id: meta.id }), { note: 'then the singer can be turned down', legend: { confirm: 'Open' } }); if (parts) parts.focus = () => text(foot, ''); set([go, late && M, J, G, K, W, !late && M, again, crowd, parts].filter(Boolean)); rowsEl.append(foot);
  };
  const foot = h('div.kr-foot');
  /** The words as a torn sheet, and where the tune sits. */
  const sheet = () => {
    const L = lines(chart), k = key(), r = sum?.range && sum.range.map(x => x + k), spoken = sum?.vocals === 'spoken'; words.hidden = !L.length; if (!L.length) return; const n = ctx.narrow ? 8 : 11, first = Math.max(0, L.findIndex(l => l.star)), from = Math.max(0, Math.min(L.length - n, first - 2));
    fill(words, h('div.sten.kr-h', null, spoken ? 'What you will be saying' : 'What you will be singing'), h('hr.rule'), sum.lyrics === 'none' ? h('div.kr-none', null, h('div.mark', null, 'La la la.'), h('p', null, 'No words found. You get the tune.')) : h('div.kr-lines', { class: S.get('vocalWords') ? '' : 'off' }, L.slice(from, from + n).map(l => h('div.nowrap', { class: l.star ? 'star' : '' }, l.text || '…'))), h('hr.rule'), !spoken && r ? h('div.kr-range', null, h('b.sten', null, `${noteFull(r[0])} to ${noteFull(r[1])}`), h('span', null, rangeSays(r))) : null, h('div.kr-range', null, h('b.sten', null, plural(sum.lines, 'line')), h('span', null, sum.lyrics === 'heard' ? 'words by ear, so expect a slip' : sum.lyrics === 'tags' || sum.lyrics === 'lrc' ? 'words from your own files' : '')), h('i.scrap', { style: 'top:-2.1rem;right:30%;transform:rotate(-4deg)' }));
  };
  head('One moment'); set([big('Back', () => ctx.back(), { cls: 'dk-quiet', legend: { confirm: 'Back' } })]); (async () => { chart = await sums.chart(meta); sum = await sums.ask(meta); if (!dead) hearing(meta.id) ? listen() : draw(); })(); let pt = setTimeout(() => app.previewSong?.(meta.id), 700);
  return { el, focus, backdrop: 'wall', repeat: new Set(['alt1', 'alt2']), get sum() { return sum; }, leave: () => { dead = true; clearTimeout(pt); app.previewSong?.(null); rig.drop('sing'); }, legend: () => ({ back: 'Back', move: 'Options', ...focus.current?.legend }), nav: (d) => { const it = focus.current; if (d === 'left' && it?.alt1) { it.alt1(); return true; } if (d === 'right' && it?.alt2) { it.alt2(); return true; } return false; } };
}

