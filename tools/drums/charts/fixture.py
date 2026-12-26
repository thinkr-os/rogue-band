"""python fixture.py <best.pt> : reference numbers for test/drums-chart.test.mjs, from the Python front end and PyTorch with the int8 weights that ship."""
import json, sys, os, numpy as np, torch
from front import features, BANDS
from model import Ears, NC, load
rate = 32000; n = rate * 2; t = np.arange(n) / rate; u = t % .25; x = (.3 * np.sin(2 * np.pi * 220 * t) + .5 * np.sin(2 * np.pi * 55 * u) * np.exp(-u * 12) + .2 * np.sin(2 * np.pi * 6100 * t) * np.exp(-((t % .125) * 60))).astype(np.float32); f = features(x, rate)
s = load(sys.argv[1]); m = Ears(**s['cfg']); m.load_state_dict(s['m']); m.eval()
with torch.no_grad():   # rounded per output to int8, as export.pack() does: the scale of the batch norm that follows cancels out
    for w in [m.c1.weight, m.c2.weight, m.f.weight, m.h.weight] + [w for t in m.t for w in (t.dw.weight, t.pw.weight)]: s8 = w.abs().amax(tuple(range(1, w.ndim)), keepdim=True) / 127 + 1e-12; w.copy_((w / s8).round().clamp(-127, 127) * s8)
T = 200; i = np.arange(T * BANDS); X = (1.2 + np.sin(i * .37) * .8 + ((i % 1117) < 56)).astype(np.float32).reshape(1, T, BANDS)
with torch.no_grad(): y = torch.cat(m(torch.from_numpy(X)), -1)[0].numpy()
json.dump(dict(rate=rate, frames={str(k): [round(float(v), 4) for v in f[k]] for k in (3, 25, 26, 88, 150)}, net={str(k): [round(float(v), 4) for v in y[k]] for k in (0, 40, 111, 199)}), open(os.path.join(os.path.dirname(__file__), '..', '..', '..', 'test', 'drums-chart.fixture.json'), 'w'))
