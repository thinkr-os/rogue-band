import { h, fill, text, toggle, replay } from '../core/dom.js';
import { songArt, typeset, stockFor, roleFor } from '../art/posters.js';
import { hash } from '../../core/rng.js';
import { num, time, mult, plural } from '../core/fmt.js';
import { DIFFICULTIES, DIFF_NAME, DIFF_NOTE, FRET_CHOICES, difficultyIndex, skulls, stars, safe, ic, icf, purse } from './common.js';
import { FRET_STYLES, OWN_FRETS } from '../../core/frets.js';
import { venueList } from '../data/venues.js';
import { hasShed } from '../woodshed/index.js';
import { DRUM_DIFF_NOTE } from '../drums/words.js';
/** What you signed last time stays signed until you change it. */
const TERMS = { modifiers: [], loadout: [], track: 'guitar' };

export function song(ctx, params) {
  const { app, S } = ctx, lib = app.library, choice = 'instrument' in ctx.router.screens; TERMS.track = choice ? S.get('instrument') || 'guitar' : TERMS.track === 'drums' ? 'guitar' : TERMS.track; const meta = lib.songs.find(s => s.id === params.id); if (!meta) return { el: h('div', null, h('div.center.grow', null, h('div.disp', { style: 'font-size:6rem' }, 'That song has left the building'), h('p', null, 'It is no longer in your library. Press red to go back.'))), legend: () => ({ back: 'Back' }) };
  const part = () => TERMS.track === 'drums' && tracks.length && !tracks.includes('drums') ? 'guitar' : TERMS.track, mods = () => ctx.modifiersFor(part()), powers = () => ctx.powersFor(part()), valid = () => TERMS.modifiers.filter(id => mods()[id]), clash = app.game?.modifiersClash || (() => false), resolve = (ids) => app.game?.resolveModifiers?.(ids) || { mult: ids.reduce((m, id) => m * (ctx.modifiers[id]?.mult || 1), 1) };
  const view = safe(() => app.profile.songView(meta.id)) || {}, narrow = ctx.narrow, W = narrow ? 22.5 : 31, stock = stockFor(meta.id); let panel = 'diff', fav = !!view.favourite;
  let tracks = [];

  const poster = h('div.sg-poster.paper.slap', { class: stock, style: { '--rot': '-1.3deg' } }, h('div.lp-art', null, songArt(meta, { delay: 0, red: stock === 'red' })), h('div.lp-type', null, typeset(meta.title, W, { role: roleFor(meta.id), maxLines: 3, maxSize: 8, maxHeight: 12 })), h('div.lp-artist.sten.nowrap', null, meta.artist || 'Unknown artist'), h('hr.rule'),
    h('div.lp-facts', null, meta.bpm ? h('span', null, `${Math.round(meta.bpm)} BPM`) : null, meta.duration ? h('span', null, time(meta.duration)) : null, view.plays ? h('span', null, plural(view.plays, 'play')) : null), h('i.scrap', { style: 'top:-2.1rem;left:36%;transform:rotate(4deg)' }), h('i.scrap.gaff', { style: 'bottom:-1.8rem;right:12%;transform:rotate(-3deg)' }));

  // ---- difficulty: the main list. Green on one of these starts the show.
  const beaten = (v, d) => { const b = v.best?.[d], st = v.stars?.[d] || b?.stars || 0; return st ? [stars(st), h('span', null, num(b?.score))] : [h('span.dim', null, 'not beaten')]; };
  const diffRows = DIFFICULTIES.map(d => {
    const rt = meta.rating?.[d];
    return { d, el: h('div.sg-diff.opt', null, h('div.nm.sten', null, DIFF_NAME[d]), h('div.sk', null, rt === undefined ? h('span.dim.note', null, (TERMS.track === 'drums' ? DRUM_DIFF_NOTE : DIFF_NOTE)[d]) : skulls(rt)), h('div.bs', null, beaten(view, d))), confirm: play, legend: { confirm: 'Play' }, focus: () => { S.set('lastDifficulty', d); goals(d); totals(); showFrets(); ctx.relegend(); } };
  });
  // On how many frets: a mode of its own on every difficulty, so the scores above change with it.
  const fretVal = h('b.fv'), fretNote = h('span.dim'), fretRow = { el: h('div.sg-diff.sg-frets.opt', null, h('div.nm.sten', null, 'Frets'), h('div.sk', null, fretVal), h('div.bs', null, fretNote)), confirm: () => turn(1), legend: { confirm: 'Change' }, focus: () => { showFrets(); ctx.relegend(); } };
  const showFrets = () => { const n = S.get('frets') || 0, d = S.get('lastDifficulty') || 'medium'; text(fretVal, (FRET_CHOICES.find(([v]) => v === n) || FRET_CHOICES[0])[1]); text(fretNote, FRET_STYLES.includes(n) ? 'on every difficulty' : `${OWN_FRETS[d]} on ${DIFF_NAME[d]}`); };
  const turn = (by) => { const i = FRET_CHOICES.findIndex(([v]) => v === (S.get('frets') || 0)); S.set('frets', FRET_CHOICES[(i + by + FRET_CHOICES.length) % FRET_CHOICES.length][0]); ctx.sfx('toggle'); showFrets(); const v = safe(() => app.profile.songView(meta.id)) || {}; for (const r of diffRows) { fill(r.el.querySelector('.bs'), beaten(v, r.d)); const note = r.el.querySelector('.sk .note'); if (note && TERMS.track !== 'drums') text(note, DIFF_NOTE[r.d]); } };
  const goalBox = h('div.sg-goals'); const goals = (d) => { const g = (safe(() => (app.profile.songView(meta.id, d) || view).goals, []) || []).filter(x => !x.difficulty || x.difficulty === d).slice(0, 2); fill(goalBox, g.length ? h('div.sten', { style: 'font-size:1.8rem;margin-bottom:.4rem;color:var(--brass2)' }, 'Side bets on this song') : null, g.map(x => h('div.goal', { class: x.done ? 'done' : '' }, ic(x.done ? 'check' : 'cash'), h('span', null, x.text), x.cash ? h('b', null, '$' + num(x.cash)) : null))); };
  const diffFocus = ctx.focus({}); 

  // ---- terms: contracts and pockets
  const slots = h('div.sg-slots'), signed = h('div.sg-signed'), total = h('div.sg-total'), stampEl = h('span.stamp.blood'), summary = h('div.sg-terms', null, h('div.sten.hd', null, 'Your pockets'), slots, h('div.sten.hd', null, 'Signed contracts'), signed);
  const detail = h('div.sg-detail'), listBox = h('div.sg-pick.scroll.fade-y'), picker = h('div.sg-picker', { hidden: true }, listBox, detail), right = h('div.sg-right.paper.ink', null, summary, picker, total);
  let lastMult = null;
  const totals = () => {
    const M = mods(), ids = valid(), not = TERMS.modifiers.filter(id => !M[id] && ctx.modifiers[id]), r = resolve(ids), m = r.mult || 1; fill(total, h('div', null, h('div.dim', null, 'Every point is worth'), h('div.mark.brass', { style: 'font-size:1.9rem;margin-top:.3rem' }, m >= 2 ? 'Your lawyer has left the room.' : m > 1 ? 'Reckless. Good.' : m < 1 ? 'Mercy costs extra.' : 'Sign something. Live a little.')), stampEl); text(stampEl, mult(m)); if (lastMult !== null && lastMult !== m) replay(stampEl, 'hit'); lastMult = m;
    fill(slots, [0, 1, 2].map(i => { const p = powers()[TERMS.loadout[i]]; return h('div.slot', { class: p ? 'full' : '', style: p ? `--pc:${p.color}` : '' }, p ? icf(p.id, 'bolt') : h('span.mark', null, 'empty'), h('span.nowrap', null, p ? p.name : `Pocket ${i + 1}`)); }));
    fill(signed, ids.length ? ids.map(id => { const x = M[id]; return h('div.sig', null, icf(x.icon, 'poison'), h('span.grow', null, x.name), h('b', null, mult(x.mult))); }) : h('p.dim', null, 'None. Contracts make the song nastier and the score bigger.'), not.length ? h('p.dim', null, `Not on drums: ${not.map(id => ctx.modifiers[id].name).join(', ')}.`) : null);
  };
  const sign = (id) => {
    const on = TERMS.modifiers.includes(id); if (on) { TERMS.modifiers = TERMS.modifiers.filter(x => x !== id); ctx.sfx('toggle'); } else { const out = TERMS.modifiers.filter(x => clash(x, id)); TERMS.modifiers = [...TERMS.modifiers.filter(x => !out.includes(x)), id]; ctx.sfx('stamp'); if (out.length) ctx.toast(`${mods()[id].name} replaces ${out.map(o => (mods()[o] || ctx.modifiers[o]).name).join(' and ')}. You cannot sign both.`); }
    totals(); marks();
  };
  const pocket = (id) => { const l = TERMS.loadout; if (l.includes(id)) { TERMS.loadout = l.filter(x => x !== id); ctx.sfx('toggle'); } else if (l.length >= 3) { ctx.sfx('deny'); ctx.toast('You have three pockets. Take something out first.'); return; } else { TERMS.loadout = [...l, id]; ctx.sfx('confirm'); } totals(); marks(); };
  let pickItems = []; const marks = () => { for (const it of pickItems) toggle(it.el, 'signed', (panel === 'contracts' ? TERMS.modifiers : TERMS.loadout).includes(it.id)); };
  const pickFocus = ctx.focus({ scroller: listBox });
  const openPanel = (p) => {
    panel = p; const c = p === 'contracts'; ctx.sfx('open'); toggle(el, 'picking', p !== 'diff'); summary.hidden = p !== 'diff'; picker.hidden = p === 'diff'; if (p === 'diff') { ctx.relegend(); return; }
    pickItems = (c ? Object.values(mods()) : Object.values(powers()).filter(x => x.kind === 'solo')).map(x => ({ id: x.id, el: h('div.sg-item.opt', null, h('span.box', null, ic('check')), icf(x.icon || x.id, c ? 'poison' : 'bolt'), h('span.grow.nowrap', null, x.name), c ? h('b', { class: x.tone }, mult(x.mult)) : h('span.dim', null, x.rarity)), confirm: () => (c ? sign : pocket)(x.id), legend: { confirm: c ? 'Sign or tear up' : 'Take or put back' }, focus: () => fill(detail, h('b', null, x.blurb), c ? null : h('p', null, x.rules)) }));
    fill(listBox, pickItems.map(i => i.el)); pickFocus.set(pickItems, 0); marks(); ctx.relegend();
  };
  const more = async () => {
    ctx.sfx('open'); const vs = venueList(ctx), pv = app.profile?.v?.preferredVenue || 'auto', vn = vs.find(v => v.id === pv)?.name || 'Whatever suits the song', hasBass = !!tracks.includes('bass');
    const v = await ctx.ask({ title: meta.title.length > 26 ? 'What else?' : meta.title, options: [hasShed(app) ? { label: 'Train for it', value: 'prep', note: 'the few riffs that decide it' } : null, { label: 'Rehearse it', value: 'practice', note: 'loop sections, slow it down' }, { label: 'Battle over it', value: 'versus', note: 'against a Headliner or a friend' }, { label: fav ? 'Remove from favourites' : 'Add to favourites', value: 'fav' }, choice ? { label: 'Change instrument', value: 'inst', note: `you are on ${TERMS.track}` } : hasBass ? { label: TERMS.track === 'bass' ? 'Play the guitar part' : 'Play the bass part', value: 'track' } : null, { label: 'Change venue', value: 'venue', note: vn }, { label: 'Best scores', value: 'scores' }, { label: 'Save the chart as a file', value: 'export', note: '.chart, opens in Clone Hero' }, { label: 'Never mind', value: null }].filter(Boolean) });
    if (v === 'inst') ctx.go('instrument', { songId: meta.id }); else if (v === 'prep') ctx.go('prep', { id: meta.id }); else if (v === 'practice') ctx.go('practice', { id: meta.id }); else if (v === 'versus') ctx.go('versus', { id: meta.id }); else if (v === 'fav') { fav = safe(() => app.profile.toggleFavourite(meta.id), !fav); ctx.toast(fav ? 'Added to your favourites.' : 'Removed from your favourites.', 'good'); } else if (v === 'track') { TERMS.track = TERMS.track === 'bass' ? 'guitar' : 'bass'; ctx.toast(`You are on ${TERMS.track} now.`); draw(); }
    else if (v === 'venue') { const p = await ctx.ask({ title: 'Where?', options: [{ label: 'Whatever suits the song', value: 'auto' }, ...vs.map(x => ({ label: x.name, value: x.id }))], cancel: null }); if (p) { app.profile?.setPref?.('preferredVenue', p); } }
    else if (v === 'scores') scores(); else if (v === 'export') { try { const b = await lib.exportChart(meta.id), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${meta.artist || 'Unknown'} - ${meta.title}.chart`.replace(/[\\/:*?"<>|]/g, ''); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); ctx.toast('Chart saved to your downloads folder.', 'good'); } catch (e) { ctx.toast(meta.analyzed ? e.message : 'Play it once first. The chart is written then.', 'warn'); } }
  };
  const scores = () => { const d = S.get('lastDifficulty'), l = safe(() => app.profile.scores(meta.id, d), []) || []; ctx.ask({ title: `Best on ${DIFF_NAME[d]}${S.get('frets') && S.get('frets') !== OWN_FRETS[d] ? `, ${S.get('frets')} frets` : ''}`, body: h('div.sg-scores', null, l.length ? l.map((r, i) => h('div.sc', null, h('b', null, i + 1), stars(r.stars), h('b.grow', null, num(r.score)), h('span.dim', null, `${Math.round(r.percent)}%, streak ${r.streak}`), h('span.dim', null, r.when))) : h('p', null, 'Nobody has beaten this one yet. Not even you.')), options: [{ label: 'Noted', value: null }] }); };
  function play() { const d = S.get('lastDifficulty'); ctx.play({ songId: meta.id, difficulty: d, mode: 'quickplay', modifiers: valid(), loadout: [...TERMS.loadout], track: TERMS.track }); }

  const purseEl = purse(ctx), sub = h('span'), draw = () => text(sub, `${meta.analyzed ? '' : 'First time: the part gets written while it loads. '}${TERMS.track === 'guitar' ? '' : tracks.length && !tracks.includes(TERMS.track) ? `No ${TERMS.track} part in this one, so it is guitar. ` : `${TERMS.track === 'bass' ? 'Bass' : 'Drum'} part. `}`);
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'How Hard?'), h('div.sub', null, sub), h('div.grow'), purseEl), h('div.cols.sg', null, poster, h('div.col.sg-mid', null, h('div.sg-diffs', null, diffRows.map(r => r.el), TERMS.track === 'drums' ? null : fretRow.el), goalBox), right));
  diffFocus.set(TERMS.track === 'drums' ? diffRows : [...diffRows, fretRow], difficultyIndex(S.get('lastDifficulty') || 'medium')); totals(); draw();
  safe(() => lib.getChart?.(meta.id)?.then?.(c => { if (!c || !el.isConnected) return; tracks = Object.keys(c.tracks || {}); draw(); totals(); if (!meta.rating && c.rating) diffRows.forEach(r => fill(r.el.querySelector('.sk'), skulls(c.rating[r.d]))); }, () => { }));
  let pt = setTimeout(() => app.previewSong?.(meta.id), 700);
  return {
    el, get focus() { return panel === 'diff' ? diffFocus : pickFocus; }, backdrop: 'wall', leave: () => { clearTimeout(pt); app.previewSong?.(null); purseEl?._off?.(); },
    legend: () => panel === 'diff' ? { confirm: diffFocus.current === fretRow ? 'Change' : 'Play', back: 'Back', alt1: 'More', alt2: 'Contracts', alt3: 'Pockets', move: 'Difficulty' } : { confirm: panel === 'contracts' ? 'Sign' : 'Take', back: 'Done', alt2: panel === 'contracts' ? 'Tear all up' : 'Contracts', alt3: panel === 'contracts' ? 'Pockets' : 'Empty them', move: 'Move', whammy: 'Scroll' },
    back: () => { if (panel === 'diff') return false; ctx.sfx('back'); openPanel('diff'); return true; }, whammy: (v, dt) => { if (panel !== 'diff') { acc += v * dt * 12; const n = Math.trunc(acc); if (n) { acc -= n; pickFocus.move(n); } } },
    nav: (d) => { if ((d === 'left' || d === 'right') && panel === 'diff' && diffFocus.current === fretRow) { turn(d === 'left' ? -1 : 1); return true; } if (d === 'alt1' && panel === 'diff') { more(); return true; } if (d === 'alt2') { if (panel === 'contracts') { TERMS.modifiers = []; ctx.sfx('rip'); totals(); marks(); } else openPanel('contracts'); return true; } if (d === 'alt3') { if (panel === 'loadout') { TERMS.loadout = []; ctx.sfx('rip'); totals(); marks(); } else openPanel('loadout'); return true; } return false; },
  };
}
let acc = 0;
