// Surface presets shared by characters, guitars, props and crowd. Each vertex carries its own surface
// parameters, so a whole figure is one mesh and one draw call.
export const LAYER = { smooth: 0, leather: 1, weave: 2, twill: 3, skin: 4, scratch: 5, burlap: 6, bone: 7, felt: 8, hair: 9, rubber: 10, wood: 11, knit: 12, velvet: 13, hammered: 14, ceramic: 15 };
/** Woven layers are drawn with a whole number of texels per thread, or their smaller mip levels beat against the pixels. This keeps the threads the size the presets were tuned for. */
export const FINER = [1, 1, 44 / 32, 40 / 32, 1, 1, 22 / 16, 1, 1, 1, 1, 1, 22 / 16, 1, 1, 1];
export const lin = (h) => { const v = typeof h === 'string' ? parseInt(h.slice(1), 16) : h, f = c => (c /= 255) <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; return [f(v >> 16 & 255), f(v >> 8 & 255), f(v & 255)]; };
/** col linear rgb · r roughness · m metalness · layer/str/scale detail texture · sheen cloth fuzz · coat clearcoat · wear edge wear colour/amount · dirt cavity darkening · emit glow group 1..3 · role what a dye does with it (ROLE) */
export const mat = (hex, r, layer = 0, o = {}) => ({ col: lin(hex), r, m: 0, layer, str: .5, scale: 5, sheen: 0, coat: 0, wear: null, wearAmt: .5, dirt: .55, emit: 0, role: 0, ...o });
const L = LAYER;
/** What a surface is for, when clothes are dyed: the big garment, the cloth against it, leather, metal. 0 keeps its colour: skin, bone, masks, glass, straw. */
export const ROLES = ['', 'main', 'second', 'leather', 'metal'], ROLE = { none: 0, main: 1, second: 2, leather: 3, metal: 4 };
export const M = {
  blackLeather: mat('#17120f', .46, L.leather, { role: 3, str: .55, scale: 7, coat: .22, wear: lin('#5b4632'), wearAmt: .55 }),
  brownLeather: mat('#3b2112', .5, L.leather, { role: 3, str: .6, scale: 7, coat: .18, wear: lin('#8d6238'), wearAmt: .6 }),
  oxblood: mat('#4a0d0a', .42, L.leather, { role: 3, str: .5, scale: 7, coat: .3, wear: lin('#8a3a22'), wearAmt: .4 }),
  boot: mat('#15110f', .4, L.leather, { role: 3, str: .45, scale: 6, coat: .35, wear: lin('#6a5540'), wearAmt: .7 }),
  sole: mat('#0d0c0c', .82, L.rubber, { str: .5, scale: 8, wear: lin('#3a3632'), wearAmt: .6 }),
  wool: mat('#15151a', .92, L.felt, { role: 1, str: .6, scale: 6, sheen: .55 }),
  cloth: mat('#2a2725', .88, L.weave, { role: 1, str: .55, scale: 9, sheen: .3 }),
  denim: mat('#1b222e', .86, L.twill, { role: 1, str: .7, scale: 10, sheen: .15, wear: lin('#5a6a80'), wearAmt: .35 }),
  velvet: mat('#3c0713', .78, L.velvet, { role: 2, str: .3, scale: 6, sheen: 1 }),
  burlap: mat('#8a6a42', .94, L.burlap, { str: 1, scale: 6, sheen: .2, dirt: .8 }),
  bone: mat('#cdbb95', .5, L.bone, { str: .7, scale: 5, wear: lin('#efe3c4'), wearAmt: .35, dirt: .95 }),
  ceramic: mat('#e9e2d6', .16, L.ceramic, { str: .25, scale: 4, coat: 1, dirt: .5 }),
  skin: mat('#a8795a', .5, L.skin, { str: .5, scale: 6, dirt: .55, sheen: .12 }),
  brass: mat('#b98a3a', .3, L.scratch, { role: 4, m: 1, str: .4, scale: 5, wear: lin('#f0cf86'), wearAmt: .4, dirt: .9 }),
  steel: mat('#8d9096', .28, L.scratch, { role: 4, m: 1, str: .45, scale: 5, wear: lin('#d8dade'), wearAmt: .5, dirt: .9 }),
  chrome: mat('#c9ccd2', .08, L.scratch, { role: 4, m: 1, str: .1, scale: 5, dirt: .4 }),
  iron: mat('#3a3633', .52, L.hammered, { role: 4, m: 1, str: .8, scale: 4, wear: lin('#8f8a84'), wearAmt: .7, dirt: .9 }),
  gunmetal: mat('#26282c', .36, L.scratch, { role: 4, m: 1, str: .4, scale: 5, wear: lin('#7c8088'), wearAmt: .6 }),
  rubber: mat('#121315', .62, L.rubber, { str: .5, scale: 5, dirt: .4 }),
  gloss: mat('#0b0b0d', .2, L.smooth, { str: 0, coat: 1, dirt: .3 }),
  glass: mat('#050607', .05, L.smooth, { str: 0, coat: 1, dirt: 0 }),
  rope: mat('#94774a', .95, L.burlap, { str: .8, scale: 14, sheen: .2, dirt: .8 }),
  straw: mat('#b08d42', .7, L.hair, { str: .6, scale: 8, sheen: .2 }),
  hair: mat('#1b1412', .42, L.hair, { str: .7, scale: 5, sheen: .25, dirt: .7 })
};
export const tint = (m, o) => ({ ...m, ...o, ...(o.hex ? { col: lin(o.hex) } : 0) });
