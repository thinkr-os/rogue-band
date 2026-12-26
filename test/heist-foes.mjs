// How hard is each boss and guard, really? Fights between a player made of numbers and every one of them: node test/heist-foes.mjs [fights each]. Prints the bias the balance tests use.
import { GameSession, Rival, Battle, pickClip, joinClips } from '../src/game/index.js'; import { BOSSES, GUARDS } from '../src/modes/heist/foes.js'; import { HEROES } from '../src/modes/career/heroes.js'; import { fakeChart } from './lib/fakeChart.js';
export function fight(foe, me, skill, seed, { clip = !!foe.guard, difficulty = 'medium' } = {}) {
  let chart = { ...fakeChart({ seed: seed % 11 + 1, duration: 170 }), songId: 'x' + seed }; if (clip) chart = joinClips([{ chart, ...pickClip(chart, { seconds: 80, seed }) }]).chart;
  const mk = (i) => new GameSession({ chart, difficulty, mode: 'battle', seed: seed + i, player: i, loot: 'battle', assist: { noFail: true } }), a = mk(0), b = mk(1), ra = new Rival({ session: a, skill: me, seed: seed + 5 }), rb = new Rival({ session: b, skill, seed: seed + 99, personality: foe.personality }), B = new Battle(a, b, { seed, boss: { ...foe, skill } }), seen = {}; B.on('bossTell', e => { seen[e.attack] = (seen[e.attack] || 0) + 1; }); let open = 0; B.on('exposed', e => { if (e.on) open++; });
  for (let i = -60; i / 60 < chart.duration + 1 && !B.state.over; i++) { const t = i / 60; ra.update(t); rb.update(t); a.update(t); b.update(t); B.update(t); } const w = B.finish(); return { won: w.winner === 0, seen, open };
}
if (process.argv[1]?.endsWith('heist-foes.mjs')) {
  const N = +process.argv[2] || 40, part = (process.argv[3] || '').split(',').filter(Boolean); for (const f of [...Object.values(HEROES), ...BOSSES, ...GUARDS].filter(f => !part.length || part.includes(f.id))) {
    let sum = 0, n = 0, open = 0; const seen = {}; for (const s of [.45, .6, .75]) for (let k = 0; k < N; k++) { const r = fight(f, s, s, k * 17 + 3); sum += r.won; n++; open += r.open; for (const a in r.seen) seen[a] = (seen[a] || 0) + r.seen[a]; }
    const p = Math.max(.01, Math.min(.99, sum / n)); console.log(`${f.id.padEnd(12)} equal player wins ${(p * 100).toFixed(0).padStart(3)}%  bias ${(Math.log(p / (1 - p)) / 17).toFixed(3).padStart(6)}  openings ${(open / n).toFixed(1)}  ${f.attacks.map(a => `${a.id} ${((seen[a.id] || 0) / n).toFixed(1)}`).join('  ')}`);
  }
}
