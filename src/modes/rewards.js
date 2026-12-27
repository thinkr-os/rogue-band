import { clamp } from '../core/math.js';
import { contractBonus } from './contracts.js';
import { money } from './text.js';

/** Harder charts pay more, because they are. */
export const DIFF_PAY = { beginner: .55, easy: .75, medium: 1, hard: 1.35, expert: 1.75 };
const DIFF_NAME = { beginner: 'Beginner', easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };
const BASE = 60, STAR = 24;
const r5 = (x) => Math.round(x / 5) * 5;
const lengthOf = (sec) => clamp((sec || 200) / 210, .35, 3);

/**
 * What one song pays, with a reason for every dollar.
 * @param {{ r:object, difficulty:string, door?:{label:string, amount:number}, firstClear?:boolean, beatBest?:boolean, repeats?:number, extra?:{id,label,amount}[] }} o
 *   door: the venue's fee (career gigs, Heists); without it the song pays busking rates. repeats: times this song already paid out today.
 */
export function payout({ r, difficulty, door = null, beatBest = false, repeats = 0, extra = [] }) {
  const lines = [], add = (id, label, amount) => { const a = r5(amount); if (a) lines.push({ id, label, amount: a, text: money(a) }); return a; }, L = lengthOf(r.duration);
  if (r.failed) {
    add('sympathy', r.survived >= 1 ? 'Runner-up money' : r.survived > .5 ? 'Half a show, half a hat of change' : 'They paid you to stop', (door ? door.amount * .25 : 40) * clamp(r.survived, .15, 1));
  } else {
    add('door', door?.label || 'Busking', door ? door.amount : BASE * L);
    const per = door ? door.amount * .09 : STAR * L; if (r.stars) add('stars', `${r.stars} star${r.stars > 1 ? 's' : ''}`, per * r.stars * (1 + r.stars * .06));
    if (r.bestStreak >= 50) add('streak', `Streak of ${r.bestStreak}`, Math.min(120, 8 * Math.sqrt(r.bestStreak)));
    if (r.fc) add('fc', 'Full combo. Not one dry eye', (door ? door.amount * .4 : 90) + 60); else if (r.percent >= 95) add('clean', 'Almost suspiciously clean', 35);
    const sub = lines.reduce((s, l) => s + l.amount, 0), dm = DIFF_PAY[difficulty] ?? 1; if (dm !== 1) add('difficulty', `${DIFF_NAME[difficulty]} ${dm > 1 ? 'bonus' : 'discount'}`, sub * (dm - 1));
    const cb = contractBonus(r.modifiers); if (cb > 0) add('contracts', 'Contract bonus', sub * dm * cb * 1.2);
    if (beatBest) add('best', 'Beat your own record', 45);
  }
  for (const e of extra) add(e.id, e.label, e.amount);
  let total = lines.reduce((s, l) => s + l.amount, 0);
  if (r.assisted && total > 0) total += add('assist', 'The crew helped. The crew takes a cut', -total * .25);
  if (repeats >= 2 && total > 0) total += add('repeat', 'Same song again? They have heard it', -total * Math.min(.7, .2 * (repeats - 1)));
  return { lines, total, text: money(total) };
}

/** Notoriety for one song. */
export function notoriety({ r, difficulty, boss = false, encore = false, firstPlay = false, won = false }) {
  const lines = [], add = (label, x) => { const a = Math.round(x); if (a > 0) lines.push({ label, amount: a }); }, L = lengthOf(r.duration), dm = { beginner: .6, easy: .8, medium: 1, hard: 1.25, expert: 1.5 }[difficulty] ?? 1;
  if (r.failed) add('A for audacity', 45 * r.survived + 15);
  else { add('Finished the song', 90 * L * dm); add('Stars', 38 * r.stars * L * dm); if (r.fc) add('Full combo', 150 * dm); if (firstPlay) add('Never played it before', 40); if (encore) add('Encore', 90); }
  if (boss) add(won ? 'Beat a Headliner' : 'Annoyed a Headliner', won ? 320 : 60);
  return { lines, total: lines.reduce((s, l) => s + l.amount, 0) };
}
