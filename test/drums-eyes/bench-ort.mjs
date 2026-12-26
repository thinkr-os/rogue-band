// CPU time of the candidate networks in onnxruntime-web (one thread, WASM SIMD), as it would run in the page. node test/drums-eyes/bench-ort.mjs <dl folder>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const D = path.resolve(process.argv[2]); const ort = await import(pathToFileURL(D + '/npm-onnxruntime-web/package/dist/ort.wasm.min.mjs').href);
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = pathToFileURL(D + '/npm-onnxruntime-web/package/dist/').href;
const find = (d) => fs.readdirSync(d, { recursive: true }).filter(f => f.endsWith('end2end.onnx')).map(f => path.join(d, f))[0];
for (const [n, h, w] of [['dwpose-t', 256, 192], ['dwpose-s', 256, 192], ['rtmdet-nano', 320, 320], ['yolox-tiny', 416, 416]]) {
  let f; try { f = find(path.join(D, n)); } catch { } if (!f) { console.log(n, 'missing'); continue; }
  const s = await ort.InferenceSession.create(fs.readFileSync(f), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const x = { [s.inputNames[0]]: new ort.Tensor('float32', new Float32Array(3 * h * w), [1, 3, h, w]) }; const t = [];
  for (let i = 0; i < 25; i++) { const a = performance.now(); await s.run(x); t.push(performance.now() - a); } t.sort((a, b) => a - b);
  console.log(n, 'min', t[0].toFixed(1), 'median', t[12].toFixed(1), 'ms');
}
