import { MaterialLibrary } from './library.js';
import { weather, setWeather, pulse } from './globals.js';
import { CATALOG, ALIASES, SKIN_TONES } from './catalog.js';
import { SPECIAL } from './special/index.js';
import { LODS } from './quality.js';
export { sampleSet, wetted } from './helpers.js';
export { MaterialLibrary, weather, setWeather, pulse, LODS, SKIN_TONES };
export const MATERIAL_NAMES = [...Object.keys(CATALOG), ...Object.keys(SPECIAL)];
export { ALIASES };
export function createMaterials({ renderer, tier = 'high', seed = 1 }) {
  const lib = new MaterialLibrary({ renderer, tier, seed });
  return lib;
}
