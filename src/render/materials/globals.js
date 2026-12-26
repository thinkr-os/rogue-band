import { uniform } from 'three/tsl';
import { Vector4 } from 'three/webgpu';
/**
 * World state every surface listens to. One uniform, no material updates:
 *   x wetness 0..1 (film, puddles, wall streaks)   y rain 0..1 (ripples, running water)   z seconds   w snow cover 0..1
 * Atmosphere or a venue writes it; `setWeather` is the readable way in.
 */
export const weather = uniform(new Vector4(0, 0, 0, 0)).setName('gvWeather');
export function setWeather({ wetness, rain, snow } = {}) {
  const v = weather.value; if (wetness !== undefined) v.x = wetness; if (rain !== undefined) v.y = rain; if (snow !== undefined) v.w = snow; return v;
}
/** Show pulse for emissive materials: x beat envelope, y energy, z drop, w villainy (star) */
export const pulse = uniform(new Vector4(0, .4, 0, 0)).setName('gvPulse');

// Until someone calls MaterialLibrary.update(show) the clock and a resting pulse run on their own, so previews and menus are never frozen.
let driven = false; const WRAP = 7200;
weather.onFrameUpdate(({ time }) => { if (!driven) weather.value.z = time % WRAP; });
pulse.onFrameUpdate(({ time }) => { if (!driven) pulse.value.x = Math.exp(-3.5 * (time * 1.6 % 1)); });
export function drive(show) {
  driven = true; const p = pulse.value, dt = show.dt ?? 1 / 60, k = 1 - Math.exp(-6 * dt); weather.value.z = (weather.value.z + dt) % WRAP;
  p.x = Math.exp(-3.5 * (show.beatPhase ?? 0)) * (.45 + .55 * Math.max(show.bass ?? 0, show.energy ?? .4)); p.y += ((show.energy ?? .4) * .6 + (show.rms ?? 0) * .4 - p.y) * k; p.z = show.drop ?? 0; p.w += ((show.star ? 1 : 0) - p.w) * k;
}
