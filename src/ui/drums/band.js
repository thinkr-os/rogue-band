import { h, svg, fill, text } from '../core/dom.js';
import { songArt, typeset, stockFor, roleFor } from '../art/posters.js';
import { DIFFICULTIES, DIFF_NAME } from '../screens/common.js';
import { rigOf } from './rig.js';
import { CamView } from './view.js';
import { guitarPoster, bassPoster, airDrums } from './art.js';
import { onAir } from './parts.js';
/** One on guitar, one on air. The guitar joins by strumming, the drummer by holding both hands up; then any song will do. */
const MEM = { d: [null, null], part: 'guitar', song: null };
export function drumband(ctx, params = {}) {
  const { app, S } = ctx, rig = rigOf(ctx), focus = ctx.focus(), L = h('div.vf-side'), R = h('div.vf-side.r'), song = h('div.vf-song'), view = new CamView(rig, { names: false, follow: true }), joined = [false, false]; if (params.id) MEM.song = params.id; MEM.d[0] ??= S.get('lastDifficulty'); MEM.d[1] ??= S.get('lastDifficulty'); app.input?.setPlayerCount?.(1);
  const meta = () => app.library.songs.find(s => s.id === MEM.song), tag = (i, t) => joined[i] ? h('div.stamp.blood.hit', { style: '--rot:-9deg' }, 'In') : h('div.vf-join.tape.red', null, t);
  const draw = () => {
    fill(L, h('div.paper.vf-post', { style: '--rot:-1.4deg' }, svg(MEM.part === 'bass' ? bassPoster() : guitarPoster()), h('div.disp.vf-name', { style: 'font-size:4.6rem' }, MEM.part === 'bass' ? 'Bass' : 'Guitar'), h('div.dim', null, DIFF_NAME[MEM.d[0]])), tag(0, 'Strum to join'));
    const art = rig.running ? h('div.dk-bandcam', null, view.el) : svg(airDrums()); fill(R, h('div.paper.vf-post', { class: 'red', style: '--rot:1.4deg' }, art, h('div.disp.vf-name', { style: 'font-size:4.6rem' }, 'Drums'), h('div.dim', null, DIFF_NAME[MEM.d[1]])), tag(1, rig.problem ? rig.problem.title : rig.running ? 'Both hands up to join' : 'Waking the camera')); if (rig.running) view.mount();
    const m = meta(); fill(song, m ? h('div.paper.vf-sp', { class: stockFor(m.id) }, h('div.lp-art', null, songArt(m, { red: stockFor(m.id) === 'red', delay: 0 })), h('div.grow', null, typeset(m.title, 22, { role: roleFor(m.id), maxLines: 2, maxSize: 4, maxHeight: 6 }), h('div.sten.nowrap', { style: 'font-size:1.8rem' }, m.artist || 'Unknown artist'))) : h('div.vf-none.mark', null, 'No song yet'));
  };
  const v = { song: h('span.val.nowrap'), part: h('span.val'), d0: h('span.val'), d1: h('span.val'), cam: h('span.val.nowrap') }, vals = () => { text(v.song, meta()?.title || 'Pick one'); text(v.part, MEM.part === 'bass' ? 'Bass' : 'Guitar'); text(v.d0, DIFF_NAME[MEM.d[0]]); text(v.d1, DIFF_NAME[MEM.d[1]]); text(v.cam, rig.running ? rig.name : rig.problem ? rig.problem.title : 'off'); };
  const pick = () => { const deep = ctx.router.stack.length; ctx.go('library', { title: 'Which Song?', pick: true, onPick: (s) => { MEM.song = s.id; while (ctx.router.stack.length > deep + 1) ctx.router.stack.pop(); ctx.router.back(); } }); };
  const start = () => {
    if (!meta()) return pick(); if (rig.problem || !rig.running) { ctx.sfx('deny'); return ctx.go('drumcam', { done: () => ctx.router.back() }); } if (!joined[0] || !joined[1]) { ctx.sfx('deny'); return ctx.toast(!joined[0] ? 'Guitar: strum once, so I know you are there.' : 'Drums: hold both hands up, so I know you are there.', 'warn'); }
    ctx.play({ songId: MEM.song, mode: 'coop', difficulty: MEM.d[0], players: [{ track: MEM.part, difficulty: MEM.d[0] }, { track: 'drums', difficulty: MEM.d[1] }] });
  };
  const diff = (i, n) => { MEM.d[i] = DIFFICULTIES[(DIFFICULTIES.indexOf(MEM.d[i]) + n + 5) % 5]; if (!i) S.set('lastDifficulty', MEM.d[0]); ctx.sfx('toggle'); vals(); draw(); }, cyc = (i) => ({ confirm: () => diff(i, 1), alt1: () => diff(i, -1), alt2: () => diff(i, 1), legend: { confirm: 'Next', alt1: 'Easier', alt2: 'Harder' } }), part = () => { MEM.part = MEM.part === 'bass' ? 'guitar' : 'bass'; ctx.sfx('toggle'); vals(); draw(); };
  const row = (label, val, o) => ({ el: h('div.opt', null, h('span.lab', null, label), val), ...o });
  const rows = [{ el: h('div.opt.btn.vf-go', null, 'Start the show'), confirm: start, legend: { confirm: 'Start' } }, row('Song', v.song, { confirm: pick, legend: { confirm: 'Pick a song' } }), row('Strings', v.part, { confirm: part, legend: { confirm: 'Swap' } }), row('Strings at', v.d0, cyc(0)), row('Drums at', v.d1, cyc(1)), row('Camera and kit', v.cam, { confirm: () => ctx.go('drums'), legend: { confirm: 'Open' } })];
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'The Band'), h('div.sub', null, 'If one of you goes down, the other can drag them back up.')), h('div.cols.vf', null, L, h('div.vf-mid', null, song, h('div.vf-rows', null, rows.map(r => r.el))), R)), off = rig.on('change', () => { vals(); draw(); }); vals(); draw(); focus.set(rows, meta() ? 0 : 1);
  return onAir(ctx, {
    el, focus, legend: () => ({ back: 'Back', move: 'Settings', ...focus.current?.legend }), enter: () => { if (rig.phase === 'off' && !rig.problem) rig.open({ player: 1 }); else rig.ensure({ player: 1 }); }, leave: () => { off(); view.dispose(); }, tick: () => { if (rig.running) view.draw(); },
    raw: (e) => { if (!['strum', 'fret'].includes(e.type) || e.down === false || joined[0]) return; joined[0] = true; ctx.sfx('stamp'); draw(); }, get upHint() { return joined[1] ? '' : 'Both hands up: join'; }, handsUp: () => { if (joined[1]) return false; joined[1] = true; ctx.sfx('stamp'); draw(); return true; },
  });
}
