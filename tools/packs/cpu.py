"""Pack for browsers without WebGPU: onnxruntime-web (one WASM thread) and the Demucs graph without weights.  python tools/packs/cpu.py <onnxruntime-web.tgz> <demucs checkpoint> <out.bin>
Layout: uint32 header length, JSON {name: [first byte after the header, length]}, the files."""
import sys, os, json, struct, tarfile, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import htdemucs
tgz, ck, dst = sys.argv[1:4]; files = {}
with tarfile.open(tgz) as t:
    for name, inside in (('ort.mjs', 'package/dist/ort.wasm.bundle.min.mjs'), ('ort.wasm', 'package/dist/ort-wasm-simd-threaded.wasm')): files[name] = t.extractfile(inside).read()
with tempfile.TemporaryDirectory() as d: g = os.path.join(d, 'g.onnx'); htdemucs.export(ck, g); files['graph.onnx'] = open(g, 'rb').read()
h, at = {}, 0
for k, v in files.items(): h[k] = [at, len(v)]; at += len(v) + (-len(v) % 16)
j = json.dumps(h).encode(); j += b' ' * (-(len(j) + 4) % 16)
with open(dst, 'wb') as f:
    f.write(struct.pack('<I', len(j)) + j)
    for v in files.values(): f.write(v + b'\0' * (-len(v) % 16))
print({k: len(v) for k, v in files.items()})
