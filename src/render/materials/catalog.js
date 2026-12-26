/**
 * What each named material is made of. A row picks a baked set and says how the surface program should treat it.
 *   set              baked texture set (surfaces/)
 *   tile             'none' | 'hex' | 'rows' | 'drift' | 'cell', with rows/units (rows), rot/hexScale (hex), sym/cols (cell)
 *   pom              relief depth multiplier, 0 = plain normal mapping
 *   lobe             'std' | 'coat' (lacquered) | 'cloth' (sheen) | 'aniso' (brushed) | 'sss' (scattering)
 *   aux              what the fourth channel holds: 'ao' | 'metal' | 'paint' (tint only colours the paint, chips show the base)
 *   tint             default multiplier over the set's own colour ('#hex' sRGB or [r,g,b] linear)
 *   porosity         how much water darkens it (0 metal, 1 dry stone); puddle: how readily water stands on it
 *   macro, vary, cell   large-scale tone drift, per-object tone, per-brick/board/slab tone
 *   traffic          stage decks: trodden where the players stand (world space, see treadAt)
 *   wear*            what shows when the surface wears through
 */
const row = (set, o = {}) => ({ set, tile: 'hex', rot: 6.283, hexScale: 1.7, rows: 0, units: 0, sym: 1, cols: 1, pom: 0, lobe: 'std', aux: 'ao', rough: 1, roughAdd: 0, metal: 0, normal: 1, tint: null, porosity: .55, puddle: .8, macro: .22, vary: .25, cell: 0, micro: 0, dust: 0, smudge: 0, dirt: 0, dirtColor: '#3a3026', wear: 0, wearColor: '#8d8578', wearRough: .85, wearMetal: 0, wearHigh: 1, exposure: 1, bump: 1, traffic: 0, ...o });
const brick = { tile: 'rows', rows: 26, units: 8, pom: 1, micro: .45, porosity: .85, macro: .30, cell: .22, wearColor: '#b08a70', wearRough: .92 };
const steel = { aux: 'metal', metal: 1, porosity: .05, puddle: .5, macro: .10, smudge: .5, wearColor: [.52, .51, .50], wearRough: .34, wearMetal: 1, dirtColor: '#4a2c18' };
const paint = { ...steel, aux: 'paint', smudge: .3, macro: .08 };
const cloth = { lobe: 'cloth', porosity: .75, puddle: 0, macro: .10, sheen: [.25, .25, .25], sheenRough: .55, tile: 'none', wearColor: '#a79f92', wearRough: .95 };
const wood = { lobe: 'std', tile: 'hex', rot: 0, hexScale: .8, porosity: .5, puddle: .1, macro: .12, wearColor: '#a98a66', wearRough: .8 };
const polished = (tint, o) => row('metal_polished', { ...steel, tint, macro: .02, smudge: .6, puddle: .2, wearColor: [.30, .27, .24], wearRough: .55, ...o });
const nitro = (tint, o) => row('lacquer', { lobe: 'coat', tile: 'none', tint, macro: .03, vary: 0, porosity: 0, puddle: .1, coat: 1, coatRough: 1, base: .42, smudge: .35, wearColor: '#c49a66', wearRough: .7, exposure: .3, ...o });

export const CATALOG = {
  // masonry
  brick: row('brick', brick),
  brick_soot: row('brick', { ...brick, tint: '#8f8683', dirt: .42, dirtColor: '#1d1917' }),
  brick_painted: row('brick_painted', { ...brick, aux: 'paint', cell: .05, tint: '#d9d2c4' }),
  limestone: row('limestone', { tile: 'rows', rows: 6, pom: 1, micro: .5, porosity: .8, macro: .30, wearColor: '#d8cdb6' }),
  limestone_dark: row('limestone', { tile: 'rows', rows: 6, pom: 1, micro: .5, porosity: .8, macro: .35, tint: '#a89f93', dirt: .35, dirtColor: '#1f1c19' }),
  limestone_plain: row('plaster', { aux: 'paint', rot: 0, tint: '#c0b094', micro: .8, porosity: .8, macro: .3, normal: .7 }),
  concrete: row('concrete', { tile: 'cell', sym: 1, cols: 2, micro: .6, porosity: .8, macro: .28, cell: .16, wearColor: '#aaa59b' }),
  concrete_rough: row('concrete', { tile: 'cell', sym: 1, cols: 2, micro: 1, porosity: .9, macro: .34, cell: .2, dirt: .3, normal: 1.4, roughAdd: .06 }),
  concrete_polished: row('concrete_polished', { tile: 'cell', sym: 2, tint: '#c9c5be', porosity: .62, puddle: 1.05, macro: .12, cell: .14, smudge: .35, micro: .25 }),
  concrete_wet: row('concrete_polished', { tile: 'cell', sym: 2, tint: '#c9c5be', porosity: .7, puddle: 1.1, macro: .12, cell: .14, wet: .72, micro: .25 }),
  plaster: row('plaster', { aux: 'paint', rot: 0, micro: .5, porosity: .7, macro: .25, tint: '#d3c8b2' }),
  marble: row('marble', { tile: 'cell', sym: 2, porosity: .12, macro: .08, smudge: .5, puddle: .6, lobe: 'std' }),
  marble_black: row('marble_black', { tile: 'cell', sym: 2, porosity: .08, macro: .06, smudge: .6, puddle: .6 }),
  // one honed slab per 550 mm tile, laid square with tight joints; the chequer alternates with its own negative
  marble_tile: row('marble', { tile: 'cell', sym: 2, cols: 4, cell: .10, porosity: .12, macro: .10, smudge: .5, puddle: .6 }),
  marble_checker: row('marble', { tile: 'cell', sym: 4, cols: 4, cell: .16, porosity: .12, macro: .12, smudge: .6, puddle: .6, dirt: .12, dirtColor: '#4a4236', mean: .53, tint: '#dcd3c4' }),
  asphalt: row('asphalt', { tile: 'drift', micro: .4, porosity: .7, puddle: 1.05, macro: .24 }),
  cobble: row('cobble', { tile: 'rows', rows: 16, pom: 1, micro: .5, porosity: .75, puddle: .92, macro: .30 }),
  // metal
  steel_brushed: row('steel_brushed', { ...steel, rot: 0, lobe: 'aniso', aniso: .72 }),
  steel_dark: row('steel_brushed', { ...steel, rot: 0, tint: [.22, .22, .235], roughAdd: .08, dirt: .12 }),
  steel_rusted: row('steel_rusted', { ...steel, micro: .4, porosity: .35, macro: .25, smudge: 0 }),
  steel_painted: row('steel_painted', { ...paint, tint: '#33564e' }),
  steel_galvanised: row('steel_galvanised', steel),
  tread_plate: row('tread_plate', { ...steel, tile: 'none', pom: 1, macro: .30, smudge: .2, puddle: .8, dirt: .30, dirtColor: '#3f3226' }),
  corrugated: row('corrugated', { ...steel, tile: 'none', pom: 0, macro: .25, smudge: 0 }),
  chrome: polished([.60, .61, .62]), black_chrome: polished([.055, .056, .062], { roughAdd: .03 }), nickel: polished([.66, .61, .53], { roughAdd: .05 }), copper: polished([.93, .56, .42], { roughAdd: .08, smudge: .9 }),
  aluminium: row('steel_brushed', { ...steel, rot: 0, tint: [1.62, 1.63, 1.64], roughAdd: .02 }), titanium: row('steel_brushed', { ...steel, rot: 0, tint: [.98, .92, .84], roughAdd: .05 }),
  iron: row('steel_rusted', { ...steel, tint: '#6d6a6b', macro: .2, micro: .7, roughAdd: -.04, porosity: .2 }),
  lead: row('steel_galvanised', { ...steel, tint: '#8a8d92', roughAdd: .14, normal: 1.5 }),
  brass: row('brass', { ...steel, wearColor: [.90, .74, .42] }), brass_polished: polished([.89, .69, .33], { smudge: .8 }),
  gold: polished([1.0, .710, .290], { roughAdd: .03 }), gold_leaf: row('gold_leaf', { ...steel, smudge: 0, macro: .06, tile: 'hex', rot: 0 }),
  organ_pipe: row('steel_galvanised', { ...steel, tint: '#d9d2c2', normal: .5, roughAdd: -.06 }),
  // wood
  stage: row('stage_ply', { tile: 'none', micro: .3, porosity: .45, puddle: .55, macro: .34, traffic: 1, wearColor: '#4b4035', wearRough: .78 }),
  hardwood: row('hardwood', { tile: 'rows', rows: 20, porosity: .45, puddle: .4, macro: .16, smudge: .3, wearColor: '#94704a' }),
  hardwood_dark: row('hardwood', { tile: 'rows', rows: 20, porosity: .45, puddle: .4, macro: .16, smudge: .3, tint: '#6d4a35' }),
  maple: row('wood_maple', wood), rosewood: row('wood_rosewood', wood), ebony: row('wood_ebony', wood), mahogany: row('wood_mahogany', wood),
  oak: row('wood_oak', wood), oak_dark: row('wood_oak', { ...wood, tint: '#8a6448', roughAdd: -.06, smudge: .3 }),
  plywood: row('wood_birch', { ...wood, micro: .5, dirt: .12 }), wood_rough: row('wood_rough', { ...wood, tile: 'drift', micro: .5, porosity: .8 }),
  // ground
  mud: row('mud', { tile: 'drift', pom: .8, porosity: .75, puddle: 1.15, macro: .16, micro: .4 }),
  grass: row('grass_trampled', { tile: 'drift', pom: .7, porosity: .4, puddle: .7, macro: .42 }),
  gravel: row('gravel', { pom: 1, porosity: .8, puddle: .9, macro: .3, hexScale: 1.3 }),
  dirt: row('mud', { tile: 'drift', pom: .5, tint: '#ddd6cb', porosity: .85, puddle: 1.1, macro: .3, micro: .6, normal: .7 }),
  rock: row('rock', { tile: 'drift', pom: .3, micro: 1, porosity: .7, macro: .30, puddle: .6 }),
  slag: row('rock', { tile: 'drift', pom: .3, micro: 1.2, scale: .5, tint: '#4a4240', porosity: .5, roughAdd: -.08 }),
  snow: row('snow', { lobe: 'sss', porosity: .2, macro: .05, puddle: .3, radius: [.30, .36, .46], through: [0, 0, 0], extra: 'sparkle', exposure: .5 }),
  // cloth and soft goods
  denim: row('denim', { ...cloth, micro: 0, sheen: [.07, .09, .13] }), cotton: row('cotton', { ...cloth, sheen: [.12, .12, .12] }), canvas: row('canvas', cloth),
  velvet: row('velvet', { ...cloth, tile: 'hex', rot: 0, tint: '#560a11', sheen: [1.0, .20, .22], sheenRough: .38, macro: .16 }),
  cloth_black: row('cotton', { ...cloth, tint: '#1c1b1e', sheen: [.05, .05, .055] }), tarp: row('canvas', { ...cloth, tint: '#3d535e', roughAdd: -.32, sheen: [.02, .02, .03], porosity: .2 }), tent: row('canvas', { ...cloth, tint: '#f1ebdd', roughAdd: -.18 }),
  carpet: row('carpet', { ...cloth, tile: 'hex', tint: '#741a22', sheen: [.12, .05, .05], pom: 0, macro: .25 }),
  tolex: row('tolex', { porosity: .1, puddle: .2, tint: '#1d1d1f', macro: .08, dust: .15, smudge: .4, wearColor: '#6b6056', hexScale: 1.2 }),
  grille: row('grille', { ...cloth, aux: 'metal', metal: 1, tint: '#5c5247', sheen: [.04, .035, .03] }), grille_silver: row('grille', { ...cloth, aux: 'metal', metal: 1, tint: '#c9c6bd' }),
  leather: row('leather', { porosity: .35, puddle: .1, tint: '#2b1c16', smudge: .25, macro: .10, hexScale: 1.2, wearColor: '#a88a68', wearRough: .75 }), leather_black: row('leather', { porosity: .3, puddle: .1, tint: '#151416', smudge: .3, macro: .1, hexScale: 1.2, wearColor: '#6b6157', wearRough: .72 }),
  gaffer: row('canvas', { ...cloth, lobe: 'std', scale: .5, tint: '#2c2c2e', roughAdd: -.20, smudge: .4, porosity: .1, normal: .8 }), rope: row('canvas', { ...cloth, scale: 1.6, tint: '#a3835a', normal: 1.6 }), paper: row('plastic', { tint: '#efe6d2', rough: 1.85, normal: .25, smudge: 0, dirt: .08, dirtColor: '#7a6548', porosity: .9, puddle: .1, macro: .12 }),
  // manufactured
  rubber: row('rubber', { porosity: .1, macro: .06 }), plastic: row('plastic', { porosity: .02, macro: .03, tint: '#26262a', smudge: .8 }), plastic_gloss: row('plastic', { porosity: .02, macro: .02, tint: '#1a1a1d', rough: .42, normal: .25, smudge: 1 }), laminate: row('laminate', { tile: 'none', porosity: .02, macro: .06, tint: '#232326', smudge: .6, dust: .1, wearColor: '#8a7258' }),
  cone_paper: row('cone_paper', { porosity: .5, dust: .25 }), pvc: row('plastic', { porosity: .02, tint: '#26262a', rough: .7, normal: .3, smudge: .8 }),
  nitro: nitro('#c81a12'), nitro_black: nitro('#0d0c0f'), nitro_bone: nitro('#e6d3a4'), clear_lacquer: row('wood_maple', { lobe: 'coat', tile: 'none', coat: 1, coatRough: .28, base: .5, smudge: .3, macro: .04, exposure: .3 }),
  metal_flake: nitro('#b3120c', { extra: 'flake', metal: .9, base: .3, flake: .0011 }), burst: nitro('#d98a2b', { extra: 'burst', burst: ['#e09a35', '#a3260d', '#120707'] }), burst_maple: row('wood_maple', { lobe: 'coat', tile: 'none', coat: 1, coatRough: .26, base: .42, extra: 'burst', burst: ['#ffb64a', '#c23a10', '#1a0a07'], smudge: .35, exposure: .3 }),
  // flesh and wax
  skin: row('skin', { lobe: 'sss', tile: 'hex', hexScale: 1.4, tint: '#d9a184', porosity: .02, puddle: 0, macro: .05, vary: 0, radius: [.42, .16, .09], through: [.55, .13, .06], power: 5, ambient: .06, smudge: 0 }),
  wax: row('wax', { lobe: 'sss', tile: 'none', porosity: 0, puddle: 0, macro: .05, radius: [.55, .40, .24], through: [.55, .33, .13], power: 2, ambient: .25 }),
  banner: row('canvas', { lobe: 'sss', tile: 'none', extra: 'print', tint: '#e9e0cd', porosity: .7, puddle: 0, macro: .10, radius: [.35, .33, .30], through: [.55, .48, .40], power: 1, ambient: .9 }),
  silk: row('cotton', { ...cloth, scale: .5, tint: '#7a0f16', sheen: [.5, .2, .2], sheenRough: .3, roughAdd: -.4, normal: .5 }),
  leaf: row('leather', { lobe: 'sss', tile: 'none', scale: .5, tint: '#6b8a2c', porosity: .1, puddle: 0, macro: .1, extra: 'leaf', radius: [.25, .30, .10], through: [.55, .85, .10], power: 1, ambient: .8, vary: .5 }),
};
/** Skin tones by reflectance, fairest first. `get('skin', {tone: 3})` or any tint. */
export const SKIN_TONES = ['#ecc3a9', '#dfab8b', '#c98e69', '#a96f4b', '#7e4e33', '#55311f', '#8fa07c'];

/** Other names people reach for, including every surface the venues ask for. */
export const ALIASES = {
  concrete_floor: 'concrete_polished', wet_concrete: 'concrete_wet', polished_concrete: 'concrete_polished', worn_brick: 'brick', painted_brick: 'brick_painted', stone: 'limestone', cathedral: 'limestone', limestone_carved: 'limestone_plain', marble_floor: 'marble_checker', cobblestone: 'cobble', setts: 'cobble', cliff: 'rock',
  steel: 'steel_brushed', steel_bare: 'steel_brushed', steel_rust: 'steel_rusted', rust: 'steel_rusted', steel_paint: 'steel_painted', galv: 'steel_galvanised', galvanised: 'steel_galvanised', galvanized: 'steel_galvanised', diamond_plate: 'tread_plate', alu: 'aluminium', aluminum: 'aluminium', truss: 'aluminium',
  deck_black: 'stage', stage_floor: 'stage', plywood_black: 'stage', ply: 'plywood', pallet: 'wood_rough', wood: 'hardwood', wood_floor: 'hardwood', wood_dark: 'oak_dark',
  curtain: 'velvet', grille_cloth: 'grille', speaker_cloth: 'grille', amp: 'tolex', cone: 'cone_paper', gaffer_white: ['gaffer', { tint: '#d3cfc2' }], tape: 'gaffer', case_red: ['laminate', { tint: '#7a1a15' }], case: 'laminate', plastic_white: ['plastic', { tint: '#e3dfd4' }],
  pvc_red: ['pvc', { tint: '#c81d14' }], pvc_black: ['pvc', { tint: '#1a191c' }], pvc_bone: ['pvc', { tint: '#efe3c8' }], vinyl: 'pvc', glass_dirty: ['glass', { smudge: 1, tint: '#5b6b62' }], chalk: ['paper', { tint: '#fbf6ea', dirt: 0 }], grass_trampled: 'grass', ground: 'grass', dirt_track: 'dirt',
  guitar_nitro: 'nitro', guitar_flake: 'metal_flake', guitar_burst: 'burst_maple', sunburst: 'burst', flag: 'banner', candle: 'wax', led_wall: 'led', chainlink: 'chain_link', window: 'stained_glass',
};
export function resolve(name) {
  let opts = null; for (let i = 0; i < 4 && ALIASES[name]; i++) { const a = ALIASES[name]; if (Array.isArray(a)) { opts = { ...a[1], ...opts }; name = a[0]; } else name = a; }
  return { name, opts };
}
