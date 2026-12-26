import { makeRig, makeWeights } from '../build/rig.js';
import { Sculpt } from '../build/sculpt.js';
import { clusterIndex, cacheOrder } from '../build/lod.js';
import * as vane from './vane.js';
import * as gorehorn from './gorehorn.js';
import * as miss from './static.js';
import * as stitch from './stitch.js';
import * as hollow from './hollow.js';
import * as boiler from './boiler.js';
import * as vesper from './vesper.js';
import { EXTRAS } from './extras/index.js';
import { PIECES, fullWear } from '../wardrobe/index.js';
export const CAST = { vane, gorehorn, static: miss, stitch, hollow, boiler, vesper };
/** wear: {body, head, extra} from ../wardrobe; anything missing is what they always wore. A character reads S.wear, and leaves its own extra away when S.wear.extra is one that fits everybody. */
export function buildCharacter(id, { detail = 1, wear } = {}) {
  const c = CAST[id], rig = makeRig(c.prop), S = new Sculpt(rig, makeWeights(rig, c.tune), { detail }); S.id = id; S.wear = fullWear(id, wear); c.build(S); if (!PIECES[id].extra[S.wear.extra]) EXTRAS[S.wear.extra](S); const r = S.finish({ halves: true }); r.rig = rig; delete r.rig.hand.H; r.id = id; const n = r.pos.length / 3, on = (I) => cacheOrder(I, n);
  r.lod = [.0065, .012, .022].map(c => on(clusterIndex(r, c))); r.shadow = on(clusterIndex(r, .022, false)); r.idx = on(r.idx); delete r.part; return r;
}
