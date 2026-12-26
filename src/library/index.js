import { NAME } from '../core/brand.js';
import { Emitter } from '../core/events.js';
import { createStore } from './store.js';
import { JobQueue } from './jobs.js';
import { songId, splitPath } from './text.js';
import { cleanTag, collectArtists, isAudioName, parseFilename } from './filename.js';
import { dirFromHandle, dirsFromFiles, fromDataTransfer, isChartDir, isChartName, walk } from './scan.js';
import { markDuplicates, query } from './search.js';
import { mixStems, pickStems } from './stems.js';
import { decodeWav16, encodeWavFloat } from './wav.js';
import { makeZip, openSng, openZip } from './packages.js';
import { chartToText, iniText } from './chart/export.js';
import { enrichChart } from './chart/convert.js';
import { demoChart, demoSongs, renderDemo, DEMO_VERSION } from './demo/index.js';

export { query as querySongs, SORT_KEYS, GROUP_KEYS, songRating } from './search.js';
export { rateNotes, rateTracks } from './chart/rating.js';
export { chartToText } from './chart/export.js';

const TAGS = 1, IMPORT = 1; // bump to re-read tags / re-convert chart folders
const EDITABLE = ['title', 'artist', 'album', 'year', 'genre'];
const COPY_FILES = 40, COPY_BYTES = 600e6; // small drops are copied into the browser, so they need no permission next time
const EPHEMERAL = ['artUrl', 'available'];

/** Errors the UI can act on. code: 'permission' (offer reconnect) | 'missing' | 'read' | 'unknown-song' */
export class LibraryError extends Error { constructor(code, message) { super(message); this.name = 'LibraryError'; this.code = code; } }

/**
 * @typedef {import('../core/types.js').SongMeta & {path:string, folder:string, size:number, track?:number, disc?:number, genre?:string, albumArtist?:string, charter?:string, kbps?:number, format?:string,
 *   available:boolean, addedAt:number, previewAt?:number, dupeOf?:string, charted?:string[], hasStems?:boolean, problem?:string}} LibrarySong
 */
export class Library extends Emitter {
  /** @type {LibrarySong[]} Replaced (not mutated) on every change, so identity tells you when to redraw. Song objects keep their identity. */
  songs = [];
  /** @type {{key:string,name:string,state:'granted'|'prompt'|'lost'|'scanning',count:number}[]} */
  folders = [];
  #recs = new Map(); #store = createStore(); #roots = new Map(); #art = new Map(); #folderArt = new Map(); #dirty = new Set(); #removed = new Set(); #flushT = 0; #changeT = 0; #changed = new Set(); #loaded; #scan = null; #known = new Set(); #busy = false; #charts = new Map(); #audio = new Map(); #rendering = new Map(); #tagsDone = 0; #tagsTotal = 0;
  #jobs = new JobQueue({ parallel: 2, onIdle: () => this.#tagsFinished() });

  constructor({ analyserVersion = 1, demos = true } = {}) {
    super(); this.analyserVersion = analyserVersion; if (demos) for (const m of demoSongs()) this.#recs.set(m.id, { meta: { ...m, available: true, folder: 'House band', path: 'House band/' + m.title, size: 0 } }); this.#rebuild();
    globalThis.addEventListener?.('pagehide', () => this.#flush()); globalThis.document?.addEventListener?.('visibilitychange', () => { if (document.hidden) this.#flush(); });
  }
  get(id) { return this.#recs.get(id)?.meta || null; }
  /** Filter, search, sort and group in one call. Instant at thousands of songs. See search.js for options. */
  query(q) { return query(this.songs, q); }
  /** True while a known folder waits for a click: show one button that calls reconnect(). */
  get needsPermission() { return this.folders.some(f => f.state === 'prompt' || f.state === 'lost'); }
  get canPickFolders() { return typeof globalThis.showDirectoryPicker === 'function'; }

  // ---------------------------------------------------------------- startup and permissions
  /**
   * Loads the remembered library. Safe to call at boot: songs, art and charts appear at once, but `available` stays false until
   * the browser lets us read the folder again. Called from a click it also asks for that permission.
   * @returns {Promise<{songs:number, needsPermission:boolean, folders:object[]}>}
   */
  async restore() {
    const gesture = !!globalThis.navigator?.userActivation?.isActive; await (this.#loaded ??= this.#load()); if (gesture && this.needsPermission) await this.reconnect();
    return { songs: this.songs.length, needsPermission: this.needsPermission, folders: this.folders };
  }
  async #load() {
    let metas = [], arts = [], roots = [], local = []; try { [metas, arts, roots, local] = await Promise.all([this.#store.entries('meta'), this.#store.entries('files', 'art:'), this.#store.get('kv', 'library.roots'), this.#store.keys('files', 'audio:')]); } catch (e) { console.warn('library storage unavailable', e); }
    for (const [k, b] of arts) this.#addArt(k.slice(4), b); const copies = new Set(local.map(k => k.slice(6)));
    for (const [id, m] of metas) {
      const { tagV, lock, root, chartV, artKey, folderKey, ...meta } = m, cur = this.#recs.get(id); if (cur) { for (const k of ['lastPlayed', 'plays']) if (meta[k] !== undefined) cur.meta[k] = meta[k]; continue; } if (meta.kind === 'demo') continue;
      const rec = { meta: { ...meta, available: copies.has(id) }, tagV, lock, root, chartV, artKey, folderKey }; if (copies.has(id)) rec.src = { stored: true }; if (artKey) { meta.artUrl = rec.meta.artUrl = this.#art.get(artKey); if (folderKey && meta.pictureSize) this.#folderArtFor(folderKey)[meta.pictureSize] = artKey; } rec.meta.analyzed = this.#isAnalyzed(rec); this.#recs.set(id, rec);
    }
    for (const r of roots || []) { let handle = null; try { handle = await this.#store.get('handles', r.key); } catch { } this.#roots.set(r.key, { ...r, handle: handle?.kind ? handle : null, state: handle?.kind ? 'prompt' : 'lost' }); }
    this.#rebuild(); this.#foldersChanged();
    for (const r of this.#roots.values()) if (r.handle) { let p = 'prompt'; try { p = await r.handle.queryPermission({ mode: 'read' }); } catch { r.handle = null; r.state = 'lost'; } if (p === 'granted') this.#scanRoot(r); }
    this.#foldersChanged();
  }
  /**
   * The single "let me back in" button. Must run inside a click. Asks for each remembered folder; if the browser forgot the
   * folder itself, opens the picker instead and matches the songs up again (ids do not depend on the drive or parent path).
   */
  async reconnect() {
    await (this.#loaded ??= this.#load()); const wait = [...this.#roots.values()].filter(r => r.state === 'prompt' || r.state === 'lost');
    for (const r of wait) {
      if (r.handle) { let p; try { p = await r.handle.requestPermission({ mode: 'read' }); } catch (e) { if (e.name === 'SecurityError') break; p = 'denied'; if (e.name !== 'NotAllowedError') r.handle = null; } if (p === 'granted') this.#scanRoot(r); else if (r.handle) continue; }
      if (!r.handle) { r.state = 'lost'; await this.pickFolder({ relink: r.key }); break; } // a picker uses up the click
    }
    this.#foldersChanged(); return { needsPermission: this.needsPermission, folders: this.folders };
  }
  #foldersChanged() { this.folders = [...this.#roots.values()].map(({ key, name, state, count = 0 }) => ({ key, name, state, count })); this.emit('folders', this.folders); }
  #saveRoots() { return this.#store.put('kv', 'library.roots', [...this.#roots.values()].map(({ key, name, count, addedAt }) => ({ key, name, count, addedAt }))).catch(() => { }); }

  // ---------------------------------------------------------------- adding music
  /** Opens the folder picker (or the <input> fallback). Resolves with {added, found} or null when cancelled. Call from a click. */
  async pickFolder({ relink } = {}) {
    if (!this.canPickFolders) return this.#pickWithInput(true);
    let h; try { h = await globalThis.showDirectoryPicker({ id: 'gv-music', mode: 'read', startIn: 'music' }); } catch (e) { if (e.name === 'AbortError') return null; return this.#pickWithInput(true); }
    return this.#addRoot(h, relink);
  }
  /** Individual files, for people who do not want to share a folder. */
  pickFiles() { return this.#pickWithInput(false); }
  async #addRoot(handle, relink) {
    await (this.#loaded ??= this.#load()); let r = relink && this.#roots.get(relink);
    for (const x of this.#roots.values()) { if (r) break; if (x.handle) { try { if (await x.handle.isSameEntry(handle)) r = x; } catch { } } else if (x.name === handle.name) r = x; }
    if (!r) { const key = 'root:' + Date.now().toString(36) + Math.floor(performance.now() * 1000 % 46656).toString(36); r = { key, addedAt: Date.now() }; this.#roots.set(key, r); }
    r.handle = handle; r.name = handle.name; r.state = 'granted'; this.#saveRoots(); this.#store.put('handles', r.key, handle).catch(() => { /* not storable: next launch falls back to the picker */ }); return this.#scanRoot(r);
  }
  #pickWithInput(folder) {
    return new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.style.display = 'none'; if (folder) i.webkitdirectory = true; else i.accept = 'audio/*,.mp3,.m4a,.flac,.ogg,.opus,.wav,.aac,.zip,.sng,.chart,.mid,.ini'; i.onchange = () => { i.remove(); res(this.addFiles(i.files)); }; i.oncancel = () => { i.remove(); res(null); }; document.body.append(i); i.click(); });
  }
  /** Files from an <input> or anywhere else. Folder structure is kept when the files carry webkitRelativePath. */
  async addFiles(files) { await (this.#loaded ??= this.#load()); return this.#addTree(dirsFromFiles([...files])); }
  /**
   * Pass `event.dataTransfer` directly from the drop handler (synchronously). Files, folders, .zip and .sng all work.
   * The browser may ask the player to confirm a dropped folder, so this can take a while. `blocked` lists folders it refused.
   */
  async addDrop(dataTransfer) {
    const tree = await fromDataTransfer(dataTransfer); await (this.#loaded ??= this.#load()); const out = { added: 0, found: 0, ids: [] }, add = (r) => { if (r) { out.added += r.added; out.found += r.found; out.ids.push(...r.ids); } };
    for (const d of tree.dirs) if (d.handle) add(await this.#addRoot(d.handle)); add(await this.#addTree({ dirs: tree.dirs.filter(d => !d.handle), loose: tree.loose })); out.blocked = tree.blocked; if (tree.blocked.length) this.emit('error', { message: `This browser would not open the dropped folder "${tree.blocked[0]}". Use the Add Folder button for it.`, code: 'drop-blocked' }); return out;
  }
  /**
   * Clone Hero content: a directory handle, a File list, a DataTransfer, or nothing (opens the picker). Folders with
   * notes.chart / notes.mid, .sng and .zip are all accepted. Returns the ids of the imported charts.
   */
  async importChartFolder(input) {
    const r = !input ? await this.pickFolder() : input.kind === 'directory' ? await this.#addRoot(input) : input.items || input.dropEffect ? await this.addDrop(input) : await this.addFiles(input.length !== undefined ? input : [input]); return (r?.ids || []).filter(id => this.get(id)?.kind === 'chartfolder');
  }
  async #addTree({ dirs, loose }) {
    const out = { added: 0, found: 0, ids: [] }; let local = [];
    for (const f of loose) if (/\.zip$/i.test(f.name)) { try { const zip = await f.getFile(), byDir = new Map(); for (const e of await openZip(zip)) { if (e.name.startsWith('._') || !(isAudioName(e.name) || isChartName(e.name) || /\.(png|jpe?g)$/i.test(e.name))) continue; const p = splitPath(e.path).slice(0, -1).join('/') || f.name.replace(/\.zip$/i, ''); (byDir.get(p) || byDir.set(p, []).get(p)).push({ ...e, path: p + '/' + e.name }); } for (const [path, files] of byDir) local.push({ path, files }); } catch (e) { this.emit('error', { message: `${f.name}: ${e.message}` }); } }
    const rest = loose.filter(f => !/\.zip$/i.test(f.name)); for (const f of rest) if (f.size === undefined) { try { const x = await f.getFile(); f.size = x.size; f.mtime = x.lastModified; } catch { f.size = -1; } }
    if (rest.length) local.push({ path: '', files: rest.filter(f => f.size > 0) });
    for (const { path, files } of local) { const chart = isChartDir(files), p = path || files[0]?.name.replace(/\.[^.]+$/, '') || ''; const r = this.#ingest({ path: chart ? p : path, name: splitPath(p).pop() || '', audio: chart ? [] : files.filter(f => isAudioName(f.name)), chart: chart ? files : null, packs: files.filter(f => /\.sng$/i.test(f.name)), covers: [] }, null); out.added += r.added; out.found += r.ids.length; out.ids.push(...r.ids); }
    if (dirs.length) { const r = await this.#walk(dirs, null); out.added += r.added; out.found += r.found; out.ids.push(...r.ids); } else this.#settle();
    await this.#keepCopies(out.ids); return out;
  }
  async #keepCopies(ids) {
    const recs = ids.map(id => this.#recs.get(id)).filter(r => r?.src && !r.src.stored && !r.root); let total = 0; for (const r of recs) total += r.src.files ? r.src.files.reduce((a, f) => a + f.size, 0) : r.meta.size; if (!recs.length || !this.#store.persistent || recs.length > COPY_FILES || total > COPY_BYTES) return;
    for (const r of recs) { try { const v = r.src.files ? await Promise.all(r.src.files.map(async f => ({ name: f.name, size: f.size, blob: await f.getFile() }))) : await (r.src.file || r.src.sng).getFile(); await this.#store.put('files', 'audio:' + r.meta.id, v); r.src.kept = true; } catch { break; } } // quota: the songs still work until the tab closes
  }
  async #scanRoot(r) {
    if (r.scan) { await r.scan; } r.state = 'scanning'; this.#foldersChanged();
    r.scan = this.#walk([dirFromHandle(r.handle)], r.key); const out = await r.scan; r.scan = null; r.state = 'granted'; if (!out.aborted) { r.count = out.found; if (!out.errors) this.#forgetMissing(r.key, new Set(out.ids)); } this.#saveRoots(); this.#foldersChanged(); return out;
  }
  async #walk(dirs, rootKey) {
    const ctl = this.#scan ??= new AbortController(), out = { added: 0, found: 0, ids: [] };
    const r = await walk(dirs, { signal: ctl.signal, onDir: (d) => { const g = this.#ingest(d, rootKey); out.added += g.added; out.found += g.ids.length; out.ids.push(...g.ids); this.emit('progress', { phase: 'scan', done: out.found, total: 0, current: d.name }); } });
    if (this.#scan === ctl) this.#scan = null; this.#settle(); this.emit('progress', { phase: 'scan', done: out.found, total: out.found, current: '' }); return { ...out, errors: r.errors, aborted: r.aborted };
  }
  /** Turns one folder's files into songs. Known ids just get their file back. */
  #ingest({ path, name, audio, chart, packs, covers }, rootKey) {
    let added = 0; const ids = [], put = (id, src, make) => { let rec = this.#recs.get(id); if (!rec) { rec = { meta: { id, title: '', artist: '', album: '', duration: 0, analyzed: false, addedAt: Date.now(), ...make() }, tagV: 0 }; this.#recs.set(id, rec); added++; } rec.gone = false; if (rootKey || !rec.root) rec.src = src; rec.root = rootKey || rec.root; rec.meta.available = true; ids.push(id); this.#mark(id); if (rec.tagV !== TAGS || (rec.meta.kind === 'chartfolder' && rec.chartV !== IMPORT)) this.#queueTags(rec); return rec; };
    const cover = covers.find(c => !/small/i.test(c.name)) || covers[0];
    for (const f of audio) {
      let id = songId(f.path, f.size); if (!f.path.includes('/') && !this.#recs.has(id)) id = this.#byNameSize(f) || id;
      const rec = put(id, { file: f }, () => { const p = parseFilename(f.path, this.#known); return { kind: 'file', title: p.title, artist: p.artist, album: p.album, year: p.year, track: p.track }; }); Object.assign(rec.meta, { path: f.path, folder: splitPath(f.path).at(-2) || '', size: f.size }); rec.folderKey = path; rec.cover = cover;
    }
    if (chart) { const c = chart.find(f => /^notes\.(chart|midi?)$/i.test(f.name)) || chart.find(f => /\.chart$/i.test(f.name)), id = songId(path + '/notes', c.size), rec = put(id, { files: chart }, () => { const m = /^(.+?) - (.+?)(?:\s*\(([^()]+)\))?$/.exec(name); return { kind: 'chartfolder', title: m ? m[2] : name, artist: m ? m[1] : '', charter: m?.[3] || '' }; }); Object.assign(rec.meta, { path, folder: splitPath(path).at(-2) || '', size: chart.reduce((a, f) => a + f.size, 0) }); }
    for (const f of packs) { const rec = put(songId(f.path, f.size), { sng: f }, () => { const m = /^(.+?) - (.+?)(?:\s*\(([^()]+)\))?\.sng$/i.exec(f.name); return { kind: 'chartfolder', title: m ? m[2] : f.name.slice(0, -4), artist: m ? m[1] : '', charter: m?.[3] || '' }; }); Object.assign(rec.meta, { path: f.path, folder: splitPath(f.path).at(-2) || '', size: f.size }); }
    if (ids.length) this.#touch(ids); return { added, ids };
  }
  #byNameSize(f) { for (const r of this.#recs.values()) if (r.meta.size === f.size && r.meta.path?.split('/').pop() === f.name) return r.meta.id; return null; }
  /** After a scan the whole listing is known: artist names seen elsewhere settle ambiguous "A - B" file names. */
  #settle() {
    const recs = [...this.#recs.values()].filter(r => r.meta.kind === 'file' && !r.gone); this.#known = collectArtists(recs.map(r => r.meta.path));
    for (const r of recs) if (!r.tagV && r.src) { const p = parseFilename(r.meta.path, this.#known); for (const k of ['title', 'artist', 'album']) if (!r.lock?.includes(k)) r.meta[k] = p[k] || r.meta[k]; }
    for (const s of markDuplicates(recs.map(r => r.meta))) this.#mark(s.id); this.#touch();
  }
  #forgetMissing(rootKey, seen) { for (const r of this.#recs.values()) if (r.root === rootKey && !seen.has(r.meta.id) && !r.src?.stored && !r.src?.kept) { r.gone = true; r.src = null; r.meta.available = false; } this.#touch(); }
  /** Forgets a folder and its songs. Charts stay cached, so adding it back loses nothing. */
  async removeFolder(key) { this.#roots.delete(key); for (const [id, r] of this.#recs) if (r.root === key) { this.#recs.delete(id); this.#dirty.delete(id); this.#removed.add(id); } this.#store.del('handles', key).catch(() => { }); this.#saveRoots(); this.#foldersChanged(); this.#touch(); this.#scheduleFlush(); }
  remove(id) { const r = this.#recs.get(id); if (!r || r.meta.kind === 'demo') return; this.#recs.delete(id); this.#removed.add(id); this.#store.delMany('files', ['audio:' + id, 'mix:' + id]).catch(() => { }); this.#touch([id]); this.#scheduleFlush(); }
  /** Scans every reachable folder again. */
  rescan() { return Promise.all([...this.#roots.values()].filter(r => r.handle && r.state === 'granted').map(r => this.#scanRoot(r))); }

  // ---------------------------------------------------------------- background tag reading
  #queueTags(rec) { const { id } = rec.meta; if (this.#jobs.has(id)) return; this.#tagsTotal++; this.#jobs.add(id, () => this.#readTags(rec).finally(() => { this.#tagsDone++; this.emit('progress', { phase: 'tags', done: this.#tagsDone, total: this.#tagsTotal, current: rec.meta.title }); })); }
  #folderArtFor(k) { return this.#folderArt.get(k) || this.#folderArt.set(k, {}).get(k); }
  async #readTags(rec) {
    const { meta, src } = rec; if (!src || rec.gone) return; const known = this.#folderArtFor(rec.folderKey);
    try {
      if (meta.kind === 'chartfolder') { await this.#importChart(rec); return; }
      const file = src.stored ? await this.#store.get('files', 'audio:' + meta.id) : await src.file.getFile(); let cover; try { cover = rec.cover && !Object.keys(known).length ? await rec.cover.getFile() : undefined; } catch { }
      const r = await this.#jobs.run('file', { file, art: known, cover }); this.#applyTags(rec, r); if (r.art || r.artKey) { const key = r.art ? await this.#saveArt(r.art) : r.artKey; if (r.tags.pictureSize) { known[r.tags.pictureSize] = key; meta.pictureSize = r.tags.pictureSize; } rec.artKey = key; meta.artUrl = this.#art.get(key); }
      rec.tagV = TAGS; delete meta.problem;
    } catch (e) { if (e.name === 'NotAllowedError') return; rec.tagV = TAGS; if (e.name === 'NotFoundError') { meta.available = false; } else meta.problem = e.message; }
    this.#mark(meta.id); this.#touch([meta.id]);
  }
  #applyTags(rec, { tags: t }) {
    const m = rec.meta, free = (k) => !rec.lock?.includes(k); let title = cleanTag(t.title), artist = cleanTag(t.artist, 'artist') || cleanTag(t.albumArtist, 'artist'), album = cleanTag(t.album, 'album'); const p = parseFilename(m.path, this.#known);
    if (title && t.track) title = title.replace(new RegExp(`^0?${t.track}(?:\\s*[-._)]\\s*|\\s+)(?=\\D)`), ''); if (title && !artist && / - /.test(title)) { const q = parseFilename(title, this.#known); title = q.title; artist = q.artist; }
    if (free('title')) m.title = title || p.title || m.title; if (free('artist')) m.artist = artist || p.artist || ''; if (free('album')) m.album = album || p.album || ''; if (free('year')) m.year = t.year || t.yearOrig || p.year; if (free('genre')) m.genre = t.genre || '';
    m.track = t.track || p.track; m.disc = t.disc; m.albumArtist = cleanTag(t.albumArtist, 'artist') || undefined; if (t.duration > 0) m.duration = +t.duration.toFixed(3); m.kbps = t.kbps; m.format = t.format; if (t.bpm && !m.analyzed) m.bpm ??= t.bpm; if (t.drm) m.problem = 'Protected by DRM: browsers cannot play this purchase';
  }
  async #chartFiles(rec) {
    await this.#reach(rec); if (rec.src.stored) { const v = await this.#store.get('files', 'audio:' + rec.meta.id); return Array.isArray(v) ? { files: v.map(f => ({ name: f.name, size: f.size, getFile: async () => f.blob })) } : { sng: v }; }
    return rec.src.sng ? { sng: await rec.src.sng.getFile() } : { files: rec.src.files };
  }
  async #importChart(rec) {
    const { meta } = rec, { files, sng } = await this.#chartFiles(rec), job = { id: meta.id, sng };
    if (files) job.files = await Promise.all(files.filter(f => isChartName(f.name) || isAudioName(f.name) || /\.(png|jpe?g|webp)$/i.test(f.name)).map(async f => ({ name: f.name, size: f.size, file: await f.getFile() })));
    try {
      const r = await this.#jobs.run('chart', job); for (const [k, v] of Object.entries(r.meta)) if (v !== undefined && v !== '' && !rec.lock?.includes(k)) meta[k] = v; Object.assign(meta, { bpm: +r.chart.tempo.bpm.toFixed(1), rating: r.chart.rating, analyzed: true, charted: r.chart.charted, hasStems: r.stems.lead.length > 0 }); delete meta.problem; if (r.art) { rec.artKey = await this.#saveArt(r.art); meta.artUrl = this.#art.get(rec.artKey); } rec.stems = r.stems; rec.streams = r.streams; rec.chartV = IMPORT; rec.tagV = TAGS; await this.#store.put('charts', meta.id, { v: IMPORT, chart: r.chart, streams: r.streams }); this.#remember(meta.id, r.chart); return r.chart;
    } catch (e) { rec.tagV = TAGS; rec.chartV = IMPORT; meta.problem = e.message; return null; } finally { this.#mark(meta.id); this.#touch([meta.id]); }
  }
  async #saveArt({ key, blob }) { if (!this.#art.has(key)) { this.#addArt(key, blob); this.#store.put('files', 'art:' + key, blob).catch(() => { }); } return key; }
  #addArt(key, blob) { if (blob && !this.#art.has(key)) this.#art.set(key, URL.createObjectURL(blob)); }
  #tagsFinished() { if (!this.#tagsTotal) return; this.#tagsDone = this.#tagsTotal = 0; for (const s of markDuplicates(this.songs.filter(s => s.kind === 'file'))) this.#mark(s.id); this.#touch(); this.emit('progress', { phase: 'idle', done: 0, total: 0, current: '' }); }
  /** Songs on screen get their tags and art first. */
  prioritize(ids) { this.#jobs.prioritize(ids); }
  /** No disk reads, no storage writes, no tag parsing. Call when a song starts; resume() when it ends. */
  suspend() { this.#busy = true; this.#jobs.pause(true); }
  resume() { this.#busy = false; this.#jobs.pause(false); if (this.#dirty.size || this.#removed.size) this.#scheduleFlush(); }
  /** Stops scanning and tag reading. rescan() or the next launch picks up where it left off. */
  cancel() { this.#scan?.abort(); this.#scan = null; this.#jobs.clear(); this.#tagsFinished(); }

  // ---------------------------------------------------------------- playing
  #unreachable(rec) { const r = this.#roots.get(rec.root); return r && r.state !== 'granted' && r.state !== 'scanning' ? new LibraryError('permission', `The browser needs your OK to read "${r.name}" again.`) : new LibraryError('missing', `"${rec.meta.title}" is not where it used to be. Add its folder again.`); }
  /** Waits for a running scan to reach the song; from a click it first asks for the folder, so pressing play on a locked song just works. */
  async #reach(rec) {
    if (rec.src) return; const r = this.#roots.get(rec.root); if (r?.state === 'prompt' && r.handle && globalThis.navigator?.userActivation?.isActive) { try { if (await r.handle.requestPermission({ mode: 'read' }) === 'granted') this.#scanRoot(r); } catch { } }
    if (r?.scan) await new Promise(res => { const off = this.on('progress', () => { if (rec.src) { off(); res(); } }); r.scan.finally(() => { off(); res(); }); }); if (!rec.src) throw this.#unreachable(rec);
  }
  #need(id) { const r = this.#recs.get(id); if (!r) throw new LibraryError('unknown-song', 'This song is no longer in the library.'); return r; }
  /** The untouched file, for streaming very long mixes without loading them. Demo songs and stem mixes come back as WAV blobs. */
  async getBlob(id) {
    const rec = this.#need(id), { meta } = rec; if (meta.kind !== 'file') return new Blob([await this.getAudio(id)], { type: 'audio/wav' }); await this.#reach(rec); const { src } = rec;
    try { const f = src.stored ? await this.#store.get('files', 'audio:' + id) : await src.file.getFile(); if (!f) throw new LibraryError('missing', 'The stored copy is gone.'); return f; } catch (e) { if (e instanceof LibraryError) throw e; if (e.name === 'NotAllowedError') { const r = this.#roots.get(rec.root); if (r) { r.state = 'prompt'; this.#foldersChanged(); } throw this.#unreachable(rec); } meta.available = false; this.#touch([id]); throw new LibraryError(e.name === 'NotFoundError' ? 'missing' : 'read', e.name === 'NotFoundError' ? `"${meta.title}" has been moved or deleted.` : `Could not read "${meta.title}": ${e.message}`); }
  }
  /** @returns {Promise<ArrayBuffer>} a fresh, decodable buffer (safe to hand to decodeAudioData, which detaches it) */
  async getAudio(id, { onProgress } = {}) {
    const { meta } = this.#need(id); if (meta.kind === 'demo') return (await this.#demo(id, onProgress)).mix.slice(0); if (meta.kind === 'chartfolder') return this.#folderAudio(id);
    const b = await this.getBlob(id); try { return await b.arrayBuffer(); } catch (e) { throw new LibraryError('read', `Could not read "${meta.title}". The file may have changed on disk.`); }
  }
  /** Separate guitar and backing (they sum exactly to getAudio) for demo songs and charts with stems, else null. */
  async getStems(id) {
    const rec = this.#need(id), { meta } = rec; if (meta.kind === 'demo') { const { mix, lead } = await this.#demo(id), a = decodeWav16(mix), b = decodeWav16(lead); a.channels.forEach((x, k) => { const y = b.channels[k]; for (let i = 0; i < x.length; i++) x[i] -= y[i]; }); return { lead: lead.slice(0), backing: encodeWavFloat(a.channels, a.sampleRate) }; }
    if (meta.kind !== 'chartfolder') return null; const s = await this.#stems(rec); if (!s.lead.length) return null; const r = await mixStems(s, { split: true }); return { lead: r.lead, backing: r.backing };
  }
  async #stems(rec) { const { files, sng } = await this.#chartFiles(rec), list = files || (await openSng(sng)).files, streams = rec.streams || (await this.#store.get('charts', rec.meta.id))?.streams || {}; return pickStems(list, streams); }
  async #folderAudio(id) {
    const rec = this.#need(id), hit = await this.#store.get('files', 'mix:' + id).catch(() => null); if (hit) return hit; const s = await this.#stems(rec); if (!s.backing.length && !s.lead.length) throw new LibraryError('missing', 'This chart has no audio file.');
    if (s.backing.length + s.lead.length === 1) return (await (s.backing[0] || s.lead[0]).getFile()).arrayBuffer(); const r = await mixStems(s); this.#keepMix(id, r.mix); return r.mix.slice(0);
  }
  async #keepMix(id, mix) { try { const l = ((await this.#store.get('kv', 'library.mixes')) || []).filter(x => x !== id); l.push(id); await this.#store.put('files', 'mix:' + id, mix); while (l.length > 8) await this.#store.del('files', 'mix:' + l.shift()); await this.#store.put('kv', 'library.mixes', l); } catch { } }
  /** Renders (or finds) a demo song. The latest one stays in memory, all of them in IndexedDB. */
  async #demo(id, onProgress) {
    if (this.#audio.has(id)) return this.#audio.get(id); if (this.#rendering.has(id)) return this.#rendering.get(id);
    const p = (async () => { const key = `demo:${id}:${DEMO_VERSION}`; let r = await this.#store.get('files', key).catch(() => null); if (!r?.mix) { r = await renderDemo(id, { onProgress }); this.#store.put('files', key, r).catch(() => { }); this.#store.keys('files', `demo:${id}:`).then(k => this.#store.delMany('files', k.filter(x => x !== key))).catch(() => { }); } this.#audio.clear(); this.#audio.set(id, r); return r; })().finally(() => this.#rendering.delete(id)); this.#rendering.set(id, p); return p;
  }
  /** Warms a song's audio (demo render, stem mix) ahead of time, e.g. when it is highlighted. Never throws. */
  async prepare(id) { try { const m = this.get(id); if (m?.kind === 'demo') await this.#demo(id); } catch { } }

  // ---------------------------------------------------------------- charts and metadata
  #isAnalyzed(rec) { return rec.meta.kind === 'demo' || (rec.meta.kind === 'chartfolder' ? rec.chartV === IMPORT && !!rec.meta.rating : rec.chartV === this.analyserVersion); }
  /** Raising the analyser version makes every automatic chart stale at once; charts made by people stay. */
  setAnalyserVersion(v) { if (v === this.analyserVersion) return; this.analyserVersion = v; this.#charts.clear(); for (const r of this.#recs.values()) r.meta.analyzed = this.#isAnalyzed(r); this.#touch(); }
  #remember(id, chart) { this.#charts.delete(id); this.#charts.set(id, chart); while (this.#charts.size > 4) this.#charts.delete(this.#charts.keys().next().value); }
  /** @returns {Promise<import('../core/types.js').Chart|null>} null = not analysed yet, or analysed by an older version */
  async getChart(id) {
    const c = this.#charts.get(id); if (c) return c; const rec = this.#recs.get(id); if (rec?.meta.kind === 'demo') { const d = demoChart(id); this.#remember(id, d); return d; }
    const e = await this.#store.get('charts', id).catch(() => null); const want = rec?.meta.kind === 'chartfolder' ? IMPORT : this.analyserVersion; if (e?.chart && e.v === want) { this.#remember(id, e.chart); if (rec) rec.streams ??= e.streams; return e.chart; }
    return rec?.meta.kind === 'chartfolder' && rec.src ? this.#importChart(rec) : null;
  }
  /** Stores a chart and copies its facts (bpm, rating, length) onto the song. */
  async putChart(chart) {
    const rec = this.#recs.get(chart.songId), v = rec?.meta.kind === 'chartfolder' ? IMPORT : this.analyserVersion; this.#remember(chart.songId, chart);
    if (rec) { rec.chartV = v; Object.assign(rec.meta, { analyzed: true, bpm: +(+chart.tempo.bpm).toFixed(1), rating: chart.rating }); if (chart.duration > 0) rec.meta.duration = chart.duration; this.#mark(chart.songId); this.#touch([chart.songId]); } if (rec?.meta.kind !== 'demo') await this.#store.put('charts', chart.songId, { v, chart, streams: rec?.streams }).catch(() => { });
  }
  /** Swaps the density-based energy curve of an imported chart for the measured one. `audio` = AudioEngine.load().analysis */
  async enrich(id, audio) { const c = await this.getChart(id); if (!c || c.enriched || (c.source !== 'chart' && c.source !== 'midi')) return c; const e = { ...enrichChart(c, audio), enriched: true }; await this.putChart(e); return e; }
  /** Edits made here win over file tags from now on. */
  updateMeta(id, patch) { const r = this.#recs.get(id); if (!r) return null; const locked = EDITABLE.filter(k => k in patch && patch[k] !== r.meta[k]); if (locked.length) r.lock = [...new Set([...(r.lock || []), ...locked])]; const { id: _, ...p } = patch; Object.assign(r.meta, p); this.#mark(id); this.#touch([id]); return r.meta; }
  /** notes.chart text for Clone Hero / Moonscraper. */
  async exportChart(id) { const c = await this.getChart(id); if (!c) throw new LibraryError('missing', 'This song has no chart yet.'); return new Blob([chartToText(c, this.get(id) || {})], { type: 'text/plain' }); }
  /** A complete Clone Hero song folder (audio, notes.chart, song.ini) as a zip. */
  async exportChartZip(id) { const c = await this.getChart(id), m = this.get(id); if (!c) throw new LibraryError('missing', 'This song has no chart yet.'); let ab = await this.getAudio(id); if (!sniffAudio(ab) && globalThis.OfflineAudioContext) { const blob = new Blob([ab]); ab = (await mixStems({ lead: [], backing: [{ getFile: async () => blob }] })).mix; } const audio = new Uint8Array(ab), enc = new TextEncoder(), dir = `${m.artist || 'Unknown'} - ${m.title} (${NAME})`.replace(/[\\/:*?"<>|]/g, '_'); const name = 'song.' + (sniffAudio(ab) || m.path.split('.').pop().toLowerCase()); return makeZip([{ path: `${dir}/notes.chart`, data: enc.encode(chartToText(c, m, { musicStream: name })) }, { path: `${dir}/song.ini`, data: enc.encode(iniText(m, c)) }, { path: `${dir}/${name}`, data: audio }]); }

  // ---------------------------------------------------------------- bookkeeping
  #rebuild() { this.songs = [...this.#recs.values()].filter(r => !r.gone).map(r => r.meta); }
  #touch(ids) { if (ids) for (const id of ids) this.#changed.add(id); else this.#changed.add('*'); if (this.#changeT) return; this.#changeT = setTimeout(() => { this.#changeT = 0; const all = this.#changed.has('*'), l = [...this.#changed]; this.#changed.clear(); this.#rebuild(); this.emit('change', { ids: all ? null : l }); }, 90); }
  #mark(id) { this.#dirty.add(id); this.#scheduleFlush(); }
  #scheduleFlush() { if (this.#flushT || this.#busy) return; this.#flushT = setTimeout(() => { this.#flushT = 0; if (!this.#busy) this.#flush(); }, 1200); }
  #flush() {
    const put = [], del = [...this.#removed]; for (const id of this.#dirty) { const r = this.#recs.get(id); if (!r) continue; const m = { ...r.meta }; for (const k of EPHEMERAL) delete m[k]; put.push([id, { ...m, tagV: r.tagV, lock: r.lock, root: r.root, chartV: r.chartV, artKey: r.artKey, folderKey: r.folderKey }]); } this.#dirty.clear(); this.#removed.clear();
    return Promise.all([this.#store.putMany('meta', put), this.#store.delMany('meta', del)]).catch(e => console.warn('library save failed', e));
  }
  /** Resolves when pending changes are on disk. */
  flush() { clearTimeout(this.#flushT); this.#flushT = 0; return this.#flush(); }
}
/** Extension of the formats Clone Hero plays, '' for anything else (m4a, flac: converted to WAV on export). */
function sniffAudio(ab) { const b = new Uint8Array(ab, 0, Math.min(64, ab.byteLength)), s = String.fromCharCode(...b); return s.startsWith('OggS') ? s.includes('OpusHead') ? 'opus' : 'ogg' : s.startsWith('RIFF') ? 'wav' : s.startsWith('ID3') || b[0] === 255 && (b[1] & 0xe6) > 0xe0 ? 'mp3' : ''; }
/** @param {{analyserVersion?:number, demos?:boolean}} [opts] */
export const createLibrary = (opts) => new Library(opts);
