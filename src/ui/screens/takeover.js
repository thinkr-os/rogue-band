import { h, svg, svgEl, fill, text, toggle } from '../core/dom.js';
import { cityMap, PINS } from '../art/citymap.js';
import { heroPortrait, venueArt } from '../art/illustrations.js';
import { typeset } from '../art/posters.js';
import { iconMarkup } from '../art/icons.js';
import { num } from '../core/fmt.js';
import { DIFFICULTIES, DIFF_NAME, skulls, stars, safe, ic, purse, rot } from './common.js';
/** Takeover: the plan on the wall. Map on the left, tonight's poster in the middle, the deal for one gig on the right. */
const MEM = { d: null, gig: {} };
export function takeover(ctx, params = {}) {
  const career = ctx.app.career; let v = safe(() => career.view()) || { empty: true, districts: [], text: 'The posters are missing.' }, di = 0, rider = false;
  const purseEl = purse(ctx), sub = h('div.sub');
  if (v.empty) { const f = ctx.focus(); const b = h('div.opt.btn', null, 'Add some music'); f.set([{ el: b, confirm: () => ctx.go('music') }]); return { el: h('div', null, h('header.head', null, h('h1.misreg', null, 'The Come Up')), h('div.center.grow', null, h('div.disp', { style: 'font-size:5rem;max-width:80rem' }, v.text), h('div', { style: 'margin-top:2rem' }, b))), focus: f, legend: () => ({ confirm: 'Add music', back: 'Back' }) }; }
  const map = svg(cityMap()), pins = [], NS = 'http://www.w3.org/2000/svg';
  const yarn = svgEl('path', { fill: 'none', stroke: 'var(--i2)', 'stroke-width': 4, 'stroke-linecap': 'round', class: 'yarn' }); map.append(yarn);
  v.districts.forEach((d, i) => { const [x, y] = PINS[i] || [240, 220], g = document.createElementNS(NS, 'g'); g.setAttribute('transform', `translate(${x} ${y})`); g.setAttribute('class', 'pin'); g.innerHTML = `<g class="p"><circle r="17"/><text y="7">${i + 1}</text></g>`; map.append(g); pins.push(g); g.addEventListener('click', () => pickDistrict(i)); });
  const label = h('div.tk-label.tape'), mapPaper = h('div.tk-map.paper.kraft.slap', { style: '--rot:-1.6deg' }, map, label, h('i.scrap', { style: 'top:-2rem;left:-1.4rem;transform:rotate(-38deg)' }), h('i.scrap', { style: 'top:-1.8rem;right:-1.6rem;transform:rotate(36deg)' }));
  const headBox = h('div.tk-head'), listBox = h('div.tk-list'), gate = h('div.tk-gate'), poster = h('div.tk-poster.paper.on-bone', null, headBox, h('hr.rule'), listBox, gate), deal = h('div.tk-deal.paper.ink');
  const focus = ctx.focus({});
  const gigRow = (g) => {
    const boss = g.kind === 'boss', row = h('div.tk-gig.opt', { class: `${g.state} ${g.kind}` }, h('div.no.disp', null, g.state === 'locked' ? ic('lock') : boss ? ic('swords') : g.kind === 'encore' ? ic('flame') : ''), h('div.grow', null, h('div.nm.nowrap', null, g.name), h('div.sg.nowrap.dim', null, g.song ? `${g.song.title}, ${g.song.artist}` : 'To be announced')), g.state === 'cleared' ? (boss ? h('span.mine.sten', null, 'Beaten') : stars(g.stars)) : g.rider && g.state === 'open' ? h('span.dim', { title: 'Has a rider' }, ic('quill')) : null);
    return { el: row, g, disabled: () => g.state === 'locked', denied: () => ctx.toast(g.lockText || 'Not open yet.', 'warn'), confirm: () => play(g), focus: () => { rider = false; MEM.gig[v.districts[di].id] = g.id; drawDeal(g); }, legend: {} };
  };
  const drawDeal = (g) => {
    const d = v.districts[di], boss = g.kind === 'boss', s = g.song;
    fill(deal, boss ? h('div.tk-hero', null, h('div.face.paper', null, svg(heroPortrait(d.hero.id))), h('div', null, h('div.sten', { style: 'font-size:2.7rem' }, d.hero.name), h('div.mark.brass', { style: 'font-size:1.9rem;margin-top:.5rem' }, d.hero.title))) : h('div.sten.tk-what', null, g.kind === 'encore' ? 'The encore' : g.name),
      boss ? h('p.taunt', null, d.hero.taunt) : null,
      s ? h('div.tk-song', null, h('div.tt', null, s.title), h('div.dim', null, `${s.artist} · ${s.length}`), h('div.row', { style: 'margin-top:.6rem' }, skulls(s.rating, { size: '2.1rem' }), h('span.dim', null, s.ratingText))) : h('p.dim', null, g.lockText || ''),
      g.state === 'locked' ? h('div.tk-line.lockd', null, ic('lock'), h('span', null, g.lockText)) : null,
      h('div.tk-line', null, ic('cash'), h('span', null, boss ? `The fee: ${g.payText}` : `At the door: ${g.payText}`)),
      g.hustle ? h('div.tk-line', { class: g.hustle.done ? 'done' : '' }, ic(g.hustle.done ? 'check' : 'star'), h('span', null, `Side hustle: ${g.hustle.text}`), h('b', null, g.hustle.cashText || '$' + num(g.hustle.cash))) : null,
      g.twist ? h('div.tk-line', null, ic('dice'), h('span', null, h('b', null, g.twist.name + '. '), g.twist.text)) : null,
      g.rider && g.state !== 'locked' ? h('div.tk-line.rider', { class: rider ? 'on' : '' }, ic('quill'), h('span', null, h('b', null, `Rider: ${g.rider.name}. `), g.rider.text), h('b', null, '+$' + num(g.rider.cash))) : null, rider ? h('div.stamp.blood.hit', { style: 'font-size:2.6rem;--rot:-7deg;align-self:flex-end' }, 'Signed') : null,
      g.score ? h('div.tk-line.dim', null, h('span', null, `Your best: ${num(g.score)}${g.fc ? ', full combo' : ''}`)) : null, g.note ? h('p.mark.note', null, g.note) : null);
  };
  const pickDistrict = (i, keep) => {
    di = (i + v.districts.length) % v.districts.length; const d = v.districts[di]; MEM.d = d.id; pins.forEach((p, k) => p.setAttribute('class', `pin ${v.districts[k].state}${k === di ? ' on' : ''}`)); const upto = v.districts.findIndex(x => x.state === 'locked'), n = upto < 0 ? PINS.length : upto; let path = ''; for (let k = 0; k < n; k++) { const [x, y] = PINS[k]; if (!k) path = `M${x} ${y}`; else { const [a, b] = PINS[k - 1]; path += `Q${(a + x) / 2 + 8} ${(b + y) / 2 + 20} ${x} ${y}`; } } yarn.setAttribute('d', path);
    text(label, d.name); const W = ctx.narrow ? 28.5 : 41;
    fill(headBox, h('div.row.sten.tk-top', null, h('span', null, d.vibe), h('span.blood', null, d.state === 'taken' ? 'Yours' : d.state === 'locked' ? 'Not yet' : `${d.stars} of ${d.starsMax} stars`)), typeset(d.venueName, W, { maxLines: 1, maxSize: 7.4, minSize: 3 }), h('p.blurb', null, d.blurb));
    const rows = [...d.gigs, d.encore, d.boss].map(gigRow); fill(listBox, rows.map(r => r.el)); toggle(poster, 'locked', d.state === 'locked'); if (d.state === 'taken') headBox.append(h('div.stamp.blood.tk-taken', { style: '--rot:-9deg' }, 'Won over')); fill(gate, d.state === 'locked' ? h('span', null, ic('lock'), d.lockText) : d.state === 'taken' ? h('span.mark', null, `Trophy: ${d.prize.split('. ')[0]}`) : h('span', null, d.gate.text));
    let at = rows.findIndex(r => r.g.id === (keep || MEM.gig[d.id])); if (at < 0) at = Math.max(0, rows.findIndex(r => r.g.state === 'open')); focus.set(rows, at); text(sub, `${v.taken} of ${v.total} districts. ${v.stars} stars. ${DIFF_NAME[v.difficulty] || v.difficulty}.`);
  };
  const refresh = () => { v = career.view(); pickDistrict(di, focus.current?.g.id); };
  const play = (g) => { const r = safe(() => career.request(g.id, { rider })); if (r) ctx.play(r); else ctx.toast(g.lockText || 'That show cannot go on. Try swapping the song.', 'warn'); };
  const say = (r) => { ctx.toast(r?.text, r?.ok ? 'good' : 'warn'); ctx.sfx(r?.ok ? 'cash' : 'deny'); refresh(); };
  const deals = async () => {
    const g = focus.current?.g, d = v.districts[di]; if (!g) return; ctx.sfx('open');
    const o = [g.rider && g.state !== 'locked' ? { label: rider ? 'Tear up the rider' : `Sign the rider: ${g.rider.name}`, value: 'rider', note: rider ? '' : `+$${num(g.rider.cash)}` } : null, g.canSwap ? { label: 'Ask for a different song', value: 'swap', note: g.swapsLeft ? `${g.swapsLeft} free` : 'costs money' } : null, d.gate?.bribe ? { label: 'Take the promoter to dinner', value: 'bribe', note: `$${num(d.gate.bribe)}, opens the encore` } : null, d.hero.walkover ? { label: `Send ${d.hero.name} the wrong address`, value: 'walkover', note: 'wins the district, not the glory' } : null, { label: 'Change difficulty', value: 'diff', note: DIFF_NAME[v.difficulty] }, { label: 'Never mind', value: null }].filter(Boolean);
    const a = await ctx.ask({ title: 'Make a deal', stock: 'kraft', options: o }); if (a === 'rider') { rider = !rider; ctx.sfx('stamp'); drawDeal(g); ctx.relegend(); } else if (a === 'swap') say(career.swap(g.id)); else if (a === 'bribe') say(career.bribe(d.id)); else if (a === 'walkover') say(career.walkover(d.id)); else if (a === 'diff') { const x = await ctx.ask({ title: 'How brave tonight?', options: DIFFICULTIES.map(q => ({ label: DIFF_NAME[q], value: q })), cancel: null, initial: DIFFICULTIES.indexOf(v.difficulty) }); if (x) { career.setDifficulty(x); refresh(); } }
  };
  const story = async () => { const s = safe(() => career.pendingStory()); if (!s || !el.isConnected) return; const d = v.districts.find(x => x.id === s.districtId), hero = s.beat === 'boss' || s.beat === 'win'; career.markSeen(s.districtId, s.beat); await ctx.ask({ title: s.title, body: h('div.tk-story', null, h('div.pic', null, svg(hero && d ? heroPortrait(d.hero.id) : venueArt(d?.venue.id))), h('p', null, s.text)), options: [{ label: 'Go on, then', value: 1 }] }); };
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'The Come Up'), sub, h('div.grow'), purseEl), h('div.cols.tk', null, mapPaper, poster, deal));
  const want = params.districtId || MEM.d || v.current; pickDistrict(Math.max(0, v.districts.findIndex(d => d.id === want)));
  return {
    el, focus, backdrop: 'wall', leave: () => purseEl?._off?.(), enter: () => { setTimeout(story, 420); },
    legend: () => { const g = focus.current?.g; return { confirm: g?.state === 'locked' ? '' : rider ? 'Play with rider' : g?.kind === 'boss' ? 'Fight' : 'Play', back: 'Back', alt1: 'Last district', alt2: 'Next district', alt3: 'Deals', move: 'Shows' }; },
    nav: (d) => { if (d === 'alt1' || d === 'left') { ctx.sfx('open'); pickDistrict(di - 1); return true; } if (d === 'alt2' || d === 'right') { ctx.sfx('open'); pickDistrict(di + 1); return true; } if (d === 'alt3') { deals(); return true; } return false; },
  };
}
