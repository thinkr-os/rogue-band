import { isAudioName } from './filename.js';
/**
 * One shape for every way files arrive. A Dir is {name, path, list(): Promise<{files:Entry[], dirs:Dir[]}>};
 * an Entry is {name, path, size?, getFile(): Promise<File>}. Sizes come from getFile(), which only stats the file.
 */
export const dirFromHandle = (h, path = h.name) => ({ name: h.name, path, handle: h, async list() { const files = [], dirs = []; for await (const c of h.values()) { if (c.name[0] === '.' || c.name[0] === '$') continue; if (c.kind === 'directory') dirs.push(dirFromHandle(c, path + '/' + c.name)); else files.push({ name: c.name, path: path + '/' + c.name, handle: c, getFile: () => c.getFile() }); } return { files, dirs }; } });
/** Legacy drag-and-drop entries (Firefox, Safari). */
export const dirFromEntry = (e, path = e.name) => ({ name: e.name, path, async list() { const files = [], dirs = [], rd = e.createReader(); for (; ;) { const part = await new Promise((res, rej) => rd.readEntries(res, rej)); if (!part.length) break; for (const c of part) if (c.isDirectory) dirs.push(dirFromEntry(c, path + '/' + c.name)); else files.push(entryFile(c, path + '/' + c.name)); } return { files, dirs }; } });
const entryFile = (e, path) => ({ name: e.name, path, getFile: () => new Promise((res, rej) => e.file(res, rej)) });
export const fromFile = (f, path = f.webkitRelativePath || f.name) => ({ name: f.name, path, size: f.size, file: f, getFile: async () => f });
/** <input webkitdirectory> gives a flat list: rebuild the tree so chart folders are recognised. */
export function dirsFromFiles(files) {
  const roots = new Map(), loose = [];
  for (const f of files) {
    const rel = f.webkitRelativePath || ''; if (!rel.includes('/')) { loose.push(fromFile(f)); continue; }
    const segs = rel.split('/'); segs.pop(); let level = roots, node, path = ''; for (const s of segs) { path = path ? path + '/' + s : s; node = level.get(s); if (!node) level.set(s, node = { name: s, path, files: [], kids: new Map() }); level = node.kids; } node.files.push(fromFile(f, rel));
  }
  const wrap = (n) => ({ name: n.name, path: n.path, list: async () => ({ files: n.files, dirs: [...n.kids.values()].map(wrap) }) }); return { dirs: [...roots.values()].map(wrap), loose };
}
/**
 * Drop handling. Must be called synchronously inside the drop event: the DataTransfer empties when the handler returns.
 * Prefers file system handles because those survive a restart.
 */
export async function fromDataTransfer(dt) {
  const items = [...(dt.items || [])].filter(i => i.kind === 'file'), plain = [...(dt.files || [])];
  const got = items.map(i => { let entry = null; try { entry = i.webkitGetAsEntry?.(); } catch { } let handle = null; try { handle = i.getAsFileSystemHandle?.()?.catch(() => null); } catch { } return { entry, handle, file: i.getAsFile?.() }; });
  if (!items.length) return { ...dirsFromFiles(plain), blocked: [] };
  const dirs = [], loose = [], blocked = [], within = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms, null))]);
  await Promise.all(got.map(async (g, i) => {
    let h = g.handle && await within(g.handle, 1200); const folder = h?.kind === 'directory' || g.entry?.isDirectory;
    if (!h && folder) { // the browser may be asking the user: only settle for the legacy entry when that can actually be read (never on file://)
      if (await within(canList(g.entry), 1000)) { dirs[i] = dirFromEntry(g.entry); return; } h = g.handle && await within(g.handle, 90000);
    }
    if (h?.kind === 'directory') dirs[i] = dirFromHandle(h); else if (folder) blocked.push(g.entry.name); else if (h) loose[i] = { name: h.name, path: h.name, handle: h, getFile: () => h.getFile() }; else if (g.file) loose[i] = fromFile(g.file);
  }));
  return { dirs: dirs.filter(Boolean), loose: loose.filter(Boolean), blocked };
}
const canList = (e) => new Promise(res => e.createReader().readEntries(() => res(true), () => res(false)));

const CHART = /^(notes|.*)\.(chart|mid|midi)$/i, PACK = /\.sng$/i;
export const isChartName = (n) => CHART.test(n) || /^song\.ini$/i.test(n);
/** A folder is one Clone Hero song when it has a chart file next to its audio. */
export const isChartDir = (files) => { const c = files.some(f => /\.chart$/i.test(f.name) || /^notes\.midi?$/i.test(f.name)); return c && files.some(f => isAudioName(f.name)); };

/**
 * Walks folders breadth-first. `onDir({path, audio, chart, packs, covers})` fires per folder with real names and sizes, so the
 * list fills while the walk is still running.
 */
export async function walk(roots, { signal, onDir, parallel = 3, maxDepth = 12 } = {}) {
  const queue = roots.map(d => ({ d, depth: 0 })); let active = 0, dirs = 0, errors = 0;
  const one = async ({ d, depth }) => {
    let l; try { l = await d.list(); } catch (e) { errors++; return; } if (signal?.aborted) return; dirs++;
    if (depth < maxDepth) for (const c of l.dirs) if (!/^(\$recycle\.bin|system volume information|__macosx|node_modules)$/i.test(c.name)) queue.push({ d: c, depth: depth + 1 });
    const chart = isChartDir(l.files), audio = chart ? [] : l.files.filter(f => isAudioName(f.name)), packs = l.files.filter(f => PACK.test(f.name));
    await Promise.all([...(chart ? l.files : audio), ...packs].map(async f => { if (f.size !== undefined) return; try { const file = await f.getFile(); f.size = file.size; f.mtime = file.lastModified; } catch { f.size = -1; } }));
    if (signal?.aborted) return; const covers = depth ? l.files.filter(f => /^(folder|cover|front|album(art)?(small|large)?.*)\.(jpe?g|png|webp)$/i.test(f.name)).sort((a, b) => /small/i.test(a.name) - /small/i.test(b.name)) : [];
    onDir({ path: d.path, name: d.name, audio: audio.filter(f => f.size > 0), chart: chart ? l.files.filter(f => f.size > 0) : null, packs: packs.filter(f => f.size > 0), covers });
  };
  await new Promise((res) => { const pump = () => { if (signal?.aborted && !active || !queue.length && !active) return res(); while (active < parallel && queue.length && !signal?.aborted) { active++; one(queue.shift()).finally(() => { active--; pump(); }); } }; pump(); });
  return { dirs, errors, aborted: !!signal?.aborted };
}
