import { h, fill, text, css, toggle } from '../core/dom.js';
import { DIFFICULTIES, DIFF_NAME } from './common.js';
import { time, pct } from '../core/fmt.js';
/** Section blocks on a strip: width is length, ink is mastery, the red bracket is the loop. Shared with the bar shown while playing. */
export function sectionStrip(v, { labels = true } = {}) {
  const el = h('div.pr-strip'), loop = h('div.pr-loop'), D = v.duration || v.sections.at(-1)?.end || 1; for (const s of v.sections) el.append(h('div.pr-sec', { class: `k-${s.kind}`, style: { left: (s.start / D * 100).toFixed(2) + '%', width: Math.max(.4, (s.end - s.start) / D * 100 - .25).toFixed(2) + '%', '--m': (s.mastery || 0).toFixed(2) } }, h('i'), labels && (s.end - s.start) / D > .05 ? h('span.nowrap', null, s.name) : null)); el.append(loop);
  return { el, loop(a, b) { css(loop, 'left', (a / D * 100).toFixed(2) + '%'); css(loop, 'width', Math.max(.6, (b - a) / D * 100).toFixed(2) + '%'); }, select(from, to) { [...el.querySelectorAll('.pr-sec')].forEach((e, i) => toggle(e, 'sel', i >= from && i <= to)); } };
}
export function practice(ctx, params = {}) {
  const { app, S } = ctx, P = app.practice, meta = app.library.songs.find(s => s.id === (params.id || params.songId)), sub = h('div.sub'), box = h('div.pr'), focus = ctx.focus(); let v = null, strip = null, dead = false;
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Rehearsal'), sub), box);
  const lone = (big, small, label, go) => { const b = h('div.opt.btn', null, label); fill(box, h('div.center.grow', null, h('div.disp', { style: 'font-size:5.6rem' }, big), h('p', { style: 'font-size:2.1rem;margin:1.4rem 0;max-width:70rem' }, small), b)); focus.set([{ el: b, confirm: go, legend: { confirm: label } }]); ctx.relegend(); };
  const load = async () => {
    if (!meta || !P) return lone('Rehearse what?', 'That song is not in your library any more.', 'Pick another', () => ctx.go('library', { mode: 'practice' })); text(sub, `${meta.title}, ${meta.artist || 'unknown artist'}`);
    let chart = null; try { chart = await app.library.getChart(meta.id); } catch { } if (dead) return;
    if (!chart && app.analyse) { lone('Writing your part', 'About five seconds.', 'Wait for it', () => { }); try { chart = await app.analyse(meta.id); } catch (e) { ctx.toast(e.message, 'error'); } if (dead) return; }
    if (!chart) return lone('No part yet', 'The part is written the first time you play a song. Run it once from top to bottom, with nobody watching, and every section shows up here.', 'Play it through', () => ctx.play({ songId: meta.id, difficulty: S.get('lastDifficulty'), mode: 'practice', practice: { start: 0, end: meta.duration || 36000, rate: 1, autoSpeed: false, loop: true } }));
    v = P.open({ meta, chart, difficulty: params.difficulty || S.get('lastDifficulty'), drill: !!params.drill }); if (params.section !== undefined) v = P.select(params.section, params.to ?? params.section); if (params.start !== undefined) v = P.setLoop(params.start, params.end); build(0, chart);
  };
  const build = (at, chart) => {
    strip = sectionStrip(v); const L = () => v.loop, n = v.sections.length, beat = 60 / (chart.tempo?.bpm || 120), val = (fn) => { const b = h('span.val'); b._fn = fn; return b; };
    const range = (a, b) => { v = P.select(a, b); ctx.sfx('slider'); draw(); }, from = () => L().from >= 0 ? L().from : v.sections.findLastIndex(s => s.start <= L().start + .05), to = () => L().to >= 0 ? L().to : Math.max(from(), v.sections.findLastIndex(s => s.start < L().end - .05)), nudge = (a, b) => { v = P.setLoop(Math.max(0, L().start + a), L().end + b); ctx.sfx('slider'); draw(); };
    const speed = (d) => { const old = v.speed; v = P.setSpeed(v.speed + d); ctx.sfx(old === v.speed ? 'deny' : 'slider'); draw(); };
    const row = (label, valFn, note, o) => { const b = val(valFn), nn = note ? h('span.dim.nowrap') : null; if (nn) nn._fn = note; return { el: h('div.opt', null, h('span.lab', null, label), b, nn), vals: [b, nn], ...o }; };
    const rows = [
      { el: h('div.opt.btn.pr-go', null, 'Start the loop'), confirm: () => ctx.play(P.request()), legend: { confirm: 'Start' } },
      row('From', () => v.sections[from()]?.name, () => time(L().start), { confirm: () => range((from() + 1) % n, Math.max((from() + 1) % n, to())), alt1: () => range(Math.max(0, from() - 1), to()), alt2: () => range(Math.min(n - 1, from() + 1), Math.max(to(), Math.min(n - 1, from() + 1))), legend: { confirm: 'Next', alt1: 'Earlier', alt2: 'Later' } }),
      row('To', () => v.sections[to()]?.name, () => time(L().end), { confirm: () => range(from(), to() + 1 < n ? to() + 1 : from()), alt1: () => range(Math.min(from(), Math.max(0, to() - 1)), Math.max(0, to() - 1)), alt2: () => range(from(), Math.min(n - 1, to() + 1)), legend: { confirm: 'Next', alt1: 'Earlier', alt2: 'Later' } }),
      row('Start on the beat', () => time(L().start), () => 'one beat at a time', { confirm: () => nudge(beat, 0), alt1: () => nudge(-beat, 0), alt2: () => nudge(beat, 0), legend: { confirm: 'Later', alt1: 'Earlier', alt2: 'Later' } }),
      row('End on the beat', () => time(L().end), () => 'one beat at a time', { confirm: () => nudge(0, beat), alt1: () => nudge(0, -beat), alt2: () => nudge(0, beat), legend: { confirm: 'Later', alt1: 'Earlier', alt2: 'Later' } }),
      row('Speed', () => v.speedText, () => v.speed < 1 ? 'same pitch, slower' : 'as recorded', { confirm: () => speed(v.speed >= 1 ? v.minSpeed - 1 : .05), alt1: () => speed(-.05), alt2: () => speed(.05), legend: { confirm: 'Faster', alt1: 'Slower', alt2: 'Faster' } }),
      row('Speed up by itself', () => v.auto.on ? 'Yes' : 'No', () => v.auto.text, { confirm: () => { v = P.setAuto(!v.auto.on); ctx.sfx('toggle'); draw(); }, legend: { confirm: 'Switch' } }),
      row('Difficulty', () => DIFF_NAME[v.difficulty], () => '', { confirm: () => diff(1), alt1: () => diff(-1), alt2: () => diff(1), legend: { confirm: 'Next', alt1: 'Easier', alt2: 'Harder' } }),
      row('Drill my mistakes', () => v.drills.length ? `${v.drill >= 0 ? v.drill + 1 : 1} of ${v.drills.length}` : 'Nothing on file', () => v.drills[Math.max(0, v.drill)]?.text || 'play the song once first', { confirm: () => { v = P.nextDrill(); ctx.sfx('stamp'); draw(); }, disabled: () => !v.drills.length, denied: () => ctx.toast('No misses on file. Play the song once, badly if you can.'), legend: { confirm: 'Next drill' } }),
    ];
    const diff = (d) => { const q = DIFFICULTIES[(DIFFICULTIES.indexOf(v.difficulty) + d + 5) % 5]; S.set('lastDifficulty', q); v = P.open({ meta, chart, difficulty: q }); ctx.sfx('toggle'); build(focus.index, chart); };
    const info = h('div.pr-info.paper'), adv = h('p.pr-adv'); const draw = () => {
      for (const r of rows) for (const b of r.vals || []) if (b) text(b, b._fn() || ''); strip.loop(L().start, L().end); strip.select(L().from, L().to); const s = v.sections[from()];
      fill(info, h('div.sten', { style: 'font-size:2.6rem' }, L().label), h('div.row', { style: 'gap:2rem;margin:.6rem 0 .8rem' }, h('b.pr-big', null, time(L().end - L().start)), h('span.dim', null, `${v.sections.filter((x, i) => i >= from() && i <= to()).reduce((a, x) => a + x.notes, 0)} notes`)), from() === to() && s ? [h('div.kv', null, h('span.dim', null, 'How well you know it'), h('b', null, s.masteryText)), h('div.kv', null, h('span.dim', null, 'Best pass'), h('b', null, s.best === null ? 'none yet' : `${Math.round(s.best)}%`)), h('div.kv', null, h('span.dim', null, 'Clean at'), h('b', null, s.bestSpeed ? pct(s.bestSpeed) + ' speed' : 'no speed yet'))] : h('div.kv', null, h('span.dim', null, 'How well you know it'), h('b', null, v.masteryText)));
      text(adv, v.advice); ctx.relegend();
    };
    fill(box, h('div.pr-top', null, strip.el), h('div.cols', null, h('div.pr-rows', null, rows.map(r => r.el)), h('div.pr-side', null, info, adv))); focus.set(rows, at || 0); draw();
  };
  load();
  return { el, focus, backdrop: 'wall', repeat: new Set(['alt1', 'alt2']), leave: () => { dead = true; }, legend: () => ({ back: 'Back', move: 'Settings', ...focus.current?.legend }) };
}
