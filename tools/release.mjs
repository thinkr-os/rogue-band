// Builds what players download: node tools/release.mjs [--version=1.0.0] → dist/rogue-band.zip and dist/SHA256SUMS.txt
// Nothing in it depends on the date or the machine, so anybody can check the files in a release against the code.
import * as esbuild from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => path.join(root, ...p), read = (p) => fs.readFileSync(at(p), 'utf8'), dist = at('dist');
const version = process.argv.slice(2).find(a => a.startsWith('--version='))?.slice(10).replace(/^v/, '') || JSON.parse(read('package.json')).version;

/** A zip with every file in it packed, dated 1980 so that the date never changes the result. */
export function zip(files) {
  const parts = [], dir = []; let pos = 0; const add = (b) => { parts.push(b); pos += b.length; };
  for (const [name, data] of files) {
    const n = Buffer.from(name, 'utf8'), body = zlib.deflateRawSync(data, { level: 9 }), h = Buffer.alloc(26); h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE(0x21, 8); h.writeUInt32LE(zlib.crc32(data), 10); h.writeUInt32LE(body.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(n.length, 22);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(0o100644 * 65536, 6); tail.writeUInt32LE(pos, 10); dir.push(Buffer.concat([Buffer.from('504b01021403', 'hex'), h, tail, n])); add(Buffer.concat([Buffer.from('504b0304', 'hex'), h, n])); add(body);
  }
  const start = pos; dir.forEach(add); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(pos - start, 12); end.writeUInt32LE(start, 16); add(end); return Buffer.concat(parts);
}
/** Each file says whose it is and where its code lives, because files get passed around without the rest of the zip. */
const signed = (html) => Buffer.from(html.replace(/^(<!doctype html>\s*)/i, () => `<!doctype html>\n<!--\n  ROGUE BAND ${version}. Copyright (C) 2026 thinkr-os and contributors.\n  Free software under the GNU General Public License, version 3 or later: https://www.gnu.org/licenses/gpl-3.0.html\n  It comes WITHOUT ANY WARRANTY. Parts by other people: licenses/THIRD-PARTY.txt\n  The source code of this version: https://github.com/${process.env.GITHUB_REPOSITORY || 'thinkr-os/rogue-band'}/tree/v${version}\n-->\n`));
/** Markdown for people who open it in Notepad. */
const plain = (md) => md.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '').replace(/^#+ (.+)$/gm, (_, t) => t.toUpperCase());
const font = (file, family, weight) => `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${fs.readFileSync(at('src/ui/fonts', file)).toString('base64')})}`;
export async function setupPage() {
  const js = (await esbuild.build({ entryPoints: [at('tools/player/setup.js')], bundle: true, write: false, format: 'iife', minify: true, target: 'chrome120', legalComments: 'none' })).outputFiles[0].text.replace(/<\/(script)/gi, '<\\/$1');
  return read('tools/player/setup.src.html').replace('/*FONTS*/', () => font('GrenzeGotisch.woff2', 'Grenze Gotisch', '100 900') + font('BigShoulders.woff2', 'Big Shoulders', '100 900') + font('BigShouldersStencil.woff2', 'Big Shoulders Stencil', '100 900')).replace('/*SCRIPT*/', () => js);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(dist, { recursive: true }); execFileSync(process.execPath, [at('tools/build.mjs'), '--out=dist/game.html'], { cwd: root, stdio: 'inherit' });
  const crlf = (s) => Buffer.from(s.replace(/\r?\n/g, '\r\n').replace(/\{\{VERSION\}\}/g, version)), D = 'Rogue Band/', files = [
    [D + 'READ ME FIRST.txt', crlf(read('tools/player/READ ME FIRST.txt'))], [D + 'ROGUE BAND.html', signed(fs.readFileSync(at('dist/game.html'), 'utf8'))], [D + 'Full band setup.html', signed(await setupPage())],
    [D + 'LICENSE.txt', crlf(read('LICENSE'))], [D + 'LEGAL.txt', crlf(plain(read('LEGAL.md')))], [D + 'licenses/THIRD-PARTY.txt', crlf(read('THIRD-PARTY.md'))], [D + 'licenses/Apache-2.0.txt', crlf(read('licenses/Apache-2.0.txt'))],
    ...fs.readdirSync(at('src/ui/fonts')).concat(fs.readdirSync(at('src/render/highway/fonts'))).filter(f => f.endsWith('.OFL.txt')).sort().map(f => [D + 'licenses/fonts/' + f, crlf(fs.readFileSync(at(fs.existsSync(at('src/ui/fonts', f)) ? 'src/ui/fonts' : 'src/render/highway/fonts', f), 'utf8'))])];
  const z = zip(files); fs.writeFileSync(path.join(dist, 'rogue-band.zip'), z); fs.unlinkSync(path.join(dist, 'game.html')); const sum = crypto.createHash('sha256').update(z).digest('hex'); fs.writeFileSync(path.join(dist, 'SHA256SUMS.txt'), `${sum}  rogue-band.zip\n`); console.log(`rogue-band.zip ${version}: ${(z.length / 1e6).toFixed(1)} MB, sha256 ${sum}`);
}
