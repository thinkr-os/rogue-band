import { App } from './app.js';
import { settings } from './core/settings.js';
import { createAudio } from './audio/index.js';
import { createLibrary } from './library/index.js';
import { createInput } from './input/index.js';
import { analyzeSong } from './analysis/index.js';
import { createLive } from './live/index.js';
import * as game from './game/index.js';
import * as modes from './modes/index.js';
import { createEngine } from './render/engine/index.js';
import { createMaterials } from './render/materials/index.js';
import { createHighway } from './render/highway/index.js';
import { VENUES, createVenue } from './render/venues/index.js';
import { createAtmosphere } from './render/atmosphere/index.js';
import { createBand, createCrowd, sculptBand } from './render/characters/index.js';
import { createCloset, warm } from './render/closet/index.js';
import { Run, wire } from './dungeon/index.js';
import { createTrainer } from './training/index.js';
import { createUI } from './ui/index.js';
import { createStems } from './stems/index.js';
import { createExtras } from './stems/get/index.js';
import { Lyrics } from './lyrics/index.js';
import { createFinder } from './lyrics/finder.js';
import { LYRICS } from './ui/lyrics/index.js';
import { TRAVEL } from './ui/travel.js';
import { crewPlugin } from './ui/hud/crew-goal.js';
import { createIngest } from './ingest/index.js';
import { createEar } from './vocals/ear/index.js';
import { createKit } from './drums/sound/index.js';
import { createVocalLane } from './render/vocals/index.js';
import { createDrumHighway } from './render/highway/drums/index.js';
import { bandPlugins } from './ui/band/index.js';
import { drumPlugin } from './ui/drums/index.js';
import { createDrums } from './drums/index.js';

const el = (id) => Object.assign(document.body.appendChild(document.createElement('div')), { id });
const stage = el('stage'), root = el('ui');
const library = createLibrary(), input = createInput(), audio = createAudio(), profile = modes.createProfile(); profile.people();
/** The dungeon needs threats, doors and locks drawn on the neck. Until the highway does that, the first Heist stays. */
const asked = (k) => new URLSearchParams(location.search).has(k), DUNGEON = asked('dungeon');
/** The band, singing and drums. ?solo leaves them out, should they ever get in the way. */
const BAND = !asked('solo');
const heist = DUNGEON ? new Run({ profile, library }) : new modes.Heist({ profile, library }), trainer = createTrainer({ audio, library, profile, analyzeSong: (id) => app.analyse(id) });
const stems = createStems({ settings }), lyrics = new Lyrics({ library, finder: createFinder({ library, stems }) }), ingest = createIngest({ library, stems, lyrics, settings });
const extras = createExtras(); extras.look().catch(e => console.warn('extras', e));
const app = new App({ stage, modes, trainer, ingest, extras, createKit, createVocalLane, createDrumHighway, ear: BAND ? createEar({ audio, settings }) : null, drums: BAND ? createDrums({ input, audio, settings }) : null, // neither opens anything until somebody asks for it
  library, input, audio, profile, analyzeSong, createLive, game, createEngine, createMaterials, createHighway, VENUES, createVenue, createAtmosphere, createBand, createCrowd, sculptBand, createCloset, warm,
  career: new modes.Career({ profile, library }), heist, practice: new modes.Practice({ profile, library }) });
app.modes = modes; app.game = game; if (DUNGEON) wire(app, heist, { auto: true });
if (new URLSearchParams(location.search).has('debug') || __DEV__) { window.app = app; app.debugUI = () => ui; }
app.stems = stems; app.lyrics = lyrics; if (BAND) { app.room = new modes.Room({ profile, settings }); app.room.attach({ input, busy: () => app.state !== 'menu' }); }
const ui = createUI({ app, root, plugins: [LYRICS, TRAVEL, ...(BAND ? [drumPlugin, ...bandPlugins, crewPlugin] : [])] });
app.viewport = () => ui.viewport; app.boot();
