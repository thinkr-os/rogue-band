// Real charts out of the real game for the singing proof: song file in, taken apart, words heard, chart out. One browser, one song after the other, each result is stored at once.
//   node test/vocals-proof-charts.mjs illfate widow …      reads test/out/band/proof/songs/<name>.mp3, writes charts/<name>.json, <name>.voice.i16 (separated voice, mono 48k or song rate) and <name>.mix.i16
import fs from 'node:fs'; import { launch, fileUrl } from '../tools/shot.mjs';
const P = 'test/out/band/proof', names = process.argv.slice(2).filter(n => !fs.existsSync(`${P}/charts/${n}.json`)); if (!names.length) process.exit(0);
const { browser, page, logs } = await launch({ size: [640, 360], args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), wait = (ms) => new Promise(r => setTimeout(r, ms)), t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a); page.setDefaultTimeout(0);
await page.addInitScript(() => { navigator.getGamepads = () => []; }); await page.goto(fileUrl(`${P}/page/index.html?debug&band`)); await page.mouse.click(5, 5); while (!await page.evaluate(() => !!(window.app && app.state === 'menu' && !app.audioLocked && app.library.songs.length))) await wait(250); say('ready');
await page.evaluate(() => { app.analyzeInBackground(false); app.settings.set('separateInBackground', false); });
for (const n of names) {
  try {
    await page.evaluate(() => { window.b64 = []; }); const b = fs.readFileSync(`${P}/songs/${n}.mp3`).toString('base64'); for (let i = 0; i < b.length; i += 2e6) await page.evaluate(s => { b64.push(s); }, b.slice(i, i + 2e6)); const at = Date.now();
    const r = await page.evaluate(async (n) => {
      const u = Uint8Array.from(atob(b64.join('')), c => c.charCodeAt(0)); b64 = null; const id = (await app.library.addFiles([new File([u], n + '.mp3', { type: 'audio/mpeg' })])).ids[0], chart = await app.separateNow(id), S = await app.ingest.stems.get(id, ['vocals']), a = await app.ingest.decode(await app.library.getAudio(id));
      const mono = (c) => { const o = new Int16Array(c[0].length); for (let i = 0; i < o.length; i++) o[i] = Math.max(-1, Math.min(1, (c[0][i] + (c[1] || c[0])[i]) / 2)) * 32767; return o; }; window.keep = { voice: S?.parts?.vocals && mono(S.parts.vocals.channels), mix: mono(a.channels) };
      return { chart: JSON.stringify(chart), rate: { voice: S?.sampleRate, mix: a.sampleRate }, present: S?.parts?.vocals?.present, len: { voice: keep.voice?.length, mix: keep.mix.length } };
    }, n);
    for (const k of ['voice', 'mix']) { if (!r.len[k]) continue; const fd = fs.openSync(`${P}/charts/${n}.${k}.i16`, 'w'); for (let i = 0; i < r.len[k]; i += 1e6) fs.writeSync(fd, Buffer.from(await page.evaluate(([k, i]) => { const u = new Uint8Array(keep[k].buffer, i * 2, Math.min(1e6, keep[k].length - i) * 2); let s = ''; for (let j = 0; j < u.length; j += 32768) s += String.fromCharCode(...u.subarray(j, j + 32768)); return btoa(s); }, [k, i]), 'base64')); fs.closeSync(fd); }
    const c = JSON.parse(r.chart), V = c.vocals; fs.writeFileSync(`${P}/charts/${n}.info.json`, JSON.stringify({ rate: r.rate, present: r.present })); fs.writeFileSync(`${P}/charts/${n}.json`, r.chart);
    say(n, 'in', ((Date.now() - at) / 1000).toFixed(0), 's | present', r.present?.toFixed(2), 'rates', JSON.stringify(r.rate), V ? `${V.lyrics} ${V.lang} notes ${V.voices.map(v => v.notes.length)} lines ${V.voices[0].phrases.length} spoken ${V.spoken} | ${V.voices[0].notes.slice(0, 20).map(x => x.text).join(' ')}` : 'NO VOCALS');
  } catch (e) { say(n, 'FAILED', e.message.slice(0, 400)); }
}
for (const l of [...new Set(logs)].filter(l => /error|warn/i.test(l) && !/powerPreference|THREE.TSL/.test(l)).slice(0, 10)) say('  ', l.slice(0, 300)); await browser.close(); process.exit(0);
