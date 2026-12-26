"""Runs the nets over the test songs and keeps what they answer, so that ways to combine them can be tried without a GPU (test/stems-mix.py).
  python test/stems-est.py <set-prefix,…>   -> test/out/stems/eval/est/<song>.npz: half floats at 44.1 kHz, <net>.<part>
g = the guitar net on the mix.  b = six-source Demucs on the mix.  r = the same on what the guitar net left over.  m = the same on the mix without the mean of both guitars.
With --more, afterwards -> <song>.voice.npz: the four-source Demucs on the mix (v); the voice of the one tuned for voices on the mix (t) and on what the guitar net left over (s)."""
import sys, os, glob, time, importlib.util, numpy as np, torch
here = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('ev', here + '/stems-eval.py'); ev = importlib.util.module_from_spec(s); s.loader.exec_module(ev); out = here + '/out/stems/eval/est'; os.makedirs(out, exist_ok=True)
try: import psutil; psutil.Process().nice(psutil.IDLE_PRIORITY_CLASS)
except Exception: pass
def turn(): # one GPU job of mine at a time: a browser run (any run*.log without END) goes first
    while any('for a browser slot' in (t := open(f, errors='replace').read()) and '\nEND' not in t for f in glob.glob(here + '/out/stems/logs/run*.log')): time.sleep(2)
nets = {}
def net(k): nets[k] = nets.get(k) or ev.MODELS[k](); turn(); return nets[k]
for d in (d for p in sys.argv[1].split(',') for d in sorted(glob.glob(f'{ev.data}/{p}*')) if os.path.exists(d + '/mix.f32')):
    f = f'{out}/{os.path.basename(d)}.npz'
    if '--more' in sys.argv:
        v = f[:-4] + '.voice.npz'
        if os.path.exists(v) or not os.path.exists(f): continue
        t = time.time(); x = ev.load(d)['mix']; z = np.load(f); g, b = (torch.from_numpy(z[k].astype(np.float32)) for k in ('g.guitar', 'b.guitar')); o = {f'{k}.{p}': a.numpy().astype(np.float16) for k, y in (('v', x),) for p, a in net('4s')(y).items() if p != 'other'}; np.savez(v + '.tmp.npz', **o, **{k + '.vocals': net('ftv')(y)['vocals'].numpy().astype(np.float16) for k, y in (('t', x), ('s', x - g))}); os.replace(v + '.tmp.npz', v); print(os.path.basename(v), round(time.time() - t, 1), 's', flush=True); continue
    if os.path.exists(f): continue
    t = time.time(); x = ev.load(d)['mix']; o = {}; put = lambda k, r: o.update({f'{k}.{p}': v.numpy().astype(np.float16) for p, v in r.items()}) or r
    g = put('g', net('melgtr1.25')(x))['guitar']; b = put('b', net('6s')(x)); put('r', net('6s')(x - g)); mean = (g + b['guitar']) / 2; put('m', net('6s')(x - mean))
    np.savez(f + '.tmp.npz', **o); os.replace(f + '.tmp.npz', f); print(os.path.basename(d), round(time.time() - t, 1), 's', flush=True)
