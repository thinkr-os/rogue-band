"""Renders labelled training clips: drum hits with exact times under every kind of music, as the pictures of front.py.
   python render.py train|test <seed> <clips> <out.npz> [<folder for the audio>]
A clip is 20 s. Stored: X uint8 [n, 2000, 56], ev rows (clip, seconds, class, loudness 0..1; loudness < 0 = too quiet to hear, ignore), ok [n, 11] = which classes are labelled."""
import os, sys, json, glob, pickle, time
import numpy as np
from scipy.signal import fftconvolve, lfilter
import kits, patterns, wave
from kits import SR, C, CLASSES, DL, OUT, S, T, db, hp, lp, bp, filt, dec, norm, noise
from front import features, level_gain, FPS, BANDS, SCALE
SEC = 20; FRAMES = SEC * FPS; NC = len(CLASSES)

class Pack:
    def __init__(s, name, split):
        s.m = []
        for p in (os.path.join(OUT, f"pack-{name}{k}.npy") for k in ("", "2")):   # a second helping may have arrived later
            if os.path.exists(p) and os.path.exists(p[:-3] + "json"): x = np.load(p, mmap_mode="r"); s.m += [dict(m, x=x) for m in json.load(open(p[:-3] + "json")) if bool(m.get("held")) == (split == "test")]
        s.ok = len(s.m) > 0
    def get(s, m, a, n):
        z = min(m['n'], a + n); y = np.zeros(n, np.float32)
        if a < z: y[:z - a] = m["x"][m['a'] + a:m['a'] + z].astype(np.float32) * (m['k'] / 30000)
        return y
def gmd(split):
    p = os.path.join(OUT, 'gmd.pkl')
    if not os.path.exists(p):
        import csv; d = os.path.join(DL, 'chart-groove', 'groove'); o = []
        for r in csv.DictReader(open(os.path.join(d, 'info.csv'))):
            h = kits.midi_hits(os.path.join(d, r['midi_filename']))
            if len(h) > 8: o.append(dict(split=r['split'], style=r['style'], bpm=float(r['bpm']), beat=r['beat_type'], hits=[(t, c, v) for t, c, v, _ in h]))
        pickle.dump(o, open(p + str(os.getpid()), 'wb')); os.replace(p + str(os.getpid()), p)
    return [g for g in pickle.load(open(p, 'rb')) if (g['split'] == 'test') == (split == 'test')]

class World:
    def __init__(s, split):
        s.split = split; s.bank = kits.build_bank()[split if split == 'train' else 'held']; s.gmd = gmd(split); s.speech = Pack('speech', split); s.egmd = Pack('egmd', split); s.slakh = Pack('slakh', split); s.fma = Pack('fma', split)
        for q in (s.slakh, s.fma):
            if q.ok: s2 = {}; [s2.setdefault(m['track'], {}).__setitem__(m['part'], m) for m in q.m]; q.pairs = [v for v in s2.values() if len(v) == 2]
    def one(s, r, c, real):
        if c == 'floor' and r.random() < .3 and s.bank['floor']: l = s.bank['floor']
        else: l = s.bank[c]
        if r.random() < real and l:
            src = 'eg' if r.random() < .4 else 'fs'; q = [x for k, x in l if k == src] or [x for _, x in l]; x = q[int(r.integers(len(q)))]
            if r.random() < .5: k = r.uniform(.84, 1.19); x = np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x).astype(np.float32)   # retuned
            if c in ('hat', 'ohat', 'crash', 'ride', 'snare', 'clap') and r.random() < .5:   # the 16 kHz sources end at 8 kHz: give some of them air
                e = lfilter([.02], [1, -.98], np.abs(x)); x = norm(x + hp(noise(r, len(x)), 7600) * e * r.uniform(1, 5))
            if r.random() < .3: x = x * dec(len(x), r.uniform(.08, 1.2))
            return norm(x)
        return kits.synth(r, c)

GAIN = dict(kick=1, snare=.75, clap=.6, hat=.22, ohat=.24, tom=.75, floor=.8, crash=.34, ride=.24, perc=.42)
def drums(w, r, hits, n):
    """hits [(t, name, vel)] -> audio and per-hit peak."""
    out = np.zeros(n + S(3), np.float32); real = r.choice([0, .5, 1], p=[.25, .25, .5]); kit = {}; ev = []; g = {c: v * db(r.normal(0, 3.2)) for c, v in GAIN.items()}; g['hat'] *= db(r.normal(0, 2)); choke = r.random() < .8; open_at = None
    for c in {h[1] for h in hits}:
        kit[c] = [w.one(r, c, real) for _ in range(int(r.choice([1, 1, 2, 3])))]
        if c in ('kick', 'snare') and r.random() < .25: a = w.one(r, c, real); q = kit[c][0]; m = max(len(a), len(q)); y = np.zeros(m, np.float32); y[:len(q)] += q; y[:len(a)] += a * r.uniform(.2, .8); kit[c][0] = norm(y)   # layered samples
    vexp = r.uniform(.8, 1.7)
    for t, c, v in hits:
        x = kit[c][int(r.integers(len(kit[c])))]; a = int(t * SR); A = g[c] * v ** vexp
        if c in ('hat', 'ohat') and choke and open_at is not None and a - open_at[0] < len(open_at[1]):   # a closed hat cuts the open one
            k = a - open_at[0]; rest = open_at[1][k:]; f = min(len(rest), S(.02)); q = -rest.copy(); q[:f] *= np.linspace(0, 1, f); out[a:a + len(q)] += q[:max(0, len(out) - a)]; open_at = None
        y = x * A; m = min(len(y), len(out) - a)
        if m <= 0: continue
        out[a:a + m] += y[:m]; ev.append([t, C[c], v, A])
        if c == 'ohat': open_at = (a, y[:m])
    return out[:n], ev
def ir(r, t60): n = S(t60); x = noise(r, n) * dec(n, t60); x[:S(r.uniform(.002, .02))] *= .1; return lp(hp(x, r.uniform(150, 500), 1), r.uniform(2500, 9000), 1)
def reverb(r, x, mix, t60): y = fftconvolve(x, ir(r, t60))[:len(x)]; return x + y * (mix * (np.std(x) + 1e-9) / (np.std(y) + 1e-9)).astype(np.float32)
def comp(r, x):
    b = 110; k = len(x) // b; e = np.sqrt((x[:k * b].reshape(k, b) ** 2).mean(1)) + 1e-6; rel = np.exp(-b / SR / r.uniform(.05, .3)); att = r.uniform(.3, 1); s = np.empty(k); q = 0.
    for i, v in enumerate(e): q = q + (v - q) * att if v > q else q * rel + v * (1 - rel); s[i] = q
    th = np.percentile(s, r.uniform(40, 80)) + 1e-6; g = np.minimum(1, (s / th) ** -(1 - 1 / r.uniform(1.5, 6))); return x * np.interp(np.arange(len(x)), np.arange(k) * b + b, g).astype(np.float32)
def eq(r, x): return x + r.uniform(-.5, 1) * bp(x, *(lambda f: (f, f * r.uniform(1.5, 4)))(float(np.exp(r.uniform(np.log(80), np.log(5000))))), 1)

# ---- music without drums
def midi_hz(m): return 440 * 2 ** ((m - 69) / 12)
def note(r, d, m, w, bright, a, rel, glide=0, vib=0):
    n = S(d + rel); t = T(n); f = midi_hz(m) * (1 + (2 ** (glide / 12) - 1) * np.exp(-t * 14)) * (1 + vib * .012 * np.sin(2 * np.pi * 5.4 * t)); ph = np.cumsum(f) / SR
    if w == 'sine': x = np.sin(2 * np.pi * ph)
    elif w == 'fm': x = np.sin(2 * np.pi * ph + bright * 4 * np.exp(-t * 5) * np.sin(2 * np.pi * ph * 2))
    elif w == 'pluck':
        p = max(2, int(SR / f[-1])); e = noise(r, p); x = np.zeros(n, np.float32); x[:p] = e; x = lfilter([1], np.r_[1, np.zeros(p - 1), -.496, -.496], x); x = x / (np.abs(x).max() + 1e-9)
    else:
        x = sum((2 * ((ph * k + r.random()) % 1) - 1 if w == 'saw' else np.sign(((ph * k + r.random()) % 1) - .5)) for k in ((1, 1.004, .996) if r.random() < .5 else (1,))); x = lp(x, min(9500, 200 + bright * 6000), 1)
    e = np.minimum(1, t / max(a, .001)) * np.where(t > d, np.maximum(0, 1 - (t - d) / rel), 1); return (x * e).astype(np.float32)
def bassline(r, f, n):
    out = np.zeros(n + S(4), np.float32); ev = []; k = r.random(); w = 'sine' if f['bass_mode'] == '808' and k < .8 else r.choice(['saw', 'square', 'pluck', 'fm']); drv = r.uniform(1, 9) if r.random() < .6 else 0; t60 = r.uniform(.4, 3); gl = r.random() < .3; punch = r.random() < .4
    for t, d, m, v in f['bass']:
        d = min(max(d, .08), 3.5); x = note(r, d, m, w, r.uniform(.05, .4), r.uniform(.001, .012), .03, glide=float(r.choice([0, 12, -5, 7])) if gl and r.random() < .3 else 0)
        if w == 'sine': x *= dec(len(x), t60)
        if punch: q = S(.05); x[:q] += drop_(q, midi_hz(m) * 1.2, 180) * .8
        if drv: x = np.tanh(x * drv) / np.tanh(min(3, drv))
        a = int(t * SR); m2 = min(len(x), len(out) - a); out[a:a + m2] += x[:m2] * v; ev.append([t, C['bass'], v, .6 * v])
    return out[:n], ev
def drop_(n, a, b): return kits.drop(n, a, b, .012)
def tonal(r, f, n):
    """Chords, arpeggios, leads, stabs and drones on the grid of fragment f (or free when f is None)."""
    f = f or patterns.fragment(r, n / SR, 'halftime'); out = np.zeros(n + S(6), np.float32); base = f['root'] + 24; sc = np.sort(np.unique(np.r_[f['scale'], f['scale'] + 12, f['scale'] + 24])); put = lambda t, x, g: None if t < 0 or int(t * SR) >= len(out) else out.__setitem__(slice(int(t * SR), int(t * SR) + len(x)), out[int(t * SR):int(t * SR) + len(x)] + x[:max(0, len(out) - int(t * SR))] * g)
    for _ in range(int(r.integers(1, 4))):
        k = r.choice(['pad', 'arp', 'lead', 'stab', 'keys', 'drone'], p=[.22, .22, .2, .14, .17, .05]); w = r.choice(['saw', 'square', 'sine', 'fm', 'pluck']); br = r.uniform(.05, 1); g = r.uniform(.08, .3); o = int(r.choice([0, 12, 12, 24])); part = np.zeros(1); pat = [int(x) for x in r.choice(sc, 16)]; on = r.random(16) < r.uniform(.3, .95)
        for b in range(f['bars']):
            d0 = base + int(f['deg'][b % 4]); bar = 16 * f['s16']
            if r.random() < .06: continue
            if k == 'pad':
                for q in (0, 3 + (r.random() < .3), 7): put(f['at'](b, 0), note(r, bar, d0 + q + o, w if w != 'pluck' else 'saw', br * .5, r.uniform(.01, .5), .3), g * .5)
            elif k == 'drone' and b % 4 == 0: put(f['at'](b, 0), note(r, bar * 4, d0 + o - 12, w, br, .5, .5), g)
            elif k == 'stab':
                for s in np.flatnonzero(on[:16])[::3]:
                    for q in (0, 3, 7): put(f['at'](b, s), note(r, r.uniform(.05, .25), d0 + q + o, w, br, .002, .05), g * .6)
            elif k in ('arp', 'keys'):
                for s in range(0, 16, 1 if k == 'arp' and f['bpm'] < 130 else 2):
                    if on[s]: put(f['at'](b, s), note(r, f['s16'] * r.uniform(.6, 3), d0 + pat[s] + o, w, br, .002, .06), g)
            elif k == 'lead':
                s = 0
                while s < 16:
                    L = int(r.choice([1, 2, 3, 4, 6]))
                    if on[s]: put(f['at'](b, s), note(r, L * f['s16'] * .9, base + pat[s % 8] + o, w, br, r.uniform(.002, .04), .05, vib=float(r.random() < .4)), g * 1.2)
                    s += L
    if r.random() < .5: out = reverb(r, out, r.uniform(.1, .7), r.uniform(.4, 2.5))
    return out[:n]
def vocal(w, r, n, f):
    if not w.speech.ok: return np.zeros(n, np.float32)
    m = w.speech.m[int(r.integers(len(w.speech.m)))]; x = w.speech.get(m, int(r.integers(max(1, m['n'] - n))), n); x = hp(x, r.uniform(80, 250)); x /= np.abs(x).max() + 1e-6
    if f and r.random() < .55:   # rap-like: syllables cut at quiet spots and laid on the grid
        b = 220; e = np.convolve(np.abs(x[:n // b * b]).reshape(-1, b).mean(1), np.ones(5) / 5, 'same'); q = [i for i in range(4, len(e) - 4) if e[i] == e[i - 4:i + 5].min() and e[i] < .5 * e[i:i + 14].max()]; y = np.zeros(n + S(1), np.float32); st = 0; steps = [2, 2, 1, 1, 2, 3] if f['bpm'] < 120 else [2, 4, 2, 3, 2, 4]
        for a, z in zip(q[:-1], q[1:]):
            if z - a < 7: continue
            t = f['at'](st // 16, st % 16) + r.normal(0, .012); i = int(t * SR); st += int(r.choice(steps)) if r.random() > .06 else 8
            if i >= n: break
            if i < 0: continue
            s = x[a * b:min(z, a + 60) * b]; y[i:i + len(s)] += s[:len(y) - i]
        x = y[:n]
    if r.random() < .5: x = comp(r, x)
    if r.random() < .3: d = S(r.uniform(.1, .4)); y = x.copy(); y[d:] += x[:-d] * r.uniform(.2, .6); x = y
    if r.random() < .4: x = reverb(r, x, r.uniform(.05, .5), r.uniform(.3, 1.8))
    if r.random() < .2: x = np.tanh(x * 5)
    return x / (np.abs(x).max() + 1e-6) * .6
def sweeps(r, n):
    out = np.zeros(n, np.float32)
    for _ in range(int(r.integers(1, 3))):
        L = S(r.uniform(.6, 6)); x = noise(r, L); u = np.linspace(0, 1, L, dtype=np.float32); x = bp(x, 300, 4000, 1) * (1 - u) + hp(x, 3000, 1) * u; x *= u ** r.uniform(1, 3) if r.random() < .7 else (1 - u) ** 2; a = int(r.integers(n)); m = min(L, n - a); out[a:a + m] += x[:m] * r.uniform(.1, .7)
    return out
def rms(x): return float(np.sqrt((x ** 2).mean()) + 1e-9)
def backing(w, r, n, f, hits):
    """-> audio without drums, bass events or None when the bass is not labelled"""
    ev = []; known = True; k = r.random(); out = np.zeros(n, np.float32)
    if k < .5 or not (w.fma.ok or w.slakh.ok):
        f = f or patterns.fragment(r, n / SR)
        if r.random() < .9: b, ev = bassline(r, f, n); b *= r.uniform(.3, 1.1); out += b; [e.__setitem__(3, e[3] * .5) for e in ev]
        if r.random() < .9: out += tonal(r, f, n) * r.uniform(.5, 1.5)
    else:
        q = w.fma if w.fma.ok and (r.random() < .75 or not w.slakh.ok) else w.slakh; p = q.pairs[int(r.integers(len(q.pairs)))]['rest']; x = q.get(p, int(r.integers(max(1, p['n'] - n))), n); out += x / (rms(x) + 1e-3) * .2; known = False
    if r.random() < (.55 if known else .15): v = vocal(w, r, n, f); out += v * r.uniform(.25, 1.3)
    if r.random() < .12: out += sweeps(r, n)
    if f and r.random() < .35:   # side-chain
        g = np.ones(n, np.float32); L = S(r.uniform(.08, .35)); c = 1 - r.uniform(.3, .95) * (1 - np.linspace(0, 1, L)) ** 1.5
        for t, nm, v in hits:
            if nm == 'kick': a = int(t * SR); m = min(L, n - a); g[a:a + m] = np.minimum(g[a:a + m], c[:m])
        out *= g
    return out, (ev if known else None)

def save_wav(path, x, rate):
    with wave.open(path, 'wb') as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(int(round(rate))); f.writeframes((np.clip(x * .5, -1, 1) * 32767).astype('<i2').tobytes())
def clip(w, r, keep=None):
    n = S(SEC); ok = np.ones(NC, bool); k = r.random(); f = None; ev = []; hits = []
    if k < .08 and w.slakh.ok or k < .3 and w.egmd.ok and k >= .08:
        if k < .08:   # a whole song played by sampled instruments
            p = w.slakh.pairs[int(r.integers(len(w.slakh.pairs)))]; m = p['drums']; a = int(r.integers(max(1, m['n'] - n))); d = w.slakh.get(m, a, n); bk = w.slakh.get(p['rest'], a, n) * db(r.uniform(-6, 5)); lab = False
        else:
            m = w.egmd.m[int(r.integers(len(w.egmd.m)))]; a = int(r.integers(max(1, m['n'] - n))); d = w.egmd.get(m, a, n); d /= np.abs(d).max() + 1e-6; bk, be = backing(w, r, n, None, []); lab = be is not None; ev += be or []
        if not lab: ok[C['bass']] = False
        q = abs(d); 
        for t, c, v in m['hits']:
            u = t - a / SR
            if .01 < u < SEC - .03:
                i = int(u * SR); pk = float(q[max(0, i - 60):i + S(.04)].max()); pre = float(q[max(0, i - S(.03)):max(1, i - 60)].max()) if i > S(.04) else 0
                if pk < .004 or (k < .08 and pk < pre * .9 and v < .7): continue   # the sampler has no sound for this note
                ev.append([u, c, v, pk])
        ev = [e if not (k >= .08 and e[1] == C['kick'] and False) else e for e in ev]
    else:
        if k < .55: g = w.gmd[int(r.integers(len(w.gmd)))]; sp = r.uniform(.85, 1.18); L = g['hits'][-1][0] / sp; t0 = r.uniform(0, max(0, L - SEC)); hits = [(t / sp - t0, CLASSES[c], v) for t, c, v in g['hits'] if 0 <= t / sp - t0 < SEC - .03]; f = None
        elif k < .94: f = patterns.fragment(r, SEC); hits = f['hits']
        else: f = patterns.fragment(r, SEC) if r.random() < .5 else None
        d, ev = drums(w, r, hits, n); bk, be = backing(w, r, n, f, hits)
        if be is None: ok[C['bass']] = False
        ev += be or []
    # drum bus, then the mix
    if len(ev) and rms(d) > 1e-6:
        if r.random() < .4: d = np.tanh(d / (np.abs(d).max() + 1e-6) * r.uniform(1, 4))
        if r.random() < .4: d = comp(r, d)
        if r.random() < .4: d = reverb(r, d, r.uniform(.03, .5), r.uniform(.15, 1.6))
        if r.random() < .4: d = eq(r, d)
        gd = .2 / rms(d) * db(r.uniform(-2, 0)); 
    else: gd = 1.
    gb = .2 / rms(bk) * db(r.normal(-3, 6) - 0) if rms(bk) > 1e-5 else 0.
    if r.random() < .08: gb *= .05
    for e in ev: e[3] *= gb if e[1] == C['bass'] else gd
    x = d * gd + bk * gb
    if r.random() < .3: x = eq(r, x)
    if r.random() < .3: x = comp(r, x)
    x /= np.percentile(np.abs(x), 99.5) + 1e-6
    if r.random() < .7: x = np.tanh(x * r.uniform(.5, 2.5))
    if r.random() < .25: x = lp(x, r.choice([5000, 7000, 7800, 9500]), 4)
    if r.random() < .3: x = x + noise(r, n) * db(r.uniform(-70, -38))
    rate = SR if r.random() < .5 else r.uniform(20200, 24400); keep and save_wav(keep, x, rate); X = features(x, rate, level_gain(x) * db(r.normal(0, 1.5))); X = np.pad(X, ((0, max(0, FRAMES - len(X))), (0, 0)))[:FRAMES]; q = SR / rate
    # what nobody could hear is neither right nor wrong
    top = {}; [top.__setitem__(e[1], max(top.get(e[1], 0), e[2])) for e in ev]; hear = .012 * (np.percentile(np.abs(d * gd + bk * gb), 99.5) + 1e-6); o = []
    for t, c, v, p in ev: t *= q; 
    for t, c, v, p in sorted(ev, key=lambda e: e[0]):
        if t * q >= SEC - .01: continue
        o.append((t * q, c, v / top[c] if p > hear and v > .07 else -1))
    return np.minimum(255, X * SCALE + .5).astype(np.uint8), o, ok
def main(split, seed, n, out, wavs=None):
    if wavs: os.makedirs(wavs, exist_ok=True)
    w = World(split); X = np.zeros((n, FRAMES, BANDS), np.uint8); ev = []; ok = np.ones((n, NC), bool); t0 = time.time()
    for i in range(n):
        for k in range(5):
            r = np.random.default_rng([seed, i, k, split == 'test'])
            try: X[i], o, ok[i] = clip(w, r, wavs and os.path.join(wavs, f'{os.path.basename(out)[:-4]}-{i:04d}.wav')); ev += [(i, *e) for e in o]; break
            except Exception as e:
                if k == 0: import traceback; traceback.print_exc()
    np.savez(out + '.tmp.npz', X=X, ev=np.array(ev, np.float32), ok=ok); os.replace(out + '.tmp.npz', out); print(out, n, 'clips', round(time.time() - t0), 's', flush=True)
if __name__ == '__main__': main(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), *sys.argv[4:])
