"""One chunk through the original networks in PyTorch: test/out/stems/ref/<name>.bin = input (2, n) then every output (2, n), floats.  python test/stems-ref.py <6s|4s|melguitar|bssw> ..."""
import sys, os, json, numpy as np, torch
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); sys.path.insert(0, root + '/tools/packs'); import weights, roformer; dl = root + '/test/out/band/dl'; out = root + '/test/out/stems/ref'; os.makedirs(out, exist_ok=True)
try: import psutil; psutil.Process().nice(psutil.IDLE_PRIORITY_CLASS)
except Exception: pass
FILES = {'6s': ('demucs', 'demucs/5c90dfd2.safetensors'), '4s': ('demucs', 'demucs/955717e8.safetensors'), 'melguitar': ('melguitar', 'becruily-guitar/becruily_guitar.ckpt'), 'bssw': ('bssw', 'bssw/bs_roformer_sw.safetensors')}
mix = np.fromfile(root + '/test/out/stems/data/demo-devil-takes-the-wheel/mix.f32', np.float32).reshape(2, -1)
for name in sys.argv[1:]:
    kind, f = FILES[name]; f = f'{dl}/{f}'; cfg, sd = getattr(weights, kind)(f); C = cfg['chunk']; x = torch.from_numpy(mix[:, 400000:400000 + C].copy()).cuda(); assert x.shape[1] == C
    with torch.no_grad():
        if kind == 'demucs':
            from demucs.htdemucs import HTDemucs; from fractions import Fraction; md, _ = weights.safetensors(f); kw = json.loads(md['kwargs']); s = kw['segment']; kw['segment'] = Fraction(s['numerator'], s['denominator']) if isinstance(s, dict) else s
            m = HTDemucs(**kw).cuda().eval(); m.load_state_dict({k: v.float() for k, v in sd.items()}); y = m(x[None])[0]
        else:
            bands = [list(range(a, a + n)) for a, n in cfg['bands']]; m = roformer.Roformer(sd, bands, cfg['hop'], stems=cfg['stems'], zero_dc=cfg['zeroDc']); y = m(x)
    a = torch.cat([x[None], y]).float().cpu().numpy(); a.tofile(f'{out}/{name}.bin'); print(name, a.shape, 'rms', [round(float((s ** 2).mean() ** .5), 5) for s in a], 'peak GB', round(torch.cuda.max_memory_allocated() / 1e9, 2), flush=True); del m, y; torch.cuda.empty_cache()
