"""Original checkpoint -> weight pack: uint32 length of the header, JSON header {cfg, tensors: {name: [first number, shape]}}, padding to 16 bytes, half floats.
python tools/packs/weights.py <kind> <checkpoint> <out.bin>      kind: demucs | melguitar | bssw      Checkpoints are read as plain tensors only, never as code."""
import sys, os, json, struct, numpy as np, torch
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
def safetensors(path):
    """The format is a JSON header and raw numbers; reading it here saves a dependency."""
    b = open(path, 'rb').read(); n = struct.unpack('<Q', b[:8])[0]; h = json.loads(b[8:8 + n]); kinds = {'F16': np.float16, 'F32': np.float32}
    return h.pop('__metadata__', {}), {k: torch.from_numpy(np.frombuffer(b, kinds[v['dtype']], offset=8 + n + v['data_offsets'][0], count=int(np.prod(v['shape'], dtype=np.int64))).reshape(v['shape']).copy()) for k, v in h.items()}
def spans(bands):
    for b in bands: assert b == list(range(b[0], b[0] + len(b)))
    return [[b[0], len(b)] for b in bands]
def demucs(path):
    md, sd = safetensors(path); kw = json.loads(md['kwargs']); assert kw['channels'] == 48 and kw['nfft'] == 4096 and kw['depth'] == 4 and kw['t_layers'] == 5 and kw['t_heads'] == 8 and kw.get('cac', True) and not kw.get('wiener_iters')
    names = {'piano': 'keys'}; return {'kind': 'htdemucs', 'sources': [names.get(s, s) for s in kw['sources']], 'chunk': 343980, 'channels': 48, 'nfft': 4096, 'depth': 4, 'heads': 8, 'layers': 5, 'bottom': kw.get('bottom_channels', 0)}, sd
def roformer(sd, bands, hop, chunk, sources, zero_dc):
    depth = 1 + max(int(k.split('.')[1]) for k in sd if k.startswith('layers.')); deep = 2 if 'mask_estimators.0.to_freqs.0.0.4.weight' in sd else 1
    return {'kind': 'roformer', 'sources': sources, 'bands': spans(bands), 'hop': hop, 'nfft': 2048, 'stems': len(sources), 'zeroDc': zero_dc, 'chunk': chunk, 'depth': depth, 'dim': 256, 'heads': 8, 'dimHead': 64, 'maskDepth': deep}, {k: v for k, v in sd.items() if 'rotary' not in k}
def melguitar(path):
    from roformer import mel_bands; sd = torch.load(path, map_location='cpu', weights_only=True); return roformer(sd.get('state_dict', sd), mel_bands(), 441, 485100, ['guitar'], False)
def bssw(path):
    from roformer import BS_BANDS; at, bands = 0, []
    for n in BS_BANDS: bands.append(list(range(at, at + n))); at += n
    return roformer(safetensors(path)[1], bands, 512, 602112, ['bass', 'drums', 'other', 'vocals', 'guitar', 'keys'], True)
if __name__ == '__main__':
    kind, src, dst = sys.argv[1:4]; cfg, sd = {'demucs': demucs, 'melguitar': melguitar, 'bssw': bssw}[kind](src); at, tensors, data = 0, {}, []
    for k, v in sd.items():
        a = v.to(torch.float16).contiguous().numpy(); assert np.isfinite(a).all(), k; tensors[k] = [at, list(v.shape)]; data.append(a.ravel()); at += a.size
    h = json.dumps({'cfg': cfg, 'tensors': tensors}, separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 16); os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    with open(dst, 'wb') as f: f.write(struct.pack('<I', len(h))); f.write(h); [f.write(a.tobytes()) for a in data]
    print(dst, at, 'numbers', len(sd), 'tensors', json.dumps({k: v for k, v in cfg.items() if k != 'bands'}))
