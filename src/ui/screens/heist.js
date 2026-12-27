import { h, svg, fill, text } from '../core/dom.js';
import { emblem, heroPortrait } from '../art/illustrations.js';
import { goodsArt } from '../art/goods.js';
import { stockFor } from '../art/posters.js';
import { num, plural } from '../core/fmt.js';
import { DIFFICULTIES, DIFF_NAME, safe, ic, icf, meter } from './common.js';
import { cardEl, planMap, bigChoice, crewRow, lines, neck, gem, shelf, kindName, fitCards, TYPE } from './heist-parts.js';
import { heistHub } from './heist-hub.js';
import { offerPage } from './heist-offer.js';
import { buildPage } from './heist-build.js';
import { overPage, encorePage } from './heist-over.js';
import { atlas } from './heist-map.js';
import { crewSide, whose, syncCrew, chip, personCard } from './heist-crew.js';
import { Second } from '../../modes/heist/crew.js';
/**
 * Heist. The run lives in src/dungeon/run (or, without it, src/modes/heist) and saves after every step; this screen only prints `view()` and passes
 * decisions back, so leaving in the middle and coming back always lands on the same page.
 */
const SERVICE = { patch: 'cup', rumour: 'mic', tokens: 'phone', laundry: 'soap', lookout: 'eye' }, REST = { lieLow: 'cup', rehearse: 'guitar', case: 'eye', solder: 'fuse', fuse: 'magnet', restring: 'broken_string' }, PLAN = { safe: ['vault', 'Safe', ''], build: ['guitar', 'Handy', 'kraft'], risk: ['dynamite', 'Stupid', 'red'] };
export function heist(ctx) {
  const H = ctx.app.heist, title = h('h1.misreg', null, 'Rogue Tour'), sub = h('div.sub'), side = h('div.hs-side.paper.ink'), main = h('div.hs-main'), body = h('div.cols.hs', null, side, main), el = h('div', null, h('header.head', null, title, sub), body);
  new MutationObserver(() => fitCards(main)).observe(main, { childList: true, subtree: true });
  let v = null, focus = ctx.focus(), page = null, hub = null, peek = false, keep = null;
  const say = (e) => { ctx.sfx('deny'); ctx.toast(e.message, 'warn'); };
  const act = (f, o = {}) => { try { const r = f(); if (o.page === 'build') openBuild(o.uid); else draw(); return r; } catch (e) { say(e); } };

  // ---------- one purse, several people: what costs something takes a second press by somebody else, or a moment without a no
  const second = new Second(), hold = h('div.hw-hold.tape.bone', { hidden: true }), holdT = h('span'), holdBar = h('i'); fill(hold, holdT, holdBar); el.append(hold); let last = 'keyboard', tick = 0, wish = null; const clock = () => performance.now() / 1000;
  const unhold = () => { clearInterval(tick); tick = 0; wish = null; hold.hidden = true; return second.stop(); };
  const spend = (key, f) => { if (!v?.crew) return f(); if (second.ask(key, last, clock()) === 'go') { unhold(); return f(); } if (tick && wish?.key === key) return; ctx.sfx('open'); wish = { key, f }; text(holdT, 'Green from somebody else, or wait a moment. Red: leave it.'); hold.hidden = false; clearInterval(tick); tick = setInterval(() => { holdBar.style.transform = `scaleX(${second.left(clock()) / second.wait})`; if (second.tick(clock())) { const go = wish.f; unhold(); if (el.isConnected) go(); } }, 60); };

  // ---------- left: who you are and what you have
  const crewBox = h('div.hs-crews');
  /** Whole rows only: whatever does not fit is counted instead of cut in half. */
  const fitCrews = () => { const rows = v.crews.map(crewRow); fill(crewBox, rows); let n = rows.length; const over = () => crewBox.scrollHeight > crewBox.clientHeight + 2; if (!crewBox.clientHeight || !over()) return; const more = h('div.dim.hs-rest'); crewBox.append(more); while (n > 1 && over()) { rows[--n].remove(); text(more, `and ${plural(rows.length - n, 'more crew')}`); } if (v.crew && over()) fill(crewBox); };
  const drawSide = () => {
    const low = v.cover / v.coverMax < .3, g = v.gear, n = (icon, val, label, cls = '') => h('div', { class: cls }, ic(icon), h('b', null, val), h('span.dim', null, label));
    const bag = g ? [...g.slots.filter(s => s.card).map(s => s.card), ...g.relics] : [], notes = [...(v.warnings || []).slice(0, 2).map(t => h('p.brass', null, t)), v.papers ? h('p.brass', null, 'Reunion Tour: running out of Morale once will not end the tour. Losing to a Headliner will.') : null, v.alibi ? h('p.dim', null, 'Technical Difficulties: walking off one song is free.') : null, ...v.boons.slice(0, 2).map(b => h('p.dim', null, h('b', null, b.name + ': '), `${b.text}${b.day ? '' : ` (${plural(b.songs, 'song')})`}`)), ...(v.deals || []).slice(0, 2).map(d => h('p.blood', null, h('b', null, d.name + ': '), d.text))];
    fill(side, h('div.sten.hs-act', null, v.leg?.encore || +v.encore ? `Encore ${v.leg?.encore || v.encore}` : `Act ${v.act}`, h('span.dim', null, v.actName)), v.daily ? h('div.tape.bone.hs-day', null, "Today's gig") : null,
      h('div.hs-cover', { class: low ? 'low' : '' }, h('div.row', null, h('span.grow', null, 'Morale'), h('b', null, Math.round(v.cover)), h('span.dim', null, `of ${v.coverMax}`)), meter(v.cover / v.coverMax, low ? 'var(--blood)' : 'var(--bone)')),
      h('div.hs-nums', null, n('bag', num(v.swag), 'swag'), n('dice', v.rerolls, v.rerolls === 1 ? 'reroll' : 'rerolls'), v.alarm > 0 ? n('siren', v.alarm, 'alarm', 'blood') : n('flame', v.heat, 'hype')),
      g ? [h('div.hs-hd.sten', null, v.villain?.name || 'Your guitar'), neck(g), h('div.hs-bag', null, bag.map(c => gem(c))), h('div.hs-build', null, h('b', null, g.name), h('span.dim', null, g.notes?.[0] || g.line)), h('div.hs-notes', null, notes)] :
        [v.crew ? crewSide(v.crew) : v.who ? h('div.hs-who', null, h('div.hs-face.paper.kraft', null, svg(goodsArt('villain', v.who.id))), h('div', null, h('b.sten', null, v.who.name), h('p', null, h('b', null, v.who.trick + '. '), v.who.text))) : null, h('div.sten.hs-hd', null, `${v.crew ? 'Hired help' : 'Your crew'}: ${v.perks.reduce((k, p) => k + p.owned, 0)}`), v.crews.length ? crewBox : h('p.dim', null, 'Nobody yet. Every song you finish brings somebody along.')]);
  };

  // ---------- right: one page per phase of the run
  const PAGES = {
    plan() {
      const p = v.plan, items = p.choices.map(c => { const [icon, tag, cls] = PLAN[c.kind] || PLAN.safe; return { el: bigChoice(icon, c.name, c.text, { cls, tag, width: ctx.narrow ? 17 : 24 }), confirm: () => { ctx.sfx('stamp'); act(() => H.choosePlan(c.index)); } }; });
      fill(main, h('p.hs-lead', null, p.text), h('div.hs-row', null, items.map(i => i.el)), p.grudges.length ? h('p.hs-lead.blood', null, `Still angry with you: ${p.grudges.map(g => `${g.name} (act ${g.act})`).join(', ')}.`) : null); focus.set(items, 0); return { title: p.title, sub: '', legend: { confirm: 'That one', move: 'Choose' } };
    },
    map() {
      const open = v.map.nodes.filter(n => n.state === 'open'), info = h('div.hs-info.paper'), plan = planMap(v, { wide: !ctx.narrow, onPick: id => { const i = items.findIndex(x => x.n.id === id); focus.index === i ? go(items[i].n) : focus.to(i); } }), X = v.hero;
      const go = (n) => { ctx.sfx('confirm'); act(() => H.choose(n.id)); };
      const items = open.map(n => ({ el: plan.els.get(n.id), n, confirm: () => go(n), focus: () => { const boss = n.type === 'boss', m = n.mark; fill(info, h('div.hs-pic', null, svg(boss || n.foe ? heroPortrait(boss ? X.id : n.foe.id) : emblem(m ? m.type === 'ghost' ? 'ghost' : 'fist' : TYPE[n.type]))), h('div.grow', null, h('div.sten', { style: 'font-size:3rem' }, n.peek || (m ? m.name : n.name)), h('p', null, boss ? X.grudge?.line || X.taunt : n.foe ? `${n.foe.name}, ${n.foe.title}. ${n.text}` : n.text), n.crew ? whose(n) : null, n.contracts.map(c => h('div.hs-term', null, icf('quill'), h('span', null, h('b', null, c.name + ': '), c.text))))); } }));
      const traits = X.traits || [];
      fill(main, h('div.hs-plan.paper.ink', null, h('div.hs-road', null, plan.el)), h('div.hs-under', null, h('div.hs-hero.paper.red', { style: '--rot:.8deg' }, h('div.hs-pic', null, svg(heroPortrait(X.id))), h('div', null, h('div.dim', null, X.softText || 'Waiting at the end'), h('div.sten', { style: 'font-size:2.3rem' }, X.name), h('div', null, traits.length ? traits.slice(0, 2).map(t => t.name).join(', ') : X.title))), info));
      focus.set(items, 0); return { title: 'The Route', legend: { confirm: 'Go here', move: 'Routes', alt2: 'Look ahead' }, alt2: () => openMap() };
    },
    offer: () => offerPage(ctx, { H, v, act, main, focus, say, spend }),
    playing() {
      const b = h('div.opt.btn', null, 'Walk off'); fill(main, h('div.hs-event', null, h('div.hs-art.paper.red', { style: '--rot:-1.4deg' }, svg(emblem('van'))), h('div.col.grow', { style: 'justify-content:center' }, h('p.hs-story', null, `"${v.playing?.title || 'A song'}" is still going without you.`), h('p.hs-lead', null, 'Walking off costs Morale, half your swag and a part.'), b))); focus.set([{ el: b, confirm: () => { ctx.sfx('rip'); act(() => H.walkOut()); } }], 0); return { title: 'In The Middle Of It', sub: '', legend: { confirm: 'Walk out' } };
    },
    reward() {
      const r = v.reward, k = r.picks.length, W = (ctx.narrow ? 68 : 104) / (k + .2) - 6, items = r.picks.map(p => ({ el: cardEl(p, { width: Math.min(24, W), tight: ctx.narrow && k > 4 }), confirm: () => { ctx.sfx(p.rarity === 'rogue' ? 'youRock' : 'stamp'); act(() => H.take(p.id)); } })), skip = { el: h('div.opt.btn.hs-skip', null, r.skip.text, r.caseText ? h('span.dim', null, r.caseText) : null), confirm: () => { ctx.sfx('cash'); act(() => H.take(null)); } };
      fill(main, h('p.hs-lead', null, v.gear ? 'Take one. It goes straight on the guitar if there is room, and into the case if not.' : r.lines?.[0] || 'Take one. The others will remember this.'), h('div.hs-row.perks', { class: k > 4 ? 'many' : '' }, items.map(i => i.el)), skip.el); focus.set([...items, skip], 0);
      const R = r.reroll; return { title: r.title, sub: v.gear ? r.lines?.[0] || '' : '', legend: { confirm: 'Take', move: 'Choose', alt2: R.can ? R.price ? `Reroll: ${R.price}` : `Reroll (${R.left})` : '' }, alt2: () => R.can ? spend('perks', () => act(() => H.rerollPerks())) : (ctx.sfx('deny'), ctx.toast(R.text || 'You are out of rerolls.')) };
    },
    shop() {
      const s = v.shop, card = h('div.hs-card'), W = 23, why = (t) => () => ctx.toast(`${t || 'Not for sale'}.`.replace(/\.\.$/, '.'), 'warn'), plain = (icon, name, t, note) => bigChoice(icon, name, t, { note, width: W });
      const rows = s.items.map(it => { const c = it.card || it.perk; return { key: it.id, el: h('div.opt.hs-item', { class: it.can ? '' : 'off' }, c ? gem(c) : icf(SERVICE[it.id], 'bag'), h('span.grow.nowrap', null, it.name), c ? h('span.dim', null, kindName(c)) : null, it.sale ? h('span.tape.red.hs-sale', null, 'Sale') : null, h('b', null, it.sold ? 'Sold' : it.price)), confirm: () => spend('buy' + it.id, () => { ctx.sfx('cash'); keep = it.id; act(() => H.buy(it.id)); }), disabled: () => !it.can, denied: why(it.why), focus: () => fill(card, c ? cardEl(c, { width: W }) : plain(SERVICE[it.id] || 'bag', it.name, it.text, it.can ? '' : it.why)), legend: { confirm: 'Buy' } }; });
      for (const f of s.fuse || []) rows.push({ key: 'f' + f.uid, el: h('div.opt.hs-item', { class: f.can ? '' : 'off' }, icf('magnet'), h('span.grow.nowrap', null, `Fuse: ${f.name}`), h('span.dim', null, `to ${f.to}`), h('b', null, f.price)), confirm: () => { ctx.sfx('stamp'); act(() => H.fuse(f.uid)); }, disabled: () => !f.can, denied: why(f.why), focus: () => fill(card, plain('magnet', f.name, f.text, f.can ? '' : f.why)), legend: { confirm: 'Fuse' } });
      for (const x of Array.isArray(s.sell) ? s.sell : []) rows.push({ key: 's' + x.uid, el: h('div.opt.hs-item', null, gem(x.card), h('span.grow.nowrap', null, `Sell: ${x.name}`), h('b.brass', null, `+${x.swag}`)), confirm: () => { ctx.sfx('cash'); act(() => H.sell(x.uid)); }, focus: () => fill(card, cardEl(x.card, { width: W })), legend: { confirm: 'Sell' } });
      const leave = { key: 'leave', el: h('div.opt.btn.hs-item', null, 'Leave'), confirm: () => { ctx.sfx('back'); act(() => H.leave()); }, focus: () => fill(card, plain('door', 'Out the back', 'Swag is worth very little once the band splits up. Just saying.')), legend: { confirm: 'Leave' } }, all = [...rows, leave], L = shelf(all, card, { scroll: true });
      fill(main, L.el); focus.scroller = L.list; const at = all.findIndex(r => r.key === keep); focus.set(all, at < 0 ? Math.max(0, all.findIndex(r => !r.disabled?.())) : at); keep = null;
      return { title: s.name, sub: v.toast || s.text, legend: () => ({ move: 'Shelf', alt2: `New stock: ${s.reroll.price}`, ...focus.current?.legend }), alt2: () => { if (s.reroll.can === false) { ctx.sfx('deny'); return ctx.toast(`New stock costs ${s.reroll.price} swag.`, 'warn'); } spend('stock', () => { ctx.sfx('open'); act(() => H.rerollShop()); }); }, back: () => { ctx.sfx('back'); act(() => H.leave()); return true; } };
    },
    rest() {
      const r = v.rest, card = h('div.hs-card'); let bench = null;
      const pick = (o) => { // some work needs to know what it is done to
        bench = o; ctx.sfx('open'); const rows = o.items.map(it => ({ el: h('div.opt.hs-item', null, gem(it.card), h('span.grow.nowrap', null, it.name), it.fitted ? h('span.dim', null, it.card.laneName ? `on ${it.card.laneName}` : 'on the guitar') : null, h('span.dim', null, it.to === it.rarity ? it.rarity : `${it.rarity} to ${it.to}`)), confirm: () => { ctx.sfx('stamp'); act(() => H.rest(o.id, it.uid)); }, focus: () => fill(card, h('div.choice.paper.kraft', { style: '--rot:.7deg' }, h('div.ch-ic', null, gem(it.card)), h('div.ch-t.disp', { style: 'font-size:3.4rem' }, it.name), h('p.was', null, h('b', null, 'Now: '), it.text), h('p', null, h('b', null, 'Then: '), it.then))) })), L = shelf(rows, card, { scroll: true, head: h('p.hs-lead', null, `${o.name}. ${o.pickText || 'Which one?'}`) });
        fill(main, L.el); focus.scroller = L.list; focus.set(rows, 0); ctx.relegend();
      };
      const items = r.options.map(o => ({ el: h('div.opt.hs-item.big', { class: o.can ? '' : 'off' }, icf(REST[o.id], 'coat'), h('span.grow', null, o.name), h('span.dim', null, o.items?.length ? `${o.items.length} to choose from` : '')), confirm: () => { if (o.items) return pick(o); ctx.sfx('confirm'); act(() => H.rest(o.id)); }, disabled: () => !o.can, denied: () => ctx.toast(`${o.why || 'No point. Everybody is happy already'}.`), focus: () => fill(card, bigChoice(REST[o.id] || 'coat', o.name, `${o.text}.`, { note: o.can ? '' : `${o.why || 'Not now'}.`, width: 23 })) }));
      const L = shelf(items, card, { head: h('p.hs-lead', null, r.text) }); fill(main, L.el); focus.set(items, Math.max(0, r.options.findIndex(o => o.can)));
      return { title: r.name, legend: () => ({ confirm: bench ? 'This one' : 'Do that', move: 'Choose', ...(bench ? { back: 'Something else' } : {}) }), back: () => { if (!bench) return false; ctx.sfx('back'); draw(); return true; } };
    },
    event() {
      const e = v.event, items = e.choices.map(c => ({ el: h('div.opt.hs-ch', { class: c.can ? '' : 'off' }, h('div', null, h('div.t', null, c.text), h('div.dim', null, c.can ? `${c.hint || ''}${c.cost ? `. Costs ${c.cost} swag` : ''}` : c.why))), confirm: () => { const go = () => { ctx.sfx('confirm'); act(() => H.decide(c.index)); }; c.cost ? spend('choice' + c.index, go) : go(); }, disabled: () => !c.can, denied: () => ctx.toast(c.why + '.', 'warn') }));
      fill(main, h('div.hs-event', null, h('div.hs-art.paper', { class: stockFor(e.id), style: '--rot:-1.6deg' }, svg(emblem(e.art))), h('div.col.grow', { style: 'justify-content:center' }, h('p.hs-story', null, e.text), h('div.hs-chs', null, items.map(i => i.el))))); focus.set(items, Math.max(0, e.choices.findIndex(c => c.can))); return { title: e.name, legend: { confirm: 'Do it', move: 'Choose' } };
    },
    result() {
      const r = v.result, b = h('div.opt.btn', null, r.pick ? 'Take your pick' : 'Move along'); fill(main, h('div.hs-event', null, h('div.hs-art.paper.kraft', { style: '--rot:1.2deg' }, svg(emblem('question'))), h('div.col.grow', { style: 'justify-content:center' }, h('p.hs-story', null, r.text), lines(r.lines), b))); focus.set([{ el: b, confirm: () => { ctx.sfx('confirm'); act(() => H.next()); } }], 0); return { title: r.title, sub: '', legend: { confirm: 'Go on' } };
    },
    encore: () => encorePage(ctx, { H, v, act, main, focus }),
    over: () => overPage(ctx, { H, v, main, focus, close: () => { ctx.sfx('rip'); H.close(); draw(); } }),
  };

  // ---------- the guitar, the crew, and changing your mind
  const show = (p) => { page = p; text(title, p.title); el.classList.toggle('bench', p.cls === 'bench'); text(sub, p.sub ?? (v.toast ? v.toast.replace(/^(?=(common|uncommon|rare|legendary|rogue)\b)/i, 'Yours now: ') : v.phase === 'map' ? v.actText : '')); main.classList.remove('slapin'); void main.offsetWidth; main.classList.add('slapin'); ctx.relegend(); };
  const openBuild = (uid) => { v = safe(() => H.view()) || v; page?.dispose?.(); peek = true; drawSide(); show(buildPage(ctx, { H, v, act, main, focus, keep: uid })); };
  const crewPage = () => {
    peek = true; const card = h('div.hs-card'), people = (v.crew?.people || []).map(p => ({ el: h('div.opt.hs-item', null, chip(p), h('span.grow'), h('span.dim', null, p.character)), focus: () => fill(card, personCard(p)) })), items = [...people, ...v.perks.map(p => ({ el: h('div.opt.hs-item', null, icf(p.crews[0]?.icon), h('span.grow.nowrap', null, p.name), p.owned > 1 ? h('b', null, '×' + p.owned) : null, h('span.dim', null, p.rarityName)), focus: () => fill(card, cardEl(p, { width: 23 })) }))], L = shelf(items, card, { scroll: true, head: items.length ? null : h('p.hs-lead', null, 'Nobody works for you yet.') });
    fill(main, L.el); focus.scroller = L.list; focus.set(items, 0); show({ title: 'Your Crew', sub: v.effects?.[0] || '', legend: { back: 'Back on the road', move: 'Crew' } });
  };
  const openMap = () => { page?.dispose?.(); peek = true; focus.scroller = null; const a = atlas(ctx, v, focus); fill(main, a.el); focus.set(a.items, a.at); show({ title: 'The Map', sub: `${v.hero.name} is waiting at the end of it.`, legend: { confirm: '', back: 'Back on the road', move: 'Stops', alt1: v.gear ? 'Guitar' : 'Crew', alt3: 'More' }, nav: d => { if (d === 'confirm') return true; if (d === 'alt1') { ctx.sfx('open'); v.gear ? openBuild() : crewPage(); return true; } if (d === 'alt3') { more(); return true; } return false; } }); };
  const more = async () => {
    ctx.sfx('open'); const hb = safe(() => H.hub()), other = v.daily ? hb?.hasRun ? { label: 'Back to the big tour', value: 'main', note: 'this one waits' } : null : hb?.daily && hb.daily.state !== 'done' ? { label: "Today's gig", value: 'daily', note: hb.daily.state === 'running' ? 'carry on' : 'your tour waits' } : null;
    const a = await ctx.ask({ title: 'Change of plan', text: `${v.crew ? v.crew.people.map(p => `${p.name}: ${DIFF_NAME[p.difficulty]}.`).join(' ') : `Playing on ${DIFF_NAME[v.difficulty]}.`}${v.heatRules.length ? ` Hype ${v.heat}: ${v.heatRules.slice(-3).join(' ')}` : ''}`, options: [{ label: 'Change difficulty', value: 'diff', note: 'from the next song' }, other, H.songs ? { label: 'Songs for the tour', value: 'songs', note: 'what may turn up' } : null, { label: 'Leave it for later', value: 'later', note: 'the tour is saved' }, { label: 'Cancel the tour', value: 'quit', note: 'pays out what you have' }, { label: 'Never mind', value: null }].filter(Boolean) });
    if (a === 'diff') { const P = v.crew?.people, one = P ? P.length < 2 ? P[0].id : await ctx.ask({ title: 'Who?', options: P.map(p => ({ label: p.name, value: p.id, note: DIFF_NAME[p.difficulty] })), cancel: null }) : null; if (P && !one) return; const p = P?.find(x => x.id === one), d = await ctx.ask({ title: p ? `How brave is ${p.name}?` : 'How brave tonight?', options: DIFFICULTIES.map(q => ({ label: DIFF_NAME[q], value: q })), cancel: null, initial: DIFFICULTIES.indexOf((p || v).difficulty) }); if (d && p) act(() => { ctx.app.room?.change(p.id, { difficulty: d }); return H.setDifficulty(d, p.id); }); else if (d) act(() => H.setDifficulty(d)); } else if (a === 'songs') ctx.go('heistsongs'); else if (a === 'later') ctx.back(); else if (a === 'main') act(() => H.open('main')); else if (a === 'daily') act(() => hb.daily.state === 'running' ? H.open('daily') : H.startDaily({})); else if (a === 'quit' && await ctx.ask({ title: 'Cancel the tour?', stock: 'red', text: 'The tour ends here. You keep the cash for the songs you already played.', options: [{ label: 'Keep going', value: false }, { label: 'Cancel it', value: true }], cancel: false })) act(() => H.abandon());
  };
  const draw = () => {
    page?.dispose?.(); peek = false; focus.scroller = null; v = safe(() => H.view()); el.classList.toggle('hub', !v); side.hidden = !v || v.phase === 'over'; el.dataset.phase = v?.phase || 'hub';
    if (!v) { hub ??= heistHub(ctx, { act, main, title, sub }); page = hub.page; focus = hub.focus; hub.draw(); return; }
    if (focus === hub?.focus) focus = ctx.focus(); hub = null; drawSide(); if (!v.gear && v.crews.length) (el.isConnected ? fitCrews() : (fill(crewBox, v.crews.map(crewRow)), requestAnimationFrame(() => v && fitCrews()))); show(PAGES[v.phase]());
  };
  const quiet = () => ['over', 'result', 'playing', 'encore'].includes(v.phase), legendOf = () => typeof page.legend === 'function' ? page.legend() : page.legend;
  draw(); let off = null; const crewNow = () => { const r = ctx.app.room; if (!r || !H.setCrew || !v || quiet()) return; syncCrew(ctx, H, v).then(news => { if (news && el.isConnected) { unhold(); draw(); } }); };
  return {
    el, get focus() { return focus; }, backdrop: 'wall', enter: () => { draw(); fitCards(main); off?.(); off = ctx.app.room?.on('change', () => { if (v) crewNow(); else if (hub && !page.busy?.()) hub.draw(); }); crewNow(); }, leave: () => { off?.(); off = null; unhold(); page?.dispose?.(); },
    raw: (e) => { if (e.device) last = e.device; page?.raw?.(e); },
    legend: () => { if (!v || peek) return legendOf(); return { back: 'Leave it', ...(quiet() ? {} : { alt1: v.gear ? 'Guitar' : 'Crew', alt3: v.phase === 'map' ? 'More' : 'Map' }), ...legendOf() }; },
    back: () => { if (unhold()) { ctx.sfx('back'); return true; } if (page.back?.()) return true; if (peek) { ctx.sfx('back'); draw(); return true; } return false; }, key: (e) => page.key?.(e) || false,
    nav: (d, info) => { if (info?.source === 'mouse' || info?.source === 'keyboard') last = info.source; if (tick && ['up', 'down', 'left', 'right'].includes(d)) unhold(); if (page.nav?.(d, info)) return true; if (!v) return false; if (peek) { if (d !== 'alt1') return false; ctx.sfx('back'); draw(); return true; } if (quiet()) return false; if (d === 'alt1') { ctx.sfx('open'); v.gear ? openBuild() : crewPage(); return true; } if (d === 'alt2' && page.alt2) { page.alt2(); return true; } if (d === 'alt3') { if (v.phase === 'map') more(); else { ctx.sfx('open'); openMap(); } return true; } return false; },
  };
}
