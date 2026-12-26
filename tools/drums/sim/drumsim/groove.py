"""Groove MIDI Dataset v1.0.0 (Gillick et al. 2019, CC BY 4.0) as drum-lane performances, split so that no drummer is in two splits."""
import io, csv, os, zipfile, urllib.request
import numpy as np
from .stick import stick

URL = 'https://storage.googleapis.com/magentadata/datasets/groove/groove-v1.0.0-midionly.zip'
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..'))
OUT = os.path.join(ROOT, 'test', 'out', 'drums')
ZIP = os.path.join(OUT, 'dl', 'groove', 'groove-v1.0.0-midionly.zip')
CACHE = os.path.join(OUT, 'sim', 'groove-v3.npz')
# The published split shares drummers between train and test. Ours does not: a drummer is in one split only, and nothing the dataset calls test or validation is in our train.
DRUMMERS = {'train': (1, 2, 5, 6, 8, 10), 'validation': (3, 4, 9), 'test': (7,)}
SNARE, HAT, TOM, CRASH, FLOOR, KICK, PEDAL, RIDE = 0, 1, 2, 3, 4, 5, 6, 7   # PEDAL and RIDE are only used in here
NOTE = {36: KICK, 35: KICK, 38: SNARE, 40: SNARE, 37: SNARE, 39: SNARE, 48: TOM, 50: TOM, 45: TOM, 47: TOM, 43: FLOOR, 58: FLOOR, 41: FLOOR, 46: HAT, 26: HAT, 42: HAT, 22: HAT,
        44: PEDAL, 49: CRASH, 55: CRASH, 57: CRASH, 52: CRASH, 51: RIDE, 59: RIDE, 53: RIDE}


def read_midi(data):
    """Minimal Standard MIDI File reader → (note-ons [(seconds, note, velocity)], bpm)."""
    assert data[:4] == b'MThd'; ntrk = int.from_bytes(data[10:12], 'big'); div = int.from_bytes(data[12:14], 'big'); p = 8 + int.from_bytes(data[4:8], 'big')
    ev = []; tempo = []
    for _ in range(ntrk):
        assert data[p:p + 4] == b'MTrk'; end = p + 8 + int.from_bytes(data[p + 4:p + 8], 'big'); p += 8; t = 0; st = 0
        def var(p):
            v = 0
            while True:
                c = data[p]; p += 1; v = v << 7 | c & 127
                if c < 128: return v, p
        while p < end:
            d, p = var(p); t += d; c = data[p]
            if c & 128: st = c; p += 1
            if st == 0xFF:
                k = data[p]; n, p = var(p + 1)
                if k == 0x51: tempo.append((t, int.from_bytes(data[p:p + 3], 'big')))
                p += n
            elif st in (0xF0, 0xF7): n, p = var(p); p += n
            elif st >> 4 in (0xC, 0xD): p += 1
            else:
                if st >> 4 == 9 and data[p + 1]: ev.append((t, data[p], data[p + 1]))
                p += 2
        p = end
    tempo = sorted(tempo) or [(0, 500000)]
    if tempo[0][0] > 0: tempo.insert(0, (0, 500000))
    tk = np.array([x[0] for x in tempo]); us = np.array([x[1] for x in tempo]); s0 = np.concatenate([[0], np.cumsum(np.diff(tk) * us[:-1])]) / div / 1e6
    def sec(t): i = np.searchsorted(tk, t, 'right') - 1; return s0[i] + (t - tk[i]) * us[i] / div / 1e6
    return sorted((sec(t), n, v) for t, n, v in ev), 6e7 / us[0]


def _build():
    if not os.path.exists(ZIP):
        os.makedirs(os.path.dirname(ZIP), exist_ok=True); urllib.request.urlretrieve(URL, ZIP)
    z = zipfile.ZipFile(ZIP); rows = list(csv.DictReader(io.StringIO(z.read('groove/info.csv').decode())))
    T, L, V, S, meta = [], [], [], [], []
    for r in rows:
        d = int(r['drummer'][7:]); split = next(k for k, v in DRUMMERS.items() if d in v)
        if split == 'train' and r['split'] != 'train': continue
        ev, bpm = read_midi(z.read('groove/' + r['midi_filename']))
        ev = [(t, NOTE[n], v) for t, n, v in ev if n in NOTE]
        if len(ev) < 4: continue
        # flams and double triggers: same lane within 25 ms counts once, the louder one
        out = []; lastL = {}
        for t, l, v in ev:
            j = lastL.get(l)
            if j is not None and t - out[j][0] < .025: out[j] = (out[j][0], l, max(v, out[j][2])); continue
            lastL[l] = len(out); out.append((t, l, v))
        t = np.array([e[0] for e in out]); l = np.array([e[1] for e in out], np.int8); v = np.array([e[2] for e in out]) / 127
        s = np.stack([stick(t, np.where(l == RIDE, CRASH, l), v, style, np.random.default_rng(len(T) * 7 + style)) for style in range(3)])
        meta.append((split, d, r['id'], bpm, r['beat_type'], r['style'], r['time_signature'])); T.append(t); L.append(l); V.append(v); S.append(s)
    off = np.cumsum([0] + [len(t) for t in T])
    os.makedirs(os.path.dirname(CACHE), exist_ok=True); tmp = CACHE + f'.{os.getpid()}.npz'
    np.savez_compressed(tmp, t=np.concatenate(T).astype('f8'), lane=np.concatenate(L), vel=np.concatenate(V).astype('f4'), limb=np.concatenate(S, 1), off=off,
                        split=np.array([m[0] for m in meta]), drummer=np.array([m[1] for m in meta]), id=np.array([m[2] for m in meta]), bpm=np.array([m[3] for m in meta]),
                        beat=np.array([m[4] for m in meta]), style=np.array([m[5] for m in meta]), sig=np.array([m[6] for m in meta]))
    os.replace(tmp, CACHE)


class Groove:
    """Performances of one split. pick(rng, seconds) → a random stretch: dict(t from 0, lane 0..5, vel, limb 0=L 1=R 2=foot 3=other foot, bpm, drummer, id)."""

    def __init__(self, split):
        if not os.path.exists(CACHE): _build()
        z = np.load(CACHE); self.z = {k: z[k] for k in z.files}; self.rows = np.flatnonzero(self.z['split'] == split); o = self.z['off']
        self.dur = np.array([self.z['t'][o[i + 1] - 1] - self.z['t'][o[i]] for i in self.rows]); self.p = np.minimum(self.dur, 90) + 2; self.p = self.p / self.p.sum()

    def pick(self, rng, seconds, style=0, rate=1., ride=3):
        i = rng.choice(len(self.rows), p=self.p); r = self.rows[i]; z = self.z; a, b = z['off'][r], z['off'][r + 1]; t = z['t'][a:b]
        s = seconds * rate; start = t[0] + (rng.uniform(0, self.dur[i] - s) if self.dur[i] > s else 0.); m = (t >= start - 1e-6) & (t < start + s); k = np.flatnonzero(m) + a
        lane = z['lane'][k].astype(int).copy(); limb = z['limb'][style][k].astype(int).copy(); lane[lane == RIDE] = ride; limb[lane == PEDAL] = 3; lane[lane == PEDAL] = 6
        return dict(t=(z['t'][k] - start) / rate, lane=lane, vel=z['vel'][k].astype(float), limb=limb, bpm=float(z['bpm'][r]) * rate, drummer=int(z['drummer'][r]), id=str(z['id'][r]))
