/**
 * Turns WebHID input reports into a Frame. Every field has a stable bit address so a mapping survives reconnects:
 *   'r1:36:1'        report 1, bit 36, 1 bit            -> button
 *   'r1:32:4h'       4-bit hat switch (0..7 spread over -1..1, idle outside)
 *   'r1:344:8'       unsigned byte over -1..1, '8s' = signed, '16:384..640' = explicit logical range
 * Fields come from the report descriptor where it describes something useful. expandRaw() adds every remaining bit, nibble and byte,
 * which is how a device with a vendor-defined descriptor (or a lying one) can still be learned by diffing.
 */
const GD = 1, BTN = 9, CONSUMER = 12, HAT = 0x39;
const AXIS_NAMES = { 0x30: 'X', 0x31: 'Y', 0x32: 'Z', 0x33: 'Rx', 0x34: 'Ry', 0x35: 'Rz', 0x36: 'Slider', 0x37: 'Dial', 0x38: 'Wheel', 0x39: 'Hat' };
const mask = (n) => n >= 32 ? 0xffffffff : 2 ** n - 1;

export class HidLayout {
  constructor(onGrow) { this.onGrow = onGrow; this.fields = []; this.byId = new Map(); this.buttons = []; this.axes = []; this.regions = new Map(); this.arrays = []; this.frame = { b: new Float32Array(32), a: new Float32Array(16) }; this.raw = false; this.version = 0; this.serial = 0; }
  get nb() { return this.buttons.length; }
  get na() { return this.axes.length; }

  /** One HIDDevice (interface) of the controller. The prefix keeps equal report ids of different interfaces apart. */
  addDevice(dev, prefix = '') {
    const seen = new Set();
    const walk = (cols) => { for (const c of cols || []) { for (const r of c.inputReports || []) if (!seen.has(r.reportId) && r.items?.length) { seen.add(r.reportId); this.#report(`${prefix}r${r.reportId || 0}`, r.items); } walk(c.children); } };
    walk(dev.collections);
  }
  #region(key) { let r = this.regions.get(key); if (!r) this.regions.set(key, r = { key, len: 0, bits: 0, last: null, touch: [], covered: new Set(), arrays: [], count: 0, suspect: false }); return r; }

  #report(key, items) {
    const reg = this.#region(key); let pos = reg.bits;
    for (const it of items) {
      const size = it.reportSize || 0, count = it.reportCount || 0, start = pos; pos += size * count;
      if (!size || !count || it.isConstant) continue;
      const usages = it.usages || [], usageOf = (n) => it.isRange || (!usages.length && it.usageMinimum != null) ? (it.usageMinimum ?? 0) + n : usages[Math.min(n, usages.length - 1)] ?? 0;
      if (it.isArray) {
        if ((usageOf(0) >>> 16) !== BTN || size > 16) continue;
        const lo = it.logicalMinimum ?? 0, n = Math.min(64, (it.logicalMaximum ?? 0) - lo + 1), outs = [];
        for (let k = 0; k < n; k++) outs.push(this.#button({ id: `${key}:${start}:${size}x${count}#${k}`, region: key, bit: start, size: size * count, label: `Button ${(usageOf(k) & 0xffff) || k + 1}`, array: true }).out);
        reg.arrays.push({ start, size, count, lo, outs }); for (let b = start; b < pos; b++) reg.covered.add(b);
        continue;
      }
      for (let n = 0; n < count; n++) {
        const u = usageOf(n), page = u >>> 16, usage = u & 0xffff, bit = start + n * size; let min = it.logicalMinimum ?? 0, max = it.logicalMaximum ?? 0;
        if (page >= 0xff00 || size > 32) continue;                         // vendor data: left for expandRaw
        if (size === 1) { this.#button({ id: `${key}:${bit}:1`, region: key, bit, size: 1, label: page === BTN ? `Button ${usage}` : page === CONSUMER ? `Media key ${usage.toString(16)}` : `Button r${bit}` }); reg.covered.add(bit); continue; }
        if (max <= min) { min = 0; max = mask(size); }                     // e.g. "maximum -1" meant 0xFF
        const hat = page === GD && usage === HAT, signed = min < 0, full = min === 0 && max === mask(size), sfull = signed && max === 2 ** (size - 1) - 1;
        const id = `${key}:${bit}:${size}${hat ? (min === 1 ? 'h1' : 'h') : full ? '' : sfull ? 's' : `:${min}..${max}`}`;
        this.#axis({ id, region: key, bit, size, min, max, signed, hat, label: page === GD ? AXIS_NAMES[usage] || `Axis ${usage.toString(16)}` : `Axis ${page.toString(16)}:${usage.toString(16)}` });
        for (let k = 0; k < size; k++) reg.covered.add(bit + k);
      }
    }
    reg.bits = pos; this.#length(reg, Math.ceil(pos / 8));
  }
  #length(reg, len) { if (len > reg.len) { reg.len = len; while (reg.touch.length < len) reg.touch.push([]); } }
  #button(f) { const old = this.byId.get(f.id); if (old) return old; f.kind = 'b'; f.out = this.buttons.length; this.buttons.push(f); return this.#add(f); }
  #axis(f) { const old = this.byId.get(f.id); if (old) return old; f.kind = 'a'; f.out = this.axes.length; this.axes.push(f); return this.#add(f); }
  #add(f) {
    this.fields.push(f); this.byId.set(f.id, f); this.version++;
    const reg = this.#region(f.region); this.#length(reg, Math.ceil((f.bit + f.size) / 8));
    if (!f.array) for (let j = f.bit >> 3; j <= (f.bit + f.size - 1) >> 3; j++) reg.touch[j].push(f);
    const fr = this.frame, grow = (a, n) => { if (n <= a.length) return a; const x = new Float32Array(Math.max(n, a.length * 2)); x.set(a); return x; };
    const nb = grow(fr.b, this.buttons.length), na = grow(fr.a, this.axes.length);
    if (nb !== fr.b || na !== fr.a) { fr.b = nb; fr.a = na; this.onGrow?.(); }
    if (reg.last && !f.array) this.#read(f, reg.last);
    return f;
  }

  /** Create a field from its address if the descriptor did not provide it. */
  ensure(id) {
    const f = this.byId.get(id); if (f) return f;
    const m = /^((?:\w+\.)?r\d+):(\d+):(\d+)(h1|h|s)?(?::(-?\d+)\.\.(-?\d+))?$/.exec(id); if (!m) return null;
    const bit = +m[2], size = +m[3], sfx = m[4], base = { id, region: m[1], bit, size, raw: true };
    if (size > 32 || bit > 65536) return null;
    if (size === 1) return this.#button({ ...base, label: `Byte ${bit >> 3} bit ${bit & 7}` });
    const [min, max] = m[5] != null ? [+m[5], +m[6]] : sfx === 'h' ? [0, 7] : sfx === 'h1' ? [1, 8] : sfx === 's' ? [-(2 ** (size - 1)), 2 ** (size - 1) - 1] : [0, mask(size)];
    return this.#axis({ ...base, min, max, signed: min < 0, hat: !!sfx && sfx[0] === 'h', label: size === 4 ? `Byte ${bit >> 3} ${bit & 4 ? 'high' : 'low'} half` : `Byte ${bit >> 3}${sfx === 's' ? ' (signed)' : ''}` });
  }
  /** Expose every bit the descriptor left unexplained, for learning by diff. */
  expandRaw() {
    this.raw = true;
    for (const [key, reg] of this.regions) for (let j = 0; j < reg.len; j++) {
      let free = 0; for (let k = 0; k < 8; k++) if (!reg.covered.has(j * 8 + k)) { this.ensure(`${key}:${j * 8 + k}:1`); free |= 1 << k; }
      if ((free & 15) === 15) this.ensure(`${key}:${j * 8}:4h`); if ((free >> 4) === 15) this.ensure(`${key}:${j * 8 + 4}:4h`);
      if (free === 255) { this.ensure(`${key}:${j * 8}:8`); this.ensure(`${key}:${j * 8}:8s`); }
    }
  }

  #read(f, d) {
    let v = 0; const end = f.bit + f.size;
    for (let j = f.bit >> 3, sh = -(f.bit & 7); j * 8 < end; j++, sh += 8) v += sh >= 0 ? (d[j] ?? 0) * 2 ** sh : (d[j] ?? 0) >> -sh;
    v = f.size >= 32 ? v % 4294967296 : v % 2 ** f.size;
    if (f.kind === 'b') { this.frame.b[f.out] = v; return; }
    if (f.signed && v >= 2 ** (f.size - 1)) v -= 2 ** f.size;
    this.frame.a[f.out] = (v - f.min) / (f.max - f.min) * 2 - 1;
  }
  #readArray(x, d) {
    for (const o of x.outs) this.frame.b[o] = 0;
    for (let n = 0; n < x.count; n++) { let v = 0; for (let k = 0; k < x.size; k++) { const p = x.start + n * x.size + k; v |= ((d[p >> 3] >> (p & 7)) & 1) << k; } const o = x.outs[v - x.lo]; if (o !== undefined) this.frame.b[o] = 1; }
  }
  /** Decode one report. Only fields touching bytes that changed are looked at. Returns true if anything changed. */
  decode(key, data) {
    const reg = this.#region(key), n = data.length; reg.count++;
    if (n > reg.len) { this.#length(reg, n); if (this.raw) this.expandRaw(); }
    if (!reg.last || reg.last.length !== n) {
      reg.last = Uint8Array.from(data); reg.changed = new Uint16Array(n); reg.suspect = !!reg.bits && n * 8 < reg.bits;
      for (const f of this.fields) if (f.region === key && !f.array) this.#read(f, reg.last);
      for (const x of reg.arrays) this.#readArray(x, reg.last);
      return true;
    }
    const last = reg.last, ch = reg.changed; let c = 0;
    for (let j = 0; j < n; j++) if (last[j] !== data[j]) { last[j] = data[j]; ch[c++] = j; }
    if (!c) return false;
    const serial = ++this.serial;
    for (let k = 0; k < c; k++) { const t = reg.touch[ch[k]]; for (let m = 0; m < t.length; m++) { const f = t[m]; if (f.serial !== serial) { f.serial = serial; this.#read(f, last); } } }
    for (const x of reg.arrays) this.#readArray(x, last);
    return true;
  }

  buttonIndex(id) { const f = this.ensure(id); return f?.kind === 'b' ? f.out : -1; }
  axisIndex(id) { const f = this.ensure(id); return f?.kind === 'a' ? f.out : -1; }
  buttonId(i) { return this.buttons[i].id; }
  axisId(i) { return this.axes[i].id; }
  buttonLabel(i) { return this.buttons[i].label; }
  axisLabel(i) { return this.axes[i].label; }
  isRaw(kind, i) { return !!(kind === 'b' ? this.buttons : this.axes)[i]?.raw; }
  isHat(i) { return !!this.axes[i]?.hat; }
  bitsOf(id) { return this.byId.get(id) || null; }
  hex() { return [...this.regions.values()].filter(r => r.last).map(r => `${r.key} [${r.last.length}] ${[...r.last].map(x => x.toString(16).padStart(2, '0')).join(' ')}`); }
}
