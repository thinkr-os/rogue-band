import { createRiffPlayer } from './sound/index.js';
import { Trainer } from './trainer.js';
/**
 * THE WOODSHED. What the app needs:
 *   const trainer = createTrainer({ audio, library, profile, analyzeSong });   // analyzeSong(songId) → Promise<Chart>
 *   trainer.attach(session, { songId, mode });                      // every session a person plays, in every mode
 *   const { clock, chart, difficulty } = await trainer.start(plan); // then play it like a song, with `clock` for time
 *   highway.attach(0, trainer.view(session), …)                     // hides what is to be played by ear, shows what is only demonstrated
 * See trainer.js for everything else.
 */
export const createTrainer = (o = {}) => new Trainer({ createPlayer: createRiffPlayer, ...o });
export { Trainer } from './trainer.js';
export { createRiffPlayer } from './sound/index.js';
export { Combos, STAGES } from './brain/combos.js';
export { Skills, levelOf } from './brain/skills.js';
export { Memory } from './brain/memory.js';
export { Coach, medalFor } from './brain/coach.js';
export { makeRiff, variations, fit, paceAt } from './brain/generator.js';
export { drill } from './brain/drills.js';
export { songRiffs, steppingStones } from './brain/passages.js';
export { BOOK, BOOK_GROUPS, bookRiff } from './brain/book.js';
export { STYLES as RIFF_STYLES, STYLE_IDS } from './brain/styles.js';
export { print, shorthand } from './brain/notation.js';
export { LANE, shapeName, comboName, facetName, speedText, trendText } from './brain/words.js';
