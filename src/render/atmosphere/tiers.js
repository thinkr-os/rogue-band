/** What each quality tier spends. `mode:'window'` (indoor venues) overrides all of it with WINDOW. */
export const TIERS = {
  ultra: { clouds: { size: 2560, steps: 168, lightSteps: 6, volume: 128, seconds: .55 }, skySteps: 32, env: 48, stars: 3600, galaxy: 2048, ocean: { cascades: 3, size: 256, waves: 72, mesh: 1 }, grass: 1, particles: 1, reflections: .5 },
  high: { clouds: { size: 1536, steps: 88, lightSteps: 5, volume: 128, seconds: .7 }, skySteps: 28, env: 40, stars: 2800, galaxy: 2048, ocean: { cascades: 3, size: 256, waves: 56, mesh: .8 }, grass: .6, particles: .7, reflections: .35 },
  medium: { clouds: { size: 1024, steps: 64, lightSteps: 4, volume: 96, seconds: 1 }, skySteps: 24, env: 32, stars: 2000, galaxy: 1024, ocean: { cascades: 2, size: 128, waves: 40, mesh: .6 }, grass: .3, particles: .4, reflections: .25 },
  low: { clouds: { size: 512, steps: 48, lightSteps: 3, volume: 64, seconds: 1.6 }, skySteps: 18, env: 24, stars: 1200, galaxy: 1024, ocean: { cascades: 2, size: 128, waves: 24, mesh: .4 }, grass: .12, particles: .2, reflections: 0 },
};
/** Sky dome and moonlight only: for glass, doors and skylights. */
export const WINDOW = { clouds: { size: 1024, steps: 56, lightSteps: 3, volume: 96, seconds: 4 }, skySteps: 20, env: 24, stars: 1200, galaxy: 1024, ocean: null, grass: 0, particles: 0, reflections: 0 };
