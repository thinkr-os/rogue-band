import { KITS, STYLES } from '../../drums/sound/kits.js';
import { KICK_NAME } from './words.js';
/**
 * Drum settings in the shape of ui/data/options.js, so the category can be dropped straight into CATEGORIES and the drum screens can use the same rows.
 * Only row types the settings screen already knows: choice, toggle, slider, and actions that open a screen.
 */
const pct = (v) => v < .001 ? 'silent' : Math.round(v * 100) + '%';
/** The kits as the sound module names them. */
export const kitStyles = () => STYLES.map(id => [id, id === 'song' ? 'Suits the song' : KITS[id].name]);
export const ROW = {
  drumKick: { key: 'drumKick', name: 'Kick with', type: 'choice', options: ['auto', 'foot', 'knee', 'key', 'self'].map(k => [k, KICK_NAME[k]]), text: 'A stamp needs your foot in the picture, a bouncing knee only your legs. A key can be any key or a USB foot pedal. Or it plays itself, for a little less pay, from the next song on.' },
  drumDouble: { key: 'drumDouble', name: 'Second kick', type: 'toggle', text: 'The other foot kicks too. Leave it off if you tap along with that foot, or every tap becomes a drum.' },
  drumAim: { key: 'drumAim', name: 'Aim', type: 'choice', options: [['loose', 'Forgiving'], ['normal', 'Fair'], ['strict', 'Strict']], text: 'There is nothing to hit, so near a pad counts as on it, and a small hit is enough where the song has a note. Strict wants the right spot and a real hit, and pays a little extra.' },
  drumLefty: { key: 'drumLefty', name: 'Left-handed kit', type: 'toggle', text: 'Hangs the whole kit the other way round and listens to the left foot for the kick. Do the soundcheck again after changing this.' },
  drumFlip: { key: 'drumFlip', name: 'Picture', type: 'toggle', text: 'Lift your right hand. If the left one goes up in the picture, your camera app mirrors it already: turn it round here, or the kit hangs the wrong way.' },
  drumSound: { key: 'drumSound', name: 'Your drums', type: 'slider', min: 0, max: 1, step: .05, fmt: pct, text: 'How loud your own hits are on top of the song.' },
  drumKitStyle: { key: 'drumKitStyle', name: 'Drum sound', type: 'choice', options: kitStyles, text: 'What the air sounds like when you hit it.' },
  drumInset: { key: 'drumInset', name: 'Picture of you in the song', type: 'toggle', text: 'A small mirror in the corner while you play. With it off, the sign that says the camera is on stays.' },
  drumOffsetMs: { key: 'drumOffsetMs', name: 'Camera delay', type: 'slider', min: -50, max: 500, step: 5, fmt: v => `${Math.round(v)} ms`, text: 'How late your hits arrive: camera, phone and speakers together. The soundcheck measures it, and every song you drum corrects it.' },
};
export const DRUM_CATEGORY = { id: 'drums', name: 'Drums', rows: [
  { name: 'Camera and kit', type: 'action', go: 'drums', text: 'Everything about playing drums on thin air: the camera, the soundcheck, the practice pad and the kick key.' },
  { name: 'Soundcheck', type: 'action', go: 'soundcheck', text: 'A minute of hitting what I ask for. Do it again when the camera, the chair or the speakers have moved.' },
  { name: 'Practice pad', type: 'action', go: 'drumpad', text: 'Just you and the kit. Nobody keeps score.' },
  ROW.drumKick, ROW.drumDouble, ROW.drumAim, ROW.drumLefty, ROW.drumSound, ROW.drumKitStyle, ROW.drumInset, ROW.drumOffsetMs,
] };
