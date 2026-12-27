import { h, svg, fill, text, css } from '../core/dom.js';
import { Digits } from '../core/digits.js';
import { typeset, breakLines, fitSize, em } from '../art/posters.js';
import { heroPortrait } from '../art/illustrations.js';
import { playerPortrait } from '../art/goods.js';
import { num, time, plural, signedMs, mult } from '../core/fmt.js';
import { safe, ic, icf, stars as starRow, DIFF_NAME, meter, seatNames } from './common.js';
import { trained, hasShed, train } from '../woodshed/index.js';
import { sectionBars, roomBars, timingPlot, receipt, sticker, vsTable } from './results-parts.js';
const FALLBACK = ['Nobody Was Hurt. Shame.', 'Local Rogue Plays Song'], fmtP = (v) => v.toFixed(1) + '%';
/**
 * The morning paper. Everything lands in order (headline, score, stars, evidence, money, prizes) in about three seconds; any fret skips to the end.
 * params: the app's results event {request, meta, chart, results, failed, winner, rewards}.
 */
export function results(ctx, params = {}) {
  if (params.training) return trained(ctx, params);
  const { app, S } = ctx, d = params.results ? params : app.lastResults || {}, rq = d.request || {}, r = d.results?.[0]; if (!r) { const f = ctx.focus(), b = h('div.opt.btn', null, 'To the menu'); f.set([{ el: b, confirm: () => app.quit() }]); return { el: h('div', null, h('div.center.grow', null, h('div.disp', { style: 'font-size:6rem' }, 'Nothing to report'), b)), focus: f, legend: () => ({ confirm: 'Menu' }), back: () => { app.quit(); return true; } }; }
  const o = d.rewards || {}, m = d.meta || {}, failed = !!d.failed, w = d.winner, two = d.results.length > 1, hero = rq.rival, coop = w?.mode === 'coop', narrow = ctx.narrow, tutorial = rq.mode === 'tutorial';
  const names = two ? seatNames(app, rq) : [], raid = r.raid || (rq.raid ? safe(() => app.raid?.finish?.()) : null) || null, K = raid?.busted ? raid.killer : null;
  const won = w ? (coop ? !w.failed : w.winner === 0) : !failed, bad = failed || (hero && !won), score = coop ? w.score : r.score, starN = coop ? w.stars : r.stars;
  const headline = o.headline || (two && !hero && !coop ? (w?.winner === -1 || w?.winner === null || w?.winner === undefined ? 'Dead Heat' : `${names[w.winner]} Wins`) : coop ? (failed ? 'Both of You, Out' : 'Partners in Noise') : tutorial ? 'That Is How It Is Done' : failed ? 'Show Cancelled' : FALLBACK[Math.floor(Math.random() * 2)]);
  const steps = []; let clock = 0, next = 0, skipped = false; const at = (dt, f) => { clock += dt; steps.push([clock, f]); };

  // ---- front page
  const W = narrow ? 31 : 37, faces = two && !coop, L = breakLines(headline, headline.length > 16 && !faces ? 2 : 1), digits = new Digits(10, 'sten'), starEls = Array.from({ length: 5 }, () => h('span', null, ic('star'))), stat = (k, v) => h('div', null, h('b', null, v), h('span', null, k));
  const share = w?.mode === 'duel' && w.share ? w.share.map(v => fmtP(v * 100)) : null;
  const terms = [r.difficulties?.length > 1 ? `${r.difficulties.map(x => DIFF_NAME[x]).join(', then ')}, counts as ${DIFF_NAME[r.difficulty]}` : DIFF_NAME[r.difficulty] || '', r.modifiers?.length ? `Contracts ${mult(r.modMult)}` : '', rq.context?.title || ''].filter(Boolean);
  const front = h('div.rs-front.paper', { class: bad ? 'red' : '', style: '--rot:-1.2deg' }, h('div.rs-top.sten', null, h('span', null, 'The Goodwell Gazette'), h('span', null, failed ? 'Final edition' : 'Late edition')), h('hr.rule'), h('div.rs-head', null, L.map(l => h('div.disp.misreg', { style: `font-size:${fitSize(l, W, 'disp', L.length > 1 ? 6.6 : 8.4).toFixed(2)}rem` }, l))), o.quip ? h('p.rs-quip', null, o.quip) : null, h('hr.rule'),
    h('div.rs-song', { class: r.fc && !failed ? 'fc' : '' }, r.fc && !failed ? h('div.stamp.rs-fc', { style: '--rot:-7deg' }, r.gold ? 'Flawless' : 'Full combo') : null, h('b.nowrap', null, m.title || ''), h('div.dim.nowrap', null, [m.artist, ...terms].filter(Boolean).join(' · '))), two && !coop ? h('div.rs-faces', null, d.results.map((x, i) => h('div', { class: w?.winner === i ? 'win' : '' }, svg(i === 0 ? playerPortrait(app) : heroPortrait(hero?.id || 'dex')), h('b.nowrap', null, names[i]), h('div.sten', { style: 'font-size:2.6rem' }, share ? share[i] : num(x.score)), starRow(x.stars, { size: '1.6rem' }), w?.winner === i ? h('div.stamp', { style: '--rot:-9deg' }, 'Winner') : null))) : [h('div.rs-stars', { class: starN > 5 ? 'gold' : '' }, starEls), h('div.rs-score', null, digits.el), h('div.rs-high.mark', null, raid ? K ? `${K.by.replace(': ', ', with ')}, at ${time(K.t)}.` : '' : failed ? `Booed off at ${time(r.failedAt)}, ${Math.round(Math.max(0, r.failedAt) / (d.chart?.duration || r.duration || 1) * 100)}% of the way through.` : o.highScore?.text || (r.assisted ? 'The crew helped.' : ''))],
    h('div.rs-stats', null, stat('notes hit', fmtP(coop ? w.percent : r.percent)), stat('best streak', num(r.bestStreak)), ...(raid ? [stat(raid.kills.length === 1 ? 'foe down' : 'foes down', num(raid.kills.length)), stat('swag', (raid.swag > 0 ? '+' : '') + num(Math.round(raid.swag)))] : [stat('perfect', num(r.perfects)), stat(r.misses === 1 ? 'miss' : 'misses', num(r.misses))])), h('i.scrap', { style: 'top:-2.1rem;left:40%;transform:rotate(-3deg)' }));
  digits.set('0');
  let roll = null; at(.25, () => { roll = { t: 0, dur: skipped ? 0 : .9 }; }); if (!two || coop) for (let i = 0; i < Math.min(5, starN); i++) at(i ? .2 : .35, () => { starEls[i].classList.add('on'); if (!skipped) ctx.sfx('star', .7 + i * .08); });

  // ---- evidence
  const pw = (i) => (d.results[i]?.powersUsed || []).length, table = two ? vsTable([...(share ? [['against par', w.share[0] * 100, w.share[1] * 100, fmtP]] : []), ['score', r.score, d.results[1].score], ['notes hit', r.percent, d.results[1].percent, fmtP], ['best streak', r.bestStreak, d.results[1].bestStreak], ['perfect', r.perfects, d.results[1].perfects], ...(w?.mode === 'battle' ? [['powers landed', w.landed?.[0] ?? pw(0), w.landed?.[1] ?? pw(1)]] : [])], names) : null;
  const charts = [table, raid ? roomBars(raid) : sectionBars(r, d.chart?.duration), timingPlot(r.timing)].filter(Boolean), mid = h('div.rs-mid.paper.ink', { class: two ? 'two' : '' }, charts); charts.forEach((c, i) => { if (c !== table) at(i ? .22 : .3, () => c.classList.add('go')); });

  // ---- money, reputation, what it meant
  const till = o.cash?.lines?.length ? receipt(o.cash) : null, meaning = o.mode ? h('div.rs-mode', { class: o.mode.good ? '' : 'bad' }, h('div.sten', null, o.mode.title), (o.mode.lines || []).slice(0, 4).map(l => h('div', null, l)), o.mode.kind === 'heist' && o.mode.coverMax ? h('div.rs-cover', null, h('span', null, `Morale ${o.mode.cover} of ${o.mode.coverMax}`), meter(o.mode.cover / o.mode.coverMax, o.mode.cover / o.mode.coverMax < .35 ? 'var(--blood)' : 'var(--bone)')) : null) : null;
  if (till) { for (const f of till.lines) at(.13, () => { f(); if (!skipped) ctx.sfx('tick'); }); at(.12, () => { till.done(); if (!skipped) ctx.sfx('cash'); }); }
  const x = o.xp, a = x?.after, xm = h('i'), xt = h('span'), rep = a ? h('div.rs-rep', null, h('div.row', null, h('b', null, `Level ${a.level}`), h('span.grow.nowrap', null, a.rank), h('span.brass', null, `+${num(x.total)}`)), h('div.meter', null, xm), xt) : null;
  if (rep) { css(xm, '--v', x.before.level === a.level ? (x.before.progress || 0).toFixed(3) : '0'); text(xt, a.nextUnlock || ''); at(.15, () => css(xm, '--v', (a.progress || 0).toFixed(3))); }

  // ---- prizes
  const prizes = [...(x?.levelUps || []).map(l => ({ icon: 'crown', name: `Level ${l.level}`, note: l.rank, cls: 'red', snd: 'levelUp' })), ...(o.unlocks || []).map(u => ({ icon: u.kind === 'district' ? 'map' : u.kind === 'item' ? 'bag' : 'star', name: u.name, note: u.text, cls: 'brass', snd: 'unlock' })), ...(o.achievements || []).map(v => ({ icon: 'trophy', name: v.name, note: v.text, cls: 'brass', snd: 'unlock' })), ...(o.goals || []).map(g => ({ icon: 'check', name: 'Side bet won', note: g.text, cls: 'kraft' })), ...(r.medals || []).map(v => ({ icon: 'badge', name: v.name, note: v.blurb, cls: '' }))];
  if (narrow) at(0, () => squeeze()); // the takings are complete here and no prize is showing yet
  const shown = prizes.slice(0, narrow ? 3 : 4), rack = h('div.rs-rack'); shown.forEach((p, i) => { const e = sticker(p); e.style.setProperty('--rot', ((i % 2 ? 1 : -1) * (.8 + i * .3)).toFixed(1) + 'deg'); e.classList.add('wait'); rack.append(e); at(.16, () => { e.classList.remove('wait'); if (!skipped && e.isConnected) ctx.sfx(p.snd || 'stamp', .7); }); }); const more = h('div.rs-more.mark.wait'), count = (n) => { more.hidden = n >= prizes.length; text(more, n ? `and ${plural(prizes.length - n, 'more prize')}` : `${plural(prizes.length, 'prize')} won`); }; rack.append(more); count(shown.length); if (prizes.length) at(.1, () => more.classList.remove('wait'));

  // ---- what now
  const leaveTo = (ids, p) => { app.quit(); if (ids) ctx.reset(ids, p); };
  const run = (act) => {
    if (act.type === 'replay') { ctx.sfx('start'); return app.restart(); } if (act.type === 'play') { ctx.play(act.request); return; } if (act.type === 'practice') { ctx.sfx('confirm'); return leaveTo(['menu', { id: 'practice', params: { id: act.args?.songId, ...act.args } }]); }
    if (act.type === 'train') return train(ctx, act.plan); ctx.sfx('confirm'); leaveTo(act.screen && act.screen !== 'menu' ? ['menu', { id: act.screen, params: act.args }] : ['menu']);
  };
  const fix = r.timing?.hint && rq.mode !== 'live' ? Math.round(r.timing.hint) : 0, now = S.get('audioOffsetMs') || 0, LABEL = { replay: 'Again', play: 'Play', practice: 'Rehearse', screen: 'Go', train: 'Train it' };
  let nx = (o.next || []).slice(0, 4); if (!nx.length) nx = tutorial ? [{ id: 'q', label: 'Pick a real song', action: { type: 'screen', screen: 'library' } }, { id: 'r', label: 'Once more', action: { type: 'replay' } }] : [{ id: 'r', label: failed ? 'Try that again' : 'Play it again', action: { type: rq.mode === 'live' ? 'screen' : 'replay', screen: 'live' } }];
  // The combination that lost this one, one press away from being trained.
  const foe = (failed || raid?.busted) && !two && hasShed(app) && !['tutorial', 'demo', 'live'].includes(rq.mode) ? safe(() => app.trainer.blame()) : null; if (foe) { nx.splice(1, 0, { id: 'foe', label: `Train what beat you: ${foe.name}`, action: { type: 'train', plan: { kind: 'combos', ids: [foe.id], minutes: 6, difficulty: r.difficulty } } }); nx.length = Math.min(nx.length, 4); }
  const home = rq.context?.kind === 'heist' ? null : { el: h('div.opt.rs-act', null, 'Leave'), confirm: () => { ctx.sfx('back'); app.quit(); }, legend: { confirm: 'Leave' } };
  const fixEl = fix ? { el: h('div.opt.rs-act', null, h('span.grow', null, `Fix the timing by ${signedMs(fix)}`)), confirm() { S.set('audioOffsetMs', now + fix); ctx.sfx('stamp'); fill(fixEl.el, h('span.grow', null, `Sound delay is now ${signedMs(now + fix)}`), ic('check')); fixEl.confirm = () => ctx.sfx('deny'); }, legend: { confirm: 'Fix it' } } : null;
  const items = [...nx.map((n, i) => ({ el: h('div.opt.rs-act', { class: i ? '' : 'first' }, h('span.grow', null, n.label)), confirm: () => run(n.action), legend: { confirm: LABEL[n.action.type] || 'Go' } })), fixEl, home].filter(Boolean), acts = h('div.rs-acts', null, items.map(i => i.el)), focus = ctx.focus();
  // At 16:9 the money and what comes next share one column: what the night meant goes under the evidence, and prizes make room until the rest fits.
  const low = narrow && !two && meaning; if (low) mid.append(meaning); const money = h('div.rs-money', null, till?.el, rep, narrow ? null : meaning), sheet = h('div.rs', null, front, mid, money, h('div.rs-act-col', null, narrow && !low ? meaning : null, rack, acts)), el = h('div', { class: 'reveal' }, sheet);
  const ends = (e) => e.offsetTop + e.offsetHeight, squeeze = () => { const last = money.lastElementChild; let n = shown.length; while (last && n > 0 && ends(last) > ends(money) + 2) { rack.children[--n].remove(); count(n); } if (last && ends(last) > ends(money) + 2) sheet.classList.add('tight'); };
  at(.1, () => { acts.classList.add('go'); });
  focus.set(items, 0); const finish = () => { if (next >= steps.length && !roll) return false; skipped = true; el.classList.add('skipped'); while (next < steps.length) steps[next++][1](); digits.set(num(score)); roll = null; return true; };
  let t = -.15; ctx.sfx(failed ? 'rip' : 'stamp');
  return {
    el, focus, backdrop: 'wall', legend: () => next < steps.length ? { confirm: 'Skip to the end' } : { back: home ? 'Leave' : '', move: 'What now', ...focus.current?.legend },
    nav: (dir) => { if (finish()) { ctx.relegend(); return dir === 'confirm' || dir === 'back'; } return false; }, back: () => { if (home) home.confirm(); else ctx.sfx('deny'); return true; },
    tick: (dt) => { t += dt; let hit = false; while (next < steps.length && steps[next][0] <= t) { steps[next++][1](); hit = true; } if (hit && next >= steps.length) ctx.relegend(); if (roll) { roll.t += dt; const k = roll.dur ? Math.min(1, roll.t / roll.dur) : 1; digits.set(num(score * (1 - (1 - k) ** 3))); if (k >= 1) roll = null; } },
  };
}
