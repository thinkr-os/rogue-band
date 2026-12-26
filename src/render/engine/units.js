import { Color } from 'three/webgpu';
/**
 * Physically based light units. three r188 already works in them: SpotLight/PointLight.intensity is candela, DirectionalLight is lux,
 * RectAreaLight and emissive are nits (cd/m²). These helpers convert from what fixture datasheets and light meters say.
 */
/** Blackbody colour (linear sRGB, luminance-normalised so intensity stays photometric). 1000..40000 K. */
export function kelvin(k, target = new Color()) {
  const t = Math.min(40000, Math.max(1000, k)), t2 = t * t, t3 = t2 * t;
  // Planckian locus, Kim et al. cubic fit, xy -> XYZ -> linear sRGB
  const x = t <= 4000 ? -0.2661239e9 / t3 - 0.2343589e6 / t2 + 0.8776956e3 / t + 0.179910 : -3.0258469e9 / t3 + 2.1070379e6 / t2 + 0.2226347e3 / t + 0.240390;
  const x2 = x * x, x3 = x2 * x;
  const y = t <= 2222 ? -1.1063814 * x3 - 1.34811020 * x2 + 2.18555832 * x - 0.20219683 : t <= 4000 ? -0.9549476 * x3 - 1.37418593 * x2 + 2.09137015 * x - 0.16748867 : 3.0817580 * x3 - 5.87338670 * x2 + 3.75112997 * x - 0.37001483;
  const X = x / y, Z = (1 - x - y) / y;
  return target.setRGB(Math.max(0, 3.2404542 * X - 1.5371385 - 0.4985314 * Z), Math.max(0, -0.9692660 * X + 1.8760108 + 0.0415560 * Z), Math.max(0, 0.0556434 * X - 0.2040259 + 1.0572252 * Z));
}
export const luminance = (c) => c.r * .2126 + c.g * .7152 + c.b * .0722;
/** Rescales a saturated colour so its luminance is 1; a "1000 cd" red then really is 1000 cd. Clamped, or deep blue would become 14x brighter. */
export const photometric = (color, max = 5) => { const c = new Color(color), l = luminance(c); return c.multiplyScalar(Math.min(max, 1 / Math.max(l, 1e-4))); };
/** Lumens of a beam -> peak candela for a cone. half = SpotLight.angle (rad), penumbra as in three. */
export const lumensToCandela = (lm, half = Math.PI / 6, penumbra = .5) => lm / (2 * Math.PI * (1 - Math.cos(half * (1 - penumbra * .5))));
/** Lumens of a bare bulb -> candela (PointLight). */
export const lumensToCandelaPoint = (lm) => lm / (4 * Math.PI);
/** Lux measured at `distance` metres on axis -> candela. */
export const luxToCandela = (lux, distance = 1) => lux * distance * distance;
/** Lumens of a diffuse panel -> nits. */
export const lumensToNits = (lm, w, h) => lm / (w * h * Math.PI);
/** Photographic EV100 <-> the linear exposure multiplier the engine uses. */
export const evToExposure = (ev) => 1 / (1.2 * 2 ** ev);
export const exposureToEv = (x) => Math.log2(1 / (1.2 * x));
/** Typical sources, for authors who want a starting point. candela unless noted. */
export const REF = {
  parCan: { kelvin: 3200, candela: 9000, angle: .24 }, movingBeam: { kelvin: 7500, candela: 60000, angle: .045 }, movingWash: { kelvin: 6500, candela: 12000, angle: .35 },
  movingSpot: { kelvin: 7000, candela: 28000, angle: .16 }, followSpot: { kelvin: 5600, candela: 40000, angle: .06 }, fresnel: { kelvin: 3200, candela: 6000, angle: .45 },
  blinder: { kelvin: 3000, candela: 9000, angle: .7 }, bulb60W: { kelvin: 2700, candela: 64 }, candle: { kelvin: 1850, candela: 1 },
  sunNoonLux: 100000, sunsetLux: 400, moonLux: .3, ledWallNits: 1500, neonNits: 3000, fireNits: 9000,
};
