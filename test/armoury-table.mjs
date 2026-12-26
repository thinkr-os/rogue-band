// Balance table: what every item is worth on real charts, against the real Raid. node test/armoury-table.mjs plans|classes|parts|relics|runes|reactions [filter]
//   curve <act> [skill] [hp]: Cover lost / kills / times busted per song for the guitars one has in that act, at the Raid's own tuning. For whoever sets the difficulty.
// D: damage compared with the same guitar without it. Differences per song: L Cover lost to attacks, H Cover healed, X times busted (the bot gets up again), S swag.
import { song, demoCharts } from './armoury-raid.mjs';
import { ARCHETYPES, CLASSES, PARTS, RELICS, RUNES, REACTIONS, SLOTS, RARITIES, makeClass, startingKit } from '../src/dungeon/armoury/index.js';
import { affinity } from '../src/dungeon/armoury/drops.js';
const q = (s, r = 'uncommon') => s.split(' ').map(x => x.includes(':') || /^[a-z_]+$/.test(x) && RELICS.some(d => d.id === x) ? x : `${x}:${r}`);
/** A guitar in the middle of a run for every plan. */
export const PLANS = {
  plain: q('gold@G echo@R rot@Y splitter riot_bar ratchet last_word back_brace'),
  arson: q('ember@G ember@R volt@Y kick_drum bellows ratchet blast_furnace back_brace controlled_burn next_of_kin'),
  cold: q('frost@G ember@R void@Y humbucker detuner crowbar walk_in_freezer bandolier ice_pick snowed_in'),
  plague: q('rot@G rot@R echo@Y splitter siphon ratchet venom_pump dog_lead bedside_manner mutiny'),
  storm: q('volt@G echo@R volt@Y splitter dive_bomb ratchet wall_of_noise studded standing_room conductor'),
  surgeon: q('void@G gold@R echo@Y needle riot_bar metronome last_word tightrope glass_jaw ten_count'),
  hoarder: q('gold@G echo@R volt@Y kick_drum snake_charmer ratchet tape_loop hi_vis house_of_cards half_century'),
  bender: q('ember@G echo@R frost@Y single_coil slow_cannon ratchet walk_in_freezer back_brace pedal_point long_goodbye'),
  banker: q('gold@G volt@R gold@Y splitter riot_bar ratchet bribe_machine money_belt bulletproof_wallet tip_jar'),
  bleeder: q('blood@G void@R ember@Y single_coil siphon crowbar last_word studded nothing_to_lose grievance'),
  choir: q('echo@G echo@R gold@Y ghost_coil snake_charmer ratchet tape_loop back_brace groundhog call_response'),
  shredder: q('volt@G echo@R ember@Y syncopator dive_bomb butter tape_loop hi_vis hammer_house whiplash'),
  riposte: q('frost@G rot@R void@Y needle riot_bar metronome panic_button bandolier claws_out return_to_sender'),
  arsenal: q('ember@G volt@R echo@Y splitter snake_charmer double_pick fuse_box back_brace hot_swap crossed_wires'),
  alchemist: q('ember@G frost@R volt@Y contact_mic detuner double_pick fuse_box bandolier arpeggiator chemistry_set'),
};
const DIFFS = ['medium', 'hard', 'expert'];
// Foes are sized so that a guitar like this one runs out of time and not of foes; the bot never picks a door, so both guitars walk the same way.
const HP = +process.env.HP || (/plans|classes|runes|reactions/.test(process.argv[2] || 'plans') ? 3 : 8);
export function measure(items, { act = 2, hp = HP, skill = .72, seeds = [1, 2], charts = demoCharts(), diffs = DIFFS, swag = 60 } = {}) {
  const o = { d: 0, l: 0, h: 0, x: 0, s: 0, n: 0, kills: 0, rows: [], cut: 0 }; for (const seed of seeds) for (const chart of charts) for (const difficulty of diffs) { const x = song(items, { chart, difficulty, act, hp, skill, seed, swag, choose: 'none' }), l = x.res.damageTaken.reduce((s, y) => s + (y.price ? 0 : y.amount), 0); o.d += x.res.damageDealt; o.l += l; o.h += x.healed; o.x += x.deaths; o.s += x.res.swag; o.kills += x.res.kills.length; o.n++; o.cut += x.hooks.cut; o.rows.push(x.res.damageDealt); } for (const k of ['d', 'l', 'h', 'x', 's', 'kills']) o[k] /= o.n; return o;
}
/** Mean of the per-song ratios, so that long songs do not decide alone. */
export const ratio = (a, b) => a.rows.reduce((s, x, i) => s + x / Math.max(1, b.rows[i]), 0) / a.rows.length;
const f = (x, n = 2) => x.toFixed(n).padStart(6), cache = {}, base = (k) => cache[k] ||= measure(PLANS[k]);
const line = (name, plan, m, b) => ({ name, plan, D: ratio(m, b), L: m.l - b.l, H: m.h - b.h, X: m.x - b.x, S: m.s - b.s, cut: m.cut, best: Math.max(...m.rows.map((x, i) => x / Math.max(1, b.rows[i]))), least: Math.min(...m.rows.map((x, i) => x / Math.max(1, b.rows[i]))) });
const print = (rows) => { for (const r of rows.sort((a, b) => b.D - a.D)) console.log(`${r.name.padEnd(28)} ${r.plan.padEnd(10)} D${f(r.D)} (${f(r.least)} ..${f(r.best)})  L${f(r.L, 1)}  H${f(r.H, 1)}  X${f(r.X)}  S${f(r.S, 1)}${r.cut ? '  cut ' + r.cut : ''}`); };
const plansFor = (d, n = 2) => { const l = ARCHETYPES.map(a => [a.id, affinity(d, [[a.id, 1]])]).filter(x => x[1] > .5).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]); return l.length ? l : ['plain']; };
if (process.argv[1]?.endsWith('armoury-table.mjs')) {
  const what = process.argv[2] || 'plans', only = process.argv[3], has = (d) => !only || new RegExp(only).test(d.id), rows = [];
  if (what === 'plans') { const none = measure([]); for (const k in PLANS) { const m = base(k); rows.push({ ...line(k, 'nothing', m, none) }); } console.log(`hp ${HP} nothing: ${Math.round(none.d)} damage, ${none.l.toFixed(1)} Cover lost, ${none.x.toFixed(2)} times busted, ${none.s.toFixed(0)} swag, ${none.kills.toFixed(1)} kills`); print(rows); }
  if (what === 'classes') { const none = measure([]); for (const c of CLASSES) for (const v of c.variants) { const kit = startingKit(c.id, v.id); rows.push(line(`${c.id}/${v.id}`, 'kit', measure(kit), none)); const bare = kit.slice(1); rows.push(line(`${c.id}/${v.id}`, 'class only', measure(kit), measure(bare))); } print(rows.filter(r => r.plan === 'kit')); console.log('---- the gauge alone'); print(rows.filter(r => r.plan !== 'kit')); }
  const part = +process.argv[4] || 0, of = +process.argv[5] || 1, mine = (d, i) => i % of === part;
  if (what === 'relics') for (const d of RELICS.filter(has).filter(mine)) for (const p of new Set([...plansFor(d, 1), 'plain'])) { const at = PLANS[p].filter(x => x !== d.id); rows.push(line(d.id, p, measure([...at, d.id]), at.length === PLANS[p].length ? base(p) : measure(at))); }
  if (what === 'parts') for (const d of PARTS.filter(has).filter(mine)) for (const r of ['common', 'legendary']) { const p = plansFor(d, 1)[0], at = PLANS[p].filter(x => !PARTS.some(y => y.slot === d.slot && x.startsWith(y.id + ':'))), key = p + d.slot; cache[key] ||= measure(at); rows.push(line(`${d.slot}:${d.id}:${r[0]}`, p, measure([...at, `${d.id}:${r}`]), cache[key])); }
  if (what === 'runes') for (const d of RUNES.filter(has)) for (const r of ['common', 'legendary']) { const p = plansFor(d, 1)[0], at = ['splitter:uncommon', 'ratchet:uncommon']; cache.r ||= measure(at); rows.push(line(`${d.id}:${r[0]}`, 'alone', measure([...at, `${d.id}@R:${r}`]), cache.r)); void p; }
  if (what === 'reactions') for (const x of REACTIONS.filter(has)) { const of = x.of[0] === 'any' ? ['volt', 'volt'] : x.of, runes = of.map((e, i) => `${e}@${'RYG'[i]}:uncommon`), at = ['splitter:uncommon', 'ratchet:uncommon', 'last_word:uncommon']; const go = (off) => { const keep = x.run; if (off) x.run = () => { }; const m = measure([...at, ...runes]); x.run = keep; return m; }; rows.push(line(x.id, of.join('+'), go(false), go(true))); }
  if (what === 'curve') {
    const act = +process.argv[3] || 1, skill = +process.argv[4] || .72, hp = +process.argv[5] || 1, late = (l) => l.map(x => x.replace(':uncommon', ':rare')), sets = { bare: [], ...(act === 1 ? Object.fromEntries(CLASSES.map(c => [c.id, startingKit(c.id, c.variants[0].id)])) : Object.fromEntries(Object.entries(PLANS).map(([k, p]) => [k, act === 2 ? p : late(p)]))) };
    console.log(`act ${act}, skill ${skill}, hp x${hp}`); for (const k in sets) { const m = measure(sets[k], { act, skill, hp, seeds: [1] }); console.log(`${k.padEnd(12)} Cover lost ${f(m.l, 0)}  kills ${f(m.kills, 0)}  busted ${f(m.x)}  swag ${f(m.s, 0)}`); }
  } else if (what !== 'plans' && what !== 'classes') print(rows);
  void SLOTS; void RARITIES; void makeClass;
}
