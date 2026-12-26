import { Mix, ad, boom, cab, chord5, coins, curve, cymbal, deadNote, drive, gain, guitar, iron, lp, midi, modal, osc, pluck, rattle, rustle, smooth, sweep, thump, white, wood } from './parts.js';
import { pink } from './kit.js';
/** Menus are paper, ink, tape and wood. Same shape as PLAY. */
export const MENUFX = {
  move: [8, -30, (r) => { const m = new Mix(.09); m.add(rustle(.07, r, () => r.range(2400, 3600), t => ad(t, .002, .009), .3), 0, 1); m.add(wood(.06, r, r.range(780, 960), .006), .002, .5); return m; }],
  hover: [6, -36, (r) => { const m = new Mix(.05); m.add(rustle(.05, r, () => r.range(3200, 4600), t => ad(t, .002, .006), .3)); return m; }],
  // rubber stamp on a poster
  confirm: [4, -19, (r, i) => { const m = new Mix(.4); m.add(thump(.2, 230, 95, .012, .03), 0, .7); m.add(gain(lp(white(.12, r), 2400), t => ad(t, .0006, .011)), 0, .8); m.add(wood(.2, r, r.range(300, 360), .018), 0, .6); m.add(cab(drive(pluck(.38, midi(52 + [0, 3, 5, -2][i]), r, { t60: .5, bright: .7 }), 6)), .004, .35); return m.room({ time: .4, mix: .16 }); }],
  back: [4, -23, (r) => { const m = new Mix(.3); m.add(rustle(.2, r, t => 3400 - 9000 * t, t => smooth(t, 0, .03) * (1 - smooth(t, .05, .18))), 0, 1.1); m.add(wood(.1, r, 420, .012), .07, .5); return m; }],
  error: [3, -20, (r) => { const m = new Mix(.4); m.add(deadNote(.2, r, 78, { amt: 6 }), 0, 1); m.add(deadNote(.2, r, 73, { amt: 6 }), .12, 1); return m; }],
  // poster slapped on a wall
  slam: [4, -12, (r) => { const m = new Mix(1); m.add(thump(.6, 200, 68, .02, .085), 0, .6); m.add(gain(lp(white(.3, r), 3200), t => ad(t, .0004, .022)), 0, 1.5); m.add(wood(.4, r, 250, .035), 0, 1.1); m.add(rustle(.35, r, () => 2300, t => ad(t, .02, .07)), .02, .5); return m.room({ time: .9, damp: .5, mix: .3 }); }],
  start: [2, -12, (r, i) => { const m = new Mix(2.4); m.stereo(guitar(2.2, r, chord5([28, 31][i] + 12), { t60: 3.5, amt: 14 }), 0, .9); m.add(thump(.9, 170, 50, .04, .2), 0, .6); m.add(gain(lp(white(.3, r), 3600), t => ad(t, .0004, .025)), 0, .9); m.add(cymbal(2.2, r, { decay: 1.1 }), 0, .5); return m.room({ time: 1.3, mix: .25 }).end(.0004, .5); }],
  // tape off a reel, poster torn down
  tear: [3, -20, (r) => { const m = new Mix(.6); const n = pink(.5, r); let g = 1; for (let i = 0; i < n.length; i++) { if (r() < .02) g = r.range(.15, 1.4); n[i] *= g; } m.add(gain(sweep(n, 'bp', t => 1500 + 5200 * t, .8), t => smooth(t, 0, .02) * (1 - smooth(t, .36, .48))), 0, 2); return m; }],
  page: [4, -26, (r) => { const m = new Mix(.4); m.add(rustle(.34, r, t => 1300 + 3600 * smooth(t, 0, .2), t => smooth(t, 0, .09) * (1 - smooth(t, .14, .32))), 0, 1.4); return m; }],
  type: [8, -31, (r) => { const m = new Mix(.05); m.add(wood(.05, r, r.range(1900, 2600), .004)); return m; }],
  toggle: [3, -27, (r) => { const m = new Mix(.09); m.add(wood(.05, r, 1250, .005), 0, .8); m.add(iron(.07, r, 2100, .006, .5), .018, .6); return m; }],
  slider: [6, -35, (r) => { const m = new Mix(.03); m.add(wood(.03, r, r.range(1500, 1900), .003)); return m; }],
  cash: [4, -16, (r) => { const m = new Mix(1.5); m.add(wood(.2, r, 330, .02), 0, .9); m.add(iron(.2, r, 900, .015, .6), .03, .6); m.add(rustle(.1, r, () => 1900, t => ad(t, .02, .03)), .04, .7); m.add(modal(1.2, [[2489, .5, .34], [4186 * 1.19, .35, .24], [6644, .25, .15], [2503, .3, .3]], r), .13, .7); m.stereo(coins(1, r, 9, .3), .17, .5); return m.room({ time: .5, mix: .15 }); }],
  buy: [2, -15, (r) => { const m = new Mix(1.4); m.stereo(coins(.9, r, 7, .2), 0, .6); m.add(boom(.2, 210, 85, .012, .04), .26, 1); m.add(gain(lp(white(.12, r), 2600), t => ad(t, .0006, .012)), .26, .9); m.add(wood(.3, r, 340, .02), .26, .7); m.add(modal(1, [[2489, .4, .25], [4980, .3, .17]], r), .28, .4); return m.room({ time: .6, mix: .18 }); }],
  // padlock, then a chord with teeth
  unlock: [2, -14, (r, i) => { const m = new Mix(2.6); m.add(iron(.4, r, 520, .03, .6), 0, .8).add(iron(.4, r, 710, .035, .6), .09, .9); m.add(wood(.2, r, 280, .02), .09, .7); for (let k = 0; k < 6; k++) m.add(iron(.2, r, r.range(1900, 3100), .014, .3), .16 + k * .03, .4, r.range(-.6, .6)); m.stereo(guitar(2.2, r, [40 + i, 47 + i, 52 + i, 55 + i], { t60: 3, amt: 10, strum: .03 }), .36, .8); m.add(rattle(1, r, { swell: .1 }), .5, .5); return m.room({ time: 1.3, mix: .28 }).end(.0005, .5); }],
  equip: [3, -20, (r) => { const m = new Mix(.6); m.add(rustle(.18, r, () => 1300, t => ad(t, .03, .04)), 0, 1); m.add(iron(.3, r, 1150, .025, .5), .1, .6); m.add(iron(.3, r, 1480, .022, .5), .15, .5); return m.room({ time: .4, mix: .15 }); }],
  notify: [2, -22, (r) => { const m = new Mix(.8); [64, 70].forEach((n, k) => m.add(pluck(.7, midi(n), r, { t60: .8, bright: .6 }), k * .09, .8, k * .4 - .2)); return m.room({ time: .7, mix: .3 }); }],
  // gavel and a lamp going out, for bad news on the map
  heat: [2, -17, (r) => { const m = new Mix(1.6); m.add(sweep(osc(1.4, t => 420 + 260 * smooth(t, 0, .5) - 240 * smooth(t, .6, 1.3), { amp: t => smooth(t, 0, .15) * (1 - smooth(t, .8, 1.4)) }), 'lp', () => 1500, 2), 0, .4); m.add(thump(.5, 130, 56, .03, .11), 0, .5); return m.room({ time: 1.6, damp: .5, mix: .4 }); }],
  boss: [2, -11, (r) => { const m = new Mix(3.4); for (const at of [0, .5]) { m.add(thump(1.2, 140, 46, .05, .28, 4), at, .7); m.add(iron(2, r, 92, .5, .6), at, .5); } for (const d of [0, 1, 7, 12]) m.add(sweep(osc(2.8, midi(28 + d), { amp: t => ad(t, .03, 1) }), 'lp', t => 2400 * Math.exp(-t * 1.6) + 120, 1.6), .5, .3, (d - 5) / 9); return m.room({ time: 2.2, damp: .45, mix: .35 }).end(.001, .6); }],
};
