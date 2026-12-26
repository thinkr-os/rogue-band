"""One-shot drum sounds at 22050 Hz: synthesised ones with every knob random, and real ones (Freesound one-shots under CC0 / CC BY, hits cut out of E-GMD)."""
import os, re, json, glob, pickle, hashlib
import numpy as np
from scipy.signal import butter, sosfilt, resample_poly
SR = 22050
CLASSES = ['kick', 'snare', 'clap', 'hat', 'ohat', 'tom', 'floor', 'crash', 'ride', 'perc', 'bass']; C = {n: i for i, n in enumerate(CLASSES)}
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..')); DL = os.path.join(ROOT, 'test', 'out', 'drums', 'dl'); OUT = os.path.join(ROOT, 'test', 'out', 'drums', 'chart')
_sos = {}
def filt(x, kind, f, order=2):
    f = np.clip(np.round(np.asarray(f, float), -1 if np.min(f) > 200 else 0), 20, SR * .485); k = (kind, tuple(np.atleast_1d(f)), order)
    if k not in _sos:
        if len(_sos) > 4000: _sos.clear()
        _sos[k] = butter(order, f, kind, fs=SR, output='sos')
    return sosfilt(_sos[k], x).astype(np.float32)
hp = lambda x, f, o=2: filt(x, 'highpass', f, o); lp = lambda x, f, o=2: filt(x, 'lowpass', f, o); bp = lambda x, a, b, o=2: filt(x, 'bandpass', (a, max(b, a * 1.05)), o)
db = lambda x: 10 ** (x / 20)
def T(n): return np.arange(n, dtype=np.float32) / SR
def dec(n, t60): return np.exp(-6.908 * T(n) / t60)
def drop(n, f0, f1, tau): t = T(n); return np.sin(2 * np.pi * (f0 * t + (f1 - f0) * tau * (1 - np.exp(-t / tau)))).astype(np.float32)
def noise(r, n): return r.standard_normal(n).astype(np.float32) * .35
def norm(x): m = np.abs(x).max(); return (x / m if m > 0 else x).astype(np.float32)
S = lambda s: int(s * SR)

def kick(r):
    t60 = r.uniform(.12, .75) if r.random() < .8 else r.uniform(.7, 1.4); n = S(min(1.3, t60 * 1.2)); f0 = r.uniform(36, 68); x = drop(n, f0, f0 * r.uniform(1.6, 9), r.uniform(.005, .05)) * dec(n, t60)
    a = S(r.uniform(.0003, .004)); x[:a] *= np.linspace(0, 1, a); c = S(r.uniform(.004, .03)); k = r.random()
    if k < .4: x[:c] += bp(noise(r, c), r.uniform(800, 3000), r.uniform(3200, 9000), 1) * dec(c, c / SR) * r.uniform(.2, 2.2)
    elif k < .7: x[:c] += drop(c, r.uniform(300, 1200), r.uniform(2000, 7000), .002) * dec(c, c / SR) * r.uniform(.1, .7)
    if r.random() < .3: m = S(.12); q = drop(m, r.uniform(90, 200), r.uniform(200, 500), .01) * dec(m, .1) * r.uniform(.1, .5); x[:min(n, m)] += q[:min(n, m)]
    if r.random() < .6: g = r.uniform(1, 7); x = np.tanh(x * g)
    if r.random() < .25: x = lp(x, r.uniform(700, 6000), 1)
    return norm(x)
def snare(r):
    n = S(r.uniform(.12, .6)); f = r.uniform(140, 290); t = r.uniform(.05, .3); body = drop(n, f, f * r.uniform(1.1, 2.2), .006) * dec(n, t) + r.uniform(.1, .8) * drop(n, f * r.uniform(1.5, 1.9), f * 2.3, .005) * dec(n, t * .7)
    w = noise(r, n); w = hp(w, r.uniform(400, 2500), 1); w = lp(w, r.uniform(5000, 10600), 1); tw = r.uniform(.06, .45); w *= .7 * dec(n, tw) + .3 * dec(n, tw * 2); c = S(.01); x = body * r.uniform(.15, 1) + w * r.uniform(.5, 2.4); x[:c] += bp(noise(r, c), 1500, 7000, 1) * dec(c, .01) * r.uniform(0, 2)
    if r.random() < .5: x = np.tanh(x * r.uniform(1, 4))
    if r.random() < .15: x *= 1 / (1 + np.exp((T(n) - r.uniform(.08, .2)) * 300))   # gated
    return norm(x)
def clap(r):
    n = S(r.uniform(.12, .55)); a, b = r.uniform(600, 1500), r.uniform(1900, 7000); x = np.zeros(n, np.float32)
    if r.random() < .25:   # snap
        c = bp(noise(r, n), r.uniform(1200, 2200), r.uniform(2400, 4500)) * dec(n, r.uniform(.02, .09)); return norm(c)
    at = 0.
    for i in range(int(r.integers(2, 5))):
        m = S(.02); s = S(at); x[s:s + m] += (noise(r, m) * dec(m, r.uniform(.008, .02)))[:max(0, n - s)] * r.uniform(.6, 1); at += r.uniform(.006, .014)
    s = S(at); x[s:] += noise(r, n - s) * dec(n - s, r.uniform(.08, .4)) * r.uniform(.6, 1.1); return norm(np.tanh(bp(x, a, b, 1) * r.uniform(1, 4)))
def metal(r, n, lo, hi, k):
    t = T(n); x = np.zeros(n, np.float32)
    for f in np.exp(r.uniform(np.log(lo), np.log(hi), k)): x += np.sign(np.sin(2 * np.pi * f * t + r.uniform(0, 6))) if k <= 8 else np.sin(2 * np.pi * f * t + r.uniform(0, 6)) * r.uniform(.3, 1)
    return x / np.sqrt(k)
def hat(r, t60=None):
    t60 = t60 or r.uniform(.015, .11); n = S(min(1.2, t60 * 1.3)); u = r.random(); x = noise(r, n) * u * 2 + metal(r, n, 300, 1100 if r.random() < .5 else 9000, 6 if r.random() < .6 else 24) * (1 - u); x = hp(x, r.uniform(3500, 8500)) * dec(n, t60)
    if r.random() < .3: c = S(.003); x[:c] += noise(r, c) * r.uniform(.2, 1.5)
    if r.random() < .25: x = bp(x, r.uniform(4000, 6500), r.uniform(7500, 10500), 1)
    return norm(x)
def ohat(r): return hat(r, r.uniform(.16, .8))
def shaker(r):
    n = S(r.uniform(.05, .14)); u = np.linspace(0, 1, n, dtype=np.float32); return norm(bp(noise(r, n), r.uniform(3500, 6000), r.uniform(7000, 10600), 1) * np.sin(np.pi * np.minimum(1, u * r.uniform(1.2, 2.5))) ** 2 * (1 - u))
def tamb(r): n = S(r.uniform(.12, .35)); return norm(hp(metal(r, n, 4000, 10500, 14) + noise(r, n) * .6, 4000) * dec(n, r.uniform(.08, .3)))
def tom(r, f=None):
    f = f or r.uniform(95, 260); t60 = r.uniform(.15, .8); n = S(min(1, t60 * 1.2)); x = drop(n, f, f * r.uniform(1.1, 2.1), r.uniform(.01, .06)) * dec(n, t60) + r.uniform(0, .4) * drop(n, f * 1.55, f * 2, .01) * dec(n, t60 * .5); c = S(.02); x[:c] += bp(noise(r, c), 800, 5000, 1) * dec(c, .02) * r.uniform(0, 1.6)
    return norm(np.tanh(x * r.uniform(1, 3)) if r.random() < .5 else x)
def floor(r): return tom(r, r.uniform(55, 100))
def crash(r):
    t60 = r.uniform(.8, 3.5); n = S(min(2.6, t60)); x = metal(r, n, 350, 10500, 40) * r.uniform(.3, 1) + noise(r, n) * r.uniform(.4, 1.6); x = hp(x, r.uniform(400, 3000), 1) * (.6 * dec(n, t60) + .4 * dec(n, t60 * .25)); a = S(r.uniform(.0005, .006)); x[:a] *= np.linspace(0, 1, a); return norm(x)
def ride(r):
    t60 = r.uniform(.5, 2.2); n = S(min(1.6, t60)); x = metal(r, n, 450, 10000, 30) * dec(n, t60) * r.uniform(.25, .8); c = S(.02); x[:c] += bp(noise(r, c), 3000, 9000, 1) * dec(c, .012) * r.uniform(1, 3)
    if r.random() < .4:
        for f in (r.uniform(600, 1100), r.uniform(1200, 3000)): x += np.sin(2 * np.pi * f * T(n)) * dec(n, t60 * .6) * r.uniform(.1, .4)
    return norm(hp(x, 500, 1))
def perc(r):
    k = r.integers(0, 6); n = S(r.uniform(.04, .4)); t = T(n)
    if k == 0: f = r.uniform(480, 640); return norm(bp(np.sign(np.sin(2 * np.pi * f * t)) + np.sign(np.sin(2 * np.pi * f * 1.48 * t)), 500, 3500, 1) * dec(n, r.uniform(.1, .5)))   # cowbell
    if k == 1: f = r.uniform(1400, 2900); n = S(.08); return norm(np.sin(2 * np.pi * f * T(n)) * dec(n, r.uniform(.02, .07)))   # clave
    if k == 2: f = r.uniform(180, 520); return norm(drop(n, f, f * 1.25, .008) * dec(n, r.uniform(.06, .3)) + .2 * noise(r, n) * dec(n, .01))   # conga, bongo
    if k == 3: n = S(.09); return norm(np.sin(2 * np.pi * r.uniform(1500, 1900) * T(n)) * dec(n, .03) + .6 * np.sin(2 * np.pi * r.uniform(400, 900) * T(n)) * dec(n, .025) + noise(r, n) * dec(n, .006))   # rim
    if k == 4: f = r.uniform(500, 1200); return norm(drop(n, f, f * 1.3, .004) * dec(n, r.uniform(.03, .12)))   # block
    x = sum(np.sin(2 * np.pi * f * t) * r.uniform(.3, 1) for f in r.uniform(700, 7000, 5)); return norm(x * dec(n, r.uniform(.1, .5)))
SYNTH = dict(kick=kick, snare=snare, clap=clap, ohat=ohat, tom=tom, floor=floor, crash=crash, ride=ride, perc=perc)
def synth(r, c):
    if c == 'hat': k = r.random(); return shaker(r) if k < .13 else tamb(r) if k < .2 else hat(r)
    return SYNTH[c](r)

# ---- real one-shots
RULES = [('kick', r'kick|\bbd\b|\bbd\d|^bd|bass ?drum|bassdrum|bombo'), ('clap', r'clap|\bsnap'), ('snare', r'snare|\bsd\b|^sd\d|\bsn\b|caisse'), ('ohat', r'open.*(hat|hh)|(hat|hh|hihat).*open|\boh\b|ohh'), ('hat', r'hat|\bhh\b|^hh\d|hihat|shaker|tamb|maraca|cabasa|\bch\b'), ('crash', r'crash|splash|china'), ('ride', r'ride'), ('floor', r'floor|low.?tom|tom.?low|\blt\b'), ('tom', r'\btom|tom\b|tom\d|^tt\d'), ('perc', r'rim|stick|cowbell|conga|bongo|clave|wood ?block|agogo|timbal|triangle|tabla|djembe|quinto|darbuka|perc')]
def name_class(name):
    n = re.sub(r'[_\-.,()]+', ' ', name.lower())
    if re.search(r'loop|choke|brush|roll|phrase|reverse|scratch', n): return None
    for c, rx in RULES:
        if re.search(rx, n): return 'perc' if c == 'snare' and re.search(r' cs | cross ?stick| side ?stick', n + ' ') else c
    return None
def trim(x, pre=.0006):
    """Starts the sound at its attack (10 % of the peak) and drops a silent tail."""
    if len(x) < S(.012): return None
    m = np.abs(x).max()
    if m < 1e-4: return None
    e = np.maximum.accumulate(np.abs(x)); a = max(0, int(np.argmax(e > .1 * m)) - S(pre)); q = np.abs(x[::-1]); z = len(x) - int(np.argmax(q > .003 * m)); x = x[a:z] / m
    f = min(len(x), S(.004)); 
    if len(x) < S(.012): return None
    x[-f:] *= np.linspace(1, 0, f); return x.astype(np.float32)
def held(key): return int(hashlib.md5(str(key).encode()).hexdigest(), 16) % 7 == 0
HELD_KITS = {'808 Simple', 'Nu RNB', 'Live Rock', 'Deep Daft', 'Jazz Funk', 'Raw Dnb (Layered Hybrid)', 'Heavy Metal', 'Studio (Live Room)', 'West Coast (FUNK)'}
GM = {35: 'kick', 36: 'kick', 38: 'snare', 40: 'snare', 37: 'perc', 39: 'clap', 48: 'tom', 50: 'tom', 45: 'tom', 47: 'tom', 43: 'floor', 58: 'floor', 41: 'floor', 46: 'ohat', 26: 'ohat', 42: 'hat', 22: 'hat', 44: 'hat', 54: 'hat', 49: 'crash', 55: 'crash', 57: 'crash', 52: 'crash', 51: 'ride', 59: 'ride', 53: 'ride', 56: 'perc', 60: 'perc', 61: 'perc', 62: 'perc', 63: 'perc', 64: 'perc', 65: 'perc', 66: 'perc', 67: 'perc', 68: 'perc', 69: 'hat', 70: 'hat', 82: 'hat', 75: 'perc', 76: 'perc', 77: 'perc', 73: 'perc', 74: 'perc', 80: 'perc', 81: 'perc'}
def midi_hits(path, channel=None):
    import mido
    m = mido.MidiFile(path, clip=True); t = 0.; o = []
    for e in m:
        t += e.time
        if e.type == 'note_on' and e.velocity > 0 and e.note in GM and (channel is None or e.channel == channel): o.append((t, C[GM[e.note]], e.velocity / 127, e.note))
    return o
def read(path, sr=SR):
    import soundfile as sf
    from math import gcd
    x, r = sf.read(path, dtype='float32', always_2d=True); x = x.mean(1)
    if r != sr: g = gcd(r, sr); x = resample_poly(x, sr // g, r // g).astype(np.float32)
    return x
def lag_of(x, hits):
    """Constant offset of a recording against its MIDI in seconds: a few E-GMD takes sit up to 50 ms off. Returns (offset, spread over the file)."""
    b = 22; k = np.abs(x[:len(x) // b * b]).reshape(-1, b).max(1); d = np.maximum(0, np.convolve(np.log(k + 1e-3), np.r_[np.ones(6), -np.ones(6)] / 6, 'same')); R = SR / b; o = []; t = np.array([h[0] for h in hits if h[2] > .3])
    for a in np.arange(0, max(1, len(x) / SR - 5), max(8, len(x) / SR / 8)):
        i = np.round(t[(t >= a + .2) & (t < a + 12)] * R).astype(int)
        if len(i) < 8: continue
        s = [d[np.clip(i + l, 0, len(d) - 1)].sum() for l in range(-80, 81)]; o.append((int(np.argmax(np.convolve(s, np.ones(3), 'same'))) - 80) / R)
    return (float(np.median(o)), float(np.percentile(o, 80) - np.percentile(o, 20))) if o else (0., 1.)
def build_bank():
    """Freesound one-shots + isolated E-GMD hits -> {train:{class:[...]}, held:{...}}, cached."""
    full = os.path.isdir(os.path.join(DL, 'chart-oneshots', 'one_shot_percussive_sounds')); p = os.path.join(OUT, 'bank.pkl' if full else 'bank-pilot.pkl')
    if os.path.exists(p): return pickle.load(open(p, 'rb'))
    bank = {'train': {c: [] for c in CLASSES}, 'held': {c: [] for c in CLASSES}}; d = os.path.join(DL, 'chart-oneshots'); L = json.load(open(os.path.join(d, 'licenses.txt'), encoding='utf8')); used = []; per = {}
    for k, v in (L.items() if full else ()):
        if not re.search(r'licenses/by/|publicdomain/zero', v['license']): continue
        c = name_class(v['name']); f = glob.glob(os.path.join(d, 'one_shot_percussive_sounds', '*', k + '.wav')) or glob.glob(os.path.join(d, 'one_shot_percussive_sounds', k + '.wav'))
        if not c or not f: continue
        if per.get((c, v['username']), 0) >= 150: continue   # one uploader's sample pack may not dominate a class
        x = trim(read(f[0]))
        if x is None: continue
        per[(c, v['username'])] = per.get((c, v['username']), 0) + 1; bank['held' if held(v['username']) else 'train'][c].append(('fs', x)); used.append((k, v['username'], v['name'], v['license']))
    json.dump(used, open(os.path.join(OUT, 'oneshots-used.json'), 'w')); print('freesound', {s: {c: len(l) for c, l in b.items()} for s, b in bank.items()}, flush=True)
    e = os.path.join(DL, 'chart-egmd'); offs = []; gap = dict(kick=.22, snare=.25, hat=.1, ohat=.3, tom=.3, floor=.35, crash=.9, ride=.45, perc=.12, clap=.2)
    for r in json.load(open(os.path.join(e, 'picked.json'))):
        a = os.path.join(e, r['audio_filename'])
        if not os.path.exists(a): continue
        h = midi_hits(os.path.join(e, r['midi_filename'])); x = read(a); cnt = {}; off, sp = lag_of(x, h); offs.append(off)
        if sp > .012: continue
        h = [(t + off, *q) for t, *q in h]
        for i, (t, c, v, n) in enumerate(h):
            nm = CLASSES[c]; nx = h[i + 1][0] if i + 1 < len(h) else t + 2; pv = h[i - 1][0] if i else -1
            if nx - t < gap[nm] or t - pv < .09 or v < .35 or cnt.get(nm, 0) >= 4: continue
            i0 = S(t); 
            if i0 < S(.03) or i0 + S(.02) > len(x): continue
            y = x[i0 - 16:S(min(t + 2.2, nx - .008))].copy(); pre = np.abs(x[i0 - S(.025):i0 - S(.002)]).max(); m = np.abs(y).max() if len(y) else 0
            if m < 5e-3 or pre > .14 * m: continue
            y[:12] *= np.linspace(0, 1, 12); f = min(len(y) // 3, S(.012)); y[-f:] *= np.linspace(1, 0, f); y = (y / m).astype(np.float32)
            cnt[nm] = cnt.get(nm, 0) + 1; bank['held' if r['kit_name'] in HELD_KITS else 'train'][nm].append(('eg', y))
    print('offset of the takes, ms:', *(round(1000 * np.percentile(offs, q)) for q in (0, 5, 25, 50, 75, 95, 100))); print({s: {c: len(l) for c, l in b.items()} for s, b in bank.items()}); pickle.dump(bank, open(p, 'wb')); return bank
if __name__ == '__main__': build_bank()
