/**
 * Raw input model shared by every transport.
 *
 * A device produces a Frame: `b` = button values 0..1, `a` = axis values, normally -1..1 (a hat switch rests outside that range).
 * A Source says where one control lives in a frame. It is plain JSON so a mapping can be stored in settings:
 *   {t:'b', i, inv?, th?}          button i (inv = the button rests pressed)
 *   {t:'x', i, rest, on}           axis i has moved more than half way from rest to on
 *   {t:'v', i, at:[...], tol}      axis i sits at one of these values (hat switches, multi-level axes)
 *   {t:'a', i, rest, max, idle?}   analog axis. Null rest/max are learned while playing
 *   {t:'ba', i, rest, max}         analog button (triggers)
 * `i` is an index for Gamepad API devices, a stable bit address such as 'r1:344:8' for HID devices and a KeyboardEvent.code for keyboards.
 *
 * @typedef {{b:Float32Array, a:Float32Array}} Frame
 * @typedef {{t:string, i?:number|string}} Source
 * @typedef {{v:1, name:string, profile:string, kind:'guitar'|'pad', autoStrum?:boolean, ownNav?:boolean, strumGuard?:boolean, savedAt?:number,
 *   controls:Object<string, Source[]>, nav?:Object<string, Source[]>, stick?:[Source, Source]|null}} DeviceMap
 */
export const FRETS = ['green', 'red', 'yellow', 'blue', 'orange'];
export const CONTROLS = [...FRETS, 'strumUp', 'strumDown', 'whammy', 'tilt', 'star', 'power', 'pause'];
export const CONTROL_LABELS = {
  green: 'Green', red: 'Red', yellow: 'Yellow', blue: 'Blue', orange: 'Orange', strumUp: 'Strum up', strumDown: 'Strum down',
  whammy: 'Whammy', tilt: 'Tilt', star: 'Star button', power: 'Power button', pause: 'Pause',
};
export const NAV_DIRS = ['up', 'down', 'left', 'right', 'confirm', 'back', 'alt1', 'alt2', 'alt3'];
export const NAV_OF_LANE = ['confirm', 'back', 'alt1', 'alt2', 'alt3'];

/** Browsers spread the 8 hat positions evenly over -1..1, so position n (0 = up, clockwise) is n/3.5 - 1. */
export const hatValue = (n) => (((n % 8) + 8) % 8) / 3.5 - 1;
/** Position 0..7, or -1 when the value is not on the hat grid (released). */
export const hatPos = (v) => { const p = (v + 1) * 3.5, n = Math.round(p); return n >= 0 && n <= 7 && Math.abs(p - n) < .2 ? n : -1; };
/** A direction also counts when the hat is on the neighbouring diagonal. */
export const hatSource = (i, n) => ({ t: 'v', i, at: [n, n - 1, n + 1].map(hatValue), tol: .1 });

const HYST = .15;
/** Resolve a stored source against the device's current layout. Returns null if the input does not exist on this device. */
export function compile(src, layout) {
  const btn = src.t === 'b' || src.t === 'ba', idx = btn ? layout.buttonIndex(src.i) : layout.axisIndex(src.i);
  return idx < 0 ? null : { ...src, idx };
}
export const compileAll = (list, layout) => (list || []).map(s => compile(s, layout)).filter(Boolean);

/** Is a compiled digital source pressed? `was` gives hysteresis. */
export function pressed(s, f, was) {
  switch (s.t) {
    case 'b': { const v = s.inv ? 1 - f.b[s.idx] : f.b[s.idx], th = s.th ?? .5; return v >= (was ? th - Math.min(HYST, th * .5) : th); }
    case 'x': return (f.a[s.idx] - s.rest) / (s.on - s.rest) >= (was ? .4 : .55);
    case 'v': { const v = f.a[s.idx]; for (let k = 0; k < s.at.length; k++) if (Math.abs(v - s.at[k]) <= s.tol) return true; return false; }
    case 'a': { const m = s.max ?? 1, r = s.rest ?? 0; return (f.a[s.idx] - r) / (m - r) >= (was ? .4 : .55); }
    case 'ba': return f.b[s.idx] >= (was ? .4 : .55);
  }
  return false;
}
export function anyPressed(list, f, was) { for (let k = 0; k < list.length; k++) if (pressed(list[k], f, was)) return true; return false; }
export const isAnalog = (s) => s.t === 'a' || s.t === 'ba';

/** Would these two sources react to the same physical input? */
export function overlaps(p, q, layout) {
  const pb = p.t === 'b' || p.t === 'ba', qb = q.t === 'b' || q.t === 'ba';
  if (pb === qb && p.i === q.i) {
    if (p.t === 'v' && q.t === 'v') return p.at.length === 1 || q.at.length === 1 ? p.at.some(a => q.at.some(b => Math.abs(a - b) < Math.max(p.tol, q.tol))) : Math.abs(p.at[0] - q.at[0]) < p.tol;
    if (p.t === 'x' && q.t === 'x') return Math.sign(p.on - p.rest) === Math.sign(q.on - q.rest) && Math.abs(p.on - q.on) < .25;
    const x = p.t === 'x' ? p : q.t === 'x' ? q : null, v = p.t === 'v' ? p : q.t === 'v' ? q : null;
    if (x && v) return v.at.some(a => Math.abs(a - x.on) < Math.max(v.tol, .1));
    return true;
  }
  const r = layout?.bitsOf?.(p.i), s = layout?.bitsOf?.(q.i);
  return !!r && !!s && r.region === s.region && r.bit < s.bit + s.size && s.bit < r.bit + r.size;
}

/** Human readable, for the wizard and diagnostics. */
export function describe(src, layout) {
  if (!src) return 'not mapped';
  const btn = src.t === 'b' || src.t === 'ba', idx = btn ? layout?.buttonIndex(src.i) : layout?.axisIndex(src.i);
  const name = layout && idx >= 0 ? (btn ? layout.buttonLabel(idx) : layout.axisLabel(idx)) : `${btn ? 'Button' : 'Axis'} ${src.i}`;
  if (src.t === 'x') return `${name} ${src.on > src.rest ? '+' : '-'}`;
  if (src.t === 'v') { const n = hatPos(src.at[0]); return src.at.length > 1 && n >= 0 ? `${name} ${['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'][n]}` : `${name} at ${src.at[0].toFixed(2)}`; }
  return name;
}
