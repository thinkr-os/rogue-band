// Ids the modes share with src/render, read from the pure-data files so the tests need no three.js.
import { DRESSINGS } from '../src/render/venues/dressing.js'; import { WEATHERS } from '../src/render/atmosphere/weather.js';
export const createVenueIds = () => ({ venues: [...new Set(DRESSINGS.map(d => d.venue))], dressings: DRESSINGS, weathers: WEATHERS });
