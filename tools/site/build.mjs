// Puts the download page together: React, written out as plain HTML first so that it shows at once and without scripts, then brought to life in the browser.
//   npm run site                    → dist/site/
//   npm run site:dev                → http://localhost:8000, rebuilt and reloaded whenever something in site/ changes
//   options: --repo=owner/name --site=https://… --release=file.json (what GitHub says about the latest release)
// On GitHub the workflow fills these in by itself, so a fork's page points at the fork and shows the checksum of the fork's own zip.
import * as esbuild from 'esbuild'; import { createHash } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { createElement } from 'react'; import { renderToString } from 'react-dom/server'; import { villain, MODE_ART } from '../../src/ui/art/illustrations.js'; import { crewPoster } from '../../src/ui/band/art.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), at = (...p) => path.join(root, ...p), out = at('dist/site');
const o = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return i < 0 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)]; }));
const repo = o.repo || process.env.GITHUB_REPOSITORY || 'thinkr-os/rogue-band', site = (o.site || 'http://localhost:8000').replace(/\/+$/, '');
if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^https?:\/\/[\w.:\/-]+$/.test(site)) throw new Error('--repo=owner/name and --site=https://… please');

/** The zip people get from this page: its version, address, size and checksum. All four from one place, so they cannot disagree. */
function release() {
  if (o.release) {
    const r = JSON.parse(fs.readFileSync(path.resolve(o.release), 'utf8')), zip = r.assets.find((a) => a.name === 'rogue-band.zip');
    if (!zip || !/^sha256:[0-9a-f]{64}$/.test(zip.digest || '')) throw new Error('that release has no rogue-band.zip with a checksum');
    return { version: r.tag_name.replace(/^v/, ''), bytes: zip.size, sha256: zip.digest.slice(7), download: `https://github.com/${repo}/releases/download/${encodeURIComponent(r.tag_name)}/rogue-band.zip` };
  }
  const zip = at('dist/rogue-band.zip'), version = JSON.parse(fs.readFileSync(at('package.json'), 'utf8')).version;
  if (!fs.existsSync(zip)) throw new Error('No zip to link to. Run "npm run release" first, or pass --release=file.json');
  const bytes = fs.readFileSync(zip);
  return { version, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), download: `https://github.com/${repo}/releases/download/v${version}/rogue-band.zip` };
}
const { bytes, ...zip } = release(), models = JSON.parse(fs.readFileSync(at('tools/player/plan.json'), 'utf8')).reduce((n, p) => n + p.bytes, 0);
const info = { repo, name: repo.split('/')[1], ...zip, size: Math.round(bytes / 1e6), extra: Math.round(models / 1e7) * 10 };

/** The game starts its ear from inside the page. Here it gets a file of its own, which a strict security policy can allow by name. */
const workers = {
  name: 'workers',
  setup(b) {
    b.onResolve({ filter: /\?worker$/ }, (a) => ({ path: path.resolve(a.resolveDir, a.path.replace(/\?worker$/, '')), namespace: 'worker' }));
    b.onLoad({ filter: /.*/, namespace: 'worker' }, async (a) => {
      const r = await esbuild.build({ entryPoints: [a.path], bundle: true, write: false, format: 'iife', minify: true, target: 'es2022', absWorkingDir: root }), name = `ear-${createHash('sha256').update(r.outputFiles[0].contents).digest('hex').slice(0, 8)}.js`;
      fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, name), r.outputFiles[0].contents);
      return { contents: `export default (o) => new Worker(new URL(${JSON.stringify('./' + name)}, import.meta.url), o);` };
    });
  },
};

/** After every bundle: the page itself, with its first screenful already in it. */
const page = {
  name: 'page',
  setup(b) {
    b.onEnd(async (r) => {
      if (r.errors.length) return;
      const made = Object.entries(r.metafile.outputs), of = (entry) => path.basename(made.find(([, v]) => v.entryPoint === entry)[0]);
      const ssr = await esbuild.build({ entryPoints: [at('site/src/App.jsx')], bundle: true, write: false, format: 'esm', platform: 'node', packages: 'external', jsx: 'automatic', external: ['*/song.js'], absWorkingDir: root });
      const file = at('dist/.page.mjs'); fs.writeFileSync(file, ssr.outputFiles[0].contents); const { App } = await import(pathToFileURL(file) + '?' + Date.now()); fs.rmSync(file);
      const markup = renderToString(createElement(App, { info })); if (/ style="/.test(markup)) throw new Error('style="…" is blocked by the page\'s own security policy; put it in style.css');
      const fill = { REPO: repo, SITE: site, CSS: of('site/style.css'), JS: of('site/src/main.jsx'), APP: markup, INFO: JSON.stringify(info).replaceAll('<', '\\u003c') };
      const html = fs.readFileSync(at('site/index.html'), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in fill)) throw new Error('nothing to fill in for ' + k); return fill[k]; });
      for (const m of html.matchAll(/(?:src|href|srcset|poster)="((?:media|fonts)\/[^"]+|[\w-]+\.(?:css|js))"/gi)) if (!fs.existsSync(path.join(out, m[1]))) throw new Error('missing: ' + m[1]);
      fs.writeFileSync(path.join(out, 'index.html'), html);
      console.log(`${new Date().toISOString().slice(11, 19)} dist/site for ${repo} ${info.version} at ${site}: page ${(html.length / 1024).toFixed(0)} KB, ${made.map(([k, v]) => `${path.basename(k)} ${(v.bytes / 1024).toFixed(0)} KB`).join(', ')}`);
    });
  },
};

fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
fs.cpSync(at('site/media'), path.join(out, 'media'), { recursive: true }); fs.cpSync(at('src/ui/fonts'), path.join(out, 'fonts'), { recursive: true }); fs.copyFileSync(at('assets/icon/rogue-band.svg'), path.join(out, 'media/icon.svg')); fs.writeFileSync(path.join(out, '.nojekyll'), '');
/** The game's two-ink drawings as files, in the inks of the paper they hang on (src/ui/css/base.css). */
const print = (name, art, [paper, key, spot]) => fs.writeFileSync(path.join(out, `media/${name}.svg`), art.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replaceAll('var(--i0)', paper).replaceAll('var(--i1)', key).replaceAll('var(--i2)', spot));
const BONE = ['#eadfc7', '#16130f', '#d92512'], KRAFT = ['#ecd3a8', '#17110a', '#bb1e0d'], RED = ['#f3e7d0', '#1a0b08', '#f3b53a'];
print('poster', villain(), BONE); print('mode-tour', MODE_ART.heist(), KRAFT); print('mode-quick', MODE_ART.quickplay(), RED); print('mode-come', MODE_ART.takeover(), BONE); print('mode-shed', MODE_ART.practice(), BONE);
globalThis.document = { createElement: () => ({ set innerHTML(v) { this.firstElementChild = { innerHTML: v.replace(/^<svg[^>]*>|<\/svg>$/g, '') }; } }) }; print('mode-band', crewPoster(), BONE); delete globalThis.document; // this one takes its icons out of drawn elements
const dev = !!o.serve, options = {
  absWorkingDir: root, entryPoints: ['site/src/main.jsx', 'site/style.css'], bundle: true, splitting: true, format: 'esm', outdir: out, entryNames: dev ? '[name]' : '[name]-[hash]', chunkNames: '[name]-[hash]', target: ['es2022', 'chrome111', 'safari16.4', 'firefox114'], minify: !dev, metafile: true, jsx: 'automatic', external: ['media/*', 'fonts/*'], logLevel: 'warning', legalComments: 'linked',
  define: { 'process.env.NODE_ENV': JSON.stringify(dev ? 'development' : 'production') }, banner: dev ? { js: "new EventSource('/esbuild').addEventListener('change', () => location.reload());" } : { js: `/* Rogue Band. Copyright (C) 2026 thinkr-os and contributors. GPL-3.0-or-later. https://github.com/${repo} */` }, plugins: [workers, page],
};
if (dev) { const c = await esbuild.context(options); await c.watch(); const { port } = await c.serve({ servedir: out, port: +o.port || 8000 }); console.log(`http://localhost:${port}`); }
else await esbuild.build(options).catch((e) => { console.error(e.message); process.exit(1); });
