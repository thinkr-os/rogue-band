"""Turns sharp photos with known joints into what a webcam makes of a drummer: the forearm or foot swings during the exposure (a real smear, not a filter), then weak light, noise, soft focus, compression.
The truth is where the joint was in the middle of the exposure. Everything runs on the GPU in batches."""
import math, json, numpy as np, torch, torch.nn.functional as F
# our joints 0..16 (src/drums/joints.js), then helpers: heels, middle finger tips. Values are indices into the teacher's 133 points
WB = [0, 5, 6, 7, 8, 9, 10, 96, 117, 11, 12, 13, 14, 15, 16, 17, 20, 19, 22, 103, 124]; K = len(WB)
TIP = K                                                        # two more rows: the tips of the sticks in the left and right hand. Confidence 0: that hand holds none (then one may be drawn into it), -1: nobody knows
SWAP = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15, 18, 17, 20, 19]
U = lambda n, a, b, d: torch.rand(n, device=d) * (b - a) + a
def pick(p, n, d): return torch.rand(n, device=d) < p
def seg(p, a, b):
    """distance from points p (B,h,w,2) to segments a-b (B,2), and the position 0..1 along them"""
    ab = (b - a)[:, None, None]; ap = p - a[:, None, None]; t = ((ap * ab).sum(-1) / (ab * ab).sum(-1).clamp(min=1e-6)).clamp(0, 1); return (ap - ab * t[..., None]).norm(dim=-1), t
def take(img, p):
    """img (B,C,H,W), p in pixels (B,h,w,2)"""
    H, W = img.shape[-2:]; g = torch.stack([(p[..., 0] + .5) / W * 2 - 1, (p[..., 1] + .5) / H * 2 - 1], -1); return F.grid_sample(img, g, mode='bilinear', padding_mode='zeros', align_corners=False)
def fill(img, hole):
    """push-pull: paints over the holes with their surroundings. img (B,3,H,W), hole (B,1,H,W) 0..1"""
    w = (1 - hole).clamp(min=0); pyr = [(img * w, w)]
    while min(pyr[-1][0].shape[-2:]) > 4: a, b = pyr[-1]; pyr.append((F.avg_pool2d(a, 2), F.avg_pool2d(b, 2)))
    a, b = pyr[-1]; cur = a / b.clamp(min=1e-4)
    for a, b in reversed(pyr[:-1]): up = F.interpolate(cur, a.shape[-2:], mode='bilinear', align_corners=False); q = b.clamp(0, 1); cur = up * (1 - q) + a / b.clamp(min=1e-4) * q
    return cur
def sticks(kp, S, L, strength):
    """What could be in hand L: a drumstick, now and then a pen or a spoon. Butt and tip (B,2) while the arm rests, how it turns in the hand during the exposure, how thick, which colours. has (B): there is one"""
    B, d = kp.shape[0], kp.device; X = kp[..., :2]; hand = X[:, 7 + L]; dr = hand - X[:, 5 + L]; dr = torch.where((dr.norm(dim=-1) < .03 * S)[:, None], X[:, 5 + L] - X[:, 3 + L], dr); a = torch.atan2(dr[:, 1], dr[:, 0]) + torch.where(pick(.85, B, d), U(B, -1.2, 1.2, d), U(B, -2.8, 2.8, d)); e = torch.stack([a.cos(), a.sin()], -1); pen = pick(.2, B, d)
    ln = torch.where(pen, U(B, .10, .3, d), .1 + .6 * U(B, 0, 1, d) ** .8) * S; back = ln * U(B, .05, .45, d); r0 = torch.where(pen, U(B, .006, .011, d), U(B, .010, .020, d)) * S; r1 = r0 * U(B, .45, 1., d); bead = torch.where(pick(.12, B, d) & ~pen, U(B, .028, .055, d) * S, r1 * U(B, .9, 1.7, d)); wood = torch.rand(B, 3, device=d) * .25 + torch.tensor([.62, .46, .28], device=d); col = torch.where(pick(.62, B, d)[:, None], wood, torch.rand(B, 3, device=d) * torch.rand(B, 1, device=d) ** .5); tipc = torch.where(pick(.3, B, d)[:, None], torch.rand(B, 3, device=d) * .3 + .7, col)
    has = (kp[:, 7 + L, 2] > .3) & (kp[:, 5 + L, 2] > .3) & (kp[:, TIP + L, 2] == 0) & pick(.6, B, d); return dict(hand=hand, butt=hand - e * back[:, None], tip=hand + e * ln[:, None], spin=torch.randn(B, device=d) * .3 * strength * pick(.7, B, d).float(), r0=r0, r1=r1, bead=bead, col=col, tipc=tipc, side=torch.where(pick(.5, B, d), 1., -1.), grip=torch.where(pick(.8, B, d), U(B, .06, .13, d) * S, torch.zeros(B, device=d)), has=has)
KEYS = ('pivot', 'on', 'a0', 'a1', 'a2', 'sh1', 'sh2')
class Swing:
    """A limb that turns about a pivot during the exposure: angle(s) = a0 + a1 s + a2 s^2, plus a shift, s = -.5 .. .5"""
    def __init__(s, *v): s.__dict__.update(zip(KEYS, v)); s.on = s.on.float()
    def sub(s, i): return Swing(*[getattr(s, k)[i] for k in KEYS])
    def ang(s, t): return (s.a0 + s.a1 * t + s.a2 * t * t) * s.on
    def shift(s, t): return (s.sh1 * t[:, None] + s.sh2 * (t * t)[:, None]) * s.on[:, None]
    def fwd(s, x, t): a = s.ang(t); c, q = a.cos(), a.sin(); d = x - s.pivot; return torch.stack([c * d[..., 0] - q * d[..., 1], q * d[..., 0] + c * d[..., 1]], -1) + s.pivot + s.shift(t)
    def inv(s, p, t): a = s.ang(t)[:, None, None]; c, q = a.cos(), a.sin(); d = p - (s.pivot + s.shift(t))[:, None, None]; return torch.stack([c * d[..., 0] + q * d[..., 1], -q * d[..., 0] + c * d[..., 1]], -1) + s.pivot[:, None, None]
class Limb:
    """sw: how it moves · line: three points along it · rad: its thickness there · js (B,3): joints that move with it (wrist/ankle first) · ok: visible · st: what sticks() says, None for a foot"""
    def __init__(s, sw, line, rad, js, ok, st): s.sw, s.line, s.rad, s.js, s.ok, s.st = sw, line, rad, js, ok, st
    def sub(s, i): return Limb(s.sw.sub(i), [x[i] for x in s.line], [x[i] for x in s.rad], s.js[i], s.ok[i], s.st and {k: v[i] for k, v in s.st.items()})
def swings(kp, S, strength=1.):
    """Random motion for the two forearms and the two feet. kp (B,K,3) canvas pixels, S body scale in pixels."""
    B, d = kp.shape[0], kp.device; X = kp[..., :2]; C = kp[..., 2]; out = []; J = lambda *j: torch.tensor(j, device=d)[None].expand(B, -1); zero = torch.zeros(B, device=d); yes = torch.ones(B, dtype=torch.bool, device=d)
    for L in (0, 1):
        el, wr, ha, tip = 3 + L, 5 + L, 7 + L, 19 + L; ok = (C[:, el] > .3) & (C[:, wr] > .3); on = ok & pick(.75, B, d); still = pick(.3, B, d).float()
        tipx = torch.where((C[:, tip] > .3)[:, None], X[:, tip], X[:, wr] + (X[:, wr] - X[:, el]) * .5); tipx = X[:, wr] + (tipx - X[:, wr]) * (.42 * S / (tipx - X[:, wr]).norm(dim=-1).clamp(min=1)).clamp(max=1)[:, None]
        reach = (X[:, wr] - X[:, el]).norm(dim=-1).clamp(min=.25 * S); smear = U(B, 0, 1, d) ** 1.6 * .42 * S * strength * torch.where(pick(.5, B, d), 1., -1.) * (1 - still)     # wrist path during the exposure: up to ~20 cm
        sw = Swing(X[:, el], on, U(B, -.45, .45, d) * U(B, 0, 1, d), smear / reach, U(B, -1.2, 1.2, d) * smear / reach * pick(.4, B, d).float(), torch.stack([U(B, -.05, .05, d), U(B, -.14, .14, d)], -1) * S[:, None] * strength, torch.zeros(B, 2, device=d))
        out.append(Limb(sw, [X[:, el] * .85 + X[:, wr] * .15, X[:, wr], tipx], [.085 * S, .10 * S, .13 * S], J(wr, ha, tip), ok, sticks(kp, S, L, strength)))
    for L in (0, 1):
        kn, an, toe, he = 11 + L, 13 + L, 15 + L, 17 + L; ok = (C[:, an] > .3) & (C[:, toe] > .25) & (C[:, he] > .2); on = ok & pick(.5, B, d); r = torch.rand(B, device=d); up = torch.stack([zero, zero - 1], -1)
        tap, heel, lift = (r < .35).float(), ((r >= .35) & (r < .65)).float(), (r >= .65).float(); piv = X[:, he] * tap[:, None] + X[:, toe] * heel[:, None] + X[:, an] * lift[:, None]
        sg = torch.where(pick(.5, B, d), 1., -1.); a0 = U(B, -.3, .3, d) * (1 - lift) + U(B, -.08, .08, d) * lift; a1 = U(B, 0, 1, d) ** 1.5 * .5 * sg * (1 - lift) * strength; rise = U(B, 0, 1, d) ** 1.5 * .28 * S * sg * lift * strength
        sw = Swing(piv, on, a0, a1, a1 * U(B, -1, 1, d), up * rise[:, None] + torch.stack([U(B, -.02, .02, d), zero], -1) * S[:, None], torch.zeros(B, 2, device=d)); k = X[:, an] + (X[:, kn] - X[:, an]) * .28
        out.append(Limb(sw, [k, X[:, an], X[:, toe]], [.10 * S, .11 * S, .10 * S], J(an, toe, he), ok, None))
    return out
def choose(L, which):
    """One limb per picture out of the four of swings()"""
    b = torch.arange(len(which), device=which.device); st = lambda f: torch.stack([f(x) for x in L])[which, b]
    return [Limb(Swing(*[st(lambda x: getattr(x.sw, k)) for k in KEYS]), [st(lambda x: x.line[i]) for i in range(3)], [st(lambda x: x.rad[i]) for i in range(3)], st(lambda x: x.js), st(lambda x: x.ok), {k: st(lambda x: (x.st or L[0].st)[k] if k != 'has' or x.st else torch.zeros_like(x.ok)) for k in L[0].st})]
def cover(p, line, rad, soft=.18):
    m = None
    for a, b, ra, rb in zip(line[:-1], line[1:], rad[:-1], rad[1:]): d, t = seg(p, a, b); r = ra[:, None, None] * (1 - t) + rb[:, None, None] * t; v = ((r * (1 + soft) - d) / (r * 2 * soft)).clamp(0, 1); m = v if m is None else torch.maximum(m, v)
    return m
def spun(k, x, t): c, n = (k['spin'] * t).cos(), (k['spin'] * t).sin(); y = x - k['hand']; return torch.stack([c * y[:, 0] - n * y[:, 1], n * y[:, 0] + c * y[:, 1]], -1) + k['hand']
def draw_stick(out, q, k, t):
    """Paints the stick into out (B,h,w,3). q: where each pixel is on the resting arm. Round and lit from one side; the fingers of the photo stay in front of it."""
    v = lambda x: x[:, None, None]; a, e = spun(k, k['butt'], t), spun(k, k['tip'], t); d, u = seg(q, a, e); r = v(k['r0']) * (1 - u) + v(k['r1']) * u
    ax = (e - a) / (e - a).norm(dim=-1, keepdim=True).clamp(min=1e-3); across = ((q - a[:, None, None]) * torch.stack([-ax[:, 1], ax[:, 0]], -1)[:, None, None]).sum(-1) / r * v(k['side']); light = (1.08 - .5 * (across.clamp(-1, 1) - .35) ** 2)[..., None]; far = (q - e[:, None, None]).norm(dim=-1); grip = ((((q - k['hand'][:, None, None]).norm(dim=-1) - v(k['grip'])) / 2 + .5).clamp(0, 1)); on = v(k['has'].float())
    m = (((r - d) / 1.3 + .5).clamp(0, 1) * grip * on)[..., None]; out = out * (1 - m) + (k['col'][:, None, None] * light).clamp(0, 1) * m; m = (((v(k['bead']) - far) / 1.3 + .5).clamp(0, 1) * on)[..., None]; return out * (1 - m) + (k['tipc'][:, None, None] * light).clamp(0, 1) * m
def _expose(img, kp, S, grid, L, steps, win):
    B, d = img.shape[0], img.device; h, w = grid.shape[1:3]; b1 = torch.arange(B, device=d); small = F.avg_pool2d(img, 2); hh, ww = small.shape[-2:]; yy, xx = torch.meshgrid(torch.arange(hh, device=d), torch.arange(ww, device=d), indexing='ij'); pg = (torch.stack([xx, yy], -1).float() * 2 + .5)[None].expand(B, -1, -1, -1); hole = torch.zeros(B, hh, ww, device=d)
    for l in L: hole = torch.maximum(hole, cover(pg, l.line, [r * 1.25 for r in l.rad]) * l.sw.on[:, None, None])
    bg = torch.cat([fill(small, hole[:, None]), hole[:, None]], 1); at = []
    for l in L:
        if win < h:                                             # only the part of the picture where the limb can be
            g4 = grid[:, ::4, ::4]; mid = (l.line[0] + l.line[1] + l.line[2]) / 3; k = (g4 - mid[:, None, None]).norm(dim=-1).flatten(1).argmin(1); gw = g4.shape[2]; r0 = (torch.div(k, gw, rounding_mode='floor') * 4 - win // 2).clamp(0, h - win); c0 = (k % gw * 4 - win // 2).clamp(0, w - win); n = torch.arange(win, device=d); at.append((b1[:, None, None], (r0[:, None] + n)[:, :, None], (c0[:, None] + n)[:, None, :]))
        else: at.append(None)
    shake = torch.randn(B, 2, device=d) * S[:, None] * .02 * pick(.2, B, d).float()[:, None]; acc = 0; phase = torch.rand(B, device=d)
    for i in range(steps):
        t = (i + phase) / steps - .5; p = grid + (shake * t[:, None])[:, None, None]; b = take(bg, p / 2 - .25); full = (take(img, p) * (1 - b[:, 3:]) + b[:, :3] * b[:, 3:]).permute(0, 2, 3, 1)
        for n, l in enumerate(L):
            ix = at[n]; pp, out = (p, full) if ix is None else (p[ix], full[ix]); q = l.sw.inv(pp, t); m = (cover(q, l.line, l.rad) * l.sw.on[:, None, None])[..., None]; out = out * (1 - m) + take(img, q).permute(0, 2, 3, 1) * m
            if l.st: out = draw_stick(out, q, l.st, t)
            if ix is None: full = out
            else: full = full.contiguous(); full[ix] = out
        acc = acc + full
    return (acc / steps).permute(0, 3, 1, 2)
def expose(img, kp, S, grid, steps=11, strength=1., which=None, px=None):
    """The picture a camera would take. grid (B,h,w,2): canvas position of every output pixel. which: move only this limb of each picture. px: output pixels per body scale (lets far people use small windows).
    -> (B,3,h,w) 0..1, joints in the middle of the exposure (B,K+2,2) in canvas pixels, how clear the stick is that a hand was given (B,2; 0 = none)"""
    B, d = img.shape[0], img.device; L = swings(kp, S, strength); X = kp[..., :2].clone(); held = torch.zeros(B, 2, device=d); z = torch.zeros(B, device=d); h = grid.shape[1]; b = torch.arange(B, device=d)
    if which is not None: L = choose(L, which)
    for l in L:
        for n in range(3): X[b, l.js[:, n]] = l.sw.fwd(kp[b, l.js[:, n], :2], z)
        if l.st:
            i = l.st['has'].nonzero()[:, 0]; right = (l.js[:, 0] == 6).long(); X[i, (TIP + right)[i]] = l.sw.fwd(l.st['tip'], z)[i]
            ends = [l.sw.fwd(spun(l.st, l.st['tip'], z + t), z + t) for t in (-.5, .5)]; wide = l.st['r0'] + l.st['r1']; held[i, right[i]] = (7 * wide / (wide + (ends[1] - ends[0]).norm(dim=-1))).clamp(.05, 1)[i]      # a thin stick that sweeps far while the shutter is open is not in the picture any more
    if px is None or which is not None: return _expose(img, kp, S, grid, L, steps, h), X, held
    win = h // 2 // 8 * 8; far = px * 1.5 < win; out = torch.empty(B, 3, h, grid.shape[2], device=d)
    for m, w in ((far, win), (~far, h)):
        i = m.nonzero()[:, 0]
        if len(i): out[i] = _expose(img[i], kp[i], S[i], grid[i], [l.sub(i) for l in L], steps, w)
    return out, X, held
_D = None
def jpeg(x, q):
    """8x8 block transform coding with step q (B,), in luma/chroma"""
    global _D; d = x.device
    if _D is None or _D.device != d: n = torch.arange(8, device=d).float(); _D = torch.cos((2 * n[None] + 1) * n[:, None] * math.pi / 16) * .5; _D[0] *= 2 ** -.5
    B, C, H, W = x.shape; M = torch.tensor([[.299, .587, .114], [-.169, -.331, .5], [.5, -.419, -.081]], device=d); y = torch.einsum('ij,bjhw->bihw', M, x); b = y.reshape(B, 3, H // 8, 8, W // 8, 8).permute(0, 1, 2, 4, 3, 5); f = _D @ b @ _D.T
    n = torch.arange(8, device=d).float(); s = (1 + (n[None] + n[:, None]) * .55) * q[:, None, None, None, None, None] * torch.tensor([1., 2., 2.], device=d)[None, :, None, None, None, None]; f = (f / s).round() * s; y = (_D.T @ f @ _D).permute(0, 1, 2, 4, 3, 5).reshape(B, 3, H, W); return torch.einsum('ij,bjhw->bihw', torch.linalg.inv(M), y)
def gauss(x, sig):
    """blur with a different width per picture (sums of shifted copies: far quicker than one convolution group per picture)"""
    r = 6; n = torch.arange(0, r + 1, device=x.device).float(); g = torch.exp(-n[None] ** 2 / (2 * sig[:, None] ** 2 + 1e-4)); g = g / (g[:, :1] + 2 * g[:, 1:].sum(1, keepdim=True)); H, W = x.shape[-2:]
    p = F.pad(x, (r, r, 0, 0), mode='replicate'); y = x * g[:, 0, None, None, None]
    for k in range(1, r + 1): y = torch.addcmul(y, p[..., r - k:r - k + W] + p[..., r + k:r + k + W], g[:, k, None, None, None])
    p = F.pad(y, (0, 0, r, r), mode='replicate'); z = y * g[:, 0, None, None, None]
    for k in range(1, r + 1): z = torch.addcmul(z, p[..., r - k:r - k + H, :] + p[..., r + k:r + k + H, :], g[:, k, None, None, None])
    return z
def evening(x, on):
    """A living room after dark: lamp light (orange, blue almost gone) that falls off across the picture, and little of it. on (B,) bool -> picture, how much light is left"""
    B, _, H, W = x.shape; d = x.device; v = lambda t: t[:, None, None, None]; yy, xx = torch.meshgrid(torch.linspace(-.5, .5, H, device=d), torch.linspace(-.5, .5, W, device=d), indexing='ij'); a = U(B, 0, 6.283, d)
    fall = torch.sigmoid((xx[None] * a.cos()[:, None, None] + yy[None] * a.sin()[:, None, None] - U(B, -.4, .4, d)[:, None, None]) * U(B, 2, 14, d)[:, None, None])[:, None]; low = v(U(B, .3, 1, d)); warm = U(B, 0, 1, d); lamp = torch.stack([1 + .2 * warm, 1 - .4 * warm, 1 - .8 * warm], 1)[:, :, None, None]
    left = torch.exp(U(B, math.log(.14), math.log(.7), d)); return torch.where(v(on), x * lamp * (low + (1 - low) * fall) * v(left), x), torch.where(on, left, torch.ones_like(left))
def webcam(x, hard=1., dusk=.22):
    """light, sensor, lens, software and compression of a cheap camera. dusk: part of the pictures taken in the evening"""
    B, d = x.shape[0], x.device; v = lambda t: t[:, None, None, None]
    x = x.clamp(0, 1) ** v(torch.exp(torch.randn(B, device=d) * .22)); gain = torch.exp(-U(B, 0, 1, d) ** 2 * 1.7 * hard * pick(.6, B, d).float()) * U(B, .8, 1.25, d); tint = torch.exp(torch.randn(B, 3, device=d) * .10)[:, :, None, None]; g = x.mean(1, keepdim=True); x = g + (x - g) * v(U(B, .25, 1.35, d)); x = x * v(gain) * tint; ev = pick(dusk, B, d); x = torch.where(v(ev), x / v(gain), x); gain = torch.where(ev, 1., gain); x, left = evening(x, ev); gain = gain * left
    x = gauss(x, U(B, 0, 1, d) ** 2 * 2.2 * hard); dark = torch.where(ev, .25, (1 - gain).clamp(0, 1)); amp = (U(B, 0, 1, d) ** 2 * .05 + dark * U(B, 0, .045, d) + ev.float() * U(B, 0, .02, d)) * hard; n = torch.randn_like(x) * .7 + torch.randn_like(x[:, :1]) * .7; soft = pick(.5, B, d).float(); n = gauss(n, soft * U(B, .5, 1.3, d)) * v(1 + soft * 1.2); x = x + n * v(amp) * (x.clamp(min=0) + .05).sqrt() * 1.6
    x = torch.where(v(ev), (x.clamp(0, 1) * 255).round() / 255, x); lift = v(torch.where(pick(.5, B, d), 1 / torch.maximum(gain, torch.where(ev, .1, .25)), torch.ones(B, device=d)) * U(B, .8, 1.1, d)); x = x * lift; sharp = v(U(B, 0, 1.2, d) * pick(.4, B, d).float()); x = x + (x - gauss(x, torch.full((B,), 1.2, device=d))) * sharp
    x = x.clamp(0, 1); q = U(B, 0, 1, d) ** 2 * .16 * hard; y = jpeg(x, q.clamp(min=.004)); return torch.where(v(pick(.7, B, d)), y, x).clamp(0, 1)                  # sides must be multiples of 8
def scale_of(kp):
    """about half a metre in pixels: shoulder line to hip line"""
    X, C = kp[..., :2], kp[..., 2]; sh = (X[:, 1] - X[:, 2]).norm(dim=-1); to = ((X[:, 1] + X[:, 2]) / 2 - (X[:, 9] + X[:, 10]) / 2).norm(dim=-1); hip = C[:, 9:11].min(1).values > .3; return torch.where(hip, torch.maximum(to, sh * 1.25), sh * 1.35).clamp(min=8)
def affine(c, size, rot, flip, hw):
    """canvas positions of an hw output whose centre is c and whose height covers `size` canvas pixels, turned by rot"""
    H, W = hw; d = c.device; yy, xx = torch.meshgrid((torch.arange(H, device=d) + .5) / H - .5, ((torch.arange(W, device=d) + .5) / W - .5) * W / H, indexing='ij'); g = torch.stack([xx, yy], -1)[None] * torch.stack([1 - 2 * flip.float(), torch.ones_like(size)], -1)[:, None, None]; g = g * size[:, None, None, None]
    co, si = rot.cos()[:, None, None], rot.sin()[:, None, None]; return torch.stack([co * g[..., 0] - si * g[..., 1], si * g[..., 0] + co * g[..., 1]], -1) + c[:, None, None]
def back(x, c, size, rot, flip):
    """canvas -> output position in units of output height, centre 0"""
    dl = x - c[:, None]; co, si = rot.cos()[:, None], rot.sin()[:, None]; u = torch.stack([co * dl[..., 0] + si * dl[..., 1], -si * dl[..., 0] + co * dl[..., 1]], -1) / size[:, None, None]; u[..., 0] *= (1 - 2 * flip.float())[:, None]; return u
MEAN = torch.tensor([123.675, 116.28, 103.53]) / 255; STD = torch.tensor([58.395, 57.12, 57.375]) / 255
norm = lambda x: (x - MEAN.to(x.device)[:, None, None]) / STD.to(x.device)[:, None, None]
class Photos:
    """What teach.py wrote. test: one picture in `hold`, chosen by its id, that training never sees"""
    def __init__(s, folder, test=False, hold=20):
        s.c = np.load(folder + '/canvas.npy', mmap_mode='r'); L = np.load(folder + '/labels.npy').astype('f4'); s.meta = json.load(open(folder + '/meta.json')); T = L[:, 133:] if L.shape[1] > 133 else np.full((len(L), 2, 3), -1 if s.meta[0].get('sim') else 0, 'f4'); L = np.concatenate([L[:, WB], T], 1); s.edge = np.array([m['img'] for m in s.meta], 'f4')
        o = (L[..., 0] < s.edge[:, None, 0]) | (L[..., 0] > s.edge[:, None, 2]) | (L[..., 1] < s.edge[:, None, 1]) | (L[..., 1] > s.edge[:, None, 3]); no = L[:, TIP:, 2] < 0; L[..., 2] = np.where(o, 0, np.where(L[..., 2] < 0, -1, np.clip(L[..., 2], 0, 1))); L[:, TIP:, 2][no] = -1; s.L = L;      # a hand of which nobody knows whether it holds a stick stays that, wherever it is
        s.sim = bool(s.meta[0].get('sim'))
        good = (L[:, 1:3, 2].min(1) > .45) & (L[:, 5:7, 2].max(1) > .4); h = np.array([int(m['id'][:6], 16) % hold == 0 for m in s.meta]); s.ids = np.flatnonzero(good & (h if test else ~h))
    def host(s, idx): return np.stack([s.c[i] for i in idx]), s.L[idx], s.edge[idx]
    def batch(s, idx, d='cuda'): c, l, e = s.host(idx); return prep(c, l, e, d)
def prep(c, l, e, d='cuda'): return torch.from_numpy(c).to(d, non_blocking=True).permute(0, 3, 1, 2).flip(1).float() / 255, torch.from_numpy(l).to(d), torch.from_numpy(e).to(d)
def within(g, e): return ((g[..., 0] > e[:, None, None, 0]) & (g[..., 0] < e[:, None, None, 2]) & (g[..., 1] > e[:, None, None, 1]) & (g[..., 1] < e[:, None, None, 3]))[:, None].float()
def erase(x, p=.25):
    B, _, H, W = x.shape; d = x.device; on = pick(p, B, d); cx, cy = U(B, 0, W, d), U(B, 0, H, d); rx, ry = U(B, .04, .16, d) * W, U(B, .04, .16, d) * H; yy, xx = torch.meshgrid(torch.arange(H, device=d), torch.arange(W, device=d), indexing='ij'); m = (((xx - cx[:, None, None]).abs() < rx[:, None, None]) & ((yy - cy[:, None, None]).abs() < ry[:, None, None]) & on[:, None, None])[:, None].float(); return x * (1 - m) + torch.rand(B, 3, 1, 1, device=d) * m
def body_view(kp, edge, hw, jitter=1.):
    """The window the tracker would use (Tracker.box), with its mistakes. Sometimes the camera only sees the upper body."""
    B, d = kp.shape[0], kp.device; X, C = kp[..., :2], kp[..., 2].clone(); cut = pick(.25 * jitter, B, d); S = scale_of(kp); hipy = X[:, 9:11, 1].mean(1); yb = torch.where(cut, hipy + U(B, -.1, 1.6, d) * S, torch.full((B,), 1e9, device=d)); C = torch.where(X[..., 1] > yb[:, None], torch.zeros_like(C), C); v = (C > .25)
    big = 1e9; x0 = torch.where(v, X[..., 0], big).min(1).values; x1 = torch.where(v, X[..., 0], -big).max(1).values; y0 = torch.where(v, X[..., 1], big).min(1).values; y1 = torch.where(v, X[..., 1], -big).max(1).values; h, w = y1 - y0, x1 - x0; m = torch.maximum(h, w * .8) * .11; y0, y1, x0, x1 = y0 - m * 1.5, y1 + m, x0 - m, x1 + m
    H, W = hw; size = torch.maximum(y1 - y0, (x1 - x0) * H / W); wide = pick(.12 * jitter, B, d).float(); size = size * (1 + wide * U(B, .1, 1.1, d)); c = torch.stack([x0 + x1, y0 + y1], -1) / 2; reach = torch.maximum(size, U(B, 0, 2.6, d) * S * jitter); size = reach * torch.exp(torch.randn(B, device=d) * .12 * jitter); c = c + torch.randn(B, 2, device=d) * (.045 + .1 * wide[:, None]) * jitter * size[:, None]; return c, size, yb, C
def body_batch(img, kp, edge, hw, train=True, strength=1., hard=1., steps=8):
    """-> network input, joints (B,K,2) in crop heights from the crop's centre, confidence (B,K; 0 = not in the picture), crop height in canvas pixels"""
    kp = kp[:, :K]; kp = torch.cat([kp, torch.zeros_like(kp[:, :2])], 1); B, d = img.shape[0], img.device; j = 1. if train else .35; c, size, yb, C = body_view(kp[:, :K], edge, hw, j); rot = torch.randn(B, device=d) * .14 * pick(.6, B, d).float() * j; flip = pick(.5, B, d) if train else torch.zeros(B, dtype=torch.bool, device=d)
    g = affine(c, size, rot, flip, hw); S = scale_of(kp); x, X, _ = expose(img, kp, S, g, steps, strength, px=S / size * hw[0]); x = webcam(x, hard); e = edge.clone(); e[:, 3] = torch.minimum(e[:, 3], yb); x = x * within(g, e)
    if train: x = erase(x)
    u = back(X[:, :K], c, size, rot, flip); f = flip.nonzero()[:, 0]; u[f] = u[f][:, SWAP]; C[f] = C[f][:, SWAP]; return norm(x), u, C, size
LIMB = [(5, 7, 3, 19), (13, 15, 17, 11)]                      # left hand: wrist, knuckles, elbow, finger tip. left foot: ankle, toe, heel, knee. Right = +1, shown mirrored so that every crop looks like a left one
LIMB_K = 9; LIMB_SIZE = 1.15; WIDER = 1.35                     # crop height in body scales (about 55 cm), and how much more of it once a stick is seen: its tip is up to 30 cm away from the hand
def limb_batch(img, kp, edge, which, hw, over=1.25, train=True, strength=1., hard=1., rough=.09, steps=13):
    """which (B,): 0 left hand 1 right hand 2 left foot 3 right foot. The crop is centred where the body network thinks the limb is: rough = its error as a fraction of the crop.
    Outputs 0..3 are the hand's joints, 4..7 the foot's, 8 the tip of the stick in the hand; confidence -1 marks those that do not apply."""
    B, d = img.shape[0], img.device; S = scale_of(kp); foot = which >= 2; right = which % 2 == 1; ix = torch.tensor(LIMB, device=d)[foot.long()] + right.long()[:, None]; j = 1. if train else .5; b = torch.arange(B, device=d)[:, None]
    size = S * LIMB_SIZE * torch.exp(torch.randn(B, device=d) * .16 * j) * torch.where(~foot & pick(.5, B, d), WIDER, 1.); rot = torch.randn(B, device=d) * .22 * pick(.6, B, d).float() * j; H, W = hw; o = (int(H * over) // 8 * 8, int(W * over) // 8 * 8)
    c = kp[b, ix[:, :2], :2].mean(1) + torch.randn(B, 2, device=d) * rough * j * size[:, None] + (torch.rand(B, 2, device=d) - .5) * .45 * size[:, None] * pick(.25 * j, B, d).float()[:, None]
    g = affine(c, size, rot, right, o); x, X, held = expose(img, kp, S, g, steps, strength, which=which); x = webcam(x, hard) * within(g, edge); x = F.interpolate(x, hw, mode='bilinear', antialias=True) if o != hw else x
    if train: x = erase(x, .15)
    u = back(X, c, size, rot, right); uu = torch.zeros(B, LIMB_K, 2, device=d); cc = torch.full((B, LIMB_K), -1., device=d); at = foot.long()[:, None] * 4 + torch.arange(4, device=d)[None]; uu[b, at] = u[b, ix]; cc[b, at] = kp[b, ix, 2]; r = right.long(); n = b[:, 0]; uu[:, 8] = back(X[n, TIP + r][:, None], c, size, rot, right)[:, 0]; cc[:, 8] = torch.where(foot, -1., torch.where(held[n, r] > 0, held[n, r], kp[n, TIP + r, 2])); return norm(x), uu, cc, size
