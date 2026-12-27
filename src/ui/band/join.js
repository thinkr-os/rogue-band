import { h, svg, fill, text, toggle, css, replay } from '../core/dom.js';
import { DIFF_NAME, ic } from '../screens/common.js';
import { rigOf } from '../drums/rig.js';
import { CamView } from '../drums/view.js';
import { HandsFree } from '../drums/handsfree.js';
import { LineUp, PLACES, inkHex, inkName, inkText } from './lineup.js';
import { PART_NAME, PART_ICON, JOIN, KIND_ICON, micName, noteFull } from './words.js';
import { micsOf } from './mics.js';
import { VoiceView } from './voice.js';
import { PART_ART } from './art.js';
import { mark } from './icons.js';
import { seed } from './options.js';
import { sumsOf, metaOf, partChips, stateText, thumb, chooseMic, micTrouble, offerBetter, soundMoved, speakersOf, hear as takeApart, isAbort } from './shared.js';
import { gradeBleed, gradeNoise } from './mics.js';
import { isPoor, listeners, standShort } from './gear.js';
import { playable, partState } from './parts.js';
import { wearArt } from '../art/goods.js';
/**
 * "Start a band". Four places. Everybody sits down with what they hold: a strum, a key, both hands in the air, a sung note. From then on every instrument
 * steers its own place, and orange carries on to the next one, so somebody with a guitar can help the singer. Red stands up again.
 * A new microphone is measured on its card while its singer catches their breath, so nobody has to open another screen. Without app.drums nothing here mentions a camera.
 * Every place can also be set by hand, empty or not: a list of parts on its card, and the game looks for the instrument (cast). What is not here yet is waited for.
 * The last line-up waits as pale posters: green once, and everybody whose instrument is here is ready.
 * With app.room there is one list of people for the whole game, and this page edits it: whoever strummed through the menu is sitting here already. While the page is
 * open it does the seating itself, so the room does not listen and one strum is not heard twice.
 */
const MEM = { L: null, song: null, keep: false }, HOLD = .42, AGAIN = .95, COUNT = 3, WHEEL = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ' ', '.', '!', '?', "'", '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
export function band(ctx, params = {}) {
  const { app, S } = ctx, rig = rigOf(ctx), mics = micsOf(ctx), sums = sumsOf(ctx), kit = !!app.drums, sp = speakersOf(ctx); seed(S);
  const R = app.room?.line ? app.room : null, L = MEM.L = R ? R.line : MEM.L || new LineUp({ saved: S.get('bandLineup'), names: S.get('bandNames'), you: app.profile?.v?.name || '', difficulty: S.get('lastDifficulty'), kit });
  /** Has anybody done anything on this page yet? Until then green means "same as last time", also for somebody the room has already seated. */ let acted = MEM.keep; const asks = () => L.ghosts.some(g => !g.want) && (!acted || !L.seated.length), drop = (i) => { const s = L.places[i]; if (R && s?.id) { R.leave(s.id); return s; } return L.leave(i); };
  if (R) { L.kit = kit; L.you = app.profile?.v?.name || ''; L.difficulty = S.get('lastDifficulty') || L.difficulty; if (!kit) L.places.forEach((s, i) => { if (s?.part === 'drums') drop(i); }); } if (!MEM.keep) for (const s of L.seats) s.ready = false; MEM.keep = false; MEM.song = params.id || MEM.song || S.get('bandSong') || null; if (!metaOf(ctx, MEM.song)) MEM.song = null;
  const at = new Map(), offs = []; let last = 'keyboard', mouse = 'free', count = 0, bar, sum = null, deafUntil = 0, going = false, dead = false, measuring = null, opening = false; const soon = new Set(), tried = new Set();
  if (Number.isInteger(params.at)) { mouse = Math.max(0, Math.min(PLACES - 1, params.at)); acted = true; }
  const sat = Array(PLACES).fill(0), edit = Array(PLACES).fill(null);

  // ---------- the four places
  const cards = Array.from({ length: PLACES }, (_, i) => {
    const c = { i, focus: null, rows: [], view: null, voice: null, key: '', pick: false }; c.num = h('b.bd-num.sten', null, i + 1); c.name = h('div.bd-name.sten.nowrap'); c.stamp = h('div.stamp.bd-in', { hidden: true }, 'Ready'); c.pic = h('div.bd-pic'); c.list = h('div.bd-rows'); c.focus = ctx.focus({ scroller: c.list }); c.foot = h('div.bd-foot'); c.el = h('div.bd-card.paper.ink', { 'data-i': i }, h('div.bd-top', null, c.num, c.name), h('div.bd-picbox', null, c.pic, c.foot), c.list, c.stamp);
    const here = () => { mouse = i; }; c.el.addEventListener('pointermove', here); c.el.addEventListener('pointerdown', here); return c;
  });
  const val = () => h('b.bd-val.nowrap'), row = (id, label, v, o) => ({ id, v, el: h('div.opt.bd-row', null, h('span.bd-lab', null, label), v), ...o });
  const turn = (c, key, d) => { if (!L.turn(c.i, key, d)) { ctx.sfx('deny'); return; } ctx.sfx('toggle'); const s = L.places[c.i]; if (key === 'difficulty' && s.part === 'vocals') S.set('vocalDifficulty', s.difficulty); if (key === 'part') c.key = ''; stop(); drawAll(); }, open = (c, on = true) => { c.back = on ? '' : c.pick === 'who' ? 'char' : 'part'; c.pick = on; c.key = ''; if (on) { L.places[c.i].ready = false; stop(); } ctx.sfx(on ? 'open' : 'back'); drawAll(); };
  const FRETS = [0, 5, 4, 3], refret = (c, d) => { const s = L.places[c.i]; s.frets = FRETS[(FRETS.indexOf(s.frets || 0) + d + FRETS.length) % FRETS.length]; s.ready = false; ctx.sfx('toggle'); stop(); drawAll(); };
  const spin = (c, key) => ({ confirm: () => turn(c, key, 1), alt1: () => turn(c, key, -1), alt2: () => turn(c, key, 1), legend: { confirm: 'Next', alt1: 'Previous', alt2: 'Next' } });
  function rowsFor(c, s) {
    const go = { id: 'ready', el: h('div.opt.btn.bd-ready', null, h('span.nowrap')), confirm: () => ready(c.i), legend: { confirm: 'Ready' } }, R = [go]; if (people) R.push(row('char', 'Who', val(), { confirm: () => open(c, 'who'), alt1: () => next(c, -1), alt2: () => next(c, 1), legend: { confirm: 'Choose', alt1: 'Previous', alt2: 'Next' } })); const two = L.parts(c.i).length > 1; R.push(row('part', 'Plays', val(), { confirm: () => open(c), ...(two ? { alt1: () => turn(c, 'part', -1), alt2: () => turn(c, 'part', 1) } : {}), legend: { confirm: 'Change', ...(two ? { alt1: 'Previous', alt2: 'Next' } : {}) } }), row('difficulty', 'Level', val(), spin(c, 'difficulty')));
    if (s.part === 'guitar' || s.part === 'bass') R.push(row('frets', 'Frets', val(), { confirm: () => refret(c, 1), alt1: () => refret(c, -1), alt2: () => refret(c, 1), legend: { confirm: 'Next', alt1: 'Previous', alt2: 'Next' } })); if (!s.char) R.push(row('name', 'Name', val(), { ...spin(c, 'name'), confirm: () => write(c.i), legend: { confirm: 'Write one', alt1: 'Previous', alt2: 'Next' } })); R.push(row('color', 'Colour', val(), spin(c, 'color')), row('noFail', 'Mistakes', val(), { confirm: () => turn(c, 'noFail', 1), alt1: () => turn(c, 'noFail', 1), alt2: () => turn(c, 'noFail', 1), legend: { confirm: 'Switch' } }));
    if (s.kind === 'mic') R.push(row('mic', 'Mic', val(), { confirm: () => leaveFor('miccheck', { player: Math.max(0, slotOf(s)), deviceId: s.device, label: s.label }), alt1: () => swap(c.i), alt2: () => swap(c.i), legend: { confirm: 'Check and time it', alt2: 'Another one' } })); else if (s.kind === 'drums') R.push(row('kit', 'Air kit', val(), { confirm: () => leaveFor(rig.problem ? 'drumcam' : 'soundcheck'), legend: { confirm: 'Soundcheck' } }));
    R.push({ id: 'out', el: h('div.opt.bd-row', null, h('span.bd-lab', null, 'Stand up')), confirm: () => out(c.i), legend: { confirm: 'Leave the place' } }); return R;
  }
  /** The saved characters, when the room has them: whoever sits down says which one they are. */
  const people = R && app.profile?.roster || null, be = (c, id) => { const s = L.places[c.i], p = R.change(s.id, { char: id }); c.pick = false; c.back = ''; c.key = ''; s.ready = false; stop(); ctx.sfx(p ? 'stamp' : 'deny'); drawAll(); return p; };
  const next = (c, d) => { const s = L.places[c.i], l = R.spare(s.id), i = l.findIndex(x => x.id === s.char); if (l.length < (s.char ? 2 : 1)) { ctx.sfx('deny'); return; } be(c, l[(i + d + l.length + (i < 0 && d < 0 ? 1 : 0)) % l.length].id); };
  function whoFor(c, s) {
    const P = R.spare(s.id).map(x => people.one(x.id)).map(p => ({ id: 'c-' + p.id, note: p.name + p.level + p.base, el: h('div.opt.bd-row.bd-pick.bd-who', null, h('span.bd-face', null, svg(wearArt(p.base, p.wear))), h('b.nowrap', null, p.name), h('span.bd-note.nowrap', null, `Level ${p.level}`)), confirm: () => be(c, p.id), legend: { confirm: `I am ${p.name}` } }));
    P.push({ id: 'c-new', note: '', el: h('div.opt.bd-row.bd-pick', null, mark('plus'), h('b', null, 'New character')), confirm: () => { const r = people.create(); if (!r.ok) { ctx.sfx('deny'); return ctx.toast(r.text, 'warn'); } if (be(c, r.character.id)) leaveFor('person', { id: r.character.id, fresh: true }); }, legend: { confirm: 'Make one' } });
    P.push({ id: 'c-none', note: '', el: h('div.opt.bd-row.bd-pick', null, mark('cross'), h('b', null, 'Only visiting')), confirm: () => be(c, ''), legend: { confirm: 'No character' } }); return P;
  }
  /** What a place can be, whether or not somebody sits there. `note`: what it would be played on. */
  function picksFor(c, s) {
    const free = strings().filter(d => own(d.key) < 0), kb = own('keyboard') < 0 || (s && !s.ghost && s.kind === 'keys'), mine = s && !s.ghost ? s : null, held = mine?.kind === 'strings' || free.length, neck = mine?.kind === 'strings' ? 'same guitar' : free.length ? 'the guitar' : kb ? 'on the keyboard' : 'needs another guitar', on = mics.mics.filter(m => !L.seated.some(x => x !== mine && x.kind === 'mic' && x.device === m.deviceId));
    const P = [['guitar', held || !kb ? 'strings' : 'keys', neck], ['bass', held || !kb ? 'strings' : 'keys', neck], ...(kit ? [['drums', 'drums', rig.problem ? 'camera trouble' : 'the camera']] : []), ...(kit ? [['drums', 'keys', 'on the keyboard']] : []), ['vocals', 'mic', mine?.kind === 'mic' ? 'same microphone' : mics.missed ? `needs the ${mics.missed}` : mics.running && !on.length ? 'needs another microphone' : 'a microphone']];
    const why = (part, kind) => mine && mine.part === part && mine.kind === kind ? '' : !L.open(part, c.i) ? 'taken' : kind === 'keys' && !kb ? 'keyboard is taken' : '';
    const R = P.map(([part, kind, note]) => { const no = why(part, kind); return { id: `p-${part}-${kind}`, el: h('div.opt.bd-row.bd-pick', { class: no ? 'off' : '' }, mark(kind === 'keys' && part === 'drums' ? 'keyboard' : PART_ICON[part]), h('b', null, PART_NAME[part]), h('span.bd-note.nowrap', null, no || note)), disabled: !!no, denied: () => ctx.toast(no === 'taken' ? L.why(part === 'vocals' ? 'mic' : part === 'drums' ? 'drums' : 'strings') : 'Somebody plays on the keyboard already.', 'warn'), note: no || note, confirm: () => cast(c, part, kind), legend: { confirm: 'Put here' } }; });
    if (s) R.push({ id: 'p-none', el: h('div.opt.bd-row.bd-pick', null, mark('cross'), h('b', null, 'Nobody')), confirm: () => { c.pick = false; out(c.i); }, legend: { confirm: 'Clear it' } }); return R;
  }
  /** Somebody picked a part for this place. The game finds the instrument; if it is not here yet, the place is kept for it. */
  async function cast(c, part, kind) {
    const i = c.i, s = L.places[i], here = s && !s.ghost ? s : null, dev = last; acted = true; c.pick = false; c.key = ''; L.clearFor(part, i);
    if (here && here.kind === kind) { if (here.part !== part) { here.part = part; here.ready = false; } ctx.sfx('stamp'); stop(); return drawAll(); }
    if (here && kind === 'strings' && here.kind === 'keys' && here.part === part) { ctx.sfx('stamp'); return drawAll(); }
    let device = '', label = ''; if (kind === 'strings') { const d = strings().find(d => own(d.key) < 0); if (d) { device = d.key; label = d.name || ''; } } else if (kind === 'keys') { device = 'keyboard'; label = 'Keyboard'; }
    else if (kind === 'drums') { if (!await watch(true) || dead) { if (!dead) drawAll(); return; } device = 'camera'; label = rig.label; }
    else { if (!mics.running && !await listen(true) && !mics.missed) return; if (dead) return; const free = mics.mics.filter(m => !L.seated.some(x => x.kind === 'mic' && x.device === m.deviceId)), m = free.find(m => mics.want && m.label === mics.want) || (free.length === 1 ? free[0] : null) || (mics.missed ? null : await chooseMic(ctx, { title: 'Whose microphone?', taken: L.seated.filter(x => x.kind === 'mic') })); if (dead) return; if (m) { mics.choose(m.label); if (![...mics.seats.values()].some(x => x.live && x.deviceId === m.deviceId)) await mics.open(spare(), m); if (dead) return; device = m.deviceId; label = m.label; } else if (!mics.missed) return drawAll(); }
    const old = L.places[i] && !L.places[i].ghost ? { ...L.places[i] } : null; if (old) { drop(i); if (old.kind === 'strings') R?.bench?.(old.device); at.forEach((z, d) => { if (z === i && d !== dev) at.delete(d); }); L.want(i, kind, part); const w = L.places[i]; if (w) Object.assign(w, { difficulty: old.difficulty, name: old.name, noFail: old.noFail, frets: old.frets || 0, char: old.char || '', who: old.who || '' }); } if (dev !== 'mouse') at.set(dev, i);
    if (device) { if (sit(kind, device, { label, at: i, part }) < 0) return drawAll(); if (old?.host && L.places[i].id) R?.crown(L.places[i].id); } else { L.want(i, kind, part); R?.sync(); ctx.sfx('stamp'); stop(); drawAll(); }
    if (at.get(dev) === own(dev)) at.delete(dev); held(); ctx.relegend();
  }
  const firstFree = () => L.places.findIndex(s => !s), slotOf = (s) => { for (const m of mics.seats.values()) if (m.live && m.deviceId === s.device) return m.player; return -1; };
  function draw(c) {
    const s = L.places[c.i], kind = !s ? 'empty' : s.ghost ? 'ghost' : 'seat'; if (kind !== 'seat') c.pick = false; const picks = kind === 'seat' && !c.pick ? null : c.pick === 'who' ? whoFor(c, s) : picksFor(c, s), key = `${kind}${picks ? picks.map(p => p.id + p.note) : ''}` + (!s ? '' : `${s.kind}${s.part}${s.device}${!!s.char}${s.kind === 'drums' && rig.running}${s.kind === 'mic' && slotOf(s)}${s.want}${s.ghost && singSays(s.label)}`); css(c.el, '--pc', s ? inkHex(s.color) : 'rgba(239,230,210,.25)'); css(c.el, '--pt', s ? inkText(s.color) : '#efe6d2'); for (const k of ['empty', 'ghost', 'seat']) toggle(c.el, k, kind === k); toggle(c.el, 'long', c.pick === 'who' && picks.length > 6);
    if (key !== c.key) {
      c.key = key; c.view?.dispose(); c.view = c.voice = null; const keepRow = c.focus.current?.id;
      if (kind === 'empty') {
        fill(c.pic, h('div.bd-blank.disp', null, 'Add a player')); text(c.foot, '');
      } else {
        const art = PART_ART[s.part]; if (kind === 'seat' && s.kind === 'mic' && slotOf(s) >= 0) { c.voice = new VoiceView({ color: inkHex(s.color), small: true }); fill(c.pic, c.voice.el); } else if (kind === 'seat' && s.kind === 'drums' && rig.running) { c.view = new CamView(rig, { names: false, follow: true }); fill(c.pic, h('div.bd-cam', null, c.view.el)); requestAnimationFrame(() => c.view?.mount()); } else fill(c.pic, h('div.bd-art', null, svg(art())));
        if (!picks) { c.rows = rowsFor(c, s); fill(c.list, c.rows.map(r => r.el)); c.focus.set(c.rows, Math.max(0, c.rows.findIndex(r => r.id === (c.back || keepRow)))); c.back = ''; }
      }
      if (picks) { c.rows = picks; fill(c.list, picks.map(r => r.el)); const now = c.pick ? -1 : picks.findIndex(r => r.id === keepRow && !r.disabled); c.focus.set(picks, now >= 0 ? now : c.pick === 'who' ? Math.max(0, picks.findIndex(r => r.id === `c-${s.char}`)) : s ? Math.max(0, picks.findIndex(r => r.id === `p-${s.part}-${s.kind}`)) : Math.max(0, picks.findIndex(r => !r.disabled && !L.seats.some(x => r.id.startsWith(`p-${x.part}-`))))); }
    }
    if (!s) { text(c.name, 'Free'); c.stamp.hidden = true; return; } text(c.name, L.title(c.i)); if (s.ghost) { c.stamp.hidden = true; text(c.foot, s.want || acted ? `${s.want ? '' : 'Last time. '}${s.kind === 'mic' ? singSays(s.label) : s.kind === 'drums' && !rig.running ? 'Switch the camera on' : s.kind === 'strings' ? 'Pick up a guitar and strum' : JOIN[s.kind]}` : `Last time: ${PART_NAME[s.part]}, ${DIFF_NAME[s.difficulty]}`); return; } if (c.voice) c.voice.color = inkHex(s.color);
    if (picks) { c.stamp.hidden = true; toggle(c.el, 'ready', false); toggle(c.foot, 'bad', false); text(c.foot, c.pick === 'who' ? 'Who are you?' : 'What does this place play?'); return; }
    const m = s.kind === 'mic' ? mics.seats.get(slotOf(s)) : null, V = { part: PART_NAME[s.part] + (s.kind === 'keys' ? ' (keys)' : ''), frets: s.frets ? `always ${s.frets}` : 'by level', difficulty: DIFF_NAME[s.difficulty], char: s.char ? s.name : people?.list.length ? 'nobody yet' : 'make one', name: s.name || L.title(c.i), color: inkName(s.color), noFail: s.noFail ? 'are forgiven' : 'can end it', mic: m?.problem ? m.problem.title : m ? (s.label ? [m.name, !mics.timed(m.player) ? 'not timed' : mics.check(m.label)?.offsetMs != null ? `${mics.check(m.label).offsetMs} ms` : ''].filter(Boolean).join(', ') : 'on') : 'off', kit: rig.problem ? rig.problem.title : rig.running ? (rig.fitted ? 'fitted' : 'not fitted yet') : 'camera off' };
    for (const r of c.rows) if (r.v) text(r.v, V[r.id] ?? ''); text(c.rows[0].el.firstChild, s.ready ? 'Not so fast' : "I'm ready"); if (c.stamp.hidden === s.ready) { c.stamp.hidden = !s.ready; if (s.ready) replay(c.stamp, 'hit'); } toggle(c.el, 'ready', s.ready);
    const why = missing().includes(s.part) ? `This song has no ${PART_NAME[s.part].toLowerCase()}` : unheard(s) ? job?.id === MEM.song ? `Finding the singer: ${Math.round(job.p * 100)} %` : app.separateNow ? 'Ready finds the singer in this song first' : 'Not taken apart yet: see "Its parts"' : edit[c.i] ? 'Strum: letter. Green: write it. Red: rub out. Orange: done' : m?.problem ? m.problem.text[0] : s.ready ? '' : asleep(s) ? 'The guitar is asleep. Press a button on it' : measuring === s ? 'Hush. I beep and time the microphone' : s.kind === 'mic' ? [mics.check(m?.label)?.noise === 'bad' ? 'A loud room, so come close.' : m && mics.check(m.label) && !mics.timed(m.player) ? 'Not timed yet.' : standShort(m?.label), 'Sing again: ready'].filter(Boolean).join(' ') : s.kind === 'drums' ? (hands.awake ? 'Crash and floor tom move, the kick chooses' : 'Both hands up: ready') : ''; text(c.foot, why); toggle(c.foot, 'bad', missing().includes(s.part) || (unheard(s) && !app.separateNow) || !!m?.problem);
  }
  const drawAll = () => { if (dead) return; for (const c of cards) draw(c); bar.draw(); held(); ctx.relegend(); };
  /** Focus is only painted where somebody really is. */
  const zoneOf = (dev) => at.get(dev) ?? (dev === 'mouse' ? mouse : asks() ? 'free' : (() => { const i = own(dev); return i < 0 ? 'free' : i; })()), own = (dev) => dev === 'camera' ? L.places.findIndex(s => s && !s.ghost && s.kind === 'drums') : L.places.findIndex(s => s && !s.ghost && s.device === dev);
  const held = () => { const on = new Set(); for (const s of L.seated) on.add(zoneOf(s.kind === 'drums' ? 'camera' : s.device)); if (at.has(last)) on.add(at.get(last)); if (document.documentElement.dataset.device === 'mouse') on.add(mouse); for (const c of cards) toggle(c.el, 'held', on.has(c.i)); toggle(bar.el, 'held', on.has('bar')); };

  // ---------- song, microphones, camera, go
  bar = (() => {
    const box = h('div.bd-song'), M = h('b.bd-val.nowrap'), C = h('b.bd-val.nowrap'), goT = h('span.nowrap'), items = [
      { id: 'song', el: h('div.opt.bd-songopt', null, box), confirm: pick, alt1: () => MEM.song && ctx.go('parts', { id: MEM.song }), legend: { confirm: 'Pick a song', alt1: 'Its parts' } },
      { id: 'mics', el: h('div.opt.bd-sw', null, mark('mic'), h('span.bd-swt', null, h('small', null, 'Microphones'), M)), confirm: () => listen(!mics.live), legend: { confirm: 'Switch' } }, { id: 'cam', el: h('div.opt.bd-sw', null, mark('lens'), h('span.bd-swt', null, h('small', null, 'Camera'), C)), confirm: () => watch(!rig.live), legend: { confirm: 'Switch' } },
      { id: 'go', el: h('div.opt.btn.bd-go', null, goT), confirm: () => goNow(), legend: { confirm: 'Go' } } ].filter(i => kit || i.id !== 'cam'), goEl = goT.parentNode, focus = ctx.focus(), el = h('div.bd-bar.paper.ink', null, items.map(i => i.el)); const here = () => { mouse = 'bar'; }; el.addEventListener('pointermove', here); el.addEventListener('pointerdown', here); focus.set(items, 0); let shown = '';
    const draw = () => {
      const m = metaOf(ctx, MEM.song), k = m ? [m.id, m.artUrl, JSON.stringify(sum), partState(m, sum)].join() : ''; if (k !== shown || !box.firstChild) { shown = k; fill(box, m ? [thumb(m), h('div.grow', null, h('div.l-title.nowrap', null, m.title), h('div.dim.nowrap.bd-by', null, [m.artist || 'Unknown artist', stateText(m, sum)].join(' · '))), partChips(m, sum)] : [h('div.l-thumb.t1', null, '?'), h('div.grow', null, h('div.l-title', null, 'No song yet'), h('div.dim.bd-by', null, 'Any song in your library will do'))]); }
      text(M, mics.live ? mics.problem ? 'trouble' : mics.running ? (mics.open_.length > 1 ? `${mics.open_.length} on` : 'on') : 'starting' : mics.missed ? 'not plugged in' : 'off'); text(C, rig.live ? rig.running ? 'on' : rig.problem ? 'trouble' : 'starting' : 'off');
      const st = L.state, w = L.seated.filter(s => !s.ready); text(goT, count > 0 ? Math.ceil(count) : st === 'empty' ? 'Nobody here' : !m ? 'Pick a song' : missing().length ? `No ${missing()[0]} in it` : st === 'waiting' ? (w.length === 1 ? `Waiting for ${L.title(L.places.indexOf(w[0]))}` : `Waiting for ${w.length}`) : 'Go'); toggle(goEl, 'counting', count > 0); toggle(el, 'counting', count > 0);
    };
    return { el, focus, items, draw };
  })();
  const missing = () => { const m = metaOf(ctx, MEM.song); return m ? L.missing(playable(m, sum)) : []; };
  /** A voice cannot be written in a moment, like a drum part: until the song has been taken apart there is nothing to sing. */
  const unheard = (s) => { const m = metaOf(ctx, MEM.song); return s?.part === 'vocals' && !!m && playable(m, sum).vocals === null; };
  /** So whoever wants to sing it starts that here, a minute or two, and is ready when it is done. The others may get ready meanwhile. */
  let job = null;
  async function apart(s) {
    const song = s.waits = MEM.song; if (job) return; await look(); if (dead || job || MEM.song !== song || !L.places.includes(s)) return; if (!unheard(s)) { s.waits = null; return ready(L.places.indexOf(s), true); }
    const meta = metaOf(ctx, song), mine = job = { id: meta.id, p: 0 }; ctx.sfx('confirm'); ctx.toast('Finding the singer in this song. That takes a minute or two.', 'info'); drawAll();
    let bad = ''; try { await takeApart(ctx, meta, (p) => { const was = Math.round(mine.p * 100); mine.p = Math.max(mine.p, Math.min(1, p || 0)); if (!dead && Math.round(mine.p * 100) !== was) cards.forEach(draw); }); } catch (e) { if (!isAbort(e)) bad = e.message; }
    job = null; const who = L.seated.filter(x => x.waits === meta.id); for (const x of who) x.waits = null; if (dead) return; if (bad) { ctx.sfx('deny'); ctx.toast(bad, 'error'); } if (MEM.song !== meta.id) { const next = L.seated.find(x => x.waits === MEM.song); return next ? apart(next) : drawAll(); } await look(); if (dead || MEM.song !== meta.id) return; drawAll(); if (bad) return; for (const x of who) if (x.part === 'vocals' && !unheard(x)) ready(L.places.indexOf(x), true);
  }
  const look = async () => { const m = metaOf(ctx, MEM.song), id = m?.id; sum = sums.of(m); if (!m) return; const s = await sums.ask(m); if (!dead && MEM.song === id && s) { sum = s; drawAll(); } };
  function pick() { MEM.keep = true; const deep = ctx.router.stack.length; ctx.go('library', { title: 'Which Song?', pick: true, onPick: (s) => { MEM.song = s.id; S.set('bandSong', s.id); while (ctx.router.stack.length > deep + 1) ctx.router.stack.pop(); ctx.router.back(); } }); }
  /** Somewhere else for a moment, and back here with everybody still in their places. */
  function leaveFor(id, p = {}) { MEM.keep = true; ctx.go(id, { ...p, done: () => ctx.router.back() }); }

  // ---------- coming, going, being ready
  const kindOf = (dev) => dev === 'camera' ? 'drums' : dev === 'mouse' || dev.startsWith('keyboard') ? 'keys' : 'strings', say = (t) => ctx.toast(t, 'info');
  /** A place in the list. Whoever only pressed Enter on the way here and now picks up a guitar is still one person. */
  function take(kind, device, label, spot = -1, part = '') { if (!R) return L.sit({ kind, device, label, at: spot, part }); if (spot >= 0) { const r = R.sit({ kind, device, label, sure: true, at: spot, part }), i = L.find(device); return r.full ? r : { i, seat: L.places[i], back: false }; } const one = L.seated.length === 1 ? L.seated[0] : null, r = R.sit({ kind, device, label, sure: !(kind === 'strings' && one?.kind === 'keys' && !one.sure) }); if (r.full) return r; const i = L.find(device); L.places[i].sure = true; return { i, seat: L.places[i], back: r.back }; }
  /** The room knows who can play right now: a microphone or camera that runs is awake, one that was switched off or pulled out is not. */
  const wake = () => { if (R) for (const s of L.seated) { const m = s.kind === 'mic' ? mics.seats.get(slotOf(s)) : null; if (s.kind === 'mic') { if (m?.running) R.awake(s.device, true); else if (mics.shut || (mics.missed && mics.missed === micName(s.label))) R.awake(s.device, false); } else if (s.kind === 'drums') { if (rig.running) R.awake(s.device, true); else if (rig.shut || rig.problem) R.awake(s.device, false); } } };
  function sit(kind, device, o = {}) {
    acted = true; const r = take(kind, device, o.label || '', o.at, o.part); if (r.full) { ctx.sfx('deny'); ctx.toast(r.why, 'warn'); return -1; } if (!r.back && kind === 'mic') r.seat.difficulty = S.get('vocalDifficulty'); r.seat.ready = false; sat[r.i] = performance.now(); at.delete(device); stop(); ctx.sfx('stamp'); cards[r.i].key = ''; if (people?.list.length && !r.seat.char && !r.back && (kind === 'strings' || kind === 'keys')) cards[r.i].pick = 'who'; drawAll(); replay(cards[r.i].el, 'slapin'); if (kind === 'mic') { mics.used(r.seat.label); measure(r.seat); } return r.i;
  }
  function out(i) { const s = drop(i); if (!s) return; acted = true; soon.delete(s); edit[i] = null; stop(); at.forEach((z, d) => { if (z === i) at.delete(d); }); if (s.kind === 'mic') for (const m of mics.seats.values()) if (m.deviceId === s.device) m.sung = 0; deafUntil = performance.now() + 1200; ctx.sfx('rip'); drawAll(); }
  function ready(i, on = !L.places[i].ready) {
    const s = L.places[i]; if (!s || s.ghost) return; acted = s.sure = true; edit[i] = null; if (on) {
      const deaf = s.kind === 'mic' && !mics.seats.get(slotOf(s))?.running; if (!deaf && app.separateNow && unheard(s) && !(job && s.waits === MEM.song)) return void apart(s); if (!deaf && job && unheard(s)) return;
      const no = asleep(s) ? 'The guitar is asleep. Press a button on it.' : s.kind === 'mic' && !mics.seats.get(slotOf(s))?.running ? mics.missed ? `The ${mics.missed} is not plugged in.` : 'Your microphone is off. Switch it on first.' : s.kind === 'drums' && !rig.running ? 'The camera is off, so nobody can see you drumming.' : missing().includes(s.part) ? `There is no ${PART_NAME[s.part].toLowerCase()} in this song. Pick another part or another song.` : unheard(s) ? 'This song has not been taken apart yet, so there is nothing to sing. Yellow on the song below opens its parts and starts that.' : ''; if (no) { ctx.sfx('deny'); ctx.toast(`${L.title(i)}: ${no}`, 'warn'); return; }
    } s.ready = on; ctx.sfx(on ? 'stamp' : 'toggle'); if (!on) stop(); drawAll(); if (L.state === 'go') start();
  }
  const asleep = (s) => s.kind === 'strings' && s.here === false;
  /** One press for regulars: everybody who was here last time and whose instrument is here now. */
  function same(dev) {
    const kind = kindOf(dev); if (dev !== 'mouse' && (kind !== 'keys' || own(dev) >= 0 || L.ghosts.some(s => s.kind === 'keys'))) sit(kind, dev); acted = true; const pads = strings().filter(d => own(d.key) < 0), here = (s) => { if (s.kind === 'strings') { const d = pads.find(x => x.key === s.device) || pads[0]; if (!d) return false; pads.splice(pads.indexOf(d), 1); s.device = d.key; return true; } if (s.kind === 'keys') return true; if (s.kind === 'drums') { if (!app.drums) return false; rig.ensure({ player: 0 }); return true; } const m = mics.find(s.label) || mics.mics.find(x => x.deviceId === s.device); if (!m) return false; s.device = m.deviceId; return true; };
    // an instrument that still has to wake up is ready when it does; and if somebody is missing, the others say themselves that it goes on without them
    const back = new Set(L.recall(here).map(i => L.places[i])), gone = L.ghosts, up = (s) => s.kind === 'mic' ? !!mics.seats.get(slotOf(s))?.running : s.kind === 'drums' ? rig.running : s.here !== false; if (R) { for (const s of L.seated) if (back.has(s)) s.here = up(s); R.sync(); } for (const s of L.seated) if (up(s)) s.ready = !gone.length || own(dev) < 0 || L.places[own(dev)] !== s; else soon.add(s); if (gone.length) ctx.toast(`${gone.map(s => s.name || PART_NAME[s.part]).join(' and ')} ${gone.length === 1 ? 'is' : 'are'} missing: ${gone.map(lacks).join(', ')}. Or be ready without.`, 'warn'); ctx.sfx('stamp'); drawAll(); if (L.seated.some(s => s.kind === 'mic') && !mics.live) listen(true, true); if (L.state === 'go') start();
  }
  const lacks = (s) => s.kind === 'mic' ? s.label && !mics.find(s.label) ? `plug in the ${micName(s.label)}` : 'no microphone' : s.kind === 'strings' ? 'no guitar' : 'no camera';
  const strings = () => (app.input?.devices || []).filter(d => d.connected && !d.shadowOf && d.transport !== 'keyboard');
  function start() { if (!metaOf(ctx, MEM.song)) { ctx.toast('Everybody is ready. Now a song.', 'good'); clearTimeout(start.t); start.t = setTimeout(() => { if (!dead && L.state === 'go' && !MEM.song) pick(); }, 500); return; } if (missing().length) { drawAll(); return ctx.sfx('deny'); } const mute = app.separateNow ? L.seated.filter(s => s.kind === 'mic' && unheard(s)) : []; if (mute.length) { for (const s of mute) { s.ready = false; apart(s); } return drawAll(); } if (count <= 0) { count = COUNT; ctx.sfx('open'); drawAll(); } }
  function stop() { if (count > 0) ctx.sfx('toggle'); count = 0; }
  const goNow = () => { if (L.state === 'empty') { ctx.sfx('deny'); return ctx.toast('Somebody has to sit down first.', 'warn'); } if (!metaOf(ctx, MEM.song)) return pick(); if (L.state === 'waiting') { ctx.sfx('deny'); return ctx.toast('Not everybody is ready.', 'warn'); } if (missing().length) { ctx.sfx('deny'); return ctx.toast(`This song has no ${missing().map(p => PART_NAME[p].toLowerCase()).join(' and no ')}.`, 'warn'); } if (count > 0) launch(); else start(); };
  async function launch() {
    if (going) return; going = true; const P = L.players(), necks = P.filter(p => p.input >= 0); S.set('bandLineup', L.save()); S.set('bandNames', L.names); S.set('bandSong', MEM.song); R?.sync(); const pilot = P.find(p => p.part !== 'vocals'); if (pilot) S.set('lastDifficulty', pilot.difficulty);
    if (R) R.arrange(); else { app.input?.setPlayerCount?.(necks.length > 1 ? 2 : 1); if (necks.length > 1) for (const p of necks) app.input?.assign?.(p.device, p.input); } MEM.L.seats.forEach(s => { s.ready = false; });
    ctx.play({ songId: MEM.song, mode: 'band', difficulty: P[0].difficulty, track: P[0].track, players: P, fill: S.get('bandFill') });
  }

  // ---------- names
  function write(i) { const s = L.places[i]; edit[i] = { t: s.name.toUpperCase() === s.name ? s.name : s.name, k: 0 }; ctx.sfx('open'); stop(); spell(i); }
  function spell(i) { const e = edit[i], r = cards[i].rows.find(x => x.id === 'name'); if (!r) return; if (!e) { r.v.classList.remove('writing'); r.v._t = undefined; drawAll(); return; } r.v.classList.add('writing'); r.v._t = undefined; fill(r.v, e.t, h('i', null, e.t.length < 14 ? WHEEL[e.k] === ' ' ? '␣' : e.t.length && e.t.at(-1) !== ' ' ? WHEEL[e.k].toLowerCase() : WHEEL[e.k] : '')); draw(cards[i]); }
  const done = (i, keep = true) => { const e = edit[i]; edit[i] = null; if (keep && e) L.rename(i, e.t); L.places[i].ready = false; ctx.sfx(keep ? 'stamp' : 'back'); spell(i); };
  function letter(i, dir) {
    const e = edit[i], add = () => { if (e.t.length >= 14) return ctx.sfx('deny'); const c = WHEEL[e.k]; e.t += e.t.length && e.t.at(-1) !== ' ' ? c.toLowerCase() : c; ctx.sfx('confirm'); }; if (dir === 'up' || dir === 'down' || dir === 'alt1' || dir === 'alt2') { const d = { up: -1, down: 1, alt1: -5, alt2: 5 }[dir]; e.k = (e.k + d + WHEEL.length) % WHEEL.length; ctx.sfx('move'); } else if (dir === 'confirm') add(); else if (dir === 'back') { if (!e.t) return done(i, false); e.t = e.t.slice(0, -1); ctx.sfx('back'); } else if (dir === 'alt3' || dir === 'right') return done(i); spell(i);
  }

  // ---------- every device its own hand
  const order = () => [...L.places.map((s, i) => i), 'bar'], hop = (dev, z, d = 1) => { const o = order(), i = Math.max(0, o.indexOf(z)); let n = o[(i + d + o.length) % o.length]; go(dev, n); ctx.sfx('move'); }, go = (dev, z) => { if (dev === 'mouse') mouse = z; else if (z === own(dev)) at.delete(dev); else at.set(dev, z); drawAll(); };
  async function swap(i) { const s = L.places[i], m = await chooseMic(ctx, { taken: L.seated.filter(x => x.kind === 'mic' && x !== s), now: s.device }); if (!m || dead) return; if (![...mics.seats.values()].some(x => x.live && x.deviceId === m.deviceId)) await mics.open(spare(), m); mics.choose(m.label); Object.assign(s, { device: m.deviceId, label: m.label, ready: false }); cards[i].key = ''; drawAll(); measure(s); }
  const spare = () => { for (let p = 0; p < 4; p++) if (!mics.seats.get(p)?.live) return p; return 3; };
  const leavePage = () => ctx.router.stack.length > 1 ? ctx.router.back() : ctx.reset('menu');
  function drive(dev, dir) {
    const z = zoneOf(dev), me = own(dev); last = dev; if (count > 0 && (dir === 'back' || (z !== 'bar' && dir !== 'confirm'))) { const i = me >= 0 ? me : L.places.findIndex(s => s?.ready); if (i >= 0) L.places[i].ready = false; stop(); return drawAll(); }
    if (z === 'free') {
      if (dir === 'back') { ctx.sfx('back'); return ctx.router.stack.length > 1 ? ctx.router.back() : ctx.reset('menu'); } if (dir === 'confirm' && asks()) return same(dev); if (dev === 'mouse') return; if (kindOf(dev) === 'keys' && dir !== 'confirm') { go(dev, ['left', 'right', 'alt3'].includes(dir) ? Math.max(0, firstFree()) : 'bar'); return ctx.sfx('move'); } sit(kindOf(dev), dev, { label: app.input?.devices?.find(d => d.key === dev)?.name || '' }); return;
    }
    if (z === 'bar') {
      const f = bar.focus; if (dir === 'back') { if (me >= 0) return go(dev, me), ctx.sfx('back'); at.delete(dev); if (dev === 'mouse') mouse = 'free'; ctx.sfx('back'); return leavePage(); }
      if (dir === 'alt3') return hop(dev, z); if (dir === 'up' && f.index === 0) { if (me >= 0) { go(dev, me); cards[me].focus.to(cards[me].rows.length - 1); } else hop(dev, z, -1); return; } if (dir === 'down' && f.index === f.items.length - 1) { if (me >= 0) { go(dev, me); cards[me].focus.to(0); } else hop(dev, z); return; }
      if (dir === 'up' || dir === 'left') f.move(-1); else if (dir === 'down' || dir === 'right') f.move(1); else f.nav(dir); return held(), ctx.relegend();
    }
    const c = cards[z], s = L.places[z], n = c.rows.length; if (edit[z]) return letter(z, dir); if (dir === 'alt3') return hop(dev, z);
    if (dir === 'back') {
      if (c.pick) return open(c, false); if (z !== me) { ctx.sfx('back'); if (me < 0) return leavePage(); return go(dev, me); }
      if (s.ready) return ready(z, false); if (s.host || L.seated.length < 2) { ctx.sfx('back'); return leavePage(); } return out(z);
    }
    if ((dir === 'left' || dir === 'right') && !c.focus.current?.alt1) return hop(dev, z, dir === 'left' ? -1 : 1);
    if (dir === 'up' && c.focus.index === 0) { go(dev, 'bar'); bar.focus.to(bar.items.length - 1); return held(); } if (dir === 'down' && c.focus.index === n - 1) { go(dev, 'bar'); bar.focus.to(0); return held(); }
    const it = c.focus.current; if (dir === 'left' && it?.alt1) it.alt1(); else if (dir === 'right' && it?.alt2) it.alt2(); else c.focus.nav(dir); held(); ctx.relegend();
  }

  // ---------- ears and eyes
  const camera = async () => { try { return (await navigator.permissions.query({ name: 'camera' })).state; } catch { return 'prompt'; } };
  /** Is somebody sitting at every microphone that listens? */
  const taken = () => { const on = mics.open_.filter(m => m.running); return on.length > 0 && on.every(m => L.seated.some(s => s.device === m.deviceId)); };
  /** What a singer has to do now, by the name of their microphone. */
  function singSays(label = '') { const to = mics.open_.filter(m => m.running && m.label), one = label ? to.find(m => m.label === label) : to.length === 1 ? to[0] : null, lost = mics.missed; return one ? `Sing into the ${one.name}` : lost && (!label || micName(label) === lost) ? `Plug in the ${lost}` : mics.running ? JOIN.mic : 'Sing: switch the microphones on'; }
  /** Open every real microphone, so whoever sings first is heard. `quiet`: nobody asked just now, so nothing may pop up. */
  async function listen(on, quiet = false) {
    if (!on) { S.set('bandListen', false); soon.clear(); mics.mute(); for (const s of L.seated) if (s.kind === 'mic') s.ready = false; stop(); drawAll(); return false; } if (opening) return mics.running; opening = true; try { return await wakeAll(quiet); } finally { opening = false; }
  }
  async function wakeAll(quiet) {
    if (!quiet) ctx.sfx('open'); const want = L.seats.find(s => s.kind === 'mic')?.label || mics.want; for (; ;) { const ok = mics.running || await mics.ensure(0, { label: want || undefined }); if (dead) return false; if (ok) break; const p = mics.seat(0).problem; if (p?.wait && !quiet) ctx.toast(`${p.title} Plug it in and I hear it.`, 'warn'); if (p?.wait) S.set('bandListen', true); if (quiet || !p || p.wait) { drawAll(); return false; } const a = await micTrouble(ctx, p); if (dead || a === 'leave') { mics.close(); return false; } if (a === 'pick') { leaveFor('miccheck', { player: 0 }); return false; } }
    S.set('bandListen', true); await mics.refresh(); const open = (id) => mics.open_.some(m => m.deviceId === id); for (const m of listeners(mics.mics, { want })) { if (dead) return false; if (open(m.deviceId) || mics.open_.length >= 4) continue; tried.add(m.deviceId); await mics.open(spare(), { deviceId: m.deviceId, label: m.label }); } if (dead) return false;
    // a camera's ear was only a stopgap
    const real = mics.open_.some(m => m.running && !isPoor(m)); for (const m of [...mics.seats.values()]) if (m.live && !L.seated.some(s => s.device === m.deviceId) && ((m.problem && m.player) || (real && isPoor(m) && m.label !== mics.want))) mics.close(m.player); deafUntil = performance.now() + 500; drawAll(); moved(); return true;
  }
  /** Something was plugged in: a real microphone nobody has opened yet is worth hearing. */
  async function arrived() { if (!dead && L.seated.some(s => s.kind === 'mic' && mics.offer(slotOf(s)))) await moved(); for (const id of tried) if (!mics.mics.some(m => m.deviceId === id)) tried.delete(id); if (dead || opening || mics.shut || !(mics.live || mics.missed)) return; const fresh = listeners(mics.mics, { want: mics.want }).filter(m => !isPoor(m) && !tried.has(m.deviceId) && !mics.declined(m.label) && !mics.open_.some(x => x.deviceId === m.deviceId)); if (fresh.length) { for (const m of fresh) tried.add(m.deviceId); ctx.toast(`The ${micName(fresh[0].label)} is here. Sing into it.`, 'good'); listen(true, true); } }
  /** Did Windows move the sound into the microphone? Then nobody hears the beeps either, so this comes first. */
  let asking = null; const moved = () => asking ||= (async () => { await null; try { for (const s of L.seated) if (!dead && s.kind === 'mic' && mics.offer(slotOf(s))) { stop(); const m = await offerBetter(ctx, slotOf(s), L.title(L.places.indexOf(s))); if (dead) return; if (m) { Object.assign(s, { device: m.deviceId, label: m.label, ready: false }); mics.used(m.label); R?.sync(); cards[Math.max(0, L.places.indexOf(s))].key = ''; setTimeout(() => measure(s), 0); } else if (L.state === 'go') start(); drawAll(); } for (const m of mics.open_) if (!dead && m.label && await soundMoved(ctx, m.label)) return; } finally { asking = null; } })();
  /** Two seconds on the card of a new singer: the room, and how late the microphone is. The long check stays one press away, on the line with the microphone. */
  async function measure(s) {
    const m = () => mics.seats.get(slotOf(s)), here = () => !dead && L.places.includes(s) && !s.ghost && !!m()?.running; if (measuring || !here() || !mics.untried(slotOf(s)) || app.audioLocked) return; measuring = s; drawAll();
    try {
      await moved(); if (!here()) return; app.audio?.menuMusic?.(false); if (!await mics.calm(m().player, here)) return; const label = m().label, r = await mics.calibrate(m().player); if (!here()) return;
      const noise = gradeNoise(r.noise), bleed = r.heard ? gradeBleed(mics.ear?.bleed?.[m().player]) : 'good'; mics.remember(label, { offsetMs: r.heard || r.known ? r.offsetMs : null, noise, bleed, grade: noise === 'bad' || bleed === 'bad' ? 'rough' : noise === 'good' && bleed === 'good' ? 'great' : 'fine' }); ctx.sfx('stamp');
      if (r.heard && !S.get('micHeadphones')) { S.set('micHeadphones', true); ctx.toast('The microphone hears the loudspeakers. It works, and with headphones for the singer it works better.', 'info'); }
    } catch (e) { if (e?.code !== 'closed') console.warn('mic check:', e?.message || e); } finally { measuring = null; if (!dead) { if (app.state === 'menu') app.audio?.menuMusic?.(true); const x = m(); if (x) x.sung = 0; sat[Math.max(0, L.places.indexOf(s))] = performance.now() - 1300; deafUntil = performance.now() + 300; drawAll(); const next = L.seated.find(x => x.kind === 'mic' && x !== s && slotOf(x) >= 0 && mics.untried(slotOf(x)) && !mics.check(x.label)); if (next) measure(next); } }
  }
  async function watch(on) { if (!kit) return false; if (!on) { S.set('bandCam', false); rig.close(true); for (const s of L.seated) if (s.kind === 'drums') s.ready = false; stop(); drawAll(); return false; } ctx.sfx('open'); const ok = await rig.ensure({ player: 0 }); if (ok) S.set('bandCam', true); if (dead) return false; if (!ok && rig.problem) leaveFor('drumcam'); drawAll(); return ok; }
  /** Sing for almost half a second to sit down, and once more to be ready. The loudest microphone wins, so one voice in two microphones is one singer. */
  function hear(now) {
    if (now < deafUntil || !mics.running || asking) return; const seated = [], fresh = []; for (const m of mics.open_) { if (!m.running) continue; const i = L.places.findIndex(s => s && !s.ghost && s.kind === 'mic' && s.device === m.deviceId); (i >= 0 ? seated : fresh).push({ m, i }); }
    const best = fresh.filter(x => x.m.sung >= HOLD).sort((a, b) => b.m.level - a.m.level)[0]; if (best && !seated.some(x => x.m.voiced && x.m.level > best.m.level * .4)) { for (const m of mics.open_) m.sung = 0; deafUntil = now + 1500; if (sit('mic', best.m.deviceId, { label: best.m.label }) < 0) deafUntil = now + 4000; return; }
    for (const { m, i } of seated) if (!L.places[i].ready && !edit[i] && measuring !== L.places[i] && now - sat[i] > 1800 && m.sung >= AGAIN && !fresh.some(x => x.m.voiced && x.m.level > m.level)) { m.sung = 0; deafUntil = now + 1200; ready(i, true); }
  }
  const hands = new HandsFree({ nav: (dir) => drive('camera', dir), change: () => { if (own('camera') >= 0) draw(cards[own('camera')]); } }); let taps = [];
  hands.onUp = () => { const i = own('camera'); if (i < 0) { sit('drums', 'camera', { label: rig.label }); return true; /* the kit stays asleep, so that the next time means ready */ } if (hands.awake) return false; if (!L.places[i].ready) { ready(i, true); return true; } ready(i, false); return false; };
  offs.push(rig.on('frame', f => hands.frame(f, performance.now())), rig.on('hit', e => { const now = performance.now(); if (e.source === 'keys') return; if (own('camera') < 0) { taps = [...taps.filter(t => now - t < 1400), now]; if (taps.length >= 3 && (e.velocity ?? 1) > .25) { taps = []; sit('drums', 'camera', { label: rig.label }); hands.settle(now, 900); } return; } hands.hit(e, now); }), rig.on('change', () => { hands.allow(rig.running, performance.now()); wake(); drawAll(); }),
    mics.on('change', () => { wake(); drawAll(); }), mics.on('mics', arrived), sp.on('change', () => { if (!dead && mics.open_.some(m => m.label && sp.stuck(m.label))) moved(); }), app.input?.on?.('device', ({ type, device }) => { R?.device({ type, device }); if (type !== 'lost') return R && drawAll(); const i = own(device?.key); if (i >= 0) { if (!R) L.places[i].ghost = true; L.places[i].ready = false; stop(); say(`${L.title(i)} lost their guitar.`); drawAll(); } }), app.library?.on?.('change', () => { if (!dead) { sum = sums.of(metaOf(ctx, MEM.song)) || sum; bar.draw(); } }));
  const heard = mics.on('frame', (f) => { const m = mics.seats.get(f.player ?? 0); for (const c of cards) { const s = L.places[c.i]; if (c.voice && s && m.deviceId === s.device) c.voice.push(f); } }); offs.push(heard);

  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'The Band'), h('div.sub.bd-sub'), h('div.grow')), h('div.bd-cards', null, cards.map(c => c.el)), bar.el), sub = el.querySelector('.bd-sub');
  const legendRow = () => { const z = zoneOf(last); if (count > 0) return { confirm: 'Now', back: 'Wait' }; if (z === 'free') return { confirm: asks() ? 'Same as last time' : 'Sit down', back: 'Back', ...(kindOf(last) === 'keys' ? { move: 'Song and switches' } : {}) }; if (z === 'bar') return { back: own(last) >= 0 ? 'To my place' : 'Back', alt3: 'Next place', move: 'Move', ...bar.focus.current?.legend }; const s = L.places[z]; if (edit[z]) return { confirm: 'Write it', back: 'Rub out', alt1: 'Back 5', alt2: 'On 5', alt3: 'Done', move: 'Letters' }; return { back: cards[z].pick === 'who' ? 'Later' : cards[z].pick ? 'Leave it' : z !== own(last) ? own(last) >= 0 ? 'To my place' : 'Back' : s?.ready ? 'Wait' : s?.host || L.seated.length < 2 ? 'Back' : 'Stand up', alt3: 'Next place', move: 'Move', ...cards[z].focus.current?.legend }; };
  drawAll(); look();
  return {
    el, backdrop: 'wall', repeat: new Set(['alt1', 'alt2']), lineup: L, get counting() { return count; }, legend: legendRow,
    enter: () => { R?.detach(); rig.hold('band'); mics.hold('band'); if (kit && !rig.shut && S.get('bandCam') !== false) { if (L.seats.some(s => s.kind === 'drums')) rig.ensure({ player: 0 }); else if (S.get('bandCam') || S.get('drumCheck')) camera().then(p => { if (!dead && p === 'granted') rig.ensure({ player: 0 }); }); } if (S.get('bandListen') !== false && app.ear) mics.permission().then(p => { if (!dead && p === 'granted') listen(true, true); }); hands.allow(rig.running, performance.now()); if (L.state === 'go' && MEM.song) start(); },
    leave: () => { dead = true; clearTimeout(start.t); offs.forEach(f => f?.()); for (const c of cards) c.view?.dispose(); rig.drop('band'); mics.drop('band'); if (R) { R.sync(); R.attach(); } },
    raw: (e) => { if (e.type === 'nav' && e.device) last = e.device; }, handsFree: false, handsUp: () => false,
    nav: (dir, info = {}) => { const dev = info.source === 'mouse' ? 'mouse' : info.source === 'keyboard' ? 'keyboard' : last; drive(info.source === 'drums' ? 'camera' : dev, dir); return true; },
    key: (e) => { const i = own('keyboard') >= 0 && edit[own('keyboard')] ? own('keyboard') : edit.findIndex(Boolean); if (i >= 0) { const x = edit[i]; if (e.key === 'Enter' || e.key === 'Escape') { done(i, e.key === 'Enter'); e.preventDefault(); return true; } if (e.key === 'Backspace') { x.t = x.t.slice(0, -1); spell(i); e.preventDefault(); return true; } if (e.key.length === 1) { if (x.t.length < 14) { x.t += e.key; ctx.sfx('move'); spell(i); } return true; } return false; } if (e.repeat) return false; if (e.key === 'm' || e.key === 'M') { listen(!mics.live); return true; } if (kit && (e.key === 'c' || e.key === 'C')) { watch(!rig.live); return true; } return false; },
    tick: (dt) => {
      const now = performance.now(); hands.tick(now); hear(now); for (const s of soon) { if (s.ready || s.ghost || !L.places.includes(s)) soon.delete(s); else if (s.kind === 'drums' ? rig.running : s.kind === 'strings' ? !asleep(s) : mics.seats.get(slotOf(s))?.running) { soon.delete(s); ready(L.places.indexOf(s), true); } } for (const c of cards) { c.view?.draw(); c.voice?.draw(now); } if (count > 0) { const n = Math.ceil(count); count -= dt; if (count <= 0) { count = 0; launch(); return; } if (Math.ceil(count) !== n) { ctx.sfx('tick'); bar.draw(); } }
      const st = L.state; text(sub, count > 0 ? 'Everybody is ready.' : asks() ? 'Same as last time? Green, and go. Or sit down one by one.' : !L.seated.length ? (kit ? 'Pick a part for each player. Or strum, sing or hit the air to sit down.' : 'Pick a part for each player. Or strum or sing to sit down.') : st === 'go' ? (MEM.song ? '' : 'Pick a song and it starts.') : L.seats.length < PLACES ? 'Orange goes to the next place, to add or change a player.' : 'Everybody steers their own place.');
    },
    resize: () => { for (const c of cards) { c.voice?.resize(); c.view?.resize(); } },
  };
}
/** The line-up that is on stage or was last, for results and the HUD. */
export const lineUp = () => MEM.L;
export const forgetSong = () => { MEM.song = null; };
export { ic, noteFull };
