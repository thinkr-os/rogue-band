"""Small vectorised maths shared by the simulator. Everything is numpy, no state, closed form in time."""
import numpy as np


def prof(u, a, b):
    """Position 0..1 of a move whose speed is u^a (1-u)^b (normalised). b is real in 0..3 (mixture of the two integer neighbours).
    b=0: runs into something solid at full speed, b=1: turns round sharply, b=2: brakes in the air and stands still, b=3: brakes gently.
    a=b=2 is the minimum-jerk move."""
    u = np.clip(u, 0., 1.); a = np.asarray(a, float); b = np.asarray(b, float)
    p = u ** (a + 1)
    i1 = p * ((a + 2) - (a + 1) * u)
    i2 = p * ((a + 2) * (a + 3) / 2 - (a + 1) * (a + 3) * u + (a + 1) * (a + 2) / 2 * u * u)
    i3 = p * ((a + 2) * (a + 3) * (a + 4) / 6 - (a + 1) * (a + 3) * (a + 4) / 2 * u + (a + 1) * (a + 2) * (a + 4) / 2 * u * u - (a + 1) * (a + 2) * (a + 3) / 6 * u ** 3)
    k = np.clip(np.floor(b), 0, 2); f = b - k
    lo = np.where(k == 0, p, np.where(k == 1, i1, i2)); hi = np.where(k == 0, i1, np.where(k == 1, i2, i3))
    return lo + (hi - lo) * f


def brake_fraction(a):
    """For b=2: how long before standstill the deceleration peaks, as a fraction of the move."""
    a = np.maximum(np.asarray(a, float), 1.0001)
    r = (4 * a - np.sqrt(8 * a * a + 8 * a)) / (2 * a * (a - 1))
    return r / (1 + r)


_A = np.linspace(1.01, 12, 400); _F = brake_fraction(_A)


def a_for_brake(frac):
    """Inverse of brake_fraction (.045 .. .33)."""
    return np.interp(-np.asarray(frac, float), -_F, _A)


class Track:
    """Piecewise path. Each segment moves from where the path was to `p` during t0..t1 and holds there until the next segment starts."""

    def __init__(self, p):
        self.q = [(-1e9, -1e9 + 1, np.asarray(p, float), np.asarray(p, float), 2., 2.)]; self._c = None

    def at(self, t):
        for s in reversed(self.q):
            if t >= s[0]: return s[2] + (s[3] - s[2]) * float(prof((t - s[0]) / (s[1] - s[0]), s[4], s[5]))
        return self.q[0][2]

    def to(self, t0, t1, p, a=2., b=2.):
        """Move to p, arriving at t1. An unfinished earlier move is cut short at t0."""
        q = self.q; l = q[-1]; t0 = max(t0, l[0] + 1e-3)
        frm = l[3] if t0 >= l[1] else l[2] + (l[3] - l[2]) * float(prof((t0 - l[0]) / (l[1] - l[0]), l[4], l[5]))
        q.append((t0, max(t1, t0 + 2e-3), frm, np.asarray(p, float), a, b)); self._c = None

    @property
    def end(self): return self.q[-1][3]

    def __call__(self, t):
        if self._c is None:
            q = self.q; self._c = (np.array([s[0] for s in q]), np.array([s[1] for s in q]), np.array([s[2] for s in q]), np.array([s[3] for s in q]), np.array([s[4] for s in q]), np.array([s[5] for s in q]))
        t0, t1, p0, p1, a, b = self._c
        i = np.clip(np.searchsorted(t0, t, 'right') - 1, 0, None)
        s = prof((t - t0[i]) / (t1[i] - t0[i]), a[i], b[i])
        return p0[i] + (p1[i] - p0[i]) * (s if p0.ndim == 1 else s[:, None])


class Noise:
    """n independent smooth random signals of unit RMS: sums of k sinusoids between fmin and fmax with 1/f^slope amplitudes. Exact at any time."""

    def __init__(self, rng, n, fmin, fmax, k=5, slope=.7):
        f = np.exp(rng.uniform(np.log(fmin), np.log(fmax), (n, k))); A = f ** -slope; A *= np.sqrt(2) / np.sqrt((A * A).sum(1, keepdims=True))
        self.w = 2 * np.pi * f; self.p = rng.uniform(0, 2 * np.pi, (n, k)); self.A = A

    def __call__(self, t):
        return np.einsum('tnk,nk->tn', np.sin(t[:, None, None] * self.w + self.p), self.A)


def norm(v): return v / np.maximum(np.sqrt((v * v).sum(-1, keepdims=True)), 1e-9)
def dot(a, b): return (a * b).sum(-1, keepdims=True)


def rot(v, axis, ang):
    """Rodrigues: rotate v (T,3) about unit axis (T,3) by ang (T,)."""
    c = np.cos(ang)[:, None]; s = np.sin(ang)[:, None]
    return v * c + np.cross(axis, v) * s + axis * dot(axis, v) * (1 - c)


def euler(pitch, yaw, roll):
    """(T,3,3) = Ry(yaw) Rx(pitch) Rz(roll). Pitch > 0 bows forward (+z), yaw > 0 turns to the player's left (+x), roll > 0 tips to the player's right (-x)."""
    cx, sx, cy, sy, cz, sz = np.cos(pitch), np.sin(pitch), np.cos(yaw), np.sin(yaw), np.cos(roll), np.sin(roll)
    m = np.empty(np.shape(cx) + (3, 3))
    m[..., 0, 0] = cy * cz + sy * sx * sz; m[..., 0, 1] = -cy * sz + sy * sx * cz; m[..., 0, 2] = sy * cx
    m[..., 1, 0] = cx * sz; m[..., 1, 1] = cx * cz; m[..., 1, 2] = -sx
    m[..., 2, 0] = -sy * cz + cy * sx * sz; m[..., 2, 1] = sy * sz + cy * sx * cz; m[..., 2, 2] = cy * cx
    return m


def two_bone(root, target, l1, l2, pole):
    """Middle joint of a limb. Returns (mid, end, hinge axis): end = target, pulled in smoothly when out of reach."""
    d = target - root; L = np.sqrt((d * d).sum(-1, keepdims=True)); u = d / np.maximum(L, 1e-9)
    m = (l1 + l2) * .995; k = m * .93
    L2 = np.where(L > k, k + (m - k) * np.tanh((L - k) / (m - k)), L); L2 = np.maximum(L2, abs(l1 - l2) + .02)
    c = np.clip((l1 * l1 + L2 * L2 - l2 * l2) / (2 * l1 * L2), -1, 1)
    p = norm(pole - u * dot(pole, u))
    return root + u * (l1 * c) + p * (l1 * np.sqrt(np.maximum(1 - c * c, 0))), root + u * L2, np.cross(u, p)
