import { h, fill, text } from '../core/dom.js';
import { ago } from '../core/fmt.js';
import { rigOf } from './rig.js';
import { ROW } from './options.js';
import { kickSays, keyName, camName } from './words.js';
import { playDrums } from './instrument.js';
import { dial, bindKick, photo, onAir, mark } from './parts.js';
/** The drum riser: every drum setting, the way to the camera, the soundcheck and the practice pad, and the one big "camera off". */
const MEM = { row: 0 }, GRADE = { great: 'tight', fine: 'fine', poor: 'rough' };
export function drums(ctx) {
  const { S } = ctx, rig = rigOf(ctx), pic = photo(ctx, { cls: 'mini' }), help = h('p.dk-help'), list = h('div.dk-list.scroll'), facts = h('div.dk-status'), focus = ctx.focus({ scroller: list }), chk = () => S.get('drumCheck');
  const go = (id, name, note, txt, ico) => { const n = h('span.dim.dk-note.nowrap', null, note()); return { el: h('div.opt.btn.dk-row.dk-door', null, mark(ico), h('span', null, name), n), draw: () => text(n, note()), confirm: () => ctx.go(id, {}), legend: { confirm: 'Open' }, txt }; };
  const mode = () => rig.running ? rig.kick : chk()?.kick || null, val = { drumKick: v => kickSays(v, mode(), S.get('drumKickKey')) }, row = (k, o) => ({ ...dial(ctx, ROW[k], { val: val[k], ...o }), txt: ROW[k].text });
  const keyVal = h('b.dk-val.nowrap'), key = { el: h('div.opt.dk-row.dk-dial', null, h('span.grow', null, 'Kick key'), keyVal), draw: () => text(keyVal, keyName(S.get('drumKickKey'))), confirm: () => bindKick(ctx).then(redraw), legend: { confirm: 'Change' }, txt: 'For when the camera cannot see your feet: any key, a mouse button or a USB foot pedal.' };
  const offVal = h('b.dk-val'), off = { el: h('div.opt.btn.dk-row.dk-off', null, mark('off'), h('span.grow', null, 'Camera off'), offVal), draw: () => { text(offVal, rig.live ? 'it is on now' : 'it is off'); }, confirm: () => { if (!rig.live) { ctx.sfx('deny'); return ctx.toast('It is off already. It only runs while you drum.', 'good'); } ctx.sfx('tear'); rig.close(true); ctx.toast('The camera is off.', 'good'); }, legend: { confirm: 'Switch off' }, txt: 'Lets go of the camera this second. It also happens by itself when you leave the drums. Pictures never leave this computer and are never saved.' };
  const play = { el: h('div.opt.btn.dk-row.dk-door.dk-go', null, mark('drum'), h('span', null, 'Play a song')), confirm: () => playDrums(ctx), legend: { confirm: 'To the songs' }, txt: 'You are the drummer from here on, until you pick another instrument.' };
  const rows = [
    play, go('drumpad', 'Practice pad', () => 'just hit things', 'Free drumming with sound. Nobody keeps score.', 'sticks'), go('soundcheck', 'Soundcheck', () => !chk() ? 'not done yet' : S.get('drumFit')?.version >= 3 ? `${ago(chk().at)}, ${chk().offsetMs} ms` : 'once more, please: new drums', 'A minute of hitting what I ask for. Do it again when the camera, the chair or the speakers have moved.', 'metronome'), go('drumcam', 'Camera', () => S.get('drumCamera') ? camName(S.get('drumCamera')) : 'not set up', 'Pick the camera, check the picture, choose what kicks.', 'lens'), off,
    row('drumKick'), key, row('drumDouble'), row('drumLefty', { after: () => pic.view.refit() }), row('drumAim'), row('drumKitStyle', { after: () => rig.taste() }), row('drumSound', { after: () => rig.taste() }), row('drumInset'), row('drumOffsetMs'),
  ];
  for (const r of rows) r.focus = () => { MEM.row = rows.indexOf(r); text(help, r.txt); };
  const redraw = () => { for (const r of rows) r.draw?.(); const c = chk(); pic.plan(!rig.running); fill(facts, [['Camera', rig.live ? rig.name : 'off'], ['Delay', c ? `${Math.round(S.get('drumOffsetMs'))} ms${c.spreadMs ? `, ±${c.spreadMs}` : ''}` : 'unknown'], ['Last soundcheck', c ? GRADE[c.grade] || 'done' : 'never']].map(([k, v]) => h('div.kv', null, h('span.dim', null, k), h('b.nowrap', null, v)))); };
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'The Drums'), h('div.sub', null, 'Everything you need to hit nothing.')), h('div.cols.dk.dk-riser', null, h('div.col.grow', null, fill(list, rows.map(r => r.el))), h('div.dk-side', null, pic.el, facts, help))), offs = [rig.on('change', redraw), S.on('change', redraw)]; redraw(); focus.set(rows, MEM.row);
  // The mirror is a bonus here: it only shows when the camera is already running, so opening this page never switches a camera on.
  return onAir(ctx, { photo: pic, el, focus, leave: () => offs.forEach(f => f()), legend: () => ({ back: 'Back', move: 'Options', ...focus.current?.legend }), nav: (d) => { const it = focus.current; if (d === 'left' && it?.alt1) { it.alt1(); return true; } if (d === 'right' && it?.alt2) { it.alt2(); return true; } return false; } });
}
