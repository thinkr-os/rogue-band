import { DIFFICULTIES, DIFF_NAME } from '../screens/common.js';
import { SOURCE, SOURCES, SING_NOTE, guideSays } from './words.js';
/**
 * Singing and band settings in the shape of ui/data/options.js. BAND_DEFAULTS belongs in core/settings.js; until it is there seed() fills the gaps, so a
 * screen never reads undefined. Nothing is written to disk by that.
 */
export const BAND_DEFAULTS = {
  micDevice: '',            // label of the microphone to use first (ids change with the USB port)
  micUsed: '',              // label of the last real microphone somebody sang into: asked for by name when it is not plugged in
  soundOut: '', soundWas: '', soundMine: '',   // where the sound goes when Windows moves it into a microphone, see speakers.js
  micChecks: {},            // {name: {at, offsetMs, noise, bleed, grade}} from the microphone check
  micHeadphones: false,     // the advice about headphones has been given
  vocalDifficulty: 'medium', vocalGuide: .35, vocalAutoDuck: true, vocalKey: 0, vocalKeys: {}, vocalWords: true, vocalMonitor: false, vocalShout: true, vocalSpeed: 1, vocalTextSize: 1,
  bandLineup: [], bandNames: [], bandListen: null, bandCam: null, bandFill: 'original', bandSong: '',
  guitarSource: 'auto', separateInBackground: true, stemsLimitGB: 12,
};
export const seed = (S) => { for (const k in BAND_DEFAULTS) if (S.v[k] === undefined) S.v[k] = structuredClone(BAND_DEFAULTS[k]); };
const FILL = [['original', 'The original recording'], ['robots', 'Hired hands']];
export const ROW = {
  vocalDifficulty: { key: 'vocalDifficulty', name: 'Judge me as', type: 'choice', options: DIFFICULTIES.map(d => [d, DIFF_NAME[d]]), text: 'How close to the note counts as on it. Any octave is fine on every level, and nobody loses points for breathing.' },
  vocalGuide: { key: 'vocalGuide', name: 'Original singer', type: 'slider', min: 0, max: 1, step: .05, fmt: guideSays, text: 'How loud the real singer stays while you sing. Needs a song that has been taken apart.' },
  vocalAutoDuck: { key: 'vocalAutoDuck', name: 'Quieter when speakers leak', type: 'toggle', text: 'When the microphone hears the original singer out of the speakers, that singer is turned down by itself. Otherwise they would be collecting your points.' },
  vocalWords: { key: 'vocalWords', name: 'Words on screen', type: 'toggle', text: 'Off for people who know the song. Or think they do.' },
  vocalShout: { key: 'vocalShout', name: 'A shout goes Rogue', type: 'toggle', text: 'One clear loud shout in a gap and you go Rogue. Off if your singing is mostly shouting anyway.' },
  vocalMonitor: { key: 'vocalMonitor', name: 'Hear yourself', type: 'toggle', text: 'Plays your voice back to you. Only with headphones: through speakers it howls.' },
  vocalSpeed: { key: 'vocalSpeed', name: 'How fast the notes come', type: 'slider', min: .7, max: 1.5, step: .05, fmt: v => `${Math.round(v * 100)}%`, text: 'Slower shows more of what is coming. Faster gives long words more room.' },
  vocalTextSize: { key: 'vocalTextSize', name: 'Size of the words', type: 'slider', min: .8, max: 1.25, step: .05, fmt: v => `${Math.round(v * 100)}%`, text: 'For people who sing from the sofa. Bigger words push the instruments down a little.' },
  guitarSource: { key: 'guitarSource', name: 'Guitar follows', type: 'choice', options: SOURCES.map(k => [k, SOURCE[k].name]), text: 'What the guitar track is made of, for every song that has no wish of its own. Listen to the difference under The Parts on a song.' },
  bandFill: { key: 'bandFill', name: 'Empty places', type: 'choice', options: FILL, text: 'Who plays the parts nobody in the room has. The recording never misses. Hired hands do, and they want a cut of the applause.' },
  separateInBackground: { key: 'separateInBackground', name: 'Take songs apart by itself', type: 'toggle', text: 'While you are in the menus, one song after the other is split into guitar, bass, drums and voice. It stops the moment you play.' },
  stemsLimitGB: { key: 'stemsLimitGB', name: 'Room for the parts', type: 'slider', min: 1, max: 60, step: 1, fmt: v => `${v} GB`, text: 'How much of the disk the separated sound may use. When it is full, the songs you have not played for longest give theirs back. Charts always stay.' },
};
export const SING_CATEGORY = { id: 'singing', name: 'Singing', rows: [
  { name: 'Microphone check', type: 'action', go: 'miccheck', text: 'Pick a microphone, see it move, measure the room and the delay. Half a minute. Nothing you sing is recorded, saved or sent anywhere.' },
  { name: 'Sing something', type: 'action', go: 'karaoke', text: 'The songbook: everything in your library that somebody sings on.' },
  ROW.vocalDifficulty, ROW.vocalGuide, ROW.vocalAutoDuck, ROW.vocalWords, ROW.vocalTextSize, ROW.vocalSpeed, ROW.vocalShout, ROW.vocalMonitor,
] };
export const BAND_CATEGORY = { id: 'band', name: 'Band', rows: [
  { name: 'Start a band', type: 'action', go: 'band', text: 'One to four people, each with their own part and difficulty.' },
  { name: 'Better notes and lyrics', type: 'action', go: 'better', value: (c) => { const X = c.app.extras; return !X ? '' : X.has('words') && X.has('notes') ? 'installed' : X.has('notes') ? 'notes installed' : 'not installed'; }, text: 'Two free extras: one splits songs into instruments, the other writes down the words. Fetch them, or remove them again.' },
  ROW.guitarSource, ROW.bandFill, ROW.separateInBackground, ROW.stemsLimitGB,
] };
export const SING_TEXT = SING_NOTE;
