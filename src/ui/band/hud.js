import { h, fill, text, css, toggle, replay } from '../core/dom.js';
import { num, time, pct } from '../core/fmt.js';
import { icf } from '../screens/common.js';
import { Score, Stars, Tube } from '../hud/gauges.js';
import { Callouts, CountIn } from '../hud/callouts.js';
import { DRUM_HINT } from '../drums/words.js';
import { neckLayout, place, wants } from './place.js';
import { micsOf } from './mics.js';
import { castOf } from './cast.js';
import { speakersOf } from './speakers.js';
import { SingMix } from './mix.js';
import { lines } from './parts.js';
import { mark } from './icons.js';
import { seed } from './options.js';
import { guideSays, PART_NAME } from './words.js';
/** Does the band HUD draw this song? Bands, karaoke, and one person rehearsing a line. */
export const isBand = (rq) => !!rq && (rq.mode === 'band' || rq.mode === 'karaoke' || (rq.mode === 'practice' && (rq.players?.[0]?.part === 'vocals' || rq.track === 'vocals')));
export { castOf };

/** Multiplier with the climb to the next step under it. The same numbers as hud/gauges.js Mult, in the size of a stamp. */
class Plate {
  constructor() { this.n = h('b.sten'); this.bar = h('u'); this.el = h('div.bh-m', null, this.n, h('i', null, this.bar)); this.v = 0; this.k = -1; }
  set(st, s) { const step = Math.max(1, 10 + (s.tuning?.streakStep || 0)), cap = st.combo >= st.multCap, k = cap ? 1 : Math.round(st.streak % step / step * 10) / 10; if (st.mult !== this.v) { text(this.n, st.mult + 'x'); if (this.v) { this.el.classList.remove('up', 'down'); replay(this.el, st.mult > this.v ? 'up' : 'down'); } this.v = st.mult; } if (k !== this.k) { this.k = k; css(this.bar, 'transform', `scaleX(${k})`); } toggle(this.el, 'villainy', st.starActive); toggle(this.el, 'cap', cap); }
}
/** One person. kind: 'card' over a highway, 'voice' along the bottom of a karaoke stage, 'tag' beside the lane's own badge. */
class Person {
  constructor(r, s, kind, powers) {
    this.r = r; this.s = s; this.kind = kind; this.powers = powers; this.plate = new Plate(); this.sub = h('span.nowrap'); this.pock = h('span.bh-pw'); this.d1 = h('b.nowrap'); this.d2 = h('span.nowrap'); this.fall = h('div.bh-down', null, mark('skull'), kind === 'tag' ? null : h('div.grow', null, this.d1, this.d2)); this.ids = ''; this.streak = -1;
    this.el = h('div.hb.bh', { class: 'bh-' + kind, style: `--pc:${r.hex};--pt:${r.ink}` }, kind === 'tag' ? null : [h('div.bh-n.sten', null, r.n), h('div.bh-t', null, h('b.nowrap', null, r.name), h('div.bh-s', null, this.sub, this.pock))], this.plate.el, this.fall);
  }
  update(t, band) {
    const st = this.s.state, i = this.r.i; this.plate.set(st, this.s); if (st.streak !== this.streak) { this.streak = st.streak; const n = st.streak; text(this.sub, n < 2 ? '' : this.r.voice ? `${n} lines in a row` : n >= 10 ? `${num(n)} in a row` : ''); }
    if (this.kind !== 'tag' && !this.r.voice) { const k = st.powers.map(p => p?.id || '').join(); if (k !== this.ids) { this.ids = k; fill(this.pock, st.powers.filter(Boolean).map(p => { const x = this.powers[p.id]; return x ? h('i', { style: `--c:${x.color}` }, icf(x.icon, 'bolt')) : null; })); } }
    const b = band?.state, down = !!b?.down?.[i], away = band?.seats?.[i]?.status === 'away'; if (down !== this.down || away !== this.away) { this.down = down; this.away = away; toggle(this.el, 'down', down); toggle(this.el, 'away', away); if (down) replay(this.fall, 'hit'); this.left = null; } if (down && this.kind !== 'tag') { const back = Math.max(0, Math.ceil((band.seats?.[i]?.backAt ?? 0) - t)), can = (b.revives?.[i] ?? 0) > 0; if (back !== this.left) { this.left = back; text(this.d1, `${this.r.name} is down`); text(this.d2, `${can ? 'Going Rogue gets them up, or ' : 'Back '}in ${back}`); } } else if (away && this.left !== -1) { this.left = -1; text(this.d1, this.r.name); text(this.d2, 'Out for a moment'); }
    toggle(this.el, 'low', !down && !away && (b?.markers?.[i] ?? st.rock) < .28 && !this.s.noFail);
  }
}
/** The crowd as one strip: everybody is a numbered flag on it, the wedge below is the band. */
class Crowd {
  constructor(cast) { this.flags = cast.map(r => h('b.bh-f', { style: `--pc:${r.hex};--pt:${r.ink}` }, r.n)); this.wedge = h('i.bh-w'); this.word = h('span.sten'); this.el = h('div.hb.bh-crowd', null, h('div.bh-flags', null, cast.length > 1 ? this.flags : null), h('div.bh-bar', null, h('i.r'), h('i.g'), this.wedge), this.word); this.x = this.flags.map(() => -1); this.t = 0; this.w = 20; this.say = ''; }
  set(rock, zone, marks, down, dt, noFail) {
    if ((this.t += dt) < .09) return; this.t = 0; const W = this.w - 1.9, L = marks.map((v, i) => [Math.max(0, Math.min(1, v)) * W, i]).sort((a, b) => a[0] - b[0]); for (let k = 1; k < L.length; k++) L[k][0] = Math.max(L[k][0], L[k - 1][0] + 2.05); if (L.length && L.at(-1)[0] > W) { L.at(-1)[0] = W; for (let k = L.length - 2; k >= 0; k--) L[k][0] = Math.min(L[k][0], L[k + 1][0] - 2.05); }
    for (const [x, i] of L) { const v = Math.round(x * 10) / 10; if (v !== this.x[i]) { this.x[i] = v; css(this.flags[i], 'transform', `translateX(${v}rem)`); } toggle(this.flags[i], 'dead', !!down?.[i]); } const v = Math.round(rock * 200) / 200; if (v !== this.v) { this.v = v; css(this.wedge, 'transform', `translateX(${(v * (this.w - .1)).toFixed(2)}rem)`); }
    const s = noFail ? 'They stay whatever you do' : zone === 'red' ? 'Losing them' : zone === 'green' ? 'They love it' : 'The crowd'; if (s !== this.say) { this.say = s; text(this.word, s); toggle(this.el, 'low', zone === 'red' && !noFail); }
    toggle(this.el, 'hid', L.length > 1 && L[0][0] < s.length * .92 + 1); // a flag stands where the words are
  }
}

/**
 * mountBandHud(ctx) → { el, rig, cost, state, callouts, layout(), dispose() }
 * Once, from createUI, after hud, router and legend are on ctx (a plugin's `mount`). It looks after itself from app and router events:
 *   - in a band, in karaoke and while a line is rehearsed it draws the whole HUD, and the normal one stays empty. Every other mode is left alone
 *   - the sign that hangs whenever a microphone is on, on every screen
 *   - microphones for the singers of a song: open while it loads, closed when it is over; a pause that says whose microphone or guitar has gone, and going on by itself when it is back
 */
export function mountBandHud(ctx) {
  seed(ctx.S); const { app, S } = ctx, rig = micsOf(ctx), offs = [], sub = (o, type, f) => { const off = o?.on?.(type, f); if (off) offs.push(off); }, call = new Callouts(), count = new CountIn(), cost = { n: 0, sum: 0, max: 0 }, mix = new SingMix(ctx, rig);
  const signText = h('b'), sign = h('div.bd-sign', { hidden: true, role: 'status', title: 'Click to switch it off' }, h('i.dk-dot'), signText), live = h('span.bh-live', { hidden: true }, h('i.dk-dot'), h('b')), hud = h('div.hud.bd-hud', { hidden: true }), el = h('div.bd-hudroot', null, hud, sign); ctx.root.append(el); sign.addEventListener('click', () => { ctx.sfx('tear'); rig.mute(); });
  const X = { on: false, rq: null, cast: [], people: [], band: null, sessions: [], place: null, crowd: null, tube: null, loop: null }; let gate = null, from = 0, was = 0, chart = null, uniT = 0, uniI = 0, lastT = 0, offS = [], told = 0, L = {};

  // ---------- the boxes
  const score = new Score(), stars = new Stars(), shareBar = h('div.bh-share'), song = h('div.bh-song.nowrap'), fillBar = h('i'), left = h('span'), scoreBox = h('div.hb.bh-score', null, song, h('div.bh-dig', null, score.el), stars.el, shareBar, h('div.bh-prog', null, fillBar), h('div.bh-line', null, live, h('span.grow'), left)), uni = h('div.bh-uni', { hidden: true }), callBox = h('div.hb.hcallbox.bh-call', null, call.el, h('div.hcountbox.bh-count', null, count.el), uni), meters = h('div.hb.bh-meters');
  const put = (box, b) => { if (!box) return; box.style.display = b ? '' : 'none'; if (b) Object.assign(box.style, { left: b.x.toFixed(2) + 'rem', top: b.y.toFixed(2) + 'rem', width: b.w.toFixed(2) + 'rem', height: b.h.toFixed(2) + 'rem' }); };
  const layout = () => {
    if (!X.on) return; const C = X.cast, V = C.filter(r => r.voice), N = C.filter(r => !r.voice), rem = innerHeight / ctx.rem, P = X.place = place({ aspect: innerWidth / innerHeight, rem, necks: N.length, singers: V.length, ...wants(app, { necks: N.length, singers: V.length, chart }), words: S.get('vocalWords') !== false, tilt: S.get('highwayTilt') ?? .5, curve: S.get('highwayCurve') ?? .25, textSize: S.get('vocalTextSize') ?? 1 }); X.at = neckLayout(app);
    X.people.forEach(p => { const i = (p.r.voice ? V : N).indexOf(p.r); put(p.el, (p.r.voice ? P.voices : P.cards)[i]); }); put(scoreBox, P.score); put(meters, P.crowd); put(callBox, P.call); for (const [b, k] of [[scoreBox, P.score], [meters, P.crowd]]) { b.dataset.side = k?.side || 0; toggle(b, 'slim', !!k && k.w < 17); } toggle(scoreBox, 'low', !!P.score && P.score.h < 12.5); if (X.crowd) { X.crowd.w = P.crowd?.w || 20; X.crowd.x.fill(-1); X.crowd.v = -1; }
  };

  // ---------- what gets shouted
  const say = (m) => { if (X.on) call.say(m); }, one = (i) => X.cast.find(r => r.i === i), who = (i) => one(i)?.name || 'Somebody', power = (id) => ctx.powers[id]?.name || id;
  const listen = () => {
    const many = X.cast.length > 1, on = (o, k, f) => { const off = o.on?.(k, e => f(e || {})); if (off) offS.push(off); }; X.sessions.forEach((s, i) => {
      const r = one(i); if (!r || !s) return; const lead = many ? `${r.name}: ` : '';
      on(s, 'streak', e => { if (e.n >= (r.voice ? 8 : 100)) say({ big: many ? r.name : num(e.n), small: r.voice ? `${e.n} lines in a row` : `${num(e.n)} in a row`, cls: 'brass', rank: 2, key: 'streak' }); }); on(s, 'streakLost', e => { if (e.n >= (r.voice ? 8 : 100)) say({ big: `${lead}${num(e.n)}, gone`, cls: 'quiet', face: 'mark', key: 'streak', dur: 1 }); });
      on(s, 'loot', e => { if (!e.melted && !many) say({ big: power(e.power), small: 'Banked', icon: ctx.powers[e.power]?.icon, cls: 'brass', key: 'loot' }); }); on(s, 'powerOn', e => say({ big: lead + power(e.power), icon: ctx.powers[e.power]?.icon, cls: 'brass', rank: 2, key: 'power' })); on(s, 'drop', e => { if (i === 0) say({ big: 'Drop', small: 'Everything pays more', cls: 'red loud', face: 'disp', rank: 5, key: 'drop', dur: 1.5 }); });
      on(s, 'freestyle', e => { if (!e.on && e.points > 0) say({ big: 'Nobody asked', small: `${lead}+${num(e.points)}`, cls: 'brass', rank: 1, key: 'free' }); }); on(s, 'gamble', e => say(e.won ? { big: `${lead}it paid`, small: `+${num(e.points || 0)}`, cls: 'brass', rank: 3 } : { big: `${lead}nothing`, small: 'The house says thanks', cls: 'red', rank: 3 })); on(s, 'fc', () => { if (!X.band) say({ big: 'Every single one', cls: 'brass loud', face: 'disp', rank: 8, dur: 2.4 }); });
      if (!X.band) { on(s, 'starReady', () => say({ big: 'Ready to go Rogue', small: told++ < 3 ? hint(true) : '', cls: 'venom', rank: 3, key: 'star', dur: 1.7 })); on(s, 'starOn', () => say({ big: 'Rogue', small: 'Everything pays double', cls: 'venom loud', face: 'disp', rank: 4, key: 'star', dur: 1.3 })); on(s, 'rock', e => { if (e.zone === 'red' && !s.noFail) say({ big: 'You are losing them', cls: 'red', rank: 2, key: 'rock' }); }); on(s, 'fail', () => say({ big: 'Booed off', cls: 'red loud', face: 'disp', rank: 9, hold: true })); }
    });
    const B = X.band; if (!B) return; const E = {
      down: e => say({ big: `${who(e.player)} is down`, small: e.revives ? 'Going Rogue or any power gets them up' : 'Nobody is coming', cls: 'red loud', rank: 7, dur: 2.4, key: 'down' }), revived: e => say({ big: `${who(e.player)} is back`, small: e.how === 'time' ? 'Walked back on alone' : e.by >= 0 ? `${who(e.by)} did that. ${e.left ? `${e.left} rescue left` : 'That was the last rescue'}` : '', cls: 'brass', rank: 7, key: 'down', dur: 1.8 }),
      starReady: () => say({ big: 'Ready to go Rogue', small: told++ < 3 ? hint(true) : 'Anybody can fire it', cls: 'venom', rank: 3, key: 'star', dur: 1.7 }), starOn: e => say({ big: 'Rogue', small: many ? `${who(e.by)} opened it. Double for everybody` : 'Everything pays double', cls: 'venom loud', face: 'disp', rank: 5, key: 'star', dur: 1.5 }), unison: e => say({ big: 'Together', small: `Not one of you missed. +${num(e.points)}`, cls: 'brass loud', face: 'disp', rank: 6, key: 'uni', dur: 1.9 }),
      harmony: e => say({ big: 'Harmony', small: `Two tunes at once. +${num(e.points)}`, cls: 'brass', rank: 3, key: 'harm' }), lockedIn: e => { if (e.on) say({ big: 'Locked in', small: 'Together you earn 10% more', cls: 'brass', rank: 2, key: 'lock' }); }, carry: e => say({ big: `${who(e.player)} carries this`, small: `${pct(e.share)} of everything`, cls: 'brass', face: 'mark', rank: 1, key: 'carry' }),
      joined: e => { X.stale = true; say({ big: e.back ? `${who(e.player)} is back` : `${e.name || who(e.player)} walks on`, small: PART_NAME[e.part] || '', cls: 'brass', rank: 4, key: 'join' }); }, left: e => { X.at = null; say({ big: `${who(e.player)} steps out`, small: 'The rest of you carry on', cls: 'quiet', rank: 4, key: 'join' }); }, fail: () => say({ big: many ? 'All of you, out' : 'Booed off', cls: 'red loud', face: 'disp', rank: 9, hold: true }),
    }; for (const k in E) on(B, k, E[k]);
  };
  const hint = (long) => { const C = X.cast, v = C.every(r => r.voice), d = C.every(r => r.part === 'drums'), shout = S.get('vocalShout') !== false; if (v) return shout ? (long ? 'Shout it out in a gap' : 'Shout!') : long ? 'Press the star button' : 'Star button!'; if (d) return long ? DRUM_HINT.starLong : DRUM_HINT.star; if (C.some(r => r.voice)) return long ? 'Tilt, press star, or shout' : 'Anybody, go!'; return S.get('tiltActivates') ? (long ? 'Tip the neck up, or press the star button' : 'Tilt up!') : 'Star button!'; };

  // ---------- a song begins
  const attach = ({ sessions, battle, request: rq }) => {
    offS.splice(0).forEach(f => f?.()); X.on = isBand(rq); toggle(ctx.hud.el, 'bd-out', X.on); if (!X.on) { hud.hidden = true; X.people = []; X.band = null; return false; }
    Object.assign(X, { rq, sessions: [...sessions], band: rq.mode === 'band' && battle?.state?.markers ? battle : null, stale: false }); chart = app.chart; call.clear(); count.set(0); from = 0; gate = rq.practice ? rq.practice.start : 0; uniI = 0; score.v = -1; build(); return true;
  };
  /** Cards, flags and shares for everybody who is on stage now. Again whenever somebody walks on. */
  const build = () => {
    const rq = X.rq; X.stale = false; X.cast = castOf(rq, app.profile?.v?.name || 'You', X.band?.seats); if (X.band) X.sessions = [...X.band.sessions]; offS.splice(0).forEach(f => f?.()); const solo = !X.cast.some(r => !r.voice); uni.hidden = true; shareKey = ''; L.uni = undefined;
    X.people = X.cast.filter(r => X.sessions[r.i]).map(r => new Person(r, X.sessions[r.i], r.voice ? solo ? 'voice' : 'tag' : 'card', ctx.powers)); X.tube = new Tube(() => hint(false)); const alone = X.cast.length === 1; X.loop = null;
    if (rq.practice) { const p = rq.practice, words = lines(chart).filter(l => l.t < p.end - .1 && l.end > p.start + .1).map(l => l.text).filter(Boolean).join(' / '); X.loop = { rate: h('b'), last: h('span'), best: 0 }; X.crowd = null; fill(meters, h('div.bh-loop', null, h('div.nowrap.mark', null, words || 'Over and over'), h('div.row', null, X.loop.rate, X.loop.last))); text(X.loop.last, 'Red pauses. It goes round until you leave.'); } else { X.crowd = new Crowd(X.cast); fill(meters, X.crowd.el, X.tube.el); }
    fill(shareBar, alone ? null : X.cast.map(r => h('i', { style: `--pc:${r.hex};--pt:${r.ink}` }, h('b', null, r.n)))); shareBar.hidden = alone; toggle(scoreBox, 'alone', alone); fill(hud, X.people.map(p => p.el), scoreBox, meters, callBox); hud.dataset.kind = solo ? 'voices' : 'band'; listen(); layout(); mix.start(X.cast.filter(r => r.voice).map(r => r.p.seat ?? r.i), rq.players?.find(p => p.part === 'vocals')?.key || 0);
  };
  const begin = ({ meta, chart: c }) => { if (!X.on) return; chart = c || app.chart; text(song, X.rq.mode === 'practice' ? 'Rehearsing' : meta?.title || ''); layout(); };
  let shareKey = '';
  /** Somebody walked on: their card, and for a singer their microphone, which nobody has opened for this song yet. */
  const walkOn = () => { const was = new Set(X.cast.map(r => r.i)); build(); for (const r of X.cast) if (!was.has(r.i)) armed.add(r.i); const V = X.cast.filter(r => r.voice); if (V.some(r => !was.has(r.i))) { held = true; rig.hold('song'); rig.cast(V.map(r => ({ ...r.p, seat: r.p.seat ?? r.i }))).catch(() => { }); } };
  const update = (show) => {
    if (X.stale) walkOn();
    if (neckLayout(app) !== X.at) layout();   // the necks moved: another window, another tilt, or a drum neck that has just measured itself in its first frame
    const t0 = performance.now(), t = show.songTime, dt = show.dt, B = X.band?.state, s0 = X.sessions[0]?.state; if (!s0) return; for (const p of X.people) p.update(t, X.band); const st = B || s0; score.set(Math.round(st.score), dt); stars.set(st.stars, st.starProgress); X.tube?.set(st);
    X.crowd?.set(st.rock, st.zone, B ? X.cast.map(r => B.markers[r.i] ?? .5) : [st.rock], B?.down, dt, X.sessions.every(s => s?.noFail)); if (X.loop) { const r = pct(X.rq.practice.rate || 1); text(X.loop.rate, r === '100%' ? 'As recorded' : `${r} speed`); }
    if (B && X.cast.length > 1) { const n = X.cast.length, q = X.cast.map(r => Math.max(.02, Math.round((B.score > 400 ? B.share[r.i] || 0 : 1 / n) * 40) / 40)), k = q.join(); if (k !== shareKey) { shareKey = k; q.forEach((v, i) => { const e = shareBar.children[i]; e.style.flexGrow = v; toggle(e, 'thin', v < .11); }); } }
    const D = chart?.duration || 0, pr = X.rq.practice, k = Math.round(Math.max(0, Math.min(1, pr ? (t - pr.start) / (pr.end - pr.start) : t / (D || 1))) * 500) / 500; if (k !== L.k) { L.k = k; css(fillBar, 'transform', `scaleX(${k})`); } const s = Math.max(0, Math.ceil(D - Math.max(0, t))); if (s !== L.s) { L.s = s; text(left, pr ? '' : `${time(s)} left`); }
    if (gate !== null) count.set(gate - t < 0 ? (gate = null, 0) : (gate - t) / (from ? .5 : 1)); call.tick(dt); if (B && (uniT += dt) > .12) { uniT = 0; unison(t); } lastT = t; mix.update(dt); const ms = performance.now() - t0; cost.n++; cost.sum += ms; if (ms > cost.max) cost.max = ms;
  };
  /** A Villainy phrase everybody has a share in: who has done theirs so far. */
  const unison = (t) => {
    const P = chart?.phrases || [], B = X.band; if (!B?.didPhrase || X.cast.length < 2) return; while (uniI < P.length && P[uniI].end + .5 < t) uniI++; const w = P[uniI], near = w && t > w.t - .9 && !call.cur; let key = ''; if (near) { const st = X.cast.map(r => { const x = B.seats[r.i]; return !x || x.ai ? undefined : B.didPhrase(x, uniI, w); }), in_ = st.filter(v => v !== undefined).length; if (in_ > 1) key = st.map(v => v === undefined ? '-' : v === null ? '0' : v ? '1' : 'x').join(''); }
    if (key === L.uni) return; L.uni = key; uni.hidden = !key; if (key) fill(uni, h('span.sten', null, key.includes('x') ? 'Not this time' : 'All of you, now'), h('div', null, X.cast.map((r, i) => key[i] === '-' ? null : h('b', { class: { 0: '', 1: 'ok', x: 'bad' }[key[i]], style: `--pc:${r.hex};--pt:${r.ink}` }, r.n))));
  };

  // ---------- the sign
  const drawSign = () => { const n = rig.open_.length, song = app.state === 'playing' && X.on, p = rig.problem; sign.hidden = !rig.live || song; toggle(live, 'off', !rig.live); live.hidden = !(song && X.cast.some(r => r.voice)); text(live.lastChild, rig.live ? p?.live ? 'Mic sends nothing' : (rig.running ? n > 1 ? `${n} mics on` : 'Mic on' : 'Mic starting') : 'Mic off'); if (!sign.hidden) text(signText, rig.open_.some(s => s.phase === 'asking') ? 'Chrome is asking' : p && p.id === 'lost' ? 'Waiting for the microphone' : !rig.running ? 'Microphone starting' : n > 1 ? `${n} microphones on` : 'Microphone on'); };

  // ---------- whose cable was that
  const gone = new Map(), byUs = { paused: false }; let armed = new Set(), held = false;
  const lose = (i, what) => { if (gone.has(i) || app.state !== 'playing' || !armed.has(i)) return; gone.set(i, what); armed.delete(i); X.band?.lost?.(i); byUs.paused = true; if (app.state === 'playing') app.pause(); ctx.toast(what, 'warn'); };
  const found = (i, what) => { armed.add(i); if (!gone.delete(i)) return; const x = X.band; if (x?.seats?.[i]?.status === 'away') x.back(i); else x?.found?.(i); if (gone.size) return; if (byUs.paused && app.state === 'paused' && ctx.router.id === 'pause' && !ctx.root.querySelector(':scope > .modal:not([hidden])')) { ctx.toast(what, 'good'); app.resume(); } byUs.paused = false; };
  /** Somebody pressed "carry on" while a microphone or guitar is still missing: the others play, the empty place does not count. */
  const carryOn = () => { for (const i of gone.keys()) if (X.band?.leave) { X.band.found(i); if (X.band.humans > 1) X.band.leave(i); } };
  /** In a song nobody is asked: when Windows moves the sound into a singer's microphone, it goes back to where it was. */
  const soundBack = async () => { if (!X.on || !['playing', 'paused'].includes(app.state)) return; const sp = speakersOf(ctx), r = X.cast.find(r => r.voice && sp.stuck(rig.seat(r.p.seat ?? r.i).label || r.p.label)), to = r && sp.able && sp.others(rig.seat(r.p.seat ?? r.i).label || r.p.label)[0]; if (to && await sp.use(to.label)) ctx.toast(`Windows moved the sound into the microphone. It is back on the ${to.name}.`, 'good'); };
  const micWatch = () => { if (!X.on || rig.shut) return; for (const r of X.cast) { if (!r.voice || !X.sessions[r.i]) continue; const s = rig.seat(r.p.seat ?? r.i), bad = s.problem && !s.problem.live; if (bad) { if (app.state === 'playing') lose(r.i, s.problem.id === 'absent' ? `${X.cast.length > 1 ? `${r.name}'s` : 'Your'} ${s.problem.name} is not plugged in. Plug it in and it goes on by itself.` : `${X.cast.length > 1 ? `${r.name}'s microphone` : 'Your microphone'}${s.problem.title.startsWith('The microphone') ? s.problem.title.slice(14) : ': ' + s.problem.title.replace(/^./, c => c.toLowerCase())}. ${s.problem.text[0]}`); } else if (s.running) found(r.i, X.cast.length > 1 ? `${r.name} can be heard again.` : 'There you are.'); } };
  const neck = (d) => X.cast.find(r => !r.voice && r.part !== 'drums' && r.p.device && (r.p.device === d?.id || r.p.device === d?.key)) || null;
  sub(app.input, 'lost', ({ device }) => { const r = X.on && neck(device); if (r) lose(r.i, `${r.name}'s guitar dropped out. Press any fret to wake it up.`); }); sub(app.input, 'device', ({ type, device }) => { const r = X.on && type !== 'lost' && type !== 'mapped' && neck(device); if (r) found(r.i, `${r.name}'s guitar is back.`); });

  // ---------- events
  const hud0 = ctx.hud, attach0 = hud0.attach, say0 = hud0.callouts.say.bind(hud0.callouts); hud0.attach = (s) => { if (attach(s)) attach0({ sessions: [], battle: null, rival: null, request: s.request }); else attach0(s); }; hud0.callouts.say = (m) => X.on ? call.say(m) : say0(m); offs.push(() => { hud0.attach = attach0; hud0.callouts.say = say0; });
  const onState = (st) => {
    const rq = app.request; if (st === 'loading' && isBand(rq)) { gone.clear(); armed = new Set(rq.players?.map((_, i) => i) || [0]); byUs.paused = false; const V = castOf(rq).filter(r => r.voice); if (V.length) { held = true; rig.hold('song'); rig.cast(rq.players?.length ? rq.players : [{ seat: 0, part: 'vocals', label: rig.want }]).then(ok => { if (ok.some(v => v === false) && app.state === 'playing') micWatch(); }, () => { }); } }
    if (st === 'playing' && X.on) { hud.hidden = false; toggle(hud, 'paused', false); if (was) { from = 1; gate = was; was = 0; } if (gone.size) carryOn(); micWatch(); } else if (st === 'paused') { toggle(hud, 'paused', true); was = lastT || .001; } else { hud.hidden = true; was = 0; call.clear(); if (st !== 'loading') { if (X.on) mix.stop(); X.on = false; toggle(hud0.el, 'bd-out', false); offS.splice(0).forEach(f => f?.()); if (held) { held = false; rig.drop('song'); } } }
    drawSign();
  };
  sub(app, 'state', onState); sub(app, 'song', begin); sub(app, 'frame', (show) => { if (X.on && (app.state === 'playing' || app.state === 'paused')) update(show); }); sub(app, 'practice', ({ pass }) => { if (!X.loop || !pass) return; const p = Math.round(pass.percent); fill(X.loop.last, h('span', null, `Last time ${p}%`), X.loop.best ? h('span.dim', null, `best ${Math.max(p, X.loop.best)}%`) : null); X.loop.best = Math.max(X.loop.best, p); say({ big: p >= 97 ? 'That was it' : `${p}%`, small: p >= 97 ? 'Faster, then' : '', cls: p >= 80 ? 'brass' : 'quiet', key: 'pass', rank: 3, dur: 1.4 }); });
  // a better microphone in the middle of a song: said, not asked. The pause list has the switch
  let shown = ''; sub(rig, 'mics', () => { if (!X.on || app.state !== 'playing') return; const r = X.cast.find(r => r.voice && rig.offer(r.p.seat ?? r.i)), b = r && rig.offer(r.p.seat ?? r.i); if (b && shown !== b.label) { shown = b.label; ctx.toast(`The ${b.name} is here. Pause, and you can switch to it.`, 'info'); } });
  sub(rig, 'change', () => { drawSign(); micWatch(); }); sub(ctx.ui, 'screen', drawSign); sub(S, 'change', ({ key }) => { if (['vocalWords', 'vocalTextSize', 'highwayTilt', 'uiScale'].includes(key)) layout(); else if (key === 'stemsLimitGB' && S.get(key) !== limit) { limit = S.get(key); app.stems?.setLimit?.(limit * 1e9)?.catch?.(() => { }); } }); let limit = S.get('stemsLimitGB');
  const bye = () => rig.close(); addEventListener('resize', layout); addEventListener('pagehide', bye); offs.push(() => { removeEventListener('resize', layout); removeEventListener('pagehide', bye); }); drawSign();
  offs.push(speakersOf(ctx).on('change', soundBack)); speakersOf(ctx).look();
  return ctx.bandHud = { el, rig, cost, state: X, callouts: call, layout, dispose() { offs.forEach(f => f?.()); offS.forEach(f => f?.()); rig.close(); el.remove(); } };
}

/** Rows for the pause menu of a band or a singer, in the shape of its other items. */
export function bandPauseRows(ctx) {
  const { app, S } = ctx, rq = app.request; if (!isBand(rq)) return []; const rig = micsOf(ctx), cast = castOf(rq, app.profile?.v?.name || 'You', ctx.bandHud?.state.band?.seats), whom = (i) => cast.find(r => r.i === i)?.name || 'Somebody', sing = cast.some(r => r.voice), rows = [], row = (name, val, o) => { const b = h('b'), draw = () => text(b, val()); draw(); return { el: h('div.opt.bd-pz', null, h('span.grow', null, name), b), ...o(draw) }; };
  if (sing) {
    for (const r of cast) { const n = r.p.seat ?? r.i, b = r.voice && rig.offer(n); if (b) { const x = row(`Switch to the ${b.name}`, () => rig.offer(n) ? (cast.length > 1 ? r.name : 'better') : 'done', draw => ({ confirm: async () => { if (!rig.offer(n)) return ctx.sfx('deny'); rig.choose(b.label); if (await rig.open(n, { deviceId: b.deviceId, label: b.label })) { r.p.device = b.deviceId; r.p.label = b.label; rig.used(b.label); ctx.sfx('confirm'); } else ctx.sfx('deny'); draw(); }, legend: { confirm: 'Switch' } })); rows.push(x); } }
    rows.push(row('Original singer', () => guideSays(S.get('vocalGuide')), draw => { const f = (d) => { const v = S.get('vocalGuide'), n = +Math.max(0, Math.min(1, v + d * .1)).toFixed(2); if (n === v) return ctx.sfx('deny'); S.set('vocalGuide', n); ctx.sfx('slider'); draw(); }; return { confirm: () => f(1), alt1: () => f(-1), alt2: () => f(1), legend: { confirm: 'More', alt1: 'Less', alt2: 'More' } }; }));
    rows.push(row('Words', () => S.get('vocalWords') ? 'on' : 'off', draw => ({ confirm: () => { S.set('vocalWords', !S.get('vocalWords')); ctx.sfx('toggle'); draw(); }, legend: { confirm: 'Switch' } }))); rows.push(row(cast.filter(r => r.voice).length > 1 ? 'Microphones' : 'Microphone', () => rig.live ? 'on' : 'off', draw => ({ confirm: async () => { if (rig.live) { ctx.sfx('tear'); rig.mute(); } else { ctx.sfx('toggle'); rig.hold('song'); await rig.cast(cast.map(r => ({ ...r.p, seat: r.p.seat ?? r.i }))); } draw(); }, legend: { confirm: 'Switch' } })));
  }
  const b = ctx.bandHud?.state.band; if (b?.leave && cast.length > 1) rows.push({ el: h('div.opt.bd-pz', null, h('span.grow', null, 'Somebody leaves, or comes back')), legend: { confirm: 'Who?' }, confirm: async () => { ctx.sfx('open'); const L = cast.filter(r => b.seats[r.i] && !b.seats[r.i].ai), i = await ctx.ask({ title: 'Who?', options: [...L.map(r => ({ label: r.name, value: r.i, note: b.seats[r.i].status === 'away' ? 'comes back' : 'leaves' })), { label: 'Nobody', value: null }], cancel: null }); if (i === null || i === undefined) return; if (b.seats[i].status === 'away') { b.back(i); ctx.toast(`${whom(i)} is back in, from the next bar.`, 'good'); } else if (b.humans < 2) ctx.toast('Somebody has to stay.', 'warn'); else { b.leave(i); ctx.toast(`${whom(i)} is out. What they played still counts.`, 'good'); } } });
  return rows;
}
