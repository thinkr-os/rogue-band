// Where the sun, moon and stars are, how bright they are, and how a camera would expose for them. Pure logic, runs in Node.
// World axes: the stage faces +z, so the sea and the west lie behind it at -z. North is +x, noon stands at -x (stage left of the crowd).
import { clamp, smoothstep } from '../../../core/math.js';
import { transmittance, skyAmbient, luminance } from './physics.js';

const RAD = Math.PI / 180;
export const LATITUDE = 36 * RAD;
const SUN_LUX = 128000, MOON_LUX = .32, STAR_LUX = .0022;
const LUX_TO_UNIT = 4.8 / 100000;   // at noon a full 100 klx becomes a DirectionalLight of 4.8
const [sinL, cosL] = [Math.sin(LATITUDE), Math.cos(LATITUDE)];

/** Hour angle (0 at noon, + in the afternoon) and declination to a unit vector in world axes. */
export function toWorld(hourAngle, dec, out = [0, 0, 0]) {
  const ch = Math.cos(hourAngle), sh = Math.sin(hourAngle), cd = Math.cos(dec), sd = Math.sin(dec);
  out[0] = sd * cosL - cd * ch * sinL;  // north
  out[1] = sd * sinL + cd * ch * cosL;  // up
  out[2] = -cd * sh;                    // west is -z
  return out;
}
/** Rows of the rotation from equatorial star space (x: RA 0, y: north pole) to the world at local sidereal angle `lst`. */
export function starRotation(lst) {
  const row = (ra, dec) => toWorld(lst - ra, dec);
  return [row(0, 0), row(0, Math.PI / 2), row(-Math.PI / 2, 0)];
}

/**
 * Everything the sky needs for one moment.
 * opts: {phase 0..1 (0 new, .5 full), declination deg, sun/moon: {azimuth, elevation} deg overrides (azimuth 0 = -z, 90 = +x), gloom 0..1 how overcast, cityGlow}
 */
export function solve(hours, { phase = .36, declination = 11, sun = null, moon = null, gloom = 0, cityGlow = .012 } = {}) {
  const H = (hours - 12) * 15 * RAD, dec = declination * RAD, elong = phase * Math.PI * 2;
  const place = (p) => { const e = p.elevation * RAD, a = p.azimuth * RAD; return [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)]; };
  const sunDir = sun ? place(sun) : toWorld(H, dec), moonDir = moon ? place(moon) : toWorld(H - elong, Math.asin(Math.sin(dec) * Math.cos(elong) + .32 * Math.sin(elong * 1.0 + 1.1)) * .8);
  const lit = (1 - Math.cos(elong)) / 2, moonLux = MOON_LUX * Math.pow(lit, 1.6);
  const Ts = transmittance(.02, sunDir[1]), Tm = transmittance(.02, moonDir[1]);
  const amb = { ambient: [0, 0, 0], horizon: [0, 0, 0] };
  const sunAbove = sunDir[1] > -.34; if (sunAbove) skyAmbient(sunDir, SUN_LUX, amb); if (moonLux > 1e-4 && moonDir[1] > -.2) skyAmbient(moonDir, moonLux, amb);
  const glow = [.75, .9, 1.25]; for (let c = 0; c < 3; c++) { amb.ambient[c] += (STAR_LUX + cityGlow) * glow[c] / Math.PI; amb.horizon[c] += (STAR_LUX + cityGlow * 1.6) * glow[c] / Math.PI; }
  // eye and camera adapt to most, not all, of the change: moonlit nights stay dark, noon stays bright
  const cosS = Math.max(0, sunDir[1]), cosM = Math.max(0, moonDir[1]);
  const lux = luminance(Ts) * SUN_LUX * cosS + luminance(Tm) * moonLux * cosM + luminance(amb.ambient) * Math.PI;
  const meter = luminance(Ts) * SUN_LUX * (cosS * .35 + .65) + luminance(Tm) * moonLux * (cosM * .35 + .65) + luminance(amb.ambient) * Math.PI * 2;
  const unit = LUX_TO_UNIT * Math.pow(108000 / Math.max(meter, .07), .79) * (1 + gloom * 1.1) * (1 - .58 * smoothstep(.32, .03, sunDir[1]) * smoothstep(-.27, -.12, sunDir[1]));   // low sun is exposed for the sky
  const scale = (v, k) => v.map(x => x * k);
  const sunE = SUN_LUX * unit, moonE = moonLux * unit * 1.5;
  const sunKey = scale(Ts, sunE), moonKey = scale(Tm, moonE).map((x, c) => x * NIGHT_TINT[c]), useMoon = luminance(moonKey) > luminance(sunKey) && sunDir[1] < 0;
  return {
    sunDir, moonDir, sunE, moonE, sunKey, moonKey, useMoon, keyDir: useMoon ? moonDir : sunDir, key: useMoon ? moonKey : sunKey,
    ambient: scale(amb.ambient, unit), horizon: scale(amb.horizon, unit), unit, lux, phase, lit,
    // clouds see the sun for a while after the ground has lost it
    cloudSun: sunDir[1] > -.075 || luminance(moonKey) <= 0, starE: (STAR_LUX + cityGlow * .3) * unit,
    night: 1 - smoothstep(-.2, -.02, sunDir[1]), lst: H + 1.2 + sunLongitude, exposureEV: Math.log2(1 / unit),
  };
}
// the eye loses red first in the dark, so moonlight is remembered as blue
const NIGHT_TINT = [.62, .86, 1.3];
const sunLongitude = 1.9;  // right ascension of the sun in radians: late spring, the summer Milky Way is up at midnight
/** Hours at which the sun crosses the horizon. */
export function dayLength(declination = 11) { const h = Math.acos(clamp(-Math.tan(LATITUDE) * Math.tan(declination * RAD), -1, 1)) / RAD / 15; return { sunrise: 12 - h, sunset: 12 + h }; }
