"""Folds the batch norms of a checkpoint and writes the weights as 16 bit integers into a module. python test/parts/export.py <net.pt> <out.js>"""
import base64, json, sys, numpy as np, torch
c = torch.load(sys.argv[1], weights_only=True); n = {k: v.float().cpu().numpy() for k, v in c['net'].items()}; C, L = c['c'], len(c['dil'])
def fold(w, b): g = n[b + '.weight'] / np.sqrt(n[b + '.running_var'] + 1e-5); return n[w + '.weight'][:, :, 0, 0] * g[:, None], n[b + '.bias'] - n[b + '.running_mean'] * g
T = {}; T['w0'], T['b0'] = fold('i', 'ib')
for i in range(L): T[f'd{i}'] = np.concatenate([n[f't.{i}.weight'][:, 0, :, 0], n[f'p.{i}.weight'][:, 0, 0, :]], 1); T[f'p{i}'], T[f'q{i}'] = fold(f'w.{i}', f'b.{i}')
T['wh'], T['bh'] = n['h.weight'][:, :, 0, 0], n['h.bias']; T['g0'], T['gb'], T['h0'], T['hb'] = n['g0.weight'][:, :, 0], n['g0.bias'], n['h0.weight'], n['h0.bias']
shapes, scale, data = [], {}, []
for k, a in T.items(): s = float(np.abs(a).max()) / 32767 or 1e-9; shapes.append([k, int(a.size)]); scale[k] = float(f'{s:.8g}'); data.append(np.round(a.ravel() / s).astype('<i2'))
m = dict(c=C, dil=c['dil'], g=c['g'], k=c['k'], step=c['step'], shapes=shapes, scale=scale, data=base64.b64encode(np.concatenate(data).tobytes()).decode())
open(sys.argv[2], 'w', newline='\n').write('/** Weights of the note ears, written by test/parts/export.py. Trained from scratch on rendered instruments and CC BY 4.0 recordings: see LICENSE.md. */\nexport const MODEL = ' + json.dumps(m, separators=(',', ':')) + ';\n'); print(sum(s for _, s in shapes), 'weights', len(m['data']) // 1024, 'KB')
