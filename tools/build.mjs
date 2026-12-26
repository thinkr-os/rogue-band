// Bundles src/ into ONE self-contained index.html that runs from file:// (double-click).
// - no ES modules at runtime (Chrome blocks them on file://), everything is an inlined classic script
// - `import x from './foo.worker.js?worker'`  -> factory: x() returns a Worker started from a Blob URL
// - `import url from './foo.worklet.js?worklet'` -> string source; use workletUrl(source) from core/blob.js
// - `import txt from './foo.css'` / './x.txt' -> string
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const entry = path.resolve(root, args.entry || 'src/main.js');
const out = path.resolve(root, args.out || 'index.html');
const template = path.resolve(root, args.template || 'src/index.template.html');
const minify = !args.dev;

const inlineSub = (kind) => ({
  name: 'inline-' + kind,
  setup(b) {
    const re = new RegExp('\\?' + kind + '$');
    b.onResolve({ filter: re }, a => ({ path: path.resolve(a.resolveDir, a.path.replace(re, '')), namespace: 'inline-' + kind }));
    b.onLoad({ filter: /.*/, namespace: 'inline-' + kind }, async a => {
      const r = await esbuild.build({ entryPoints: [a.path], bundle: true, write: false, format: 'iife', minify, target: 'chrome120', loader: { '.css': 'text' }, metafile: true, absWorkingDir: root });
      const src = r.outputFiles[0].text;
      const watchFiles = Object.keys(r.metafile.inputs).map(f => path.resolve(root, f));
      const contents = kind === 'worker'
        ? `const src=${JSON.stringify(src)};let url;export default function(opts){url??=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));return new Worker(url,opts);}`
        : `export default ${JSON.stringify(src)};`;
      return { contents, loader: 'js', watchFiles };
    });
  }
});

// exactly `import 'three'` -> the webgpu build, so core + addons share ONE copy of three (subpaths untouched)
const oneThree = {
  name: 'one-three',
  setup(b) { b.onResolve({ filter: /^three$/ }, a => b.resolve('three/webgpu', { kind: a.kind, resolveDir: a.resolveDir })); }
};

const emit = {
  name: 'emit-html',
  setup(b) {
    b.onEnd(r => {
      if (r.errors.length) return;
      const js = r.outputFiles.find(f => f.path.endsWith('.js')).text.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
      const html = fs.readFileSync(template, 'utf8').replace('<!--BUNDLE-->', () => `<script>\n${js}\n</script>`);
      // write-then-rename so a parallel reader never sees half a file
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const tmp = out + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, html); fs.renameSync(tmp, out);
      console.log(`${new Date().toISOString().slice(11, 19)} built ${path.relative(root, out)} ${(html.length / 1048576).toFixed(2)} MB`);
    });
  }
};

const opts = {
  absWorkingDir: root, entryPoints: [entry], bundle: true, write: false, outfile: 'bundle.js',
  format: 'iife', target: 'chrome120', minify, keepNames: false, legalComments: 'none',
  loader: { '.css': 'text', '.txt': 'text', '.glsl': 'text', '.woff2': 'dataurl', '.png': 'dataurl' },
  define: { __DEV__: JSON.stringify(!!args.dev) },
  plugins: [oneThree, inlineSub('worker'), inlineSub('worklet'), emit],
  logLevel: 'warning'
};
if (args.watch) { const c = await esbuild.context(opts); await c.watch(); console.log('watching'); }
else await esbuild.build(opts).catch(() => process.exit(1));
