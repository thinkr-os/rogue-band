// Writes src/analysis/parts/kernel.wasm.js: two SIMD loops, generated as WebAssembly text and assembled with wabt (Apache-2.0, build time only).
// Run: node test/parts/kernel.mjs <folder that has node_modules/wabt>
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const wabt = await createRequire(path.resolve(process.argv[2], 'x.js'))('wabt')();
const R = 6, ROW = 320, range = (n) => Array.from({ length: n }, (_, i) => i);
const wat = `(module (import "e" "m" (memory 1))
;; out[c][p] = relu(b[c] + sum_f w[c][f] x[f][p]) + res[c][p]     72 pitches, rows of 80 floats
(func (export "pw") (param $out i32) (param $w i32) (param $b i32) (param $x i32) (param $C i32) (param $F i32) (param $res i32) (param $relu i32)
  (local $f i32) (local $q i32) (local $wp i32) (local $xp i32) (local $s v128) ${range(R).map(i => `(local $a${i} v128)`).join(' ')}
  (loop $c
    (local.set $q (i32.const 0))
    (loop $k
      ${range(R).map(i => i ? `(local.set $a${i} (local.get $a0))` : `(local.set $a0 (v128.load32_splat (local.get $b)))`).join('\n      ')}
      (local.set $f (local.get $F)) (local.set $wp (local.get $w)) (local.set $xp (i32.add (local.get $x) (local.get $q)))
      (loop $l
        (local.set $s (v128.load32_splat (local.get $wp)))
        ${range(R).map(i => `(local.set $a${i} (f32x4.add (local.get $a${i}) (f32x4.mul (local.get $s) (v128.load offset=${i * 16} (local.get $xp)))))`).join('\n        ')}
        (local.set $wp (i32.add (local.get $wp) (i32.const 4))) (local.set $xp (i32.add (local.get $xp) (i32.const ${ROW})))
        (br_if $l (local.tee $f (i32.sub (local.get $f) (i32.const 1)))))
      (if (local.get $relu) (then (local.set $s (v128.const f32x4 0 0 0 0)) ${range(R).map(i => `(local.set $a${i} (f32x4.max (local.get $a${i}) (local.get $s)))`).join(' ')}))
      (if (local.get $res) (then ${range(R).map(i => `(local.set $a${i} (f32x4.add (local.get $a${i}) (v128.load offset=${i * 16} (i32.add (local.get $res) (local.get $q)))))`).join(' ')}))
      ${range(R).map(i => `(v128.store offset=${i * 16} (i32.add (local.get $out) (local.get $q)) (local.get $a${i}))`).join('\n      ')}
      (br_if $k (i32.lt_u (local.tee $q (i32.add (local.get $q) (i32.const ${R * 16}))) (i32.const 288))))
    (local.set $w (i32.add (local.get $w) (i32.shl (local.get $F) (i32.const 2)))) (local.set $b (i32.add (local.get $b) (i32.const 4))) (local.set $out (i32.add (local.get $out) (i32.const ${ROW})))
    (if (local.get $res) (then (local.set $res (i32.add (local.get $res) (i32.const ${ROW})))))
    (br_if $c (local.tee $C (i32.sub (local.get $C) (i32.const 1))))))
;; per channel: five frames weighted into a row, then nine neighbours along the pitch axis. w[c] = 5 + 9 weights
(func (export "dw") (param $out i32) (param $t i32) ${range(5).map(i => `(param $x${i} i32)`).join(' ')} (param $w i32) (param $C i32) (local $q i32) ${range(9).map(i => `(local $w${i} v128)`).join(' ')}
  (loop $c
    ${range(5).map(i => `(local.set $w${i} (v128.load32_splat offset=${i * 4} (local.get $w)))`).join(' ')}
    (local.set $q (i32.const 0))
    (loop $k (v128.store (i32.add (local.get $t) (local.get $q)) ${range(5).reduce((a, i) => { const m = `(f32x4.mul (local.get $w${i}) (v128.load (i32.add (local.get $x${i}) (local.get $q))))`; return a ? `(f32x4.add ${a} ${m})` : m; }, '')})
      (br_if $k (i32.lt_u (local.tee $q (i32.add (local.get $q) (i32.const 16))) (i32.const 288))))
    ${range(9).map(i => `(local.set $w${i} (v128.load32_splat offset=${20 + i * 4} (local.get $w)))`).join(' ')}
    (local.set $q (i32.const 0))
    (loop $k (v128.store (i32.add (local.get $out) (local.get $q)) ${range(9).reduce((a, i) => { const m = `(f32x4.mul (local.get $w${i}) (v128.load offset=${i * 4} (i32.sub (i32.add (local.get $t) (local.get $q)) (i32.const 16))))`; return a ? `(f32x4.add ${a} ${m})` : m; }, '')})
      (br_if $k (i32.lt_u (local.tee $q (i32.add (local.get $q) (i32.const 16))) (i32.const 288))))
    ${range(5).map(i => `(local.set $x${i} (i32.add (local.get $x${i}) (i32.const ${ROW})))`).join(' ')}
    (local.set $w (i32.add (local.get $w) (i32.const 56))) (local.set $out (i32.add (local.get $out) (i32.const ${ROW})))
    (br_if $c (local.tee $C (i32.sub (local.get $C) (i32.const 1)))))))`;
const m = wabt.parseWat('kernel.wat', wat, { simd: true }); m.validate(); const { buffer } = m.toBinary({});
const out = path.resolve(import.meta.dirname, '../../src/analysis/parts/kernel.wasm.js');
fs.writeFileSync(out, `// Built by test/parts/kernel.mjs, which holds the source. Two SIMD loops, ${buffer.length} bytes.\nexport default '${Buffer.from(buffer).toString('base64')}';\n`); console.log(buffer.length, 'bytes');
