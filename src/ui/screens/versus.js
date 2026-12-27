import { h, svg, fill, text } from '../core/dom.js';
import { playerPortrait } from '../art/goods.js';
import { heroPortrait, MODE_ART } from '../art/illustrations.js';
import { songArt, typeset, stockFor, roleFor, fitSize } from '../art/posters.js';
import { DIFFICULTIES, DIFF_NAME, stagger } from './common.js';
const MODES = [
  { id: 'battle', name: 'Fight a Headliner', line: 'You against the machine, powers live. Win the crowd before the last chorus.', art: 'boss', players: 1 },
  { id: 'battle2', name: 'Fight a friend', line: 'One rope, two guitars. Some runs of notes give you things to do to each other.', art: 'versus', players: 2 },
  { id: 'duel', name: 'Trade solos', line: 'You take a section, they take a section. Better hands win, whatever the difficulty.', art: 'quickplay', players: 2 },
  { id: 'coop', name: 'One band', line: 'One Rogue meter, one crowd. If one of you goes down, the other can drag them back up.', art: 'live', players: 2 },
  { id: 'party', name: 'Pass the guitar', line: 'One guitar, up to eight people. Handicaps keep it fair, or at least funny.', art: 'job', players: 0 },
];
const MEM = { mode: 0, hero: 0, skill: null, d: [null, null], song: null };
const heroes = (ctx) => { const D = ctx.app.modes?.DISTRICTS, B = Object.values(ctx.app.game?.BOSSES || {}); return (D ? D.map(d => ({ ...d.hero })) : B).map((x, i) => ({ id: x.id, name: x.name, title: x.title, text: x.text || x.bio, taunt: x.taunt || x.taunts?.intro?.[0], skill: x.skill ?? .38 + i * .08 })); };
/** Pick a fight, then a stage for it. Step one is the kind of trouble, step two is who and what. */
export function versus(ctx, params = {}) {
  if (params.id) MEM.song = params.id; const copy = h('div.vs-copy'), art = h('div.vs-art'), focus = ctx.focus(); let shown = -1;
  const rows = MODES.map((m, i) => ({ el: h('div.opt.vs-mode.disp', { style: `font-size:${fitSize(m.name, 34, 'disp', 5.6).toFixed(2)}rem` }, m.name), confirm: () => { ctx.sfx('confirm'); if (m.id === 'party') ctx.go('party'); else ctx.go('face', { mode: m.id }); }, focus: () => { MEM.mode = i; if (shown === i) return; shown = i; fill(copy, h('p', null, m.line), h('div.mark.brass', null, m.players === 1 ? 'Needs: you' : m.players === 2 ? 'Needs: two guitars, a pad, or a shared keyboard' : 'Needs: one guitar and some friends')); fill(art, h('div.paper.slap', { class: i % 2 ? 'red' : '', style: '--rot:1.4deg' }, svg(m.art === 'boss' ? heroPortrait('max') : MODE_ART[m.art]()))); } }));
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Versus'), h('div.sub', null, 'Somebody has to lose.')), h('div.cols.vs', null, h('div.vs-list', null, rows.map(r => r.el)), copy, art)); focus.set(rows, MEM.mode);
  return { el, focus, backdrop: 'wall', legend: () => ({ confirm: 'This one', back: 'Back', move: 'Kinds of trouble' }) };
}
/** Two posters face to face: who, how hard, over which song. Player two joins by strumming. */
export function face(ctx, { mode = 'battle' } = {}) {
  const { app, S } = ctx, inp = app.input, two = mode !== 'battle', H = heroes(ctx), M = MODES.find(m => m.id === mode), L = h('div.vf-side'), R = h('div.vf-side.r'), song = h('div.vf-song'), focus = ctx.focus(); let joined = [false, false], hero = H[MEM.hero % H.length], starting = false;
  MEM.d[0] ??= S.get('lastDifficulty'); MEM.d[1] ??= S.get('lastDifficulty'); if (two) inp?.setPlayerCount?.(2); const songMeta = () => app.library.songs.find(s => s.id === MEM.song);
  const LV = [[.3, 'Asleep'], [.45, 'Polite'], [.6, 'Awake'], [.74, 'Rehearsed'], [.86, 'Personal'], [.96, 'Not human']], lv = () => { const x = MEM.skill ?? hero.skill; return LV.reduce((b, l) => Math.abs(l[0] - x) < Math.abs(b[0] - x) ? l : b); };
  const pTag = (i) => joined[i] ? h('div.stamp.blood.hit', { style: '--rot:-9deg' }, 'In') : h('div.vf-join.tape.red', null, 'Strum to join');
  const side = (box, who, portrait, name, title, tag, stock) => fill(box, h('div.paper.vf-post', { class: stock, style: `--rot:${who ? 1.4 : -1.4}deg` }, svg(portrait), h('div.disp.vf-name', { style: `font-size:${fitSize(name, ctx.narrow ? 23 : 31, 'disp', 5).toFixed(2)}rem` }, name), h('div.dim', null, title)), tag);
  const draw = () => {
    side(L, 0, playerPortrait(app), two ? 'Player One' : app.profile?.v?.name || 'You', DIFF_NAME[MEM.d[0]], two ? pTag(0) : null, 'red'); if (two) side(R, 1, heroPortrait(H[(MEM.hero + 3) % H.length].id), 'Player Two', DIFF_NAME[MEM.d[1]], pTag(1), 'kraft'); else side(R, 1, heroPortrait(hero.id), hero.name, hero.title, h('p.vf-taunt.mark', null, hero.taunt || ''), '');
    const m = songMeta(); fill(song, m ? h('div.paper.vf-sp', { class: stockFor(m.id) }, h('div.lp-art', null, songArt(m, { red: stockFor(m.id) === 'red', delay: 0 })), h('div.grow', null, typeset(m.title, 22, { role: roleFor(m.id), maxLines: 2, maxSize: 4, maxHeight: 6 }), h('div.sten.nowrap', { style: 'font-size:1.8rem' }, m.artist || 'Unknown artist'))) : h('div.vf-none.mark', null, 'No song yet'));
  };
  const cyc = (i) => ({ confirm: () => dd(i, 1), alt1: () => dd(i, -1), alt2: () => dd(i, 1), legend: { confirm: 'Next', alt1: 'Easier', alt2: 'Harder' } }), dd = (i, n) => { MEM.d[i] = DIFFICULTIES[(DIFFICULTIES.indexOf(MEM.d[i]) + n + 5) % 5]; if (!i) S.set('lastDifficulty', MEM.d[0]); ctx.sfx('toggle'); vals(); draw(); };
  const v = { h: h('span.val'), s: h('span.val'), d0: h('span.val'), d1: h('span.val'), song: h('span.val.nowrap') }, vals = () => { text(v.h, hero.name); text(v.s, lv()[1]); text(v.d0, DIFF_NAME[MEM.d[0]]); text(v.d1, DIFF_NAME[MEM.d[1]]); text(v.song, songMeta()?.title || 'Pick one'); };
  const pickHero = (n) => { MEM.hero = (MEM.hero + n + H.length) % H.length; hero = H[MEM.hero]; MEM.skill = null; ctx.sfx('open'); vals(); draw(); }, skill = (n) => { const i = Math.max(0, Math.min(LV.length - 1, LV.indexOf(lv()) + n)); MEM.skill = LV[n > 0 && LV.indexOf(lv()) === LV.length - 1 ? 0 : i][0]; ctx.sfx('toggle'); vals(); };
  const pick = () => { const back = ctx.router.stack.length; ctx.go('library', { title: 'Over Which Song?', pick: true, onPick: (s) => { MEM.song = s.id; while (ctx.router.stack.length > back + 1) ctx.router.stack.pop(); ctx.router.back(); } }); };
  const start = () => {
    if (!songMeta()) return pick(); if (two && !(joined[0] && joined[1])) { const kb = (inp?.devices || []).filter(d => d.connected !== false && !d.shadowOf).length < 2; ctx.sfx('deny'); return ctx.toast(kb ? 'Only one instrument is connected. Plug in a second one, or share the keyboard.' : 'Both players: strum once so I know which guitar is whose.', 'warn'); }
    starting = true; const base = { songId: MEM.song, difficulty: MEM.d[0], mode: mode === 'battle2' ? 'battle' : mode }; ctx.play(two ? { ...base, players: [{ difficulty: MEM.d[0] }, { difficulty: MEM.d[1] }] } : { ...base, rival: { id: hero.id, name: hero.name, title: hero.title, skill: MEM.skill ?? hero.skill, difficulty: MEM.d[0] } });
  };
  const row = (label, val, o) => ({ el: h('div.opt', null, h('span.lab', null, label), val), ...o });
  const rows = [{ el: h('div.opt.btn.vf-go', null, mode === 'coop' ? 'Start the show' : 'Fight'), confirm: start, legend: { confirm: 'Start' } }, row('Song', v.song, { confirm: pick, legend: { confirm: 'Pick a song' } }), two ? null : row('Headliner', v.h, { confirm: () => pickHero(1), alt1: () => pickHero(-1), alt2: () => pickHero(1), legend: { confirm: 'Next', alt1: 'Last', alt2: 'Next' } }), two ? null : row('Their mood', v.s, { confirm: () => skill(1), alt1: () => skill(-1), alt2: () => skill(1), legend: { confirm: 'Next', alt1: 'Calmer', alt2: 'Meaner' } }), row(two ? 'Player one' : 'Difficulty', v.d0, cyc(0)), two ? row('Player two', v.d1, cyc(1)) : null].filter(Boolean);
  const mid = h('div.vf-mid', null, song, h('div.vf-rows', null, rows.map(r => r.el))), el = h('div', null, h('header.head', null, h('h1.misreg', null, M.name), h('div.sub', null, M.line)), h('div.cols.vf', null, L, mid, R)); vals(); draw(); focus.set(rows, songMeta() ? 0 : 1); stagger([L, R]);
  return {
    el, focus, backdrop: 'wall', repeat: new Set(), legend: () => ({ back: 'Back', move: 'Settings', ...focus.current?.legend }), leave: () => { if (two && !starting && ctx.router.id !== 'library') inp?.setPlayerCount?.(1); },
    raw: (e) => { if (!two || !['strum', 'fret'].includes(e.type) || e.down === false) return; const p = e.player === 1 ? 1 : 0; if (!joined[p]) { joined[p] = true; ctx.sfx('stamp'); draw(); } },
  };
}
