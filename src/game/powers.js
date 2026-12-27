/**
 * Villain powers as data. `duration` is chart seconds (0 = instant). `rules` is the exact effect, `counter` tells the
 * victim of a sabotage how to fight back. Deploying Villainy shakes off every sabotage on you.
 * `stack`: 'refresh' restarts the clock, 'extend' adds to it (up to double), 'instant' has no clock.
 * `battle: true` on a solo power means it can also be looted in a battle.
 * Behaviour lives in effects.js.
 * @typedef {{id:string,name:string,blurb:string,rules:string,counter?:string,kind:'solo'|'battle',duration:number,color:string,rarity:'common'|'uncommon'|'rare'|'legendary',icon:string,stack:string,battle?:boolean,hp?:number,charges?:number}} Power
 */
const solo = [
  { id: 'timeHeist', name: 'Half Time', icon: 'hourglass', color: '#8fb7c9', rarity: 'uncommon', duration: 7, stack: 'refresh',
    blurb: 'Borrow a few seconds from the song.', rules: 'The song drops to 78% speed for 7 chart seconds. The hit window stretches with it.' },
  { id: 'chainLightning', name: 'Chain Lightning', icon: 'bolt', color: '#7fd4ff', rarity: 'uncommon', duration: 9, charges: 6, stack: 'refresh', battle: true,
    blurb: 'Every hit jumps to the next notes.', rules: 'Your next 6 hits each arc to the following 2 notes and play them for you. Arced notes build the streak but earn no precision bonus.' },
  { id: 'bloodsucker', name: 'Bloodsucker', icon: 'fangs', color: '#d1122a', rarity: 'common', duration: 10, stack: 'extend', battle: true,
    blurb: 'Hits drink from the crowd.', rules: 'For 10 s hits refill the rock meter about three times as fast and misses cost half.' },
  { id: 'shadowClone', name: 'Shadow Clone', icon: 'double', color: '#6b5a8e', rarity: 'rare', duration: 7, stack: 'extend', battle: true,
    blurb: 'A double catches what you drop.', rules: 'For 7 s every note you let through is played by your double at half pay. Streak and meter survive. It is not a full combo any more.' },
  { id: 'ironStreak', name: 'Iron Streak', icon: 'shield', color: '#b9b4aa', rarity: 'common', duration: 25, charges: 4, stack: 'refresh', battle: true,
    blurb: 'Your streak grows a spine.', rules: 'Absorbs the next 4 misses or stray strums within 25 s: streak and meter do not move. Turns away a sabotage for 2 charges.' },
  { id: 'magnet', name: 'Magnet', icon: 'magnet', color: '#e0663a', rarity: 'uncommon', duration: 8, stack: 'extend', battle: true,
    blurb: 'Notes come to your fingers.', rules: 'For 8 s every note can be tapped without strumming, the window is 1.5x wide and stray strums are ignored.' },
  { id: 'overload', name: 'Overload', icon: 'burst', color: '#ff5a1f', rarity: 'rare', duration: 0, stack: 'instant', battle: true,
    blurb: 'Blow up everything in sight.', rules: 'Every note on the highway is played at once at 60% pay. The streak is safe but does not grow. Counts for phrases and powers.' },
  { id: 'doubleOrNothing', name: 'Double or Nothing', icon: 'dice', color: '#c79a4b', rarity: 'rare', duration: 10, stack: 'blocked',
    blurb: 'Bet the next ten seconds.', rules: 'Everything pays double for 10 s. One miss or stray strum and you lose all of it, plus the streak. Needs 6 hits to pay out.' },
  { id: 'moshPit', name: 'Mosh Pit', icon: 'crowd', color: '#a63d2f', rarity: 'common', duration: 10, stack: 'extend', battle: true,
    blurb: 'The floor counts for you.', rules: 'For 10 s every hit adds 2 to the streak, so the multiplier climbs twice as fast.' },
  { id: 'headsman', name: 'Headsman', icon: 'axe', color: '#efe6d2', rarity: 'uncommon', duration: 12, stack: 'refresh',
    blurb: 'Clean cuts only.', rules: 'For 12 s Perfects pay double, Greats pay as usual and Goods pay half.' },
  { id: 'venomDrip', name: 'Venom Drip', icon: 'drop', color: '#c6ff1f', rarity: 'uncommon', duration: 10, stack: 'extend',
    blurb: 'Bad intentions add up.', rules: 'For 10 s every hit drips 1% into the Rogue meter, Perfects 1.5%.' },
  { id: 'bribedJudge', name: 'Friendly Judge', icon: 'envelope', color: '#9c8f5f', rarity: 'common', duration: 12, stack: 'extend',
    blurb: 'Close enough is perfect.', rules: 'For 12 s every hit is scored as a Perfect.' },
];
const battle = [
  { id: 'laneSwap', name: 'Lane Swap', icon: 'shuffle', color: '#e0663a', rarity: 'common', duration: 8, stack: 'refresh',
    blurb: 'Rewire their frets.', rules: 'From 1 s ahead, 8 s of notes trade lanes. The new order is visible all the way down.', counter: 'Read, do not remember. A 12-note streak wires it back.', hp: 12 },
  { id: 'blackout', name: 'Blackout', icon: 'bulb-off', color: '#2b2a33', rarity: 'common', duration: 8, stack: 'refresh',
    blurb: 'Kill the lights on their highway.', rules: 'The far part of the highway goes dark for 8 s.', counter: 'Every hit lights the board for a moment and every Perfect takes 0.4 s off the clock.' },
  { id: 'brokenString', name: 'Broken String', icon: 'string', color: '#ff3019', rarity: 'rare', duration: 8, stack: 'refresh',
    blurb: 'Snap the string they need most.', rules: 'One lane is dead. From 1.3 s ahead, 8 s of its notes move to the frets next to it, and everything stays playable.', counter: 'Follow the notes to their new frets, or hammer the dead one 5 times to tie the string back on.', hp: 5 },
  { id: 'pileOn', name: 'Pile On', icon: 'pile_on', color: '#e08a2a', rarity: 'uncommon', duration: 8, stack: 'refresh',
    blurb: 'Give every chord more fingers.', rules: 'From 1.5 s ahead, 8 s of chords grow: two notes become three or four, and lone notes with room around them become two.', counter: 'Every added note pays. Land 10 of the big ones and the pile falls over.', hp: 10 },
  { id: 'whammyBomb', name: 'Whammy Bomb', icon: 'bomb', color: '#c79a4b', rarity: 'uncommon', duration: 7, stack: 'refresh',
    blurb: 'Strap a bomb to their whammy bar.', rules: 'Goes off after 7 s: streak gone and a bite out of the meter.', counter: 'Pump the whammy bar 6 times before the fuse runs out.', hp: 6 },
  { id: 'ampFire', name: 'Amp Fire', icon: 'flame', color: '#ff5a1f', rarity: 'common', duration: 10, stack: 'extend',
    blurb: 'Set their rig alight.', rules: 'The meter burns down steadily for up to 10 s.', counter: 'Hits beat the flames down: 14 of them put it out, Perfects count twice.', hp: 14 },
  { id: 'difficultyUp', name: 'Difficulty Up', icon: 'stairs', color: '#8e1220', rarity: 'rare', duration: 8, stack: 'refresh',
    blurb: 'Hand them the hard version.', rules: 'From 1.5 s ahead, 8 s of their chart come from the next difficulty up. Experts get chords.', counter: 'The extra notes pay in full. Keep 80% of them and the meter jumps in your favour.' },
  { id: 'pickpocket', name: 'Pickpocket', icon: 'hand', color: '#8b8580', rarity: 'uncommon', duration: 0, stack: 'instant',
    blurb: 'Take what they were saving.', rules: 'Takes the power they would fire next, or a phrase worth of their Rogue meter, or 2% of their score.', counter: 'Spend powers instead of hoarding them. A 50-note streak slaps the hand away.' },
  { id: 'earthquake', name: 'Earthquake', icon: 'crack', color: '#7a6248', rarity: 'uncommon', duration: 8, stack: 'refresh',
    blurb: 'Shake the floor on every bar.', rules: 'For 4 bars the highway shakes, and an aftershock on each downbeat knocks the multiplier down a step.', counter: 'Land a Great or better on the downbeat, or hold a note through it, and you keep your feet.' },
  { id: 'stageFright', name: 'Stage Fright', icon: 'eye', color: '#a9a2c2', rarity: 'uncommon', duration: 9, stack: 'refresh',
    blurb: 'Make them feel the crowd staring.', rules: 'Their multiplier is stuck at 2x for up to 9 s.', counter: 'Hit 14 in a row and the nerves are gone.', hp: 14 },
  { id: 'rustyStrings', name: 'Rusty Strings', icon: 'rust', color: '#9a5a2c', rarity: 'common', duration: 9, stack: 'extend',
    blurb: 'Hammer-ons stop working.', rules: 'From 1 s ahead, 9 s of hammer-ons and taps have to be strummed.', counter: 'Strum them all: rusted notes pay 50% extra.' },
  { id: 'venomLeak', name: 'Venom Leak', icon: 'leak', color: '#c6ff1f', rarity: 'uncommon', duration: 8, stack: 'refresh',
    blurb: 'Drill a hole in their Rogue meter.', rules: 'Their Rogue meter drains by 4% a second for 8 s.', counter: 'Deploy it before it is gone, or plug the hole: every Perfect takes 0.6 s off.' },
  { id: 'tinnitus', name: 'Tinnitus', icon: 'ear', color: '#d8d2c4', rarity: 'common', duration: 7, stack: 'refresh',
    blurb: 'Leave their ears ringing.', rules: 'Their lead sounds muffled under a high whine for 7 s.', counter: 'Play by eye. Every Perfect clears the ringing 0.5 s sooner.' },
];
/** @type {Object<string, Power>} */
export const POWERS = Object.fromEntries([...solo.map(p => ({ ...p, kind: 'solo' })), ...battle.map(p => ({ ...p, kind: 'battle' }))].map(p => [p.id, Object.freeze(p)]));
export const POWER_LIST = Object.values(POWERS);
export const RARITY = { common: 6, uncommon: 4, rare: 2, legendary: .7 };
/** Loot pools. A battle drops mostly sabotage; powers that bend the shared clock or bet a solo score stay out of it. */
export const POOLS = {
  solo: POWER_LIST.filter(p => p.kind === 'solo').map(p => p.id),
  battle: POWER_LIST.filter(p => p.kind === 'battle' || p.battle).map(p => p.id),
};
/** Seeded draw from a pool, weighted by rarity. In a battle a sabotage is three times as likely as a power for yourself. */
export function drawPower(pool, r, { avoid, battle = false } = {}) {
  let sum = 0; const w = (id) => id === avoid && pool.length > 1 ? 0 : (RARITY[POWERS[id].rarity] || 1) * (battle && POWERS[id].kind === 'solo' ? .33 : 1);
  for (const id of pool) sum += w(id);
  let x = r() * sum; for (const id of pool) { x -= w(id); if (x < 0) return id; } return pool[pool.length - 1];
}
