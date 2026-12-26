"""A phone on a shelf: where it stands, what it sees, when it takes pictures, and (for training without pictures) what a body tracker would make of them."""
import json, os
import numpy as np


class Camera:
    """Position in the player's frame (metres), looking at the player. F = focal length in picture heights."""

    def __init__(self, rng, player, view=None, fps=None, aspect=None, top=None, moving=False):
        R = rng; s = self; p = player; s.aspect = aspect or (16 / 9 if R.random() < .9 else 4 / 3)
        s.fps = float(fps or R.choice([30, 60, 24, 25, 15, 20], p=[.35, .50, .03, .04, .04, .04]))
        s.hfov = float(np.radians(np.clip(R.normal(66, 6), 52, 80) if R.random() < .88 else R.choice([42, 100, 108]))); s.F = s.aspect / (2 * np.tan(s.hfov / 2)); s.k1 = float(R.normal(0, .025) - (.10 if s.hfov > 1.6 else 0))
        s.view = view or str(R.choice(['feet', 'knees', 'waist'], p=[.70, .19, .11]))
        head = (player.seat + .085 if player.pose == 'sit' else player.H * .53) + player.torso + player.neck + player.noseup + .14
        lo = {'feet': -.11, 'knees': (.30 if p.pose == 'sit' else .36), 'waist': (.52 if p.pose == 'sit' else .80)}[s.view] * p.H / 1.72; hi = head + (R.uniform(.05, .55) if top is None else top)
        s.h = float(np.clip(R.normal(.95, .35), .15, 2.1)); s.az = float(np.radians(np.clip(R.normal(0, 14), -48, 48))); vf = 2 * np.arctan(.5 / s.F); need = (hi - lo) * float(R.uniform(1.03, 1.35))
        s.d = float(np.clip(max(need / (2 * np.tan(vf / 2)), (p.sw + .9) / (s.aspect / s.F)), .75, 4.6)) + (.25 if p.pose == 'sit' and s.view == 'feet' else 0)
        s.pos = np.array([np.sin(s.az) * s.d + R.normal(0, .12), s.h, np.cos(s.az) * s.d]); aim = np.array([R.normal(0, .07) * s.d * .5, (hi + lo) / 2 + R.normal(0, .04), 0.]); s.roll = float(np.radians(R.normal(0, 1.4)))
        f = aim - s.pos; s.f = f / np.linalg.norm(f); r = np.cross(s.f, [0, 1., 0]); r /= np.linalg.norm(r); u = np.cross(r, s.f); c, q = np.cos(s.roll), np.sin(s.roll); s.r, s.u = r * c + u * q, u * c - r * q
        ex = R.random(); s.exposure = float(min({True: R.uniform(1 / 33, 1 / 24), False: np.exp(R.uniform(np.log(1 / 400), np.log(1 / 45)))}[bool(ex < .38)], .97 / s.fps)); s.light = float(np.clip(1 - s.exposure * 24 * R.uniform(.4, .9), 0, 1))
        s.drop = float(R.choice([0, .004, .03], p=[.55, .3, .15])); s.repeat = float(R.choice([0, .004, .03], p=[.7, .2, .1])); s.jitter = float(np.exp(R.uniform(np.log(.0003), np.log(.006)))); s.shake = float(R.choice([0, .0004, .0015], p=[.8, .15, .05])); s.rolling = float(R.uniform(.004, .022))
        s.moving = bool(moving) if isinstance(moving, (bool, np.bool_)) else bool(R.random() < moving); s.track = None      # moving: True, False or the share of cameras that follow the player; follow() makes the movement

    def follow(s, clip, rng, seconds):
        """A webcam on a motor gimbal with its own person tracking switched on (after the OBSBOT Tiny 2 Lite: up to 120 degrees/s, digital zoom, 67.2 degrees wide). It keeps the shoulders where they were in the picture,
        ignores small moves, starts and stops softly at 10..40 degrees/s, now and then at 120, sometimes frames the player anew, and zooms 1.0..1.6 in steps of .5..2 s. The numbers of its control loop are guesses, not measured."""
        R = rng; dt = 1 / 120; t = np.arange(-.6, seconds + .6, dt); n = len(t); J = clip.joints(t); d = (J[:, 1] + J[:, 2]) / 2 - s.pos; rad = np.pi / 180; W = np.stack([np.unwrap(np.arctan2(d[:, 0], d[:, 2])), np.arcsin(d[:, 1] / np.linalg.norm(d, axis=1))], 1); W = W - W[0]
        x = R.exponential(5.)
        while x < seconds: W[t > x] += R.normal(0, 1, 2) * np.array([5., 3.]) * rad; x += R.exponential(8.)      # frames the player anew
        lag = int(R.uniform(.08, .35) / dt); W = np.concatenate([np.repeat(W[:1], lag, 0), W[:n - lag]]); out = np.zeros((n, 2)); v_usual = float(np.exp(R.uniform(np.log(10), np.log(40)))) * rad
        for a in (0, 1):
            w = W[:, a].tolist(); dead = float(R.uniform(1.5, 6)) * rad; k = float(R.uniform(3, 7)); ramp = float(R.uniform(.12, .4)); p = v = 0.; go = False; vm = v_usual; o = out[:, a]
            for i in range(n):
                e = w[i] - p
                if not go and abs(e) > dead: go = True; vm = 120 * rad if R.random() < .1 else v_usual
                if go and abs(e) < .15 * dead and abs(v) < 2 * rad: go = False
                aim = max(-vm, min(vm, e * k)) if go else 0.; q = vm / ramp * dt; v += max(-q, min(q, aim - v)); p += v * dt; o[i] = p
        zoom = np.ones(n); x = R.exponential(4.); z = 1.
        while x < seconds:
            z1 = float(R.uniform(1., 1.6)) if R.random() < .75 else 1.; L = float(R.uniform(.5, 2.)); q = np.clip((t - x) / L, 0, 1); zoom = np.where(t > x, z + (z1 - z) * q * q * (3 - 2 * q), zoom); z = z1; x += L + R.exponential(6.)
        s.track = (t, out, zoom)

    def axes(s, t):
        """Where the camera looks at times t: forward, right, up, each (T,3)."""
        t = np.asarray(t, float)
        if s.track is None: return tuple(np.broadcast_to(v, (len(t), 3)) for v in (s.f, s.r, s.u))
        T, a, _ = s.track; ya = np.arctan2(s.f[0], s.f[2]) + np.interp(t, T, a[:, 0]); pi = np.clip(np.arcsin(s.f[1]) + np.interp(t, T, a[:, 1]), -1.3, 1.3); f = np.stack([np.cos(pi) * np.sin(ya), np.sin(pi), np.cos(pi) * np.cos(ya)], 1)
        r = np.cross(f, [0, 1., 0]); r /= np.linalg.norm(r, axis=1, keepdims=True); u = np.cross(r, f); c, q = np.cos(s.roll), np.sin(s.roll); return f, r * c + u * q, u * c - r * q

    def zoomed(s, t): return np.ones(len(t)) if s.track is None else np.interp(t, s.track[0], s.track[2])

    def project(s, X, t=None, tz=None):
        """(…,3) metres → (…,2) picture heights, x already mirrored, and depth. A moving camera needs the time of every row, X (T,joints,3) and t (T); tz = the time of the picture it belongs to (the zoom is made on whole pictures)."""
        d = X - s.pos
        if s.track is None: a, b, c, Z = d @ s.f, d @ s.r, d @ s.u, 1.
        else:
            if t is None: raise ValueError('this camera moves: project() needs the times')
            f, r, u = s.axes(t); a, b, c = (np.einsum('tjx,tx->tj', d, v) for v in (f, r, u)); Z = s.zoomed(t if tz is None else tz)[:, None]
        z = np.maximum(a, .05); x = b / z * s.F; y = -c / z * s.F; k = (1 + s.k1 * np.minimum((x * x + y * y), 2.)) * Z; return np.stack([s.aspect / 2 - x * k, .5 + y * k], -1), z

    def motion(s, t):
        """How the standing background moved in the picture from each time to the next, (T,3) = dx, dy, dz in the units of kp: a wall point at q goes to c + (q - c) * (1 + dz) + (dx, dy), c = the middle of the picture. Zeros for a camera that stands still and for the first row.
        The best such fit over the whole picture; what a turning wide lens does beyond that (corners bend) is left over."""
        t = np.asarray(t, float); out = np.zeros((len(t), 3))
        if s.track is None or len(t) < 2: return out
        g = np.stack(np.meshgrid(np.linspace(-.45, .45, 7) * s.aspect, np.linspace(-.45, .45, 5)), -1).reshape(-1, 2); f, r, u = s.axes(t); Z = s.zoomed(t)[:-1, None, None]; w = g[None] / Z / s.F
        X = s.pos + 10 * (f[:-1, None] + r[:-1, None] * w[..., :1] - u[:-1, None] * w[..., 1:]); c = np.array([s.aspect / 2, .5]); a = s.project(X, t[:-1])[0] - c; b = s.project(X, t[1:])[0] - c
        am, bm = a.mean(1, keepdims=True), b.mean(1, keepdims=True); k = ((a - am) * (b - bm)).sum((1, 2)) / ((a - am) ** 2).sum((1, 2)); out[1:, :2] = bm[:, 0] - k[:, None] * am[:, 0]; out[1:, 2] = k - 1; return out

    def clock(s, rng, t0, t1):
        """Frames between t0 and t1: (exposure middle, reported time, index of the picture shown). A repeated picture has a new time and an old index."""
        n = int((t1 - t0) * s.fps) + 2; t = t0 + rng.uniform(0, 1 / s.fps) + np.arange(n) / s.fps; t = t[t < t1]; keep = rng.random(len(t)) >= s.drop; t = t[keep]; n = len(t); src = np.arange(n)
        rep = rng.random(n) < s.repeat; rep[:1] = False; src = np.maximum.accumulate(np.where(rep, 0, src)); stamp = t + np.abs(rng.normal(0, s.jitter, n)); stamp = np.maximum.accumulate(stamp + np.arange(n) * 1e-7)
        return t[src], stamp, src


# What a body tracker makes of a perfect joint. All lengths in the player's shoulder-to-hip length on the picture (about half a metre). Fitted to the real tracker (tools/drums/track.mjs) on the
# rendered films with test/drums-sim-noise.py: its mistakes are mostly not white jitter but slow (they depend on the pose and last many frames), grow with the root of the motion blur, and now and then a blurred hand is lost for a few frames.
_ORDER = ['nose', 'sh', 'sh', 'el', 'el', 'wr', 'wr', 'ha', 'ha', 'hip', 'hip', 'kn', 'kn', 'an', 'an', 'toe', 'toe']
_K = lambda *v: dict(zip(['nose', 'sh', 'el', 'wr', 'ha', 'hip', 'kn', 'an', 'toe'], v))
NOISE = dict(offset=_K(.034, .036, .030, .050, .070, .040, .054, .052, .064),      # constant per clip (where this tracker thinks the joint sits)
             pose=_K(.014, .013, .020, .030, .044, .014, .020, .014, .022),        # changes with where the limb is
             slow=_K(.012, .010, .016, .018, .026, .013, .011, .007, .012), tau=.60, white=_K(.0025, .0025, .003, .004, .006, .003, .0025, .0025, .004),
             blur=_K(.05, .05, .14, .30, .42, .08, .10, .10, .16), across=.85, lost=dict(rate=2.2, size=.45, last=.11), spread=.45, light=.8,
             conf=_K(1.7, 1.3, 1.45, 1.15, .5, .7, .7, 1., .4), confblur=_K(.3, .3, .9, 1.3, 1., .3, .3, .5, .6), confsd=_K(.4, .4, .5, .5, .5, .4, .4, .4, .4), confout=_K(0., 0., 0., 0., 0., 0., 0., 0., 0.), conferr=2.5, conflost=3.5,      # confidence: log-odds at rest, what blur takes, how much it wanders, what being off the picture takes, what a big mistake takes, what losing a hand takes
             bias=np.zeros((17, 2)))      # where this tracker always puts a joint, against the anatomical one
_FIT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'noise.json')      # written by test/drums-sim-noise.py --fit
if os.path.exists(_FIT):
    with open(_FIT, encoding='utf8') as _f: NOISE.update({k: np.array(v) if k == 'bias' else v for k, v in json.load(_f)['noise'].items()})


def _ar(rng, T, n, rho):
    e = rng.normal(0, 1, (T, n)); k = np.sqrt(1 - rho * rho); w = np.empty_like(e); w[0] = e[0]
    for i in range(1, T): w[i] = rho * w[i - 1] + k * e[i]
    return w


def track(rng, cam, kp, blur, z, noise=NOISE):
    """True 2-D joints (T,17,2) → what a tracker reports (T,17,3). blur = how far each joint moved during the exposure (T,17,2), z = depth (kept for callers; unused)."""
    T = len(kp); N = noise; g = lambda k: np.array([N[k][q] for q in _ORDER]); mid = (kp[:, 9] + kp[:, 10]) / 2; body = float(np.median(np.linalg.norm((kp[:, 1] + kp[:, 2]) / 2 - mid, axis=1))) + 1e-3
    q = np.exp(rng.normal(0, N['spread'] * .6) + N['light'] * (.35 - cam.light) * .8 + rng.normal(0, N['spread'], 17)); q[8] = q[6] * np.exp(rng.normal(0, .2)); q[7] = q[5] * np.exp(rng.normal(0, .2))     # this film, and each joint in it, is easier or harder
    rel = (kp - mid[:, None]) / body; s = np.linalg.norm(blur, axis=2) / body; d = blur / body / np.maximum(s, 1e-6)[..., None]
    off = rng.normal(0, 1, (17, 2)) * g('offset')[:, None]; off[7:9] += .6 * off[5:7]; off[15:17] += .5 * off[13:15]; off = off + N['bias']
    fr = rng.normal(0, 2.6, (3, 17, 2, 2)); ph = rng.uniform(0, 6.3, (3, 17, 2)); field = np.sin(np.einsum('tjx,kjcx->tkjc', rel, fr) + ph).sum(1) * .82; field -= np.median(field, 0)
    slow = _ar(rng, T, 34, float(np.exp(-1 / cam.fps / N['tau']))).reshape(T, 17, 2); fast = _ar(rng, T, 34, float(np.exp(-1 / cam.fps / .045))).reshape(T, 17, 2)
    err = field * g('pose')[None, :, None] + slow * g('slow')[None, :, None] + rng.normal(0, 1, (T, 17, 2)) * g('white')[None, :, None]; amp = g('blur') * np.sqrt(np.minimum(s, .5)); perp = np.stack([-d[..., 1], d[..., 0]], -1)
    err += (d * fast[..., :1] + perp * fast[..., 1:] * N['across']) * amp[..., None]; err *= q[None, :, None]; err[:, 7:9] += .7 * err[:, 5:7]; err[:, 15:17] += .5 * err[:, 13:15]
    lose = np.zeros((T, 17))   # a hand (with its wrist) is lost for some frames: it stays where it was, or jumps to something else
    for h in (0, 1):
        p = N['lost']['rate'] * (s[:, 5 + h] / .05).clip(0, 2.5) / cam.fps * q[5 + h] * (1.6 - cam.light)
        for i in np.flatnonzero(rng.random(T) < p):
            L = 1 + int(rng.exponential(N['lost']['last']) * cam.fps); e = slice(i, min(i + L, T)); r = rng.random(); o = 6 - h
            goal = kp[max(i - 2, 0), 5 + h] - kp[e, 5 + h] if r < .5 else (kp[e, o] - kp[e, 5 + h] if r < .62 else np.broadcast_to(rng.normal(0, N['lost']['size'] * .8, 2) * body, (e.stop - i, 2)))
            err[e, 5 + h] += goal / body * rng.uniform(.5, 1.); err[e, 7 + h] += goal / body * rng.uniform(.6, 1.1); err[e, 3 + h] += goal / body * rng.uniform(0, .6); lose[e, 5 + h] = lose[e, 7 + h] = 1
    out = kp + (off[None] + err) * body; lo = g('conf') + rng.normal(0, .25, 17) - .5 * (.6 - cam.light) - g('confblur') * (1 - np.exp(-s / .04)) - N['conferr'] * np.minimum(np.linalg.norm(err, axis=2), .6) - N['conflost'] * rng.uniform(.4, 1.4) * lose + _ar(rng, T, 17, .8) * g('confsd')
    # outside the picture: the tracker puts the joint near the edge and is only a little less sure of it, so nobody may trust its confidence there
    x, y = out[..., 0], out[..., 1]; o = np.maximum(np.maximum(-x, x - cam.aspect), np.maximum(-y, y - 1)); gone = o > 0; c = 1 / (1 + np.exp(-np.where(gone, lo - g('confout') * np.minimum(.6 + o * 4, 1.3), lo)))
    out = np.where(gone[..., None], np.stack([np.clip(x, 0, cam.aspect), np.clip(y, 0, 1)], -1) + slow * .008 + rng.normal(0, .003, (T, 17, 2)), out)
    return np.concatenate([out, np.clip(c, .01, 1.)[..., None]], 2).astype('f4')
