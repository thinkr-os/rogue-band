// Real-time checks in headless Chrome (muted by Playwright, real output clock). node test/audio-live.mjs clock|sink|feel|quiet | load|mix files...   PAGE=other.html
// Build the page first: node tools/build.mjs --entry=test/audio.js --out=test/out/audio/page.html --dev
import { launch, fileUrl } from '../tools/shot.mjs'; import { spawn } from 'node:child_process';
const [what = 'clock', ...files] = process.argv.slice(2), { browser, page, logs } = await launch({ size: [400, 300] }); const kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-20).join('\n')); browser.close().finally(() => process.exit(2)); }, 110000);
await page.goto(fileUrl(process.env.PAGE || 'test/out/audio/page.html')); if (files.length) await page.setInputFiles('#f', files);
/** Samples this page's renderer process from outside. Returns stop() -> peak private MB, and .now(). */
async function watchMemory() {
  const cdp = await browser.newBrowserCDPSession(), { processInfo } = await cdp.send('SystemInfo.getProcessInfo'), ids = processInfo.filter(p => p.type === 'renderer').map(p => p.id).join(',');
  const ps = spawn('powershell', ['-NoProfile', '-Command', `while($true){ (Get-Process -Id ${ids} -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Maximum).Maximum/1MB; Start-Sleep -Milliseconds 60 }`]); let peak = 0, cur = 0; ps.stdout.on('data', d => { for (const v of String(d).split(/\s+/)) if (+v.replace(',', '.')) { cur = +v.replace(',', '.'); peak = Math.max(peak, cur); } });
  return { reset() { peak = cur; }, now: () => Math.round(cur), peak: () => Math.round(peak), stop() { ps.kill(); } };
}
if (what === 'clock') {
  const r = await page.evaluate(async () => {
    await A.init(); await A.load(clickSong(60)); S.v.volCrowd = 0; A.nodes.crowd.gain.value = 0; A.nodes.world.gain.value = 0;
    const log = []; let on = true; const f = () => { const p = performance.now(), s = A.songTime; log.push([p, A.clock.at(p), s]); if (on) requestAnimationFrame(f); }; const wait = (s) => new Promise(r => setTimeout(r, s * 1000)), stop = await tap(A.nodes.limiter);
    const marks = [], mark = (n) => marks.push([n, A.ctx.currentTime]); const songs = [];
    f(); mark('play'); A.play({ at: 0, leadIn: 1 }); await wait(4); mark('pause'); A.pause(); await wait(.7); mark('resume'); A.resume(); await wait(2.2); mark('seek'); A.seek(20.2); songs.push(A.songTime); await wait(2.5); mark('rate .6'); A.setRate(.6, { glide: .3 }); await wait(3.5); mark('rate 1.3'); A.setRate(1.3, { glide: .3 }); await wait(2.5); mark('rate 1'); A.setRate(1, { glide: .2 }); await wait(2.5); mark('loop'); A.loop(30.1, 31.6); A.seek(30.1); await wait(4.2); mark('resume with run-up'); A.pause(); await wait(.4); A.resume({ leadIn: 1 }); await wait(2.5); on = false; A.stop();
    const { f0, L } = stop(); // rising edge of each click: first sample above threshold after silence
    const hits = []; let last = -9999; for (let i = 1; i < L.length; i++) if (Math.abs(L[i]) > .12 && i - last > 4000) { let b = i; hits.push((f0 + b) / 48000); last = i; }
    return { log, hits, marks, stats: A.stats, lat: A.latencyMs, out: [A.ctx.baseLatency, A.ctx.outputLatency], errs, songs };
  });
  // song second heard at context time c, from the values the game actually read
  const at = (c) => { const L = r.log; let i = L.findIndex(l => l[1] > c); if (i < 1) return NaN; const a = L[i - 1], b = L[i]; if (Math.abs(b[2] - a[2]) > .1) return NaN; return a[2] + (b[2] - a[2]) * (c - a[1]) / (b[1] - a[1]); };
  const by = {}; for (const h of r.hits) { const s = at(h), m = [...r.marks].reverse().find(m => m[1] < h)?.[0]; if (!(s === s)) continue; const e = (s - Math.round(s * 2) / 2) * 1000; (by[m] ??= []).push(e); }
  for (const [k, v] of Object.entries(by)) console.log(k.padEnd(20), v.length + ' clicks', 'mean', (v.reduce((a, b) => a + b, 0) / v.length).toFixed(3), 'ms  worst', Math.max(...v.map(Math.abs)).toFixed(3), 'ms');
  let back = 0, jit = []; for (let i = 1; i < r.log.length; i++) { const [p0, , s0] = r.log[i - 1], [p1, , s1] = r.log[i]; if (s1 < s0 - 1e-9 && s0 - s1 < .5) back++; } const st = r.log.filter(l => l[2] > .5 && l[2] < 2.8); const n = st.length, mx = st.reduce((a, l) => a + l[0], 0) / n, my = st.reduce((a, l) => a + l[2], 0) / n; let sxy = 0, sxx = 0; for (const l of st) { sxy += (l[0] - mx) * (l[2] - my); sxx += (l[0] - mx) ** 2; } const k = sxy / sxx; jit = st.map(l => (l[2] - my - k * (l[0] - mx)) * 1000);
  console.log(`songTime vs performance.now over ${n} frames: slope ${(k * 1000).toFixed(6)}, residual rms ${Math.sqrt(jit.reduce((a, b) => a + b * b, 0) / n).toFixed(4)} ms, worst ${Math.max(...jit.map(Math.abs)).toFixed(4)} ms; backward steps ${back}; songTime right after seek(20.2): ${r.songs[0]}`);
  console.log('latency', r.lat.toFixed(1), 'ms, reported base/output', r.out, 'stats', JSON.stringify(r.stats), r.errs.join('\n'));
}
if (what === 'sink') {
  // The output is taken away and given back twice while a song plays. truth: what the browser itself says is leaving the speakers.
  const r = await page.evaluate(async () => {
    await A.init(); await A.load(clickSong(60)); const wait = (s) => new Promise(r => setTimeout(r, s * 1000)), log = [], says = []; A.on('output', x => says.push([+(performance.now() - T0).toFixed(0), x.ok])); let on = true, T0 = performance.now(); const marks = []; const mark = (n) => marks.push([n, performance.now() - T0]);
    const f = () => { const p = performance.now(), o = A.ctx.getOutputTimestamp(); log.push([p - T0, A.clock.at(p) - (o.contextTime + (p - o.performanceTime) / 1000), A.songTime, A.ctx.currentTime]); if (on) requestAnimationFrame(f); }; f();
    A.play({ at: 0, leadIn: 0 }); await wait(3); mark('no output at all'); await A.ctx.setSinkId({ type: 'none' }); await wait(3); mark('default again'); await A.ctx.setSinkId(''); await wait(3); mark('suspended by somebody else'); await A.ctx.suspend(); await wait(3); mark('end'); on = false; const st = A.state; A.stop(); return { log, says, marks, st, errs, stats: A.stats, moves: A.clock.moves || 0 };
  });
  for (let i = 0; i < r.marks.length - 1; i++) { const [n, a] = r.marks[i], b = r.marks[i + 1][1], L = r.log.filter(l => l[0] >= a && l[0] < b); let last = 0; for (const l of L) if (Math.abs(l[1]) > .02) last = l[0] - a; const s0 = L[0][2], s1 = L.at(-1)[2]; console.log(n.padEnd(28), `clock wrong by more than 20 ms for the last time ${last.toFixed(0)} ms after it; song went on ${(s1 - s0).toFixed(2)} s in ${((b - a) / 1000).toFixed(2)} s; at the end ${(L.at(-1)[1] * 1000).toFixed(1)} ms off`); }
  console.log('said', JSON.stringify(r.says), 'state', r.st, 'jumps', r.moves, JSON.stringify(r.stats), r.errs.join('\n'));
}
if (what === 'quiet') {
  // Nothing may sound by itself: not a venue in the menus, and not the room while a song is silent. The names of the beds are the ones the venues used to ask for.
  const r = await page.evaluate(async () => {
    await A.init(); await A.sounds.ready; const wait = (s) => new Promise(r => setTimeout(r, s * 1000)), db = (t) => { let e = 0; for (const x of [t.L, t.R]) for (const v of x) e += v * v; return +(10 * Math.log10(e / (2 * t.L.length) + 1e-12)).toFixed(1); }, listen = async (s) => { const stop = await tap(A.nodes.master); await wait(s); return db(stop()); }, out = {};
    await A.load(clickSong(60, 99)); for (const [ambience, o] of [['cathedral', { size: 1, wet: .46 }], ['coast', { size: .35, wet: .1, outdoor: true }], ['foundry', { size: .72, wet: .34 }]]) {
      A.setAcoustics({ ...o, ambience }); await wait(5); const menus = await listen(3); await A.play({ at: 1, leadIn: 0 }); const iv = setInterval(() => A.crowd({ mood: .7 }), 500); await wait(3); const song = await listen(4); clearInterval(iv); A.stop(); await wait(.5); out[ambience] = { menus, song };
    }
    await A.play({ at: 1, leadIn: 0 }); A.crowd({ mood: .7 }); await wait(1); A.crowd({ cheer: 1 }); out.cheer = await listen(3); A.stop(); return { out, errs };
  });
  console.log('dB in the final mix, -120 = nothing at all', JSON.stringify(r));
}
if (what === 'load') {
  const mem = await watchMemory(); await new Promise(r => setTimeout(r, 1500)); console.log('page open, nothing initialised:', mem.now(), 'MB'); await page.evaluate(async () => { await A.init(); await A.sounds.ready; }); await new Promise(r => setTimeout(r, 6000)); console.log('renderer with every sound rendered:', mem.now(), 'MB private, peak', mem.peak());
  for (let i = 0; i < files.length; i++) {
    mem.reset();
    const r = await page.evaluate(async (i) => { await A.init(); await A.sounds.ready; let buf = await fileBuf(i); const size = buf.byteLength; const t0 = performance.now(); let last = 0, gap = 0, lt = t0; const iv = setInterval(() => { const n = performance.now(); gap = Math.max(gap, n - lt - 4); lt = n; }, 4); const s = await A.load(buf, { onProgress: p => last = p }); const ms = performance.now() - t0; buf = null; let an = s.analysis; clearInterval(iv); const mb = an.channels.reduce((a, c) => a + c.byteLength, 0) / 1e6; let pk = 0; for (let j = 0; j < an.channels[0].length; j += 7) pk = Math.max(pk, Math.abs(an.channels[0][j])); const rate = an.sampleRate, nch = an.channels.length, nn = an.channels[0].length; an = null; const t1 = performance.now(); await A.play({ at: s.duration * .6, leadIn: .5 }); const playMs = performance.now() - t1; await new Promise(r => setTimeout(r, 3000)); const st = A.songTime; const t2 = performance.now(); await A.seek(s.duration * .2); const seekMs = performance.now() - t2; await new Promise(r => setTimeout(r, 2500)); A.setRate(.7); await new Promise(r => setTimeout(r, 1500)); const bands = { ...A.bands }; return { size: size / 1e6, kind: s.kind, dur: s.duration, ms, mb, rate, ch: nch, n: nn, pk, gap, last, playMs, st, want: s.duration * .6 + 2.5, seekMs, t: A.songTime, bands, stats: { ...A.stats }, errs: [...errs] }; }, i);
    console.log(files[i].split('/').pop().slice(0, 44), JSON.stringify(r, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v), '| renderer MB peak', mem.peak(), 'while playing', mem.now());
  }
  mem.stop();
}
if (what === 'mix') {
  const r = await page.evaluate(async () => {
    await A.init(); await A.sounds.ready; const wait = (s) => new Promise(r => setTimeout(r, s * 1000)), db = (x) => +(20 * Math.log10(x + 1e-9)).toFixed(1); let s = await A.load(await fileBuf(0)); s = null; await wait(2); const held = await A.inspect(), out = { held };
    A.crowdLife.bus.gain.value = 0; const lv = (x, a, b) => { let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return Math.sqrt(e / (b - a)); }, mid = (x) => { const y = new Float32Array(x.length); let l = 0, l2 = 0, h = 0; const a = 1 - Math.exp(-6.283 * 3500 / 48000), c = 1 - Math.exp(-6.283 * 350 / 48000); for (let i = 0; i < x.length; i++) { l += a * (x[i] - l); l2 += a * (l - l2); h += c * (l2 - h); y[i] = l2 - h; } return y; };
    // identical passage with and without the guitar
    const take = async (fn, sec = 4) => { const stop = await tap(A.nodes.songIn); A.play({ at: 70, leadIn: 0 }); fn?.(); await wait(sec); A.pause(); await wait(.2); const r = stop(); return r; };
    S.v.missMute = true; const a = await take(), b = await take(() => A.setGuitarMuted(true)), w = await take(() => A.whammy(1)); const cut = (r) => { let i = 0; while (i < r.L.length && Math.abs(r.L[i]) < 1e-6) i++; return r.L.subarray(i + 4800, i + 4800 + 150000); }, A1 = cut(a), B1 = cut(b), W1 = cut(w); out.lead = { mix: db(lv(A1, 0, 150000)), muted: db(lv(B1, 0, 150000)), midMix: db(lv(mid(A1), 0, 150000)), midMuted: db(lv(mid(B1), 0, 150000)), whammy: db(lv(W1, 0, 150000)) };
    { const M = async (fn) => { const st = await tap(A.nodes.master); A.play({ at: 70, leadIn: 0 }); fn?.(); await wait(4); const b = { ...A.bands }; A.starFx(false); A.pause(); await wait(2.5); const t = st(); let i = 0; while (i < t.L.length && Math.abs(t.L[i]) < 1e-4) i++; const x = t.L.subarray(i + 48000, i + 48000 + 130000), y = t.R.subarray(i + 48000, i + 48000 + 130000); let hi = 0, all = 0, side = 0; for (let k = 1; k < x.length; k++) { hi += (x[k] - x[k - 1]) ** 2; all += x[k] ** 2; side += ((x[k] - y[k]) / 2) ** 2; } return { rms: db(Math.sqrt(all / x.length)), high: db(Math.sqrt(hi / x.length)), side: db(Math.sqrt(side / x.length)), b }; }; const p = await M(), q = await M(() => A.starFx(true)); out.star = { off: p, on: q }; }
    // everything at once at full volume: what comes out of the limiter?
    for (const k of ['volMaster', 'volMusic', 'volSfx', 'volCrowd']) S.set(k, 1); A.setAcoustics({ size: .5, wet: .5 }); const stop = await tap(A.nodes.limiter), stopIn = await tap(A.nodes.master); A.play({ at: 70, leadIn: 0 }); A.starFx(true); A.crowd({ mood: 1, cheer: 1, clap: true }); for (let i = 0; i < 12; i++) { for (const n of ['drop', 'starOn', 'miss', 'perfect', 'power:overload', 'power:timeHeist']) A.sfx(n); await wait(.3); } A.starFx(false); await wait(.5); const o = stop(), q = stopIn(); let pk = 0, pin = 0; for (const x of [o.L, o.R]) for (const v of x) pk = Math.max(pk, Math.abs(v)); for (const x of [q.L, q.R]) for (const v of x) pin = Math.max(pin, Math.abs(v)); out.limiter = { inPeak: +pin.toFixed(3), outPeak: +pk.toFixed(4), db: A.stats.limiterDb }; out.stats = A.stats; A.stop();
    out.unknown = [...SFX_NAMES.filter(n => !A.sounds.play(n, { gain: .001 }))]; return { ...out, errs };
  });
  console.log(JSON.stringify(r, null, 1));
}
if (what === 'feel') {
  const r = await page.evaluate(async () => {
    const out = {}, wait = (s) => new Promise(r => setTimeout(r, s * 1000)), rms = (x, a = 0, b = x.length) => { let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return Math.sqrt(e / Math.max(1, b - a)); }, db = (x) => +(20 * Math.log10(x + 1e-9)).toFixed(1);
    const onsets = (t, gap = 9600, th = .25) => { const h = 48, n = Math.floor(t.L.length / h), e = new Float32Array(n); let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, e[i] = rms(t.L, i * h, i * h + h) + rms(t.R, i * h, i * h + h)); const o = []; let last = -1e9; for (let i = 0; i < n; i++) if (e[i] > th * mx && i * h - last > gap) { o.push((t.f0 + i * h) / 48000); last = i * h; } else if (e[i] > th * mx) last = Math.max(last, i * h - gap * .5); return o; };
    const cam = (x, y, z, fz = 1) => ({ matrixWorld: { elements: [fz, 0, 0, 0, 0, 1, 0, 0, 0, 0, fz, 0, x, y, z, 1] } }), look = async (...a) => { for (let i = 0; i < 40; i++) { A.updateListener(cam(...a)); await wait(.03); } };
    await A.init(); await A.sounds.ready;
    // a centred voice-like tone, so the separator treats it as the lead
    const tone = (() => { const b = clickSong(12, 99), v = new DataView(b); for (let i = 0; i < 12 * 48000; i++) { const t = i / 48000; let x = 0; for (let h = 1; h < 6; h++) x += Math.sin(6.283185307 * 440 * h * t) / h; for (const c of [0, 2]) v.setInt16(44 + i * 4 + c, x * 6000, true); } return b; })();
    await A.load(tone); await A.play({ at: 2, leadIn: 0 }); await wait(.4);
    { const stop = await tap(A.nodes.songIn), marks = []; for (let i = 0; i < 6; i++) { marks.push(A.ctx.currentTime); A.setGuitarMuted(i % 2 === 0); await wait(.25); } const t = stop(), full = rms(t.L, 0, 800); out.gate = marks.map((m, i) => { const a = Math.round(m * 48000 - t.f0); let j = Math.max(0, a); const half = i % 2 === 0 ? (v) => v < full * .5 : (v) => v > full * .5; while (j < t.L.length - 218 && !half(rms(t.L, j, j + 218))) j += 16; return +((j - a) / 48).toFixed(1); }); out.gateMuted = db(rms(t.L, Math.round((marks[0] + .1) * 48000 - t.f0), Math.round((marks[0] + .2) * 48000 - t.f0)) / full); }
    { const f = (x) => { let a = -1, n = 0, z = 0; let l = 0; for (let i = 1; i < x.length; i++) { const p = l; l += .06 * (x[i] - l); if (p < 0 && l >= 0) { const at = i - 1 + p / (p - l); if (a < 0) a = at; z = at; n++; } } return (n - 1) * 48000 / (z - a); }; await A.play({ at: 2, leadIn: 0 }); await wait(.3); const stop = await tap(A.nodes.songIn); await wait(.4); const m = A.ctx.currentTime; A.whammy(1); await wait(1); const m2 = A.ctx.currentTime; A.whammy(0); await wait(.5); const t = stop(), c = (s) => Math.round(s * 48000 - t.f0), seg = []; for (let k = 0; k < 8; k++) seg.push(+(12 * Math.log2(f(t.L.subarray(c(m + .15 + k * .1), c(m + .25 + k * .1))) / 440)).toFixed(2)); out.whammySemis = seg; out.whammyAfter = +(12 * Math.log2(f(t.L.subarray(c(m2 + .2), c(m2 + .45))) / 440)).toFixed(3); }
    { await A.play({ at: 2, leadIn: 0 }); await wait(.4); const stop = await tap(A.nodes.master); await wait(.5); const a = A.ctx.currentTime; A.starFx(true); await wait(1.6); const b = A.ctx.currentTime; A.starFx(false); await wait(.1); A.pause(); await wait(2.4); const t = stop(), c = (s) => Math.round(s * 48000 - t.f0); out.starFx = { before: db(rms(t.L, c(a - .4), c(a))), during: db(rms(t.L, c(a + 1), c(b))), tailAfterPause: [.3, .8, 1.5, 2.2].map(k => db(rms(t.L, c(b + k), c(b + k + .1)))) }; }
    // clicks at every half second; claps and count-in must sit on them
    await A.load(clickSong(9)); const beats = Array.from({ length: 16 }, (_, i) => .5 + i * .5); A.setChart({ tempo: { beats, beatsPerBar: 4, firstDownbeat: 0 } }); let ended = 0, loops = []; A.on('ended', () => ended = A.songTime); A.on('loop', n => loops.push(n));
    { const song = await tap(A.nodes.songIn), cr = await tap(A.crowdLife.bus), sx = await tap(A.nodes.sfx); A.play({ at: 0, leadIn: 3 }); A.crowd({ mood: .6, clap: true }); await wait(8); const a = onsets(song()), b = onsets(cr(), 12000, .3), c = onsets(sx(), 9600, .2); const ref = a[1]; out.sticks = c.filter(x => x < a[0] - .2).map(x => +((x - ref) * 1000 % 500).toFixed(1)); const near = b.filter(x => x > ref).map(x => { const d = (x - ref) % .5; return +((d > .25 ? d - .5 : d) * 1000).toFixed(0); }); out.clapOnsetMs = near; out.songClicks = a.length; }
    A.crowd({ clap: false }); await A.seek(8.2); await wait(1.2); out.ended = ended; A.loop(2, 3); A.seek(2); await wait(3.4); out.loops = loops; A.loop(null); A.stop();
    // where things are
    const at = async (name, pos) => { const stop = await tap(A.nodes.sfx); A.sfx(name, { pos, variant: 0, wet: 0 }); await wait(.9); const t = stop(); let hi = 0, all = 0; for (let i = 1; i < t.L.length; i++) { hi += (t.L[i] - t.L[i - 1]) ** 2; all += t.L[i] ** 2; } return { L: db(rms(t.L)), R: db(rms(t.R)), bright: +(Math.sqrt(hi / all)).toFixed(3) }; };
    await look(0, 3, 12); out.spatial = { left: await at('claps', [-8, 1, 6]), right: await at('claps', [8, 1, 6]), nearFront: await at('claps', [0, 1, 6]), far: await at('claps', [0, 1, -45]) }; await look(0, 3, -12, -1); out.spatial.backstage = await at('claps', [0, 1, 6]); out.behind = A.space.behind; await look(0, 3, 12);
    // how much the PA image adds to the dry mix
    await A.load(clickSong(9)); { const pa = await tap(A.space.paOut), m = await tap(A.nodes.music); A.play({ at: 0, leadIn: 0 }); await wait(3); out.paVsMusic = db(rms(pa().L) / rms(m().L)); A.stop(); }
    for (const a of [{ size: .2, damping: .6 }, { size: .5, damping: .25, }, { size: .6, outdoor: true }, { size: 1, damping: .16, rt60: 6.2, predelay: .058, early: .3 }, { size: 40 }]) { await A.setAcoustics(a); await wait(.3); (out.venues ??= []).push([+A.space.conv[A.space.on].c.buffer.duration.toFixed(2)]); } A.thunder(1, .1);
    { const stop = await tap(A.nodes.menu); A.menuMusic(true); await wait(2.5); A.menuMusic(false); await wait(1.4); const t = stop(); out.menu = [db(rms(t.L, 72000, 110000)), db(rms(t.L, t.L.length - 4800))]; }
    await A.load(tone.slice ? clickSong(9, .25) : null); A.play({ at: 0, leadIn: 0 }); await wait(1); out.bands = { ...A.bands }; A.stop(); out.stats = A.stats; return { ...out, errs };
  });
  for (const [k, v] of Object.entries(r)) console.log(k.padEnd(14), JSON.stringify(v));
}
console.log([...new Set(logs)].slice(0, 20).join('\n')); clearTimeout(kill); await browser.close();
