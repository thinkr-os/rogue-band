import { rng } from '../core/rng.js';
import { NS } from '../core/types.js';
/**
 * The seven Heroes of the Takeover, by difficulty; ids match src/modes. Each plays through a Rival (skill, personality) and also launches telegraphed attacks that cost it nothing
 * but time. An attack fires when its `when` holds, its own cooldown and the shared one are over: the boss announces it
 * (`bossTell`), and `tell` seconds later it is on its way.
 *   when: {section:[kinds]} at the start of such a section · {streak:n} player on a run · {starReady:true} player's Villainy is armed ·
 *         {powers:n} player is hoarding · {below:x} boss share of the meter under x · {accuracy:x} player under x% in this kind of section so far
 *   aim:  'weakLane' picks the lane the player misses most, otherwise the busiest one ahead
 * `weak` is the opening the player can exploit: in those sections the boss plays worse and every push counts more.
 * `phases` kick in as its share of the meter drops.
 */
export const BOSSES = [
  { id: 'wade', name: 'Wholesome Wade', title: 'The Nice Young Man', skill: .56, personality: 'dragger', color: '#c9a26b',
    bio: 'Acoustic guitar, rolled sleeves, eye contact. Writes thank-you cards to bus drivers. Nobody has ever left one of his shows angry, or awake.',
    taunts: {
      intro: ['Hey! So glad you could make it! I made muffins!', 'No losers tonight, friend. Only runners-up!'], attack: ['This one is for you, buddy!'], playerStreak: ['Wow, you are really good! That is really good for you!'], playerMiss: ['Hey, I miss notes too! I mean, not that one.'],
      hurt: ['Oh! Okay! That happened!', 'My sleeves...'], phase: ['Okay, I am going to believe in myself now.'], win: ['Good game! Group photo?'], lose: ['Honestly? Honoured. Muffin?'] },
    attacks: [
      { id: 'vigil', name: 'Candlelight Vigil', use: 'blackout', when: { section: ['chorus', 'breakdown'] }, cooldown: 32, tell: 2, line: 'Can we get the lights down low for this one?' },
      { id: 'thanks', name: 'Thanking Everyone By Name', use: 'stageFright', when: { streak: 30 }, cooldown: 36, tell: 2, line: 'Before we go on: thank you Susan, thank you Dave, thank you other Dave...' } ],
    weak: { sections: ['drop', 'solo'], skill: -.18, push: 1.3, hint: 'He is scared of loud noises. Go hard on the drops.' }, phases: [{ below: .3, skill: .05, cooldown: .8 }] },
  { id: 'grace', name: 'Grace Goodbar', title: 'Voice Of An Angel, Face Of A Yoghurt', skill: .62, personality: 'showboat', color: '#f3e3c0',
    bio: 'Eleven backing singers, a wind machine and one very binding endorsement deal. Forgives people professionally.',
    taunts: {
      intro: ['I forgive you! In advance! For all of it!', 'Choir? Give them the disappointed hum.'], attack: ['Sing it, sisters!', 'This one is brought to you by strawberry flavour!'], playerStreak: ['Even the support act gets a warm-up.'], playerMiss: ['There, there. Zero percent fat, zero percent talent.'],
      hurt: ['Not the HALO!', 'My sponsors are WATCHING!'], phase: ['Choir! Full robes!'], win: ['Go in peace. Go quickly.'], lose: ['Are you... hiring?'] },
    attacks: [
      { id: 'highc', name: 'The High C', use: 'tinnitus', when: { section: ['chorus', 'drop'] }, cooldown: 28, tell: 1.8, line: 'Aaaaaaaaah!' },
      { id: 'faces', name: 'Eleven Disappointed Faces', use: 'stageFright', when: { streak: 30 }, cooldown: 32, tell: 1.8, line: 'Ladies? Look at him.' },
      { id: 'absolve', name: 'Absolution', use: 'venomLeak', when: { starReady: true }, cooldown: 34, tell: 1.8, line: 'Let all that venom out, child.' } ],
    weak: { sections: ['verse', 'breakdown'], skill: -.17, push: 1.27, hint: 'She saves herself for the chorus. Take the verses.' }, phases: [{ below: .32, skill: .06, cooldown: .8 }] },
  { id: 'chip', name: 'Chip Sunderland', title: 'Lifeguard Of Rock', skill: .67, personality: 'rusher', color: '#ffcf5a',
    bio: 'Surf licks, white teeth, a whistle. Has saved four hundred lives and can list them. Drinks milk between songs.',
    taunts: {
      intro: ['No running! No diving! No minor keys!', 'Water is lovely. You are out of it.'], attack: ['*FWEEEET*', 'Everybody out of the pool!'], playerStreak: ['Whoa, somebody ate their greens!'], playerMiss: ['You are drowning, pal. Wave if you need me.'],
      hurt: ['My HAIR!', 'Not in the EYES!'], phase: ['Okay. Shirt is coming off. Tastefully.'], win: ['Four hundred and one!'], lose: ['Who saves the lifeguard?'] },
    attacks: [
      { id: 'ripcurrent', name: 'Rip Current', use: 'earthquake', when: { section: ['drop', 'chorus'] }, cooldown: 32, tell: 1.8, line: 'Hang on to something, landlubber!' },
      { id: 'sand', name: 'Sand In The Strings', use: 'rustyStrings', when: { section: ['solo', 'verse'] }, cooldown: 30, tell: 1.7, line: 'It gets EVERYWHERE!' },
      { id: 'whistle', name: 'The Whistle', use: 'tinnitus', when: { streak: 40 }, cooldown: 30, tell: 1.4, line: '*FWEEEEEEEEET*' } ],
    weak: { sections: ['breakdown', 'intro'], skill: -.18, push: 1.27, hint: 'He poses whenever it gets quiet. Hit him in the breakdowns.' }, phases: [{ below: .33, skill: .06, cooldown: .75 }] },
  { id: 'dex', name: 'Dependable Dex', title: 'He Said He Would Be Here And Here He Is', skill: .72, personality: 'machine', color: '#8fa6b3',
    bio: 'Never late. Never flat. Laminates his setlists. Plays every song exactly as rehearsed, which is a kind of violence.',
    taunts: {
      intro: ['I have allowed eleven minutes for this.', 'You are four minutes late. I have written it down.'], attack: ['As per the schedule.', 'Item four: your downfall.'], playerStreak: ['That was not on the agenda.'], playerMiss: ['Noted. With a timestamp.'],
      hurt: ['Who MOVED that?', 'That is not where that goes!'], phase: ['We are now running behind. Unacceptable.'], win: ['Nine seconds to spare. I will tidy your cables.'], lose: ['I... dropped... a beat.'] },
    attacks: [
      { id: 'reschedule', name: 'Rescheduled', use: 'laneSwap', when: { section: ['verse', 'chorus'] }, cooldown: 32, tell: 1.8, line: 'I have reorganised your frets. Alphabetically.' },
      { id: 'maintenance', name: 'Planned Maintenance', use: 'brokenString', aim: 'weakLane', when: { accuracy: 88 }, cooldown: 42, tell: 1.8, line: 'This string was due for replacement. I have removed it.' },
      { id: 'overtime', name: 'Overtime', use: 'ampFire', when: { below: .4 }, cooldown: 30, tell: 1.6, line: 'Who overloaded this socket? You did. At 21:04.' } ],
    weak: { sections: ['drop', 'build'], skill: -.2, push: 1.3, hint: 'He hates surprises. Every drop throws him.' }, phases: [{ below: .35, skill: .05, cooldown: .8 }] },
  { id: 'skip', name: 'Commodore Skip Halliday', title: 'Admiral Of Smooth', skill: .77, personality: 'hoarder', color: '#2f6f8f',
    bio: 'Yacht rock. Loafers, no socks. His solos have a wine pairing. Has a man for that, whatever it is.',
    taunts: {
      intro: ['Easy does it, sport. Some of us have a regatta.', 'Do mind the deck. It is older than your family.'], attack: ['Steward? Handle this.', 'A little chop never hurt anyone.'], playerStreak: ['Vigorous. How very regional.'], playerMiss: ['Man overboard. Well. Person.'],
      hurt: ['I just had that VARNISHED!', 'Is that... a scratch?'], phase: ['Right. The loafers come off.'], win: ['Buy yourself something nice. A lesson, perhaps.'], lose: ['Then I go down with her. Smoothly.'] },
    attacks: [
      { id: 'valet', name: 'Valet Service', use: 'pickpocket', when: { powers: 2 }, cooldown: 24, tell: 1.6, line: 'My man will take those off your hands.' },
      { id: 'flare', name: 'Flare Gun', use: 'ampFire', when: { section: ['chorus', 'drop'] }, cooldown: 30, tell: 1.7, line: 'Distress signal, sport. Yours.' },
      { id: 'tacking', name: 'Hard To Port', use: 'laneSwap', when: { section: ['solo', 'verse'] }, cooldown: 34, tell: 1.6, line: 'Mind the boom!' },
      { id: 'parcel', name: 'Message In A Bottle', use: 'whammyBomb', when: { starReady: true }, cooldown: 34, tell: 1.6, line: 'Do open it. It is ticking.' } ],
    weak: { sections: ['build', 'drop'], skill: -.15, push: 1.25, hint: 'He plays everything at one speed: relaxed. Get ahead when it builds.' }, phases: [{ below: .38, skill: .05, cooldown: .8 }, { below: .2, skill: .08, cooldown: .65 }] },
  { id: 'constance', name: 'Constance Virtue', title: 'The Last Clean Note', skill: .84, personality: 'machine', color: '#9fc3e8',
    bio: 'A prodigy. Nine hours a day since she was four. Has never played a wrong note and never enjoyed a right one. She keeps a file on you.',
    taunts: {
      intro: ['I have studied you. You drag on the choruses.', 'I have practised this four hundred and twelve times. You?'], attack: ['Page two is harder.', 'You are holding it wrong. Allow me.'], playerStreak: ['Statistically, that cannot last.'], playerMiss: ['That was a G. It is always a G.'],
      hurt: ['That is not in the score.'], phase: ['Fine. From memory, then.'], win: ['Your mistakes, in order. I have added page numbers.'], lose: ['Oh. That is what that is for.'] },
    attacks: [
      { id: 'advanced', name: 'Advanced Class', use: 'difficultyUp', when: { section: ['solo', 'drop'] }, cooldown: 40, tell: 2, line: 'I took the liberty of upgrading your part.' },
      { id: 'redpen', name: 'Fuller Voicing', use: 'pileOn', when: { accuracy: 90 }, cooldown: 32, tell: 1.6, line: 'These chords were missing a finger. I have written it in.' },
      { id: 'transpose', name: 'Transposed', use: 'laneSwap', when: { section: ['verse', 'chorus'] }, cooldown: 30, tell: 1.6, line: 'Again. In another key.' },
      { id: 'composure', name: 'Composure', use: 'venomLeak', when: { starReady: true }, cooldown: 32, tell: 1.5, line: 'Control yourself.' } ],
    weak: { sections: ['breakdown', 'intro'], skill: -.13, push: 1.25, hint: 'Silence makes her think. Press her when it goes quiet.' }, phases: [{ below: .4, skill: .04, cooldown: .8 }, { below: .2, skill: .07, cooldown: .6 }] },
  { id: 'max', name: 'Max Halcyon', title: 'The Headliner (He Trademarked It)', skill: .9, personality: 'clutch', color: '#ffe9a8',
    bio: 'The jaw. The cape. The key to the city, worn as a necklace. Has saved rock four times and will not stop mentioning it.',
    taunts: {
      intro: ['Every headliner needs a support act, friend. That is how they know it is about me.', 'They came to see you fall. I only came to help with the timing.'], attack: ['For the fans!', 'Greatness has a rhythm section!'], playerStreak: ['Good. I was worried this would be easy.'], playerMiss: ['Stay down. Nobody has to be a legend. Except me.'],
      hurt: ['Is that all the volume you have?', 'You play dirty. I noticed.'], phase: ['Enough. Everybody: sing it with me!', 'ONE. LAST. CHORUS.'], win: ['Rock is saved. Again. You are welcome.'], lose: ['The cape... was a rental.'] },
    attacks: [
      { id: 'anthem', name: 'Anthem', use: 'ampFire', when: { section: ['chorus', 'drop'] }, cooldown: 26, tell: 1.6, line: 'Lighters up, everyone!' },
      { id: 'justice', name: 'Swift Exit', use: 'whammyBomb', when: { starReady: true }, cooldown: 32, tell: 1.5, line: 'Special delivery for the support act!' },
      { id: 'flaw', name: 'Expose The Flaw', use: 'brokenString', aim: 'weakLane', when: { accuracy: 92 }, cooldown: 40, tell: 1.5, line: 'I have been watching your hands.' },
      { id: 'landing', name: 'Superstar Landing', use: 'earthquake', when: { section: ['solo', 'build'] }, cooldown: 34, tell: 1.6, line: 'Three. Point. LANDING.' },
      { id: 'finale', name: 'Grand Finale', use: 'difficultyUp', when: { below: .3 }, cooldown: 38, tell: 2, line: 'You wanted my best? Here.' } ],
    weak: { sections: ['verse', 'intro'], skill: -.1, push: 1.22, hint: 'He needs a crisis to wake up. Build the lead early, before he feels threatened.' }, phases: [{ below: .45, skill: .02, cooldown: .85 }, { below: .22, skill: .05, cooldown: .6 }] },
];
export const bossById = (id) => BOSSES.find(b => b.id === id) || null;

const SHARED = 9, OPENING = 8;
/** Runs one boss inside a Battle. Decides on an eighth-of-a-second grid, always telegraphs, never stacks more than two sabotages. */
export class BossBrain {
  constructor(battle, boss, side = 1) {
    this.b = battle; this.boss = boss; this.side = side; this.r = rng(`boss:${boss.id}:${battle.seed}`); this.ready = Object.fromEntries(boss.attacks.map(a => [a.id, 0])); this.nextT = 0; this.phase = 0; this.section = -1; this.tell = null; this.saidT = -99; this.k = 0; this.baseSkill = battle.rivals[side]?.skill ?? boss.skill; this.exposed = false; this.lastStreak = 0;
  }
  say(kind, t, quiet = 7) { const l = this.boss.taunts[kind]; if (!l || t - this.saidT < quiet) return; this.saidT = t; this.b.emit('taunt', { kind, line: this.r.pick(l), boss: this.boss.id }, t); }
  step(t) {
    if (t < this.k * .125) return; this.k = Math.floor(t / .125) + 1; if (t < 0) return;
    const b = this.b, boss = this.boss, foe = b.sessions[1 - this.side], me = b.sessions[this.side], first = foe.notes[0]?.t ?? 0;
    let i = 0; const secs = foe.sections; while (i + 1 < secs.length && secs[i + 1].t <= t) i++; const sec = secs[i], entered = i !== this.section; this.section = i;
    const open = boss.weak.sections.includes(sec.kind) && t > first; if (open !== this.exposed) { this.exposed = open; b.emit('exposed', { on: open, hint: boss.weak.hint }, t); }
    const share = this.side ? 1 - b.state.tug : b.state.tug; while (this.phase < boss.phases.length && share < boss.phases[this.phase].below) { this.phase++; b.emit('bossPhase', { phase: this.phase, boss: boss.id }, t); this.say('phase', t, 0); }
    const ph = this.phase ? boss.phases[this.phase - 1] : null, r = b.rivals[this.side]; if (r) r.skill = Math.max(.05, Math.min(.985, this.baseSkill + (ph?.skill || 0) + (open ? boss.weak.skill : 0)));
    const st = foe.state; if (st.streak >= 50 && this.lastStreak < 50) this.say('playerStreak', t); if (st.streak < 5 && this.lastStreak >= 20) this.say('playerMiss', t); this.lastStreak = st.streak;
    if (this.tell) { if (t >= this.tell.at) { const a = this.tell; this.tell = null; b.send(this.side, a.use, t, { lane: a.lane, free: true }); } return; }
    if (t < Math.max(this.nextT, first + OPENING) || foe.done || foe.fx.sabotages >= 2) return;
    for (const a of boss.attacks) {
      if (t < this.ready[a.id] || foe.fx.on[a.use] || !this.fits(a.when, { foe, st, sec, entered, share, t })) continue;
      const cd = ph?.cooldown ?? 1; this.ready[a.id] = t + a.cooldown * cd; this.nextT = t + SHARED * cd + a.tell;
      this.tell = { use: a.use, at: t + a.tell, lane: a.aim === 'weakLane' ? this.weakLane(foe) : undefined };
      b.emit('bossTell', { attack: a.id, name: a.name, use: a.use, in: a.tell, line: a.line, boss: boss.id }, t); return;
    }
  }
  fits(w, { foe, st, sec, entered, share, t }) {
    if (w.section) return w.section.includes(sec.kind) && (entered || t - sec.t < 2);
    if (w.streak) return st.streak >= w.streak; if (w.starReady) return st.starReady; if (w.below) return share < w.below;
    if (w.powers) return st.powers.filter(Boolean).length >= w.powers;
    if (w.accuracy) { let hit = 0, all = 0; for (let i = 0; i < foe.front; i++) { const n = foe.notes[i]; if (n.leader || foe.sections[n.section].kind !== sec.kind) continue; all++; if (n.state !== NS.MISSED) hit++; } return all >= 15 && hit / all * 100 < w.accuracy; }
    return false;
  }
  weakLane(foe) { const miss = [0, 0, 0, 0, 0]; for (let i = 0; i < foe.front; i++) if (foe.notes[i].state === NS.MISSED) for (let l = 0; l < 5; l++) if (foe.notes[i].lanes >> l & 1) miss[l]++; const m = Math.max(...miss); return m > 1 ? miss.indexOf(m) : undefined; }
}
