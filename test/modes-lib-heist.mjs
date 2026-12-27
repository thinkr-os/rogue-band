import { newGame, checkView, perform, winOdds } from './modes-lib.mjs';
import { hash } from '../src/core/rng.js';
import { PERK } from '../src/modes/heist/perks.js';
const RANK = { cursed: 1.4, common: 1, uncommon: 2, rare: 3.4, legendary: 5, rogue: 9 };
/** Close the tab, open it again: same storage, brand new objects. Throws if the run looks any different afterwards. */
function reopen(g, v) {
  g.profile.flush(); const again = newGame({ lib: g.lib, storage: g.storage, clock: g.clock, r: g.r, skill: g.skill }), w = again.heist.view();
  if (JSON.stringify(w) !== JSON.stringify(v)) throw new Error('run changed after a reload in ' + v.phase); Object.assign(g, again); return again.heist;
}
/** Plays one whole Heist through the public API only. `wit` 0 = clicks at random, 1 = plays sensibly. Throws on any dead end. */
export function playHeist(g, { heat = 0, difficulty = 'medium', length = 'full', wit = 1, seed, reload = false, deep = false, onStep, seen, taste, who, crew = null } = {}) {
  const free = g.heist.hub().people.filter(p => p.open); let h = g.heist, v = h.start({ heat, difficulty, length, seed, ...(crew ? { crew: crew.map(p => ({ ...p })) } : {}), who: who ?? free[Math.floor(g.r() * free.length)].id }), steps = 0, songs = 0; const r = g.r, smart = () => r() < wit;
  const value = p => { const x = PERK[p.id]; return RANK[x.rarity] + p.crews.reduce((s, c) => s + Math.min(3, c.have) * .8 + (c.completes ? 2 : 0), 0) + (x.crews.includes('hide') && v.cover < v.coverMax * .5 ? 1.5 : 0) + (x.rarity === taste ? 12 : 0) + r() * .8; };
  while (v.phase !== 'over') {
    if (++steps > 400) throw new Error('run never ends: ' + v.phase); if (deep) checkView(v, v.phase); onStep?.(v); if (reload) h = reopen(g, v);
    const low = v.cover < v.coverMax * .45;
    if (v.phase === 'map') {
      const open = v.map.nodes.filter(n => n.state === 'open'); if (!open.length) throw new Error('nowhere to go'); let n = r.pick(open);
      if (smart()) n = open.map(n => ({ n, s: { gig: 2, medley: 2.6, elite: low ? 0 : 3, shop: v.swag > 90 ? 3 : 0, rest: low ? 6 : 1.5, mystery: 2.5, boss: 9 }[n.type] + r() })).sort((a, b) => b.s - a.s)[0].n; v = h.choose(n.id);
    } else if (v.phase === 'offer') {
      const o = v.offer; if (!o.songs.length) throw new Error('no songs on the table'); if (o.canReroll && r() < .1) { v = h.rerollSongs(); continue; }
      const i = smart() ? o.songs.map(s => ({ i: s.index, s: (low ? { quick: 3, soft: 2, slow: 3, accomplice: 4 } : { nasty: 3, fast: 2, long: 2, stranger: 2 })[s.angle] || 1 })).sort((a, b) => b.s - a.s)[0].i : r.pick(o.songs).index;
      const out = crew ? playCrewSong(g, h.request(i), crew) : g.play(h.request(i)); songs++; if (deep) checkView({ cash: out.cash, mode: out.mode, headline: out.headline }, 'outcome'); if (!out.mode.lines.length) throw new Error('nothing to say after a song'); seen?.lines.push(...out.mode.lines); v = h.view();
    } else if (v.phase === 'reward') {
      const w = v.reward; if (w.reroll.can && r() < .1) { v = h.rerollPerks(); continue; } const best = [...w.picks].sort((a, b) => value(b) - value(a))[0]; v = h.take(!best || r() < .04 ? null : smart() ? best.id : r.pick(w.picks).id);
    } else if (v.phase === 'shop') {
      const can = v.shop.items.filter(i => i.can), pick = can.find(i => i.id === 'patch' && low) || can.filter(i => i.kind === 'perk').sort((a, b) => value(b.perk) - value(a.perk))[0] || (r() < .4 ? can[0] : null); seen && can.forEach(i => seen.wares.add(i.perk ? 'perk' : i.id));
      v = pick && r() < .9 ? h.buy(pick.id) : v.shop.reroll.can && r() < .15 ? h.rerollShop() : h.leave();
    } else if (v.phase === 'rest') { const o = v.rest.options.filter(x => x.can); v = h.rest(smart() ? (v.cover < v.coverMax * .7 ? 'lieLow' : r() < .6 ? 'rehearse' : 'case') : r.pick(o).id); }
    else if (v.phase === 'event') { const c = v.event.choices.filter(x => x.can); if (!c.length) throw new Error('no choice in ' + v.event.id); const k = r.pick(c); seen?.events.add(`${v.event.id}.${k.index}`); v = h.decide(k.index); }
    else if (v.phase === 'result') v = h.next(); else throw new Error('unknown phase ' + v.phase);
    for (const p of v.perks) seen?.perks.add(p.id);
  }
  if (deep) checkView(v, 'over'); if (reload) h = reopen(g, v); const o = v.over, res = { won: o.won, act: v.act, songs, steps, cash: o.cash, favours: o.favours, perks: v.perks.length, crews: v.crews, swag: v.swag }; h.close(); if (h.view() !== null) throw new Error('closed run still there'); return res;
}

// ---------- several people
const KINDS = { guitar: 'strings', bass: 'strings', drums: 'drums', vocals: 'mic' };
/** Made-up people: [part, skill, difficulty][]. `skill` is measured on medium, as in perform(). */
export const crewOf = (list) => list.map(([part, skill, difficulty = 'medium'], i) => ({ id: 'p' + (i + 1), name: ['Gus', 'Bea', 'Dot', 'Vi'][i], colour: ['blood', 'brass', 'royal', 'aqua'][i], hex: '#888888', part, difficulty, skill, kind: KINDS[part], device: 'd' + i, host: i === 0, here: true, frets: 0, noFail: false }));
/** Some songs have been taken apart and have the other parts; about the rest nobody knows. */
export function giveParts(lib, { apart = .6, bass = .95, drums = .97, vocals = .85 } = {}) { for (const s of lib.songs) { const x = (k) => hash(k + s.id) % 1000 / 1000; if (x('a') < apart) s.parts = { real: true, guitar: { guitar: 1 }, bass: x('b') < bass, drums: x('d') < drums, vocals: x('v') < vocals ? 'sung' : null, voices: 1, lines: 30 }; } return lib; }
/** A whole crew plays one stop, everybody by the same made-up hands as perform(). The band is thrown out only when everybody would have been. `cheer`: how much of the cheering they manage. */
export function playCrewSong(g, request, people, { cheer = .5 } = {}) {
  const S = request.players, who = S.map(p => people.find(x => x.id === p.id)), L = S.map((p, i) => ({ ...perform(g.lib, { ...request, difficulty: p.difficulty, tuning: p.tuning, mode: 'heist' }, who[i].skill, g.r), part: p.part, name: p.name, ai: false })), meta = g.lib.songs.find(s => s.id === request.songId), all = L.every(x => x.failed), duel = request.mode === 'battle';
  const joint = L.reduce((n, x) => n * x.percent / 100, 1), phrases = request.clips ? 3 : 9; let unisons = 0; if (L.length > 1) for (let i = 0; i < phrases; i++) if (g.r() < joint ** 3) unisons++; if (request.context.crew.cheer.length) request.cheers = cheer;
  const winner = duel ? { mode: 'battle', winner: g.r() < winOdds(who[0].skill, S[0].difficulty, request.rival) ? 0 : 1 } : { mode: 'band', failed: all, completed: !all, unisons, harmonies: 0, saves: 0, downs: L.filter(x => x.failed).length, score: Math.round(L.reduce((n, x) => n + x.score, 0) / L.length), stars: L.reduce((n, x) => n + x.stars, 0) / L.length, percent: L.reduce((n, x) => n + x.percent, 0) / L.length, players: L };
  if (!duel && !all) for (const x of L) if (x.failed) { x.failed = false; x.stars = 1; } g.played++; g.clock.t += 200000; const out = g.profile.recordResult({ request, meta, chart: { duration: meta.duration, phrases: [] }, results: L, failed: duel ? L[0].failed : all, winner }); g.log.push({ raw: L[0], out, winner }); return out;
}
