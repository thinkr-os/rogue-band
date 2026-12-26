"""Public test stems -> test/out/stems/data/<set>-<song>/<part>.f32 (planar, left then right).  python test/stems-data.py [sonic] [null] [mus]
Parts: mix guitar bass drums vocals keys rest instr. Whatever a set does not name goes to `rest`, so the parts always add up to the mix."""
import sys, os, re, glob, zipfile, subprocess, numpy as np
sys.stdout.reconfigure(encoding="utf-8", errors="replace") # odd characters in file names
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); dl = root + '/test/out/band/dl'; data = root + '/test/out/stems/data'
def ff(f, stream=0, rate=48000, start=0, secs=0): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', *(['-ss', str(start)] if start else []), '-i', f, *(['-t', str(secs)] if secs else []), '-map', f'0:a:{stream}', '-ac', '2', '-ar', str(rate), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).T
def save(d, parts, rate=48000):
    d = f'{data}/{d}'; os.makedirs(d, exist_ok=True); n = min(p.shape[1] for p in parts.values()); parts = {k: p[:, :n].copy() for k, p in parts.items()}; known = [k for k in parts if k not in ('mix', 'instr')]
    if rate == 44100: open(d + '/44100', 'w').close()
    left = parts['mix'] - sum(parts[k] for k in known); err = 10 * np.log10((left ** 2).sum() / (parts['mix'] ** 2).sum() + 1e-12)
    for k, p in parts.items(): p.astype(np.float32).tofile(f'{d}/{k}.f32')
    print(os.path.basename(d), f'{n / rate:.1f} s', known, f'mix - parts {err:.0f} dB', flush=True)
def sonic():
    z = dl + '/sonicsets/kit.zip'; out = dl + '/sonicsets/files'
    with zipfile.ZipFile(z) as f:
        for i in f.infolist():
            if i.filename.lower().endswith('.wav') and '..' not in i.filename and '__MACOSX' not in i.filename: t = os.path.join(out, i.filename.replace('\\', '/').lstrip('/')); os.makedirs(os.path.dirname(t), exist_ok=True); os.path.exists(t) or open(t, 'wb').write(f.read(i))
    songs = {}
    for w in glob.glob(out + '/**/*.wav', recursive=True): songs.setdefault(re.search(r'demo\s*_?(\d+)', w, re.I).group(1), []).append(w)
    for s, ws in sorted(songs.items()):
        parts = {}
        for w in ws:
            n = os.path.basename(w).lower(); k = 'mix' if 'mix' in n else 'guitar' if 'guitar' in n or re.search(r'\bag\b|_ag', n) else 'bass' if 'bass' in n else 'drums' if 'drum' in n else 'vocals' if 'voc' in n or 'harmon' in n else 'keys' if 'piano' in n else 'rest'; a = ff(w); print('  ', n, '->', k, a.shape)
            if k in parts: m = min(a.shape[1], parts[k].shape[1]); parts[k] = parts[k][:, :m] + a[:, :m]
            else: parts[k] = a
        save('sonic-' + s, parts)
def null():
    for d in glob.glob(dl + '/nullsample/*'):
        parts = {}
        for f in glob.glob(d + '/*.mp3'):
            n = os.path.basename(f)[:-4]; k = {'mix': 'mix', 'bass808': 'bass', 'drums': 'drums'}.get(n, 'rest'); a = ff(f)
            if k in parts: m = min(a.shape[1], parts[k].shape[1]); parts[k] = parts[k][:, :m] + a[:, :m]
            else: parts[k] = a
        save('null-' + os.path.basename(d), parts)
def mus():
    for f in sorted(glob.glob(dl + '/musdb/*.mp4')):
        a = [ff(f, i, 44100, 40, 60) for i in range(5)]; save('mus-' + os.path.basename(f)[:-9], {'mix': a[0], 'drums': a[1], 'bass': a[2], 'rest': a[3], 'vocals': a[4], 'instr': a[0] - a[4]}, 44100)
def mash():
    """Real electric and acoustic guitars (Guitar-TECHS, GuitarSet) over real drums, bass, voices and the rest of MUSDB songs. Not the same music, but every part is a real recording and known exactly. Nothing was tuned on these.
    'rest' is only used from the three rap songs; that of the others has guitars of its own."""
    back = {os.path.basename(f)[:-9]: f for f in sorted(glob.glob(dl + '/musdb/*.mp4'))}; pick = lambda w: next(v for k, v in back.items() if w in k); mic = [f'{dl}/parts-gtechs/p3/micamp_{i:02d}.wav' for i in (2, 4, 6, 8, 10, 12)]; ac = [sorted(glob.glob(dl + '/parts-guitarset/mix/*Rock1*comp*.wav'))[0], sorted(glob.glob(dl + '/parts-guitarset/mix/*Funk1*solo*.wav'))[0]]
    for i, (song, g, level, pan, start) in enumerate([('Side_Effects', mic[0], -3, (1, .7), 100), ('Chicago', mic[1], -7, (.6, 1), 100), ('Triviul', mic[2], -5, (1, 1), 100), ('Hollow', mic[3], -4, (1, .5), 100), ('M.E.R.C', mic[4], -6, (.8, 1), 100), ('Chicago', mic[5], -10, (1, 1), 130), ('Triviul', ac[0], -6, (1, .8), 130), ('Side_Effects', ac[1], -8, (.8, 1), 130)]):
        _, dr, ba, re_, vo = [ff(pick(song), k, 44100, start, 28) for k in range(5)]; gt = ff(g, 0, 44100, 0, 28); gt = np.tile(gt, (1, 28 * 44100 // gt.shape[1] + 1)); n = min(dr.shape[1], 28 * 44100); parts = {'drums': dr, 'bass': ba, 'vocals': vo, **({'rest': re_} if song in ('Side_Effects', 'Chicago', 'Triviul') else {})}; parts = {k: v[:, :n] for k, v in parts.items()}; gt = gt[:, :n] * np.float32(pan)[:, None]
        b = sum(parts.values()); parts['guitar'] = gt * np.sqrt((b ** 2).mean() / ((gt ** 2).mean() + 1e-12)) * 10 ** (level / 20); m = sum(parts.values()); k = min(1, .98 / np.abs(m).max()); parts = {p: v * k for p, v in parts.items()}; save(f'mash-{i + 1}', {'mix': m * k, **parts}, 44100)
for s in sys.argv[1:]: {'sonic': sonic, 'null': null, 'mus': mus, 'mash': mash}[s]()
