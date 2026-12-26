import { HidLayout } from './hid-layout.js';
import { ReportClock } from './ticker.js';
/** WebHID side: for guitars the Gamepad API hides or mangles. One physical controller may show up as several HIDDevice objects; they are merged into one group. */
const h4 = (n) => (n || 0).toString(16).padStart(4, '0');
export const hidKey = (vid, pid) => `hid:${h4(vid)}:${h4(pid)}`;
const GAMEISH = [{ usagePage: 1, usage: 5 }, { usagePage: 1, usage: 4 }, { usagePage: 1, usage: 8 }];
/** Makers of known plastic guitars, whatever usage their descriptors claim. */
const MAKERS = [0x12ba, 0x1430, 0x1bad, 0x0e6f, 0x3651, 0x1209, 0x0738, 0x057e, 0x0f0d, 0x20d6, 0x2563, 0x0079, 0x045e, 0x054c].map(vendorId => ({ vendorId }));
const rank = (d) => { const c = d.collections || []; return c.some(x => x.usagePage === 1 && (x.usage === 5 || x.usage === 4)) ? 0 : c.some(x => x.usagePage === 1 && x.usage === 8) ? 1 : c.some(x => x.usagePage >= 0xff00) ? 2 : 3; };
const shape = (d) => (d.collections || []).map(c => `${c.usagePage}:${c.usage}:${(c.inputReports || []).map(r => r.reportId).join()}`).join('|');
const boring = (d) => (d.collections || []).length > 0 && d.collections.every(c => c.usagePage === 1 && (c.usage === 2 || c.usage === 6));

export class HidHub {
  /** cb: {attach(group) → device, change(device, time), lost(device, time), busy(reason)}, lastIdle() → ms */
  constructor(hid, cb, lastIdle, clock = () => performance.now()) { this.now = clock; this.hid = hid; this.cb = cb; this.lastIdle = lastIdle; this.groups = new Map(); this.offs = []; this.errors = []; }
  get supported() { return !!this.hid?.getDevices; }
  get count() { let n = 0; for (const g of this.groups.values()) if (g.open) n++; return n; }
  async start() {
    if (!this.supported || this.offs.length) return;
    const c = (e) => this.#connect([e.device]), d = (e) => this.#gone(e.device);
    this.hid.addEventListener('connect', c); this.hid.addEventListener('disconnect', d); this.offs.push(() => { this.hid.removeEventListener('connect', c); this.hid.removeEventListener('disconnect', d); });
    await this.refresh();
  }
  stop() { for (const f of this.offs.splice(0)) f(); for (const g of this.groups.values()) this.#close(g); this.groups.clear(); }
  /** Reopen everything the player allowed before. */
  async refresh() { if (!this.supported) return; let l = []; try { l = await this.hid.getDevices(); } catch (e) { this.errors.push(String(e)); } await this.#connect(l); }
  /**
   * Show the browser's device picker (needs a click). all = every HID device instead of likely controllers; ids = [{vendorId, productId}] to re-allow one device.
   * Resolves to the opened groups' device keys, [] if the player closed the picker.
   */
  async request({ all = false, ids = null } = {}) {
    if (!this.supported) throw new Error('This browser has no WebHID. Use Chrome or Edge.');
    const l = await this.hid.requestDevice({ filters: ids || (all ? [] : [...GAMEISH, ...MAKERS]) });
    return this.#connect(l || []);
  }
  async #connect(list) {
    const byKey = new Map(), keys = [];
    for (const d of list) { if (boring(d)) continue; const base = hidKey(d.vendorId, d.productId), all = new Set([...this.groups.values(), ...byKey.values()].filter(x => x.base === base));
      // Interfaces of one controller differ from each other; a second identical interface is a second guitar.
      let g = [...all].find(x => x.devices.includes(d)) || [...all].find(x => !x.devices.some(o => shape(o) === shape(d)));
      if (!g) { let key = base; for (let n = 2; [...all].some(x => x.key === key); n++) key = `${base}#${n}`; g = { base, key, devices: [], open: false, vid: d.vendorId, pid: d.productId, name: d.productName || 'USB controller' }; }
      byKey.set(g.key, g); if (!g.devices.includes(d)) g.devices.push(d);
    }
    for (const g of byKey.values()) { this.groups.set(g.key, g); if (await this.#open(g)) keys.push(g.key); }
    return keys;
  }
  async #open(g) {
    g.devices.sort((a, b) => rank(a) - rank(b)); let any = false; g.openErrors = [];
    for (const d of g.devices) { if (d.opened && g.bound?.has(d)) { any = true; continue; } try { if (!d.opened) await d.open(); any = true; } catch (e) { g.openErrors.push(`${d.productName}: ${e.message || e}`); } }
    if (!any) { this.cb.busy?.(g); return false; }
    if (g.open) { this.#describe(g); this.#bind(g); return true; }
    g.layout = new HidLayout(); g.prefixes = new Map(); g.clock = new ReportClock(); g.reports = 0; g.open = true; g.openedAt = this.now();
    this.#describe(g); g.device = this.cb.attach(g); this.#bind(g); return true;
  }
  /** Interfaces arrive one by one and in any order, so their address prefix comes from what they are, not from when they showed up. */
  #describe(g) {
    for (const d of g.devices) {
      if (g.prefixes.has(d)) continue; const c = d.collections?.[0], taken = [...g.prefixes.values()]; let p = rank(d) === 0 ? '' : `u${h4(c?.usagePage)}_${h4(c?.usage)}.`;
      if (taken.includes(p)) p = `u${h4(c?.usagePage)}_${h4(c?.usage)}_${taken.length}.`; g.prefixes.set(d, p); g.layout.addDevice(d, p);
    }
  }
  #bind(g) {
    g.bound ??= new Map();
    g.devices.forEach((d) => { if (g.bound.has(d)) return; const prefix = g.prefixes.get(d), fn = (e) => this.#report(g, prefix, e); g.bound.set(d, fn); d.addEventListener('inputreport', fn); });
  }
  #report(g, prefix, e) {
    const now = this.now(), ts = e.timeStamp, arrival = ts > 0 && ts <= now + 1 && now - ts < 1000 ? ts : now, t = g.clock.stamp(arrival, this.lastIdle());
    g.reports++; g.lastReport = now; const v = e.data, bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    const first = g.reports === 1; if (g.layout.decode(`${prefix}r${e.reportId || 0}`, bytes) || first) this.cb.change(g.device, t);
  }
  #close(g) { for (const [d, fn] of g.bound || []) { d.removeEventListener('inputreport', fn); d.close?.()?.catch?.(() => { }); } g.bound = null; g.open = false; }
  #gone(d) { for (const g of this.groups.values()) if (g.devices.includes(d)) { g.devices = g.devices.filter(x => x !== d); const fn = g.bound?.get(d); if (fn) { d.removeEventListener('inputreport', fn); g.bound.delete(d); } if (g.open && !g.devices.length) { g.open = false; g.bound = null; this.groups.delete(g.key); this.cb.lost(g.device, this.now()); } } }
  /**
   * Some Switch-style devices stay silent on USB until the host says hello. Only sent when the device itself declares the 0x80 handshake report.
   * Returns true if a handshake was sent.
   */
  async wake(g) {
    const d = g.devices.find(x => (x.collections || []).some(c => (c.outputReports || []).some(r => r.reportId === 0x80))); if (!d || g.woken) return false; g.woken = true;
    const pad = (a, n = 63) => { const u = new Uint8Array(n); u.set(a); return u; };
    try { for (const c of [2, 3, 2, 4]) { await d.sendReport(0x80, pad([c])); await new Promise(r => setTimeout(r, 40)); } await d.sendReport(0x01, pad([0, 0, 1, 0x40, 0x40, 0, 1, 0x40, 0x40, 0x03, 0x30], 48)); return true; } catch (e) { g.openErrors.push('wake: ' + (e.message || e)); return false; }
  }
}
/** Descriptor in words, for diagnostics. */
export function describeCollections(devices) {
  const out = [], walk = (c, pad) => { out.push(`${pad}collection ${h4(c.usagePage)}:${h4(c.usage)}`); for (const [n, l] of [['in', c.inputReports], ['out', c.outputReports], ['feature', c.featureReports]]) for (const r of l || []) out.push(`${pad}  ${n} report ${r.reportId || 0}: ${(r.items || []).map(i => `${i.reportCount}x${i.reportSize}b${i.isConstant ? ' pad' : ` ${(i.usages?.length ? i.usages : [i.usageMinimum]).slice(0, 3).map(u => (u >>> 0).toString(16)).join('/')}${i.isRange ? '-' + (i.usageMaximum >>> 0).toString(16) : ''} ${i.logicalMinimum}..${i.logicalMaximum}`}`).join(', ')}`); for (const x of c.children || []) walk(x, pad + '  '); };
  for (const d of devices) { out.push(`${d.productName || '?'} ${h4(d.vendorId)}:${h4(d.productId)}${d.opened ? '' : ' (closed)'}`); for (const c of d.collections || []) walk(c, '  '); } return out;
}
