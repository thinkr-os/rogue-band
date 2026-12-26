import { readTags } from './tags/index.js';
import { hash53 } from './text.js';
import { decodeFile, iniMeta, parseIni, stripRich } from './chart/ini.js';
import { parseDotChart } from './chart/dotchart.js';
import { parseChartMidi } from './chart/midi.js';
import { rawToChart } from './chart/convert.js';
import { openSng } from './packages.js';
import { pickStems } from './stems.js';

/** Work that touches file contents. Runs in library.worker.js, or inline where workers are missing. */
export const ART_SIZE = 320;
const artKey = (d) => { let s = ''; const step = Math.max(1, Math.floor(d.length / 4000)); for (let i = 0; i < d.length; i += step) s += String.fromCharCode(d[i]); return hash53(s) + '-' + d.length; };
/** Cover bytes -> small WebP. Without OffscreenCanvas the original is kept if it is small enough to be harmless. */
export async function thumbnail({ mime, data }) {
  const key = artKey(data), src = new Blob([data], { type: mime });
  try {
    const probe = await createImageBitmap(src), k = Math.min(1, ART_SIZE / Math.min(probe.width, probe.height)), w = Math.max(1, Math.round(probe.width * k)), h = Math.max(1, Math.round(probe.height * k)), side = Math.min(w, h);
    const c = new OffscreenCanvas(side, side), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(probe, (side - w) / 2, (side - h) / 2, w, h); probe.close();
    return { key, blob: await c.convertToBlob({ type: 'image/webp', quality: .84 }) };
  } catch { return data.length < 400000 && /^image\/(jpeg|png|webp|gif)$/.test(mime) ? { key, blob: src } : null; }
}
/** @param {{file:Blob, art?:Object<number,string>, cover?:Blob}} job  art: picture byte size -> art key already stored for this folder */
export async function processFile({ file, art = {}, cover }) {
  const t = await readTags(file, { wantArt: (n) => !(n in art) }), out = { tags: t }; const pic = t.picture; delete t.picture;
  if (pic) out.art = await thumbnail(pic); else if (t.pictureSize in art) out.artKey = art[t.pictureSize];
  else if (cover) { if (cover.size in art) out.artKey = art[cover.size]; else { out.art = await thumbnail({ mime: cover.type || 'image/jpeg', data: new Uint8Array(await cover.arrayBuffer()) }); t.pictureSize = cover.size; } }
  return out;
}
const rankChart = (n) => /^notes\.midi?$/i.test(n) ? 0 : /^notes\.chart$/i.test(n) ? 1 : /[[(][yf][\])]\.chart$/i.test(n) ? 2 : /\.chart$/i.test(n) ? 3 : 9;
/** @param {{id:string, files?:{name:string,size:number,file:Blob|null}[], sng?:Blob}} job */
export async function processChart({ id, files, sng }) {
  let ini = {}, list; if (sng) { const p = await openSng(sng); ini = p.ini; list = p.files; } else list = files.map(f => ({ ...f, getFile: async () => f.file }));
  const text = async (f) => decodeFile(await (await f.getFile()).arrayBuffer()), iniF = list.find(f => /^song\.ini$/i.test(f.name)); if (iniF) ini = { ...parseIni(await text(iniF)), ...ini };
  const cand = list.filter(f => rankChart(f.name) < 9).sort((a, b) => rankChart(a.name) - rankChart(b.name)); let raw = null, err = null;
  for (const f of cand) { try { const ab = await (await f.getFile()).arrayBuffer(); raw = /\.midi?$/i.test(f.name) ? parseChartMidi(ab, ini) : parseDotChart(decodeFile(ab)); if (Object.keys(raw.tracks).some(k => k !== 'drums')) break; raw = null; } catch (e) { err = e; } }
  if (!raw) throw err || new Error('no playable guitar part in this chart');
  const stems = pickStems(list.map(f => ({ name: f.name, size: f.size, getFile: f.getFile })), raw.streams); let duration = 0; for (const f of [...stems.backing, ...stems.lead].slice(0, 3)) { try { duration = Math.max(duration, (await readTags(await f.getFile(), { wantArt: false })).duration || 0); } catch { } }
  const im = iniMeta(ini), song = raw.song, chart = rawToChart(raw, { songId: id, ini, duration: duration || im.duration || 0 }), y = /\b(1[89]\d\d|20\d\d)\b/.exec(song.year || '');
  const meta = { title: im.title || stripRich(song.name), artist: im.artist || stripRich(song.artist), album: im.album || stripRich(song.album), genre: im.genre || stripRich(song.genre), charter: im.charter || stripRich(song.charter), year: im.year || (y ? +y[1] : undefined), previewAt: im.previewAt ?? (parseFloat(song.previewstart) || undefined), duration: duration || chart.duration };
  const img = list.find(f => /^(album|cover|folder|label)\.(png|jpe?g|webp)$/i.test(f.name)); let art = null; if (img) { try { const b = await img.getFile(); art = await thumbnail({ mime: /png$/i.test(img.name) ? 'image/png' : 'image/jpeg', data: new Uint8Array(await b.arrayBuffer()) }); } catch { } }
  return { meta, chart, art, streams: raw.streams, stems: { lead: stems.lead.map(f => f.name), backing: stems.backing.map(f => f.name) } };
}
export const OPS = { file: processFile, chart: processChart };
