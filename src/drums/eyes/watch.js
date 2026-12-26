/**
 * What the picture itself says about the camera: covered, dark, frozen, a placeholder card, nobody there. Pure numbers in, plain words out (testable in Node).
 */
import { here, MAC_ACCESS } from '../../core/machine.js';
/** Every state the UI can be handed: what is wrong and what to do about it, in the player's words. `on` is the only one in which everything works. */
export const STATES = {
  off: '', asking: 'Your browser is asking for the camera. Choose "Allow".',
  denied: 'The camera is blocked. Click the icon left of the page address, allow the camera, then try again.',
  blocked: here(`macOS is keeping the camera from the browser. ${MAC_ACCESS('Camera')}`, 'Windows is keeping the camera from the browser. Open Windows Settings, Privacy & security, Camera, and turn on access for apps.'),
  nocamera: 'No camera found. Plug one in, or start Camo on the PC and on your phone.',
  busy: 'Another program is using the camera. Close it (Teams, Zoom, OBS, the Camera app) and it will start by itself.',
  failed: 'The camera did not start. Unplug it and plug it in again.',
  starting: 'Starting the camera…', lost: 'The camera went away. Plug it back in, it will carry on by itself.',
  asleep: 'The camera has stopped sending pictures. Wake your phone and keep its camera app open.',
  placeholder: 'No phone connected yet. Open Camo on your phone, then connect it by cable or Wi-Fi.',
  frozen: 'The picture is frozen. Close and reopen the camera app.',
  covered: 'The camera sees nothing. Is something over the lens?',
  dark: 'Too dark to see you. Turn a light on, best in front of you.',
  nobody: 'Nobody in the picture. Step back until all of you is in it, feet too, about 2 to 3 metres away.',
  looking: 'Looking for you…', on: '',
};
/** Things worth fixing while everything still works. */
export const TIPS = {
  follow: 'The camera is following you by itself. Switch off tracking and gestures in the OBSBOT Center app.',
  moving: 'The camera is moving. Stand it somewhere steady, and switch off automatic framing in its app.',
  crowd: 'More than one person in the picture. I follow the one who was here first; it works best alone.',
  dim: 'It works, but more light would make your strokes sharper.', slow: 'The camera has slowed down, usually because it is dark. More light brings it back to full speed.',
  near: 'You are very close. A step back would bring your feet into the picture.', far: 'You are far away. Come a little closer.', feet: 'I cannot see your feet. Tilt the camera down or step back.', edge: 'Move towards the middle of the picture.',
};
/** Programs that pose as a camera. "OBSBOT" is a real one. */
const STUDIO = /\bobs\b|virtual|snap camera|manycam|xsplit|\bndi\b/i, PHONE = /camo\b|droidcam|epoccam|iriun|ivcam|phone/i;
export const isVirtual = (label) => STUDIO.test(label || '') || PHONE.test(label || '');
/** A webcam with a motor and its own person tracking (OBSBOT Tiny and friends), not the virtual camera of its app. */
export const isObsbot = (label) => /obsbot/i.test(label || '');
/** "Logitech BRIO (046d:085e)" and "2- Logitech BRIO" are the same camera in another socket. */
export const plain = (label, keep = false) => { const p = (label || '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').replace(/^\d+-\s*/, '').trim(); return keep ? p : p.toLowerCase(); };
/** Best camera first: the remembered one (want = its label), then real webcams, then phones that pose as one, then studio programs, then face-unlock cameras. */
export function rank(cams, want = '') {
  const w = plain(want), score = (c) => { const p = plain(c.label); let s = 0; if (want && c.label === want) s += 1000; else if (w && p === w) s += 900; else if (w && p && (p.includes(w) || w.includes(p))) s += 500; if (PHONE.test(p)) s -= 20; if (/\bir\b|infrared|depth|hello/i.test(p)) s -= 200; if (STUDIO.test(p)) s -= 40; if (/integrated|built-?in|front/i.test(p)) s -= 5; return s; };
  return cams.map((c, i) => ({ c, i, s: score(c) })).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.c);
}
/** Looks at a coarse grid of brightness (0..255) of every picture. */
export class Watch {
  constructor() { this.last = null; this.mean = 128; this.spread = 50; this.change = 8; this.still = 0; this.same = 0; this.t = -1; this.fps = 0; this.gap = 33; this.moved = 0; }
  /** grid: Uint8Array or Float32Array of samples. ok: a player is tracked. t in ms */
  see(grid, t) {
    const n = grid.length; let m = 0, q = 0, d = 0; for (let i = 0; i < n; i++) { const v = grid[i]; m += v; q += v * v; if (this.last) d += Math.abs(v - this.last[i]); } m /= n; this.mean = m; this.spread = Math.sqrt(Math.max(0, q / n - m * m)); const dt = this.t < 0 ? 33 : t - this.t; this.t = t;
    if (this.last) { this.change = d / n; this.same = d === 0 ? this.same + dt : 0; this.still = this.change < .35 ? this.still + dt : 0; } else this.last = new grid.constructor(n); this.last.set(grid); if (dt > 0 && dt < 1000) { this.gap += (dt - this.gap) * .05; this.fps = 1000 / this.gap; }
  }
  /** Did the camera itself move between the last two pictures (move.js)? moved = seconds of it lately, forgotten over ten seconds. One knock against the table is no reason to complain. */
  sway(moving, dt) { const s = Math.min(.2, Math.max(0, dt) / 1000); this.moved = this.moved * Math.exp(-s / 10) + (moving ? s : 0); }
  /** → a state id. gone: ms since a player was last tracked. label: the camera's name. */
  verdict({ gone, seenEver, label }) {
    if (gone < 700) return 'on';
    if (this.mean < 26 && this.spread < 5 || this.spread < 1.6) return 'covered';
    if (this.still > 900 || this.same > 400) return isVirtual(label) ? 'placeholder' : 'frozen';
    if (this.mean < 30) return 'dark';
    if (gone > 2500 && /camo/i.test(label || '') && !seenEver && this.change < 1.2) return 'placeholder';
    return gone > 1500 || seenEver ? 'nobody' : 'looking';
  }
}
/** Advice from a tracked frame. kp in picture heights, seen = running confidence of hands, knees, feet, aspect = w / h. */
export function tips({ kp, aspect, seen, watch, others = 0, full = 30, label = '' }) {
  const out = []; if (watch.moved > .6) out.push(isObsbot(label) ? 'follow' : 'moving'); if (others > 0) out.push('crowd'); if (watch.fps && watch.fps < Math.min(22, full * .75) && watch.mean < 90) out.push('slow'); else if (watch.mean < 48) out.push('dim');
  const sh = Math.hypot(kp[3] - kp[6], kp[4] - kp[7]), cx = (kp[3] + kp[6]) / 2; if (sh > .42) out.push('near'); else if (sh < .085) out.push('far'); if (cx < aspect * .2 || cx > aspect * .8) out.push('edge'); if (seen && !seen.feet && sh <= .42) out.push('feet'); return out;
}
