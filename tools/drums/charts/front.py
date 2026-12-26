"""The same picture as src/drums/chart/front.js, vectorised. Keep the two identical: test/drums-chart.test.mjs compares them."""
import numpy as np
from scipy.signal import fftconvolve
FPS = 100; BANDS = 56
LOW = [35 + 22 * i for i in range(9)]
while LOW[-1] * 2 ** (1 / 7) < 1500: LOW.append(LOW[-1] * 2 ** (1 / 7))
HIGH = [1050.0]
while len(HIGH) < BANDS - len(LOW): HIGH.append(HIGH[-1] * (10400 / 1050) ** (1 / (55 - len(LOW))))
LOWS = len(LOW)

def bank(centres, fs, N):
    b = fs / N; top = N // 2; F = np.zeros((len(centres), top + 1), np.float32)
    for i, c in enumerate(centres):
        up = max(b, (centres[i + 1] if i + 1 < len(centres) else c + (c - centres[i - 1])) - c); dn = max(b, c - (centres[i - 1] if i else c - up)); k = np.arange(max(1, int(np.ceil((c - dn) / b))), min(top, int(np.floor((c + up) / b))) + 1)
        if not len(k): continue
        f = k * b; w = np.maximum(0, np.where(f < c, 1 - (c - f) / dn, 1 - (f - c) / up)); s = w.sum()
        if s > 0: F[i, k] = w * (up + dn) / (2 * b) / s
    return F
def decimate(x, M):
    if M == 1: return x
    h = 8 * M; i = np.arange(-h, h + 1); a = np.abs(i); w = np.sinc(a * .92 / M) * (.42 + .5 * np.cos(np.pi * a / (h + 1)) + .08 * np.cos(2 * np.pi * a / (h + 1))); w /= w.sum()
    return fftconvolve(x, w.astype(np.float32), mode='same')[::M].astype(np.float32)
_c = {}
def setup(fs):
    if fs not in _c:
        N = 1 << int(np.floor(np.log2(fs * .0445) + .5)); n = N // 2; hw = lambda m: (lambda w: (w * 2 / w.sum()).astype(np.float32))(.5 - .5 * np.cos(2 * np.pi * np.arange(m) / m)); _c[fs] = (N, n, hw(N), hw(n), bank(LOW, fs, N), bank(HIGH, fs, n))
    return _c[fs]
def features(x, rate, gain=1.0):
    """mono float32 -> (frames, BANDS) float32"""
    M = max(1, int(np.floor(rate / 22050 + 1e-6))); fs = rate / M; x = decimate(np.asarray(x, np.float32) * gain, M); N, n, w1, w2, F1, F2 = setup(fs)
    T = int(np.floor((len(x) - 1) * FPS / fs + 1e-9)) + 1; c = np.floor(np.arange(T) * fs / FPS + .5).astype(np.int64); p = np.concatenate([np.zeros(N, np.float32), x, np.zeros(N, np.float32)]); out = np.empty((T, BANDS), np.float32)
    for a in range(0, T, 4096):
        q = c[a:a + 4096, None] + N; P1 = np.abs(np.fft.rfft(p[q - N // 2 + np.arange(N)] * w1, axis=1)) ** 2; P2 = np.abs(np.fft.rfft(p[q - n // 2 + np.arange(n)] * w2, axis=1)) ** 2
        out[a:a + 4096, :LOWS] = P1.astype(np.float32) @ F1.T; out[a:a + 4096, LOWS:] = P2.astype(np.float32) @ F2.T
    return np.log10(1 + 1000 * np.sqrt(np.maximum(out, 0)))
def level_gain(x):
    """as levelGain() in src/analysis/features.js"""
    n = len(x); B = min(4000, max(1, n // 512)); i = (np.arange(B) * (n - 512) // max(1, B)).astype(np.int64).clip(0); e = np.sqrt((np.lib.stride_tricks.sliding_window_view(np.pad(x, (0, 512)), 512)[i][:, ::2] ** 2).mean(1)); r = np.sort(e)[int(B * .9)]
    return min(60, .2 / r) if r > 1e-5 else 1.0
SCALE = 75   # uint8 storage of the log values
