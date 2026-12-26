/**
 * What a guitar can want to be. Each plan names what starts it (enablers), what pays it off, the skill it rewards and the songs and doors it
 * looks for. Items carry tags; a plan is wired up by them. `bridge` lists the plans it turns into when the right part does not come.
 */
export const ARCHETYPES = [
  { id: 'arson', name: 'Arson', icon: 'flame', tags: ['burn'], runes: ['ember'], skill: 'Keeping the fire fed: never leaving the Ember frets alone for a whole bar.', songs: 'Long, even songs with sustains. Big foes that take a while to fall.', doors: ['showdown', 'corridor'],
    enablers: ['ember', 'bellows', 'oily', 'slow_burn', 'plague_fire', 'boiler'], payoffs: ['controlled_burn', 'open_flame', 'blast_furnace', 'backdraft', 'ashes', 'next_of_kin'], bridge: ['plague', 'bender'] },
  { id: 'cold', name: 'Cold Storage', icon: 'flake', tags: ['frost'], runes: ['frost'], skill: 'Patience: saving the hard hit for the bar in which they cannot move.', songs: 'Chords and breakdowns.', doors: ['ambush', 'breather'],
    enablers: ['frost', 'detuner', 'walk_in_freezer', 'cold_shoulder', 'ten_count', 'grand_entrance'], payoffs: ['shatter', 'ice_pick', 'snowed_in', 'absolute_zero', 'cold_blood'], bridge: ['surgeon', 'riposte'] },
  { id: 'plague', name: 'Plague', icon: 'maggot', tags: ['rot'], runes: ['rot'], skill: 'Staying alive. Rot does the rest, and it does more of it every bar.', songs: 'Long ones. Followers are an asset.', doors: ['corridor', 'trap'],
    enablers: ['rot', 'contagion', 'dog_lead', 'patient_zero', 'fester', 'vane'], payoffs: ['bedside_manner', 'mutiny', 'terminal', 'compost', 'plague_fire'], bridge: ['arson', 'bleeder'] },
  { id: 'storm', name: 'Storm', icon: 'bolt', tags: ['volt', 'crowd'], runes: ['volt'], skill: 'Target order: thin the room from the weak end and let the jumps do the strong one.', songs: 'Dense, loud ones. An Alarm that keeps bringing friends.', doors: ['ambush', 'trap'],
    enablers: ['volt', 'splitter', 'humbucker', 'wall_of_noise', 'superconduct'], payoffs: ['standing_room', 'conductor', 'live_wire', 'rolling_blackout', 'pass_it_on', 'half_century'], bridge: ['banker', 'riposte'] },
  { id: 'surgeon', name: 'Surgeon', icon: 'needle', tags: ['perfect', 'void', 'solo'], runes: ['void'], skill: 'Timing. A Great is a wasted note.', songs: 'Slow and medium songs you know by heart.', doors: ['breather', 'vault'],
    enablers: ['void', 'needle', 'metronome', 'conductors_cane', 'sharp'], payoffs: ['glass_jaw', 'collector', 'rushed_job', 'ten_count', 'last_word', 'small_print'], bridge: ['cold', 'hoarder'] },
  { id: 'hoarder', name: 'Hoarder', icon: 'stack', tags: ['combo'], runes: [], skill: 'Not missing. Then not missing again.', songs: 'Familiar songs one step below what you could play.', doors: ['breather', 'corridor'],
    enablers: ['ratchet', 'nerve', 'savings_account', 'tip_jar', 'static'], payoffs: ['house_of_cards', 'half_century', 'tape_loop', 'metronome'], bridge: ['surgeon', 'shredder'] },
  { id: 'bender', name: 'Bender', icon: 'whammy', tags: ['sustain'], runes: [], skill: 'Holding on, bending every beat, letting go exactly at the end.', songs: 'Ballads, basslines, anything with long notes.', doors: ['breather', 'vault'],
    enablers: ['pedal_point', 'riot_bar', 'slow_cannon', 'snake_charmer', 'hollow'], payoffs: ['long_goodbye', 'held_breath', 'hold', 'bellows', 'siphon', 'detuner'], bridge: ['arson', 'cold'] },
  { id: 'banker', name: 'Banker', icon: 'coin', tags: ['gold'], runes: ['gold'], skill: 'Walking past the shop with a full wallet.', songs: 'Whatever pays. Unscouted ones, for the bonus.', doors: ['vault', 'ambush'],
    enablers: ['gold', 'money_belt', 'record_advance', 'no_refunds', 'embezzle', 'stitch'], payoffs: ['bribe_machine', 'live_wire', 'bulletproof_wallet', 'hostile_takeover', 'jackpot'], bridge: ['storm', 'surgeon'] },
  { id: 'bleeder', name: 'Bleeder', icon: 'fangs', tags: ['blood'], runes: ['blood'], skill: 'Living on 25 Cover and knowing which claw you can afford.', songs: 'Hard ones. They hit you, you hit back.', doors: ['ambush', 'trap'],
    enablers: ['blood', 'eternal_thirst', 'studded', 'field_dressing', 'gorehorn'], payoffs: ['nothing_to_lose', 'grievance', 'blood_bank', 'pound_of_flesh', 'blood_price'], bridge: ['plague', 'surgeon'] },
  { id: 'choir', name: 'Choir', icon: 'rings', tags: ['echo', 'clone'], runes: ['echo'], skill: 'A steady pulse: every echo lands on a beat, be there when it does.', songs: 'Four on the floor. Busy bass.', doors: ['corridor', 'showdown'],
    enablers: ['echo', 'ghost_coil', 'feedback', 'hired_bassist', 'green_hand', 'vesper'], payoffs: ['groundhog', 'call_response', 'tape_loop', 'deja_vu', 'ghost_writer'], bridge: ['hoarder', 'arsenal'] },
  { id: 'shredder', name: 'Shredder', icon: 'hammer', tags: ['shred', 'roll'], runes: [], skill: 'Speed. Hammer-ons in one breath and rolls until your arm falls off.', songs: 'Fast ones with solos. Take the denser door.', doors: ['vault', 'ambush'],
    enablers: ['hammer_house', 'drum_school', 'legato', 'syncopator'], payoffs: ['butter', 'jackhammer', 'whiplash', 'arpeggiator'], bridge: ['hoarder', 'alchemist'] },
  { id: 'riposte', name: 'Riposte', icon: 'claw', tags: ['parry', 'alarm'], runes: [], skill: 'Reading claws. You want them to swing.', songs: 'Sparse ones with room to look around. A loud Alarm.', doors: ['trap', 'ambush'],
    enablers: ['claws_out', 'red_rag', 'ghost_writer', 'cold_shoulder', 'vane'], payoffs: ['return_to_sender', 'riposte', 'bandolier', 'dinner_bell', 'old_scars'], bridge: ['cold', 'plague'] },
  { id: 'arsenal', name: 'Arsenal', icon: 'crate', tags: ['power', 'amp', 'star'], runes: [], skill: 'Knowing when to press the button, and pressing it again.', songs: 'Exciting ones, where powers hide in the notes.', doors: ['vault', 'showdown'],
    enablers: ['light_fingers', 'hot_swap', 'current', 'nervous_amp', 'jackpot'], payoffs: ['crossed_wires', 'fuse_box', 'savings_account', 'venom_pump', 'open_bar'], bridge: ['alchemist', 'choir'] },
  { id: 'alchemist', name: 'Alchemist', icon: 'flask', tags: ['chord', 'rune'], runes: [], skill: 'Clean chords, and knowing what every pair of your frets does.', songs: 'Chord-heavy ones. On Expert, three-note chords.', doors: ['showdown', 'ambush'],
    enablers: ['arpeggiator', 'round_trip', 'contact_mic', 'full_spectrum', 'double_pick'], payoffs: ['chemistry_set', 'fuse_box', 'conductor', 'humbucker', 'deja_vu', 'monochrome'], bridge: ['storm', 'arsenal'] },
];
export const ARCHETYPE = Object.fromEntries(ARCHETYPES.map(a => [a.id, a]));
/** How much of each plan a set of tagged things is: {id: weight}, heaviest first. */
export function planOf(tagged) {
  const w = {}; for (const x of tagged) { const hit = ARCHETYPES.filter(a => a.enablers.includes(x.id) || a.payoffs.includes(x.id) || a.tags.some(t => x.tags.includes(t))); for (const a of hit) w[a.id] = (w[a.id] || 0) + (x.weight || 1) * (a.enablers.includes(x.id) || a.payoffs.includes(x.id) ? 1.2 : .8) / (hit.length > 2 ? 1.5 : 1); }
  return Object.entries(w).map(([id, n]) => ({ id, n: +n.toFixed(2) })).sort((a, b) => b.n - a.n);
}
