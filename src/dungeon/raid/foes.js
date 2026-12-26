import { TUNE } from './tuning.js';
/**
 * FOES. hp: seconds of ordinary playing it takes to drop it. power: Cover one of its attacks costs in act 1 if you miss all of it. rest: turns off between two attacks (.5: every other time).
 * acts: how common it is in acts 1, 2 and 3. seq: its moves in order, [move id, options] (moves.js), started at a random place unless `fixed`.
 * hooks work like any effect, self.foe is the foe. defend(raid, foe, n, hit) has the last word on damage to it. front: stands in front of the others.
 * needs(song): whether this song can be fought with it at all. text says what it does, counter what to do about it, flavor is only flavor.
 */
const f = (id, name, kind, d) => ({ id, name, kind, swag: 3, acts: [1, 1, 1], rest: .5, order: -20, ...d });
const played = (h) => h.source === 'note', cut = (n, k) => n * k;
const onBeat = (h) => !h.note || Math.abs(h.note.beat - Math.round(h.note.beat)) < .08;

export const FOES = [
  f('guard', 'Security Guard', 'ordinary', { icon: 'cap', color: '#5d6b7a', hp: 6, power: 5, acts: [3, 2, 1], seq: [['jab', { pick: 'down', n: 3 }], ['jab', { pick: 'down', n: 2 }], ['slam', { k: .8, single: true }]],
    text: 'Swings on the strong beats, every time.', counter: 'Keep the beat and he never touches you.', flavor: 'Has a torch. Knows how to use half of it.' }),
  f('bouncer', 'Bouncer', 'ordinary', { icon: 'fist', color: '#8b5a3c', hp: 8, power: 6, acts: [1, 2, 2], seq: [['charge', { name: 'Throws You Out' }], ['jab', { pick: 'low', n: 2 }]],
    text: 'Winds up for two turns, then swings once. Everything you do to him while he winds up takes weight off the swing.', counter: 'Hit him hard while he is busy being large.', flavor: 'You are not on the list. Nobody is on the list. There is no list.' }),
  f('stagehand', 'Stagehand', 'ordinary', { icon: 'tape', color: '#6b6f4a', hp: 4.5, power: 3.5, acts: [2, 2, 1], swag: 4, seq: [['patch', {}], ['patch', {}], ['jab', { pick: 'tail', n: 2 }]],
    text: 'Patches up whoever is worst off by a fifth, unless you hit the claw that comes with it.', counter: 'Break the tape. One note does it.', flavor: 'Gaffer tape and a grudge.' }),
  f('tech', 'Guitar Tech', 'ordinary', { icon: 'chain', color: '#4a6d7c', hp: 5, power: 5, acts: [2, 2, 2], seq: [['cuffs', { n: 2 }], ['jab', { pick: 'off', n: 3 }]],
    text: 'Chains one of your frets. Notes there do no damage until you have hit the clawed ones on it.', counter: 'The claws on that fret are the keys.', flavor: 'It is for your own good. It is not.' }),
  f('dog', 'Guard Dog', 'ordinary', { icon: 'dog', color: '#3b332c', hp: 3, power: 4, rest: 1, acts: [2, 2, 1], swag: 2, seq: [['jab', { name: 'Bite', pick: 'rush', n: 3, bite: 8 }]],
    text: 'Attacks every other turn, always in the quickest run. A bite also takes 8 off your streak.', counter: 'Not much dog. Drop it early.', flavor: 'His name is Biscuit. He has killed.' }),
  f('drone', 'Camera Drone', 'ordinary', { icon: 'drone', color: '#93a4ad', hp: 2.4, power: 3.5, acts: [1.5, 2, 2], pack: 2, swag: 2, seq: [['jab', { pick: 'off', n: 2 }], ['sweep', { n: 3 }]],
    text: 'Chords go right past it. Only single notes hit. Comes in pairs.', counter: 'Pick them out of the air one string at a time.', flavor: 'Streaming live to eleven people.', defend: (raid, foe, n, h) => played(h) && h.count > 1 ? 0 : n }),
  f('case', 'Flight Case', 'ordinary', { icon: 'case', color: '#2e3338', hp: 6, power: 0, front: true, acts: [1.5, 1.5, 1.5], swag: 9, seq: [['idle', { text: 'Stands in the way' }]], quiet: true,
    text: 'Never attacks. Stands in front and takes your hits until it bursts, and it is full of swag.', counter: 'Hitting a claw still reaches the foe behind it.', flavor: 'Fragile. This way up. Neither is true.' }),
  f('superfan', 'Hero Superfan', 'ordinary', { icon: 'heart', color: '#d06a8a', hp: 4.5, power: 5, acts: [2, 1.5, 1], seq: [['jab', { pick: 'head', n: 3 }], ['jab', { pick: 'every', n: 3 }]],
    text: 'Rushes in on the first notes of the bar. Two smaller fans climb over it when it drops.', counter: 'Save something big for the moment it splits.', flavor: 'Has the tattoo. It is of the other tattoo.', onDeath: (raid, foe) => { for (let i = 0; i < 2; i++) raid.spawn('minifan', { from: foe }); } }),
  f('lawyer', 'Lawyer', 'ordinary', { icon: 'scales', color: '#7a6a8c', hp: 4, power: 4.5, acts: [.7, 2, 2], swag: 6, seq: [['review', { name: 'Fine Print', slack: .12 }], ['jab', { pick: 'back', n: 2 }]],
    text: 'Adds a clause every two bars. Each clause makes everybody hit 6% harder, up to six of them, for as long as he stands.', counter: 'First against the wall. Everything else gets easier.', flavor: 'Objection. To all of it.',
    hooks: { bar(api, ctx, self) { const m = self.foe.memo; if (ctx.bar % 2 === 0 && (m.clauses || 0) < 6) { m.clauses = (m.clauses || 0) + 1; self.foe.badge = `${m.clauses} clauses`; } }, modThreat: (api, ctx, self) => ctx.n * (1 + .06 * (self.foe.memo.clauses || 0)) } }),
  f('critic', 'Music Critic', 'ordinary', { icon: 'quill', color: '#8d7b5a', hp: 5, power: 6, acts: [1.5, 2, 2], seq: [['review', { slack: .1 }]],
    text: 'Reviews a whole passage at a time. Miss more than the review forgives and it all lands at once. A flawless passage leaves him speechless for a turn.', counter: 'He only counts mistakes. Do not hand him any.', flavor: '"Derivative of better crimes." Two stars.', onParried: (raid, foe, act) => { if (!act.missed) raid.stun(foe, 1, 'Speechless'); } }),
  f('thief', 'Merch Thief', 'ordinary', { icon: 'hood', color: '#4f4a44', hp: 4, power: 0, rest: 1, acts: [1.5, 1.5, 1], swag: 5, seq: [['steal', { n: 3, swag: 3 }]], leaves: 8,
    text: 'Steals 3 swag for each hand you miss and slips out after eight turns. Drop him and you get it all back, half again on top.', counter: 'No danger to your Cover. Only to your rent.', flavor: 'Honestly? Respect.' }),
  f('paparazzo', 'Paparazzo', 'ordinary', { icon: 'camera', color: '#c9c2b4', hp: 3.5, power: 4, acts: [1.5, 1.5, 1.5], seq: [['flash', { pick: 'back' }], ['jab', { pick: 'back', n: 3 }]],
    text: 'One bright claw on the backbeat. Miss it and the far end of the highway goes dark.', counter: 'That one claw matters more than it looks.', flavor: 'Got your bad side. They are both your bad side.' }),
  f('drummer', 'Session Drummer', 'ordinary', { icon: 'sticks', color: '#a4552f', hp: 6, power: 6, acts: [1.5, 2, 2], seq: [['drum', { beats: 1 }], ['gaps', { n: 3 }]],
    text: 'Throws you a Shred Roll with a strum count, then fills every silence in the song with claws.', counter: 'His extras always sit on the beat.', flavor: 'Paid by the hit.' }),
  f('tribute', 'Tribute Act', 'ordinary', { icon: 'mask', color: '#9c7a2f', hp: 6, power: 7, acts: [1.5, 2, 2], seq: [['replay', {}], ['copy', { n: 3 }]],
    text: 'Plays your own misses back at you, then your last bar one fret over. Against clean playing he has almost nothing.', counter: 'Do not give him material.', flavor: 'Nearly you. Legally distinct.' }),
  f('inspector', 'Safety Inspector', 'ordinary', { icon: 'clipboard', color: '#c9b23a', hp: 5.5, power: 5, acts: [1, 2, 2], seq: [['jab', { pick: 'back', n: 2 }], ['slam', { k: .9 }]],
    text: 'While he is here every stray strum is fined 1.5 Cover.', counter: 'Quiet right hand. Or a dead inspector.', flavor: 'There is a form for that. There is a form for the form.',
    hooks: { overstrum(api, ctx, self) { api.raid.wound(1.5, self.foe, { why: 'fine' }); } } }),
  f('sound', 'Sound Engineer', 'ordinary', { icon: 'fader', color: '#3f7d78', hp: 5, power: 5, acts: [1.5, 1.5, 1.5], seq: [['grab', { name: 'Feedback', text: 'Hold it or it squeals', beats: 2, ring: true }], ['jab', { pick: 'tail', n: 3 }]],
    text: 'Feedback: a long clawed note you have to hold to the end. Let go early and your ears ring as well.', counter: 'Hold on. Bend it while you are there.', flavor: 'Wants everything a little lower. Especially you.' }),
  f('dancer', 'Backing Dancer', 'ordinary', { icon: 'shoe', color: '#b04a7a', hp: 4.5, power: 5, acts: [1, 2, 2], seq: [['cross', { n: 4 }], ['copy', { n: 3 }]],
    text: 'Claws that jump from the low frets to the high ones and back, then your last bar one fret over.', counter: 'Move before you have to.', flavor: 'Five, six, seven, hate.' }),
  f('pyro', 'Pyrotechnician', 'ordinary', { icon: 'fuse', color: '#e0561f', hp: 4.5, power: 7, acts: [.7, 1.5, 2], seq: [['bomb', {}], ['slam', { k: .8 }]],
    text: 'Straps a bomb to your whammy bar. Pump it six times before the fuse runs out or it goes off.', counter: 'Pump early. There is never a good moment.', flavor: 'Licensed in two countries. Not this one.' }),
  f('choir', 'Choir Singer', 'ordinary', { icon: 'halo', color: '#e6dcc0', hp: 4, power: 4, acts: [1, 1.5, 1.5], seq: [['grab', { name: 'Long Amen', beats: 1.5 }], ['patch', { heal: .15 }]], aura: .65,
    text: 'While she sings, everybody else takes 35% less damage.', counter: 'Parry her long notes. Claws hit whoever threw them, wherever they stand.', flavor: 'The voice of an angel. The knees of a kickboxer.' }),
  f('rigger', 'Rigger', 'ordinary', { icon: 'pulley', color: '#6f7f5a', hp: 5, power: 5, acts: [.6, 1.5, 2], seq: [['rewire', { n: 2 }], ['jab', { pick: 'high', n: 3 }]],
    text: 'Swaps your frets around for a turn.', counter: 'It is all there on the board. Read it.', flavor: 'Lefty loosey, righty wrongy.' }),
  f('click', 'Click Track', 'ordinary', { icon: 'metronome', color: '#a8a090', hp: 5, power: 5, acts: [.8, 1.5, 2], seq: [['jab', { name: 'Tick', pick: 'down', n: 4 }]],
    text: 'Perfects do 60% more to it. Greats do a third less, Goods hardly anything.', counter: 'Play it like a machine would.', flavor: 'Tick. Tick. Tick. Judge.', defend: (raid, foe, n, h) => !played(h) ? n : h.acc === 'perfect' ? n * 1.6 : h.acc === 'good' ? n * .3 : n * .67 }),
  f('barrier', 'Riot Barrier', 'ordinary', { icon: 'shield', color: '#7d8a94', hp: 5, power: 5, acts: [1, 1.5, 2], seq: [['shield', { by: 'chord', k: 2.2 }], ['jab', { pick: 'chord', n: 3 }]],
    text: 'Raises a shield that only the right kind of note bites into.', counter: 'The sign on the shield says what breaks it.', flavor: 'For your safety. Not yours, you.' }),
  f('followspot', 'Follow Spot', 'ordinary', { icon: 'spot', color: '#e8dfa0', hp: 5, power: 5, acts: [1, 1.5, 1.5], seq: [['mark', {}], ['jab', { pick: 'back', n: 2 }], ['mark', {}]],
    text: 'Lights up one fret at a time and claws what stands in the light. A Perfect in there blinds him for a turn: he takes 50% more.', counter: 'The light is where he hurts you, and where he is open.', flavor: 'Up in the roof since March. Nobody has told him.' }),
  f('selfie', 'Selfie Hunter', 'ordinary', { icon: 'phone', color: '#d8a0b8', hp: 3, power: 3, acts: [1.2, 1.2, 1.2], swag: 2, seq: [['jab', { pick: 'every', n: 2 }]],
    text: 'Hangs on your picking arm. Your multiplier counts for one less while it does.', counter: 'Shake it off first.', flavor: 'One more. One more. Eyes open this time.', hooks: { modCombo: (api, ctx) => Math.max(1, ctx.n - 1) } }),
  f('cctv', 'Security Camera', 'ordinary', { icon: 'eye', color: '#56616b', hp: 3, power: 0, acts: [1, 1.2, 1.2], swag: 4, seq: [['idle', { text: 'Watching' }]], quiet: true,
    text: 'Never attacks. While it watches, every ordinary miss raises the Alarm a little.', counter: 'Kill it or play clean. Both, ideally.', flavor: 'Smile.', hooks: { miss(api, ctx) { if (!ctx.threat) api.alarm(.09); } } }),

  f('intern', 'Intern', 'minion', { icon: 'badge', color: '#9aa27a', hp: 1.8, power: 2.5, swag: 1, seq: [['jab', { pick: 'every', n: 1 }]], text: 'One small claw at a time.', counter: 'Hardly worth the string.', flavor: 'Not even getting paid for this.' }),
  f('minifan', 'Smaller Fan', 'minion', { icon: 'heart', color: '#e09ab0', hp: 1.4, power: 2.2, swag: 1, seq: [['jab', { pick: 'head', n: 1 }]], text: 'One claw, right at the start of the bar.', counter: 'A chord takes care of it.', flavor: 'Smaller. Louder.' }),

  // elites
  f('headsec', 'Head of Security', 'elite', { icon: 'star', color: '#39475a', hp: 11, power: 8, swag: 14, fixed: true, seq: [['call', { foe: 'guard', text: 'Radios for a Guard' }], ['jab', { pick: 'down', n: 4 }], ['slam', {}]],
    text: 'Radios for Guards, and takes only half damage while any of his people are standing.', counter: 'Hurt him before the count ends and the call never goes out. Then clear the floor.', flavor: 'Earpiece not connected to anything.', defend: (raid, foe, n) => raid.foes.some(o => o !== foe && !o.gone) ? cut(n, .5) : n }),
  f('manager', 'Tour Manager', 'elite', { icon: 'watch', color: '#7c5a3a', hp: 10, power: 7, swag: 14, fixed: true, seq: [['jab', { pick: 'back', n: 3 }], ['order', {}], ['extra', { n: 3 }]], brings: 'intern',
    text: 'Runs a schedule: a volley, then he makes everybody attack at once, then overtime.', counter: 'Alone he is just a man with a clipboard. Thin out his crew before the baton falls.', flavor: 'You were supposed to be dead at 21:10.' }),
  f('laser', 'Laser Rig', 'elite', { icon: 'laser', color: '#b52a4a', hp: 10, power: 8, swag: 12, seq: [['cross', { n: 5 }], ['sweep', { n: 5 }]],
    text: 'Crossfire, then a sweep. Every beam that hits you heats the rig: its attacks grow by 10%, up to half again.', counter: 'Stay clean and it stays cold.', flavor: 'Class 4. Look directly at it.', onLanded: (raid, foe) => { foe.memo.heat = Math.min(5, (foe.memo.heat || 0) + 1); foe.badge = `Heat ${foe.memo.heat}`; }, hooks: { modThreat: (api, ctx, self) => ctx.foe === self.foe ? ctx.n * (1 + .1 * (self.foe.memo.heat || 0)) : undefined } }),
  f('understudy', 'The Understudies', 'elite', { icon: 'twins', color: '#8a7aa8', hp: 5.5, power: 6, swag: 8, pack: 2, seq: [['jab', { pick: 'down', n: 3 }], ['jab', { pick: 'off', n: 3 }]],
    text: 'Two of them. When one drops, the other has it back on its feet at half health two turns later.', counter: 'Bring both low, then finish them together.', flavor: 'The show must go on. And on.',
    onDeath: (raid, foe) => { const other = raid.foes.find(o => o !== foe && !o.gone && o.def.id === 'understudy'); if (!other || foe.memo.last) return; raid.sayTurn(other, 'Pulls its twin back up'); raid.after(raid.grid.unit * 2, () => { if (!other.gone) { const n = raid.spawn('understudy', { from: other, force: true }); if (n) { n.hp = n.max * .5; } } }); } }),
  f('auditor', 'The Auditor', 'elite', { icon: 'ledger', color: '#4d5a4a', hp: 9, power: 7, swag: 20, seq: [['review', { allow: 1, slack: .08 }], ['steal', { n: 3, swag: 4 }], ['fright', {}]],
    text: 'Your multiplier means nothing to him: every note counts as if it were at 2x. Perfects still count for more.', counter: 'Chords and Perfects. He does not care how you got here.', flavor: 'Found a discrepancy. It is you.', defend: (raid, foe, n, h) => played(h) ? n / Math.max(1, h.combo) * 2 * (h.acc === 'perfect' ? 1.15 : 1) : n }),
  f('stack', 'Speaker Stack', 'elite', { icon: 'speaker', color: '#1f2226', hp: 9, power: 9, swag: 12, fixed: true, seq: [['slam', { name: 'Bass Drop' }], ['quake', {}], ['jab', { pick: 'down', n: 3 }]],
    text: 'Each single hit loses 12 damage on its way in. Chords and big hits get through.', counter: 'Combo up, then chords. Pinpricks do nothing.', flavor: 'Goes to eleven. Then goes to you.', defend: (raid, foe, n, h) => played(h) ? Math.max(n * .2, n - 12) : n }),
  f('ghostwriter', 'Ghost Writer', 'elite', { icon: 'ghost', color: '#aab4c8', hp: 8.5, power: 7, swag: 12, seq: [['replay', { max: 6 }], ['jab', { pick: 'off', n: 4 }], ['copy', { n: 3 }]],
    text: 'Only solid on the beat. Notes between the beats go through it for a fifth of their damage.', counter: 'Make the strong beats count.', flavor: 'Wrote all your favourite songs. Resents it.', defend: (raid, foe, n, h) => played(h) && !onBeat(h) ? n * .2 : n }),
  f('conductor', 'The Conductor', 'elite', { icon: 'baton', color: '#2b2436', hp: 10, power: 7, swag: 14, seq: [['rewire', { n: 3 }], ['cross', { n: 4 }], ['grab', { beats: 2 }]],
    text: 'Rewires, crosses, grabs. While your streak is at 25 or more he loses his place and rests an extra turn.', counter: 'Do not break the streak and he never finds the page.', flavor: 'Has never made a sound in his life.', restFor: (raid) => raid.session.state.streak >= 25 ? 1 : 0 }),
];

/** Something extra on top of any foe: 'bouncer+quick'. Used by Heat, grudges, and the odd elite. */
export const TRAITS = {
  armoured: { id: 'armoured', name: 'Armoured', text: 'Every played note loses 6 damage on its way in.', defend: (raid, foe, n, h) => played(h) ? Math.max(n * .3, n - 6) : n },
  quick: { id: 'quick', name: 'Quick', text: 'Rests one turn less.', rest: -1 },
  brutal: { id: 'brutal', name: 'Brutal', text: 'Hits 30% harder.', power: 1.3 },
  greedy: { id: 'greedy', name: 'Greedy', text: 'Every claw that lands also takes 2 swag.', onLanded: (raid, foe) => raid.rob(foe, 2) },
  stubborn: { id: 'stubborn', name: 'Stubborn', text: 'Gets up once with a third of its health.', once: true },
  shielded: { id: 'shielded', name: 'Shielded', text: 'Arrives behind a shield.', onSpawn: (raid, foe) => raid.shieldUp(foe, 1.5, raid.shieldKind(null, raid.beat)) },
  thirsty: { id: 'thirsty', name: 'Thirsty', text: 'Every claw that lands heals it by 6%.', onLanded: (raid, foe) => raid.mend(foe, foe.max * .06, foe) },
  grounded: { id: 'grounded', name: 'Grounded', text: 'Shrugs off half of every status you put on it.', status: .5 },
  noisy: { id: 'noisy', name: 'Noisy', text: 'Every turn it stands raises the Alarm a little.', hooks: { bar(api) { api.alarm(.05); } } },
  loaded: { id: 'loaded', name: 'Loaded', text: 'Carries twice the swag and always drops something.', swag: 2, drop: 1 },
};
/** What the Alarm sends after you at the end. No health bar: you do not fight a siren, you outrun it. */
export const SIRENS = f('sirens', 'The Sirens', 'ordinary', { icon: 'siren', color: '#d1122a', hp: 1, power: 3.4, rest: 0, acts: [0, 0, 0], untouchable: true, swag: 0, seq: [['jab', { pick: 'every', n: 3 }], ['sweep', { n: 3 }], ['jab', { pick: 'down', n: 3 }]],
  text: 'Cannot be fought, only outrun. The higher the Alarm, the harder they lean on you.', counter: 'Hit the claws until the song ends.', flavor: 'They are playing your song.' });

const reg = new Map(); let sorted = null;
/** Heat, grudges and ghosts may add foes of their own. A def is plain data plus functions, like the ones above. */
export function defineFoe(def) { reg.set(def.id, { swag: 3, acts: [0, 0, 0], rest: 1, order: -20, kind: 'ordinary', hp: 5, power: 5, seq: [['jab', {}]], text: '', counter: '', flavor: '', icon: 'mask', color: '#888', ...def }); sorted = null; return reg.get(def.id); }
for (const x of [...FOES, SIRENS]) reg.set(x.id, x);
/** 'bouncer+quick+brutal' → a definition with the traits folded in. */
const mixed = new Map();
export function foeDef(ref) {
  const id = typeof ref === 'string' ? ref : ref?.id; if (!id) return null; const [base, ...ts] = id.split('+'), d = reg.get(base); if (!d) return null; if (!ts.length) return d;
  const key = id, hit = mixed.get(key); if (hit && hit.base === d) return hit.def; const traits = ts.map(t => TRAITS[t]).filter(Boolean);
  const def = { ...d, id: base, ref: id, traits, name: d.name, title: traits.map(t => t.name).join(', '), rest: Math.max(0, traits.reduce((r, t) => r + (t.rest || 0), d.rest)), power: traits.reduce((p, t) => p * (t.power || 1), d.power), swag: traits.reduce((p, t) => p * (t.swag || 1), d.swag), text: [d.text, ...traits.map(t => t.text)].join(' ') };
  mixed.set(key, { base: d, def }); return def;
}
export const allFoes = () => sorted ||= [...reg.values()];
export const seconds = (ref) => { const d = foeDef(ref); return d ? d.hp * (d.pack || 1) : 0; };
export { TUNE };
