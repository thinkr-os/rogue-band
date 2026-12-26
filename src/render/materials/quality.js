/** What each engine tier can afford. res: [small, large] texture edge for sets with res 1 / 2. fine: for sets with res 0, whose tile is so small (threads, pores, grain) that no camera in the game ever reaches a larger one. pom: maximum march steps. */
export const QUALITY = {
  ultra: { res: [1024, 2048], small: 512, fine: 512, aniso: 16, pom: 28, pomFar: 16, reliefLights: 4, micro: true, wear: true, cheapLobes: false, art: 2048 },
  high: { res: [1024, 1024], small: 512, fine: 512, aniso: 8, pom: 18, pomFar: 11, reliefLights: 2, micro: true, wear: true, cheapLobes: false, art: 2048 },
  medium: { res: [512, 1024], small: 256, fine: 256, aniso: 4, pom: 0, pomFar: 0, reliefLights: 0, micro: false, wear: true, cheapLobes: true, art: 1024 },
  low: { res: [256, 512], small: 256, fine: 256, aniso: 2, pom: 0, pomFar: 0, reliefLights: 0, micro: false, wear: false, cheapLobes: true, art: 1024 },
};
/**
 * Named levels of detail for one material, for props that swap meshes with distance. Same textures, cheaper programs.
 *   hero: closest inspection, relief silhouettes   near: what `get` returns   mid: no relief marching or micro detail   far: single fetch, no wear
 */
export const LODS = {
  hero: { pom: 1.5, micro: true, wear: true, pdo: true }, near: { pom: 1, micro: true, wear: true }, mid: { pom: 0, micro: false, wear: true }, far: { pom: 0, micro: false, wear: false, flat: true },
};
