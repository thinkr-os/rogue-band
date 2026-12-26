"""What do 8-bit weights cost? Held-out people, half of them in motion, on the CPU: PyTorch against our WASM runner, with 8-bit and with 16-bit weights, each against the true joints.
python test/drums-eyes/int8.py <run.pt> <photos folder> [people]     (Node must be on the PATH)"""
import sys, os, json, subprocess, numpy as np, torch
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import rtm, aug, export
torch.set_num_threads(3); pt, folder = sys.argv[1:3]; n = int(sys.argv[3]) if len(sys.argv) > 3 else 96; q = torch.load(pt, map_location='cpu', weights_only=False); body = q['kind'] == 'body'; hw = tuple(q['hw']); m = rtm.Eye(q['size'], q['K'], hw, q['mult']); m.load_state_dict(q['net']); m.eval(); T = aug.Photos(folder, test=True); torch.manual_seed(5)
ids = T.ids[np.linspace(0, len(T.ids) - 1, n).astype(int)]; X, U, C, Z, O = [], [], [], [], []
with torch.no_grad():
    for i in range(0, n, 16):
        im, kp, ed = T.batch(ids[i:i + 16], 'cpu'); s = float(i // 16 % 2)
        x, u, c, z = aug.body_batch(im, kp, ed, hw, train=False, strength=s, hard=.7) if body else aug.limb_batch(im, kp, ed, torch.arange(len(im)) % 4, hw, train=False, strength=s, hard=.7)
        o = m(x); X.append(x); U.append(u); C.append(c); Z.append(z / aug.scale_of(kp) * 50); O.append(torch.cat([o[0].flatten(1), o[1].flatten(1)], 1))
X, U, C, Z, O = [torch.cat(v) for v in (X, U, C, Z, O)]; D = 'test/out/drums/eyes/nets/int8-' + os.path.basename(pt)[:-3]; os.makedirs(D, exist_ok=True); X.permute(0, 2, 3, 1).contiguous().numpy().astype('<f4').tofile(D + '/x.f32'); K = q['K']; W2, H2 = hw[1] * 2, hw[0] * 2
def joints(o): px, py = rtm.decode(o[:, :K * W2].reshape(-1, K, W2))[0], rtm.decode(o[:, K * W2:].reshape(-1, K, H2))[0]; return torch.stack([px, py], -1) - .5
JS = "import fs from 'node:fs'; import { Kernel, Net } from './src/drums/eyes/net/net.js'; const [f, x, o] = process.argv.slice(1), k = await Kernel.create('relaxed'), net = new Net(k, new Uint8Array(fs.readFileSync(f))), b = fs.readFileSync(x), a = new Float32Array(b.buffer, b.byteOffset, b.length / 4), n = net.shape[0] * net.shape[1] * 3, out = []; for (let i = 0; i < a.length; i += n) { k.f(net.input, n).set(a.subarray(i, i + n)); net.run(); for (const q of [0, 1]) out.push(Buffer.from(new Float32Array(net.output(q)).buffer)); } fs.writeFileSync(o, Buffer.concat(out));"
good = (C > .5) & (U.abs().max(-1).values < .5); ref = joints(O); sh = lambda e: ' '.join(f'{v:.2f}' for v in np.percentile(e[good].numpy(), [50, 90, 99])); err = lambda p, t: (p - t).norm(dim=-1) * Z[:, None]
print(n, 'people,', int(good.sum()), 'joints; all in cm at 50, 90, 99 %'); print('PyTorch            to the truth', sh(err(ref, U)))
for name, wide in (('16-bit', 1 << 40), ('8-bit ', 20000)):
    f = f'{D}/{name.strip()}.eye'; mb = export.export(m, f, wide, K=K, beta=10, win=4) / 1e6; subprocess.run(['node', '--input-type=module', '-e', JS, f, D + '/x.f32', D + '/o.f32'], check=True); p = joints(torch.from_numpy(np.fromfile(D + '/o.f32', '<f4')).reshape(n, -1)); print(name, f'({mb:.1f} MB) to the truth', sh(err(p, U)), '| to PyTorch', sh(err(p, ref)))
