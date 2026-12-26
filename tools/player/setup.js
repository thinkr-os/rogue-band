/**
 * "Full band setup.html": fetches the published models from the people who made them and lays them out as packs/ beside the game. No Python, no Node.
 * What goes where is in plan.json (written by plan.mjs). Every file that is written has been checked against its SHA-256 first.
 */
import PLAN from './plan.json' with { type: 'json' };

const GROUPS = { apart: ['stems-band', 'stems-guitar'], words: ['words'] }, TRIES = 5;
const bytesOf = (b64) => { const s = atob(b64), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; };
const base64 = (b) => { if (b.toBase64) return b.toBase64(); let s = ''; for (let i = 0; i < b.length; i += 24576) s += btoa(String.fromCharCode.apply(null, b.subarray(i, i + 24576))); return s; }; // 24576 is a multiple of 3
const hex = (b) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async (b) => hex(await crypto.subtle.digest('SHA-256', b));

/** Number → bits of a half float, rounded to nearest, ties to even. The same as in src/vocals/chart/words/recipe.mjs. */
function f16(v) { const s = v < 0 || Object.is(v, -0) ? 0x8000 : 0, a = Math.abs(v); if (a !== a) return 0x7e00; if (a >= 65520) return s | 0x7c00; const even = (x) => { const f = Math.floor(x), d = x - f; return d > .5 || d === .5 && f & 1 ? f + 1 : f; }; if (a < 2 ** -14) return s | even(a * 2 ** 24); let e = Math.floor(Math.log2(a)); if (2 ** e > a) e--; else if (2 ** (e + 1) <= a) e++; return s | ((e + 15) << 10) + even((a / 2 ** e - 1) * 1024); }

/** One step of a plan → bytes. read(from, length) gives bytes of the original. */
export async function step(op, read) {
  const [kind, a, n] = op;
  if (kind === 'b') return bytesOf(a);
  if (kind === 'z') return new Uint8Array(a);
  if (kind === 'c') return read(a, n);
  if (kind === 'q') { // n blocks of 22 bytes: scale (2), high bits (4), low nibbles (16) → all nibbles, all high bits, all scales
    const s = await read(a, n * 22), o = new Uint8Array(n * 22 + (n & 1) * 2); for (let k = 0; k < n; k++) { const q = k * 22; o.set(s.subarray(q + 6, q + 22), k * 16); o.set(s.subarray(q + 2, q + 6), n * 16 + k * 4); o.set(s.subarray(q, q + 2), n * 20 + k * 2); } return o;
  }
  if (kind === 'h') { const s = await read(a, n * 4), v = new DataView(s.buffer, s.byteOffset), o = new DataView(new ArrayBuffer(n * 2)); for (let k = 0; k < n; k++) o.setUint16(2 * k, f16(v.getFloat32(4 * k, true)), true); return new Uint8Array(o.buffer); }
  throw new Error('unknown step ' + kind);
}

/** Runs a plan and hands over the pack in pieces of `chunk` bytes. Never holds more than one step and one piece. */
export async function* pieces({ ops, info }, read) {
  let buf = new Uint8Array(info.chunk), at = 0;
  for (const op of ops) {
    const long = op[0] === 'c' ? 24 * info.chunk : 0, parts = long && op[2] > long ? Array.from({ length: Math.ceil(op[2] / long) }, (_, i) => ['c', op[1] + i * long, Math.min(long, op[2] - i * long)]) : [op];
    for (const p of parts) { const b = await step(p, read); for (let i = 0; i < b.length;) { const n = Math.min(b.length - i, info.chunk - at); buf.set(b.subarray(i, i + n), at); i += n; at += n; if (at === info.chunk) { yield buf; buf = new Uint8Array(info.chunk); at = 0; } } }
  }
  if (at) yield buf.subarray(0, at);
}

/** Downloads with a progress report and carries on after a hiccup. The browser moves large blobs to disk by itself. */
async function download({ url, bytes }, tell) {
  const parts = []; let got = 0;
  for (let tries = 0; got < bytes;) try {
    const r = await fetch(url, { headers: got ? { range: `bytes=${got}-` } : {}, credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(`the server answered ${r.status}`); if (got && r.status !== 206) { parts.length = 0; got = 0; }
    const rd = r.body.getReader(); let some = [], n = 0; const keep = () => { if (n) parts.push(new Blob(some)); some = []; n = 0; };
    try { for (;;) { const { done, value } = await rd.read(); if (done) break; some.push(value); n += value.length; got += value.length; tries = 0; if (n > 16e6) keep(); tell(got); } } finally { keep(); }
    if (got < bytes) throw new Error('the connection ended early');
  } catch (e) { if (++tries >= TRIES) throw new Error(`The download stopped: ${e.message}. Check the connection and press the button again.`); await new Promise(r => setTimeout(r, 1500 * tries)); }
  if (got !== bytes) throw new Error('The file on the server is not the one this version of the game knows. A newer version of the game may help.'); return new Blob(parts);
}

const write = async (dir, name, data) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(data); await w.close(); };
const text = async (dir, name) => { try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch { return null; } };
/** A pack's .json is written last, so where there is one, the pack is whole. */
const have = async (dir, p) => { try { return JSON.parse(await text(dir, p.name + '.json')).version === p.info.version; } catch { return false; } };
/** packs/index.js is what the game reads first. It lists every pack that has a .json. */
async function writeIndex(dir) { const all = {}; for await (const [n, h] of dir.entries()) if (h.kind === 'file' && n.endsWith('.json')) try { all[n.slice(0, -5)] = JSON.parse(await (await h.getFile()).text()); } catch { } await write(dir, 'index.js', `ROGUE_PACKS(${JSON.stringify(all)})`); }

export async function install(dir, p, tell = () => { }) {
  const blob = await download(p, (got) => tell('fetch', got / p.bytes)), read = async (at, n) => new Uint8Array(await blob.slice(at, at + n).arrayBuffer()); let i = 0;
  for await (const b of pieces(p, read)) {
    if (await sha256(b) !== p.sha256[i]) throw new Error('Something in the download is damaged, so nothing of it is used. Press the button to try again.');
    await write(dir, `${p.name}.${i}.js`, `ROGUE_PACK("${p.name}",${i},${p.info.files},"${base64(b)}")`); tell('write', ++i / p.info.files);
  }
  if (i !== p.info.files) throw new Error('The pack came out too short.'); await write(dir, p.name + '.json', JSON.stringify(p.info, null, 1)); await writeIndex(dir);
}

if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id), go = $('go'), say = $('say'), meter = document.querySelector('.meter'), bar = meter.firstElementChild, mb = (n) => `${Math.round(n / 1e6)} MB`; let busy = false;
  const tell = (t, kind = '') => { say.textContent = t; say.className = kind; }, wanted = () => Object.keys(GROUPS).filter(g => $(g).checked).flatMap(g => GROUPS[g]);
  addEventListener('beforeunload', (e) => { if (busy) e.preventDefault(); });
  for (const g in GROUPS) $(g).addEventListener('change', () => { go.disabled = !wanted().length; });
  if (!window.showDirectoryPicker) { go.disabled = true; tell('This page needs Chrome or Edge on a computer, like the game itself. Open it there.', 'bad'); }
  go.addEventListener('click', async () => {
    let game; try { game = await showDirectoryPicker({ id: 'rogue-band', mode: 'readwrite' }); } catch (e) { if (e.name !== 'AbortError') tell(e.message, 'bad'); return; }
    let here = false; for await (const n of game.keys()) if (/^(rogue band|index)\.html$/i.test(n)) here = true;
    if (!here) return tell(`The game is not in "${game.name}". Pick the folder that has ROGUE BAND.html in it.`, 'bad');
    busy = go.disabled = true; meter.hidden = false; for (const g in GROUPS) $(g).disabled = true;
    try {
      const dir = await game.getDirectoryHandle('packs', { create: true }), list = PLAN.filter(p => wanted().includes(p.name)), total = list.reduce((n, p) => n + p.bytes, 0); let before = 0;
      for (const p of list) {
        const g = Object.keys(GROUPS).find(k => GROUPS[k].includes(p.name)), mark = $(g + '-state');
        if (!await have(dir, p)) await install(dir, p, (phase, x) => { bar.style.transform = `scaleX(${(before + p.bytes * (phase === 'fetch' ? .9 * x : .9 + .1 * x)) / total})`; tell(phase === 'fetch' ? `Downloading ${p.info.source.split('huggingface.co/')[1].split(' ')[0]}: ${mb(p.bytes * x)} of ${mb(p.bytes)}` : 'Checking it and putting it in place…'); });
        before += p.bytes; bar.style.transform = `scaleX(${before / total})`; if (GROUPS[g].at(-1) === p.name) mark.textContent = 'Done';
      }
      await writeIndex(dir); tell('The whole band is here. Open ROGUE BAND.html, or reload it if it is open. It takes your songs apart by itself while you are in the menus.', 'good'); document.documentElement.dataset.done = '1';
    } catch (e) { console.error(e); tell(e.name === 'QuotaExceededError' ? 'The disk is full. Make about 1 GB of room and press the button again.' : e.message, 'bad'); }
    busy = false; go.disabled = false; for (const g in GROUPS) $(g).disabled = false;
  });
}
