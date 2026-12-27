"""python tools/drums/train/fixture.py      → test/drums-strike.sound.json.gz: three simulated soundchecks and ten seconds of playing after each, for the tests (joints and the tips of the sticks as whole numbers of 1/12000 picture height)"""
import base64, gzip, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from data import ROOT
from checked import DIR, plan
O = []; want = {('30', False), ('60', False), ('30', True)}
for i in range(400):
    f = os.path.join(DIR, f'p{i:04d}.npz')
    if not os.path.exists(f): break
    z = np.load(f); m = json.loads(str(z['meta']))[0]; key = (f'{m["fps"]:.0f}', bool(m['lefty']))
    if key not in want or m['view'] != 'feet' or (m['held'] != 'none') != (key[0] == '60'): continue      # one of the three holds sticks
    P = plan(m['lefty']); t = z['t'][0]; end = P['end'] / 1000 + .5; k = t < end + 11.5; h = z['hits']; h = h[h[:, 7] > 0]; q = h[(h[:, 4] > end) & (h[:, 4] < end + 11)]
    if m['fps'] == 60: k &= (t < 1e9)
    want.discard(key); O.append(dict(name=f'{key[0]} fps{" left-handed" if key[1] else ""}', aspect=m['aspect'], end=end * 1000, meant=[[round(float(x[5]) * 1000, 1), int(x[2])] for x in q], plan=P, t=[round(float(x) * 1000, 2) for x in t[k]], kp=base64.b64encode(np.clip(np.round(z['kp'][0][k] * 12000), -32768, 32767).astype('<i2').tobytes()).decode(), tip=base64.b64encode(np.clip(np.round(z['tip'][0][k] * 12000), -32768, 32767).astype('<i2').tobytes()).decode()))
p = os.path.join(ROOT, 'test/drums-strike.sound.json.gz'); open(p, 'wb').write(gzip.compress(json.dumps(O).encode(), 9, mtime=0)); print([o['name'] for o in O], os.path.getsize(p) // 1024, 'KB')
