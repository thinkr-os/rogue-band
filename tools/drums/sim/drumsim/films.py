"""Filmed clips as the real tracker saw them, in the same shape as Sim.batch: from drumsim.films import films; for f in films('test/out/drums/sim/train1'): f['kp'], f['t'], f['hits'] ..."""
import glob, json, os
import numpy as np


def joints(path):
    """A .joints file of tools/drums/track.mjs: header, t (ms, 0 = first picture), ok, kp (n,17,3)."""
    with open(path, 'rb') as f: b = f.read()
    L = int.from_bytes(b[4:8], 'little'); h = json.loads(b[8:8 + L]); n = h['n']; o = 8 + L
    return h, np.frombuffer(b, '<f8', n, o), np.frombuffer(b, '<f4', n, o + 8 * n), np.frombuffer(b, '<f4', n * 51, o + 12 * n).reshape(n, 17, 3)


def films(folder, tracked=None, faulty=False):
    """Every film of a set that has been tracked: name, kp (T,17,3) from the real tracker, ok (T), t (T) seconds, dt, true (T,17,2), move (T,3) the camera's own movement (Camera.motion; zeros when it stood still), hits, taps, gestures, sections, meta, net.
    t is the clock of the labels. The .joints file and the .mp4 begin at 0 with their first picture, which the camera took up to one picture later: use this t, not theirs.
    A film whose .json has a `fault` (the picture came out wrong) is left out unless faulty=True."""
    for p in sorted(glob.glob(os.path.join(tracked or os.path.join(folder, 'j'), '*.joints'))):
        name = os.path.splitext(os.path.basename(p))[0]
        if not os.path.exists(os.path.join(folder, name + '.json')): continue
        with open(os.path.join(folder, name + '.json'), encoding='utf8') as f: m = json.load(f)
        if m.get('fault') and not faulty: continue
        h, tj, ok, kp = joints(p); z = np.load(os.path.join(folder, name + '.npz')); i = np.array(h['index']) if 'index' in h else np.arange(len(z['t']))
        if len(i) != len(kp) or (len(i) and i[-1] >= len(z['t'])): raise ValueError(f'{name}: {len(kp)} tracked pictures, {len(z["t"])} filmed')
        t = z['t'][i]; yield dict(name=name, kp=kp, ok=ok, t=t, dt=np.diff(t, prepend=t[0] - 1 / m['fps']), true=z['true'][i], move=z['move'][i] if 'move' in z else np.zeros((len(i), 3), 'f4'), hits=m['hits'], taps=m['taps'], gestures=m['gestures'], sections=m['sections'], meta=m, net=h['net'], tj=tj)
