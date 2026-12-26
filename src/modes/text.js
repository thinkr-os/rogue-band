import { hash } from '../core/rng.js';
export const money = (n) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
export const num = (n) => Math.round(n).toLocaleString('en-US');
export const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
export const cap = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;
export const listing = (a) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;
export function duration(sec) { const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60; return h ? `${plural(h, 'hour')}${m ? ` ${plural(m, 'minute')}` : ''}` : m ? plural(m, 'minute') : plural(Math.round(sec), 'second'); }
export function when(at, now = Date.now()) {
  const s = (now - at) / 1000; if (!(at > 0)) return 'never'; if (s < 90) return 'just now'; if (s < 5400) return `${plural(Math.round(s / 60), 'minute')} ago`; if (s < 72000) return `${plural(Math.round(s / 3600), 'hour')} ago`;
  const d = Math.round(s / 86400); return d <= 1 ? 'yesterday' : d < 14 ? `${d} days ago` : d < 60 ? `${Math.round(d / 7)} weeks ago` : d < 730 ? `${plural(Math.round(d / 30), 'month')} ago` : `${Math.round(d / 365)} years ago`;
}
/** Local calendar day, "2026-12-24". */
export function dayKey(at = Date.now()) { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export const dayNumber = (key) => { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
/** Stable pick, so a line does not change while the player looks at it. */
export const pickBy = (arr, seed) => arr[hash(String(seed)) % arr.length];
