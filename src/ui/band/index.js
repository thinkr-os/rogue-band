import { band } from './join.js';
import { miccheck } from './miccheck.js';
import { karaoke, sing } from './karaoke.js';
import { phrase } from './phrase.js';
import { parts } from './follow.js';
import { results } from './results.js';
import { library, song } from './dress.js';
import css from './band.css';
import { mountBandHud, bandPauseRows } from './hud.js';
import { SING_CATEGORY, BAND_CATEGORY, BAND_DEFAULTS } from './options.js';
import { crewPoster, songbookPoster } from './art.js';
/** `library`, `song` and `results` are the screens that were there, with the parts of a song and the band's page added. */
export const bandScreens = { band, miccheck, karaoke, sing, phrase, parts, library, song, results };
/** Lines for the main menu. */
export const BAND_MENU = [
  { id: 'band', name: 'Start a Band', big: { after: 'takeover', role: 'body', max: 6.3, cap: 'Up to four: guitar, drums, voice' }, art: crewPoster, line: 'One to four people on one stage, each with their own part and level. Pick who plays what, or just make a noise. The last line-up is remembered.', go: c => c.go('band'), status: c => { const l = c.S.get('bandLineup') || []; return l.length ? `Last time: ${l.map(p => p.name).filter(Boolean).slice(0, 4).join(', ')}` : 'Bring somebody'; } },
  { id: 'karaoke', row: 'parts', name: 'Sing', art: songbookPoster, line: 'Your own library, minus the singer. That part is yours now. Nothing you sing is recorded.', go: c => c.go('karaoke'), status: c => { const n = (c.app.library?.songs || []).reduce((a, s) => a + (s.parts?.vocals ? 1 : 0), 0); return n ? `${n.toLocaleString('en-US')} songs with a voice so far` : 'A microphone is all you need'; } },
];
/**
 * Bands and singing in the menus and on stage: createUI({ app, root, plugins: [drumPlugin, ...bandPlugins] }). After the drums, because a band borrows their camera.
 * Needs app.ear (createEar), app.stems (createStems) and app.library; without the first two every screen still opens and says what is missing.
 */
export const bandPlugins = [{ screens: bandScreens, css, category: SING_CATEGORY, menu: BAND_MENU, mount: mountBandHud, pause: bandPauseRows }, { category: BAND_CATEGORY }];
export { css as bandCss, mountBandHud, bandPauseRows, SING_CATEGORY, BAND_CATEGORY, BAND_DEFAULTS };
export { partSummary } from './parts.js';
export { micsOf } from './mics.js';
export { speakersOf } from './speakers.js';
export { place, freeSpot } from './place.js';
