"""Which way of putting the nets together works best? No GPU: works on the answers kept by test/stems-est.py.  python test/stems-mix.py <set-prefix,…> [part,…]
Table: SDR in dB per song and way (absent parts: how loud the false answer is, dB under the mix; closer to -inf is better). For the voice also:
sir  = how far the band that leaks into the voice lies under the voice (per second and frequency band, the answer is explained by voice + band, least squares)
hush = level of the answer in seconds where nobody sings, dB under the mix there"""
import sys, os, glob, math, importlib.util, numpy as np, torch
here = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('ev', here + '/stems-eval.py'); ev = importlib.util.module_from_spec(s); s.loader.exec_module(ev); torch.set_num_threads(3)
W = torch.hann_window(4096); st = lambda x: torch.stft(x, 4096, 1024, window=W, return_complex=True); un = lambda X, n: torch.istft(X, 4096, 1024, window=W, length=n)
def softer(a, b): A, B = st(a), st(b); return un(torch.where(A.abs() < B.abs(), A, B), a.shape[-1])   # per time and frequency the more careful of two answers
def louder(a, b): A, B = st(a), st(b); return un(torch.where(A.abs() > B.abs(), A, B), a.shape[-1])
def trust(a, b, secs=3.0):
    """Section by section: the more two answers agree, the more their mean is right; where they differ, the one that is closer to what both share wins."""
    A, B = st(a), st(b); S = torch.where(A.abs() < B.abs(), A, B); k = int(secs * 44100 / 1024) | 1; e = lambda X: torch.nn.functional.avg_pool1d((X.abs() ** 2).sum((0, 1))[None, None], k, 1, k // 2, count_include_pad=False)[0, 0] + 1e-9
    da, db = e(A - S), e(B - S); w = db / (da + db); return un(A * w + B * (1 - w), a.shape[-1])
GUITAR = {'g net': lambda e: e['g.guitar'], 'demucs': lambda e: e['b.guitar'], 'mean': lambda e: (e['g.guitar'] + e['b.guitar']) / 2, 'g+rest': lambda e: e['g.guitar'] + e['r.guitar'], 'softer': lambda e: softer(e['g.guitar'], e['b.guitar']), 'louder': lambda e: louder(e['g.guitar'], e['b.guitar']), 'trust': lambda e: trust(e['g.guitar'], e['b.guitar'])}
def other(p): return {'6 mix': lambda e: e['b.' + p], '6 rest': lambda e: e['r.' + p], '6 mean-rest': lambda e: e['m.' + p]}
VOICE = other('vocals')
WAYS = {'guitar': GUITAR, 'vocals': VOICE, 'drums': other('drums'), 'bass': other('bass')}
def voice(ref, band, est, mix):
    V, B, E = (st(x) for x in (ref, band, est)); T = V.shape[-1] // 43 * 43; fold = lambda X: X[..., :T].permute(1, 0, 2).reshape(2049, 2, -1, 43)
    edges = [0, 10, 20, 40, 80, 160, 320, 640, 2049]; v2 = b2 = 0.; V, B, E = map(fold, (V, B, E))
    for lo, hi in zip(edges, edges[1:]):
        v, b, e = (X[lo:hi].permute(2, 0, 1, 3).reshape(X.shape[2], -1) for X in (V, B, E)); vv, bb = (v.abs() ** 2).sum(1), (b.abs() ** 2).sum(1); vb = (v.conj() * b).sum(1); ve, be = (v.conj() * e).sum(1), (b.conj() * e).sum(1); det = (vv * bb - vb.abs() ** 2).clamp_min(1e-6 * (vv * bb).clamp_min(1e-12)); al, be_ = (bb * ve - vb * be) / det, (vv * be - vb.conj() * ve) / det; ok = (vv > 1e-4) & (bb > 1e-4); v2 += float((al.abs() ** 2 * vv)[ok].sum()); b2 += float((be_.abs() ** 2 * bb)[ok].sum())
    n = ref.shape[-1] // ev.SR * ev.SR; f = lambda x: (x[:, :n].reshape(2, -1, ev.SR) ** 2).sum((0, 2)); rv, rm, re_ = f(ref), f(mix), f(est); q = (rv < 1e-5 * rm.clamp_min(1e-3)) & (rm > 1)
    return 10 * math.log10(v2 / max(b2, 1e-9) + 1e-9), (10 * math.log10(float(re_[q].sum() / rm[q].sum()) + 1e-9) if q.sum() > 1 else float('nan'))
if __name__ == '__main__':
    songs = sorted(f for f in glob.glob(here + '/out/stems/eval/est/*.npz') if '.voice' not in f and 'tmp' not in f and any(os.path.basename(f).startswith(p) for p in sys.argv[1].split(','))); parts = sys.argv[2].split(',') if len(sys.argv) > 2 else list(WAYS)
    acc = {p: {w: [] for w in WAYS[p]} for p in parts}; more = {w: [] for w in WAYS['vocals']}; rows = {p: [] for p in parts}
    for f in songs:
        name = os.path.basename(f)[:-4]; ref = ev.load(ev.data + '/' + name); x = ref['mix']; z = np.load(f); e = {k: torch.from_numpy(z[k].astype(np.float32)) for k in z.files}; vf = f[:-4] + '.voice.npz'
        if os.path.exists(vf): z = np.load(vf); e.update({k: torch.from_numpy(z[k].astype(np.float32)) for k in z.files})
        for p in parts:
            if p not in ref: continue
            on = float((ref[p] ** 2).mean()) > 1e-3 * float((x ** 2).mean()); r = []
            for w, fn in WAYS[p].items():
                y = fn(e)
                if on: v = ev.sdr(ref[p], y); acc[p][w].append(v); r.append(f'{v:6.2f}')
                else: r.append(f'({10 * math.log10(float((y ** 2).mean() / (x ** 2).mean()) + 1e-9):4.0f})')
                if p == 'vocals' and on: more[w].append(voice(ref[p], x - ref[p], y, x))
            rows[p].append((name[:26], r))
    for p in parts:
        print(f'\n{p:26}', *(f'{w[:13]:>13}' for w in WAYS[p])); [print(f'{n:26}', *(f'{c:>13}' for c in r)) for n, r in rows[p]]
        if acc[p][next(iter(WAYS[p]))]: print(f'{"MEAN":26}', *(f'{np.mean(v):13.2f}' for v in acc[p].values())); print(f'{"WORST":26}', *(f'{min(v):13.2f}' for v in acc[p].values()))
        if p == 'vocals' and more['6 mix']: print(f'{"sir":26}', *(f'{np.mean([a for a, _ in v]):13.2f}' for v in more.values())); print(f'{"hush":26}', *(f'{np.nanmean([b for _, b in v]):13.1f}' for v in more.values()))
