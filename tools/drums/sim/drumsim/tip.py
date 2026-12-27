"""Sticks. Where the tip of a held stick is (the same as render/page.js draws it), and players who mean the tip, not the fist: their kit is set up so that the tips land on the pads."""
import numpy as np
LONG = dict(sticks=.40, pens=.145); GRIP = .26      # length in metres, and where along it (from the middle) the hand holds it
# where the game draws its kit, in shoulder widths from the neck (DRUM_LANES[].air in src/drums/lanes.js), and the tighter one real kits have (.home)
AIR = np.array([[-.5, 1.25], [-1.5, .5], [.5, .2], [1.6, -.25], [1.5, 1.2]]); HOME = np.array([[-.15, 1.15], [-.95, .75], [.25, .55], [1.15, .1], [1.1, 1.2]])
# The stick nobody holds: tip = knuckles + GHOST[0] x (wrist - elbow) + GHOST[1] x (knuckles - wrist), leaning inwards by GHOST[2] s. A steady stand-in for tips(), fitted on simulated players
# (left over: .15 s across, .22 s up and down, of which .07 are the tracker's mistakes). src/drums/strike/features.js has the same numbers.
GHOST = (.4, 2.2, .19)


def tips(J, ext, held):
    """Tips of both sticks, (T,2,3) metres, from Motion.eval(t, full=True) before a left-hander is mirrored. held: 'sticks' | 'pens'."""
    l = LONG[held]; O = np.empty((len(J), 2, 3)); U = np.array([0, 1., 0])
    for h, q in ((0, 1.), (1, -1.)):
        d = ext['hand' + 'LR'[h]]; m = np.cross(d, U) * q; m = m / np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-6); a = d + .32 * m + U * (.10 + .6 * d[:, 1:2]); a = a / np.linalg.norm(a, axis=1, keepdims=True)
        O[:, h] = J[:, 7 + h] + .018 * d - .022 * U + a * l * (GRIP + .5)
    return O


def ghost(xy, s):
    """xy (...,17,2) joints on the picture, x mirrored as in the game; s (...) → how far each tip is from its knuckles, (...,2,2), left hand first."""
    O = []
    for h, m in ((0, -1.), (1, 1.)):
        e, w, k = xy[..., 3 + h, :], xy[..., 5 + h, :], xy[..., 7 + h, :]; g = GHOST[0] * (w - e) + GHOST[1] * (k - w); g[..., 0] -= m * GHOST[2] * s; O.append(g)
    return np.stack(O, -2)


def held(p, J, e):
    """Tips of the player's own left and right stick, (T,2,3) metres, from Motion.eval(t, full=True), or None for empty hands."""
    if p.held not in LONG: return None
    from .motion import mirror
    T = tips(mirror(J) if p.lefty else J, e, p.held)
    if p.lefty: T = T[:, ::-1].copy(); T[..., 0] *= -1
    return T


def of(clip, t): return held(clip.player, *clip.joints(t, True)) if hasattr(getattr(clip, 'motion', None), 'eval') else None      # recorded people hold nothing


# What a tracker makes of a tip, in s: it is thin, the fastest thing in the picture, and hides behind the hand when it points at the camera. Guesses until measured with test/drums-sim-tip.py.
NOISE = dict(offset=.03, pose=.03, slow=.03, white=.008, blur=.5, lost=dict(rate=4., last=.10, size=.5), conf=1.6, confblur=1.8, conferr=3., conflost=3.5, seen=.8)


def track(rng, cam, tip, blur, hand, body, noise=None):
    """True tips on the picture (T,2,2) → what the eyes report (T,2,3). blur: way during the exposure, hand: the knuckles, body: s, all in picture heights."""
    from .camera import _ar
    N = noise or NOISE; T = len(tip); q = np.exp(rng.normal(.2, .4)) * np.exp(rng.normal(0, .2, 2)); v = np.linalg.norm(blur, axis=2) / body; d = blur / body / np.maximum(v, 1e-6)[..., None]; k = lambda tau: float(np.exp(-1 / cam.fps / tau))
    slow = _ar(rng, T, 4, k(.4)).reshape(T, 2, 2); fast = _ar(rng, T, 4, k(.03)).reshape(T, 2, 2); short = np.linalg.norm(tip - hand, axis=2) / body; hid = np.exp(-(short / .16) ** 2)      # pointing at the camera
    err = rng.normal(0, N['offset'], (1, 2, 2)) + slow * (N['slow'] + .06 * hid[..., None]) + rng.normal(0, N['white'], (T, 2, 2)) + (d * fast[..., :1] + fast * .35) * (N['blur'] * np.sqrt(np.minimum(v, .5)) * .5)[..., None]; err *= q[None, :, None]; lose = np.zeros((T, 2))
    for h in (0, 1):
        for i in np.flatnonzero(rng.random(T) < N['lost']['rate'] * (.15 + (v[:, h] / .08).clip(0, 2.5) + hid[:, h]) / cam.fps * q[h]):
            e = slice(i, min(i + 1 + int(rng.exponential(N['lost']['last']) * cam.fps), T)); r = rng.random(); goal = hand[e, h] - tip[e, h] if r < .6 else tip[max(i - 2, 0), h] - tip[e, h] if r < .85 else np.broadcast_to(rng.normal(0, N['lost']['size'], 2) * body, (e.stop - i, 2)); err[e, h] += goal / body * rng.uniform(.4, 1.); lose[e, h] = 1
    out = tip + err * body; c = N['conf'] + rng.normal(0, .5) - N['confblur'] * (1 - np.exp(-v / .08)) - hid - N['conferr'] * np.minimum(np.linalg.norm(err, axis=2), .6) - N['conflost'] * rng.uniform(.3, 1.2) * lose + _ar(rng, T, 2, .8) * .6
    x, y = out[..., 0], out[..., 1]; c = np.where((x < 0) | (x > cam.aspect) | (y < 0) | (y > 1), -4., c); return np.concatenate([out, (1 / (1 + np.exp(-c)))[..., None]], 2).astype('f4')


def settle(p, layout, cam):
    """The kit hangs in the picture: moves the player's pads until what they drum with (tip of the stick, or of the one drawn for empty hands) lands on `layout` (5,2; shoulder widths of .77 s from the neck, right-handed) as this camera sees it. Each hand has its own way to every pad. How deep the kit is stays."""
    from .motion import Motion, Track
    m = Motion(p, np.random.default_rng(1), 100.); q = -1. if p.lefty else 1.; K = np.repeat(p.kit[None], 2, 0); L = np.tile(np.arange(5), 2); hand = np.repeat([0, 1], 5); own = 1 - hand if p.lefty else hand; k = np.arange(10); t = k * 10. + 5; p.inset = 0.; goal = layout[L] * np.array([q, 1.]) * .77; moving, cam.track = cam.track, None; rest = [m.top0 + p.kit[l] for l in (0, 2)]
    for _ in range(6):
        m.base = [Track(rest[0]), Track(rest[1])]; m.free = [Track(0.), Track(0.)]; m.att = [Track(0.), Track(0.)]; m._r = None
        for i in k:
            for h in (0, 1): m.base[h].to(i * 10. + 1, i * 10. + 2, m.top0 + K[h, L[i]] if h == hand[i] else rest[h])
        J, e = m.eval(t, True); xy = cam.project(J)[0]; n = (xy[:, 1] + xy[:, 2]) / 2; s = .5 * (np.linalg.norm(n - (xy[:, 9] + xy[:, 10]) / 2, axis=1) + 1.3 * np.linalg.norm(xy[:, 1] - xy[:, 2], axis=1)); T = held(p, J, e); X = cam.project(T)[0] if T is not None else xy[:, 7:9] + ghost(xy, s)
        d = (goal - (X[k, own] - n) / s[:, None]) * s[:, None] * (np.linalg.norm(cam.pos - m.top0) / cam.F); K[hand, L, 0] -= .8 * q * d[:, 0]; K[hand, L, 1] -= .8 * d[:, 1]; K = np.clip(K, [-.95, -.85, .1], [.95, .5, .6])
    cam.track = moving; p.kit = K[[0, 0, 1, 1, 1], np.arange(5)]; p.each = K; p.goal = goal[:5]; return p


def kit(p, rng, cam):
    """The kit of somebody who plays the game: where it is drawn, or closer together like a real one, a little off everywhere."""
    if p.mind != 'tip': return p
    u = 1. if rng.random() < .6 else float(rng.uniform(0, 1.1)); return settle(p, (HOME + (AIR - HOME) * u) * rng.uniform(.9, 1.1, 2) + rng.normal(0, .1, (5, 2)), cam)
