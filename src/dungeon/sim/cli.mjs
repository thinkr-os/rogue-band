/**
 * The balance report.
 *
 *     node src/dungeon/sim/cli.mjs                     about a minute: every row of the balance table, how runs end, villains, rooms, foes, relics, reactions
 *     node src/dungeon/sim/cli.mjs --seconds 300       the same with tighter intervals
 *     node src/dungeon/sim/cli.mjs --items plans       the same question for the first decision of a run
 *     node src/dungeon/sim/cli.mjs --items             an experiment: what is one relic, or one reaction, worth when a run simply starts with it?
 *
 *   --just a,b      with --items: only these           --workers 4   threads, at idle priority; 4 is the most there is       --seed 0        where the seeds start, so that two reports can be independent
 *   --only bd     rows of the table (a to f)        --who .99:strong:0,.9:sensible:5   other people instead of the table
 *   --quick         quick runs instead of full ones         --difficulty hard
 *   --save x.json keep the logs                     --load a.json,b.json  report on logs that were kept (nothing is played)
 *   --patch '{"TUNE":{"alarm":{"song":4}}}'         try other numbers without editing a file (TUNE from raid/tuning.js, PRESSURE from run/heat.js)
 */
import fs from 'node:fs';
import { MAX_WORKERS, playAll } from './pool.mjs';
import { SHARE, TARGETS, report, table } from './report.js';
import { PLANS } from '../run/plans.js';
import { CLASSES, RELICS, REACTIONS, makeRelic } from '../armoury/index.js';

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? def : process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] === undefined ? true : process.argv[i + 1]; };
const seconds = +arg('seconds', 52), workers = +arg('workers', MAX_WORKERS), seed0 = +arg('seed', 0), only = arg('only', null), length = arg('quick', false) ? 'quick' : 'full', difficulty = arg('difficulty', 'medium'), save = arg('save', null), load = arg('load', null), patch = arg('patch', null) ? JSON.parse(arg('patch')) : null, t0 = Date.now();
/** Every villain and every variant equally often. */
const villain = (k) => { const c = CLASSES[k % CLASSES.length]; return { classId: c.id, variant: c.variants[Math.floor(k / CLASSES.length) % c.variants.length].id }; };
const took = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`;

if (load) { const logs = load.split(',').flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8'))); console.log(`${logs.length} runs`); console.log(arg('items', false) ? items(logs) : report(logs)); }
else if (arg('items', false)) {
  // the same players and seeds with one thing more in the bag. Runes for a reaction sit on red and yellow, the frets that every difficulty has
  const kind = arg('items'), who = [{ accuracy: .92, policy: 'sensible', heat: 0 }, { accuracy: .97, policy: 'strong', heat: 0 }, { accuracy: .97, policy: 'strong', heat: 10 }], jobs = [], n = +arg('runs', 9999); const things = kind === 'plans' ? PLANS.filter(p => !p.when).map(p => ({ tag: `plan:${p.id}`, plan: p.id })) : [...(kind === 'reactions' ? [] : RELICS.map(d => ({ tag: `relic:${d.id}`, grant: [makeRelic(d.id)] }))), ...(kind === 'relics' ? [] : REACTIONS.filter(r => r.id !== 'resonance').map(r => ({ tag: `reaction:${r.id}`, runes: r.of })))];
  const just = arg('just', null), these = just ? things.filter(x => just.split(',').includes(x.tag.split(':')[1])) : things; for (let i = 0; i < n && jobs.length < 60000; i++) for (const x of these) jobs.push({ ...who[i % who.length], length, difficulty, seed: `${seed0 + i}`, crates: true, ...villain(seed0 + i), tag: x.tag, ...(x.plan ? { plan: x.plan } : x.runes ? { sockets: x.runes } : { grant: x.grant }) });
  const logs = await playAll(jobs, { workers, seconds, patch }); if (save) fs.writeFileSync(save, JSON.stringify(logs)); console.log(`${logs.length} runs in ${took()}\n${items(logs)}`);
} else {
  const who = arg('who', null), rows = who ? who.split(',').map((x, i) => { const [a, policy = 'strong', heat = 0] = x.split(':'); return { id: `x${i}`, accuracy: +a, policy, heat: +heat }; }) : TARGETS.filter(t => !only || only.includes(t.id)), jobs = [], deck = rows.flatMap(t => Array.from({ length: SHARE[t.id] || 5 }, (_, k) => [t, (k + .5) / (SHARE[t.id] || 5)])).sort((a, b) => a[1] - b[1]).map(x => x[0]), n = {}; for (let i = 0; jobs.length < 60000; i++) { const t = deck[i % deck.length], k = n[t.id] = (n[t.id] || 0) + 1; jobs.push({ accuracy: t.accuracy, policy: t.policy, heat: t.heat, length, difficulty, seed: seed0 + k, ...villain(seed0 + k) }); }
  const logs = await playAll(jobs, { workers, seconds, patch }); if (save) fs.writeFileSync(save, JSON.stringify(logs)); console.log(`${logs.length} runs, ${logs.reduce((s, l) => s + l.songs, 0)} songs in ${took()}`); console.log(report(logs, { full: !arg('brief', false) }));
}
/** Every thing against the average of all of them, person by person. */
function items(logs) {
  const p = {}, by = {}; for (const l of logs) { const g = `${l.accuracy}|${l.policy}|${l.heat}`, a = p[g] ||= [0, 0]; a[0] += l.won; a[1]++; } for (const l of logs) { const g = p[`${l.accuracy}|${l.policy}|${l.heat}`], b = by[l.tag] ||= { n: 0, got: 0, want: 0, v: 0 }, q = g[0] / g[1]; b.n++; b.got += l.won; b.want += q; b.v += q * (1 - q); }
  const all = Object.values(p).map(([k, n]) => `${(k / n * 100).toFixed(0)}% of ${n}`).join(', '), rows = Object.entries(by).map(([tag, b]) => ({ tag, n: b.n, ratio: b.got / b.want, e: 1.96 * Math.sqrt(b.v) / b.want })).sort((a, b) => b.ratio - a.ratio); return `win rates of the ${Object.keys(p).length} players: ${all}\n` + ['relic', 'reaction', 'plan'].map(k => { const l = rows.filter(r => r.tag.startsWith(k + ':')); return l.length ? `\n${k.toUpperCase()}S given at the start of the run\n` + table(['', 'runs', 'win rate', '95%', ''], l.map(r => [r.tag.split(':')[1], r.n, r.ratio.toFixed(2), `±${r.e.toFixed(2)}`, r.ratio > 1.6 ? 'high' : r.ratio < .6 ? 'low' : ''])) : ''; }).join('\n');
}
