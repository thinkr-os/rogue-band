import { Host } from './host.js';
import { RiffPlayer } from './player.js';
export { RiffPlayer, cleanRiff } from './player.js';
export { STYLE_NAMES, styleOf } from './styles.js';
/**
 * The band of the training mode. See RiffPlayer for what it can do.
 * @param {{audio: import('../../audio/index.js').AudioEngine, library?: {getAudio(id):Promise<ArrayBuffer>}, getSong?: (id)=>Promise<ArrayBuffer>, seed?: number}} o
 *   library or getSong is needed for riffs with source 'song'; without it the band plays those too.
 */
export const createRiffPlayer = (o) => new RiffPlayer({ ...o, host: o.host || new Host(o.audio) });
