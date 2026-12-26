"""Everything a player does in front of the camera that is not drumming. Each activity fills t0..t1 of a Motion. None of them may produce a hit."""
import numpy as np
V = lambda x, y, z: np.array([x, y, z], float)
N = 'LR'; Q = (1, -1)


def _go(m, h, t0, dt, pt, att=1., flex=None, jit=.02, b=2.2):
    m.base[h].to(t0, t0 + dt, np.asarray(pt) + m.R.normal(0, jit, 3), 1.7, b); m.att[h].to(t0, t0 + dt * .7, att); m.h[h].to(t0, t0 + dt * .7, 0., 1.5, 2.); m.bobt[h].to(t0, t0 + .1, 0.); m.free[h].to(t0, t0 + .3, 1.)
    if flex is not None: m.flex[h].to(t0, t0 + dt, flex)
    return t0 + dt


def _osc(m, h, a, b, amp, f, flex=0., shp=0, ph=None): m.osc[h].append((a, b, np.asarray(amp, float), f, m.R.uniform(0, 6.3) if ph is None else ph, flex, shp))
def rest(m, h, t0, dt=.8): m._rest(h, t0, t0 + dt); m.free[h].to(t0, t0 + .3, 1.)


def calm(m, t0, g=0.):
    m.grv.to(t0, t0 + .8, g); m.bow.to(t0, t0 + .9, V(0, 0, 0)); m.turnt.to(t0, t0 + .9, 0.); m.head.to(t0, t0 + .7, V(*(m.R.normal(0, .12, 3) * V(1, 1.6, .5))))


def resting(m, t0, t1):
    k = m.R.random(); calm(m, t0)
    for h in (0, 1):
        if k < .45: rest(m, h, t0 + m.R.uniform(0, .3))
        elif k < .65: _go(m, h, t0, .8, m.anchor['belly'] + V(Q[h] * .05, -.06, .03), .6, -.1)
        elif k < .8 and m.p.pose == 'sit': _go(m, h, t0, .8, m.anchor['knee' + N[h]], 0., -.2)
        elif k < .9: _go(m, h, t0, .9, m.anchor['chest'] + V(-Q[h] * .09, -.10 - .04 * h, .06), 1., 0.)      # arms folded
        else: rest(m, h, t0)
    _fidget(m, t0 + .8, t1)


def _fidget(m, a, b):
    t = a
    while t < b - 1.4:
        t += m.R.exponential(2.2) + .3
        if t > b - .9: break
        k = m.R.random(); h = int(m.R.integers(2))
        if k < .4: m.head.to(t, t + .5, V(*(m.R.normal(0, .2, 3) * V(1, 2, .5))))
        elif k < .6: m.turnt.to(t, t + .7, m.R.normal(0, .15))
        elif k < .8: m.base[h].to(t, t + .5, m.base[h].end + m.R.normal(0, .04, 3))
        else: m.bow.to(t, t + .8, V(m.R.normal(.05, .10), 0, m.R.normal(0, .05)))


def scratch(m, t0, t1):
    h = int(m.R.integers(2)); calm(m, t0); o = 1 - h; t = t0 + m.R.uniform(0, .4)
    if m.R.random() < .7: rest(m, o, t0)
    n = N[h]; spot = m.R.choice(['crown', 'ear' + n, 'neck', 'mouth', 'sh' + N[o], 'chest', 'arm', 'thigh', 'back'])
    pt = {'arm': m.anchor['sh' + N[o]] + V(Q[o] * .05, -.20, .16), 'thigh': m.anchor['thigh' + n] + V(0, .0, .04), 'back': m.anchor['sh' + n] + V(Q[h] * .02, .02, -.08)}.get(spot); pt = m.anchor[spot] + V(Q[h] * .06, -.03, .05) if pt is None else pt
    while t < t1 - 1.2:
        a = _go(m, h, t, m.R.uniform(.35, .7), pt, 0. if spot == 'thigh' else 1., .3); L = min(m.R.uniform(.5, 2.4), t1 - a - .5)
        _osc(m, h, a - .05, a + L, m.R.normal(0, .016, 3) + V(0, .012, 0), m.R.uniform(2.8, 6.5), .15); t = a + L; rest(m, h, t, m.R.uniform(.5, .9)); t += m.R.uniform(1., 2.5)


def glasses(m, t0, t1):
    calm(m, t0); h = int(m.R.random() < .8); rest(m, 1 - h, t0); t = t0 + m.R.uniform(.1, .5)
    pt = m.anchor['nose'] + V(Q[h] * .02, -.02, .07) if m.R.random() < .6 else m.anchor['eye' + N[h]] + V(Q[h] * .07, -.01, .02)
    while t < t1 - 1.1:
        a = _go(m, h, t, m.R.uniform(.3, .55), pt, 1., .4, .008); m.base[h].to(a + .06, a + .16, pt + V(0, .012, -.01)); m.head.to(a, a + .2, V(-.05, 0, 0)); rest(m, h, a + m.R.uniform(.25, .7), m.R.uniform(.45, .8)); t = a + m.R.uniform(2., 4.)


def pickup(m, t0, t1):
    calm(m, t0); h = int(m.R.integers(2)); both = m.R.random() < .4; t = t0 + m.R.uniform(0, .4); low = m.R.random() < .6; d = min(m.R.uniform(.6, 1.1), (t1 - t0) * .35)
    b = V(m.R.uniform(.5, .95), 0, -Q[h] * m.R.uniform(0, .3)) if low else V(.15, Q[h] * .25, 0); m.bow.to(t, t + d, b); m.head.to(t, t + d * .7, V(.35, Q[h] * .2, 0))
    pt = m.anchor['low' + N[h]] if low else m.anchor['cup' + N[h]] + V(Q[h] * .15, -.1, .1)
    _go(m, h, t, d, pt, 0., -.2)
    if both: _go(m, 1 - h, t + .05, d, m.anchor['low' + N[1 - h]] * V(.6, 1, 1.2) if low else m.anchor['cup' + N[1 - h]], 0., -.2)
    else: rest(m, 1 - h, t)
    u = t + d + m.R.uniform(.2, .7); m.bow.to(u, u + d, V(0, 0, 0)); m.head.to(u, u + d, V(0, 0, 0))
    _go(m, h, u, d, m.anchor['cup' + N[h]] * V(.5, 1, 1), .3, 0.)
    if both or m.R.random() < .5: _go(m, 1 - h, u + .1, d, m.anchor['cup' + N[1 - h]] * V(.5, 1, 1), .3, 0.)
    if u + d + .5 < t1: spin(m, u + d, t1) if m.R.random() < .5 else _fidget(m, u + d, t1)


def spin(m, t0, t1):
    """Twirling or tossing a stick: quick small circles of one hand."""
    calm(m, t0, m.R.uniform(0, .6)); h = int(m.R.random() < .7); _go(m, h, t0, .5, m.anchor['fwd' + N[h]] + V(Q[h] * m.R.uniform(0, .15), m.R.uniform(-.05, .25), 0), .5, .1); t = t0 + .5
    if m.R.random() < .6: rest(m, 1 - h, t0)
    while t < t1 - .4:
        L = min(m.R.uniform(.4, 1.6), t1 - t - .1); f = m.R.uniform(1.6, 4.); r = m.R.uniform(.012, .05); _osc(m, h, t, t + L, V(r, 0, 0), f, .5, 0, 0.); _osc(m, h, t, t + L, V(0, r, 0), f, 0., 0, 1.57); t += L + m.R.uniform(.2, 1.2)


def talk(m, t0, t1):
    """Talking with the hands: beat gestures, some of them as sudden as a stroke."""
    calm(m, t0); t = t0; v = m.R.uniform(.5, 1.4); two = m.R.random() < .6; lead = int(m.R.integers(2))
    if not two: rest(m, 1 - lead, t0)
    while t < t1 - .5:
        d = m.R.uniform(.16, .5) / v; hs = (0, 1) if two and m.R.random() < .75 else (lead,)
        off = m.R.normal(0, .09, 3) * v
        for h in hs:
            pt = m.anchor['fwd' + N[h]] + off * V(Q[h] if m.R.random() < .7 else 1, 1, 1) + m.R.normal(0, .04, 3) + V(Q[h] * .04, .02, -.05); _go(m, h, t + m.R.uniform(0, .05), d, pt, .8, m.R.uniform(-.4, .5), .01, m.R.uniform(1.4, 2.6))
        if m.R.random() < .4: m.head.to(t, t + d, V(*(m.R.normal(0, .15, 3))))
        t += d + m.R.exponential(.25) / v
    if m.R.random() < .5: rest(m, 0, t1 - .4); rest(m, 1, t1 - .4)


def clap(m, t0, t1):
    calm(m, t0, m.R.uniform(0, 1)); c = m.anchor['chest'] + V(0, m.R.uniform(-.12, .15), m.R.uniform(.12, .22)); w = m.R.uniform(.05, .16)
    for h in (0, 1): _go(m, h, t0, .55, c + V(Q[h] * (w + .03), 0, 0), .8, .3, .01)
    f = m.R.uniform(1.6, 4.5); y = m.R.uniform(-.02, .03)
    for h in (0, 1): _osc(m, h, t0 + .5, t1 - .1, V(-Q[h] * w, y, 0), f, 0., 3, 0.)


def drink(m, t0, t1):
    calm(m, t0); h = int(m.R.integers(2)); t = t0; rest(m, 1 - h, t0); d = min(.8, (t1 - t0) / 6); cup = m.anchor['cup' + N[h]] + V(Q[h] * .1, 0, 0)
    a = _go(m, h, t, d, cup, 0., 0.) + .25; a = _go(m, h, a, d, m.anchor['mouth'] + V(Q[h] * .04, -.04, .10), 1., .3); m.head.to(a, a + .4, V(-.35, 0, 0)); b = max(a + .4, min(t1 - 2 * d, a + m.R.uniform(.8, 3))); m.head.to(b, b + .3, V(0, 0, 0)); a = _go(m, h, b, d, cup, 0., 0.); rest(m, h, a + .2, .6)


def nodding(m, t0, t1):
    """Listening, moving to the beat, hands still or barely moving with it."""
    calm(m, t0); m.grv.to(t0, t0 + .8, m.R.uniform(.7, 1.6)); m.head.to(t0, t0 + .5, V(0, 0, 0)); k = m.R.random(); bpm = m.beat(np.array([t0 + .1]))[1][0]
    for h in (0, 1):
        if k < .6: rest(m, h, t0)
        else: _go(m, h, t0, .7, m.anchor['fwd' + N[h]] + V(0, -.08, 0), .5, 0.); _osc(m, h, t0 + .6, t1, V(0, m.R.uniform(.005, .03), 0), bpm / 60 * m.R.choice([.5, 1]), .05)
    if m.R.random() < .4: jiggle(m, t0, t1)


def leg_tap(m, t0, t1):
    """Slapping a thigh in time. Looks most like a hit of anything here, but it is on the body, not in the air."""
    calm(m, t0, .6); bpm = m.beat(np.array([t0 + .1]))[1][0]; f = bpm / 60 * m.R.choice([1, 1, 2]); f = f if f < 5 else f / 2; hs = (0, 1) if m.R.random() < .4 else (int(m.R.integers(2)),)
    for h in (0, 1): rest(m, h, t0, .6)
    if m.p.pose == 'stand':
        for h in hs: _go(m, h, t0, .6, m.anchor['thigh' + N[h]] + V(-Q[h] * .02, .06, .04), .8, 0.)
    a = m.R.uniform(.02, .07)
    for i, h in enumerate(hs): _osc(m, h, t0 + .7, t1 - .1, V(0, a, .3 * a), f, .4, m.R.choice([.7, 1.]), np.pi / 2 * i)


def wave(m, t0, t1):
    calm(m, t0); h = int(m.R.random() < .7); rest(m, 1 - h, t0); a = _go(m, h, t0 + .1, .6, m.anchor['wave' + N[h]] + V(0, m.R.uniform(0, .25), 0), .8, .3); b = min(t1 - .6, a + m.R.uniform(.8, 3)); _osc(m, h, a, b, V(m.R.uniform(.04, .11), 0, 0), m.R.uniform(1.4, 3.2), .1); rest(m, h, b, .7)


def star(m, t0, t1):
    """Both hands above the head: the Villainy gesture."""
    m.grv.to(t0, t0 + .5, m.R.uniform(0, 1)); t = t0 + m.R.uniform(0, .3); d = m.R.uniform(.22, .6); hold = m.R.uniform(.35, 1.8); up = m.R.uniform(-.03, .1)
    for h in (0, 1): _go(m, h, t + m.R.uniform(0, .08), d, m.anchor['up' + N[h]] + V(Q[h] * m.R.uniform(-.06, .14), up, 0), .9, .2)
    m.quiet.append(('star', t, min(t + d + hold + .6, t1 + 1)))
    if m.R.random() < .3: [_osc(m, h, t + d, t + d + hold, V(.03, .02, 0), m.R.uniform(1.5, 4)) for h in (0, 1)]
    b = t + d + hold
    if b < t1 - .2: [rest(m, h, b, m.R.uniform(.4, .8)) for h in (0, 1)]


def power(m, t0, t1):
    """Forearms crossed in an X in front of the chest or face: the power gesture."""
    m.grv.to(t0, t0 + .5, 0.); t = t0 + m.R.uniform(0, .3); d = m.R.uniform(.22, .55); hold = m.R.uniform(.35, 1.6); y = m.R.uniform(-.12, .16); w = m.R.uniform(.09, .17)
    for h in (0, 1): _go(m, h, t + m.R.uniform(0, .06), d, m.anchor['chest'] + V(-Q[h] * w, .12 + y, .17 + .05 * h), 1., .0, .015)
    m.quiet.append(('power', t, min(t + d + hold + .6, t1 + 1))); b = t + d + hold
    if b < t1 - .2: [rest(m, h, b, m.R.uniform(.4, .8)) for h in (0, 1)]


def point(m, t0, t1):
    calm(m, t0); h = int(m.R.integers(2)); rest(m, 1 - h, t0); a = _go(m, h, t0 + .1, .45, m.anchor['sh' + N[h]] + V(Q[h] * m.R.uniform(-.1, .3), m.R.uniform(-.1, .3), .5), .6, 0.); rest(m, h, min(a + m.R.uniform(.4, 2), t1 - .6), .7)


def phone(m, t0, t1):
    calm(m, t0); h = int(m.R.integers(2)); k = m.R.random()
    if k < .35: _go(m, h, t0, .8, m.anchor['ear' + N[h]] + V(Q[h] * .03, -.03, .03), 1., .3); rest(m, 1 - h, t0)
    else:
        _go(m, h, t0, .8, m.anchor['chest'] + V(Q[h] * .02, -.10, .17), .8, .2); m.head.to(t0, t0 + .7, V(.4, 0, 0)); t = t0 + .9
        if k < .7: _go(m, 1 - h, t0 + .1, .8, m.anchor['chest'] + V(-Q[h] * .03, -.09, .19), .8, .2)
        else: rest(m, 1 - h, t0)
        while t < t1 - .4: m.base[1 - h].to(t, t + .12, m.base[1 - h].end + m.R.normal(0, .008, 3)); t += m.R.uniform(.15, .7)


def computer(m, t0, t1):
    """Leaning over to the mouse and keyboard, or to the phone that films."""
    calm(m, t0); h = int(m.R.random() < .7); m.bow.to(t0, t0 + .9, V(m.R.uniform(.15, .55), m.R.uniform(-.4, .4), 0)); m.head.to(t0, t0 + .7, V(m.R.uniform(-.2, .2), m.R.uniform(-.5, .5), 0)); _go(m, h, t0, .9, m.anchor['fwd' + N[h]] + V(Q[h] * m.R.uniform(-.1, .3), m.R.uniform(-.15, .1), .22), 0., 0.); t = t0 + 1.
    if m.R.random() < .5: rest(m, 1 - h, t0)
    else: _go(m, 1 - h, t0 + .1, .9, m.anchor['fwd' + N[1 - h]] + V(0, -.05, .15), 0., 0.)
    while t < t1 - .5: m.base[h].to(t, t + m.R.uniform(.1, .3), m.base[h].end + m.R.normal(0, .025, 3)); t += m.R.exponential(.5) + .1
    m.bow.to(t1 - .5, t1 + .3, V(0, 0, 0))


def stretch(m, t0, t1):
    calm(m, t0); k = m.R.random(); d = .8
    for h in (0, 1): _go(m, h, t0 + .1 * h, d, m.anchor['out' + N[h]] + V(Q[h] * .22, .25, -.25) if k < .5 else m.anchor['crown'] + V(Q[h] * .12, .02 + .16 * (k > .8), -.02), 1., .2)
    m.bow.to(t0, t0 + 1., V(-.18, 0, 0)); b = min(t0 + m.R.uniform(1.6, 3.5), t1 - .6); m.bow.to(b, b + .7, V(0, 0, 0)); [rest(m, h, b, .8) for h in (0, 1)]
    if k > .7: m.quiet.append(('star', t0, b + 1))


def hair(m, t0, t1):
    calm(m, t0); two = m.R.random() < .5; h = int(m.R.integers(2)); t = t0 + .1
    for g in ((0, 1) if two else (h,)): a = _go(m, g, t, .55, m.anchor['crown'] + V(Q[g] * .07, .0, .10), 1., .3); m.base[g].to(a + .1, a + .6, m.anchor['crown'] + V(Q[g] * .06, -.04, -.06)); rest(m, g, a + m.R.uniform(.7, 1.4), .7)
    if not two: rest(m, 1 - h, t0)


def dust(m, t0, t1):
    calm(m, t0); h = int(m.R.integers(2)); m.head.to(t0, t0 + .5, V(.4, 0, 0)); pt = m.anchor['belly'] if m.R.random() < .5 or m.p.pose == 'stand' else m.anchor['thigh' + N[h]]; a = _go(m, h, t0, .5, pt + V(0, .05, .03), .4, .1); _osc(m, h, a, min(t1 - .6, a + 1.8), V(.02, .05, .02), m.R.uniform(1.8, 4), .3); rest(m, 1 - h, t0); rest(m, h, min(t1 - .5, a + 1.9), .6)


def conduct(m, t0, t1):
    """Hands floating along with the music: smooth, on the beat, no stops."""
    calm(m, t0, 1.); f = m.beat(np.array([t0 + .1]))[1][0] / 60 * .5
    for h in (0, 1): _go(m, h, t0, .7, m.anchor['fwd' + N[h]] + V(Q[h] * .05, .05, 0), .6, 0.); r = m.R.uniform(.03, .10); _osc(m, h, t0 + .6, t1 - .2, V(Q[h] * r, 0, 0), f, .1, 0, 0.); _osc(m, h, t0 + .6, t1 - .2, V(0, r * .8, .2 * r), f * m.R.choice([1, 2]), .2, 0, m.R.uniform(0, 6))


def count_in(m, t0, t1):
    """Clicking the sticks (or fists) together four times before the song."""
    calm(m, t0, .5); bpm = m.beat(np.array([t0 + .1]))[1][0]; c = m.anchor['chest'] + V(0, m.R.uniform(-.05, .30), .24); w = m.R.uniform(.04, .10)
    for h in (0, 1): _go(m, h, t0, .5, c + V(Q[h] * (w + .05), 0, 0), .8, .2, .01); _osc(m, h, t0 + .5, min(t1 - .1, t0 + .5 + 4 * 60 / bpm), V(-Q[h] * w, .02, 0), bpm / 60, .25, 3, 0.)


def jiggle(m, t0, t1):
    """Restless leg: the heel bounces fast and small. Not a kick."""
    f = m.R.uniform(3.6, 6.2); k = int(m.R.integers(2)); a = m.R.uniform(.05, .16); t = t0 + .5; d = .5 / f; hl = m.heel[k]
    while t < t1 - .3: hl.to(t, t + d, a, 1., 1.); hl.to(t + d, t + 2 * d, a * .15, 1., 1.); t += 2 * d
    hl.to(t, t + .2, 0.)


def restless(m, t0, t1): resting(m, t0, t1); jiggle(m, t0, t1)


def shift_seat(m, t0, t1):
    """Sitting down properly, moving the feet, changing weight."""
    calm(m, t0); t = t0 + .2; d = m.R.uniform(.5, .9); m.rise.to(t, t + d, m.R.uniform(.03, .08)); m.bow.to(t, t + d, V(.3, 0, 0)); m.rise.to(t + d, t + 2 * d, 0.); m.bow.to(t + d, t + 2 * d, V(0, 0, 0)); [rest(m, h, t0) for h in (0, 1)]
    for f in (0, 1):
        if m.R.random() < .7: a = t + m.R.uniform(0, .5); o = m.R.normal(0, .05, 3) * V(1, 0, 1); m.ball[f].to(a, a + .2, .03); m.step[f].to(a + .05, a + .4, o); m.ball[f].to(a + .25, a + .45, 0.)


def walk(m, t0, t1):
    """Out of the shot, or back into it when away. Standing players only."""
    calm(m, t0); L = t1 - t0
    if m.away is not None: a, b = m.away, V(0, 0, 0); far = np.linalg.norm(a)
    else: far = m.R.uniform(1., 3.4); a = V(0, 0, 0); b = V(far * m.R.choice([-1, 1]), 0, m.R.uniform(-.4, .4))
    v = min(max(far / (L * .85), m.R.uniform(.7, 1.2)), 1.9); d = far / v; f = m.R.uniform(.8, 1.05) * max(1, v / 1.2); st = v / f / 2; t = t0 + m.R.uniform(0, max(L - d - .1, 0)); m.root.to(t, t + d, b, .5, .5 + .5); m.away = None if m.away is not None else b; e = t + d; s = np.sign((b - a)[0]) or 1.
    for h in (0, 1): _go(m, h, t0, .6, m.anchor['side' + N[h]], .9, -.1); _osc(m, h, t, e, V(s * .10, .02, .06), f, 0., 0, np.pi * h)
    k = 0; T = t; hT = .5 / f
    while T < e:   # feet: swing one after the other, sliding back under the body in between
        g = k % 2; m.ball[g].to(T, T + hT * .5, .06); m.ball[g].to(T + hT * .5, T + hT, 0.); m.step[g].to(T, T + hT, V(s * st * .5, 0, 0)); m.step[1 - g].to(T, T + hT, V(-s * st * .5, 0, 0), .1, .1); T += hT; k += 1
    for g in (0, 1): m.step[g].to(T, T + .35, V(0, 0, 0)); m.ball[g].to(T, T + .1, .02); m.ball[g].to(T + .1, T + .35, 0.)


KINDS = dict(resting=(resting, 3.), scratch=(scratch, 1.6), glasses=(glasses, 1.2), pickup=(pickup, 1.4), spin=(spin, 1.), talk=(talk, 2.2), clap=(clap, .8), drink=(drink, 1.), nodding=(nodding, 1.8), leg_tap=(leg_tap, 1.1), wave=(wave, .7),
             star=(star, 1.1), power=(power, 1.1), point=(point, .5), phone=(phone, .8), computer=(computer, 1.2), stretch=(stretch, .6), hair=(hair, .6), dust=(dust, .5), conduct=(conduct, .7), count_in=(count_in, .8), restless=(restless, .7), shift_seat=(shift_seat, .5), walk=(walk, .6))


def pick(rng, pose):
    k = [n for n in KINDS if not (n == 'walk' and pose == 'sit') and not (n == 'shift_seat' and pose == 'stand')]; w = np.array([KINDS[n][1] for n in k]); return str(rng.choice(k, p=w / w.sum()))


def play(m, kind, t0, t1, **k): KINDS[kind][0](m, t0, t1, **k)
