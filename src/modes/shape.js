/**
 * Validators that turn arbitrary JSON into a well-formed value. A damaged or hand-edited save loses only the damaged field:
 * each validator returns either the cleaned value or its default, and counts what it had to repair.
 */
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
let repairs = 0;
const fix = (v, d) => { if (v !== undefined) repairs++; return typeof d === 'function' ? d() : d; };

export const num = (def = 0, lo = -Infinity, hi = Infinity) => (v) => typeof v === 'number' && Number.isFinite(v) ? (v < lo || v > hi ? (repairs++, Math.min(hi, Math.max(lo, v))) : v) : fix(v, def);
export const int = (def = 0, lo = 0, hi = Number.MAX_SAFE_INTEGER) => { const n = num(def, lo, hi); return (v) => Math.floor(n(v)); };
export const str = (def = '', max = 400) => (v) => typeof v === 'string' ? v.slice(0, max) : fix(v, def);
export const bool = (def = false) => (v) => typeof v === 'boolean' ? v : fix(v, def);
export const oneOf = (list, def = list[0]) => (v) => list.includes(v) ? v : fix(v, def);
/** null when missing, or when a required part of it is broken. */
export const maybe = (shape) => (v) => v === null || v === undefined ? null : shape.valid && !shape.valid(v) ? fix(v, null) : shape(v);
/** Marks a required field: if it is broken the enclosing list or map entry is dropped. */
export const need = (shape, ok = (x) => x !== '' && x !== null) => { const f = (v) => shape(v); f.need = (v, out) => v !== undefined && ok(out); return f; };
export const obj = (fields, { keep = false } = {}) => {
  const f = (v) => {
    const src = isObj(v) ? v : fix(v, () => ({})), out = keep ? { ...src } : {};
    for (const k in fields) out[k] = fields[k](src[k]);
    return out;
  };
  f.valid = (v) => isObj(v) && Object.entries(fields).every(([k, s]) => !s.need || s.need(v[k], s(v[k])));
  return f;
};
const good = (shape, v) => v !== undefined && v !== null && (!shape.valid || shape.valid(v));
export const list = (shape, max = Infinity) => (v) => {
  if (!Array.isArray(v)) return fix(v, () => []);
  const out = []; for (const x of v) { if (!good(shape, x)) { repairs++; continue; } out.push(shape(x)); if (out.length >= max) break; }
  return out;
};
export const strings = (max = Infinity) => (v) => Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string' && x || (repairs++, false)))].slice(0, max) : fix(v, () => []);
export const map = (shape) => (v) => {
  if (!isObj(v)) return fix(v, () => ({}));
  const out = {}; for (const k of Object.keys(v)) { if (BAD_KEYS.has(k) || !good(shape, v[k])) { repairs++; continue; } out[k] = shape(v[k]); }
  return out;
};
/** Plain JSON whose structure its owner validates on use. */
export const json = (def = null) => (v) => { if (v === undefined) return def; try { return JSON.parse(JSON.stringify(v)); } catch { return fix(v, def); } };

/** Run a shape and report how many fields had to be repaired. */
export function clean(shape, v) { repairs = 0; const value = shape(v); return { value, repairs }; }
