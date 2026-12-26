import { Emitter } from './events.js';
/** Every user-tweakable value lives here. UI writes with set(); modules read .v.<key> or subscribe with on('<key>'). Add keys here if you need one. */
export const DEFAULTS = {
  // video
  quality: 'auto',          // 'auto' | 'low' | 'medium' | 'high' | 'ultra'
  renderScale: 0,           // 0 = dynamic resolution, else 0.4..1 fixed scale of the venue pass
  targetFps: 0,             // 0 = display refresh
  showFps: false,
  timeOfDay: 'auto',        // 'auto' (cycles over the song) | 0..24 hours, outdoor venues
  weather: 'auto',          // 'auto' | 'clear' | 'overcast' | 'rain' | 'storm' | 'snow' | 'fog'
  reduceFlashing: false, cameraShake: 1, motionBlur: false, dofStrength: 1, bloomStrength: 1,
  // highway
  noteSpeed: 5,             // 1..10 (seconds of lookahead = 3.2 / (0.55 + noteSpeed*0.17))
  highwayTilt: 0.5, leftyFlip: false, colorblind: false, judgementText: true,
  // timing (ms). + = player perceives late. audioOffset shifts judgement, videoOffset shifts drawing only
  audioOffsetMs: 0, videoOffsetMs: 0,
  // audio 0..1
  volMaster: .9, volMusic: .9, volSfx: .7, volCrowd: .55, volMenu: .5,
  missMute: true, whammyBend: true, missSounds: true, spatialAudio: true,
  // play
  noFail: false, autoStrumAssist: false, tiltActivates: true, tiltThreshold: .6, whammySlamUsesPower: true,
  lastDifficulty: 'medium',
  cratesView: 'bands',      // how the song list was looked at last, see VIEWS in ui/screens/library.js
  frets: 0,                 // 0 = the difficulty decides (3, 3, 4, 5, 5) | 3 | 4 | 5 on every difficulty, see core/frets.js
  lyrics: false,            // the words of every song along the top, for people who sing along without joining
  // air drums, see docs/DRUMS.md. drumOffsetMs = everything between the hand and the judge (camera, its app, the speakers), measured by the soundcheck
  drumCamera: '', drumKick: 'auto', drumKickKey: 'Space', drumDouble: false, drumAim: 'loose', drumLefty: false, drumSound: .7, drumKitStyle: 'song', drumOffsetMs: 0, drumInset: true, drumFlip: false, drumFit: null, drumCheck: null, drumSkipped: false, instrument: 'guitar', micMemory: {},
  // taking songs apart: what the guitar follows ('auto' | 'guitar' | 'keys' | 'bass' | 'classic' = the whole mix, as it was), and how much room the parts may take
  guitarSource: 'auto', separateInBackground: true, stemsLimitGB: 12,
  // input: InputManager stores its per-device mappings under this key
  deviceMaps: {},
};
const KEY = 'gv.settings';
class Settings extends Emitter {
  constructor() { super(); let s = {}; try { s = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}'); } catch { } this.v = { ...structuredClone(DEFAULTS), ...s }; }
  get(k) { return this.v[k]; }
  set(k, val) { if (this.v[k] === val) return; this.v[k] = val; this.save(); this.emit(k, val); this.emit('change', { key: k, value: val }); }
  save() { try { globalThis.localStorage?.setItem(KEY, JSON.stringify(this.v)); } catch { } }
  reset() { for (const k in DEFAULTS) if (k !== 'deviceMaps') this.set(k, structuredClone(DEFAULTS[k])); }
}
export const settings = new Settings();
