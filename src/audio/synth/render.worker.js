import { renderSfx } from './sfx.js';
import { renderIR, shimmerIR, thunder } from './space.js';
import { renderMenuMusic } from './menu-music.js';
const KINDS = { sfx: renderSfx, thunder: (i) => [thunder(i)], ir: (o) => [renderIR(o)], shimmer: () => [shimmerIR()], menu: () => [renderMenuMusic()] };
onmessage = ({ data: { id, kind, arg } }) => {
  try { const out = KINDS[kind](arg); postMessage({ id, out }, out.flat().map(x => x.buffer)); } catch (e) { postMessage({ id, error: String(e?.stack || e) }); }
};
