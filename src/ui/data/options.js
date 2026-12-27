import { SYSTEM } from '../../core/machine.js';
import { signedMs } from '../core/fmt.js';
import { venueList } from './venues.js';
/**
 * Every tweakable value with its plain explanation. `d` is only needed where core/settings.js has no default of its own.
 *   slider: min max step fmt(v) · choice: options [[value, label], ...] · toggle · action: run(ctx) or go(screen id)
 */
const pct = (v) => Math.round(v * 100) + '%', times = (v) => v === 0 ? 'off' : '×' + (+v).toFixed(2).replace(/0$/, '');
const vol = (key, name, text, test) => ({ key, name, text, type: 'slider', min: 0, max: 1, step: .05, fmt: v => v < .001 ? 'silent' : pct(v), test });
const clock = (v) => v === 'auto' ? 'Changes during the song' : v === 0 ? 'Midnight' : v === 12 ? 'Noon' : v < 12 ? `${v} am` : `${v - 12} pm`;
export const CATEGORIES = [
  { id: 'play', name: 'Playing', rows: [
    { key: 'noteSpeed', name: 'Note speed', type: 'slider', min: 1, max: 10, step: .5, fmt: v => String(v), text: 'How fast notes come at you. Faster spreads them further apart, which makes busy songs easier to read. It does not change the timing.', demo: 'speed' },
    { key: 'noFail', name: 'No fail', type: 'toggle', text: 'The crowd still boos, but nobody can throw you off stage. Scores count and are marked as assisted when it saved you.' },
    { key: 'autoStrumAssist', name: 'Auto strum', type: 'toggle', text: 'Hold the right frets and the strumming happens by itself. Good for small hands and first days. Points are worth 60%.' },
    { key: 'lastDifficulty', name: 'Usual difficulty', type: 'choice', options: [['beginner', 'Beginner'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['expert', 'Expert']], text: 'What new songs are set to until you say otherwise. Skulls in the crates are for this difficulty.' },
    { key: 'frets', name: 'Frets', type: 'choice', options: [[0, 'Difficulty decides'], [3, 'Always 3'], [4, 'Always 4'], [5, 'Always 5']], text: 'How many frets the notes use, on every difficulty. The difficulty still decides how many notes there are, so Medium on five frets and Hard on four both work. On its own a difficulty uses 3 on Beginner and Easy, 4 on Medium and 5 above. Counts from the next song, and every combination keeps its own best scores.' },
    { key: 'lyrics', d: false, name: 'Lyrics on screen', type: 'toggle', text: 'The words run along the top of every song and light up as they are sung, so the whole room can join in. Nobody has to sign up as a singer. New songs are listened to in the background while you are in the menus, the ones you played last come first. Also on the pause page.' },
    { key: 'leftyFlip', name: 'Left-handed', type: 'toggle', text: 'Mirrors the highway, so green sits on the right. For players who hold the neck in their right hand.' },
    { key: 'highwayTilt', name: 'Highway angle', type: 'slider', min: 0, max: 1, step: .1, fmt: v => v < .35 ? 'flat' : v > .65 ? 'steep' : 'normal', text: 'Steep looks further into the distance. Flat shows the notes more from above.' },
    { key: 'judgementText', name: 'Judgement words', type: 'toggle', text: 'Shows Perfect, Great and Good over the strings as you play.' },
    { key: 'missMute', name: 'Mute the guitar on a miss', type: 'toggle', text: 'Your part drops out of the song when you miss, so you hear it. Only the lead is muted, never the whole song.' },
    { key: 'missSounds', name: 'Clank on a wrong strum', type: 'toggle', text: 'A dead-string thud when you strum with nothing there.' },
    { key: 'whammyBend', name: 'Whammy bends the music', type: 'toggle', text: 'Wobble the bar on a long note and the pitch goes with you.' },
  ] },
  { id: 'guitar', name: 'Guitar', rows: [
    { name: 'Connect or change guitars', type: 'action', go: 'connect', text: 'Pair the instrument, teach me its buttons, or add a second one.' },
    { name: 'Raw signals', type: 'action', go: 'diagnostics', text: 'Shows exactly what the hardware sends. For the day something does not work.' },
    { key: 'tiltActivates', name: 'Raise the neck to go Rogue', type: 'toggle', text: 'Point the headstock at the ceiling and you go Rogue. The star button always works too.' },
    { key: 'tiltThreshold', name: 'How far to raise it', type: 'slider', min: .3, max: .9, step: .05, fmt: v => v < .5 ? 'a nod' : v < .7 ? 'a proper lift' : 'all the way', text: 'Lower this if raising the neck does nothing. Raise it if you go Rogue while you are only standing there.' },
    { key: 'whammySlamUsesPower', name: 'Slam the whammy for powers', type: 'toggle', text: 'Knock the bar in quickly between notes to fire the power in your first pocket. The power button does the same.' },
  ] },
  { id: 'timing', name: 'Timing', rows: [
    { name: 'Measure it for me', type: 'action', go: 'calibrate', text: 'Strum along with a click and I work out both numbers. Takes a minute. Do it again whenever you change speakers or screen.' },
    { key: 'audioOffsetMs', name: 'Sound delay', type: 'slider', min: -200, max: 400, step: 5, fmt: signedMs, text: 'How late the sound reaches you. Raise it if I say you are late when you are not. Bluetooth speakers need a lot, cables almost nothing.' },
    { key: 'videoOffsetMs', name: 'Picture delay', type: 'slider', min: -200, max: 200, step: 5, fmt: signedMs, text: 'Moves the notes on screen only. Raise it if notes reach the line after you hear them.' },
  ] },
  { id: 'sound', name: 'Sound', rows: [
    vol('volMaster', 'Everything', 'The master volume.', 'confirm'), vol('volMusic', 'The song', 'Your music while you play.'), vol('volSfx', 'Effects', 'Powers, misses, multipliers, explosions.', 'multiplier'), vol('volCrowd', 'The crowd', 'Cheering, booing and singing along.'), vol('volMenu', 'Menus', 'Menu music, song previews and all this paper.', 'open'),
    { key: 'spatialAudio', name: 'Stage sound', type: 'toggle', text: 'Puts the crowd and the room around you. Switch it off if your speakers do their own surround trick.' },
  ] },
  { id: 'picture', name: 'Picture', rows: [
    { key: 'quality', name: 'Quality', type: 'choice', options: [['auto', 'Pick for me'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], text: 'Lights, shadows and crowd size. "Pick for me" tests your graphics card and keeps the game smooth. A new choice is used from the next song.' },
    { key: 'renderScale', name: 'Sharpness', type: 'choice', options: [[0, 'Adjusts by itself'], [.5, '50%'], [.6, '60%'], [.7, '70%'], [.8, '80%'], [.9, '90%'], [1, '100%']], text: 'How many pixels the stage is drawn with. Notes and menus are always at full sharpness.' },
    { key: 'targetFps', name: 'Frame rate limit', type: 'choice', options: [[0, 'Same as the screen'], [60, '60'], [90, '90'], [120, '120'], [144, '144'], [165, '165'], [240, '240']], text: 'A limit keeps the fans quiet. Leave it alone if the game runs smoothly.' },
    { key: 'showFps', name: 'Show frame rate', type: 'toggle', text: 'A small number in the corner while you play.' },
    { key: 'preferredVenue', pref: true, d: 'auto', name: 'Venue', type: 'choice', options: (ctx) => [['auto', 'Suits the song'], ...venueList(ctx).map(v => [v.id, v.name])], text: 'Where quick play songs happen. The Come Up and the Rogue Tour always choose their own.' },
    { key: 'timeOfDay', name: 'Time of day', type: 'choice', options: [['auto', clock('auto')], ...[0, 3, 6, 9, 12, 15, 18, 21].map(v => [v, clock(v)])], text: 'For the venues with a sky.' },
    { key: 'weather', name: 'Weather', type: 'choice', options: [['auto', 'Suits the venue'], ['clear', 'Clear'], ['overcast', 'Overcast'], ['rain', 'Rain'], ['storm', 'Storm'], ['snow', 'Snow'], ['fog', 'Fog']], text: 'The band has never cancelled for weather.' },
    { key: 'bloomStrength', name: 'Glow', type: 'slider', min: 0, max: 1.5, step: .1, fmt: times, text: 'How much bright lights bleed into the picture.' },
    { key: 'dofStrength', name: 'Background blur', type: 'slider', min: 0, max: 1.5, step: .1, fmt: times, text: 'Softens what the camera is not looking at, like a film lens.' },
    { key: 'motionBlur', name: 'Motion blur', type: 'toggle', text: 'Smears fast camera moves. The notes stay sharp.' },
    { key: 'cameraShake', name: 'Camera shake', type: 'slider', min: 0, max: 1.5, step: .1, fmt: times, text: 'How hard the camera jumps on big drums and drops. Set it to off if it makes you queasy.' },
  ] },
  { id: 'comfort', name: 'Comfort', rows: [
    { key: 'reduceFlashing', name: 'Reduce flashing', type: 'toggle', text: 'Turns strobes and hard flashes into slow fades. Switch this on if flashing lights bother you or anyone in the room.' },
    { key: 'reduceMotion', name: 'Calm menus', type: 'choice', options: [[undefined, `Same as ${SYSTEM}`], [true, 'Yes'], [false, 'No']], text: 'Posters appear without being slapped on the wall.' },
    { key: 'colorblind', name: 'Colour-blind frets', type: 'toggle', text: 'Swaps the five fret colours for a set that stays apart with red-green colour blindness. Their order never changes.', demo: 'frets' },
    { key: 'highContrast', name: 'High contrast text', type: 'toggle', text: 'Brighter small print on dark paper, darker on light paper.' },
    { key: 'uiScale', d: 1, name: 'Text size', type: 'slider', min: .75, max: 1, step: .05, fmt: pct, text: 'Size of everything in the menus and during a song. 100% is as big as the screen allows, made to be read from across the room.' },
  ] },
  { id: 'save', name: 'Your file', rows: [
    { name: 'Name', type: 'action', run: 'rename', value: (ctx) => ctx.app.profile?.v?.name || 'nobody', text: 'What they shout when you walk out.' },
    { name: 'Add or manage music', type: 'action', go: 'music', text: 'Folders, single songs and what happens in the background.' },
    { key: 'backgroundAnalysis', d: true, name: 'Write parts in the background', type: 'toggle', text: 'Works through your library while you are in the menus, so songs start faster and show their real difficulty. It stops the moment you play.' },
    { name: 'Run the first-night setup again', type: 'action', go: 'setup', text: 'Guitar, timing, music, lessons. In that order.' },
    { name: 'Save a copy', type: 'action', run: 'export', text: 'Puts one small file in your downloads folder with your scores, money and career. The game also saves by itself in this browser.' },
    { name: 'Load a copy', type: 'action', run: 'import', text: 'Replaces what is here with a saved file. You can undo it afterwards.' },
    { name: 'Undo the last load or wipe', type: 'action', run: 'undo', text: 'Brings back the file from before.' },
    { name: 'Start The Come Up again', type: 'action', run: 'restart', text: 'Gives the city back with a new running order. Money, scores and everything you own stay.' },
    { name: 'All settings back to normal', type: 'action', run: 'defaults', text: 'Resets every option in here except your guitar mapping.' },
    { name: 'Burn everything', type: 'action', run: 'wipe', danger: true, text: 'Deletes scores, money, career and trophies. Your music and settings stay.' },
  ] },
];
/** Settings another module owns or that are set by a flow of their own, so they have no row here. */
export const NOT_LISTED = ['deviceMaps'];
