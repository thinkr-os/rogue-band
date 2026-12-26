import { h, svg } from '../core/dom.js';
import { clamp } from '../../core/math.js';
import { safe, songMeta, ic } from '../screens/common.js';
/** How the Woodshed draws music: a combination as fret-coloured discs, a riff as a tab, a speed as a ruler. Colour is always doubled by a letter or a position. */
export const FRET = ['g', 'r', 'y', 'b', 'o'], LETTER = ['G', 'R', 'Y', 'B', 'O'];
const lanesOf = (m) => FRET.map((_, i) => i).filter(i => m >> i & 1);
export const speed = (v) => v >= 9.5 ? String(Math.round(v)) : String(Math.round((v || 0) * 10) / 10);

/** Notes left to right, further apart when there is more time between them. index: the one that goes wrong. */
export function noteSeq(notes, { index = -1, cls = '' } = {}) {
  return h('span.ws-seq', { class: cls }, (notes || []).map((n, i) => h('span.ws-n', { class: `${n.kind === 1 ? 'hopo' : n.kind === 2 ? 'tapped' : ''} ${n.lanes ? '' : 'open'} ${i === index ? 'bad' : ''}`, style: i ? `margin-left:${(.35 + clamp(((n.gapMs || 200) - 90) / 400) * 1.3).toFixed(2)}em` : '' },
    n.lanes ? lanesOf(n.lanes).map(l => h('i', { style: `--c:var(--${FRET[l]})` }, LETTER[l])) : h('i', { style: '--c:var(--open)' }, 'open'))));
}
/** A riff as a tab, orange on top, green at the bottom, the way the neck looks when you look down on it. marks: indices to ring. */
export function riffStrip(riff, { marks = [], height = 210, width = 1000 } = {}) {
  if (!riff?.notes?.length) return h('div.ws-strip'); const bar = (riff.beatsPerBar || 4) * 60 / (riff.bpm || 120), D = Math.max(bar * (riff.bars || 1), riff.notes.at(-1).t + .1), L = 34, W = width - L * 2, gap = (height - 44) / 4, X = (t) => L + t / D * W, Y = (l) => 22 + (4 - l) * gap, R = Math.min(gap * .52, Math.max(9, W / riff.notes.length * .62)), hot = new Set(marks); let s = '';
  for (let l = 0; l < 5; l++) s += `<path d="M0 ${Y(l)}H${width}" stroke="currentColor" stroke-width="2" opacity=".28"/>`; for (let b = 0; b <= (riff.bars || 1); b++) s += `<path d="M${X(b * bar) - R - 5} 12V${height - 12}" stroke="currentColor" stroke-width="${b % (riff.bars || 1) ? 3 : 6}" opacity=".5"/>`;
  riff.notes.forEach((n, i) => {
    const x = X(n.t).toFixed(1), ls = lanesOf(n.lanes), len = Math.max(0, (n.dur > .22 ? n.dur : 0) / D * W - R).toFixed(1); if (!n.lanes) { s += `<rect x="${x - R * .45}" y="${Y(4) - 8}" width="${R * .9}" height="${Y(0) - Y(4) + 16}" rx="${R * .4}" fill="var(--open)" stroke="#16130f" stroke-width="3"/>`; return; }
    if (ls.length > 1) s += `<path d="M${x} ${Y(ls[0])}V${Y(ls.at(-1))}" stroke="#16130f" stroke-width="7"/>`;
    for (const l of ls) s += `${+len ? `<rect x="${x}" y="${Y(l) - 5}" width="${len}" height="10" fill="var(--${FRET[l]})" stroke="#16130f" stroke-width="2"/>` : ''}<circle cx="${x}" cy="${Y(l)}" r="${R.toFixed(1)}" fill="var(--${FRET[l]})" stroke="${hot.has(i) ? 'var(--blood)' : '#16130f'}" stroke-width="${hot.has(i) ? 7 : 3}"/>${n.kind === 1 ? `<circle cx="${x}" cy="${Y(l)}" r="${(R * .42).toFixed(1)}" fill="#fff"/>` : n.kind === 2 ? `<circle cx="${x}" cy="${Y(l)}" r="${(R * .5).toFixed(1)}" fill="#16130f"/>` : ''}`;
  });
  return h('div.ws-strip', null, svg(`<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${s}</svg>`));
}
/** Where it breaks and what the songs ask for, on one ruler. */
export function ladder(at, needed, { label = 'Your songs want', any = false } = {}) {
  const top = Math.max(at || 0, needed || 0, 1) * 1.08, el = h('div.ws-ladder', null, h('div.bar', null, h('i', { style: `--v:${clamp((at || 0) / top).toFixed(3)}` }), needed ? h('b', { style: `left:${(needed / top * 100).toFixed(1)}%` }) : null), h('div.t', null, h('span', null, any || !at ? 'Goes wrong at any speed' : ['Holds up to ', h('b', null, speed(at))]), needed ? h('span', null, label + ' ', h('b', null, speed(needed))) : null)); return el;
}
/** The two speeds of a combination, short enough for a list: what holds now, what the songs want. */
export const speeds = (c) => c.anySpeed || !c.breaksAt ? `none / ${speed(c.needed)}` : `${speed(c.breaksAt)} / ${speed(c.needed)}`;
/** The road of a combination, in the order of the coach's stages. */
export const STAGE = ['On its own', 'Packed closer', 'With its neighbours', 'Moved along the neck', 'In a real riff', 'In your own songs', 'By surprise, another day'];
export const stages = (n, beaten) => h('div.ws-stages', null, STAGE.map((_, i) => h('i', { class: beaten || i < n ? 'on' : i === n ? 'now' : '' })), h('span', null, beaten ? 'Beaten' : `Next: ${STAGE[Math.min(6, n || 0)].toLowerCase()}`));
export const trend = (t) => t > .25 ? 'Getting better' : t < -.25 ? 'Slipping' : 'No change yet';
export const songNames = (ctx, songs, n = 3) => (songs || []).map(s => ({ s, m: songMeta(ctx, s.songId) || safe(() => ctx.app.library.get?.(s.songId)) })).filter(x => x.m).slice(0, n).map(({ s, m }) => h('div.kv', null, h('span.nowrap', null, m.title), h('b', null, `${s.missed} of ${s.count} missed`)));
export const MEDAL = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', villain: 'Villain' };
export const medal = (id, cls = '') => h('span.ws-medal', { class: `${id || 'none'} ${cls}` }, ic(id === 'villain' ? 'skull' : 'star'));
/** Sends a plan to the app. Every way into training goes through here, so that a refusal is always said out loud. */
export async function train(ctx, plan) {
  const { app, S } = ctx; if (app.state === 'loading') return; ctx.sfx('start');
  try { await app.train({ difficulty: S.get('lastDifficulty') || 'medium', ...plan }); } catch (e) { ctx.toast(e.message || 'That did not start. Try again.', 'error'); }
}
export const hasShed = (app) => !!(app.trainer && app.train);
