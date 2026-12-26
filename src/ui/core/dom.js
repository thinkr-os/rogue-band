const SVG = 'http://www.w3.org/2000/svg';
/**
 * h('div.card#id', {props}, ...children). Strings become text nodes, never markup, so song titles are always safe.
 * Props: `class`, `style` (string or object, --vars allowed), `html` (trusted SVG/markup from this codebase only), on<event>, anything else is an attribute.
 */
export function h(spec, props, ...kids) {
  if (props instanceof Node || Array.isArray(props) || typeof props !== 'object') { kids.unshift(props); props = null; }
  const tag = /^[a-z][a-z0-9]*/i.exec(spec)?.[0] || '', el = document.createElement(tag || 'div');
  for (const p of spec.slice(tag.length).match(/[.#][^.#]+/g) || []) p[0] === '.' ? el.classList.add(p.slice(1)) : el.id = p.slice(1);
  for (const k in props || {}) set(el, k, props[k]);
  add(el, kids); return el;
}
function set(el, k, v) {
  if (v === undefined || v === null || v === false) return;
  if (k === 'class') { for (const c of String(v).split(/\s+/)) if (c) el.classList.add(c); }
  else if (k === 'style' && typeof v === 'object') for (const s in v) s.startsWith('--') ? el.style.setProperty(s, v[s]) : el.style[s] = v[s];
  else if (k === 'html') el.innerHTML = v;
  else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
  else el.setAttribute(k, v === true ? '' : v);
}
function add(el, kids) { for (const c of kids) { if (c === null || c === undefined || c === false) continue; if (Array.isArray(c)) add(el, c); else el.append(c); } }
export const svg = (markup, cls = '') => { const t = document.createElement('div'); t.innerHTML = markup.trim(); const s = t.firstElementChild; if (cls) s.setAttribute('class', ((s.getAttribute('class') || '') + ' ' + cls).trim()); return s; };
export const svgEl = (tag, attrs) => { const e = document.createElementNS(SVG, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
/** Write text only when it changed. Safe to call every frame. */
export const text = (el, s) => { s = String(s ?? ''); if (el._t !== s) { el._t = s; el.textContent = s; } };
export const toggle = (el, cls, on) => { const k = '_c_' + cls; on = !!on; if (el[k] !== on) { el[k] = on; el.classList.toggle(cls, on); } };
export const css = (el, prop, v) => { const k = '_s_' + prop; if (el[k] !== v) { el[k] = v; prop.startsWith('--') ? el.style.setProperty(prop, v) : el.style[prop] = v; } };
export const clear = (el) => { el.textContent = ''; el._t = undefined; return el; };
export const fill = (el, ...kids) => { clear(el); add(el, kids); return el; };
/** Restart a CSS animation class without forcing layout more than once. */
export function replay(el, cls) { const a = el.getAnimations?.({ subtree: false }).filter(x => x.animationName); if (el.classList.contains(cls)) { for (const x of a || []) { x.cancel(); x.play(); } if (a?.length) return; el.classList.remove(cls); void el.offsetWidth; } el.classList.add(cls); }
/** Scroll `box` so that `el` is visible with some context around it. */
export function reveal(box, el, { margin = .22, smooth = true } = {}) {
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect(), pad = Math.min(b.height * margin, Math.max(0, (b.height - r.height) / 2));
  let d = 0; if (r.top < b.top + pad) d = r.top - b.top - pad; else if (r.bottom > b.bottom - pad) d = r.bottom - b.bottom + pad;
  if (Math.abs(d) > 1) box.scrollTo({ top: box.scrollTop + d, behavior: smooth ? 'smooth' : 'auto' });
}
