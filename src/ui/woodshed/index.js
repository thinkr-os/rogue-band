/** The Woodshed's screens: training on riffs and note combinations. They need app.trainer (src/training) and app.train(plan); without those the main menu keeps offering the plain rehearsal. */
import { woodshed } from './hub.js';
import { nemeses } from './nemeses.js';
import { playin } from './playin.js';
import { prep } from './prep.js';
import { riffbook } from './riffbook.js';
export const SHED = { woodshed, nemeses, playin, prep, riffbook };
export { trained } from './trained.js';
export { CoachCard } from './coach-card.js';
export { hasShed, train } from './notes.js';
