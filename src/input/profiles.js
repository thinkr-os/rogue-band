/**
 * Known and likely controller layouts, used only to prefill a mapping. Button orders come from the public PlasticBand and Santroller documentation;
 * nothing is published for the Stage Tour guitar: its dongle was measured on the real thing (Dec 2026). It is an XInput guitar (1430:4748) or a Switch "Pro Controller" (3958:1900)
 * on the same USB port and can change from one to the other at any time, so both must work without a word from the player.
 */
import { hatSource, hatPos } from './sources.js';
const b = (...is) => is.map(i => ({ t: 'b', i }));
const frets = (g, r, y, bl, o) => ({ green: b(g), red: b(r), yellow: b(y), blue: b(bl), orange: b(o) });
const hatStrum = (i) => ({ strumUp: [hatSource(i, 0)], strumDown: [hatSource(i, 4)] });
const hatSide = (i) => ({ left: [hatSource(i, 6)], right: [hatSource(i, 2)] });
const axis = (i, rest = null, max = null, idle = null) => [{ t: 'a', i, rest, max, ...(idle != null ? { idle } : {}) }];
const any = (dev, ids) => ids.some(([v, p]) => dev.vid === v && (p == null || dev.pid === p));
/** Raw HID addresses: byte index (report id not counted) and bit. */
const bit = (byte, n, r = 1) => ({ t: 'b', i: `r${r}:${byte * 8 + n}:1` });
const u8 = (byte, r = 1) => `r${r}:${byte * 8}:8`, nib = (byte, r = 1) => `r${r}:${byte * 8}:4h`;

const GUITAR_NAME = /guitar|riff\s?master|crkd|gibson|les ?paul|kramer|stage ?tour|red ?octane|santroller|strat(ocaster)?|jaguar|harmonix/i;
const PAD_NAME = /dual ?(sense|shock)|xbox (wireless|one|series)|pro controller|wireless controller|joy-?con/i;
const STAGE_TOUR = [[0x3958, 0x1900]];
/** Virtual controllers that drivers leave plugged in for ever. They never send anything and must not pose as the guitar. beef:046d = 3Dconnexion. */
export const isGhostPad = (id) => /vendor:\s*beef\s+product:\s*046d/i.test(id || '');
/** A better name than the one the device gives itself ("Pro Controller"). */
export const knownName = (vid, pid) => STAGE_TOUR.some(([v, p]) => v === vid && p === pid) ? 'Stage Tour guitar' : null;
export const looksLikeGuitar = (name) => GUITAR_NAME.test(name || '');
export const looksLikePad = (name) => !GUITAR_NAME.test(name || '') && PAD_NAME.test(name || '');

/** Chrome reports the hat of non-standard devices on axis 9; other browsers use the last axis. Find it by its out-of-range rest value. */
function hatAxis(dev) { const a = dev.frame.a; for (let i = 0; i < a.length; i++) if (Math.abs(a[i]) > 1.01) return i; return dev.layout.na >= 10 ? 9 : -1; }
const psGuitar = (dev, over = {}) => { const h = hatAxis(dev); return h < 0 ? null : { controls: { ...frets(1, 2, 3, 0, 4), ...hatStrum(h), whammy: axis(2), star: b(8), pause: b(9), ...over }, nav: hatSide(h), stick: stick(dev, 0, 1) }; };
const stick = (dev, x, y) => dev.layout.na > Math.max(x, y) ? [{ t: 'a', i: x, rest: 0, max: 1 }, { t: 'a', i: y, rest: 0, max: 1 }] : null;
/** PS4/PS5 style Rock Band 4 guitars: whammy and tilt live in vendor bytes the Gamepad API never shows. */
const rb4 = (hat, whammy, tilt, mask) => () => ({
  controls: {
    ...Object.fromEntries(['green', 'red', 'yellow', 'blue', 'orange'].map((c, n) => [c, [bit(mask, n), bit(mask + 1, n)]])), ...hatStrum(nib(hat)),
    whammy: axis(u8(whammy), -1, 1), tilt: axis(u8(tilt), -1, 1), star: [bit(hat + 1, 4)], power: [bit(hat + 1, 7), bit(hat + 2, 1)], pause: [bit(hat + 1, 5)],
  }, nav: hatSide(nib(hat)), stick: [{ t: 'a', i: u8(0), rest: 0, max: 1 }, { t: 'a', i: u8(1), rest: 0, max: 1 }],
});
const RB4_IDS = [[0x0e6f, 0x024a], [0x0738, 0x8261], [0x0e6f, 0x0173], [0x3651, 0x1500], [0x3651, 0x5500]], RB5_IDS = [[0x0e6f, 0x0249], [0x3651, 0x1600], [0x3651, 0x5600]];

/** `ids` = exact match, `fits` = the shape allows it, `also` = extra score 0..1. */
export const PROFILES = [
  { id: 'rb4-hid', name: 'Riffmaster / CRKD / Rock Band 4 guitar (PS4 mode)', kind: 'guitar', transport: 'hid', ids: RB4_IDS, make: rb4(4, 43, 44, 45) },
  { id: 'rb5-hid', name: 'Riffmaster / CRKD guitar (PS5 mode)', kind: 'guitar', transport: 'hid', ids: RB5_IDS, make: rb4(7, 40, 41, 42) },
  { id: 'rb4-pad', name: 'Riffmaster / CRKD guitar', kind: 'guitar', transport: 'gamepad', ids: [...RB4_IDS, ...RB5_IDS], needsHid: true, make: (d) => psGuitar(d, { whammy: [], power: b(11, 13) }) },
  // Buttons follow the letters, not the places: green A, red B, yellow X, blue Y, orange L (confirmed by the player: with the PlayStation order green and red were swapped).
  // Whammy rests at 0 and is pushed to -1. No axis ever moved with the neck in this mode, so tilt is only listened for on the free stick axis.
  { id: 'stage-tour-switch', name: 'Stage Tour guitar (Switch mode)', kind: 'guitar', transport: 'gamepad', ids: STAGE_TOUR, make: (d) => psGuitar(d, { ...frets(2, 1, 3, 0, 4), whammy: axis(2, 0, -1), tilt: axis(5, 0), star: b(8, 5), power: b(11), pause: b(9) }) },
  { id: 'gh-ps3', name: 'Guitar Hero guitar (PlayStation 3)', kind: 'guitar', transport: 'gamepad', ids: [[0x12ba, 0x0100], [0x1430, 0x474c]], make: (d) => psGuitar(d, { ...frets(1, 2, 0, 3, 4), whammy: axis(2, 0, 1), star: b(8, 5) }) },
  {
    id: 'gh-ps3-hid', name: 'Guitar Hero guitar (PlayStation 3)', kind: 'guitar', transport: 'hid', ids: [[0x12ba, 0x0100], [0x1430, 0x474c]],
    make: () => ({ controls: { green: [bit(0, 1, 0)], red: [bit(0, 2, 0)], yellow: [bit(0, 0, 0)], blue: [bit(0, 3, 0)], orange: [bit(0, 4, 0)], ...hatStrum(nib(2, 0)), whammy: axis(u8(5, 0), 0, 1), tilt: axis('r0:152:16:384..640', 0, -1), star: [bit(1, 0, 0), bit(0, 5, 0)], pause: [bit(1, 1, 0)] }, nav: hatSide(nib(2, 0)) }),
  },
  { id: 'rb-ps3', name: 'Rock Band guitar (PlayStation 3 / Wii)', kind: 'guitar', transport: 'gamepad', ids: [[0x12ba, 0x0200], [0x1bad, 0x0004], [0x1bad, 0x3010]], make: (d) => psGuitar(d, { whammy: axis(2, -1, 1, 0), tilt: b(5) }) },
  {
    id: 'santroller-gh', name: 'Santroller guitar', kind: 'guitar', transport: 'gamepad', ids: [[0x1209, 0x2882], [0x1209, 0x2885]], fits: (d) => d.layout.nb < 12,
    make: (d) => { const h = hatAxis(d); return h < 0 ? null : { controls: { ...frets(0, 1, 2, 3, 4), ...hatStrum(h), whammy: axis(0, -1, 1), tilt: axis(3, 0, 1), star: b(6, 5), pause: b(7) }, nav: hatSide(h) }; },
  },
  {
    id: 'santroller-rb', name: 'Santroller guitar (Rock Band)', kind: 'guitar', transport: 'gamepad', ids: [[0x1209, 0x2882], [0x1209, 0x2885]], fits: (d) => d.layout.nb >= 12,
    make: (d) => { const h = hatAxis(d), f = frets(0, 1, 2, 3, 4); if (h < 0) return null; Object.keys(f).forEach((c, n) => f[c].push(...b(5 + n))); return { controls: { ...f, ...hatStrum(h), whammy: axis(0, -1, 1), tilt: axis(3, 0, 1), star: b(10), pause: b(11) }, nav: hatSide(h) }; },
  },
  {
    id: 'xinput-guitar', name: 'Xbox-style guitar', kind: 'guitar', transport: 'gamepad', fits: (d) => d.mapping === 'standard',
    also: (d) => d.frame.a[2] < -.9 ? .4 : 0,
    // Gamepad API flips Y axes, so "tilt up = positive" on the wire arrives as -1.
    make: () => ({ controls: { ...frets(0, 1, 3, 2, 4), strumUp: b(12), strumDown: b(13), whammy: axis(2), tilt: axis(3, 0, -1), star: b(8, 5), power: b(11), pause: b(9) }, nav: { left: b(14), right: b(15) }, stick: [{ t: 'a', i: 0, rest: 0, max: 1 }, { t: 'a', i: 1, rest: 0, max: 1 }] }),
  },
  { id: 'hid-guitar', name: 'Console-style USB guitar', kind: 'guitar', transport: 'gamepad', fits: (d) => d.mapping !== 'standard' && d.layout.nb >= 9 && hatAxis(d) >= 0, make: (d) => psGuitar(d) },
  {
    id: 'pad', name: 'Ordinary gamepad', kind: 'pad', transport: 'gamepad', fits: (d) => d.mapping === 'standard', also: (d) => d.frame.a[2] < -.9 ? -.4 : 0,
    make: () => ({
      autoStrum: true, ownNav: true, controls: { green: [{ t: 'b', i: 6, th: .3 }], red: b(4), yellow: b(5), blue: [{ t: 'b', i: 7, th: .3 }], orange: b(0), whammy: axis(3, 0, 1), star: b(3, 11), power: b(2), pause: b(9) },
      nav: { up: b(12), down: b(13), left: b(14), right: b(15), confirm: b(0), back: b(1), alt1: b(3), alt2: b(2), alt3: b(5) }, stick: [{ t: 'a', i: 0, rest: 0, max: 1 }, { t: 'a', i: 1, rest: 0, max: 1 }],
    }),
  },
];

/** All layouts that could describe this device, best first: [{id, name, kind, confidence 0..1, exact, needsHid, map}] */
export function guessProfiles(dev) {
  const out = [];
  for (const p of PROFILES) {
    if (p.transport !== dev.transport) continue;
    const exact = !!p.ids && any(dev, p.ids);
    if ((p.ids && !exact) || (p.fits && !p.fits(dev))) continue;
    let c = exact ? .95 : p.kind === 'pad' ? (looksLikePad(dev.name) ? .8 : .35) : .45 + (looksLikeGuitar(dev.name) ? .25 : looksLikePad(dev.name) ? -.3 : 0);
    c = Math.max(.05, Math.min(.98, c + (p.also?.(dev) || 0)));
    const m = p.make(dev); if (!m) continue;
    out.push({ id: p.id, name: p.name, kind: p.kind, exact, confidence: c, needsHid: !!p.needsHid, map: { v: 1, name: dev.name, profile: p.id, kind: p.kind, ...m } });
  }
  return out.sort((x, y) => y.confidence - x.confidence);
}

/** Menu directions for a map the wizard built: hat left/right next to a hat strum, d-pad buttons, and a free analog stick. */
export function deriveNav(map, dev) {
  const nav = { ...(map.nav || {}) }, up = map.controls.strumUp?.[0];
  if (up?.t === 'v' && hatPos(up.at[0]) === 0) Object.assign(nav, hatSide(up.i));
  else if (dev.mapping === 'standard' && !nav.left) Object.assign(nav, { left: b(14), right: b(15) });
  if (dev.transport === 'gamepad') {
    const used = new Set(Object.values(map.controls).flat().filter(s => s.t !== 'b' && s.t !== 'ba').map(s => s.i)), h = hatAxis(dev);
    if (h >= 0 && !used.has(h)) Object.assign(nav, { up: [hatSource(h, 0)], down: [hatSource(h, 4)], ...hatSide(h) });
    if (dev.mapping === 'standard' && up && up.i !== 12) Object.assign(nav, { up: b(12), down: b(13) });
    if (!map.stick && !used.has(0) && !used.has(1) && Math.abs(dev.frame.a[0]) < .3 && Math.abs(dev.frame.a[1]) < .3) map.stick = stick(dev, 0, 1);
  }
  // A control the player assigned always beats a derived one.
  const taken = Object.values(map.controls).flat();
  for (const d in nav) { nav[d] = nav[d].filter(s => !taken.some(t => t.t === s.t && t.i === s.i && (t.t !== 'v' || t.at[0] === s.at[0]))); if (!nav[d].length) delete nav[d]; }
  if (Object.keys(nav).length) map.nav = nav;
  return map;
}
