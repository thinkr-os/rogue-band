import { hash, rng } from '../../core/rng.js';
import { dayKey, dayNumber } from '../../modes/text.js';
import { CLASSES } from '../armoury/index.js';
import { RAID_BOON } from './boons.js';
/**
 * The Daily Heist: one job a day over the player's own library. Everybody's villain, Heat, length and house rule come from the date alone, so a day
 * can be talked about; the songs come from the library. One attempt. Closed villains and variants are open here, which is the best way to meet them.
 */
const RULES = ['glass_day', 'payday', 'siren_day', 'vest_day', 'riposte_day', 'amp_day', 'villain_day'];
const HEAT = [0, 1, 2, 2, 3, 4, 6];
export const dailyId = (now) => dayKey(now);
/** Same day, same job. */
export function dailyPlan(day) {
  const n = dayNumber(day), r = rng(`daily:${day}`), c = CLASSES[(n * 5 + 3) % CLASSES.length], v = r.pick(c.variants), rule = RAID_BOON[RULES[(n * 3 + (Math.floor(n / 7) % 7)) % RULES.length]], weekday = new Date(`${day}T12:00:00`).getDay();
  return { day, seed: `d${hash(day).toString(36)}`, classId: c.id, className: c.name, variant: v.id, variantName: v.name, heat: HEAT[(weekday + 6) % 7], length: 'quick', rule: { id: rule.id, name: rule.name, text: rule.text } };
}
/** Days in a row, ending today or yesterday. */
export function streakAfter(last, streak, day) { if (!last) return 1; const gap = dayNumber(day) - dayNumber(last); return gap === 1 ? streak + 1 : gap === 0 ? Math.max(1, streak) : 1; }
export function dailyView(save, now) {
  const day = dailyId(now), plan = dailyPlan(day), d = save.daily?.day === day ? save.daily : null, best = Math.max(0, ...save.boards.daily.map(r => r.score)), next = new Date(now); next.setHours(24, 0, 0, 0);
  return { ...plan, state: d ? d.done ? 'done' : 'running' : 'open', result: d?.done ? { score: d.score, won: d.won, text: d.text } : null, streak: save.dailyStreak && dayNumber(day) - dayNumber(save.lastDaily || day) <= 1 ? save.dailyStreak : 0, best, board: save.boards.daily.slice().sort((a, b) => a.day < b.day ? 1 : -1).slice(0, 14), minutesLeft: Math.max(0, Math.round((next - now) / 60000)), text: 'One job a day, one attempt, the same for the whole day. Nothing here touches your own run, and it leaves no grudges.' };
}
