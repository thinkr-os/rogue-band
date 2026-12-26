"""Our WebGPU recogniser against openai-whisper with the same weights: every window of test/vocals-chart-hear.mjs is written again by the original code, greedily.
python test/vocals-chart-parity.py <folder of heard json> <folder of wavs> [songs]      (venv tools/.venv/vocals; needs 2.5 GB of graphics memory)"""
import sys, os, glob, json; root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); sys.path.insert(0, root + '/test/out/band/vc')
import numpy as np, torch, soundfile as sf, whisper, psutil, ggml; from scipy.signal import resample_poly
psutil.Process().nice(psutil.IDLE_PRIORITY_CLASS); torch.set_num_threads(2); m = ggml.model(root + '/test/out/band/dl/whisper-turbo/ggml-large-v3-turbo-q5_0.bin'); [k.float() for k in m.modules() if isinstance(k, torch.nn.LayerNorm)]; same = total = whole = windows = 0; most = int(sys.argv[3]) if len(sys.argv) > 3 else 6
for f in sorted(glob.glob(sys.argv[1] + '/*.json'))[:most]:
    r = json.load(open(f, encoding='utf8')); a, sr = sf.read(f"{sys.argv[2]}/{os.path.basename(f)[:-5]}.wav", dtype='float32', always_2d=True); x = resample_poly(a.mean(1), 16000, sr).astype(np.float32)
    for w in [w for w in r['notes'] if not w['again']]:
        y = np.zeros(480000, np.float32)
        for p in w['pieces']: s = x[max(0, round(p['from'] * 16000)):round(p['to'] * 16000)]; o = round(p['at'] * 16000); s = s[:480000 - o]; y[o:o + len(s)] = s
        d = whisper.decode(m, whisper.log_mel_spectrogram(y, 128).cuda().half(), whisper.DecodingOptions(language=r['lang'], without_timestamps=True, temperature=0, fp16=True, suppress_blank=True)); A, B = d.tokens, w['tokens']; k = 0
        while k < min(len(A), len(B)) and A[k] == B[k]: k += 1
        windows += 1; whole += A == B; same += k; total += len(A)
        if A != B: tk = whisper.tokenizer.get_tokenizer(True, num_languages=100); print(f"{os.path.basename(f)[:20]} parts after {k} of {len(A)}: {tk.decode(A[k:k+8])!r} / {tk.decode(B[k:k+8])!r}".encode('ascii', 'replace').decode(), flush=True)
print(f'{whole}/{windows} windows written the same, piece for piece; {same}/{total} pieces before the first difference')
