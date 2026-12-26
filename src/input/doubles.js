/**
 * Finds one physical controller arriving twice: Steam Input's virtual Xbox pad next to the real guitar, a guitar open on both WebHID and the Gamepad API,
 * or Steam's desktop layout typing keys. Two devices that keep pressing the same thing within a few ms are the same guitar.
 */
export class DoubleWatch {
  constructor({ window = 30, need = 4 } = {}) { this.window = window; this.need = need; this.recent = []; this.pairs = new Map(); }
  /** Returns {a, b, keys} the moment a pair is proven, else null. `control` is ignored between keyboard and pads (Steam maps A to Enter). */
  press(dev, control, t) {
    const key = dev.transport === 'keyboard'; let found = null;
    this.recent = this.recent.filter(r => { if (t - r.t < this.window) return true; if (!r.matched) this.#alone(r.dev); return false; });
    const mate = this.recent.find(r => r.dev !== dev && !r.matched && ((r.dev.transport === 'keyboard') !== key || r.control === control));
    if (mate) {
      mate.matched = true; const id = [dev.key, mate.dev.key].sort().join('|'), p = this.pairs.get(id) || { hits: 0, misses: 0, told: false }; p.hits++; this.pairs.set(id, p);
      if (!p.told && p.hits >= this.need && p.hits > p.misses * 3) { p.told = true; found = { a: mate.dev, b: dev, keys: key || mate.dev.transport === 'keyboard' }; }
    } else this.recent.push({ dev, control, t, matched: false });
    return found;
  }
  /** A press nobody echoed counts against the suspicion. */
  #alone(dev) { for (const [id, p] of this.pairs) if (!p.told && id.split('|').includes(dev.key) && ++p.misses > 6) this.pairs.delete(id); }
  forget(key) { for (const id of this.pairs.keys()) if (id.split('|').includes(key)) this.pairs.delete(id); }
}
export const WARNINGS = {
  'steam-virtual': ['Steam Input is in the way', 'Steam is replacing your guitar with a virtual Xbox pad, which can hide the whammy and tilt. Quit Steam, or turn off Steam Input for your controller (Steam > Settings > Controller).'],
  'steam-doubled': ['Your guitar shows up twice', 'Another program (usually Steam Input) is copying the guitar to a virtual pad. I am listening to one of them only. Quitting Steam gives the cleanest timing.'],
  'steam-desktop': ['Your guitar is typing', 'Something turns guitar buttons into key presses (usually the Steam desktop layout). Key presses from it are ignored for now; quit Steam to stop it.'],
  'sticky-keys': ['Shift and Sticky Keys', 'Pressing Shift five times opens the Windows Sticky Keys prompt. Strum with the arrow keys, or turn the shortcut off in Windows accessibility settings.'],
  'hid-busy': ['Another program holds the guitar', 'The guitar could not be opened. Close Steam and other controller tools, then try again.'],
  'hid-silent': ['The guitar is connected but silent', 'No data is arriving. Switch the guitar on, press any fret, or unplug the dongle and plug it back in.'],
  'needs-hid': ['Whammy and tilt need Direct USB', 'On this guitar the browser only passes on the frets and strum. Allow Direct USB mode to use whammy and tilt.'],
};
