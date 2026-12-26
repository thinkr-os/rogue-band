"""Bake-off: how well each candidate finds known parts.  python test/stems-eval.py <model,model…> <set-prefix,…>  -> table + test/out/stems/eval/<model>.json
Score: SDR = 10 log10(sum ref^2 / sum (ref-est)^2) over whole songs (the "global SDR" of MVSEP/SDX), and the median over 1 s frames where the part plays."""
import sys, os, json, time, glob, math, numpy as np, torch
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); sys.path.insert(0, os.path.join(root, 'tools/packs')); dl = os.path.join(root, 'test/out/band/dl'); data = os.path.join(root, 'test/out/stems/data')
from scipy.signal import resample_poly
SR = 44100; torch.set_num_threads(4)
def load(d):
    out = {}
    for f in glob.glob(d + '/*.f32'):
        x = np.fromfile(f, np.float32).reshape(2, -1); rate = 44100 if os.path.exists(d + '/44100') else 48000
        out[os.path.basename(f)[:-4]] = torch.from_numpy(resample_poly(x, 147, 160, axis=1).astype(np.float32) if rate == 48000 else x)
    return out
def chunks(fn, x, C, step, stems, fade=None):
    """Overlap-add with a trapezoid window, reflected borders."""
    n = x.shape[-1]; pad = C - step; fade = fade or min(C // 10, pad); y = torch.nn.functional.pad(x[None], (pad, pad + C), mode='reflect' if n > pad + C else 'constant')[0]; win = torch.ones(C); win[:fade] = torch.linspace(0, 1, fade); win[-fade:] = torch.linspace(1, 0, fade); acc = torch.zeros(stems, 2, y.shape[-1]); wt = torch.zeros(y.shape[-1])
    for a in range(0, n + pad, step):
        o = fn(y[:, a:a + C]).cpu(); acc[..., a:a + C] += o * win; wt[a:a + C] += win
    return (acc / wt.clamp_min(1e-6))[..., pad:pad + n]
def demucs(name, shifts=0, overlap=.25):
    from demucs.htdemucs import HTDemucs; from safetensors import safe_open; from fractions import Fraction
    with safe_open(f'{dl}/{name}', 'pt') as f: md = f.metadata(); sd = {k: f.get_tensor(k).float() for k in f.keys()}
    kw = json.loads(md['kwargs']); s = kw['segment']; kw['segment'] = Fraction(s['numerator'], s['denominator']) if isinstance(s, dict) else s; m = HTDemucs(**kw).cuda().eval(); m.load_state_dict(sd); C = int(m.segment * SR); names = [{'piano': 'keys'}.get(s, s) for s in kw['sources']]
    @torch.no_grad()
    def run(x):
        mono = x.mean(0); mu, sd_ = mono.mean(), mono.std() + 1e-8; z = (x - mu) / sd_
        f = lambda c: m(c[None].cuda())[0]; o = chunks(f, z, C, int(C * (1 - overlap)), len(names), fade=int(C * overlap)); return {n: o[i] * sd_ + (mu if False else 0) for i, n in enumerate(names)}
    return run
def melgtr(overlap=2, dtype=torch.float16):
    from roformer import mel_guitar; m = mel_guitar(f'{dl}/becruily-guitar/becruily_guitar.ckpt', dtype=dtype); C = 485100; return lambda x: {'guitar': chunks(m, x, C, int(C / overlap), 1)[0]}
def sw(overlap=2):
    from roformer import bs_sw; m = bs_sw(f'{dl}/bssw/bs_roformer_sw.safetensors', dtype=torch.float16); C = 588800; return lambda x: {n: o for n, o in zip(['bass', 'drums', 'other', 'vocals', 'guitar', 'keys'], chunks(m, x, C, int(C / overlap), 6))}
MODELS = {'6s': lambda: demucs('demucs/5c90dfd2.safetensors'), '4s': lambda: demucs('demucs/955717e8.safetensors'), 'ftv': lambda: demucs('demucs-ft/04573f0d.safetensors'), 'melgtr': melgtr, 'melgtr1.25': lambda: melgtr(1.25), 'sw': sw, 'sw1.25': lambda: sw(1.25)}
def sdr(r, e): return 10 * math.log10((float((r ** 2).sum()) + 1e-8) / (float(((r - e) ** 2).sum()) + 1e-8))
def framed(r, e):
    n = r.shape[-1] // SR * SR; a = (r[:, :n].reshape(2, -1, SR) ** 2).sum((0, 2)); b = ((r - e)[:, :n].reshape(2, -1, SR) ** 2).sum((0, 2)); on = a > max(float(a.max()) * 1e-3, 1e-3); return float((10 * torch.log10((a + 1e-8) / (b + 1e-8)))[on].median()) if on.any() else float('nan')
if __name__ == '__main__':
    try: import psutil; psutil.Process().nice(psutil.IDLE_PRIORITY_CLASS)
    except Exception: pass
    models, sets = sys.argv[1].split(','), sys.argv[2].split(',') if len(sys.argv) > 2 else ['']; songs = sorted(d for d in glob.glob(data + '/*') if any(os.path.basename(d).startswith(s) for s in sets) and os.path.exists(d + '/mix.f32')); os.makedirs(root + '/test/out/stems/eval', exist_ok=True)
    for name in models:
        f = f'{root}/test/out/stems/eval/{name}.json'; res = json.load(open(f)) if os.path.exists(f) else {}; run = None
        for d in songs:
            key = os.path.basename(d)
            if key in res and '--again' not in sys.argv: continue
            run = run or MODELS[name](); s = load(d); t = time.time(); e = run(s['mix']); torch.cuda.synchronize(); dt = time.time() - t; row = {'seconds': round(s['mix'].shape[-1] / SR, 1), 'took': round(dt, 2)}
            if 'rest' in s and 'other' in e: e['rest'] = e['other'] + e.get('keys', 0)
            if 'instr' in s: e['instr'] = s['mix'] - e['vocals'] if 'vocals' in e else None
            for p in s:
                if p == 'mix' or e.get(p) is None: continue
                r = float((s[p] ** 2).mean()); lvl = 10 * math.log10(r / float((s['mix'] ** 2).mean()) + 1e-9); row[p] = [round(sdr(s[p], e[p]), 2), round(framed(s[p], e[p]), 2), round(lvl, 1)] if lvl > -40 else ['absent', round(10 * math.log10(float((e[p] ** 2).mean()) / float((s['mix'] ** 2).mean()) + 1e-9), 1)]
            res[key] = row; json.dump(res, open(f, 'w'), indent=1); print(name, key, json.dumps(row), flush=True)
        run = None; torch.cuda.empty_cache()
