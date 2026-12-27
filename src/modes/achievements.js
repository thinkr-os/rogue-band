import { DIFFICULTIES } from '../core/types.js';
import { DISTRICTS } from './career/districts.js';
import { PERKS } from './heist/perks.js';
import { contractsOf } from './contracts.js';

/**
 * `have(v)` reads progress straight from the save, so achievements are retroactive. `add(r, c)` is for things only one song can show:
 * its return value is added to v.counters[id] (or the largest is kept when `best`). r = result, c = { meta, mode, contracts, difficulty, hour }.
 */
const a = (id, name, text, need, reward, icon, src, extra = {}) => ({ id, name, text, need, reward, icon, secret: false, ...(typeof src === 'function' ? { have: src } : src), ...extra });
const S = (k) => (v) => v.stats[k];
const gigsDone = (v, d) => ['g1', 'g2', 'g3', 'g4', 'g5', 'encore', 'boss'].map(k => v.career.gigs[`${d.id}.${k}`]);
export const ACHIEVEMENTS = [
  a('first', 'First Gig', 'Finish a song.', 1, 100, 'guitar', S('clears')),
  a('songs25', 'Repeat Customer', 'Finish 25 songs.', 25, 300, 'note', S('clears')),
  a('songs100', 'Back Catalogue Of Noise', 'Finish 100 songs.', 100, 1000, 'disc', S('clears')),
  a('notes5k', 'Death By Five Thousand Cuts', 'Hit 5,000 notes.', 5000, 250, 'pick', S('hits')),
  a('notes50k', 'Finger Food', 'Hit 50,000 notes.', 50000, 1200, 'pick', S('hits')),
  a('streak100', 'Unbroken', 'Keep a streak of 100.', 100, 200, 'chain', S('bestStreak')),
  a('streak300', 'Do Not Interrupt Me', 'Keep a streak of 300.', 300, 500, 'chain', S('bestStreak')),
  a('streak700', 'The Full Monologue', 'Keep a streak of 700.', 700, 1500, 'chain', S('bestStreak')),
  a('five1', 'Five Star Menace', 'Get five stars.', 1, 150, 'star', S('fiveStars')),
  a('five30', 'Constellation Of Spite', 'Get five stars 30 times.', 30, 900, 'star', S('fiveStars')),
  a('fc1', 'No Notes', 'Full combo a song. No notes missed, no notes from the critics.', 1, 400, 'crown', S('fcs')),
  a('fc10', 'Ten Out Of Ten', 'Full combo 10 songs.', 10, 1200, 'crown', S('fcs')),
  a('fcExpert', 'Inhuman Resources', 'Full combo a song on Expert.', 1, 2000, 'crown', { add: (r, c) => r.fc && c.difficulty === 'expert' ? 1 : 0 }),
  a('swiss', 'Swiss Made', 'Make 80% of your hits Perfect in one song.', 1, 500, 'watch', { add: r => !r.failed && r.hits >= 60 && r.perfects / r.hits >= .8 ? 1 : 0 }),
  a('villainy50', 'Pantomime', 'Go Rogue 50 times.', 50, 300, 'snake', S('villainy')),
  a('villainy300', 'He Is Behind You', 'Go Rogue 300 times.', 300, 1000, 'snake', S('villainy')),
  a('powers50', 'Licensed Premises', 'Fire 50 powers.', 50, 300, 'bolt', S('powers')),
  a('powers300', 'Unlicensed Premises', 'Fire 300 powers.', 300, 1000, 'bolt', S('powers')),
  a('rolls60', 'Wrist Assessment', 'Finish 60 Shred Rolls.', 60, 400, 'drum', S('rolls')),
  a('drops50', 'Structural Damage', 'Be there for 50 drops.', 50, 400, 'dynamite', S('drops')),
  a('comeback', 'Twitching Corpse', 'Finish a song after your rock meter all but hit zero.', 1, 400, 'heart', { add: r => !r.failed && !r.assisted && r.lowRock <= .06 ? 1 : 0 }),
  a('climb', 'Difficult Child', 'Finish a song on every difficulty.', DIFFICULTIES.length, 500, 'ladder', v => DIFFICULTIES.filter(d => v.stats.byDifficulty[d] > 0).length),
  a('expert25', 'Beyond Parental Advisory', 'Finish 25 songs on Expert.', 25, 1500, 'ladder', v => v.stats.byDifficulty.expert || 0),
  a('contract1', 'Sign Here', 'Finish a song under a Contract.', 1, 150, 'pen', S('contracts')),
  a('contract3', 'Terms And Conditions', 'Five stars with three Contracts at once.', 1, 1200, 'pen', { add: (r, c) => r.stars >= 5 && c.contracts >= 3 ? 1 : 0 }),
  a('contractAll', 'The Small Print', 'Finish a song under 12 different Contracts.', Math.min(12, contractsOf(3).length), 1500, 'pen', v => Object.keys(v.counters).filter(k => k.startsWith('contract:')).length),
  a('district1', 'First On The Bill', 'Win over your first district.', 1, 300, 'flag', v => DISTRICTS.filter(d => v.career.districts[d.id]?.taken).length),
  a('district4', 'Top Half Of The Poster', 'Win over four districts.', 4, 800, 'flag', v => DISTRICTS.filter(d => v.career.districts[d.id]?.taken).length),
  a('district7', 'Goodwell, Badly', 'Win over the whole city.', DISTRICTS.length, 3000, 'flag', v => DISTRICTS.filter(d => v.career.districts[d.id]?.taken).length),
  a('sweep', 'Leave Nothing', 'Five stars on every show in one district.', 7, 1500, 'flag', v => Math.max(0, ...DISTRICTS.map(d => gigsDone(v, d).filter(g => g?.stars >= 5).length))),
  a('hustler', 'Side Hustler', 'Finish 15 side hustles in The Come Up.', 15, 800, 'dice', v => Object.values(v.career.gigs).filter(g => g.hustle).length),
  a('boss10', 'Upstaged', 'Beat 10 Headliners, anywhere.', 10, 900, 'trophy', S('battlesWon')),
  a('heistAct', 'Out Of The Pubs', 'Get through the first act of a Rogue Tour.', 1, 250, 'van', v => v.heist.bosses),
  a('heistWin', 'World Tour Of One City', 'Finish a whole Rogue Tour.', 1, 1500, 'map', v => v.heist.wins),
  a('heat5', 'Next Big Thing', 'Finish a Rogue Tour at Hype 5.', 1, 2500, 'flame', v => Object.keys(v.heist.beaten).some(h => +h >= 5) ? 1 : 0),
  a('heat10', 'Everyone Knows Your Name', 'Finish a Rogue Tour at Hype 10.', 1, 6000, 'flame', v => v.heist.beaten[10] ? 1 : 0),
  a('crew5', 'Full Crew', 'Have five members of one crew on one Rogue Tour.', 1, 500, 'fist', v => v.counters.crew5 || 0),
  a('cursed3', 'What Could Go Wrong', 'Carry three cursed perks at once. They attract each other.', 1, 700, 'skull', v => v.counters.cursed3 || 0),
  a('collector', 'Hoarder', 'Find 40 different perks.', 40, 1500, 'crate', v => v.heist.found.filter(id => PERKS.some(p => p.id === id)).length),
  a('daily1', 'Daily Bread, Buttered', 'Finish a daily challenge.', 1, 150, 'calendar', v => Object.values(v.challenges.days).filter(d => d.done).length),
  a('daily7', 'Creature Of Habit', 'Finish the daily seven days in a row.', 7, 1200, 'calendar', v => v.challenges.bestStreak),
  a('jobs20', 'Odd Gigs, Very Odd', 'Finish 20 side gigs.', 20, 900, 'calendar', v => v.challenges.jobsDone),
  a('practice', 'Rehearsing In Secret', 'Play a practice section clean at full speed, 10 times.', 10, 400, 'metronome', v => v.counters.practiceClean || 0),
  a('artists25', 'Equal Opportunity Racket', 'Finish songs by 25 different artists.', 25, 700, 'record', v => Object.keys(v.artists).length),
  a('spend', 'Gear Acquisition Syndrome', 'Spend $15,000 in the shop.', 15000, 1000, 'cash', S('spent')),
  a('party', 'Bad Company', 'Finish a pass-the-guitar night.', 1, 300, 'people', v => v.counters.party || 0),
  a('long', 'One More Verse', 'Finish a song longer than ten minutes.', 1, 600, 'clock', { add: r => !r.failed && r.duration >= 600 ? 1 : 0 }),
  a('level25', 'Household Name', 'Reach fame level 25.', 25, 1500, 'poster', v => v.counters.level || 1),
  // secret
  a('oneNote', 'We Do Not Talk About It', 'Miss exactly one note.', 1, 250, 'tear', { add: r => !r.failed && r.misses === 1 && r.total >= 60 ? 1 : 0 }, { secret: true }),
  a('avant', 'Ahead Of Their Time', 'Fail a song in under 25 seconds.', 1, 50, 'tomato', { add: r => r.failed && r.seconds < 25 ? 1 : 0 }, { secret: true }),
  a('night', 'Nobody Sleeps', 'Play between two and five in the morning.', 1, 200, 'moon', { add: (r, c) => c.hour >= 2 && c.hour < 5 ? 1 : 0 }, { secret: true }),
  a('comet', 'Same Again', 'Finish the same song ten times.', 10, 300, 'record', v => Math.max(0, ...Object.values(v.songs).map(s => s.clears)), { secret: true }),
];
export const ACHIEVEMENT = Object.fromEntries(ACHIEVEMENTS.map(x => [x.id, x]));
export const progressOf = (x, v) => Math.min(x.need, x.have ? x.have(v) : v.counters[x.id] || 0);

/** Update per-song counters, then return everything newly earned. */
export function checkAchievements(v, r, c, now) {
  if (r) for (const x of ACHIEVEMENTS) if (x.add && !v.achievements[x.id]) { const n = x.add(r, c); if (n) v.counters[x.id] = (v.counters[x.id] || 0) + n; }
  const out = []; for (const x of ACHIEVEMENTS) if (!v.achievements[x.id] && progressOf(x, v) >= x.need) { v.achievements[x.id] = now; out.push(x); }
  return out;
}
