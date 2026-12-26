/**
 * The first decision of a run, before the first song: one safe thing, one for the guitar, one with teeth. Same fx vocabulary as the events.
 */
const P = (id, kind, name, text, says, fx, more = {}) => ({ id, kind, name, text, says, fx, ...more });
export const PLANS = [
  P('record', 'safe', 'A Clean Record', '8 more Cover for the whole run.', 'Your file has been misfiled. Under "Weather".', { coverMax: 8 }),
  P('cash', 'safe', 'Petty Cash', '65 swag.', 'It was a petty thing to take. It was also all of it.', { swag: 65 }),
  P('sleep', 'safe', 'One Good Night', 'Two rerolls, and you see what every stop in this act really is.', 'You dreamed the whole floor plan. Also a horse.', { rerolls: 2, reveal: true }),
  P('vest', 'safe', 'Somebody Else\'s Umbrella', 'For 3 songs, the first three attacks that land cost nothing.', 'It is raining somewhere. Statistically, on a mime.', { raidBoon: 'umbrella', songs: 3 }),
  P('toolbag', 'build', 'The Tool Bag', 'Choose 1 of 3 uncommon parts.', 'It clanks in A minor.', { pickPart: 'uncommon' }),
  P('grease', 'build', 'Elbow Grease', 'Two things on your guitar go up a grade.', 'You do not know whose elbow it was.', { upgrade: 2 }),
  P('friend', 'build', 'Call An Old Friend', 'Choose 1 of 4 perks of any grade you can get, and take a reroll.', 'He owes you for the thing with the swan.', { pick: 'common', rerolls: 1 }),
  P('outlet', 'build', 'A Very Long Extension Lead', 'Your amp starts charged for 5 songs, and you get a common part.', 'It is plugged in at your ex\'s house.', { raidBoon: 'charged', songs: 5, part: 'common' }),
  P('locker', 'risk', 'The Evidence Locker', 'An uncommon relic. 10 less Cover for the whole run.', 'Exhibit B is yours now. You were Exhibit A.', { relic: 'uncommon', coverMax: -10 }),
  P('advance', 'risk', 'An Advance', '140 swag. For 3 songs attacks cost 15% more Cover.', 'The man who lent it to you has brothers.', { swag: 140, raidBoon: 'garys_brothers', songs: 3 }),
  P('frontpage', 'risk', 'Tomorrow\'s Front Page', 'Choose 1 of 3 rare parts. This run is played one Heat hotter.', 'They got your good side. They got your address.', { pickPart: 'rare', heat: 1 }, { not: (r) => r.heat >= 20 }),
  P('roulette', 'risk', 'Open Heart Surgery', 'Everything on your guitar gets new properties, one thing goes up a grade, and you lose 15 Cover.', 'It was awake the whole time. So were you.', { recut: 5, upgrade: 1, cover: -15 }),
  P('postcard', 'risk', 'Send A Postcard', 'Your worst grudge waits for you in this act, one grade calmer.', '"Wish you were here." You drew the knife too big.', { grudge: 'call', soften: true }, { when: 'grudge' }),
];
/** Three of them: safe, build, risk. */
export function dealPlans(r, run, { grudges = 0 } = {}) { return ['safe', 'build', 'risk'].map(k => r.pick(PLANS.filter(p => p.kind === k && (!p.when || grudges > 0) && !p.not?.(run))).id); }
export const PLAN = Object.fromEntries(PLANS.map(p => [p.id, p]));
