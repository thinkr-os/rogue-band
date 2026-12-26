import { here, SYSTEM } from '../../core/machine.js';
import { h, text, toggle, fill } from '../core/dom.js';
import { songArt } from '../art/posters.js';
import { hash } from '../../core/rng.js';
import { initial, pct } from '../core/fmt.js';
import { micsOf } from './mics.js';
import { Summaries, playable, partState } from './parts.js';
import { PARTS, PART_ICON, PART_NAME, FIX, realMics, micName } from './words.js';
import { mark } from './icons.js';
import { box, kind, outName } from './gear.js';
import { speakersOf } from './speakers.js';
/** Pieces the singing and band screens share. */
const SUMS = new WeakMap();
export const sumsOf = (ctx) => { const lib = ctx.app.library; let s = SUMS.get(lib); if (!s) { SUMS.set(lib, s = new Summaries(lib)); lib.on?.('chart', e => s.forget(e?.songId || e)); ctx.app.on?.('separation', e => { if (e?.done && e.songId) s.forget(e.songId); }); } return s; };
export const metaOf = (ctx, id) => ctx.app.library?.songs?.find(s => s.id === id) || null;
/** Four little marks: which parts a song has. Solid = there, struck through = not in this song, faint = nobody has listened yet. */
export function partChips(meta, sum, { names = false, only = PARTS } = {}) { const p = playable(meta, sum), el = h('span.bd-chips', { class: names ? 'named' : '' }); for (const k of only) { const v = p[k]; el.append(h('span', { class: v ? 'yes' : v === false ? 'no' : 'dunno', title: `${PART_NAME[k]}: ${v ? 'yes' : v === false ? 'not in this song' : 'not listened yet'}` }, mark(PART_ICON[k]), names ? h('b', null, PART_NAME[k]) : null)); } return el; }
export const STATE_TEXT = { real: 'Taken apart: every part is played from its own instrument', mix: 'Still in one piece: the parts are guessed from the whole mix', new: 'Nobody has listened to this one yet', odd: 'Charted by hand' };
export const stateText = (meta, sum) => STATE_TEXT[partState(meta, sum)];
export function thumb(meta) { const x = hash(meta?.id || ''), el = h('div.l-thumb', { class: 't' + x % 4 }, meta?.artUrl ? '' : initial(meta?.title)); if (meta?.artUrl) el.style.backgroundImage = `url("${meta.artUrl}")`; return el; }
export { songArt };
/** Two frames of silence cost nothing; the singer's own colour is the needle. A level bar with a mark where singing starts. */
export class Level { constructor({ color = 'var(--blood)' } = {}) { this.bar = h('i', { style: `--mc:${color}` }); this.peak = h('u'); this.el = h('div.bd-level', null, this.bar, this.peak); this.v = this.p = -1; } set(v, peak = v) { v = Math.round(Math.min(1, v) * 100) / 100; peak = Math.round(Math.min(1, peak) * 100) / 100; if (v !== this.v) { this.v = v; this.bar.style.transform = `scaleX(${v})`; } if (peak !== this.p) { this.p = peak; this.peak.style.left = `${(peak * 100).toFixed(0)}%`; } } }
/** What went wrong with a microphone, as a dialog with the buttons that help. Resolves with 'again' | 'pick' | 'leave'. */
export const micTrouble = (ctx, p) => ctx.ask({ title: p.title, stock: 'brass', text: p.text, options: p.fix.map(id => ({ label: FIX[id], value: id })), cancel: 'leave' });
const KIND_NOTE = { loopback: 'hears the game, not you', virtual: 'another program', webcam: 'in the camera', wireless: 'makes them sound like a phone', soundcard: 'a socket' };
/** Pick one of the microphones by name. Resolves with {deviceId, label} or null. An interface with two inputs is offered whole and as its two sides, so two people can share it. */
export async function chooseMic(ctx, { title = 'Which microphone?', taken = [], now = '' } = {}) {
  const rig = micsOf(ctx); await rig.refresh(); const L = realMics(rig.mics).flatMap(m => [{ ...m, note: '' }, ...m.sides.map((s, i) => ({ ...m, deviceId: s.deviceId, note: i ? 'right input' : 'left input' }))]).filter(m => !taken.some(t => t.device === m.deviceId)).slice(0, 9);
  if (!L.length) { ctx.toast(rig.mics.length ? 'Every microphone I can find is taken.' : 'I cannot find a microphone. Plug one in.', 'warn'); return null; }
  const v = await ctx.ask({ title, options: [...L.map(m => ({ label: m.name, value: m, note: m.note || (m.deviceId === now ? 'now' : KIND_NOTE[kind(m)] || '') })), { label: 'Leave it', value: null }], initial: Math.max(0, L.findIndex(m => m.deviceId === now)), cancel: null }); return v ? { deviceId: v.deviceId, label: v.label } : null;
}
/** Chrome asks for the microphone inside this press. Opens one for `player`, talks the player through whatever goes wrong, and resolves true once it hears. */
export async function wakeMic(ctx, player = 0, sel = {}) {
  const rig = micsOf(ctx); for (; ;) { if (await rig.ensure(player, sel)) { await soundMoved(ctx, rig.seat(player).label); return true; } const p = rig.seat(player).problem; if (!p) return false;
    // a microphone everybody waits for opens by itself, and then the question goes away
    let off, came = false; const back = p.wait ? new Promise(res => { off = rig.on('change', s => { if (s?.player === player && s.running) { came = true; res('here'); } }); }) : null, a = await (back ? Promise.race([back, micTrouble(ctx, p)]) : micTrouble(ctx, p)); off?.(); if (came) { ctx.closeDialog?.(); ctx.sfx('stamp'); return true; } if (a === 'again') continue; if (a === 'pick') { const m = await chooseMic(ctx); if (!m) { rig.close(player); return false; } rig.choose(m.label); sel = m; continue; } rig.close(player); return false; }
}
/** A better microphone was plugged in: one question, one press. Resolves with the new {deviceId, label}, or null when everything stays as it is. */
export async function offerBetter(ctx, player = 0, who = '') {
  const rig = micsOf(ctx), b = rig.offer(player); if (!b) return null; const now = rig.seat(player).name; ctx.sfx('open');
  const yes = await ctx.ask({ title: `The ${b.name} is here`, text: `${who ? `${who} sings` : 'You sing'} into the ${now} now.`, options: [{ label: `Switch to the ${b.name}`, value: true }, { label: `Stay with the ${now}`, value: false }], cancel: false }); if (!yes) { rig.decline(b.label); return null; }
  rig.choose(b.label); const m = { deviceId: b.deviceId, label: b.label }; return await rig.open(player, m) ? m : null;
}
/** Which loudspeaker plays the game. Resolves true when something was decided. */
export async function chooseSound(ctx, { title = 'Where does the sound come out?', text: say, micLabel = '' } = {}) {
  const sp = speakersOf(ctx); await sp.look(); const L = sp.able ? sp.others(micLabel).slice(0, 5) : [], mine = micLabel && sp.list.some(o => box(o.label) === box(micLabel)), v = await ctx.ask({ title, stock: 'brass', text: say, options: [...L.map(o => ({ label: say ? `Play it on the ${o.name}` : o.name, value: o, note: o.label === sp.at ? 'now' : '' })), ...(mine ? [{ label: `My headphones are in the ${micName(micLabel)}`, value: 'mine' }] : []), { label: 'Leave it', value: null }], cancel: null });
  if (!v) return false; if (v === 'mine') { sp.keep(micLabel); return true; } const ok = await sp.use(v.label === sp.now ? '' : v.label); ctx.sfx(ok ? 'confirm' : 'deny'); ctx.toast(ok ? `The game plays on the ${v.name} now.` : `The ${v.name} would not start. ${here('Pick it in the Mac menu bar: Control Centre, then Sound.', 'Pick it in Windows, with the loudspeaker sign beside the clock.')}`, ok ? 'good' : 'warn'); return ok;
}
/** Windows likes to make a new microphone's headphone socket the loudspeaker. Asked once, and only when it really happened. */
export async function soundMoved(ctx, micLabel) {
  const sp = speakersOf(ctx); await sp.look(); if (!micLabel || !sp.stuck(micLabel) || sp.asked === sp.at) return false; sp.asked = sp.at; const n = micName(micLabel), other = sp.able && sp.others(micLabel).length;
  await chooseSound(ctx, { micLabel, title: `The sound went into the ${n}`, text: other ? `${SYSTEM} plays everything in its headphone socket now, so nobody else in the room hears the game.` : [`${SYSTEM} plays everything in its headphone socket now, so nobody else in the room hears the game.`, here('Open Control Centre in the Mac menu bar, then Sound, and pick your loudspeakers.', 'Click the loudspeaker sign beside the Windows clock and pick your loudspeakers.')] }); if (sp.stuck(micLabel) === false) sp.asked = ''; return true;
}
/** Said once per life, when somebody is about to sing. */
export async function headphonesOnce(ctx) {
  const { S } = ctx; if (S.get('micHeadphones')) return; S.set('micHeadphones', true);
  await ctx.ask({ title: 'Headphones, if you have some', stock: 'kraft', text: ['Through speakers the microphone hears the original singer as well, and then nobody knows whose points those are. With headphones it only hears you.', 'No headphones? It works. I turn the original singer down when I hear them leaking, and the check shows how bad it is.'], options: [{ label: 'Understood', value: true }] });
}
export { h, text, toggle, fill, mark };
/**
 * A line that can be changed, for values that are not a plain setting: green or blue is more, yellow is less. step(d) returns false when there is no further.
 * `why()` returns a sentence when it cannot be changed right now: it is said instead.
 */
export function dial(ctx, { name, value, step, confirm, legend, icon, why }) {
  const val = h('b.bd-dv.nowrap'), el = h('div.opt.dk-row.bd-dial', null, icon ? mark(icon, 'bd-di') : null, h('span.grow.nowrap', null, name), val), draw = () => { text(val, value()); toggle(el, 'idle', !!why?.()); }, go = (d, wrap) => { const w = why?.(); if (w) { ctx.sfx('deny'); ctx.toast(w); return; } const r = step(d, wrap); if (r === false) return ctx.sfx('deny'); ctx.sfx('slider'); draw(); };
  draw(); return { el, draw, confirm: confirm || (() => go(1, true)), ...(step ? { alt1: () => go(-1), alt2: () => go(1) } : {}), legend: legend || { confirm: 'More', alt1: 'Less', alt2: 'More' } };
}
/** The microphone somebody would use now, by name, and a way to change it. */
export const micLabel = (ctx, player = 0) => { const r = micsOf(ctx), s = r.seat(player), l = (s.live && s.label) || r.want; return l ? micName(l) : 'The best one I find'; };
export { speakersOf, outName };
/** What is being done to a song on the table, in words. */
export const PHASE = { read: 'Listening to all of it once', load: 'Sharpening the knives', separate: 'Taking it apart', notes: 'Writing down what everybody plays', transcribe: 'Writing down what everybody plays', words: 'Listening to the words', finish: 'Sweeping up' };
const HEARING = new Map(), READ = .15; // READ: the share of the first reading, for a song that has no chart yet
/** The listening that is going on for this song, or null: {p 0..1, phase, read}. */
export const hearing = (id) => HEARING.get(id) || null;
/**
 * Start listening to a song nobody has listened to: apart first if that is possible. Resolves with its chart, or null when only playing it can do that.
 * Somebody who asks again while it runs joins in: asking the separator twice would throw the first half away.
 */
export async function hear(ctx, meta, onProgress) {
  const { app } = ctx; let j = hearing(meta.id); if (!j && !app.separateNow && !app.analyze) return null;
  if (!j) { HEARING.set(meta.id, j = { p: 0, phase: 'load', read: false, to: new Set() }); j.done = work(ctx, meta, j).finally(() => HEARING.delete(meta.id)); }
  if (onProgress) j.to.add(onProgress); try { return await j.done; } finally { j.to.delete(onProgress); }
}
async function work(ctx, meta, j) {
  const { app } = ctx, step = (p, phase) => { j.p = Math.max(j.p, p); j.phase = phase; for (const f of j.to) f(j.p, phase); };
  const offs = [app.on?.('reading', e => { if (e?.songId !== meta.id) return; j.read = true; step(READ * e.progress, 'read'); }), app.on?.('separation', e => { if (e?.songId === meta.id) step((j.read ? READ : 0) + (j.read ? 1 - READ : 1) * (e.progress ?? 0), e.phase || ''); })];
  try { if (app.separateNow) await app.separateNow(meta.id); else await app.analyze(meta.id); const s = sumsOf(ctx); s.forget(meta.id); return await s.chart(metaOf(ctx, meta.id)); } finally { offs.forEach(f => f?.()); }
}
/** How far the listening is: what is happening, how much is done, and a bar with a notch where one step ends and the next begins. */
export function jobBar() {
  const what = h('span.grow.nowrap'), much = h('b.sten'), bar = h('i'), cuts = [.52, .66, .92].map(at => [at, h('u')]), of = h('div.bd-jof'), STEP = { separate: 0, notes: 1, transcribe: 1, words: 2, finish: 3 };
  return { el: h('div.bd-job', null, h('div.row', null, what, much), h('div.meter', null, bar, cuts.map(c => c[1])), of), set: ({ p, phase, read }) => { const n = phase === 'read' ? 0 : (STEP[phase] ?? 0) + (read ? 1 : 0); text(what, PHASE[phase] || 'Taking it apart'); text(much, pct(p)); text(of, `Step ${n + 1} of ${read ? 5 : 4}`); bar.style.setProperty('--v', p.toFixed(3)); for (const [at, el] of cuts) el.style.left = `${100 * (read ? READ + (1 - READ) * at : at)}%`; } };
}
export const isAbort = (e) => e?.name === 'AbortError';
