import { CLASS, CLASSES, REACTIONS, REACTION, RELICS, RELIC } from '../armoury/index.js';
import { foeDef } from '../raid/foes.js';
import '../raid/heroes.js';
import { ROOM_TYPES } from '../raid/rooms.js';
import { HAZARD } from '../raid/hazards.js';
import { NODE } from '../run/map.js';
/** Turns the logs of playRun() into tables. Pure: logs in, text out. */

/** The table of docs/ROGUELIKE.md. */
export const TARGETS = [
  { id: 'a', accuracy: .85, policy: 'sensible', heat: 0, want: [.03, .08] }, { id: 'b', accuracy: .92, policy: 'sensible', heat: 0, want: [.15, .25] }, { id: 'c', accuracy: .92, policy: 'random', heat: 0, want: [0, null] },
  { id: 'd', accuracy: .97, policy: 'strong', heat: 0, want: [.45, .6] }, { id: 'e', accuracy: .97, policy: 'strong', heat: 10, want: [.1, .18] }, { id: 'f', accuracy: .99, policy: 'strong', heat: 20, want: [.02, .06] },
];
/** How the runs of a report are dealt: enough of the rare winners. */
export const SHARE = { a: 5, b: 6, c: 4, d: 7, e: 6, f: 6 };

const mean = (l, f = (x) => x) => l.length ? l.reduce((s, x) => s + f(x), 0) / l.length : 0, quant = (l, q) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
/** Wilson's 95% interval for k of n. */
export function interval(k, n, z = 1.96) { if (!n) return [0, 1]; const p = k / n, d = 1 + z * z / n, m = p + z * z / 2 / n, e = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n); return [Math.max(0, (m - e) / d), Math.min(1, (m + e) / d)]; }
const pc = (x, d = 0) => `${(x * 100).toFixed(d)}%`, ci = (k, n) => { const [a, b] = interval(k, n); return `${pc(a, a < .1 ? 1 : 0)} to ${pc(b, b < .1 ? 1 : 0)}`; };
const wins = (l) => l.filter(x => x.won).length, rate = (l) => l.length ? wins(l) / l.length : 0;
/** Rows of cells into aligned text. The first column leans left, the others right. */
export function table(head, rows) { const all = [head, ...rows.map(r => r.map(x => x === null || x === undefined ? '' : String(x)))], w = head.map((_, i) => Math.max(...all.map(r => (r[i] ?? '').length))); return all.map((r, k) => '  ' + r.map((c, i) => i ? (c ?? '').padStart(w[i]) : (c ?? '').padEnd(w[i])).join('  ') + (k ? '' : '\n  ' + w.map(n => '-'.repeat(n)).join('  '))).join('\n'); }
const groupOf = (l) => `${l.accuracy}|${l.policy}|${l.heat}|${l.length}`;

export function targets(logs) {
  const plain = (l) => l.length === 'full' && l.difficulty === 'medium', of = (t, l) => l.accuracy === t.accuracy && l.policy === t.policy && l.heat === t.heat, base = rate(logs.filter(l => plain(l) && of(TARGETS[1], l))), others = new Map();
  for (const l of logs) if (!plain(l) || !TARGETS.some(t => of(t, l))) { const k = `${groupOf(l)}|${l.difficulty}`; if (!others.has(k)) others.set(k, []); others.get(k).push(l); }
  const row = (t, l) => [pc(t.accuracy), t.policy, t.heat, l.length, l.length ? pc(rate(l), 1) : '', l.length ? ci(wins(l), l.length) : ''], judge = (t, l) => { const p = rate(l), hi = t.want[1] ?? base / 3, [a, b] = interval(wins(l), l.length); return !l.length ? '' : p >= t.want[0] && p <= hi ? 'met' : b >= t.want[0] && a <= hi ? 'within error' : p > hi ? 'too easy' : 'too hard'; };
  return table(['player', 'policy', 'Heat', 'runs', 'win rate', '95% interval', 'target', ''], [...TARGETS.map(t => { const l = logs.filter(x => plain(x) && of(t, x)); return [...row(t, l), t.want[1] === null ? `under ${pc(base / 3, 1)}` : `${pc(t.want[0])} to ${pc(t.want[1])}`, judge(t, l)]; }), ...[...others.values()].map(l => [...row(l[0], l), '', [l[0].length === 'full' ? '' : l[0].length, l[0].difficulty === 'medium' ? '' : l[0].difficulty].filter(Boolean).join(', ')])]);
}
/** How many of the winners have nothing in common. */
export function variety(logs) {
  const w = logs.filter(l => l.won && l.policy === 'strong').map(l => l.relics); if (w.length < 8) return null; const n = {}; for (const r of w) for (const id of r) n[id] = (n[id] || 0) + 1; const top = Object.entries(n).sort((a, b) => b[1] - a[1]); let apart = 0, pairs = 0; for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) { pairs++; if (!w[i].some(x => w[j].includes(x))) apart++; }
  const without = (k) => w.filter(r => !top.slice(0, k).some(([id]) => r.includes(id))).length / w.length; return { wins: w.length, top: top.slice(0, 5).map(([id, k]) => [RELIC[id]?.name || id, k / w.length]), apart: apart / pairs, without1: without(1), without3: without(3) };
}
export function deaths(logs) {
  const late = logs.filter(l => l.outstayed && !l.won), d = logs.filter(l => !l.won && l.heat === 0 && l.policy === 'sensible' && l.accuracy === .92), all = logs.filter(l => l.death); if (!all.length) return ''; const by = {}; for (const l of all) { const k = l.death.worst; by[k] = (by[k] || 0) + 1; } const node = (k) => pc(all.filter(l => l.death.node === k).length / all.length), rooms = {}; for (const l of all) rooms[l.death.room] = (rooms[l.death.room] || 0) + 1; const win = all.map(l => l.death.window).filter(x => x > 0), warn = all.map(l => l.death.warned).filter(x => x !== null), acts = d.map(l => l.act);
  return [`  ${all.length} deaths. ${['gig', 'medley', 'elite', 'boss'].map(k => `${NODE[k].name} ${node(k)}`).join(', ')}. The Alarm stood at ${mean(all, l => l.death.alarm).toFixed(1)}, and ${mean(all, l => l.death.before).toFixed(0)} Cover had walked into that song.`,
    late.length && `  ${late.length} more runs ended because a boss was still standing after the last night.`,
    `  Rooms: ${Object.entries(rooms).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${ROOM_TYPES[k]?.name || k} ${pc(n / all.length)}`).join(', ')}.`,
    `  Who did most of it: ${Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${nameOf(k)} ${pc(n / all.length)}`).join(', ')}.`,
    d.length && `  A lost run at 92% ends in act ${quant(acts, .5)} (median; ${[1, 2, 3].map(a => `act ${a}: ${pc(acts.filter(x => x === a).length / Math.max(1, acts.length))}`).join(', ')}).`,
    win.length && `  In ${pc(win.length / all.length, 1)} of deaths one single parry more would have saved the run. The first claw that would have done it came ${quant(win, .5).toFixed(0)} s before the end (median), 8 s or more in ${pc(win.filter(x => x >= 8).length / win.length, 1)} of them. In the rest it takes more than one.`,
    `  Clean play from the last chance on saves the run (test/raid.foes.test.mjs holds it to that).${warn.length ? ` The last chance was called ${quant(warn, .5).toFixed(0)} s before the end (shortest: ${Math.min(...warn).toFixed(1)} s) and came ${(logs.reduce((s, l) => s + l.chances, 0) / logs.reduce((s, l) => s + l.songs, 0) * 100).toFixed(0)} times in 100 songs; ${pc(1 - all.length / Math.max(1, logs.reduce((s, l) => s + l.chances, 0)))} of them were survived.` : ''}`,
    `  ${pc(mean(all, l => l.death.followers))} of the Cover lost in the last song went to foes that had followed from an earlier room.`].filter(Boolean).join('\n');
}
const nameOf = (id) => foeDef(id)?.name || HAZARD[id]?.name || (id === 'room' ? 'the room' : id);
/** Stop by stop: what they cost, and how often people get what they came for. */
export function stops(logs) {
  const rows = []; for (const k of ['gig', 'medley', 'elite', 'boss']) for (const act of [1, 2, 3]) { const l = logs.flatMap(x => x.played).filter(p => p.node === k && p.act === act); if (l.length < 5) continue; const g = l.filter(p => p.goal), d = l.filter(p => p.down !== null), r = l.filter(p => p.rounds?.n);
    rows.push([`${NODE[k].name}, act ${act}`, l.length, mean(l, p => p.sec).toFixed(0), mean(l, p => p.percent).toFixed(0), mean(l, p => p.lost).toFixed(0), pc(l.filter(p => p.failed).length / l.length, 1), g.length ? pc(g.filter(p => !p.failed && p.goal.score >= p.goal.points).length / g.length) : '', g.length ? quant(g.map(p => p.goal.score / p.goal.points), .5).toFixed(2) : '', d.length ? pc(d.filter(p => p.down).length / d.length) : '', r.length ? pc(r.reduce((s, p) => s + p.rounds.won, 0) / r.reduce((s, p) => s + p.rounds.n, 0)) : '']); }
  return table(['stop', 'played', 'seconds', 'notes hit', 'Cover lost', 'died', 'riff score beaten', 'score / goal', 'opponent down', 'rounds won'], rows);
}
export function lengths(logs) {
  const rows = []; for (const length of ['full', 'quick']) for (const won of [true, false]) { const l = logs.filter(x => x.length === length && x.won === won); if (l.length < 3) continue; const m = l.map(x => x.minutes); rows.push([`${length}, ${won ? 'won' : 'lost'}`, l.length, mean(l, x => x.songs).toFixed(1), mean(l, x => x.music).toFixed(0), mean(m).toFixed(0), `${quant(m, .1).toFixed(0)} to ${quant(m, .9).toFixed(0)}`, mean(l, x => x.relics.length).toFixed(1), mean(l, x => x.perks.length).toFixed(1), mean(l, x => x.earned || 0).toFixed(0)]); }
  return table(['run', 'n', 'songs', 'music, min', 'all, min', '80% of them', 'relics', 'crew', 'swag earned'], rows);
}
/**
 * Win rate of the runs that have something against the runs that do not, group by group (same player, same policy, same Heat), so that the strong
 * half of the table does not speak for the weak one. `has(log)` → true, false, or null: does not count. 1 is average.
 */
export function lift(logs, has) {
  const groups = new Map(); for (const l of logs) { const k = groupOf(l); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); } let got = 0, want = 0, n = 0, v = 0; for (const l of groups.values()) { const p = rate(l); if (p <= 0) continue; for (const x of l) { const h = has(x); if (!h) continue; n++; want += p; got += x.won; v += p * (1 - p); } }
  return { n, ratio: want ? got / want : 0, error: want ? 1.96 * Math.sqrt(v) / want : 0 };
}
const liftRow = (name, x, more = []) => [name, x.n, x.n ? x.ratio.toFixed(2) : '', x.n ? `±${x.error.toFixed(2)}` : '', ...more];
const flag = (x) => x.ratio - x.error > 1.6 ? 'too strong' : x.ratio + x.error < .6 ? 'too weak' : '';
export function classes(logs) {
  const rows = CLASSES.map(c => { const x = lift(logs, l => l.classId === c.id); return liftRow(c.name, x, [c.variants.map(v => { const y = lift(logs, l => l.classId === c.id && l.variant === v.id); return `${v.name} ${y.ratio.toFixed(2)}`; }).join(', '), flag(x)]); }); return table(['villain', 'runs', 'win rate', '95%', 'variants', ''], rows);
}
/** Relics and reactions, judged by the runs that brought them into an act: what somebody found in act 3 says more about getting there than about the thing. */
export function owned(logs, key, defs, name, { least = 12 } = {}) {
  const late = logs.map(l => ({ ...l, kit: l.kits[l.length === 'quick' ? 2 : 3] })).filter(l => l.kit), rows = defs.map(d => ({ d, x: lift(late, l => l.kit[key].includes(d.id)) })).filter(r => r.x.n >= least).sort((a, b) => b.x.ratio - a.x.ratio);
  const cell = (r) => `${name(r.d)} ${r.x.ratio.toFixed(2)} ±${r.x.error.toFixed(2)} (${r.x.n})${flag(r.x) ? ' ' + flag(r.x).toUpperCase() : ''}`, out = []; for (let i = 0; i < rows.length; i += 3) out.push('  ' + rows.slice(i, i + 3).map(r => cell(r).padEnd(46)).join('')); return out.join('\n');
}
export function foes(logs) {
  const all = {}; for (const l of logs) for (const id in l.foes) { const a = all[id] ||= { met: 0, lost: 0, killed: 0 }, b = l.foes[id]; a.met += b.met || 0; a.lost += b.lost || 0; a.killed += b.killed || 0; } const dead = logs.filter(l => l.death).length, rows = Object.entries(all).filter(([id, a]) => a.met >= 15 || HAZARD[id]).sort((a, b) => b[1].lost / Math.max(1, b[1].met) - a[1].lost / Math.max(1, a[1].met));
  return table(['foe', 'kind', 'met', 'Cover each', 'last blow', 'win rate of runs that met it'], rows.map(([id, a]) => { const x = lift(logs, l => (l.foes[id]?.met || 0) >= 1); return [nameOf(id), HAZARD[id] ? 'hazard' : foeDef(id)?.kind || '', a.met || '', a.met ? (a.lost / a.met).toFixed(1) : `${a.lost.toFixed(0)} in all`, dead ? pc(a.killed / dead, 1) : '', a.met ? `${x.ratio.toFixed(2)} ±${x.error.toFixed(2)}` : '']; }));
}
export function doors(logs) {
  const sum = (key) => { const all = {}; for (const l of logs) for (const id in l[key]) { const a = all[id] ||= { n: 0, lost: 0, died: 0, clean: 0 }; for (const k in a) a[k] += l[key][id][k] || 0; } return all; }, d = sum('doors'), r = sum('rooms');
  return table(['room', 'entered', 'Cover each', 'clean', 'deaths per 1000', 'chosen at a door', 'Cover each', 'win rate, chosen often'], Object.entries(r).sort((a, b) => b[1].n - a[1].n).map(([id, a]) => { const c = d[id], share = (l) => { const n = Object.values(l.doors).reduce((s, x) => s + x.n, 0); return n >= 6 ? (l.doors[id]?.n || 0) / n : null; }, mid = quant(logs.map(share).filter(x => x !== null), .67), x = c ? lift(logs, l => { const s = share(l); return s === null ? null : s > mid; }) : null; return [ROOM_TYPES[id]?.name || id, a.n, (a.lost / a.n).toFixed(1), pc(a.clean / a.n), (a.died / a.n * 1000).toFixed(1), c?.n || '', c ? (c.lost / c.n).toFixed(1) : '', x && x.n > 20 ? `${x.ratio.toFixed(2)} ±${x.error.toFixed(2)}` : '']; }));
}
/** The whole thing. */
export function report(logs, { full = true } = {}) {
  const v = variety(logs), part = (title, text) => text ? `\n${title}\n${text}` : ''; return [part('WIN RATES', targets(logs)), part('HOW LONG', lengths(logs)), part('STOPS', stops(logs)), part('HOW IT ENDS', deaths(logs)),
    v ? part('DO ALL WINS LOOK THE SAME', `  ${v.wins} wins of the strong policy. Most common relics: ${v.top.map(([n, p]) => `${n} ${pc(p)}`).join(', ')}.\n  ${pc(v.without1)} of the wins do without the most common one, ${pc(v.without3)} without any of the top three. Two random winners share no relic at all in ${pc(v.apart)} of cases.`) : '',
    part('VILLAINS (win rate against the average of the same player, policy and Heat)', classes(logs)), full ? part('ROOMS AND DOORS', doors(logs)) : '', full ? part('FOES', foes(logs)) : '', full ? part('RELICS brought into the last act (runs)', owned(logs, 'relics', RELICS, d => d.name)) : '', full ? part('REACTIONS ready at the start of the last act (runs)', owned(logs, 'reactions', REACTIONS, d => d.name)) : ''].filter(Boolean).join('\n');
}
export { CLASS, REACTION };
