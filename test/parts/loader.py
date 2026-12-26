"""Batches for train.py, made in worker processes that never import torch. The material sits in one memory-mapped file (python test/parts/loader.py <data root> [sets] [name])."""
import json, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import data
SR, FPS, NP, P0, SECS = 24000, 80, 72, 24, 4.5
NEED = int(SECS * SR * 1.35) + 64

def pack(root, sets, name='pack'):
    out, items, at = open(f'{root}/parts/{name}.i16', 'wb'), [], 0
    for kind, it in dict(synth=lambda: data.synth(root + '/parts/synth'), guitarset=lambda: data.guitarset(root + '/dl/parts-guitarset'), slakh=lambda: data.slakh(root), gtechs=lambda: data.gtechs(root + '/dl/parts-gtechs')).items():
        if kind not in sets: continue
        k = 0
        for x, n, i in it(): x.tofile(out); items.append(dict(at=at, n=len(x), notes=np.round(n.astype(float), 4).tolist(), **i)); at += len(x); k += 1
        print(kind, k, flush=True)
    json.dump(items, open(f'{root}/parts/{name}.json', 'w')); print(len(items), 'items', at / SR / 3600, 'hours')

def labels(notes, start, ratio, fs, shift, T):
    """all targets on the frame grid of the resampled clip"""
    on, snd, mask, hd, hm = np.zeros((T, NP), np.float32), np.zeros((T, NP), np.float32), np.ones((T, NP), np.float32), np.zeros((3, T), np.float32), np.zeros((3, T), np.float32); hm[0] = 1; g = np.arange(T, dtype=np.float32); k = SR / ratio / fs * FPS
    A, E = (notes[:, 0] - start / SR) * k, (notes[:, 0] + notes[:, 1] - start / SR) * k; P = np.round(notes[:, 2] + shift).astype(int) - P0
    for i in np.nonzero((E > 0) & (A < T - 1))[0]:
        a, e, p, f = float(A[i]), float(E[i]), int(P[i]), int(notes[i, 3]); i0, i1 = max(0, int(a) - 3), min(T, int(a) + 5)
        if i1 > i0 and a > -3:
            bump = np.exp(-.5 * ((g[i0:i1] - a) / .85) ** 2); hd[0, i0:i1] = np.maximum(hd[0, i0:i1], bump)
            if f == 4: hm[0, i0:i1] = .2
            if 0 <= p < NP:
                if f == 3: mask[max(0, i0 - 1):i1 + 3, p] = 0
                else:
                    on[i0:i1, p] = np.maximum(on[i0:i1, p], bump)
                    if f == 4: mask[i0:i1, p] = np.minimum(mask[i0:i1, p], .3)
            c = int(round(a))
            if f != 5 and 0 <= c < T: s = slice(max(0, c - 1), c + 2); hd[1, s] = float(f == 1); hd[2, s] = float(f in (2, 3)); hm[1:, s] = .5
        if 0 <= p < NP and f != 3: snd[max(0, int(math.ceil(a))):max(0, min(T, int(e) + 1)), p] = 1
    return on, snd, mask, hd, hm

class Bank:
    def __init__(self, root, rng, sets=None, name='pack'):
        self.rng, self.x, items = rng, [], []
        for k, one in enumerate(name.split(',')): self.x.append(np.memmap(f'{root}/parts/{one}.i16', np.int16, 'r')); items += [dict(i, x=k) for i in json.load(open(f'{root}/parts/{one}.json'))]
        items = [i for i in items if not sets or i['set'] in sets]
        for i in items:
            i['notes'] = np.array(i['notes'], np.float32).reshape(-1, 4)
            i['notes'][:, 0] -= dict(gtechs=.021, guitarset=.011).get(i['set'], 0)   # both were written down by pickups that hear a string this much later than it sounds
        syn = {id(i) for i in [j for j in items if j['set'] == 'synth'][-108:]}; tracks = sorted({i['track'] for i in items if i['track']}); hold = set(tracks[-max(1, len(tracks) // 6):]) if tracks else set()
        held = lambda i: i['test'] or id(i) in syn or i['track'] in hold; self.val = [i for i in items if held(i) and (len(i['notes']) > 3 or i['set'] == 'nets') and not i['bleed']]; items = [i for i in items if not held(i)]; self.hold = sorted(hold); self.setup(items); self.p = {k: v for k, v in dict(synth=.45, guitarset=.25, slakh=.2, gtechs=.15, nets=.9).items() if k in self.by}
    def setup(self, items):
        self.bleed = [i for i in items if i['bleed']] or getattr(self, 'bleed', []); self.pitched = [i for i in items if not i['bleed'] and (len(i['notes']) > 3 or i['set'] == 'nets')]; self.plain = [i for i in self.pitched if i['set'] != 'nets'] or self.pitched; self.by, self.tracks = {}, {}
        for i in self.pitched: self.by.setdefault(i['set'], []).append(i)
        for i in items:
            if i['track']: self.tracks.setdefault(i['track'], []).append(i)
    def pick(self, l): return l[int(self.rng.integers(len(l)))]
    def cut(self, it, a, n):
        a = int(a); o = np.zeros(n, np.float32); s, e = max(0, a), min(it['n'], a + n)
        if e > s: o[s - a:e - a] = self.x[it['x']][it['at'] + s:it['at'] + e]
        return o / 32768
    def one(self, need=NEED):
        r = self.rng; k = r.choice(list(self.p), p=np.array(list(self.p.values())) / sum(self.p.values())); it = self.pick(self.by[k]); tr = self.tracks.get(it['track']) if it['track'] else None; n = it['notes']; off = lambda a: np.array([a / SR, 0, 0, 0], np.float32)
        at = float(r.choice(n[:, 0])) * SR - r.uniform(.1, .9) * need if r.random() < .9 and len(n) else r.uniform(0, it['n']); x, notes, rest = self.cut(it, at, need), [n - off(at)], np.zeros(need, np.float32)
        if it['set'] == 'nets': return x, self.cut(dict(it, at=it['mix']), at, need) - x, notes[0], it   # taken apart by a real net already: the rest is what the mix has more
        def norm(y): s = math.sqrt(float((y * y).mean())); return y * (.1 / s) if s > 1e-4 else y
        if tr and r.random() < .75:
            for o in tr:
                if o is not it: rest += self.cut(o, at, need)
        else:
            for o in [self.pick(self.bleed) if self.bleed and r.random() < .8 else None, self.pick(self.bleed) if self.bleed and r.random() < .4 else None, self.pick(self.plain) if r.random() < .55 else None, self.pick(self.plain) if r.random() < .25 else None]:
                if o: rest += norm(self.cut(o, r.uniform(0, max(1, o['n'] - need)), need)) * 10 ** (r.uniform(-9, 4) / 20)
        if r.random() < .12:   # two players in one stem: a solo over a riff
            o = self.pick(self.by[k] if not tr else [i for i in tr if len(i['notes']) > 3])
            if o is not it: b = at if tr else r.uniform(0, max(1, o['n'] - need)); x = norm(x) + norm(self.cut(o, b, need)) * 10 ** (r.uniform(-6, 3) / 20); notes.append(o['notes'] - off(b))
        return x, rest, np.concatenate(notes), it
    def batch(self, B, need=NEED):
        r = self.rng; items = [self.one(need) for _ in range(B)]; fs = (22050, 24000)[int(r.integers(2))]; T = int(int(SECS * fs) / fs * FPS); sh = np.round(r.uniform(-3, 3, B)) + r.uniform(-.35, .35, B); ratio = 2 ** (sh / 12) * SR / fs
        lab = [np.stack(v) for v in zip(*(labels(b[2], 32., ratio[i], fs, sh[i], T) for i, b in enumerate(items)))]
        dist = np.array([b[3]['set'] in ('guitarset', 'gtechs') and r.random() < .5 or (b[3]['set'] == 'slakh' and 'Guitar' in b[3]['kind'] and r.random() < .3) for b in items])
        return dict(fs=fs, ratio=ratio, dist=dist, real=np.array([b[3]['set'] == 'nets' for b in items]), t=np.stack([b[0] for b in items]), s=np.stack([b[1] for b in items]), lab=lab)

def work(root, seed, B, sets, q, name):
    try: import ctypes; ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x40)
    except Exception: pass
    b = Bank(root, np.random.default_rng(seed), sets, name)
    while True: q.put(b.batch(B))
if __name__ == '__main__': pack(sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else 'synth,guitarset,slakh,gtechs').split(','), *sys.argv[3:4])
