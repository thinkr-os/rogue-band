import { clamp } from '../../core/math.js';
/**
 * Swag. A full run that gets away with it brings in roughly 2,000 to 3,000 (gold builds more), most of it inside the songs; a run that ends in act 2 sees
 * 700 to 900. One good thing at the Fence costs 90 to 350, there are two or three visits in a run, and the wares behind the doors of a song want money
 * too: five to eight good things and a few services, never everything.
 */
export const BASE_PAY = { gig: 11, medley: 18, elite: 24, boss: 36 };
/** What a stat perk costs. Runes, parts and relics have a price of their own (armoury, priceOf). */
export const PERK_PRICE = { common: 45, uncommon: 75, rare: 125, legendary: 220, cursed: 60 };
export const SCRAP = { common: 6, uncommon: 14, rare: 30, legendary: 60 };
/** The Fence charges for the soldering iron. A hideout does it for free, but only one job per visit. */
export const FUSE_FEE = { common: 25, uncommon: 50, rare: 95, legendary: 0 };
export const SERVICE = { patch: 45, rumour: 55, tokens: 32, laundry: 40, lookout: 35 };
/** The new moustache: what it brings, and how much dearer every further one gets at the same visit. */
export const PATCH = { heal: 22, grow: .5 };
export const START_SWAG = 25;
/** The part of the coins in a raid that is left for you, and what the Fence asks for things the armoury has priced. */
export const FENCE_CUT = .15, MARKUP = 1.7;
/** When the rerolls are gone they can be bought, a little dearer every time until the next act. */
export const rerollPrice = (bought) => 20 + 15 * bought;
/** Taking the money instead of a card. */
export const SKIP = { gig: 22, medley: 28, elite: 34, boss: 65, rest: 14, start: 25, event: 18 };
/** Prices creep up with the acts, so early swag is worth spending early. */
export const inflation = (act) => 1 + .12 * (clamp(act, 1, 4) - 1);
export const round5 = (n) => Math.max(5, Math.round(n / 5) * 5);

/** How well a job was played, as a pay factor: 60% → .55, 85% → 1, 95% → 1.25, 100% → 1.45. */
export const craft = (percent) => percent < 85 ? clamp(.55 + (percent - 60) * .018, .3, 1) : percent < 95 ? 1 + (percent - 85) * .025 : 1.25 + (percent - 95) * .04;
/** An unscouted song is a leap in the dark, and it pays like one. */
export const UNSCOUTED = { swag: 1.35, luck: .5 };

/** What is left of the money when the riff score was not reached or the guard is still standing. The loot stays where it is. */
export const MISSED = .5;

/** Swag for finishing a song, with a reason for every coin. `rr` = run rules of everything owned. */
export function songPay({ type, act, percent, cleanRooms = 0, streak = 0, fc = false, angle = 1, unscouted = false, sign = 0, pay = 1, scale = 1, rr }) {
  const lines = [], add = (label, n) => { const k = Math.round(n); if (k) lines.push({ label, amount: k }); return k; };
  const door = (BASE_PAY[type] + act * 4) * craft(percent) * angle * scale; let sum = add('The job', door);
  if (unscouted) sum += add('Went in blind', door * (UNSCOUTED.swag - 1));
  if (sign > 0) sum += add('Contract', door * sign * rr.contractPay);
  if (pay > 1) sum += add('Somebody paid extra', door * (pay - 1) * rr.contractPay);
  if (cleanRooms) sum += add(cleanRooms === 1 ? '1 clean room' : `${cleanRooms} clean rooms`, Math.min(14, cleanRooms * 2) * scale);
  if (rr.swagPerStreak) sum += add('Merch', rr.swagPerStreak * streak); if (fc) sum += add('Not one note missed', 15 + rr.swagOnFC);
  if (type === 'elite' && rr.elite !== 1) sum += add('High-security bonus', sum * (rr.elite - 1)); if (rr.swag !== 1) sum += add('Creative accounting', sum * (rr.swag - 1));
  return { lines, total: Math.max(0, sum) };
}

/** The score of a run: what the job was worth, not how the notes were scored. Comparable between songs, difficulties and libraries. */
export function songScore({ type, act, percent, kills = 0, cleanRooms = 0, heat, length }) {
  return Math.round(({ gig: 500, medley: 700, elite: 900, boss: 1600 }[type] + 60 * kills + 80 * cleanRooms) * (.4 + craft(percent)) * (1 + (act - 1) * .35) * (1 + heat * .1) * (length === 'quick' ? 1.3 : 1));
}
