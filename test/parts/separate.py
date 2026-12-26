"""Takes the mixes of the bench apart with the nets the game ships, in the order of src/stems/recipe.js: the guitar from the mix, everybody else from what is left.
    tools/.venv/stems/Scripts/python.exe test/parts/separate.py [name part]
Reads test/out/band/parts/real/<name>/mix{0,1}.i16 (48 kHz, written by `node test/parts/bench.mjs mixes`), writes <part>{0,1}.i16 next to them."""
import glob, json, os, sys, time, numpy as np, torch
from fractions import Fraction
from scipy.signal import resample_poly
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(here, '..', '..'); sys.path.insert(0, os.path.join(root, 'tools', 'packs')); import roformer, weights
dl, data = os.path.join(root, 'test/out/band/dl'), os.path.join(root, 'test/out/band/parts/real'); SR = 44100
try: import ctypes; ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x40)
except Exception: pass
torch.set_num_threads(2); torch.cuda.set_per_process_memory_fraction(3 / 12)

def chunks(fn, x, C, overlap, edge, stems):
    """Overlap-add; a chunk's outer `edge` samples are thrown away, as in src/stems."""
    n = x.shape[-1]; step = C - overlap; y = torch.nn.functional.pad(x, (overlap, C + overlap)); f = overlap - 2 * edge; win = torch.ones(C); win[:edge] = 0; win[C - edge:] = 0; ramp = (torch.arange(f) + .5) / f; win[edge:edge + f] = ramp; win[C - edge - f:C - edge] = ramp.flip(0); acc, wt = torch.zeros(stems, 2, y.shape[-1]), torch.zeros(y.shape[-1])
    for a in range(0, n + overlap, step): acc[..., a:a + C] += fn(y[:, a:a + C]).float().cpu() * win; wt[a:a + C] += win; time.sleep(.05)
    return (acc / wt.clamp_min(1e-6))[..., overlap:overlap + n]
def band():
    from demucs.htdemucs import HTDemucs
    md, sd = weights.safetensors(f'{dl}/demucs/5c90dfd2.safetensors'); kw = json.loads(md['kwargs']); s = kw['segment']; kw['segment'] = Fraction(s['numerator'], s['denominator']) if isinstance(s, dict) else s; m = HTDemucs(**kw).cuda().eval(); m.load_state_dict({k: v.float() for k, v in sd.items()}); names = [{'piano': 'keys'}.get(k, k) for k in kw['sources']]
    @torch.no_grad()
    def run(x):
        mono = x.mean(0); mu, dev = mono.mean(), mono.std() + 1e-8; o = chunks(lambda c: m(c[None].cuda())[0], (x - mu) / dev, 343980, 85995, 0, len(names)); return {k: o[i] * dev for i, k in enumerate(names)}
    return run
read = lambda f: np.fromfile(f, np.int16).astype(np.float32) / 32767
if __name__ == '__main__':
    todo = [d for d in sorted(glob.glob(data + '/*')) if os.path.exists(d + '/mix1.i16') and not os.path.exists(d + '/done') and (len(sys.argv) < 2 or sys.argv[1] in d)]; print(len(todo), 'to do', flush=True)
    if todo:
        gtr = roformer.mel_guitar(f'{dl}/becruily-guitar/becruily_guitar.ckpt', dtype=torch.float16); rest = band()
        for d in todo:
            t = time.time(); x48 = np.stack([read(f'{d}/mix{c}.i16') for c in (0, 1)]); x = torch.from_numpy(resample_poly(x48, 147, 160, axis=1).astype(np.float32)); out = {'guitar': chunks(gtr, x, 485100, 97020, 8820, 1)[0]}; r = rest(x - out['guitar'])
            for k in ('drums', 'bass', 'vocals', 'keys'): out[k] = r[k]
            up = {k: resample_poly(v.numpy(), 160, 147, axis=1)[:, :x48.shape[1]] for k, v in out.items()}; up = {k: np.pad(v, ((0, 0), (0, x48.shape[1] - v.shape[1]))) for k, v in up.items()}; up['other'] = x48 - sum(up.values())
            for k, v in up.items():
                for c in (0, 1): (np.clip(v[c], -1, 1) * 32767).round().astype(np.int16).tofile(f'{d}/{k}{c}.i16')
            open(d + '/done', 'w').write(','.join(up)); print(os.path.basename(d), f'{x48.shape[1] / 48000:.0f} s of music in {time.time() - t:.1f} s', flush=True)
