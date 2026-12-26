import { h, fill, text, css, toggle } from '../core/dom.js';
import { DRUM_LANES, SNARE, HAT, TOM, CRASH, FLOOR, KICK, drumHex } from '../../drums/lanes.js';
import { rigOf } from './rig.js';
import { CamView } from './view.js';
import { Watch } from './checks.js';
import { SWAY } from './words.js';
import { HandsFree } from './handsfree.js';
import { freeSpot, SIGN } from './spot.js';
import { keyCard, CARD } from './keycard.js';
/** The player who drums in a play request, or -1. */
export const drumSeat = (rq) => !rq ? -1 : rq.players?.length ? rq.players.findIndex(p => (p.track || p.part || rq.track) === 'drums') : rq.track === 'drums' ? 0 : -1;
/** The drummer of this request plays on the keyboard: chosen in the line-up, or because there is no camera module at all. Then the camera is none of our business. */
export const drumsByKeys = (app, seat = drumSeat(app.request)) => seat >= 0 && (!app.drums?.eyes || app.request.players?.[seat]?.kind === 'keys');
/** A line-up of several people as freeSpot wants it, or null. */
const stageOf = (ctx) => { const rq = ctx.app.request, B = ctx.bandHud?.state; if (rq?.mode !== 'band' || !rq.players?.length) return null; const necks = rq.players.filter(p => (p.track || p.part) !== 'vocals'); return { aspect: innerWidth / innerHeight, rem: innerHeight / ctx.rem, plan: B?.on && B.place || null, necks: necks.length, singers: rq.players.length - necks.length, seat: necks.findIndex(p => (p.track || p.part) === 'drums') }; };
/** Where the kit may steer. Results and the pause menu only after a song with a drummer in it. */
const STEER_ON = new Set(['instrument', 'drums', 'drumcam', 'soundcheck', 'drumpad', 'drumband', 'results', 'pause']), AFTER_SONG = new Set(['results', 'pause']), ON_STAGE = new Set(['loading', 'play', 'pause']), KEYS = [HAT, SNARE, TOM, KICK, FLOOR, CRASH], WAKE = 1500, SAY_AGAIN = 4000, CARD_FOR = 10000, CARD_AGAIN = 2500;
/**
 * mountDrumHud(ctx) → { el, rig, hands, watch, cost, layout(), cameraOff(), dispose() }
 * Call once from createUI, after hud, legend and input are on ctx. From then on it looks after itself, from app and router events only:
 *   - the sign that hangs whenever the camera is on, on every screen
 *   - in a song with a drummer: the small mirror, "where did you go?", and the pause when nobody comes back
 *   - for a drummer on the keyboard none of that, but a card with the keys at the start of the song and while it is paused
 *   - steering drum screens, results and the pause menu with the air kit
 * It does nothing at all while no camera is running.
 */
export function mountDrumHud(ctx) {
  const { app, S } = ctx, rig = rigOf(ctx), offs = [], card = keyCard(), sub = (o, type, f) => { const off = o?.on?.(type, f); if (off) offs.push(off); };
  const signText = h('b'), signHint = h('span'), rise = h('i.dk-rise'), sign = h('div.dk-sign', { hidden: true, role: 'status' }, rise, h('i.dk-dot'), signText, signHint), keys = h('div.dk-keys', { hidden: true }), strip = h('div.dk-strip'), inset = h('div.dk-inset', { hidden: true }), el = h('div.dk-hud', null, inset, card.el, keys, sign);
  let view = null, seat = -1, inSong = false, armed = true, said = '', saidAt = 0, awake = false, screen = '', room = true, signAt = null; let spotKey = '', found = null, noted = '', watching = false, byKeys = false, cardTill = 0; const watch = new Watch(), cost = { n: 0, sum: 0, max: 0, over3: 0 }; ctx.root.append(el);

  // ---------- hands free
  const dialog = () => !!ctx.root.querySelector(':scope > .modal:not([hidden])'), song = () => app.state === 'playing' || app.state === 'loading';
  const may = () => { const s = ctx.router.cur, id = ctx.router.id; return !!s && rig.running && !song() && STEER_ON.has(id) && s.handsFree !== false && (!AFTER_SONG.has(id) || drumSeat(app.request) >= 0); };
  const hands = new HandsFree({
    nav: (dir) => { if (may()) { ctx.input.send(dir, { source: 'drums' }); drawKeys(); } },
    change: () => { if (hands.awake !== awake) { awake = hands.awake; ctx.sfx(awake ? 'open' : 'toggle'); ctx.router.cur?.onSteer?.(awake); } drawSign(); drawKeys(); },
  });
  hands.onUp = () => !dialog() && !!ctx.router.cur?.handsUp?.();
  const K = Object.fromEntries(KEYS.map(l => { const act = h('b.nowrap'), e = h('div.dk-key', null, h('i', { class: l === KICK ? 'bar' : l === HAT || l === CRASH ? 'cym' : '' }), h('span.dk-kn', null, DRUM_LANES[l].name), act); keys.append(e); return [l, { e, act }]; }));
  const paint = () => { for (const l of KEYS) K[l].e.style.setProperty('--c', drumHex(l, S.get('colorblind'))); };
  function drawKeys() {
    const on = hands.awake && may(), l = ctx.legend?.labels || {}, words = { [HAT]: l.back, [KICK]: l.confirm, [SNARE]: l.alt1, [TOM]: l.alt2, [CRASH]: 'Up', [FLOOR]: 'Down' };
    keys.hidden = !on; toggle(ctx.root, 'dk-steering', on); if (on) for (const k of KEYS) { K[k].e.hidden = !words[k]; text(K[k].act, words[k] || ''); }
  }
  function drawSign() {
    const playing = song(); sign.hidden = !rig.live || (playing && !inset.hidden); if (sign.hidden) return; toggle(sign, 'song', playing); const at = playing && seat >= 0 ? signAt : null; Object.assign(sign.style, at ? { left: at.x.toFixed(2) + 'rem', top: at.y.toFixed(2) + 'rem', right: 'auto', transform: 'none' } : { left: '', top: '', right: '', transform: '' }); text(signText, rig.phase === 'on' ? 'Camera on' : rig.phase === 'asking' ? 'Chrome is asking' : rig.problem ? 'Waiting for the camera' : 'Camera starting');
    text(signHint, !hands.on || !may() || performance.now() - rig.person > 1500 ? '' : hands.awake ? 'Hands up again: back to drumming' : hands.why === 'drumming' ? 'That was drumming, so I stopped listening. Both hands up to steer' : (!dialog() && ctx.router.cur?.upHint) || 'Both hands up: steer with the kit'); css(rise, 'transform', `scaleX(${hands.rise.toFixed(2)})`);
  }
  /** Whenever the screen, the camera or the state of the app has changed. */
  const sync = () => { const m = may(); if (m !== hands.on) hands.allow(m, performance.now()); drawSign(); drawKeys(); };
  sub(ctx.ui, 'screen', (id) => { const m = may(); hands.allow(m, performance.now(), { keep: hands.awake && id !== screen && m }); screen = id; stage(); sync(); });
  const beat = setInterval(() => { if (!rig.running) return; sync(); hands.tick(performance.now()); }, 40);

  // ---------- during a song
  /** The search takes a few milliseconds, so it is done while the song loads and only again when something has moved. */
  const spots = (many) => { const k = byKeys + JSON.stringify(many); if (k !== spotKey) { spotKey = k; found = many ? [freeSpot(many, byKeys ? CARD : undefined), freeSpot(many, SIGN)] : [null, null]; } return found; };
  const place = () => {
    const many = stageOf(ctx), [spot, bare] = spots(many); signAt = bare; room = !many || !!spot; if (!view && !byKeys) return; const box = byKeys ? card.el : inset, put = (w, h, o) => { Object.assign(box.style, { width: w + 'rem', height: h.toFixed(2) + 'rem', fontSize: (w / 19).toFixed(3) + 'rem', ...o }); if (view) { view.names = w >= 24; view.resize(); } }; if (byKeys) drawCard(); else inset.hidden = !room || !ON_STAGE.has(ctx.router.id);
    if (spot) { put(spot.w, spot.h, { top: spot.y + 'rem', left: spot.x + 'rem', right: 'auto' }); return drawSign(); } if (!room && !byKeys) return drawSign();
    if (!many && !byKeys && ctx.router.id !== 'pause' && app.sessions?.length === 1 && app.request?.mode !== 'battle') { const w = Math.max(24, Math.min(46, innerWidth / ctx.rem / 2 - 12.5)); return put(w, Math.min(w * .64, 29.6), { top: '5.6rem', left: 'auto', right: '1.4rem' }); }      // alone: as big as the room beside the neck allows, because the picture is the only kit there is
    const wide = innerWidth / innerHeight > 1.9, w = wide ? 25.5 : app.sessions?.length > 1 ? 17 : 19, left = app.request?.mode === 'battle';   // in a battle the right side belongs to the rival
    put(w, w * 9 / 16, { top: (left ? 7.2 : S.get('showFps') ? 4.2 : 1.2) + 'rem', left: left ? '1.7rem' : 'auto', right: left ? 'auto' : '1.4rem' });
  };
  /** The keys: at the start of a song, for a moment after a pause, and during one. A band that fills the screen leaves room for them only in the pause. */
  const drawCard = () => { const st = app.state, on = byKeys && ON_STAGE.has(ctx.router.id) && (st === 'paused' || (room && st === 'playing' && performance.now() < cardTill)); if (on === card.on) return; card.on = on; clearTimeout(card.timer); if (on) { card.draw(app.input?.drumKeys, S); card.el.hidden = false; card.el.classList.remove('out'); } else if (st === 'playing') { card.el.classList.add('out'); card.timer = setTimeout(() => { card.el.hidden = true; }, 700); } else card.el.hidden = true; };
  const mirror = (on) => {
    on = on && S.get('drumInset') !== false; if (on && !view) { view = new CamView(rig, { small: true, follow: true }); fill(inset, view.el, strip, h('div.dk-live', null, h('i.dk-dot'), 'Camera on')); inset.hidden = false; view.mount(); place(); } else if (!on && view) { view.dispose(); view = null; inset.textContent = ''; inset.hidden = true; } drawSign();
  };
  /** Settings or the camera screen may open on top of a paused song and borrow the picture. */
  const stage = () => { if (byKeys) drawCard(); if (!view) return; place(); const on = room && ON_STAGE.has(ctx.router.id); inset.hidden = !on; if (on && !view.el.contains(rig.video)) view.mount(); };
  const note = (t, bad, quiet) => { noted = t; text(strip, t); toggle(strip, 'on', !!t); toggle(strip, 'quiet', !!quiet); toggle(inset, 'bad', !!bad); }, sway = () => { const t = SWAY[rig.sway]?.strip || ''; if (t !== noted) note(t, false, true); }, shout = (key, m) => { const now = performance.now(); if (said === key && now - saidAt < SAY_AGAIN) return; said = key; saidAt = now; (ctx.bandHud?.state?.on ? ctx.bandHud : ctx.hud)?.callouts?.say({ rank: 4, dur: 1.6, key: 'camera', ...m }); };
  const begin = () => { inSong = true; armed = true; rig.hold('song'); rig.ensure({ player: seat }); };
  const follow = (st) => {
    seat = drumSeat(app.request); const was = byKeys; byKeys = st !== 'menu' && drumsByKeys(app, seat); if (byKeys) { if (st === 'loading' || !was) cardTill = 0; if (st === 'playing') cardTill = Math.max(cardTill || performance.now() + CARD_FOR, performance.now() + CARD_AGAIN); place(); }
    drawCard(); if (seat < 0 || st === 'menu' || byKeys) { if (inSong) { inSong = false; rig.drop('song'); } mirror(false); note(''); return; }
    if (st === 'loading' || (st === 'playing' && !inSong)) begin(); if (st === 'playing') { if (!rig.shut) rig.ensure({ player: seat }); watch.reset(performance.now() + WAKE); said = ''; } mirror(st === 'playing' || st === 'paused'); if (st !== 'playing') { note(''); if (st === 'paused') sway(); }
  };
  /** One pause per disappearance. "Carry on" with nobody in the picture means carry on: the next pause waits until the player has been seen again. */
  /** In a band every notice says who. */
  const who = () => app.request?.players?.length > 1 ? app.request.players[seat]?.name || 'The drummer' : 'You';
  const stopBand = (why) => { if (!armed || app.state !== 'playing' || app.request?.mode === 'live') return; armed = false; app.pause(); ctx.toast(why, 'warn'); };
  const guard = (now) => {
    if (rig.running !== watching) { watching = rig.running; if (watching) watch.reset(now + WAKE); }   // pictures have only just begun: nobody can have left them yet
    if (rig.shut) return note('Camera off'); if (rig.problem && !rig.running) { note(rig.problem.title, true); if (now > watch.at + 1500) stopBand(`${rig.problem.title}. ${rig.problem.text[0]}`); return; } if (!rig.running) return note(rig.phase === 'asking' ? 'Chrome asks: press Allow' : 'Waking the camera'); if (now < watch.at) return note('');
    const w = watch.tick(now); if (w.state === 'here') { if (now - rig.person < 400) armed = true; said = ''; sway(); return; }
    if (w.state === 'gone') { note('Where did you go?', true); shout('gone', { big: who() === 'You' ? 'Where did you go?' : `Where is ${who().replace(/^The/, 'the')}?`, small: 'Step back into the picture', cls: 'quiet' }); if (w.leave) stopBand(who() + ' walked off, so the band stopped. Step back in and carry on.'); }
    else if (w.state === 'frozen') { note('No picture', true); shout('frozen', { big: 'No picture', small: 'The camera stopped sending', cls: 'red' }); if (w.leave) stopBand('The camera went away, so the band stopped.'); }
    else { said ||= w.state; if (w.state === 'hand') note(w.who === 'both' ? 'Hands out of the picture' : `Where is your ${w.who} hand?`, true); else note(rig.kick === 'knee' ? 'No foot: your knee kicks' : 'Your foot left the picture', rig.kick !== 'knee'); }
  };

  sub(app, 'state', (st) => { follow(st); sync(); }); sub(app, 'session', () => { seat = drumSeat(app.request); place(); requestAnimationFrame(() => place()); });   // once more when the band HUD has put up its boxes
  sub(rig, 'frame', (f) => { const now = performance.now(); hands.frame(f, now); if (seat >= 0 && !byKeys && app.state === 'playing') watch.frame(f, now, { kick: S.get('drumKick'), lefty: S.get('drumLefty') }); });
  sub(rig, 'hit', (e) => { if (e.source !== 'keys' || e.lane === KICK) hands.hit(e, performance.now()); }); sub(rig, 'change', sync);
  sub(app, 'frame', () => { if (byKeys) { if (card.on) drawCard(); return; } if (seat >= 0 && app.state === 'playing') rig.pedal(); if (!view) { if (seat >= 0 && app.state === 'playing') guard(performance.now()); return; } const t0 = performance.now(); if (app.state === 'playing') guard(t0); view.draw(t0); const ms = performance.now() - t0; cost.n++; cost.sum += ms; if (ms > cost.max) cost.max = ms; if (ms > 3) cost.over3++; });
  sub(S, 'change', ({ key }) => { if (key === 'drumInset' && seat >= 0 && !byKeys) mirror(app.state === 'playing' || app.state === 'paused'); else if (key === 'showFps') place(); else if (key === 'colorblind') { paint(); card.paint(S); } });
  const bye = () => rig.close(); addEventListener('resize', place); addEventListener('pagehide', bye); offs.push(() => { removeEventListener('resize', place); removeEventListener('pagehide', bye); }); paint(); sync();
  return ctx.drumHud = { el, rig, hands, watch, cost, card, layout: place, cameraOff: () => rig.close(true), get view() { return view; }, dispose() { clearInterval(beat); offs.forEach(f => f()); clearTimeout(card.timer); view?.dispose(); rig.close(); el.remove(); } };
}

/** Rows for the pause menu of a song with a drummer in it, in the shape of its other items. Put them after "The crowd". `dk-pz` makes a long list close up (drums.css). */
export function drumPauseRows(ctx) {
  const { app, S } = ctx, rig = rigOf(ctx); if (drumSeat(app.request) < 0) return []; const vol = h('b'), cam = h('b'), row = (name, val, o) => ({ el: h('div.opt.dk-pz', null, h('span.grow', null, name), val), ...o }), now = () => !rig.live ? 2 : S.get('drumInset') ? 0 : 1;
  const draw = (k = now()) => { text(vol, Math.round(S.get('drumSound') * 100) + '%'); text(cam, ['on, with picture', 'on, no picture', 'off'][k]); }, louder = (d) => { const v = +Math.max(0, Math.min(1, S.get('drumSound') + d)).toFixed(2); if (v === S.get('drumSound')) return ctx.sfx('deny'); S.set('drumSound', v); rig.taste(); draw(); };
  /** With your picture, without it, or off altogether. Off by hand stays off until the player or the next song switches it on. */
  const eye = (d) => { const k = (now() + d + 3) % 3; ctx.sfx(k === 2 ? 'tear' : 'toggle'); if (k === 2) rig.close(true); else { S.set('drumInset', k === 0); if (!rig.live) rig.open({}).then(() => draw()); } draw(k); }; draw();
  const rows = [row('Your drums', vol, { confirm: () => louder(.05), alt1: () => louder(-.05), alt2: () => louder(.05), legend: { confirm: 'More', alt1: 'Less', alt2: 'More' } })];
  if (!drumsByKeys(app)) rows.push(row('Camera and kick', cam, { confirm: () => ctx.go('drumcam', { done: () => ctx.router.back() }), alt1: () => eye(-1), alt2: () => eye(1), legend: { confirm: 'Open', alt1: 'Previous', alt2: 'Next' } }));
  return rows;
}
