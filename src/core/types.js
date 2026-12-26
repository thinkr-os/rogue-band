/**
 * Shared data shapes (JSDoc only, no runtime). All times are seconds in chart time (0 = first sample of the audio).
 *
 * @typedef {0|1|2|3} NoteKind   0 STRUM, 1 HOPO, 2 TAP, 3 ROLL (hold frets, strum as fast as you can for `dur`)
 *
 * @typedef {Object} Note
 * @property {number} t      onset
 * @property {number} dur    0 = no sustain, else length in seconds
 * @property {number} lanes  bitmask, bit0 green .. bit4 orange. 0 = open strum (full-width bar)
 * @property {NoteKind} kind
 *
 * @typedef {Object} Section  @property {number} t @property {number} end @property {string} name
 * @property {'intro'|'verse'|'chorus'|'build'|'drop'|'breakdown'|'solo'|'outro'} kind  @property {number} energy 0..1
 *
 * @typedef {Object} Cue  @property {number} t @property {'drop'|'break'|'hit'|'build'} type @property {number} strength 0..1
 *
 * @typedef {Object} Chart
 * @property {1} version
 * @property {string} songId
 * @property {'auto'|'chart'|'midi'|'live'|'demo'} source
 * @property {number} duration
 * @property {{bpm:number, beats:number[], beatsPerBar:number, firstDownbeat:number}} tempo  beats = every beat time; firstDownbeat = index into beats
 * @property {Section[]} sections     contiguous, cover the song
 * @property {Cue[]} cues             sorted
 * @property {{hop:number, values:number[]}} energy   0..1 loudness/intensity curve
 * @property {{t:number,end:number}[]} phrases        star power phrases, shared by all difficulties, never overlapping
 * @property {Object<'guitar'|'bass'|'drums', Object<Difficulty, Note[]>>} tracks   notes sorted by t. bass and drums may be absent.
 *   Drum notes: exactly one bit, lanes from src/drums/lanes.js (bit5 = kick), dur 0, kind 0, plus vel 0..1. Pads hit together are separate notes.
 * @property {Object<Difficulty, number>} rating       0..10 how hard this chart really is
 *
 * @typedef {'beginner'|'easy'|'medium'|'hard'|'expert'} Difficulty
 *
 * @typedef {Object} SongMeta
 * @property {string} id  @property {string} title @property {string} artist @property {string} album @property {number} [year]
 * @property {number} duration  seconds, 0 if unknown yet
 * @property {string} [artUrl]  object/data URL
 * @property {'file'|'chartfolder'|'demo'} kind
 * @property {number} [bpm] @property {Object<Difficulty,number>} [rating] @property {boolean} analyzed
 *
 * Device-independent input event, produced by InputManager. `time` is performance.now() ms of the physical action.
 * @typedef {{player:0|1, time:number} & (
 *   {type:'fret', lane:number, down:boolean, mask:number} | {type:'strum', dir:-1|1} |
 *   {type:'whammy', value:number} | {type:'tilt', value:number, active:boolean} |
 *   {type:'hit', lane:0|1|2|3|4|5, velocity:number, limb:'L'|'R'|'kick', where?:Float32Array, conf:number, source:'camera'|'keys'} |   // drums
 *   {type:'star'} | {type:'power'} | {type:'pause'} |
 *   {type:'nav', dir:'up'|'down'|'left'|'right'|'confirm'|'back'|'alt1'|'alt2'|'alt3'} )} InputEvent
 *   mask = held frets after this event. star = deploy Villainy (star power). power = use villain power in slot 0.
 *   Every physical action emits BOTH its gameplay event and its nav event: green=confirm red=back yellow=alt1 blue=alt2 orange=alt3 strum/dpad=up/down.
 */
export const KIND = { STRUM: 0, HOPO: 1, TAP: 2, ROLL: 3 };
export const DIFFICULTIES = ['beginner', 'easy', 'medium', 'hard', 'expert'];
/** Runtime note states used by GameSession and drawn by the highway. */
export const NS = { PENDING: 0, HIT: 1, MISSED: 2, HOLDING: 3, DROPPED: 4 };
