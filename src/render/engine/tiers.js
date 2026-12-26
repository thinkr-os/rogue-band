/** Everything a quality tier decides. Structural keys (marked *) need new pipelines, the rest are plain uniforms. */
export const TIERS = {
  ultra: {
    name: 'ultra', deferred: true, scale: .75, minScale: .6, maxScale: 1,
    maxLights: 64, spotShadows: 10, spotShadowSize: 1024, shadowUpdates: 3, spotTaps: 10, spotBlockers: 6, contact: 8,
    cascades: 4, cascadeSize: 2048, sunTaps: 16, sunBlockers: 10,
    gi: 'cones', giRes: 128, giCones: 4, probes: [32, 14, 32], ao: { slices: 2, steps: 6 }, ssgi: true,
    ssr: 32, volumetric: 2, beamSteps: 8, fogSteps: 14, dof: true, bloomLevels: 6, overlaySamples: 4,
  },
  high: {
    name: 'high', deferred: true, scale: .6, minScale: .5, maxScale: .85,
    maxLights: 64, spotShadows: 6, spotShadowSize: 1024, shadowUpdates: 2, spotTaps: 7, spotBlockers: 0, contact: 6,
    cascades: 3, cascadeSize: 2048, sunTaps: 10, sunBlockers: 6,
    gi: 'probes', giRes: 96, giCones: 0, probes: [28, 12, 28], ao: { slices: 1, steps: 6 }, ssgi: true,
    ssr: 20, volumetric: 2, beamSteps: 6, fogSteps: 10, dof: true, bloomLevels: 5, overlaySamples: 4,
  },
  medium: {
    name: 'medium', deferred: true, scale: .55, minScale: .4, maxScale: .75,
    maxLights: 40, spotShadows: 3, spotShadowSize: 768, shadowUpdates: 1, spotTaps: 5, spotBlockers: 0, contact: 0,
    cascades: 2, cascadeSize: 1536, sunTaps: 6, sunBlockers: 0,
    gi: 'probes', giRes: 64, giCones: 0, probes: [20, 8, 20], ao: { slices: 1, steps: 4 }, ssgi: false,
    ssr: 0, volumetric: 3, beamSteps: 4, fogSteps: 6, dof: false, bloomLevels: 5, overlaySamples: 4,
  },
  low: {
    name: 'low', deferred: false, scale: .75, minScale: .45, maxScale: 1,
    maxLights: 20, spotShadows: 1, spotShadowSize: 768, shadowUpdates: 1, spotTaps: 4, spotBlockers: 0, contact: 0,
    cascades: 1, cascadeSize: 1536, sunTaps: 4, sunBlockers: 0,
    gi: 'bounce', giRes: 0, giCones: 0, probes: null, ao: null, ssgi: false,
    ssr: 0, volumetric: 4, beamSteps: 3, fogSteps: 0, dof: false, bloomLevels: 4, overlaySamples: 4,
  },
};
export const TIER_ORDER = ['low', 'medium', 'high', 'ultra'];
const KEY = 'gv.tier.v2';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
export const adapterKey = (renderer) => {
  const b = renderer.backend; if (!b.isWebGPUBackend) return 'webgl2';
  const i = b.device?.adapterInfo || {}; return [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join('|') || 'webgpu';
};
export const cachedTier = (renderer) => load()[adapterKey(renderer)]?.tier || null;
export const cacheTier = (renderer, tier, ms) => { try { const c = load(); c[adapterKey(renderer)] = { tier, ms, at: Date.now() }; localStorage.setItem(KEY, JSON.stringify(c)); } catch { } };
export const clearTierCache = () => { try { localStorage.removeItem(KEY); } catch { } };
/**
 * ms = GPU time of the fixed benchmark load normalised to 3440x1440 (.75 on an RTX 4070 Ti). COST is the average of the three venues at that size and
 * the tier's own scale, measured on the same card, in units of the benchmark. Ultra has to hold the display's rate; lower tiers stop short of
 * giving up looks for more than 120, 90 frames a second.
 */
const COST = { ultra: 10.8, high: 4.7, medium: 3.2 }, AIM = { ultra: 240, high: 120, medium: 90 };
export const tierFromBenchmark = (ms, hz = 60) => { for (const t of ['ultra', 'high', 'medium']) if (ms * COST[t] * .85 <= 840 / Math.max(48, Math.min(hz, AIM[t]))) return t; return 'low'; };
/**
 * Apple's GPUs lower their clock while they have room, so their timers read far too long: the benchmark takes 11.3 ms on an M5 Pro that holds 120 frames a
 * second in medium at .7, and a picture scale that follows those timers sinks to its minimum for nothing. There the reading is corrected (measured on that one
 * machine), the choice is made for 120 Hz whatever is plugged in, and the scale follows refreshes that were really missed.
 */
export const lazyClock = (renderer) => /^apple\b/i.test(adapterKey(renderer));
export const LAZY = { reading: .22, hz: 120, scale: { medium: .7 } };
export const lazyTier = (ms, hz = 60) => tierFromBenchmark(ms * LAZY.reading, Math.max(hz, LAZY.hz));
/** What the scale controller is told instead of GPU time: just over budget while refreshes are missed, room to spare only after ten calm seconds. */
export class MissedLoad { constructor() { this.calm = 0; } next(miss, raw, base) { this.calm = miss < .002 ? this.calm + raw : 0; return base * (miss > .03 ? 1.02 : this.calm > 10 ? .8 : .95); } }
