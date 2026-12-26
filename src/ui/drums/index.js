import { instrument, INSTRUMENTS } from './instrument.js';
import { drumcam } from './camera.js';
import { soundcheck } from './soundcheck.js';
import { drumpad } from './pad.js';
import { drumband } from './band.js';
import { drums } from './riser.js';
import css from './drums.css';
import { mountDrumHud, drumPauseRows } from './hud.js';
import { DRUM_CATEGORY } from './options.js';
import { airDrums } from './art.js';
export const drumScreens = { instrument, drums, drumcam, soundcheck, drumpad, drumband };
/** One line for the main menu: who plays what, with the finger already on the drums. Yellow there leads on to the camera and the kit. */
export const DRUM_MENU = { id: 'drums', row: 'parts', name: 'Air Drums', art: airDrums, line: 'No drums required. The camera watches your hands and a foot, and the air hits back.', go: c => c.go('instrument', { pick: 'drums' }), status: c => { const on = c.S.get('instrument') || 'guitar'; return on === 'drums' ? 'You are on drums now' : c.S.get('drumCheck') ? `Set up and ready. You are on ${on} now` : 'Two minutes to set up the first time'; } };
/**
 * Air drums in the menus and on stage, in one line: createUI({ app, root, plugins: [drumPlugin] }).
 * Needs app.drums (createDrums from src/drums/index.js) before the first drum screen opens. Without it every screen still opens and says what is missing.
 */
export const drumPlugin = { screens: drumScreens, css, category: DRUM_CATEGORY, menu: DRUM_MENU, mount: mountDrumHud, pause: drumPauseRows };
export { css as drumCss };
export { mountDrumHud, drumPauseRows };
export { drumSeat } from './hud.js';
export { DRUM_CATEGORY };
export { ROW as DRUM_ROWS } from './options.js';
export { DRUM_DIFF_NOTE, DRUM_HINT } from './words.js';
export { airDrums };
export { rigOf } from './rig.js';
export { INSTRUMENTS };
