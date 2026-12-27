import { h, text, toggle, fill } from '../core/dom.js';
import { BOARD, highwayLayout } from '../../render/highway/layout.js';
import { seatNames, songMeta } from '../screens/common.js';
import { mult } from '../core/fmt.js';
import { fitSize } from '../art/posters.js';
import { PlayerHud } from './players.js';
import { Rope, RivalCard, DuelCard, CoopCard } from './versus.js';
import { TitleCard, LoopCard, LiveCard, GoalCard } from './cards.js';
import { Callouts, CountIn } from './callouts.js';
import { Progress } from './progress.js';
import { RaidHud } from './raid.js';
import { DRUM_HINT } from '../drums/words.js';
import { CoachCard } from '../woodshed/index.js';

/**
 * createHud(ctx) → { el, show(on), attach({sessions, battle, rival, request}), song({meta, chart}), update(showState), layout(), paused(on) }
 * Boxes live in the safe zones of the highway layout and are laid out only when a song starts or the window changes. During a song the HUD
 * writes text, transforms and classes, and only when what is on screen would differ.
 */
export function createHud(ctx) {
  const { app, S } = ctx, el = h('div.hud', { hidden: true }), call = new Callouts(), count = new CountIn(), prog = new Progress(), card = new TitleCard(), loop = new LoopCard(), wire = new LiveCard(), goal = new GoalCard(), corner = h('div.hb.hcorner', null, h('b.nowrap'), h('span.nowrap')), fps = h('div.hb.hfps', { hidden: true });
  const coach = new CoachCard(m => say(m)), callBox = h('div.hb.hcallbox', null, call.el), countBox = h('div.hb.hcountbox', null, count.el), P = { players: [], rope: null, rival: null, duel: null, coop: null, battle: null, mode: 'solo', rq: null, names: [] }, cost = { n: 0, sum: 0, max: 0 }; let on = false, from = 0, gate = null, meta = null, chart = null, cardUntil = 0, warned = -99, told = { guard: 0, loot: 0, star: 0, doors: 0, claw: 0, drop: 0, amp: 0, lit: 0, follow: 0, clean: 0, lock: 0 };
  const hint = () => S.get('tiltActivates') ? 'Tilt up!' : 'Star button!';

  /** Seat a box of w × h rem in a zone; it shrinks if the zone is too small. ax, ay: 0 start, .5 centre, 1 end. */
  const seat = (box, z, w, hh, ax, ay) => {
    if (!box) return; if (!z) { box.style.display = 'none'; return; } const W = innerWidth, H = innerHeight, r = ctx.rem, k = Math.min(1, z.w * W / (w * r), z.h * H / (hh * r)), x = z.x * W + (z.w * W - w * r * k) * ax, y = z.y * H + (z.h * H - hh * r * k) * ay;
    Object.assign(box.style, { display: '', left: x.toFixed(1) + 'px', top: y.toFixed(1) + 'px', width: w + 'rem', height: hh + 'rem', transform: k < 1 ? `scale(${k.toFixed(4)})` : '' });
  };
  /** The lyrics strip takes the space below the progress bar; whatever sits over the middle of the neck starts below it. */
  const under = (Z, end) => { if (!end) return Z; const o = { ...Z }; for (const k of ['banner', 'centre', 'rival', 'foes']) if (o[k] && o[k].y < end) { const b = o[k].y + o[k].h; o[k] = { ...o[k], y: end, h: Math.max(.04, b - end) }; } return o; };
  const layout = () => {
    const L = highwayLayout({ aspect: innerWidth / innerHeight, mode: P.mode, tilt: S.get('highwayTilt') ?? .5, raid: !!P.raid }), Z = under(L.zones, ctx.stripEnd), r = ctx.rem, rw = (z) => z ? z.w * innerWidth / r : 0, low = (z, hh) => z && { x: z.x, w: z.w, y: z.y + z.h - hh * r / innerHeight, h: hh * r / innerHeight };
    const left = { x: .012, y: Z.top.y, w: Z.top.x - .03, h: Z.top.h }; seat(corner, left, Math.min(27, rw(left)), 4, 0, 0); seat(callBox, Z.banner || low(Z.centre, 12.5), P.mode === 'duo' ? 27 : 36, P.mode === 'duo' ? 12.5 : 15, .5, .5); seat(countBox, Z.banner || low(Z.centre, 12.5), P.mode === 'duo' ? 27 : 36, P.mode === 'duo' ? 12.5 : 15, .5, .5); seat(fps, { ...left, x: 1 - left.w - .012 }, 14, 3, 1, 0);
    const [a, b] = P.players; if (a?.deck) { const B = L.boards[0], top = .929, far = B.f * B.h / (top - B.horizon), half = B.f * (BOARD.fullW / 2 - .06) / far / B.aspect, z = { x: B.cx - half, w: half * 2, y: top, h: .997 - top }, k = Math.min(1, z.h * innerHeight / (5 * r)), w = rw(z) / k; seat(a.deck.el, z, w, 5, .5, .5); toggle(a.deck.el, 'tight', w < 44); }
    if (P.raid && a) {
      const H = innerHeight, b = L.zones.banner, neck = L.keepOut[0], from = Math.max(Z.top.y + 4.3 * r / H, ctx.stripEnd || 0), end = b ? b.y + b.h : 0, fits = (end - from) * H / r >= 3.5; // the medals of the foes keep their place: with a steep neck or lyrics there is no room above them, and the line moves to the side
      const f = L.zones.foes, sideL = { ...Z.sideLeft, w: Math.min(Z.sideLeft.w, f.x - .004 - Z.sideLeft.x) }, x0 = Math.max(Z.sideRight.x, f.x + f.w + .004), sideR = { ...Z.sideRight, x: x0, w: Z.sideRight.x + Z.sideRight.w - x0 };
      const line = fits ? { x: b.x, w: b.w, y: from, h: 3.7 * r / H } : { ...sideR, y: Math.max(sideR.y, from), h: 3.7 * r / H }; seat(callBox, line, Math.min(36.3, rw(line)), 3.7, .5, 1); seat(countBox, fits ? { ...line, h: end - from } : line, 12, 5.4, .5, 0); seat(prog.el, Z.top, rw(Z.top), 4.4, .5, 0); seat(a.main, Z.hudLeft, 22.9, 22.4, 1, 1); seat(a.kit, Z.hudRight, Math.max(22, Math.min(28, rw(Z.hudRight))), 22.8, 0, 1);
      const below = (z, full) => { const top = full ? Math.max(z.y, from) : line.y + line.h + .006; return { ...z, y: top, h: z.y + z.h - top }; }; seat(a.info, below(sideL, !fits), Math.min(33, rw(sideL)), 25.8, ctx.narrow ? 1 : .2, 0); const corner2 = { ...left, x: 1 - left.w - .012, h: 5.7 * r / H }; seat(goal.el, corner2, Math.min(24, rw(corner2)), 5.7, 1, 0); seat(fps, { ...corner2, y: corner2.y + 5.9 * r / H, h: 3 * r / H }, 14, 3, 1, 0); seat(a.ask, below(sideR), Math.min(36, rw(sideR)), 25.8, 0, 0); seat(card.el, Z.sideLeft, ctx.narrow ? 29 : 38, 16, 0, 0); seat(a.shout.el, { x: .2, w: .6, y: neck[2] + .02, h: L.boards[0].strikeY - neck[2] - .04 }, 52, 13, .5, .5);
    } else if (P.mode === 'solo' && a) {
      seat(prog.el, Z.top, rw(Z.top), 4.4, .5, 0); seat(a.main, Z.hudLeft, 23, 22.4, 1, 1); seat(a.kit, Z.hudRight, Math.max(22, Math.min(27, rw(Z.hudRight))), 11.4, 0, 1); seat(a.bad.el, Z.sideLeft, Math.min(30, rw(Z.sideLeft)), 21, 1, 1); seat(a.good.el, Z.sideRight, Math.min(26, rw(Z.sideRight)), 21, 0, 1);
      seat(card.el, Z.sideLeft, ctx.narrow ? 29 : 38, 16, 0, 0); seat(loop.el, Z.sideLeft, ctx.narrow ? 26 : 30, 15.5, 0, 0); seat(wire.el, Z.sideLeft, ctx.narrow ? 26 : 34, 11, 0, 0); seat(goal.el, Z.sideRight, Math.min(ctx.narrow ? 24 : 30, rw(Z.sideRight)), 13, 0, 0); if (P.train) { seat(coach.top, Z.top, rw(Z.top), 4.4, .5, 0); seat(coach.el, Z.sideLeft, Math.min(ctx.narrow ? 27 : 36, Math.max(24, rw(Z.sideLeft))), 21, ctx.narrow ? 1 : .6, 0); }
    } else if (P.mode === 'battle' && a) {
      const wide = rw(Z.hudLeft) >= 20; seat(P.rope?.el, Z.top, rw(Z.top), 4, .5, 0); seat(prog.el, left, Math.min(27, rw(left)), 4, 0, 0); corner.style.display = 'none';
      seat(a.main, Z.hudLeft, wide ? 23 : 14, 17, 1, 1); toggle(a.main, 'slim', !wide); seat(a.bad.el, Z.sideLeft, Math.max(27, Math.min(30, rw(Z.sideLeft))), 21, 1, 1); seat(P.rival?.el, Z.rival, Math.min(44, rw(Z.rival)), 17.6, .5, 0); seat(card.el, Z.sideLeft, ctx.narrow ? 24 : 38, 14, 0, 0);
    } else if (a) {
      const w = Math.max(14, Math.min(20, rw(Z.sideLeft))); seat(prog.el, Z.top, rw(Z.top), 4.4, .5, 0); const z = (s) => Z['hud' + s] && rw(Z['hud' + s]) >= 11 ? { ...Z['hud' + s], y: Z['side' + s].y, h: Z['hud' + s].y + Z['hud' + s].h - Z['side' + s].y } : { ...Z['side' + s], h: .5 };
      const zl = z('Left'), zr = z('Right'), ww = Math.max(14.5, Math.min(w, rw(zl))); seat(a.main, zl, ww, 31, 0, .5); if (b) seat(b.main, zr, ww, 31, 1, .5);
      const c = { ...Z.centre, h: Z.centre.h - 12.5 * r / innerHeight }; seat(P.duel?.el, c, 24, 17, .5, 0); seat(P.coop?.el, { ...Z.centre }, 23, 29, .5, 0); seat(card.el, Z.centre, 25, 16, .5, 1); if (P.coop) { const k = L.keepOut, at = (o, i, j) => o[i] + (o[j] - o[i]) * (.8 - o[2]) / (1 - o[2]), x0 = at(k[0], 1, 4) + .008, x1 = at(k[1], 0, 3) - .008; seat(callBox, { x: x0, w: x1 - x0, y: .625, h: .17 }, 27, 11, .5, .5); }
    }
    if (P.battle && app.meta) text(corner.firstChild, app.meta.title);
  };

  // ---------- what gets shouted
  const say = (m) => { if (on) call.say(m); }, NAME = (id) => ctx.powers[id]?.name || id, who = (i) => P.players.length > 1 ? P.names[i] + ': ' : '';
  const listen = (p, i) => {
    const s = p.s, two = P.players.length > 1, W = (f) => (e) => f(e || {}), pow = ctx.powersFor(s.track), NAME = (id) => pow[id]?.name || id; const E = {
      streak: (e) => { if (e.n >= 50 && !two) say({ big: e.n, small: 'in a row', cls: e.n >= 100 ? 'red' : '', face: 'disp', rank: 2, key: 'streak' }); },
      streakLost: (e) => { p.lost(); if (e.n >= 50) say({ big: `${who(i)}${e.n}, gone`, cls: 'quiet', face: 'mark', key: 'streak', dur: 1 }); },
      starReady: () => { if (P.coop) return; say({ big: `${who(i)}Ready to go Rogue`, small: told.star++ < 3 ? (s.track === 'drums' ? DRUM_HINT.starLong : S.get('tiltActivates') ? 'Tip the neck up, or press the star button' : 'Press the star button') : '', cls: 'venom', rank: 3, key: 'star', dur: 1.7 }); },
      starOn: () => say({ big: 'Gone Rogue', small: two ? P.names[i] : 'Everything pays double', cls: 'venom loud', face: 'disp', rank: 4, key: 'star', dur: 1.3 }),
      drop: (e) => { if (i === 0) say({ big: 'Drop', small: `Everything pays ${mult(e.mult)}`, cls: 'red loud', face: 'disp', rank: 5, key: 'drop', dur: 1.5 }); },
      loot: (e) => { if (e.melted) say({ big: 'Pockets full', small: `${NAME(e.power)} melted into points`, cls: 'quiet', key: 'loot' }); else say({ big: who(i) + NAME(e.power), small: told.loot++ < 3 ? (s.track === 'drums' ? DRUM_HINT.powerLong : 'Power button, or slam the whammy') : pow[e.power]?.blurb || 'Banked', icon: ctx.powers[e.power]?.icon, cls: 'brass', key: 'loot', dur: 1.3 }); },
      powerOn: (e) => say({ big: who(i) + NAME(e.power), small: e.kind === 'battle' ? 'On its way' : '', icon: ctx.powers[e.power]?.icon, cls: 'brass', rank: 3, key: 'power' }),
      powerDenied: (e) => p.slots?.deny(e.slot),
      gamble: (e) => say(e.won ? { big: 'It paid', small: `+${(e.points || 0).toLocaleString('en-US')}`, cls: 'brass', rank: 3 } : { big: 'Nothing', small: 'The house says thanks', cls: 'red', rank: 3 }),
      sabotage: (e) => say({ big: `${who(i)}${NAME(e.id)}`, small: pow[e.id]?.counter || '', icon: ctx.powers[e.id]?.icon, cls: 'red', rank: 4, key: 'sab', dur: 2.2 }),
      incoming: (e) => { const g = s.state.guard; if (e.guard) say({ big: `${who(i)}Block it!`, small: told.guard++ < 4 ? (s.track === 'drums' ? 'Hit both shield pads. Perfect sends it back' : 'Hit the shield chord. Perfect sends it back') : NAME(e.id), icon: 'shield', cls: 'brass', rank: 5, key: 'sab', dur: 1.6 }); else if (g?.n && !g.up) say({ big: `${who(i)}Block it!`, small: 'Shout!', icon: 'shield', cls: 'brass', rank: 5, key: 'sab', dur: 1.1 }); },
      guardUp: () => say({ big: `${who(i)}Shield up`, icon: 'shield', cls: 'brass', rank: 5, key: 'sab', dur: .8 }),
      guardReady: (e) => say({ big: `${who(i)}Guard ready`, small: e.n > 1 ? 'Two in hand' : told.guard++ < 3 ? 'It stops the next attack' : '', icon: 'shield', cls: 'quiet', key: 'guard', dur: 1 }),
      sabotageBlocked: (e) => say(e.parry ? { big: 'Right back at them', small: NAME(e.id), icon: 'shield', cls: 'brass loud', rank: 5, key: 'sab', dur: 1.4 } : { big: 'Blocked', small: NAME(e.id), icon: 'shield', cls: 'brass', rank: 5, key: 'sab' }),
      sabotageOff: (e) => { if (e.why === 'fixed') say({ big: 'Shaken off', small: NAME(e.id), rank: 3, key: 'sab', dur: .9 }); else if (e.why === 'boom') say({ big: 'Boom', small: 'Streak gone', cls: 'red', rank: 4, key: 'sab' }); },
      rock: (e) => { const n = performance.now() / 1000; if (e.zone === 'red' && !P.battle && !P.raid && !p.noFail && n - warned > 12) { warned = n; say({ big: 'You are losing them', cls: 'red', rank: 2, key: 'rock' }); } },
      perk: (e) => { if (e.text) say({ big: e.text, cls: 'brass', face: 'mark', key: 'perk' }); },
      fail: () => { if (!P.battle && !P.raid) say({ big: 'Booed off', cls: 'red loud', face: 'disp', rank: 9, hold: true }); },
      fc: (e) => say({ big: 'Full combo', small: 'Not one note missed', cls: 'brass loud', face: 'disp', rank: 8, dur: 2.4 }),
      seek: () => { call.clear(); },
    };
    for (const k in E) s.on(k, W(E[k]));
  };
  const listenBattle = (b, rq) => {
    const N = P.names, E = {
      suddenDeath: () => say({ big: 'Sudden death', small: 'Everything pulls twice as hard', cls: 'red loud', face: 'disp', rank: 6, dur: 2 }), taunt: (e) => P.rival?.speak(e.line), bossTell: (e) => say({ big: e.name, small: e.line || 'Brace yourself', cls: 'red', icon: ctx.powers[e.use]?.icon, rank: 5, key: 'sab', dur: Math.max(1.4, e.in || 0) }),
      bossPhase: () => say({ big: 'Now they are angry', cls: 'red', rank: 5, dur: 1.6 }), exposed: (e) => { if (e.on) say({ big: 'Opening', small: e.hint || 'Hit everything', cls: 'brass loud', rank: 6, key: 'open', dur: 2 }); }, ko: (e) => say({ big: 'Knockout', small: `${N[e.winner]} takes it`, cls: e.winner === 0 ? 'brass loud' : 'red loud', face: 'disp', rank: 9, hold: true }),
      sabotageLanded: (e) => { if (e.to === 1 && !e.blocked) say({ big: 'Got them', small: NAME(e.id), icon: ctx.powers[e.id]?.icon, cls: 'brass', rank: 2, key: 'hit', dur: .9 }); }, end: (e) => { if (e.reason === 'ko') return; const w = e.winner; if (w === undefined) return; say({ big: w < 0 ? 'Dead heat' : rq.rival ? (w === 0 ? 'You win' : 'So close') : `${N[w]} wins`, cls: w === 0 || !rq.rival ? 'brass loud' : 'red loud', face: 'disp', rank: 9, hold: true }); },
      turnSoon: (e) => say({ big: e.player === 2 ? 'Both of you' : N[e.player], small: e.player === 2 ? 'Last stretch, everything counts' : 'Get ready', cls: e.player === 1 ? 'brass' : 'red', rank: 5, key: 'turn', dur: 1.8 }), lead: (e) => say({ big: `${N[e.player]} takes the lead`, cls: 'quiet', face: 'mark', key: 'lead', dur: 1 }),
      down: (e) => say({ big: `${N[e.player]} is down`, small: e.revives ? 'Going Rogue or any power gets them up' : 'Nobody is coming', cls: 'red loud', rank: 7, dur: 2.4, key: 'down' }), revived: (e) => say({ big: `${N[e.player]} is back`, small: e.left ? `${e.left} rescue left` : 'That was the last rescue', cls: 'brass', rank: 7, key: 'down' }), lockedIn: (e) => { if (e.on) say({ big: 'Locked in', small: 'Together you earn 10% more', cls: 'brass', rank: 2, key: 'lock' }); },
      starReady: () => { if (P.coop) say({ big: 'Ready to go Rogue', small: 'Either of you can fire it', cls: 'venom', rank: 3, key: 'star' }); }, fail: () => say({ big: 'Both down', cls: 'red loud', face: 'disp', rank: 9, hold: true }),
    }; for (const k in E) b.on?.(k, e => E[k](e || {}));
  };

  const attach = ({ sessions, battle, rival, request: rq }) => {
    const mode = !battle ? 'solo' : rq.mode === 'battle' ? 'battle' : 'duo', live = rq.mode === 'live', pr = rq.practice, human = sessions.filter(s => rq.mode === 'demo' || !rival || (rival.s !== s && rival.session !== s)), names = seatNames(app, rq), coop = rq.mode === 'coop'; call.clear(); count.set(0); for (const p of P.players) p.dispose?.();
    call.raid = !!rq.raid; Object.assign(P, { mode, rq, names, raid: !!rq.raid, battle: battle || null, players: rq.raid ? [new RaidHud(human[0], { powers: ctx.powers, hint, say, hush: () => call.clear(), told })] : human.map(s => new PlayerHud(s, { kind: mode === 'duo' ? 'stack' : mode === 'battle' ? 'battle' : 'solo', name: mode === 'duo' ? names[s.player] : '', powers: ctx.powersFor(s.track), hint: s.track === 'drums' ? () => DRUM_HINT.star : hint, fire: s.track === 'drums' ? () => DRUM_HINT.power : (send) => send ? 'Power button: send it' : 'Power button: use it', coop, noLoot: s.lootOff && !s.state.powers.some(Boolean), noFail: s.noFail })), rope: null, rival: null, duel: null, coop: null });
    if (mode === 'battle') { P.rope = new Rope(names); P.rival = new RivalCard(sessions[1], { id: rq.rival?.id, name: names[1], powers: ctx.powers, human: !rq.rival, app }); } else if (coop) P.coop = new CoopCard(hint); else if (mode === 'duo') P.duel = new DuelCard(names);
    P.practice = pr || null; P.train = rq.mode === 'training'; coach.attach(app.trainer, P.train); goal.reset(); card.el.hidden = true; loop.el.hidden = !pr; prog.left.hidden = !!pr; wire.el.hidden = !live; if (live) wire.attach(app.live);
    fill(el, P.rope?.el, P.rival?.el, P.duel?.el, P.coop?.el, prog.el, corner, P.players.flatMap(p => p.boxes), loop.el, wire.el, goal.el, P.train ? [coach.el, coach.top] : null, card.el, callBox, countBox, fps); el.classList.toggle('raid', P.raid); el.dataset.mode = mode; el.classList.toggle('live', live); el.classList.toggle('train', P.train); el.classList.toggle('demo', rq.mode === 'demo'); P.players.forEach(listen); if (battle) listenBattle(battle, rq); from = 0; gate = 0; layout();
  };
  const song = (s) => {
    meta = s.meta || songMeta(ctx, P.rq?.songId) || {}; chart = s.chart; const rq = P.rq || {}, live = rq.mode === 'live' || P.train, first = P.players[0]?.s.notes?.[0]?.t ?? 2; prog.song(chart, live); text(corner.firstChild, live ? '' : meta.title || ''); text(corner.lastChild, live ? '' : meta.artist || '');
    const M = ctx.modifiersFor(rq.track), mods = (rq.modifiers || []).map(id => M[id]?.name || id), T = rq.context?.title; if (!live && !rq.practice) card.song({ meta, rq, narrow: ctx.narrow, lines: [T, mods.length > 2 ? `${mods.length} contracts` : mods.join(', ')] }); cardUntil = Math.max(1.2, Math.min(4, first - .2)); layout();
  };
  let was = 0, sec = 0, frames = 0;
  const update = (show) => {
    if (!on || !P.players.length) return; const t0 = performance.now(), t = show.songTime, dt = show.dt, b = P.battle; cost.n || (cost.max = 0);
    if (S.get('showFps')) { frames++; if ((sec += dt) >= .5) { const st = app.engine?.stats; fps.hidden = false; text(fps, `${Math.round(st?.fps || frames / sec)} fps${st?.gpuMs ? `  ${st.gpuMs.toFixed(1)} ms` : ''}`); sec = frames = 0; } } else if (!fps.hidden) fps.hidden = true;
    for (const p of P.players) p.update(dt, t, P.mode === 'battle' ? b : null); prog.set(show); card.set(t, cardUntil); toggle(corner, 'hush', !card.off && !card.el.hidden); if (P.raid) toggle(P.players[0].info, 'hush', !card.off && !card.el.hidden); if (gate !== null) { count.set(gate - t < 0 ? (gate = null, 0) : (gate - t) / from0()); } call.tick(dt);
    P.rope?.set(b.state.tug, dt, b.state.suddenDeath); P.rival?.update(dt, t, b); if (P.duel) { P.duel.set(b.state, t); for (const p of P.players) toggle(p.main, 'rest', b.state.turn >= 0 && b.state.turn !== 2 && b.state.turn !== p.s.player); } if (P.coop) { P.coop.set(b.state, dt, P.names); for (const p of P.players) toggle(p.main, 'down', b.state.down[p.s.player]); }
    if (P.rq.goal && P.mode === 'solo' && goal.set(P.rq.goal, P.players[0].s.state.score, t)) say({ big: 'Riff score beaten', small: 'Whatever comes now is extra', cls: 'brass loud', rank: 5, key: 'goal', dur: 1.8 });
    if (P.practice) loop.set(P.practice, app.practice?.lastPass, app.chart); if (P.rq.mode === 'live') wire.set(dt); if (P.train) coach.set(dt);
    const ms = performance.now() - t0; cost.n++; cost.sum += ms; if (ms > cost.max) cost.max = ms;
  };
  // Counting in: whole seconds before the song, half seconds for the short run-up after a pause.
  const from0 = () => from ? .5 : 1;
  return {
    el, layout, attach, song, update, cost, callouts: call, state: P,
    show(v) { on = !!v; el.hidden = !on; if (!on) call.clear(); }, get visible() { return on; },
    paused(v) { toggle(el, 'paused', v); if (v) was = app.show?.songTime || 0; else if (was > 0) { from = 1; gate = was; was = 0; } },
  };
}
