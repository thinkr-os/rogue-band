// Runs the game's own body tracker (src/drums/eyes/tracker.js, the same WASM and weights) over video files and writes the joints to disk.
//
//   export PATH="/c/Program Files/nodejs:$PATH"
//   node tools/drums/track.mjs <video> <out.joints>
//   node tools/drums/track.mjs <video|folder|list.txt> [more videos ...] <out folder/> [--jobs=6]       many files, one worker thread per file at a time
//
//   --jobs=N        files at the same time (default: up to 4). One file is one thread: a picture depends on where the player was in the one before.
//   --start=S --seconds=N   only a part. Times stay those of the file.
//   --skip          leave files alone whose output is newer than the video AND was made by the same network
//   --drop=P        forget this fraction of the pictures before the tracker sees them (random but repeatable), as a busy PC would
//   --flip          the video is already a mirror image
//   --json          also write <out>.json, one line per picture: [t, ok, x0, y0, c0, x1, ...]
//
// Needs ffmpeg + ffprobe on the PATH. No browser: Node runs the same V8 and the same code as Chrome, so the numbers are identical (test/drums-eyes/same.mjs checks that).
//
// The .joints file, little endian:  'JNT1' · uint32 header length L · L bytes JSON {n, w, h, joints, net, video, ms} · float64 t[n] (ms, from the file's own timestamps) ·
//   float32 ok[n] (1 = a player is tracked) · float32 kp[n][17][3]  = x, y, confidence exactly as in docs/DRUMS.md: picture heights, y down, x mirrored, L/R the player's own, never smoothed.
//   then float32 move[n][3] = how the CAMERA moved since the picture before (dx, dy, zoom; src/drums/eyes/move.js), all 0 while it stands still. Files made before this existed end after kp (no header.move).
//   then float32 tip[n][2][3] = the end of the stick in the left and the right hand: x, y, confidence (0 = none seen). Only if the header has `tip`.
//   n is every picture in the file, in order (with --drop: every picture that survived; header.index then lists which).
// Python:
//   def joints(p):
//       b = open(p, 'rb').read(); L = int.from_bytes(b[4:8], 'little'); h = json.loads(b[8:8+L]); n = h['n']; o = 8 + L
//       return h, np.frombuffer(b, '<f8', n, o), np.frombuffer(b, '<f4', n, o + 8*n), np.frombuffer(b, '<f4', n*51, o + 12*n).reshape(n, 17, 3)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { spawn, execFile } from 'node:child_process'; import { promisify } from 'node:util'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { Tracker } from '../../src/drums/eyes/tracker.js'; import { loadNets } from '../../src/drums/eyes/net/load.mjs';
const run = promisify(execFile);

/** Presentation times of every picture, in ms. */
async function times(file) {
  const q = async (what, key) => (await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', `${what}=${key}`, '-of', 'csv=p=0', file], { maxBuffer: 1 << 30 })).stdout.split(/\r?\n/).map(l => parseFloat(l)).filter(Number.isFinite).map(s => s * 1000).sort((a, b) => a - b);
  return { fast: await q('packet', 'pts_time'), slow: () => q('frame', 'best_effort_timestamp_time') };
}
/** Decoded pictures as I420, in order. onFrame(picture, number, time in ms) may be async. */
export async function decode(file, { start = 0, seconds = 0 } = {}, onFrame) {
  const T = await times(file), args = ['-v', 'error', ...(start ? ['-ss', String(start)] : []), '-i', file, ...(seconds ? ['-t', String(seconds)] : []), '-map', '0:v:0', '-fps_mode', 'passthrough', '-pix_fmt', 'yuv420p', '-strict', '-1', '-f', 'yuv4mpegpipe', '-'];
  const p = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] }); let err = ''; p.stderr.on('data', d => err += d); const closed = new Promise(r => p.on('close', r));
  let head = null, buf = null, at = 0, n = 0, skip = 0, line = []; const t0 = T.fast.findIndex(t => t >= start * 1000 - .5), first = start ? Math.max(0, t0) : 0;
  for await (const chunk of p.stdout) {
    let i = 0;
    while (i < chunk.length) {
      if (!head || skip === -1) { const e = chunk.indexOf(10, i); if (e < 0) { line.push(chunk.subarray(i)); break; } line.push(chunk.subarray(i, e)); i = e + 1; const s = Buffer.concat(line).toString('latin1'); line = [];
        if (!head) { const g = (r) => s.match(r)?.[1], w = +g(/ W(\d+)/), h = +g(/ H(\d+)/), cw = w + 1 >> 1, ch = h + 1 >> 1; head = { w, h, full: /XCOLORRANGE=FULL|C420jpeg .*FULL/i.test(s), size: w * h + 2 * cw * ch }; const a = new Uint8Array(head.size); buf = a; head.image = { format: 'I420', w, h, full: head.full, bt709: h >= 720, planes: [{ data: a.subarray(0, w * h), stride: w }, { data: a.subarray(w * h, w * h + cw * ch), stride: cw }, { data: a.subarray(w * h + cw * ch), stride: cw }] }; skip = -1; }
        else { skip = 0; at = 0; } continue; }
      const m = Math.min(chunk.length - i, head.size - at); buf.set(chunk.subarray(i, i + m), at); at += m; i += m;
      if (at === head.size) { skip = -1; await onFrame(head.image, n, T.fast[first + n] ?? first + n * 33); n++; }
    }
  }
  if (await closed) throw new Error('ffmpeg: ' + err.trim().split('\n').pop()); if (!n) throw new Error('no pictures in ' + file);
  let t = T.fast.slice(first, first + n); if (t.length !== n || (!start && !seconds && T.fast.length !== n)) { const s = await T.slow(), f = start ? s.findIndex(v => v >= start * 1000 - .5) : 0; t = s.slice(f, f + n); } if (t.length !== n) throw new Error(`${file}: ${n} pictures but ${t.length} timestamps`);
  return { t, n, w: head.w, h: head.h };
}
const rnd = (seed) => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
async function track(file, out, o, nets) {
  // the final timestamps come after decoding: joints are stored by picture and dated at the end
  const tr = await Tracker.create(nets, { flip: o.flip }), ok = [], kp = [], move = [], tip = [], index = [], r = rnd(7), a = performance.now(); let busy = 0;
  const info = await decode(file, o, (im, i, at) => { if (o.drop && r() < o.drop) return; const b = performance.now(), f = tr.push(im, at); busy += performance.now() - b; index.push(i); ok.push(f.ok ? 1 : 0); kp.push(f.kp.slice()); move.push(f.move.slice()); tip.push(f.tip.slice()); });
  const n = kp.length, h = { n, w: info.w, h: info.h, joints: 17, move: 3, tip: 6, net: nets.name, video: path.basename(file), ms: +(busy / n).toFixed(2) }; if (o.drop) h.index = index; let head = Buffer.from(JSON.stringify(h)); head = Buffer.concat([head, Buffer.alloc(-(8 + head.length) & 7, 32)]);
  const t = Float64Array.from(index, i => info.t[i]), all = new Float32Array(n * 51); kp.forEach((k, i) => all.set(k, i * 51)); const mv = new Float32Array(n * 3); move.forEach((m, i) => mv.set(m, i * 3)); const tp = new Float32Array(n * 6); tip.forEach((m, i) => tp.set(m, i * 6)); const L = Buffer.alloc(8); L.write('JNT1'); L.writeUInt32LE(head.length, 4); const by = (v) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out + '.tmp', Buffer.concat([L, head, by(t), by(Float32Array.from(ok)), by(all), by(mv), by(tp)])); fs.renameSync(out + '.tmp', out);
  if (o.json) fs.writeFileSync(out + '.json', kp.map((k, i) => JSON.stringify([+t[i].toFixed(3), ok[i], ...Array.from(k, v => +v.toFixed(5))])).join('\n') + '\n');
  return { file, n, seconds: (t[n - 1] - t[0]) / 1000, wall: (performance.now() - a) / 1000, ms: h.ms, seen: ok.reduce((s, v) => s + v, 0) / n };
}
if (!isMainThread && workerData?.track) { const nets = loadNets(); parentPort.on('message', async ({ file, out, o }) => { try { parentPort.postMessage({ r: await track(file, out, o, nets) }); } catch (e) { parentPort.postMessage({ e: `${file}: ${e.message}` }); } }); }
else if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const A = process.argv.slice(2), pos = A.filter(a => !a.startsWith('--')), o = Object.fromEntries(A.filter(a => a.startsWith('--')).map(a => { const [k, v] = a.slice(2).split('='); return [k, v === undefined ? true : isNaN(v) ? v : +v]; }));
  if (pos.length < 2) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); process.exit(1); }
  const out = pos.pop(), VID = /\.(mp4|webm|mkv|mov|avi|y4m|mjpeg|mjpg|ogv|mpg|m4v)$/i;
  let files = pos.flatMap(p => fs.statSync(p).isDirectory() ? fs.readdirSync(p, { recursive: true }).filter(f => VID.test(f)).map(f => ({ f: path.join(p, f), rel: f })) : p.endsWith('.txt') ? fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean).map(f => ({ f, rel: path.basename(f) })) : [{ f: p, rel: path.basename(p) }]);
  const many = files.length > 1 || /[\\/]$/.test(out) || (fs.existsSync(out) && fs.statSync(out).isDirectory()), name = loadNets().name; let list = files.map(({ f, rel }) => ({ file: f, out: many ? path.join(out, rel.replace(VID, '') + '.joints') : out, o }));
  const fresh = (j) => { try { if (fs.statSync(j.out).mtimeMs < fs.statSync(j.file).mtimeMs) return false; const fd = fs.openSync(j.out, 'r'), b = Buffer.alloc(8); fs.readSync(fd, b, 0, 8, 0); const h = Buffer.alloc(b.readUInt32LE(4)); fs.readSync(fd, h, 0, h.length, 8); fs.closeSync(fd); return JSON.parse(h).net === name; } catch { return false; } };
  if (o.skip) list = list.filter(j => !fresh(j)); const total = list.length, T0 = performance.now(); let sec = 0, done = 0, bad = 0;
  await Promise.all(Array.from({ length: Math.min(o.jobs || 4, total) }, () => new Promise(res => {
    const w = new Worker(new URL(import.meta.url), { workerData: { track: true } }), next = () => { const j = list.shift(); if (j) w.postMessage(j); else { w.terminate(); res(); } };
    w.on('message', ({ r, e }) => { done++; if (e) { bad++; console.log(`[${done}/${total}] FAILED ${e}`); } else { sec += r.seconds; console.log(`[${done}/${total}] ${path.basename(r.file)}  ${r.n} pictures, ${r.seconds.toFixed(1)} s of video in ${r.wall.toFixed(1)} s, ${r.ms} ms per picture, player seen ${(r.seen * 100).toFixed(0)} %`); } next(); });
    w.on('error', e => { bad++; console.log('worker died:', e.message); res(); }); next();
  })));
  const wall = (performance.now() - T0) / 1000; console.log(`${total - bad} of ${total} files, ${sec.toFixed(0)} s of video in ${wall.toFixed(1)} s = ${(sec / wall).toFixed(1)} x real time, net ${name}`); process.exit(bad ? 1 : 0);
}
