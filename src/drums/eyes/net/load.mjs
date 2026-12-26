// Node side of the weights: the same bytes the page gets, read from disk. EYES_BODY / EYES_LIMB replace one network for experiments.
import fs from 'node:fs';
const here = (n) => new URL('./' + n, import.meta.url);
export function loadNets() { const nets = {}, names = []; for (const k of ['body', 'limb']) { const f = process.env['EYES_' + k.toUpperCase()] || here(k + '.eye'); if (f === 'none' || !fs.existsSync(f)) continue; const b = nets[k] = new Uint8Array(fs.readFileSync(f)); names.push(JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + new DataView(b.buffer, b.byteOffset).getUint32(4, true)))).name || k); } nets.name = names.join('+'); return nets; }
