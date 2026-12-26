"""Turns the downloads into int16 packs at 22050 Hz that the renderer can map into memory. python prep.py speech slakh egmd fma"""
import os, sys, glob, json, re
import numpy as np
from kits import lag_of, SR, DL, OUT, HELD_KITS, held, midi_hits, read
class Pack:
    def __init__(s, name): s.name = name; s.parts = []; s.meta = []; s.n = 0
    def add(s, x, **m):
        x = np.asarray(x); k = max(1e-4, np.abs(x).max()); y = np.round(x / k * 30000).astype(np.int16); s.meta.append(dict(a=s.n, n=len(y), k=float(k), **m)); s.parts.append(y); s.n += len(y)
    def save(s): np.save(os.path.join(OUT, f'pack-{s.name}.npy'), np.concatenate(s.parts)); json.dump(s.meta, open(os.path.join(OUT, f'pack-{s.name}.json'), 'w')); print(s.name, len(s.meta), 'items', round(s.n / SR / 3600, 2), 'h', flush=True)
def speech():
    p = Pack('speech')
    for d in sorted(glob.glob(os.path.join(DL, 'chart-speech', 'LibriTTS', 'dev-clean', '*'))):
        for ch in sorted(glob.glob(os.path.join(d, '*'))):
            l = sorted(glob.glob(os.path.join(ch, '*.wav')))[:40]
            if l: p.add(np.concatenate([read(f) for f in l])[:SR * 240], spk=os.path.basename(d), held=held(os.path.basename(d)))
    p.save()
def egmd():
    p = Pack('egmd'); n = 0; e = os.path.join(DL, 'chart-egmd')
    for r in json.load(open(os.path.join(e, 'picked.json'))):
        a = os.path.join(e, r['audio_filename'])
        if not os.path.exists(a): continue
        x = read(a)[:SR * 300]; h = midi_hits(os.path.join(e, r['midi_filename'])); off, sp = lag_of(x, h); n += 1
        if sp > .012: print('left out, drifts', r['audio_filename'], round(sp, 3)); continue
        p.add(x, kit=r['kit_name'], style=r['style'], bpm=r['bpm'], held=r['kit_name'] in HELD_KITS or r['split'] == 'test', hits=[(q[0] + off, q[1], q[2]) for q in h])
    p.save()
def slakh():
    p = Pack('slakh')
    for d in sorted(glob.glob(os.path.join(DL, 'chart-slakh', 'slakh2100_flac_redux', '*', 'Track*'))):
        y = os.path.join(d, 'metadata.yaml')
        if not os.path.exists(y): continue
        import yaml; m = yaml.safe_load(open(y, encoding='utf8')); dr = None; rest = None; hits = []
        for k, s in m['stems'].items():
            f = os.path.join(d, 'stems', k + '.flac')
            if not s.get('audio_rendered') or not os.path.exists(f): continue
            x = read(f)
            if s['is_drum']: dr = x if dr is None else dr[:min(len(dr), len(x))] + x[:min(len(dr), len(x))]; hits += [h[:3] for h in midi_hits(os.path.join(d, 'MIDI', k + '.mid'))]
            else: rest = x if rest is None else rest[:min(len(rest), len(x))] + x[:min(len(rest), len(x))]
        if dr is None or rest is None: continue
        n = min(len(dr), len(rest)); t = os.path.basename(d); h = held(t); p.add(dr[:n], part='drums', track=t, held=h, hits=sorted(hits)); p.add(rest[:n], part='rest', track=t, held=h); print(t, round(n / SR), 's', len(hits), 'hits', flush=True)
    p.save()
def having(d):
    """What has arrived so far, while the download is still running."""
    ids = {f[:-4] for f in os.listdir(os.path.join(d, 'audio')) if f.endswith('.mp3')}; import csv; csv.field_size_limit(1 << 30); top = {}
    with open(os.path.join(d, 'tracks.csv'), encoding='utf8') as h:
        r = csv.reader(h); a, b = next(r), next(r); g = [i for i, (x, y) in enumerate(zip(a, b)) if (x, y) == ('track', 'genre_top')][0]; next(r)
        for row in r:
            if row[0] in ids: top[row[0]] = row[g]
    with open(os.path.join(d, 'raw_tracks.csv'), encoding='utf8') as h: return [dict(id=r['track_id'], genre=top.get(r['track_id'], ''), artist=r['artist_name'], title=r['track_title'], url=r['track_url'], licence_url=r['license_url']) for r in csv.DictReader(h) if r['track_id'] in ids]
def separator():
    """htdemucs from Meta's server; the name holds the start of its checksum. Loaded without letting the file run code."""
    import torch, hashlib, fractions
    from demucs.htdemucs import HTDemucs
    p = os.path.join(DL, 'chart-demucs', '955717e8-8726e21a.th'); assert hashlib.sha256(open(p, 'rb').read()).hexdigest().startswith('8726e21a'), 'checksum'
    scalar = np._core.multiarray.scalar
    with torch.serialization.safe_globals([HTDemucs, fractions.Fraction, set, (scalar, 'numpy.core.multiarray.scalar'), np.dtype, np.dtypes.Float64DType, np.dtypes.Int64DType]): q = torch.load(p, map_location='cpu', weights_only=True)
    m = HTDemucs(*q['args'], **q['kwargs']); m.load_state_dict({k: v.float() for k, v in q['state'].items()}); return m.cuda().eval()
def fma(name="fma", skip=()):
    """Splits the real tracks into drums and everything else with Demucs (MIT). GPU, about 2.5 GB."""
    import torch
    from demucs.apply import apply_model
    import av
    torch.cuda.set_per_process_memory_fraction(.24); model = separator(); d = os.path.join(DL, "chart-fma"); P = Pack(name)
    from math import gcd
    from scipy.signal import resample_poly
    L = json.load(open(os.path.join(d, 'picked.json'))) if os.path.exists(os.path.join(d, 'picked.json')) else having(d)
    L = [m for m in L if m["id"] not in skip]; print(len(L), "to do", flush=True)
    for i, m in enumerate(L):
        try:
            c = av.open(os.path.join(d, 'audio', m['id'] + '.mp3')); s = c.streams.audio[0]; rs = av.AudioResampler(format='fltp', layout='stereo', rate=44100); q = []
            for f in c.decode(s): q += [g.to_ndarray() for g in rs.resample(f)]
            x = np.concatenate(q, 1).astype(np.float32)
        except Exception as e: print(m['id'], e); continue
        if x.shape[1] < 44100 * 8: continue
        X = torch.from_numpy(x).cuda(); mu, sd = X.mean(), X.std() + 1e-6
        with torch.no_grad(), torch.autocast('cuda', torch.float16): S = apply_model(model, ((X - mu) / sd)[None], split=True, overlap=.15, shifts=0, device='cuda')[0].float() * sd + mu
        dr = S[model.sources.index('drums')].mean(0).cpu().numpy(); rest = x.mean(0) - dr; h = held(m['artist']); kw = dict(track=m['id'], genre=m['genre'], held=h); P.add(resample_poly(dr, 1, 2), part='drums', **kw); P.add(resample_poly(rest, 1, 2), part='rest', **kw)
        if i % 50 == 0: print(i, len(L), flush=True)
    P.save()
def fma2():
    """The tracks that arrived after fma() was started, as a second pack."""
    fma("fma2", {m["track"] for m in json.load(open(os.path.join(OUT, "pack-fma.json")))})
if __name__ == '__main__':
    for a in sys.argv[1:]: globals()[a]()
