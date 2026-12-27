import { h, fill, text, toggle } from '../core/dom.js';
import { rigOf } from './rig.js';
import { Checklist } from './checks.js';
import { CHECK_ICON } from './art.js';
import { kickSays, keyName } from './words.js';
import { ROW } from './options.js';
import { big, dial, photo, trouble, troubleKey, headline, pickCamera, bindKick, finish, onAir, mark, say } from './parts.js';
/**
 * One calm flow. The right-hand side only ever says one thing: why, "Chrome is asking", what went wrong, or the list that ticks itself.
 * params: {first?, done?()}: first = on the way to a first song, so the soundcheck comes next.
 */
export function drumcam(ctx, params = {}) {
  const { S } = ctx, rig = rigOf(ctx), pic = photo(ctx), copy = h('div.dk-copy'), focus = ctx.focus(), list = new Checklist({ kick: S.get('drumKick'), lefty: S.get('drumLefty') }), checks = h('ul.dk-checks'); let mode = '', sig = '', gone = false;
  const lines = new Map(list.items.map(i => { const t = h('span.dk-ctext'), e = h('li', null, h('span.dk-box', null, mark('check')), mark(CHECK_ICON[i.id], 'dk-ci'), h('div', null, h('b', null, i.name), t)); checks.append(e); return [i.id, { e, t }]; }));
  const start = async () => { ctx.sfx('confirm'); await rig.open({}); }, leave = () => { ctx.sfx('back'); if (!ctx.router.back()) ctx.reset('menu'); };
  const next = () => { if (gone) return; gone = true; ctx.sfx('stamp'); if (rig.label) S.set('drumCamera', rig.label); if (params.first || !S.get('drumCheck')) ctx.router.go('soundcheck', params, { replace: true }); else finish(ctx, params); };
  const off = () => { ctx.sfx('tear'); rig.close(true); ctx.toast('The camera is off.', 'good'); };
  const kickVal = (v) => kickSays(v, list.person || v !== 'auto' ? rig.kick : null, S.get('drumKickKey'));
  const MODES = {
    why: () => ({ copy: [h('div.dk-title.disp.misreg', null, 'I need to see you'), say('dk-p', 'You have no drums. Fine. The camera watches your hands and one foot, and the air plays the part. Two sticks, pens or spoons make it feel right. Empty hands work too.'), h('div.dk-vow', null, mark('lock'), h('p', null, h('b', null, 'Pictures never leave this computer.'), ' They are not saved either, not even here. The camera runs only while you drum, and a sign says so.'))], rows: [big('Turn the camera on', start, { legend: { confirm: 'Turn it on' } }), big('Not now', leave, { cls: 'dk-quiet' })] }),
    asking: () => ({ copy: [h('div.dk-title.disp.misreg', null, 'Chrome is asking'), say('dk-p', 'Top left of this window. Press "Allow", then come back to me.'), say('dk-p dim', 'Chrome may ask again the next time you open the game. That is its job.')], rows: [big('Never mind', () => { rig.close(); }, { cls: 'dk-quiet' })] }),
    starting: () => ({ copy: [h('div.dk-title.disp.misreg', null, 'Rubbing my eyes'), say('dk-p', 'The camera is waking up. The first time takes a few seconds.')], rows: [big('Stop', () => { rig.close(); }, { cls: 'dk-quiet' })] }),
    trouble: () => trouble(ctx, leave),
    check: () => ({ copy: [checks], rows: [big(params.first || !S.get('drumCheck') ? 'On to the soundcheck' : 'That will do', next, { legend: { confirm: 'Go on' }, cls: 'dk-go' }),
      { el: h('div.opt.dk-row.dk-dial', null, h('span.grow', null, 'Camera'), h('b.dk-val.nowrap', null, rig.name)), confirm: () => pickCamera(ctx), legend: { confirm: 'Pick another' } },
      dial(ctx, ROW.drumKick, { val: kickVal, after: (v) => { list.kick = v; if (v === 'key') bindKick(ctx).then(redraw); redraw(); }, alt3: { label: 'Pick a key', run: () => bindKick(ctx).then(redraw) } }), dial(ctx, ROW.drumFlip, { val: v => v ? 'Turned round' : 'Like a mirror' }), dial(ctx, { ...ROW.drumLefty }, { label: 'Kit', val: v => v ? 'Left-handed' : 'Right-handed', after: v => { list.lefty = v; } }),
      { el: h('div.opt.dk-row.dk-dial', null, h('span.grow', null, 'Turn the camera off')), confirm: off, legend: { confirm: 'Off' } }] }),
  };
  const redraw = () => { list.kick = S.get('drumKick'); for (const it of focus.items) it.draw?.(); };
  const now = () => rig.problem ? 'trouble' : rig.phase === 'off' ? 'why' : rig.phase === 'on' ? 'check' : rig.phase;
  const sub = h('div.sub'), draw = () => {
    headline(sub, rig, 'It watches. It does not talk.'); const m = now(), k = m + troubleKey(rig) + (m === 'check' ? rig.name : ''); if (k === sig) { redraw(); return; } const keep = m === 'check' && mode === 'check' ? focus.index : 0; sig = k; mode = m; el.dataset.mode = m; const v = MODES[m](); fill(copy, v.copy, h('div.dk-rows', null, v.rows.map(r => r.el))); focus.set(v.rows, keep); pic.plan(!rig.running); if (m !== 'check') { pic.advice(m === 'asking' ? '' : rig.problem?.live ? rig.problem.title : ''); pic.stamp(''); } ctx.relegend();
  };
  const arrow = h('div.dk-arrow', null, mark('arrow')), el = h('div', null, h('header.head', null, h('h1.misreg', null, 'The Camera'), sub), h('div.cols.dk', null, pic.el, h('div.dk-side', null, copy)), arrow), offs = [rig.on('change', draw), rig.on('cams', () => mode === 'check' && draw())];
  const tick = () => {
    if (mode !== 'check') return; const fresh = performance.now() - rig.lastFrame < 700; list.push(fresh ? rig.frame : null, rig.env, performance.now());
    for (const i of list.items) { const l = lines.get(i.id); toggle(l.e, 'ok', i.ok); toggle(l.e, 'part', i.part); text(l.t, i.ok ? i.id === 'feet' ? S.get('drumKick') === 'self' ? 'The kick plays itself' : S.get('drumKick') === 'key' ? `${keyName(S.get('drumKickKey'))} does the kicking` : S.get('drumKick') === 'knee' ? 'Bounce your knee to kick' : 'Stamp to kick' : '' : i.text); }
    const k = kickVal(S.get('drumKick')); if (k !== tick.k) { tick.k = k; redraw(); } const good = list.ok && !list.advice && list.goodSince && performance.now() - list.goodSince > 900; pic.advice(good ? 'Both hands up to go on' : list.advice, good); pic.stamp(good ? 'Good' : ''); el.dataset.good = good ? 1 : '';
  };
  draw();
  // Set up before and allowed by Chrome: no speech, straight to the picture.
  if (S.get('drumCheck') && rig.phase === 'off') navigator.permissions?.query?.({ name: 'camera' }).then(p => { if (p.state === 'granted' && el.isConnected && rig.phase === 'off' && !rig.problem) rig.open({}); }).catch(() => { });
  return onAir(ctx, { photo: pic, el, focus, tick, leave: () => offs.forEach(f => f()), enter: () => draw(), legend: () => ({ back: 'Back', move: 'Choose', ...focus.current?.legend }), back: () => { if (params.first && params.done && ctx.router.stack.length < 2) { ctx.reset('menu'); return true; } return false; },
    /** Both hands up answers "go on" once the list is happy. */
    get upHint() { return mode === 'check' && el.dataset.good ? 'Both hands up: go on' : ''; }, handsUp: () => { if (mode === 'check' && el.dataset.good) { next(); return true; } return false; } });
}
