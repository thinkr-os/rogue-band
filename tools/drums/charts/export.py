"""python export.py <run/best.pt> <out.js> : folds the batch norms into the weights, rounds them to int8 per output and writes the module the game ships."""
import sys, json, base64, struct, os
import numpy as np, torch
from model import Ears, NC, BANDS, load
def pack(W, b):
    """W [outputs, inputs]"""
    s = np.abs(W).max(1) / 127 + 1e-12; q = np.clip(np.round(W / s[:, None]), -127, 127).astype(np.int8); return s.astype('<f4').tobytes() + b.astype('<f4').tobytes() + q.T.tobytes(), q * s[:, None]
def layers(m):
    """[(weights [out, in], bias)] in the order net.js reads them; depthwise layers are [channels, 5]"""
    n = lambda t: t.detach().cpu().double().numpy(); o = []
    def bn(W, b): g = n(b.weight) / np.sqrt(n(b.running_var) + b.eps); return W * g.reshape(-1, *[1] * (W.ndim - 1)), n(b.bias) - n(b.running_mean) * g
    W, b = bn(n(m.c1.weight), m.b1); o.append((W.reshape(len(W), -1), b)); W, b = bn(n(m.c2.weight), m.b2); o.append((W.transpose(0, 2, 3, 1).reshape(len(W), -1), b))
    W, b = bn(n(m.f.weight)[..., 0], m.b3); C = m.cfg['c2']; o.append((W.reshape(len(W), C, BANDS // 4).transpose(0, 2, 1).reshape(len(W), -1), b))
    for t in m.t: W, b = bn(n(t.dw.weight)[:, 0], t.b1); o.append((W, b)); W, b = bn(n(t.pw.weight)[..., 0], t.b2); o.append((W, b))
    o.append((n(m.h.weight)[..., 0], n(m.h.bias))); return o
def write(m, path, extra):
    raw = b''.join(pack(W, b)[0] for W, b in layers(m)); c = m.cfg; js = dict(cfg=dict(w=c['w'], c1=c['c1'], c2=c['c2'], dil=c['dil'], bands=BANDS, out=NC * 3), **extra)
    open(path, 'w', newline='\n').write('// Written by tools/drums/charts/export.py. Do not edit: train again and export.\nexport default { ...' + json.dumps(js) + ", data: '" + base64.b64encode(raw).decode() + "' };\n"); print(path, os.path.getsize(path), 'bytes')
if __name__ == '__main__':
    s = load(sys.argv[1]); m = Ears(**s['cfg']); m.load_state_dict(s['m']); m.eval(); from score import NAMES
    r = s["res"]; th = {n: r["snareonly" if n == "snare" else n]["th"] for n in NAMES}; th.update(json.loads(sys.argv[3]) if len(sys.argv) > 3 else {})
    write(m, sys.argv[2], dict(th=th, run=os.path.basename(os.path.dirname(sys.argv[1])), step=s['step']))
