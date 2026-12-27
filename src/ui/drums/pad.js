import { h, fill, text, css, toggle, replay } from '../core/dom.js';
import { fitSize } from '../art/posters.js';
import { DRUM_LANES, drumHex } from '../../drums/lanes.js';
import { rigOf } from './rig.js';
import { Clicker } from './clicker.js';
import { ROW } from './options.js';
import { kickSays } from './words.js';
import { big, dial, photo, trouble, troubleKey, finish, onAir, needSound, say } from './parts.js';
/** Nobody keeps score in here. Sound, light, a metronome if you want one, and small numbers that tell you the camera is keeping up. */
const TEMPO = [0, 70, 85, 100, 120, 140, 160];
const MEM = { bpm: 0 };
export function drumpad(ctx, params = {}) {
  const { app, S } = ctx, rig = rigOf(ctx), pic = photo(ctx, { cls: 'wide', follow: true }), focus = ctx.focus(), click = new Clicker(app), last = h('div.dk-last.disp'), hint = h('p.dk-p'), rows = h('div.dk-rows'), copy = h('div.dk-copy'); let sig = '', nextBeat = 0, beatNo = 0, recent = [], best = 0, count = new Array(6).fill(0), hush = 0;
  const cells = DRUM_LANES.map((d, i) => { const n = h('b', null, '0'), e = h('div', { style: `--c:${drumHex(i, S.get('colorblind'))}` }, h('i'), h('span', null, d.name), n); return { e, n }; }), fast = h('b.sten', null, '0'), top = h('b.sten', null, '0');
  const board = h('div.dk-pad', null, h('div.dk-lastbox', null, last, hint), h('div.dk-count', null, cells.map(c => c.e)), h('div.dk-facts.small', null, h('div', null, fast, h('span', null, 'hits a second')), h('div', null, top, h('span', null, 'at your fastest'))), rows);
  const off = [rig.on('hit', (e) => {
    const now = performance.now(); if (hush > now) return; rig.sound(e); count[e.lane]++; const c = cells[e.lane]; text(c.n, count[e.lane]); replay(c.e, 'hit'); const nm = DRUM_LANES[e.lane].name; if (last._t !== nm) { text(last, nm); last.style.fontSize = fitSize(nm, ctx.narrow ? 32 : 44, 'disp', 9).toFixed(2) + 'rem'; } css(last, 'color', drumHex(e.lane, S.get('colorblind'))); replay(last, 'hit'); text(hint, (e.velocity ?? .7) >= .8 ? 'Loud. Good.' : (e.velocity ?? .7) < .35 ? 'A whisper.' : ''); recent.push(now);
  }), rig.on('change', () => draw())];
  const tempo = () => { const b = h('b.dk-val'), el = h('div.opt.dk-row.dk-dial', null, h('span.grow', null, 'Metronome'), b), show = () => text(b, MEM.bpm ? `${MEM.bpm} a minute` : 'Off'), mv = (d) => { const i = (TEMPO.indexOf(MEM.bpm) + d + TEMPO.length) % TEMPO.length; MEM.bpm = TEMPO[i]; nextBeat = 0; click.stop(); show(); ctx.sfx('toggle'); }; show(); return { el, confirm: () => mv(1), alt1: () => mv(-1), alt2: () => mv(1), legend: { confirm: 'Next', alt1: 'Slower', alt2: 'Faster' } }; };
  const draw = () => {
    const bad = rig.problem || !rig.running, k = bad ? rig.phase + troubleKey(rig) : 'on'; if (k === sig) return; sig = k; pic.plan(!rig.running); el.dataset.live = bad ? '' : 1;
    if (bad) { const t = rig.problem ? trouble(ctx, back) : { copy: [h('div.dk-title.disp.misreg', null, rig.phase === 'asking' ? 'Chrome is asking' : rig.phase === 'off' ? 'The camera is off' : 'Rubbing my eyes'), say('dk-p', rig.phase === 'asking' ? 'Top left of this window. Press "Allow".' : rig.phase === 'off' ? 'Switch it on and the air starts working.' : 'The camera is waking up.')], rows: [rig.phase === 'off' ? big('Turn it on', () => ctx.go('drumcam')) : null, big('Back', back, { cls: 'dk-quiet' })].filter(Boolean) }; fill(copy, t.copy, h('div.dk-rows', null, t.rows.map(r => r.el))); focus.set(t.rows, 0); ctx.relegend(); return; }
    const list = [dial(ctx, ROW.drumKitStyle, { after: () => rig.taste() }), dial(ctx, ROW.drumSound, { after: () => rig.taste() }), tempo(), dial(ctx, ROW.drumKick, { val: v => kickSays(v, rig.kick, S.get('drumKickKey')) }), big(params.first ? 'Pick a song' : 'Done', () => { ctx.sfx('confirm'); finish(ctx, params); }, { cls: 'dk-go' })];
    fill(copy, board); fill(rows, list.map(r => r.el)); focus.set(list, params.first ? list.length - 1 : 0); ctx.relegend(); if (!last._t) { text(last, 'Go on, then'); last.style.fontSize = '6rem'; text(hint, 'Hit anything with the red tips. Small hits will do.'); }
  };
  const back = () => { ctx.sfx('back'); if (!ctx.router.back()) ctx.reset('menu'); };
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Practice Pad'), h('div.sub', null, 'Nobody is listening. The neighbours cannot even hear it.')), h('div.cols.dk', null, pic.el, h('div.dk-side', null, copy)));
  draw();
  return onAir(ctx, {
    photo: pic, el, focus, legend: () => ({ back: 'Back', move: 'Choose', ...focus.current?.legend }),
    enter: () => { app.audio?.menuMusic?.(false); needSound(ctx, 'Drums without sound are just waving.'); if (rig.phase === 'off' && !rig.problem) rig.open({}); }, leave: () => { off.forEach(f => f()); click.stop(); app.audio?.menuMusic?.(true); },
    tick: () => {
      const now = performance.now(); while (recent.length && now - recent[0] > 1000) recent.shift(); if (recent.length > best) { best = recent.length; text(top, best); } text(fast, recent.length);
      if (MEM.bpm && rig.running) { click.poll(); const b = 60000 / MEM.bpm; if (!nextBeat || now > nextBeat + 500) { nextBeat = now + 350; beatNo = 0; } while (nextBeat < now + 320) { click.play([{ t: nextBeat, n: 0 }], { bass: false, n0: beatNo++ }); nextBeat += b; } }
    },
    /** Waking the menu with raised hands also stops the drums for a moment, so the way down does not crash. */
    handsUp: () => { hush = performance.now() + 700; return false; }, onSteer: (awake) => { toggle(el, 'steering', awake); },
  });
}
