import { bandAwards } from './awards.js';
/** What the band adds to a player's own Results. `starUses` counts what this player fired; villainy.deployed is how often it burned for them. */
export function playerResults(x, all = 1) {
  const s = x.session, r = s.finish(); return Object.assign(r, {
    part: x.part, name: x.name, ai: !!x.ai, share: 0, points: 0, saves: x.saves ?? 0, saved: [...(x.saved || [])], downs: x.downs ?? 0, down: x.status === 'down', revivesLeft: x.revives ?? 0, downSeconds: x.downFor ?? 0, away: x.status === 'away', awaySeconds: x.awayFor ?? 0,
    joinedAt: x.joinedAt ?? 0, unisons: x.unisons ?? 0, harmonies: x.harmonies ?? 0, lockedSeconds: x.lockedFor ?? 0, fired: x.fired ?? 0, starUses: x.fired ?? r.starUses, dropped: x.dropped || [], award: null,
  });
}
/**
 * players[i] = that player's own Results plus their role in the band (see playerResults) and one `award` {id, name, icon, text}. Bandmates made of numbers are in
 * the list with ai: true and no award. `carried` = {player, share, times} when somebody did half as much again as their part of the work, else null.
 */
export function bandResults(b) {
  const st = b.state, players = b.seats.map(x => playerResults(x)), people = players.filter(p => !p.ai); for (const p of players) { p.share = st.share[p.player]; p.points = Math.round(st.points[p.player]); }
  const shown = people.filter(p => p.judged || !p.away); bandAwards(shown).forEach((a, i) => { shown[i].award = a; });
  const top = shown.reduce((a, p) => !a || p.share > a.share ? p : a, null), times = top ? top.share * shown.length : 0, completed = st.over && !st.failed;
  return {
    mode: 'band', songId: b.chart.songId, seed: b.seed, score: st.score, stars: st.stars, starProgress: st.starProgress, percent: st.percent, bonus: Math.round(st.bonus), gold: st.stars === 6, failed: st.failed, failedAt: st.failed ? b.failedAt : -1, completed,
    count: people.length, lineup: b.seats.filter(x => !x.ai).map(x => x.part), assisted: people.some(p => p.assisted), unisons: st.unisons, harmonies: b.chords, lockedSeconds: b.lockedFor, starUses: b.fired, saves: people.reduce((a, p) => a + p.saves, 0), downs: people.reduce((a, p) => a + p.downs, 0),
    carried: shown.length > 1 && times >= 1.5 ? { player: top.player, name: top.name, share: top.share, times } : null, rock: { end: st.rock, low: b.low }, timeline: b.line, players,
  };
}
