import * as masonry from './masonry.js';
import * as metal from './metal.js';
import * as wood from './wood.js';
import * as ground from './ground.js';
import * as fabric from './fabric.js';
import * as misc from './misc.js';
/** Every baked texture set, by id. */
export const SURFACES = Object.fromEntries([masonry, metal, wood, ground, fabric, misc].flatMap(m => Object.values(m)).map(d => [d.id, d]));
