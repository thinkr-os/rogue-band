// What the Woodshed still needs in src/app.js, as an exact edit. The rest is in already: src/main.js makes the trainer, src/app.js attaches it to every song and has train(plan).
//   node test/woodshed-wiring.mjs            says what is in and what still fits
//   node test/woodshed-wiring.mjs --apply    makes the edit in src/ (the integrator's decision: that file is not the Woodshed's)
//   node test/woodshed-wiring.mjs --copy     writes edited copies of app.js and main.js to test/out/woodshed/app/, for test/woodshed-app.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** [file, why, old, new] */
export const EDITS = [
  ['src/app.js', 'training: the neck shows no notes in rounds played by ear, and grey ones while the band shows how it goes', `this.#highway?.attach(0, s, { slot: 0, count: 1, rival: false, look: this.profile?.look?.(), trainer: T });`, `this.#highway?.attach(0, T.view(s), { slot: 0, count: 1, rival: false, look: this.profile?.look?.() });`],
];
/** What has to be there already. */
const HAVE = [['src/main.js', 'createTrainer('], ['src/main.js', 'analyzeSong: (id) => app.analyse(id)'], ['src/app.js', 'trainer: modules.trainer'], ['src/app.js', 'async train(plan)'], ['src/app.js', 'this.trainer?.attach(s,'], ['src/app.js', `this.trainer.tick()`], ['src/app.js', `T.on('summary'`], ['src/app.js', 'this.trainer?.save?.()']];
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
/** The edited text of a file. An edit that is in already is left alone; an anchor that is gone or not unique throws. */
export function wire(file, text) { const did = []; for (const [f, why, a, b] of EDITS) { if (f !== file) continue; if (text.includes(b)) { did.push(['in already', why]); continue; } const n = text.split(a).length - 1; if (n !== 1) throw new Error(`${file}: "${why}" fits ${n} times: ${a.slice(0, 90)}`); text = text.replace(a, () => b); did.push(['still to do', why]); } return { text, did }; }
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const apply = process.argv.includes('--apply'), copy = process.argv.includes('--copy'), out = []; for (const [f, s] of HAVE) console.log(`${read(f).includes(s) ? 'there  ' : 'MISSING'}  ${f}  ${s}`);
  for (const f of ['src/main.js', 'src/app.js']) { const r = wire(f, read(f)); out.push([f, r.text, r.did.some(d => d[0] !== 'in already')]); for (const [s, why] of r.did) console.log(`${s}  ${f}  ${why}`); }
  if (apply) for (const [f, t, changed] of out) if (changed) fs.writeFileSync(path.join(ROOT, f), t);
  if (copy) { const dir = path.join(ROOT, 'test/out/woodshed/app'); fs.mkdirSync(dir, { recursive: true }); for (const [f, t] of out) fs.writeFileSync(path.join(dir, path.basename(f)), t.replace(/from '\.\/(?!app\.js)/g, `from '../../../../src/`)); }
}
