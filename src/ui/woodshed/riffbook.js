import { h, fill, text } from '../core/dom.js';
import { cap, plural } from '../core/fmt.js';
import { safe, songMeta } from '../screens/common.js';
import { riffStrip, medal, MEDAL, train } from './notes.js';
const ORDER = ['bronze', 'silver', 'gold', 'villain'], MEM = { id: null }, bpm = (v) => `${Math.round(v)} bpm`;
/** Every riff that has a name, by technique, with the tempo each medal asks for. */
export function riffbook(ctx) {
  const T = ctx.app.trainer, listBox = h('div.scroll.fade-y.ws-rows'), side = h('div.paper.kraft.ws-file', { style: '--rot:.5deg' }), sub = h('div.sub'), focus = ctx.focus({ scroller: listBox, onChange: (it) => { MEM.id = it.r.id; page(it.r); } }); let groups = [];
  const page = (r) => {
    const f = safe(() => T.riff(r.id)), next = ORDER.find(m => r.record < r.medals[m] - .5), from = r.saved && r.song ? songMeta(ctx, r.song.songId) : null;
    fill(side, h('div.disp.ws-rname', { style: `font-size:${Math.min(5, 88 / Math.max(12, r.name.length)).toFixed(2)}rem` }, r.name), h('p.ws-say', null, from ? `From "${from.title}".` : r.blurb), h('div.ws-facts', null, [r.key, r.style && cap(r.style), f && plural(f.bars, 'bar'), bpm(r.bpm)].filter(Boolean).map(x => h('span', null, x))), f ? riffStrip(f, { height: 230 }) : null,
      h('div.ws-medals', null, ORDER.map(m => h('div', { class: r.record >= r.medals[m] - .5 ? 'got' : '' }, medal(m), h('b', null, MEDAL[m]), h('span', null, bpm(r.medals[m]))))), h('p.ws-rec.mark', null, r.record ? `Your record: ${bpm(r.record)}${next ? `. ${Math.ceil(r.medals[next] - r.record)} more for ${MEDAL[next].toLowerCase()}.` : '. Nothing left to prove.'}` : 'No record yet.'));
  };
  const drop = async (r) => { if (!await ctx.ask({ title: 'Tear it out?', text: `"${r.name}" leaves the book. The song stays.`, options: [{ label: 'Tear it out', value: true }, { label: 'Keep it', value: false }], initial: 1 })) return; T.removeRiff(r.id); ctx.sfx('rip'); draw(); };
  const draw = () => {
    const all = safe(() => T.book(), []) || [], got = all.filter(r => r.medal).length, els = [], items = []; let last = null; groups = []; text(sub, `${plural(all.length, 'riff')}, ${got ? plural(got, 'medal') : 'no medals yet'}. Play one clean at the speed on the medal.`);
    for (const r of all) { const g = r.saved ? 'From your songs' : cap(r.technique); if (g !== last) { last = g; groups.push(items.length); els.push(h('div.sten.ws-grp', null, g)); } const el = h('div.opt.ws-row', null, medal(r.medal), h('span.grow.nowrap.ws-nm', null, r.name), h('span.dim', null, r.record ? bpm(r.record) : bpm(r.bpm))); items.push({ el, r, confirm: () => train(ctx, { kind: 'book', id: r.id }), alt1: r.saved ? () => drop(r) : null, legend: { confirm: 'Play it', alt1: r.saved ? 'Tear it out' : '' } }); els.push(el); }
    fill(listBox, els); focus.set(items, Math.max(0, items.findIndex(i => i.r.id === MEM.id)));
  };
  const jump = (d) => { const i = groups.findLastIndex(g => g <= focus.index), j = (i + d + groups.length) % groups.length; focus.to(groups[j], { silent: true }); ctx.sfx('open'); ctx.relegend(); };
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Riff Book'), sub), h('div.cols.ws', null, listBox, side)); draw();
  return {
    el, focus, backdrop: 'wall', legend: () => ({ back: 'Back', alt2: 'Chapter back', alt3: 'Next chapter', move: 'Riffs', whammy: 'Scroll', ...focus.current?.legend }),
    nav: (d, info) => { if (d === 'alt3' || d === 'right') { jump(1); return true; } if (d === 'alt2' || d === 'left') { jump(-1); return true; } if ((d === 'up' || d === 'down') && info?.step > 1) { focus.move((d === 'up' ? -1 : 1) * info.step); return true; } return false; },
    whammy: (v, dt) => { acc += v * dt * 14; const n = Math.trunc(acc); if (n) { acc -= n; focus.move(n); } },
  };
}
let acc = 0;
