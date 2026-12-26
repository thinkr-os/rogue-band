import { h, fill, text, css, toggle } from '../core/dom.js';
import { guitarArt } from '../art/guitar.js';
import { ic } from './common.js';
/**
 * Teaching an unknown guitar. While the wizard runs that guitar sends no menu input, so the only ways to steer from the instrument are the
 * two holds the wizard watches for itself: hold green = skip / yes / save, hold red = back / no / again.
 */
const PATIENCE = 45;
export function mapping(ctx, params = {}) {
  const inp = ctx.app.input, art = guitarArt(), w = inp?.beginMapping?.(params.deviceKey, { only: params.only || null });
  if (!w) { const f = ctx.focus(), b = h('div.opt.btn', null, 'Back to the guitar'); f.set([{ el: b, confirm: () => ctx.back() }]); return { el: h('div', null, h('div.center.grow', null, h('div.disp', { style: 'font-size:5.4rem' }, 'No guitar on the line'), h('p', { style: 'font-size:2rem;margin:1.4rem 0' }, 'Switch it on, press any fret, then try again.'), b)), focus: f, legend: () => ({ confirm: 'Back', back: 'Back' }) }; }
  const prompt = h('div.mp-prompt.sten'), hint = h('p.mp-hint'), err = h('div.mp-err.tape.red', { hidden: true }), caught = h('div.mp-caught.mark'), bar = h('i'), prog = h('div.mp-prog', null, bar), steps = h('ol.mp-steps'), rawB = h('div.mp-btns'), rawA = h('div.mp-axes'), holdG = h('i'), holdR = h('i'), hg = h('span'), hr = h('span'), hrB = h('b', null, 'Hold red'), holds = h('div.mp-holds', null, h('div.mp-hold', { style: '--c:var(--g)', 'data-act': 'confirm' }, h('b', null, 'Hold green'), hg, holdG), h('div.mp-hold', { style: '--c:var(--r)', 'data-act': 'back' }, hrB, hr, holdR));
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Teach Me'), h('div.sub', null, w.view.deviceName)), h('div.mp', null, h('div.mp-main', null, h('div.mp-say', null, prompt, hint, h('div.row', null, err, caught), prog), h('div.mp-gtr', null, art.el), h('div.mp-raw.paper.ink', null, h('div.sten', { style: 'font-size:1.7rem;color:var(--brass2)' }, 'What the guitar is saying'), h('div.mp-sig', null, rawB, rawA))), h('div.mp-side', null, h('div.paper.mp-list', { style: '--rot:.7deg' }, steps), holds)));
  const LIT = { green: 'g', red: 'r', yellow: 'y', blue: 'b', orange: 'o' };
  const VERB = { listen: ['Skip this one', 'Go back one'], release: ['', ''], offer: ['Yes, that is it', 'No, teach by hand'], test: ['Save it', 'Start over'], baseline: ['', ''], lost: ['', ''] };
  let ended = false, first = null, idle = 0, sig = '';
  const draw = (v = w.view) => {
    text(prompt, v.prompt); text(hint, v.hint); err.hidden = !v.error; text(err, v.error?.text || ''); text(caught, v.state === 'release' && v.caught ? `Got it: ${v.caught}` : ''); el.dataset.state = v.state; el.dataset.step = v.step || ''; el.dataset.device = v.deviceKey; const [g, r] = VERB[v.state] || ['', '']; text(hg, g); const lost = v.state === 'listen' && !v.canBack; if (lost !== first) { first = lost; idle = 0; } text(hrB, lost ? 'Hands off' : 'Hold red'); if (!lost) text(hr, r); toggle(holds, 'off', !g);
    art.ask(v.state === 'listen' || v.state === 'release' ? v.step : null); art.done(new Set(v.steps.filter(s => s.status === 'done').map(s => s.id)));
    fill(steps, v.steps.map(s => h('li', { class: s.status, style: LIT[s.id] ? `--c:var(--${LIT[s.id]})` : '' }, h('i.sw'), h('span.grow', null, s.label), s.status === 'done' ? [h('span.dim.src', null, s.source || ''), ic('check')] : s.status === 'skipped' ? h('span.dim', null, 'skipped') : null))); steps.querySelector('.current')?.scrollIntoView?.({ block: 'nearest' });
    toggle(prog, 'on', v.state === 'baseline' || v.step === 'tilt' || v.step === 'whammy'); ctx.relegend();
  };
  const done = () => { if (ended) return; ended = true; ctx.sfx('stamp'); ctx.toast(params.only ? 'Learned.' : 'Mapped. Go be terrible.', 'good'); setTimeout(() => ctx.router.id === 'mapping' && ctx.router.back(), 650); };
  const offs = [w.on('change', draw), w.on('caught', ({ control }) => { ctx.sfx('confirm'); art.flash(control); }), w.on('reject', () => ctx.sfx('deny')), w.on('done', done)];
  const btnEls = [], axEls = [];
  const signals = () => {
    const r = w.raw(ctx.narrow ? 20 : 28), B = r.buttons, A = r.axes.slice(0, 10);
    while (btnEls.length < B.length) { const e = h('span'); btnEls.push(e); rawB.append(e); } btnEls.forEach((e, i) => { const b = B[i]; css(e, 'display', b ? '' : 'none'); if (!b) return; text(e, b.label); toggle(e, 'on', b.on); toggle(e, 'known', !!b.control); });
    while (axEls.length < A.length) { const l = h('b'), n = h('i'), z = h('u'), e = h('div', null, l, h('div.ax', null, z, n)); e.l = l; e.n = n; e.z = z; axEls.push(e); rawA.append(e); } axEls.forEach((e, i) => { const a = A[i]; css(e, 'display', a ? '' : 'none'); if (!a) return; text(e.l, a.label); css(e.n, 'transform', `translateX(${(Math.max(-1.3, Math.min(1.3, a.value)) / 1.3 * 5.4 + 5.6).toFixed(2)}rem)`); css(e.z, 'transform', `translateX(${(Math.max(-1.3, Math.min(1.3, a.rest)) / 1.3 * 5.4 + 5.6).toFixed(2)}rem)`); toggle(e, 'on', Math.abs(a.value - a.rest) > .25); });
  };
  /** At the very first question no fret has a name yet, so nothing on the guitar can mean "leave". Whoever does nothing gets out. */
  const giveUp = (dt) => { if (!first && w.view.state !== 'lost') return; const l = Math.ceil(PATIENCE - idle), now = btnEls.map(e => +e.classList.contains('on')).join(''); idle = now === sig ? idle + dt : 0; sig = now; if (first) text(hr, idle > 6 ? `Leaves in ${l}` : 'Leaves by itself'); if (idle > PATIENCE) leave(); };
  const yes = () => { const s = w.view.state; if (s === 'listen') w.skip(); else if (s === 'offer') w.accept(); else if (s === 'test') w.finish(); else return; ctx.sfx('confirm'); }, no = () => { const s = w.view.state; if (s === 'offer') w.reject(); else if (s === 'test') w.restart(); else if (s === 'listen' && w.view.canBack) w.back(); else return leave(); ctx.sfx('back'); };
  const leave = () => { if (ended) return; ended = true; ctx.sfx('back'); w.cancel(); ctx.router.back(); };
  draw();
  return {
    el, backdrop: 'wall', leave: () => { offs.forEach(f => f?.()); if (!ended && !w.ended) w.cancel(); ended = true; },
    legend: () => { const v = w.view, [g, r] = VERB[v.state] || ['', '']; return { confirm: g && `Hold: ${g.toLowerCase()}`, back: v.state === 'baseline' || v.state === 'lost' ? 'Esc: leave' : v.state === 'listen' && !v.canBack ? 'Esc: leave' : r && `Hold: ${r.toLowerCase()}` }; },
    back: () => { no(); return true; }, nav: (d) => { if (d === 'confirm') { yes(); return true; } return d !== 'back'; }, key: (e) => { if (e.key === 'Escape') { leave(); return true; } return false; },
    tick: (dt) => { const l = w.live, now = performance.now(); signals(); giveUp(dt); if (ended) return; art.live({ mask: l.mask, strum: now - l.strumAt < 140 ? l.strum : 0, whammy: l.whammy, tilt: l.tilt, tiltActive: l.tiltActive, on: new Set(Object.keys(l.lit || {}).filter(k => l.lit[k])) }); css(bar, 'transform', `scaleX(${(w.progress || 0).toFixed(3)})`); const p = w.hold?.progress || 0, G = ['skip', 'accept', 'finish'].includes(w.hold?.action); css(holdG, 'transform', `scaleX(${(G ? p : 0).toFixed(3)})`); css(holdR, 'transform', `scaleX(${(first ? idle > 6 ? 1 - idle / PATIENCE : 0 : !G && w.hold?.action ? p : 0).toFixed(3)})`); },
  };
}
