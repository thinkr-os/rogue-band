import { clamp } from '../../core/math.js';
import { DIFFICULTIES } from '../../core/types.js';
import { makeMap, NODE } from './map.js';
import { ANGLE } from '../../modes/heist/offers.js';
import { DEAL } from '../raid/deals.js';
import { CLASS, variantOf } from '../armoury/index.js';
import { actOf, castGuards, castHero, isGuard, isHero, legOf, venueOf } from './acts.js';
import { SONG_STOPS, STOPS } from './stops.js';
import { RAID_BOON, TERM } from './boons.js';
import { EVENT, EVENTS } from './events.js';
import { soundItem, tidy } from './gear.js';
import { MAX_HEAT } from './heat.js';
import { PERK } from './perks.js';
import { PLAN } from './plans.js';
/**
 * A run that comes out of a file. Numbers are put back into their range, unknown things go, a broken map is drawn again from the seed. A stop that
 * makes no sense any more sends the player back to the map; only a run without an identity is given up. Changes `r`, returns false if it is beyond help.
 */
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x), nums = (o, defs) => { for (const k in defs) if (!Number.isFinite(o[k])) o[k] = defs[k]; };
const RANGE = { heat: [0, 0, MAX_HEAT], baseHeat: [0, 0, MAX_HEAT], cover: [50, 0, 400], coverBonus: [0, -80, 200], swag: [0, 0, 1e6], rerolls: [0, 0, 99], bought: [0, 0, 999], freeFails: [0, 0, 9], alarm: [0, -2, 4], rattled: [0, 0, 999], score: [0, 0, 1e9], encoreScore: [0, 0, 1e9], favours: [0, 0, 999] };
const LISTS = ['path', 'perks', 'deals', 'spentDeals', 'boons', 'raidBoons', 'heroes', 'venues', 'songs', 'events', 'unlocks'];
const TALLY = { kills: 0, elites: 0, bosses: 0, parries: 0, vaults: 0, clean: 0, rooms: 0, dealt: 0, lost: 0, doors: 0, items: 0, fused: 0, spent: 0, earned: 0 };

/** Every stop leads on, one row at a time, to exactly one Hero. */
function goodMap(m) {
  if (!isObj(m) || !Array.isArray(m.nodes) || m.nodes.length < 5 || !Number.isInteger(m.rows) || !Number.isInteger(m.cols) || !m.nodes.every(n => isObj(n) && typeof n.id === 'string' && NODE[n.type] && Number.isInteger(n.row) && Number.isFinite(n.col) && Array.isArray(n.next))) return false;
  const at = new Map(m.nodes.map(n => [n.id, n])); if (at.size !== m.nodes.length || m.nodes.filter(n => n.type === 'boss').length !== 1 || !m.nodes.some(n => n.row === 0)) return false;
  return m.nodes.every(n => n.type === 'boss' ? n.row === m.rows - 1 && !n.next.length : n.next.length > 0 && n.next.every(id => at.get(id)?.row === n.row + 1));
}
/** What is on the table: cards and wares with their items checked. Returns null when nothing usable is left. */
const goods = (list) => { if (!Array.isArray(list)) return null; const out = list.filter(isObj).map(c => c.item ? { ...c, item: soundItem(c.item) } : c).filter(c => c.item || PERK[c.perk] || c.kind === 'service'); return out.length ? out : null; };
const FITS = {
  map: () => true, plan: (r, n) => n.type === 'start' && Array.isArray(n.plans) && n.plans.length === 3 && n.plans.every(p => PLAN[p]), playing: (r, n, has) => isObj(r.live) && FITS.offer(r, n, has), encore: (r) => r.won === true, rest: (r, n) => n.type === 'rest', event: (r, n) => n.type === 'mystery' && !!EVENT[n.event],
  offer(r, n, has) { if (!has(n.id) || !SONG_STOPS.includes(n.type) || !Array.isArray(n.offers)) return false; n.offers = n.offers.filter(o => isObj(o) && typeof o.songId === 'string' && ANGLE[o.angle] && 1 + (o.more?.length || 0) >= STOPS[n.type].songs); for (const o of n.offers) { o.scouted = !!o.scouted; o.more = Array.isArray(o.more) ? o.more.filter(id => typeof id === 'string').slice(0, 4) : []; if (!TERM[o.rider]) o.rider = null; } nums(n, { rolls: 0, tries: 0, pay: 1 }); return true; },
  reward(r, n) { const w = n.reward; if (!isObj(w) || typeof w.kind !== 'string') return false; w.picks = goods(w.picks); if (!w.picks) return false; for (const [i, c] of w.picks.entries()) if (typeof c.key !== 'string') c.key = `item:${i}`; nums(w, { rolls: 0, round: 1, rounds: 1, n: 3 }); return true; },
  shop(r, n) { if (n.type !== 'shop') return false; n.items = goods(n.items); if (!n.items) return false; n.items = n.items.filter(i => Number.isFinite(i.base) && typeof i.id === 'string' && (i.kind !== 'service' || (typeof i.name === 'string' && typeof i.text === 'string'))); nums(n, { rolls: 0, patches: 0 }); return true; },
  result(r, n) { const x = n.result; if (!isObj(x) || !Array.isArray(x.lines)) return false; x.lines = x.lines.filter(l => typeof l === 'string'); for (const k of ['title', 'text']) if (typeof x[k] !== 'string') x[k] = ''; if (!isObj(x.pick)) x.pick = null; return true; },
};
export function mend(r, slot) {
  try {
    if (!isObj(r) || r.v !== 1 || typeof r.seed !== 'string' || !r.seed || !CLASS[r.classId] || !Number.isInteger(r.act) || r.act < 1 || r.act > 499 || typeof r.phase !== 'string') return false;
    r.slot = slot; r.length = r.length === 'quick' ? 'quick' : 'full'; r.variant = variantOf(CLASS[r.classId], r.variant).id; r.difficulty = DIFFICULTIES.includes(r.difficulty) ? r.difficulty : 'medium'; r.won = r.won === true; r.papers = r.papers === true; r.reveal = r.reveal === true; if (typeof r.id !== 'string' || !r.id) r.id = `${r.seed}.0`; if (typeof r.toast !== 'string') r.toast = null; if (slot === 'daily' && typeof r.day !== 'string') return false;
    for (const k in RANGE) { const [d, lo, hi] = RANGE[k]; r[k] = Number.isFinite(r[k]) ? clamp(Math.round(r[k]), lo, hi) : d; } for (const k of ['bossMod', 'bossHurt', 'started']) if (!Number.isFinite(r[k])) r[k] = 0; r.bossMod = clamp(r.bossMod, -1, 1); r.bossHurt = clamp(r.bossHurt);
    for (const k of LISTS) if (!Array.isArray(r[k])) r[k] = []; for (const k of ['pending', 'spent', 'marks', 'tally']) if (!isObj(r[k])) r[k] = {}; nums(r.pending, { n: 0, pay: 1 }); nums(r.spent, { crash: 0, walk: 0 }); nums(r.tally, TALLY); if (!isObj(r.tally.reactions)) r.tally.reactions = {}; for (const k in r.tally.reactions) if (!Number.isFinite(r.tally.reactions[k])) delete r.tally.reactions[k];
    if (!isObj(r.best) || !['value', 'accuracy', 'dealt'].every(k => Number.isFinite(r.best[k])) || typeof r.best.name !== 'string' || typeof r.best.song !== 'string') r.best = null;
    r.unlocks = r.unlocks.filter(u => isObj(u) && typeof u.name === 'string' && typeof u.text === 'string'); r.songs = r.songs.filter(s => isObj(s) && typeof s.songId === 'string'); for (const s of r.songs) { nums(s, { percent: 0, score: 0, act: 1, cover: 0, kills: 0, stars: 0 }); if (typeof s.title !== 'string') s.title = 'A song'; if (!NODE[s.type]) s.type = 'gig'; }
    if (r.phase === 'over') return isObj(r.over) && Array.isArray(r.over.lines) && r.over.lines.every(l => isObj(l) && typeof l.label === 'string' && typeof l.value === 'string') && typeof r.over.title === 'string' && typeof r.over.text === 'string' && ['cash', 'score', 'favours'].every(k => Number.isFinite(r.over[k]));
    r.perks = r.perks.filter(p => PERK[p?.id]).map(p => ({ id: p.id, n: clamp(Math.round(+p.n) || 1, 1, PERK[p.id].max) })); r.deals = [...new Set(r.deals)].filter(id => DEAL[id]); r.spentDeals = r.spentDeals.filter(id => DEAL[id]); r.raidBoons = r.raidBoons.filter(b => RAID_BOON[b?.id] && b.songs > 0); r.boons = r.boons.filter(b => isObj(b) && typeof b.name === 'string' && typeof b.text === 'string' && b.songs > 0);
    tidy(r); if (!r.items.some(i => i.kind === 'class')) r.items.unshift({ kind: 'class', id: r.classId, variant: r.variant, uid: `i${++r.seq}` });
    const leg = legOf(r); if (!goodMap(r.map)) { r.map = makeMap(r.seed, r.act, leg.map); r.marks = {}; } if (r.map.nodes.some(n => n.type === 'elite' && !isGuard(n.foe))) castGuards(r, r.map.nodes); let k = 0; const deck = EVENTS.filter(e => e.acts.includes(leg.act) && !e.when); for (const n of r.map.nodes) if (n.type === 'mystery' && !EVENT[n.event]) n.event = deck[k++ % deck.length].id;
    const node = (id) => r.map.nodes.find(n => n.id === id), has = (id) => !!node(id); r.path = r.path.filter(has); if (!has(r.at)) r.at = r.path.at(-1) ?? null; for (const id in r.marks) if (!has(id) || !isObj(r.marks[id])) delete r.marks[id];
    r.heroes = r.heroes.filter(isHero); if (!isHero(r.hero)) r.hero = castHero(r, []); if (r.heroes.at(-1) !== r.hero) r.heroes.push(r.hero); r.venues = r.venues.filter(x => venueOf(x)); if (!r.venues.length) r.venues = [...actOf(r).venues]; r.cover = Math.max(1, r.cover);
    const n = isObj(r.node) ? r.node : {}; n.terms = Array.isArray(n.terms) ? n.terms.filter(t => TERM[t]) : []; const boss = node(r.at)?.type === 'boss', fits = (!boss || ['offer', 'playing', 'reward', 'encore'].includes(r.phase)) && FITS[r.phase]?.(r, n, has); if (r.node && !isObj(r.node)) r.node = null;
    if (fits && r.phase === 'reward' && boss !== (n.reward.kind === 'boss')) n.reward.kind = boss ? 'boss' : 'gig';   // no street leads on from a Hero: only his own reward opens the next act
    if (!fits) { r.phase = 'map'; r.node = null; r.live = null; if (boss) { const back = r.map.nodes.find(x => x.next.includes(r.at)); r.path = r.path.filter(id => id !== r.at); r.at = r.path.at(-1) ?? back.id; } } else if (r.phase !== 'map') r.node = n;
    if (r.phase !== 'offer' && r.phase !== 'playing') r.live = null; else if (r.live && !isObj(r.live)) r.live = null; return true;
  } catch (e) { console.error('mending a run', e); return false; }
}
