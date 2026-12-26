import { h, fill, text, css, toggle, replay } from '../core/dom.js';
import { goalSpot, standing, clipAt } from './crew-line.js';
import { inkText } from '../band/lineup.js';
import { PART_NAME } from '../band/words.js';
import { freeSpot, LABEL } from '../drums/spot.js';
import { results } from '../screens/heist-crew-results.js';
import sheet from './crew-goal.css';
/**
 * A crew's stop while it is played: how the crew stands against what was asked, who leads now and next, who is on the other side, and whoever just cheered. Two lines.
 * The numbers are those of the page afterwards (judge in modes/heist/crew.js), read off the sessions; nothing here changes the game.
 */

export function mountCrewGoal(ctx) {
  const { app } = ctx, offs = [], sub = (o, type, f) => { const off = o?.on?.(type, f); if (off) offs.push(off); }, num = h('b.cg-num.sten'), fillBar = h('i'), say = h('div.cg-say.nowrap'), el = h('div.cg-box', { hidden: true }, h('div.cg-row', null, num, h('div.cg-bar', null, fillBar, h('u'))), say); ctx.root.append(el);
  const X = { goal: null, plan: null, spot: null, key: '', at: 0, hush: 0 }, cost = { n: 0, sum: 0, max: 0 }, chip = (g) => h('b', { style: g.style }, g.name);
  /** Somebody by name in the colour of their card. */
  const who = (id) => { const i = X.goal.each.findIndex(g => g.id === id), p = app.request.players?.[i]; return { name: X.goal.each[i]?.name || p?.name || 'Somebody', style: `--pc:${p?.hex || '#efe6d2'};--pt:${inkText(p?.color)}` }; };
  /** The first of several ways to say it that fits the box. Looked at only when the words change. */
  const words = (key, ...ways) => { if (key === X.key) return; X.key = key; for (const w of ways) { fill(say, ...[w].flat()); if (say.scrollWidth <= say.clientWidth + 1) break; } };
  const place = (P) => { const rq = app.request, n = rq.players.filter(p => p.part !== 'vocals'), o = { aspect: innerWidth / innerHeight, rem: innerHeight / ctx.rem }, m = n.some(p => p.part === 'drums') ? freeSpot({ ...o, necks: n.length, singers: rq.players.length - n.length, seat: n.findIndex(p => p.part === 'drums'), plan: P }) : null; X.plan = P; const s = X.spot = goalSpot(P, { ...o, mirror: m && { ...m, h: m.h + LABEL } }) || goalSpot(P, o); if (s) { Object.assign(el.style, { left: s.x + 'rem', top: s.y + 'rem', width: s.w + 'rem', height: s.h + 'rem' }); el.style.setProperty('--cg', s.k); toggle(el, 'cg-one', s.h < 4); } el.hidden = !s; };
  /** The second line when nothing is happening. */
  const rest = (t) => {
    const G = X.goal, L = G.leads; if (L?.length) { const { i, next } = clipAt(app.chart?.pieces, t), a = who(L[i]), b = L[i + 1] !== undefined && L[i + 1] !== L[i] ? who(L[i + 1]) : null; if (b && next < 5) return words(`n${i}:${Math.ceil(next)}`, [chip(b), ` in ${Math.max(1, Math.ceil(next))}`]); const now = [chip(a), ' leads']; return words(`l${i}`, ...(b ? [[chip(a), ' leads, then ', chip(b)], [chip(a), ', then ', chip(b)]] : i < L.length - 1 ? [] : [[chip(a), ' leads to the end']]), now, [chip(a)]); }
    if (G.foes?.length) { const n = G.foes.length - 1, alone = `Against ${G.title}`; return words('foes', ...(n === 1 ? [`${alone} and ${G.foes[1].name}`] : []), ...(n > 0 ? [`${alone} and ${n} more`] : []), alone, G.title); }
    const fans = app.request.context?.crew?.cheer || []; if (fans.length && t < 14) { const p = fans.length < 2 ? app.room?.get(fans[0]) : null, bare = p && (p.kind === 'drums' || p.kind === 'mic'); return words('ask', p ? `${p.name}: ${bare ? 'Enter on the keyboard is a cheer' : 'strum to cheer'}` : 'The others: strum or press Enter to cheer', p ? `${p.name}: ${bare ? 'Enter' : 'strum'} to cheer` : 'Strum or Enter: cheer', bare ? 'Enter to cheer' : 'Strum to cheer'); } words('asked', G.kind === 'pair' ? 'Together counts double' : 'of what was asked');
  };
  const show = (S) => {
    const t0 = performance.now(), t = S.songTime, P = ctx.bandHud?.state?.place; if (!P) return; if (P !== X.plan) place(P); if (!X.spot) return; if (X.hush > 0) X.hush -= S.dt; else rest(t);
    if ((X.at -= S.dt) <= 0) { X.at = .2; const now = standing(X.goal, app.sessions, t, { band: app.battle, cheers: app.cheers?.value }), v = now ? now.percent : 100; text(num, now ? `${v}%` : '...'); toggle(num, 'cg-low', !!now && !now.ok); toggle(num, 'cg-high', !!now && v >= 110); css(fillBar, 'transform', `scaleX(${Math.max(.02, Math.min(1, (v - 50) / 100)).toFixed(2)})`); }
    const ms = performance.now() - t0; cost.n++; cost.sum += ms; if (ms > cost.max) cost.max = ms;
  };
  const off = () => { X.goal = null; el.hidden = true; };
  sub(app, 'session', ({ request: rq }) => { const g = rq?.goal; Object.assign(X, { goal: g?.crew && rq.mode === 'band' ? g : null, plan: null, spot: null, key: '', at: 0, hush: 0 }); el.hidden = true; });
  sub(app, 'state', (st) => { if (st !== 'playing' && st !== 'paused' && st !== 'loading') off(); toggle(el, 'cg-dim', st === 'paused'); });
  sub(app, 'frame', (S) => { if (X.goal && app.state === 'playing') { X.goal = app.request.goal; show(S); } });
  sub(app, 'cheer', (p) => { if (!X.goal) return void ctx.hud?.callouts?.say({ big: `${p.name} cheers`, cls: 'quiet', rank: 0, dur: .9, key: 'cheer' }); if (!X.spot) return; X.hush = 1.6; X.key = ''; { const b = h('b', { style: `--pc:${p.hex};--pt:${inkText(p.colour)}` }, p.name); words('cheer' + p.id, [b, ' cheers'], [b]); }; replay(el, 'cg-cheer'); });
  return ctx.crewGoal = { el, cost, state: X, dispose() { offs.forEach(f => f?.()); el.remove(); } };
}

const THING = { strings: 'guitar', keys: 'keyboard', drums: 'camera', mic: 'microphone' };
/** Who comes and goes, in words, on any menu. One person alone never hears of it, and pages that show the people themselves need no words. */
export function mountRoomWords(ctx) {
  const { app } = ctx, room = app.room; if (!room?.on) return null; const SELF = new Set(['band']), quiet = () => app.state === 'playing' || app.state === 'loading' || app.state === 'paused' || SELF.has(ctx.router?.id) || !!ctx.root.querySelector('.hw-row'), many = () => room.size > 1, say = (t, k = 'info') => { if (!quiet()) ctx.toast(t, k); }, told = () => /^heist/.test(ctx.router?.id) && !!app.heist?.run?.crew;   // a Heist says itself who got in and out of the van
  const some = (p) => p.name.startsWith(PART_NAME[p.part]) ? 'Somebody' : p.name;   // nobody has typed a name yet: "Drums is in, on drums" helps no one
  const offs = [room.on('join', ({ person: p, back }) => { if (many() && !told()) say(`${some(p)} is ${back ? 'back' : 'in'}, on ${PART_NAME[p.part].toLowerCase()}.`, 'good'); }), room.on('leave', ({ person: p }) => { if (room.size && !told()) say(`${some(p)} is gone.${many() ? '' : ' That leaves you.'}`); }), room.on('lost', ({ person: p }) => { if (many()) say(p.kind === 'strings' ? `${p.name}'s guitar is asleep. Any fret wakes it up.` : `${p.name}'s ${THING[p.kind]} is off.`, 'warn'); }), room.on('found', ({ person: p }) => { if (many()) say(`${p.name} is back.`, 'good'); }), room.on('full', ({ why }) => say(why, 'warn'))];
  return { dispose() { offs.forEach(f => f?.()); } };
}
/** For createUI({ plugins }), after the band's: it reads where the band HUD put its boxes, and its results page stands on theirs. */
export const crewPlugin = { screens: { results }, css: sheet, mount(ctx) { const a = mountCrewGoal(ctx), b = mountRoomWords(ctx); return { dispose() { a.dispose(); b?.dispose(); } }; } };
