import { h, fill, text, css, toggle, replay } from '../core/dom.js';
import { fitSize } from '../art/posters.js';
import { drumHex, KICK } from '../../drums/lanes.js';
import { rigOf } from './rig.js';
import { Clicker } from './clicker.js';
import { BPM, LEAD, steps, pin, seconds, makePlan, Tally, verdict } from './plan.js';
import { big, photo, trouble, troubleKey, headline, bindKick, needSound, finish, onAir, mark, say } from './parts.js';
/**
 * A minute of hitting what the villain asks for. It ends with what was measured, said plainly, and one button per thing that could be better.
 * params: {first?, done?()}. The joints of the whole minute go to fitSoundcheck(frames, plan); pictures are never touched.
 */
const GRADE = { great: ['Sorted', 'Tight. I am almost proud.'], fine: ['It will do', 'Good enough to charge money for.'], poor: ['Rough', 'You can play like this. It will not be pretty.'], no: ['That was not it', 'We try that again, or you play blind.'] };
export function soundcheck(ctx, params = {}) {
  const { app, S } = ctx, rig = rigOf(ctx), pic = photo(ctx, { follow: true }), box = h('div.dk-copy'), focus = ctx.focus(), click = new Clicker(app), side = h('div.dk-side', null, box), bar = h('i'), prog = h('div.dk-prog', { hidden: true }, bar), sub = h('div.sub'); let usual = ''; const head = (t = usual) => headline(sub, rig, usual = t);
  let phase = 'intro', list = [], at = 0, cur = null, ahead = null, frames = [], pinned = [], tally = null, bpm = BPM, beatNo = 0, token = 0, lost = 0, fpsSum = 0, fpsN = 0, sig = '', total = 1;
  let foot = 'foot'; const kick = () => rig.kick, lefty = () => !!S.get('drumLefty');
  const set = (copy, rows = []) => { fill(box, copy, rows.length ? h('div.dk-rows', null, rows.map(r => r.el)) : null); focus.set(rows, 0); ctx.relegend(); };
  const leave = () => { ctx.sfx('back'); if (!ctx.router.back()) ctx.reset('menu'); }, camera = () => { ctx.sfx('confirm'); ctx.router.go('drumcam', params, { replace: true }); };
  const skip = () => { ctx.sfx('confirm'); S.set('drumSkipped', true); if (!S.get('drumOffsetMs')) S.set('drumOffsetMs', 120); ctx.toast('Skipped. The delay is a guess until you do this.', 'warn'); finish(ctx, params); };

  // ---------- before
  const intro = () => {
    phase = 'intro'; el.dataset.phase = phase; prog.hidden = true; pic.view.target = null; pic.advice(''); pic.stamp(''); const done = S.get('drumCheck'), s = Math.round(seconds(steps({ kick: kick() })) + 2);
    head(`${s} seconds. Six drums. One click.`);
    if (rig.problem || !rig.running) { sig = rig.phase + troubleKey(rig); pic.plan(!rig.running); if (rig.problem) { const t = trouble(ctx, leave); return set(t.copy, t.rows); } if (rig.phase === 'off') return set([h('div.dk-title.disp.misreg', null, 'The camera is off'), say('dk-p', 'I cannot check what I cannot see.')], [big('Turn it on', camera), big('Not now', leave, { cls: 'dk-quiet' })]); return set([h('div.dk-title.disp.misreg', null, rig.phase === 'asking' ? 'Chrome is asking' : 'Rubbing my eyes'), say('dk-p', rig.phase === 'asking' ? 'Top left of this window. Press "Allow".' : 'The camera is waking up.')], [big('Stop', leave, { cls: 'dk-quiet' })]); }
    sig = 'on'; pic.plan(false);
    set([h('div.dk-title.disp.misreg', null, 'Hit what I say'), say('dk-p', 'Pick up two sticks. Pens or wooden spoons will do, and so will empty hands. I draw you a pair, and the red tip is what hits.'), say('dk-p', 'Small hits will do. A hand\'s breadth is plenty. Stay on the click, and I learn how late your camera is.'), say('dk-p dim', done ? `Last time: ${done.offsetMs} ms late, give or take ${done.spreadMs ?? '?'}.` : 'You hear the click, not your drums. Those come after.')], [big('Start', () => run(), { cls: 'dk-go', legend: { confirm: 'Start' }, note: 'or both hands up' }), big(done ? 'Leave it as it is' : 'Skip it', done ? () => finish(ctx, params) : skip, { cls: 'dk-quiet' })]);
  };

  // ---------- the minute
  const lamp = h('div.dk-lamp', null, h('b')), when = h('div.dk-when.tape'), what = h('div.dk-what.disp.misreg'), how = h('div.dk-how.sten'), where = h('p.dk-p'), dots = h('div.dk-dots'), next = h('div.dk-next');
  async function run({ only = null, slow = false } = {}) {
    const me = ++token; if (!await needSound(ctx) || me !== token || !el.isConnected) return; app.audio?.menuMusic?.(false); click.open(); ctx.sfx('start', .6);
    bpm = slow ? 80 : BPM; foot = kick(); list = steps({ kick: foot, lefty: lefty(), only }); if (only) { frames = frames.filter(f => !pinned.some(p => only.includes(p.id) && f.t >= p.at && f.t < p.to + 700)); pinned = pinned.filter(p => !only.includes(p.id)); } else { frames = []; pinned = []; } if (!only || !tally) tally = new Tally({ delay: S.get('drumOffsetMs') || 130 }); else for (const id of only) tally.steps.delete(id);
    fpsSum = fpsN = 0; phase = 'run'; el.dataset.phase = phase; total = list.length; at = 0; beatNo = 0; lost = 0; prog.hidden = false; pic.advice(''); pic.stamp(''); help(true); fill(box, h('div.dk-run', null, h('div.row', null, when, next), what, how, where, h('div.dk-beat', null, lamp, dots))); focus.set([], 0); ctx.relegend(); start(performance.now() + 900);
  }
  /** Pin a step to the beat that starts at `t0` and hand it to the band. Speakers are late, so the next step is handed over well before its first beat. */
  const line = (i, t0) => { const s = pin(list[i], t0, bpm); click.play(s.clicks.filter(c => c.n < 0 || !s.quiet), { n0: beatNo, bass: !s.quiet }); beatNo += (s.lead ?? LEAD) + s.beats; return s; }, start = (t0) => { ahead = null; show(line(at, t0)); };
  const show = (s) => {
    cur = s; const col = s.lane === null ? '#efe6d2' : drumHex(s.lane, S.get('colorblind')); tally.begin(s); el.dataset.kind = s.kind; css(box, '--c', col);
    text(what, s.say); what.style.fontSize = fitSize(s.say, ctx.narrow ? 34 : 50, 'disp', ctx.narrow ? 11 : 14).toFixed(2) + 'rem'; text(how, s.sub); text(where, s.where); const n = list[at + 1]; text(next, n ? `Then: ${n.say.toLowerCase()}` : 'Last one'); pic.view.target = s.lane; s.last = -99;
    fill(dots, Array.from({ length: s.beats }, (_, i) => h('i', { class: s.hits.length ? s.kind === 'groove' && s.hits[i].lane === KICK ? 'k' : '' : 'wait' }))); replay(what, 'in');
  };
  const hits = rig.on('hit', (e) => { if (phase !== 'run' || !cur) return; const a = tally.add(e); if (a && a.index >= 0 && a.step.id === cur.id) dots.children[a.index]?.classList.add('hit'); });
  const exact = rig.on('settle', (h) => { if (phase === 'run') tally?.settle(h); }), help = (on) => rig.strike?.expect?.(on ? (ms, kick, taken) => phase === 'run' && !lost && !taken && tally ? tally.due(ms, kick, [cur, ahead]) : 0 : null);
  const got = rig.on('frame', (f) => { if (phase !== 'run') return; frames.push({ t: f.t, dt: f.dt, w: f.w, h: f.h, ok: f.ok, kp: Float32Array.from(f.kp), move: f.move && Float32Array.from(f.move), tip: f.tip && Float32Array.from(f.tip) }); if (f.dt > 0) { fpsSum += f.dt; fpsN++; } });
  const step = () => {
    const now = performance.now(), s = cur; click.poll(); if (!s) return; const k = Math.floor((now - s.at) / s.beat) - (s.lead ?? LEAD);
    // Gone, or the camera died: stop the band and take this step again when they are back.
    if (now - Math.max(rig.person, s.at - 500) > 1600 || rig.problem) { if (!lost) { lost = now; ahead = null; click.stop(); pic.view.target = null; text(when, 'Wait'); toggle(when, 'red', true); text(what, 'Where are you?'); what.style.fontSize = (ctx.narrow ? 6 : 8) + 'rem'; text(how, rig.problem ? rig.problem.title : 'Step back into the picture'); text(where, 'We take this one again when I can see you.'); text(lamp.firstChild, ''); toggle(lamp, 'now', false); } }
    if (lost) { if (!rig.problem && now - rig.person < 200 && now - rig.lastFrame < 300) { s.back ||= now; if (now - s.back > 900) { lost = 0; click.open(); frames = frames.filter(f => f.t < s.at || f.t > now); start(now + 500); } } else s.back = 0; return; }
    if (k !== s.last && now >= s.at) { s.last = k; const pre = k < 0; toggle(when, 'red', !pre); text(when, pre ? 'Coming up' : s.kind === 'still' || s.kind === 'up' ? 'Hold it' : 'Now'); text(lamp.firstChild, pre ? -k : s.quiet ? Math.max(1, s.beats - k) : k % 4 + 1); toggle(lamp, 'now', !pre); replay(lamp, 'beat'); if (k >= 0 && k < s.beats) dots.children[k]?.classList.add('gone'); }
    css(bar, 'transform', `scaleX(${Math.min(1, (at + Math.max(0, Math.min(1, (now - s.at) / (s.to - s.at)))) / total).toFixed(4)})`);
    if (!ahead && at + 1 < list.length && now >= s.to - 320) ahead = line(at + 1, s.to);
    if (now >= s.to) { pinned.push(s); at++; if (ahead) { const n = ahead; ahead = null; show(n); } else { cur = null; pic.view.target = null; const me = token; text(when, 'Done'); setTimeout(() => me === token && phase === 'run' && think(), 900); } }
  };
  async function think() {
    phase = 'think'; help(false); el.dataset.phase = phase; prog.hidden = true; const me = token; set([h('div.dk-title.disp.misreg', null, 'Doing the sums')]); app.audio?.menuMusic?.(true); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
    const plan = makePlan(pinned, { bpm, lefty: lefty(), kick: foot }); let fit = null; try { const f = app.drums?.fitSoundcheck; fit = f ? await f(frames, plan) : null; } catch (e) { console.error('soundcheck fit', e); } if (me !== token || !el.isConnected) return;
    const v = verdict(fit, tally, pinned, { fps: fpsN ? 1000 / (fpsSum / fpsN) : rig.fps, kick: foot, busy: rig.busy, chosen: S.get('drumKick') === 'key' }); if (v.grade !== 'no') keep(fit, v); result(v);
  }
  /** What is kept is numbers: a delay, a spread, where the pads hang. Never a picture, and the joints of the minute are dropped too. */
  const keep = (fit, v) => { S.set('drumOffsetMs', Math.max(-50, v.offsetMs)); S.set('drumCheck', { at: Date.now(), offsetMs: v.offsetMs, spreadMs: v.spreadMs, grade: v.grade, camera: rig.label, kick: foot, weak: v.rows.filter(r => r.state === 'weak' || r.state === 'lost').map(r => r.id) }); if (fit) { if (rig.strike) rig.strike.fit = fit; try { S.set('drumFit', JSON.parse(JSON.stringify(fit, (k, x) => ArrayBuffer.isView(x) ? Array.from(x) : x))); } catch { } } S.set('drumSkipped', false); pic.view.refit(); };

  // ---------- after
  const result = (v) => {
    phase = 'result'; el.dataset.phase = phase; const [title, quip] = GRADE[v.grade]; ctx.sfx(v.grade === 'no' ? 'deny' : 'stamp'); head(v.bad[2] ? 'And: ' + v.bad[2].text : quip); pic.view.target = null; pic.stamp(v.grade === 'great' ? 'Tight' : v.grade === 'fine' ? 'Passed' : '');
    const steady = v.spreadMs === null ? '' : v.spreadMs <= 16 ? 'steady as a landlord' : v.spreadMs <= 28 ? 'steady enough' : v.spreadMs <= 45 ? 'a bit loose' : 'all over the place';
    const facts = v.offsetMs === null ? null : h('div.dk-facts', null, h('div', null, h('b.sten', null, v.offsetMs, h('small', null, ' ms')), h('span', null, 'late, and corrected')), v.spreadMs === null ? null : h('div', null, h('b.sten', null, '±', v.spreadMs, h('small', null, ' ms')), h('span', null, steady)));
    const table = h('div.dk-seen', null, v.rows.map(r => h('div', { class: r.state, style: `--c:${drumHex(r.lane, S.get('colorblind'))}` }, h('i'), h('span', null, r.name), h('b', null, `${r.seen}/${r.asked}`))));
    const FIX = { camera, again: (b) => run({ only: b.only }), slow: () => run({ slow: true }), self: (b) => { S.set('drumKick', 'self'); ctx.toast('The kick plays itself now.', 'good'); result({ ...v, bad: v.bad.filter(x => x !== b), rows: v.rows.filter(r => r.lane !== KICK) }); }, kick: () => { S.set('drumKick', 'key'); bindKick(ctx).then(ok => { if (ok && phase === 'result') run({ only: ['kick'] }); }); }, key: () => bindKick(ctx).then(ok => { if (ok && phase === 'result') run({ only: ['kick'] }); }) };
    const fixes = v.bad.slice(0, 2).map(b => ({ el: h('div.opt.dk-row.dk-fix', null, mark('repeat'), h('div.grow', null, h('div.sten', null, b.label), h('div.dim.dk-why', null, b.text))), confirm: () => { ctx.sfx('confirm'); FIX[b.fix](b); }, ...(b.fix === 'self' ? { alt3: () => FIX.kick(b) } : {}), legend: { confirm: 'Fix it', ...(b.fix === 'self' ? { alt3: 'Kick with a key' } : {}) } }));
    const go = big(v.grade === 'no' ? 'Play anyway' : params.first ? 'Pick a song' : 'Done', () => { ctx.sfx('start'); if (v.grade === 'no') S.set('drumSkipped', true); finish(ctx, params); }, { cls: 'dk-go', legend: { confirm: params.first ? 'Pick a song' : 'Done' } }), again = big('The whole minute again', () => { ctx.sfx('confirm'); run(); }, { cls: 'dk-quiet' });
    const pad = big('Try it on the practice pad', () => ctx.router.go('drumpad', params, { replace: true }), { cls: 'dk-quiet' }); set([h('div.dk-title.disp.misreg', null, title), facts, table], v.grade === 'no' ? [...fixes, again, go] : [go, ...fixes, ...(fixes.length < 2 ? [pad] : []), again]);
  };

  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Soundcheck'), sub), h('div.cols.dk', null, pic.el, side), prog);
  const off = rig.on('change', () => { head(); const k = rig.running && !rig.problem ? 'on' : rig.phase + troubleKey(rig); if (phase === 'intro' && k !== sig) intro(); });
  intro();
  return onAir(ctx, {
    photo: pic, el, focus, enter: () => { if (rig.phase === 'off' && !rig.problem) rig.open({}); }, leave: () => { token++; help(false); click.stop(); hits(); got(); exact(); off(); frames = []; if (phase === 'run') app.audio?.menuMusic?.(true); },
    legend: () => phase === 'run' ? { back: 'Stop', alt2: 'Skip this one' } : phase === 'think' ? {} : { back: phase === 'intro' ? 'Back' : 'Start over', move: 'Choose', ...focus.current?.legend },
    nav: (d) => { if (phase !== 'run') return false; if (d === 'alt2' && cur && !lost) { ctx.sfx('toggle'); ahead = null; click.stop(); tally.steps.delete(cur.id); at++; if (at < list.length) { click.open(); start(performance.now() + 500); } else { cur = null; setTimeout(think, 200); } } return d !== 'back'; },
    back: () => { if (phase === 'intro') return false; token++; help(false); ahead = cur = null; click.stop(); ctx.sfx('back'); app.audio?.menuMusic?.(true); intro(); return true; }, tick: () => { if (phase === 'run') step(); },
    /** While the click runs the kit belongs to the soundcheck, not to the menu. */
    get handsFree() { return phase !== 'run' && phase !== 'think'; }, get upHint() { return phase === 'intro' && rig.running && !rig.problem ? 'Both hands up: start' : ''; }, handsUp: () => { if (phase === 'intro' && rig.running && !rig.problem) { run(); return true; } return false; }, get plan() { return cur; }, get phase() { return phase; },
  });
}
