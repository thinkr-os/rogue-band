import { h, fill, text, toggle, css, replay } from '../core/dom.js';
import { guitarArt, guitarFollower } from '../art/guitar.js';
import { ic, songMeta } from './common.js';
const G = 1, R = 2, Y = 4, B = 8, O = 16, NAME = ['green', 'red', 'yellow', 'blue', 'orange'];
const frets = (m) => { const l = NAME.filter((_, i) => m >> i & 1); return l.length ? l.join(' and ') : 'nothing'; };
/** kind: strum (hold `want`, strum) · hopo (strum `want`, then fret `then` without strumming) · hold (strum and keep holding) · wobble · star · power · roll */
const ALL = [
  { name: 'Hit a note', text: 'Notes run down the highway towards five rings. Hold the fret of the same colour, then strum when the note lands on its ring.', tasks: [{ want: G }, { want: R }, { want: Y }, { want: G }], done: 'That is most of the job.' },
  { name: 'Chords and open strums', text: 'Two notes side by side: hold both frets, strum once. A bar across the whole highway is an open strum: let go of everything and strum.', tasks: [{ want: G | R }, { want: R | Y }, { want: 0 }, { want: G | Y }], done: 'Fingers: accounted for.' },
  { name: 'Long notes', text: 'A note with a tail wants to be held. Strum it, keep the fret down until the tail ends, and wobble the whammy bar to fill the Rogue meter.', tasks: [{ want: G, kind: 'hold' }, { want: Y, kind: 'hold' }, { want: R, kind: 'wobble' }], done: 'Beautiful. Slightly seasick.' },
  { name: 'Hammer-ons', text: 'A note with a white heart needs no strum if you hit the one before it. Strum the first, then just put the next finger down in time.', tasks: [{ want: G, then: R, kind: 'hopo' }, { want: R, then: Y, kind: 'hopo' }, { want: Y, then: G, kind: 'hopo' }], done: 'Half the work, twice the noise.' },
  { name: 'Rogue', text: 'Play every glowing note of a phrase and the green tube fills. Once it is half full, raise the neck of the guitar or press the star button and you go Rogue: double points and an adoring crowd.', tasks: [{ kind: 'star' }, { kind: 'star' }], done: 'They loved it. They were not given a choice.' },
  { dungeon: true, name: 'On tour: claws', text: 'On a Rogue Tour your notes hurt whoever stands at the end of the highway, and they hit back with red claws. Play a clawed note and the blow goes to them. Miss it and it costs Morale. No Morale, no band.', tasks: [{ want: G, claw: 1 }, { want: Y, claw: 1 }, { want: G | R, claw: 1, say: 'A heavy one. Hold green and red, and be on time' }], done: 'Returned to sender.' },
  { dungeon: true, name: 'On tour: doors', text: 'Doors, wares and deals come down the highway as gems, two or three side by side. Hold the fret of the one you want and strum. The others vanish, and choosing never costs a combo.', tasks: [{ want: G | Y | O, kind: 'door' }, { want: R | B, kind: 'door' }], done: 'After you.' },
  { name: 'Shredding and powers', text: 'Barbed-wire notes: hold the fret and strum as fast as you can. Runs of notes with an icon drop powers into your pockets. Fire them with the power button or a quick slam of the whammy. In a fight an attack comes with a shield chord on the neck: hit it to block, hit it perfectly and it goes back.', tasks: [{ want: G, kind: 'roll' }, { kind: 'power' }], done: 'You are ready. The city is not.' },
];
/** Claws and doors only exist in the dungeon (?dungeon). `n` is the number a lesson is saved under, so it never moves. */
const LESSONS = ALL.map((l, n) => ({ ...l, n })).filter(l => !l.dungeon || new URLSearchParams(location.search).has('dungeon'));
const ASK = { star: 'star', power: 'power', wobble: 'whammy' };
export function howto(ctx) {
  const { S, app } = ctx, done = new Set(S.get('lessonsDone') === true ? LESSONS.map((_, i) => i) : [].concat(S.get('lessonsDone') || []).map(n => LESSONS.findIndex(l => l.n === n)).filter(i => i >= 0)); let L = -1, T = 0, t = 0, st = {}, pause = 0, holdLane = -1, holdAt = 0, mask = 0, whammy = 0, art = null, follow = null;
  const main = h('div.ht-main'), steps = h('ol.ht-steps'), focus = ctx.focus(), el = h('div', null, h('header.head', null, h('h1.misreg', null, 'How to Play'), h('div.sub', null, 'Short lessons with the guitar in your hands.')), h('div.ht-w', null, main, h('div.ht-side', null, h('div.paper', { style: '--rot:.7deg' }, steps))));
  const save = () => S.set('lessonsDone', done.size === LESSONS.length ? true : [...done].map(i => LESSONS[i].n));
  const items = LESSONS.map((l, i) => ({ el: h('li.opt', null, h('span.n', null, i + 1), h('span', null, l.name), done.has(i) ? ic('check') : null), confirm: () => begin(i), focus: () => intro(i), legend: { confirm: 'Start' } })); const demo = () => app.library?.songs?.find(s => s.kind === 'demo') || null;
  const last = { el: h('li.opt', null, h('span.n', null, ''), h('span', null, 'Try it on a real song')), confirm: () => { const s = demo(); if (s) ctx.play({ songId: s.id, difficulty: 'beginner', mode: 'tutorial' }); else ctx.go('library', { mode: 'quickplay' }); }, focus: () => fill(main, h('div.ht-n.sten', null, 'Graduation'), h('div.ht-t.disp.misreg', null, 'A real song'), h('p.ht-p', null, demo() ? `"${demo().title}" on Beginner. Nobody can throw you off, and nothing is written down.` : 'Pick something slow from the crates and start on Beginner.')), legend: { confirm: 'Play' } };
  const intro = (i) => { const l = LESSONS[i]; fill(main, h('div.ht-n.sten', null, `Lesson ${i + 1} of ${LESSONS.length}`), h('div.ht-t.disp.misreg', null, l.name), h('p.ht-p', null, l.text), h('div.ht-stage', null, guitarArt().el)); };
  let caps, pips, say, bar, stage;
  const task = () => LESSONS[L].tasks[T];
  const begin = (i) => { L = i; T = 0; ctx.sfx('open'); art = guitarArt(); follow = guitarFollower(art, -1); caps = h('div.ht-want'); pips = h('div.ht-pips'); say = h('div.ht-say.mark'); bar = h('i'); stage = h('div.ht-task', null, h('div.ht-drop', null, caps), pips, h('div.meter.ht-bar', null, bar), say); const l = LESSONS[i]; fill(main, h('div.ht-n.sten', null, `Lesson ${i + 1} of ${LESSONS.length}`), h('div.ht-t.disp.misreg', null, l.name), h('p.ht-p', null, l.text), h('div.ht-stage', null, art.el, stage)); [...steps.children].forEach((e, k) => toggle(e, 'on', k === i)); focus.current?.el.classList.remove('is-focus'); setup(); ctx.relegend(); };
  const setup = () => {
    const k = task(), venom = k.kind === 'star'; st = {}; const m = k.want ?? 0, none = k.kind === 'star' || k.kind === 'power'; toggle(caps, 'open', k.want === 0); fill(caps, k.want === 0 ? h('i') : NAME.map((n, i) => { const on = !none && ((m | (k.then || 0)) >> i & 1); return h('i', { class: `${on ? 'on' : ''} ${k.kind === 'door' ? 'door' : k.claw ? 'claw' : ''}`, style: `--c:var(--${n[0]})` }, on ? h('b', { class: k.then && k.then >> i & 1 ? 'late' : '' }, k.kind === 'door' ? ic('door') : null) : null); }));
    css(caps, 'visibility', none ? 'hidden' : ''); toggle(bar.parentNode, 'ht-venom', venom); css(bar.parentNode, 'visibility', ['hold', 'wobble', 'roll', 'star'].includes(k.kind) ? '' : 'hidden'); css(bar, '--v', venom ? 1 : 0); fill(pips, LESSONS[L].tasks.map((_, i) => h('i', { class: i < T ? 'on' : '' })));
    text(say, { hold: `Strum ${frets(m)} and keep holding`, wobble: 'Strum, hold, and work the whammy', hopo: `Strum ${frets(m)}, then press ${frets(k.then)}. No second strum.`, star: 'The tube is full. Raise the neck, or press star.', power: 'Half Time is in your pocket. Fire it.', roll: 'Hold green. Strum like you owe money.', door: `${frets(m)}? Hold the one you want, then strum`.replace(/^./, c => c.toUpperCase()).replace(/ and /g, ' or ') }[k.kind] || k.say || (k.want === 0 ? 'Fingers off. Strum.' : `Hold ${frets(m)}, then strum`));
    art.ask(ASK[k.kind] || (k.want === 0 ? 'strumDown' : k.kind === 'roll' ? 'strumDown' : NAME[Math.log2(m & -m)]));
  };
  const good = () => { if (pause) return; ctx.sfx(task().kind === 'star' ? 'starOn' : task().kind === 'power' ? 'loot' : 'stamp'); pips.children[T].classList.add('on'); replay(caps, 'hit'); art.ask(null); const end = T === LESSONS[L].tasks.length - 1; text(say, end ? LESSONS[L].done : ['Good.', 'Again.', 'There.', 'Louder.'][T % 4]); pause = end ? 1.7 : .55; };
  const advance = () => { pause = 0; if (++T < LESSONS[L].tasks.length) return setup(); done.add(L); save(); const next = L + 1; if (next < LESSONS.length) begin(next); else toList(); };
  const nope = (s) => { text(say, s); replay(say, 'shake'); st = {}; css(bar, '--v', 0); };
  const toList = (at) => { L = -1; art = null; items.forEach((it, i) => { if (done.has(i) && !it.el.querySelector('.ic')) it.el.append(ic('check')); }); [...steps.children].forEach(e => toggle(e, 'on', false)); focus.set([...items, last], at ?? (done.size === LESSONS.length ? LESSONS.length : LESSONS.findIndex((_, i) => !done.has(i)))); ctx.relegend(); };
  const strum = () => {
    const k = task(), m = mask; if (k.kind === 'star' || k.kind === 'power') return; if (k.kind === 'roll') { if (m !== k.want) return nope('Keep green down while you strum.'); st.n = (st.n || 0) + 1; st.last = t; css(bar, '--v', Math.min(1, st.n / 16).toFixed(3)); if (st.n >= 16) good(); return; }
    if (k.kind === 'door') return m & k.want && !(m & (m - 1)) ? good() : nope(m ? 'One door. Hold one of those frets, then strum.' : 'Hold the fret of a door first.');
    if (k.kind === 'hopo' && st.first) return nope('No strum on the second one. Just the finger.'); if (m !== (k.want ?? 0)) return nope(m ? `That was ${frets(m)}. I want ${frets(k.want)}.` : `Hold ${frets(k.want)} first, then strum.`);
    if (k.kind === 'hopo') { st.first = t; text(say, `Now ${frets(k.then)}.`); } else if (k.kind === 'hold' || k.kind === 'wobble') { st.held = 0; st.on = true; text(say, k.kind === 'wobble' ? 'Now wobble it.' : 'Hold it...'); } else good();
  };
  fill(steps, [...items, last].map(i => i.el)); toList(done.size ? undefined : 0);
  return {
    el, focus, backdrop: 'wall', legend: () => L < 0 ? { back: 'Back', move: 'Lessons', ...focus.current?.legend } : { confirm: 'Hold: next lesson', back: 'Hold: leave', move: 'This is practice, nothing is selected' }, back: () => { if (L < 0) return false; ctx.sfx('back'); toList(L); return true; },
    nav: (d, info) => L >= 0 && !(d === 'back' && info?.source === 'mouse'), key: (e) => { if (L < 0 || e.key !== 'Escape') return false; ctx.sfx('back'); toList(L); return true; },
    raw: (e) => {
      if (L < 0) return; follow?.(e); if (e.type === 'fret') { mask = e.mask; const only = mask === G ? 0 : mask === R ? 1 : -1; if (only !== holdLane) { holdLane = only; holdAt = t; } [...caps.children].forEach((c, i) => toggle(c, 'held', task().want !== 0 && !!(mask >> i & 1))); }
      if (pause) return; const k = task();
      if (e.type === 'strum') { holdAt = t; const at = ++st.s || (st.s = 1); setTimeout(() => { if (L >= 0 && !pause && st.s === at) strum(); }, 45); }
      else if (e.type === 'fret' && k.kind === 'hopo' && st.first) { if (mask === k.then || (e.down && mask & k.then && mask < k.then * 2)) good(); }
      else if (e.type === 'fret' && !e.down && st.on && !(mask & k.want)) nope('You let go too soon. Hold it to the end of the tail.');
      else if (e.type === 'whammy') { if (Math.abs(e.value - (st.w ?? 0)) > .35) { st.w = e.value; st.wob = (st.wob || 0) + 1; } if (k.kind === 'power' && e.value > .8 && whammy < .3) good(); whammy = e.value; }
      else if (k.kind === 'star' && (e.type === 'star' || (e.type === 'tilt' && e.active))) good(); else if (k.kind === 'power' && e.type === 'power') good();
    },
    tick: (dt) => {
      t += dt; if (L < 0) return; if (pause && (pause -= dt) <= 0) advance(); if (L < 0) return; const k = task();
      if (!pause && st.on) { st.held += dt; const wob = k.kind === 'wobble'; css(bar, '--v', Math.min(1, wob ? (st.wob || 0) / 6 : st.held / 1.4).toFixed(3)); if (wob ? st.wob >= 6 : st.held >= 1.4) { st.on = false; good(); } }
      if (!pause && st.first && t - st.first > 1.6) nope('Too slow. Strum the first one again.'); if (!pause && k.kind === 'roll' && st.n && t - st.last > .7) { st.n = 0; css(bar, '--v', 0); text(say, 'Do not stop. Again.'); }
      // Same two holds as in the mapping lesson: the frets are busy being practised on.
      const want = k.want ?? -1, busy = pause || st.on || st.n; if (holdLane >= 0 && !busy && t - holdAt > (want === (1 << holdLane) ? 2.6 : 1.3)) { holdAt = t + 9; if (holdLane === 0) { ctx.sfx('open'); if (L + 1 < LESSONS.length) begin(L + 1); else toList(LESSONS.length); } else { ctx.sfx('back'); toList(L); } }
    },
  };
}
