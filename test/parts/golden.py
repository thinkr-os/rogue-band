"""Reference numbers for test/parts.test.mjs: python test/parts/golden.py <net.pt> <golden.json>. The signal is the one the test makes itself."""
import json, os, sys, numpy as np, torch
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import front
from train import Net
torch.set_num_threads(2); sr, sec = 24000, 2.4; t = np.arange(round(sr * sec)) / sr; x = np.zeros(len(t))
for at, f in [(.2, 110), (.7, 146.83), (1.2, 196), (1.7, 329.63)]:
    on = t > at
    for h in range(1, 7): x += np.where(on, np.sin(2 * np.pi * f * h * (t - at)) * np.exp(-np.maximum(t - at, 0) * (2 + h)) / h, 0)
x = torch.from_numpy((x * .2 + .05 * np.sin(2 * np.pi * 55 * t)).astype(np.float32))[None]
c = torch.load(sys.argv[1], weights_only=True); net = Net(c['c'], c['dil'], c['g'], c['k']); net.load_state_dict(c['net']); net.eval()
with torch.no_grad(): F = front.Front(sr)(x); g = front.gather(F, F); y, h = net(g); y, h = torch.sigmoid(y[0]), torch.sigmoid(h[0])
r = np.random.default_rng(4); T = g.shape[2]; f = lambda v: round(float(v), 5)
X = [[a, k, p, f(g[0, k, a, p])] for a, k, p in zip(r.integers(4, T - 4, 160).tolist(), r.integers(0, 48, 160).tolist(), r.integers(0, 72, 160).tolist())]
Y = [[a, w, p, f(y[w, a, p])] for a, w, p in zip(r.integers(0, T - 4, 200).tolist(), r.integers(0, 2, 200).tolist(), r.integers(10, 50, 200).tolist())]
hot = torch.nonzero(y[0] > .3).tolist()[:60]; Y += [[a, 0, p, f(y[0, a, p])] for a, p in hot if a < T - 4]; Y += [[a, 2, k, f(h[k, a])] for a in range(10, T - 4, 6) for k in range(3)]
json.dump(dict(sr=sr, sec=sec, step=c['step'], x=X, y=Y), open(sys.argv[2], 'w'), separators=(',', ':')); print(len(X), len(Y), 'loud onsets', len(hot))
