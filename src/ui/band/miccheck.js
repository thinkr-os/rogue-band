import { h, fill, text, toggle, css } from '../core/dom.js';
import { big, needSound, say } from '../drums/parts.js';
import { Clicker } from '../drums/clicker.js';
import { mark } from './icons.js';
import { micsOf, gradeNoise, gradeBleed } from './mics.js';
import { VoiceView } from './voice.js';
import { Level, chooseMic, chooseSound, headphonesOnce, offerBetter, soundMoved, speakersOf } from './shared.js';
import { standSays } from './gear.js';
import { FIX, noteFull, rangeSays } from './words.js';
import { seed } from './options.js';
/**
 * A quarter of a minute with one microphone: does it hear you, how loud is the room and how late is the microphone (the ear beeps and listens for both),
 * and how much of the speakers does it hear. Every step moves on by itself, orange skips it, and nothing but four numbers is kept (settings.micChecks).
 * params: {player = 0, deviceId?, label?, done?()}
 */
const STEPS = [['hear', 'mic', 'It hears you'], ['room', 'hush', 'The room'], ['time', 'metronome', 'The delay'], ['leak', 'headphones', 'The speakers']], BEEPS = 2.6, LEAK = 3.4;
const NOISE_SAYS = { good: 'A quiet room', some: 'A little noise in the room', bad: 'A loud room' }, LEAK_SAYS = { good: 'It hears you, not them', some: 'Some music in the microphone', bad: 'It hears mostly speakers' };
/** What to do about it, most useful first. Pure, for the tests. */
export function advice({ noise, bleed, offsetMs, usual }) {
  const A = []; if (bleed === 'bad') A.push('Headphones would help a lot. Without them the original singer is turned down while you sing.'); else if (bleed === 'some') A.push('Speakers a little quieter, or the microphone closer to your mouth, and this is perfect.'); if (noise === 'bad') A.push('A fan, a window or a computer is singing along. Move the microphone away from it, or closer to you.'); if (offsetMs > 180) A.push('That is a long way from mouth to game. Wireless microphones do that. It is measured and taken out.'); if (usual) A.push('I did not hear my beeps, so I take the usual delay. If singing feels early or late, hold the microphone to one side of the headphones and measure once more.'); return A.length ? A : ['Nothing to fix. This is as good as it gets at home.'];
}
export function miccheck(ctx, params = {}) {
  seed(ctx.S); const { app, S } = ctx, rig = micsOf(ctx), player = params.player ?? 0, seat = rig.seat(player), focus = ctx.focus(), view = new VoiceView({ color: '#74efff' }), level = new Level({ color: '#74efff' }), clicker = new Clicker(app), offs = []; let phase = '', t = 0, lo = 0, hi = 0, sum = 0, R = {}, dead = false, run = 0, asked = false;
  const title = h('div.dk-title.disp.misreg'), copy = h('div.bd-ccopy'), rows = h('div.dk-rows'), list = h('ul.bd-steps', null, STEPS.map(([id, ic, name]) => { const v = h('b.nowrap'), e = h('li', { 'data-s': id }, h('span.dk-box', null, mark('check')), mark(ic, 'dk-ci'), h('span.grow', null, name), v); e.v = v; return e; })), name = h('b.nowrap'), prog = h('i');
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Mic Check'), h('div.sub', null, 'Nothing you sing is recorded. The game keeps four numbers and forgets the rest.'), h('div.grow')), h('div.cols.bd-check', null, h('div.bd-scope.paper.ink', { style: '--rot:-.5deg' }, h('div.bd-scopetop', null, mark('mic'), name), view.el, h('div.bd-lv', null, h('span', null, 'quiet'), level.el, h('span', null, 'loud')), h('i.scrap', { style: 'top:-2.1rem;left:12%;transform:rotate(-4deg)' }), h('i.scrap', { style: 'top:-2.1rem;right:12%;transform:rotate(3deg)' })), h('div.dk-side', null, title, copy, rows, list)), h('div.dk-prog', null, prog));
  const leave = () => { if (params.done) return params.done(); if (ctx.router.stack.length > 1) ctx.router.back(); else ctx.reset('menu'); }, sel = () => ({ deviceId: params.deviceId || (seat.live && seat.deviceId) || undefined, label: params.label });
  const other = async () => { const m = await chooseMic(ctx, { now: seat.deviceId }); if (!m || dead) return; Object.assign(params, m); rig.choose(m.label); R = {}; wake(); }, set = (items, i = 0) => { fill(rows, items.map(x => x.el)); focus.set(items, i); ctx.relegend(); };
  const mic = () => big('Another microphone', other, { cls: 'dk-quiet', legend: { confirm: 'Pick' } }), sound = () => big('The sound', async () => { ctx.sfx('open'); await chooseSound(ctx, { micLabel: seat.label }); if (!dead) go(phase); }, { cls: 'dk-quiet', note: speakersOf(ctx).name, legend: { confirm: 'Change' } }), out = (t = 'Later') => big(t, () => { ctx.sfx('back'); leave(); }, { cls: 'dk-quiet', legend: { confirm: 'Leave' } });
  const ticks = () => { for (const e of list.children) { const id = e.dataset.s, r = R[id]; toggle(e, 'ok', !!r && !r.skip); toggle(e, 'part', !!r?.warn); toggle(e, 'now', phase === { hear: 'sing', room: 'hush', time: 'hush', leak: 'leak' }[id]); text(e.v, r ? r.text : ''); } };
  const go = (p) => { phase = p; t = 0; sum = 0; el.dataset.mode = p; css(prog, 'transform', 'scaleX(0)'); P[p]?.(); ticks(); };
  const P = {
    wake() { fill(title, 'One moment'); fill(copy, say('dk-p', seat.phase === 'asking' ? 'Chrome is asking at the top of the window. Press Allow.' : 'Waking the microphone.')); set([out()]); },
    bad() { const p = seat.problem; fill(title, p.title); fill(copy, p.text.map(x => say('dk-p', x))); set(p.fix.map(id => big(FIX[id], () => ({ again: wake, pick: other, leave: () => { rig.close(player); ctx.sfx('back'); leave(); } })[id](), { cls: id === 'leave' ? 'dk-quiet' : '' }))); },
    sing() { lo = hi = 0; fill(title, 'Sing something'); const how = standSays(seat.label); fill(copy, say('dk-p', how || 'Up, down, it does not matter what. Aaah is fine. The line follows your voice.')); set([big('Skip this', () => { R.hear = { text: 'skipped', skip: 1 }; ctx.sfx('toggle'); go('hush'); }, { cls: 'dk-quiet', legend: { confirm: 'Skip' } }), mic(), sound()]); },
    async hush() {
      const mine = ++run; fill(title, 'Now be quiet'); fill(copy, say('dk-p', 'I listen to the room, then I beep and time it. Hold the microphone where you sing into it. With headphones, hold it to one of them.')); set([big('Skip this', () => { run++; R.room = { text: 'skipped', skip: 1 }; R.time = { text: 'skipped', skip: 1 }; go('leak'); }, { cls: 'dk-quiet', legend: { confirm: 'Skip' } }), out()]);
      if (!await needSound(ctx) || dead || mine !== run) { if (!dead && phase === 'hush') { R.room = { text: 'no sound', skip: 1 }; R.time = { text: 'no sound', skip: 1 }; go('done'); } return; }
      try {
        if (!await rig.calm(player, () => !dead && mine === run)) return; t = 0; const r = await rig.calibrate(player); if (dead || mine !== run) return; const g = gradeNoise(r.noise); R.room = { text: NOISE_SAYS[g], grade: g, noise: r.noise, warn: g !== 'good' }; R.time = r.heard || r.known ? { text: `${r.offsetMs} ms`, ms: r.offsetMs, warn: r.offsetMs > 180 } : { text: 'the usual', ms: null, usual: 1 }; ctx.sfx('stamp');
        // no beep came back through the air: nothing of the music will either
        if (!r.heard) { R.leak = { text: 'Not a sound of them', grade: 'good' }; go('done'); } else go('leak');
      } catch (e) { if (dead || mine !== run) return; console.warn('mic check:', e?.message); R.room = { text: '', skip: 1 }; R.time = { text: 'could not measure it', skip: 1, failed: 1 }; ctx.sfx('deny'); go('done'); }
    },
    async leak() {
      fill(title, 'Still quiet'); fill(copy, say('dk-p', 'I am playing something. How much of it ends up in the microphone?')); set([big('Skip this', () => { clicker.stop(); R.leak = { text: 'skipped', skip: 1 }; go('done'); }, { cls: 'dk-quiet', legend: { confirm: 'Skip' } }), out()]); const mine = ++run; if (!await needSound(ctx) || dead || mine !== run) { if (!dead && phase === 'leak') { R.leak = { text: 'no sound', skip: 1 }; go('done'); } return; } t = 0;
      // through the game's own output, because that is what the ear compares the microphone with
      clicker.open(); const out0 = app.audio?.nodes?.master; if (out0 && clicker.bus) { clicker.bus.disconnect(); clicker.bus.connect(out0); } const now = performance.now(); clicker.play(Array.from({ length: Math.ceil(LEAK / .25) }, (_, i) => ({ t: now + 120 + i * 250, n: i })), { bass: true });
    },
    done() {
      const g = { noise: R.room?.grade || 'good', bleed: R.leak?.grade || 'good', offsetMs: R.time?.ms ?? null }, all = !R.hear?.skip && !R.room?.skip && !R.leak?.skip && !R.time?.skip; if (seat.label && !R.hear?.skip) rig.remember(seat.label, { offsetMs: g.offsetMs, noise: g.noise, bleed: g.bleed, grade: g.noise === 'good' && g.bleed === 'good' ? 'great' : g.noise === 'bad' || g.bleed === 'bad' ? 'rough' : 'fine' }); if (g.bleed !== 'good') S.set('vocalAutoDuck', true);
      fill(title, all ? (g.noise === 'bad' || g.bleed === 'bad' ? 'It will do' : 'Ready to sing') : 'Good enough'); fill(copy, R.time?.failed ? say('dk-p', 'The measuring broke off. Once more, and it will probably work.') : null, (all || R.leak?.grade ? advice({ ...g, offsetMs: g.offsetMs || 0, usual: R.time?.usual }) : ['You can do the rest whenever you like, under Settings, Singing.']).slice(0, 2).map(x => say('dk-p', x)));
      set([big(params.done ? 'Carry on' : 'That will do', () => { ctx.sfx('confirm'); leave(); }, { cls: 'dk-go', legend: { confirm: 'Done' } }), R.time?.usual ? big('Time it again', () => { R = { hear: R.hear }; go('hush'); }, { note: 'microphone to one side of the headphones', legend: { confirm: 'Beep' } }) : big('Once more', () => { R = {}; go('sing'); }, { cls: 'dk-quiet', legend: { confirm: 'Again' } }), mic()], R.time?.failed ? 1 : 0); if (g.bleed === 'bad') headphonesOnce(ctx);
    },
  };
  async function wake() { const mine = ++run; go('wake'); const ok = await rig.ensure(player, sel()); if (dead || mine !== run) return; if (ok) { rig.used(seat.label); await soundMoved(ctx, seat.label); if (dead || mine !== run) return; go(seat.problem ? 'bad' : 'sing'); } else if (seat.problem) go('bad'); }
  offs.push(rig.on('mics', async () => { if (dead || !rig.offer(player) || asked) return; asked = true; run++; clicker.stop(); const m = await offerBetter(ctx, player); asked = false; if (dead) return; if (m) { Object.assign(params, m); R = {}; wake(); } else if (seat.running) go(phase === 'done' ? 'done' : 'sing'); }), speakersOf(ctx).on('change', () => { if (!dead && seat.running && speakersOf(ctx).stuck(seat.label)) soundMoved(ctx, seat.label).then(() => { if (!dead && phase !== 'bad') { run++; clicker.stop(); go(phase === 'done' ? 'done' : 'sing'); } }); }), rig.on('frame', f => { if ((f.player ?? 0) === player) view.push(f); }), rig.on('change', (s) => { if (dead || (s && s !== seat)) return; text(name, seat.live ? seat.name : 'Off'); if (seat.problem && phase !== 'bad') { run++; clicker.stop(); go('bad'); } else if (!seat.problem && phase === 'bad' && seat.running) { params.deviceId = seat.deviceId; go('sing'); soundMoved(ctx, seat.label); } else if (phase === 'wake') P.wake(); else if (!seat.live && phase !== 'bad' && phase !== 'wake') { run++; clicker.stop(); go('off'); } }));
  P.off = () => { fill(title, 'It is off'); fill(copy, say('dk-p', 'Somebody switched the microphone off.')); set([big('Switch it on', wake, { cls: 'dk-go' }), out()]); };
  return {
    el, focus, backdrop: 'wall', get phase() { return phase; }, get result() { return R; }, legend: () => ({ back: 'Leave', move: 'Move', ...focus.current?.legend }), enter: () => { rig.hold('check'); text(name, 'Off'); wake(); }, leave: () => { dead = true; run++; clicker.stop(); offs.forEach(f => f?.()); rig.drop('check'); }, back: () => { ctx.sfx('back'); leave(); return true; }, resize: () => view.resize(),
    nav: (d) => { if (d === 'alt3' && ['sing', 'hush', 'leak'].includes(phase)) { focus.items[0].confirm(); return true; } return false; },
    tick: (dt) => {
      view.draw(); level.set(seat.level, seat.peak); if (!seat.running) return; t += dt;
      if (phase === 'sing') { if (seat.voiced) { lo = lo ? Math.min(lo, seat.midi) : seat.midi; hi = Math.max(hi, seat.midi); sum += dt; } css(prog, 'transform', `scaleX(${Math.min(1, sum / 2).toFixed(3)})`); if (sum >= 2) { R.hear = { text: hi - lo > 3 ? `${noteFull(lo)} to ${noteFull(hi)}` : noteFull((lo + hi) / 2), range: [lo, hi] }; ctx.sfx('stamp'); go('hush'); } }
      else if (phase === 'hush') css(prog, 'transform', `scaleX(${Math.min(1, t / BEEPS).toFixed(3)})`);
      else if (phase === 'leak') { css(prog, 'transform', `scaleX(${Math.min(1, t / LEAK).toFixed(3)})`); if (t >= LEAK) { clicker.stop(); const g = gradeBleed(rig.ear?.bleed?.[player]); R.leak = { text: LEAK_SAYS[g], grade: g, warn: g !== 'good' }; ctx.sfx('stamp'); go('done'); } }
    },
  };
}
export { rangeSays };
