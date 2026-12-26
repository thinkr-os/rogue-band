import { NAME } from '../core/brand.js';
import { describe, CONTROLS } from './sources.js';
import { describeCollections } from './hid.js';
/** Ring of raw changes, cheap enough to leave on. It is what makes an odd guitar debuggable from a pasted text. */
export class RawLog {
  constructor(n = 240) { this.n = n; this.rows = []; this.prev = new WeakMap(); }
  frame(dev, t) {
    const f = dev.frame, { nb, na } = dev.layout; let p = this.prev.get(dev); if (!p || p.b.length < nb || p.a.length < na) { this.prev.set(dev, { b: f.b.slice(), a: f.a.slice(), quiet: new Map() }); return; }
    for (let i = 0; i < nb; i++) if (f.b[i] !== p.b[i]) { if ((f.b[i] >= .5) !== (p.b[i] >= .5)) this.#add(p, 'b' + i, t, `${dev.key} b${dev.layout.buttonId(i)} ${p.b[i] ? 'up' : 'down'}`); p.b[i] = f.b[i]; }
    for (let i = 0; i < na; i++) if (Math.abs(f.a[i] - p.a[i]) > .12) { this.#add(p, 'a' + i, t, `${dev.key} a${dev.layout.axisId(i)} ${p.a[i].toFixed(2)} > ${f.a[i].toFixed(2)}`); p.a[i] = f.a[i]; }
  }
  /** One chattering input must not push everything else out of the log. */
  #add(p, id, t, text) { const q = p.quiet.get(id) || { from: t, n: 0 }; if (t - q.from > 1000) { q.from = t; q.n = 0; } p.quiet.set(id, q); if (++q.n > 30) return; this.add(t, text); }
  add(t, text) { this.rows.push(`${t.toFixed(1).padStart(10)}  ${text}`); if (this.rows.length > this.n) this.rows.splice(0, this.rows.length - this.n); }
}
const num = (v) => (v >= 0 ? ' ' : '') + v.toFixed(3);
export function diagnostics(m) {
  const L = [], now = performance.now(), nav = m.env.navigator || {}, tk = m.ticker?.report(), g = m.pads.stats;
  L.push(`${NAME} input report`, `browser: ${nav.userAgent || '?'}`, `gamepad API: ${m.pads.blocked ? 'BLOCKED' : nav.getGamepads ? 'yes' : 'no'}   WebHID: ${m.hid.supported ? 'yes' : 'no'}`);
  if (tk) L.push(`polling: ${tk.hz.toFixed(0)} Hz, ${tk.avgUs.toFixed(0)} us each, ${tk.cpuPercent.toFixed(2)} % of a core`);
  L.push(`gamepad changes: ${g.changes}, without a usable timestamp: ${g.stale}, age when seen: avg ${(g.lagSum / Math.max(1, g.changes)).toFixed(1)} ms, max ${g.lagMax.toFixed(1)} ms`);
  for (const w of m.warnings) L.push(`WARNING ${w.id}: ${w.title}`);
  for (const d of m.allDevices()) {
    const f = d.frame, l = d.layout; L.push('', `== ${d.key}  "${d.name}"  ${d.transport}${d.connected ? '' : '  DISCONNECTED'}${d.asleep ? '  ASLEEP' : ''}${d.shadowOf ? `  copy of ${d.shadowOf}` : ''}`);
    if (d.transport === 'keyboard') { L.push(`most keys down at once: ${m.keys.most}`); continue; }
    L.push(`id: ${d.padId || d.name}   vendor ${d.vid.toString(16).padStart(4, '0')} product ${d.pid.toString(16).padStart(4, '0')}${d.mapping != null ? `   mapping "${d.mapping}"` : ''}   player ${d.player}   ${(d.rate || 0).toFixed(0)} changes/s`);
    const bs = [], as = []; for (let i = 0; i < l.nb; i++) if (!l.isRaw('b', i) || f.b[i]) bs.push(`${l.buttonId(i)}=${+f.b[i].toFixed(2)}`); for (let i = 0; i < l.na; i++) if (!l.isRaw('a', i)) as.push(`${l.axisId(i)}(${l.axisLabel(i)})=${num(f.a[i])}`);
    L.push('buttons: ' + bs.slice(0, 80).join(' '), 'axes: ' + as.join(' '));
    if (d.group) { L.push(`reports: ${d.group.reports}, period ${d.group.clock.period.toFixed(2)} ms, last ${d.group.lastReport ? (now - d.group.lastReport).toFixed(0) + ' ms ago' : 'never'}`, ...l.hex(), ...describeCollections(d.group.devices), ...(d.group.openErrors || [])); }
    L.push(`layout: ${d.map ? (d.mapped ? 'mapped by player' : `guessed ${d.guess?.id} (${(d.guess?.confidence ?? 0).toFixed(2)})`) : 'none'}`);
    if (d.map) for (const c of CONTROLS) if (d.map.controls[c]?.length) L.push(`  ${c.padEnd(10)} ${d.map.controls[c].map(s => `${describe(s, l)} ${JSON.stringify(s)}`).join(' | ')}`);
    L.push(`strum bounces dropped: ${d.runtime.gate.bounces}`);
  }
  L.push('', 'recent raw changes (ms):', ...m.log.rows.slice(-160)); return L.join('\n');
}
