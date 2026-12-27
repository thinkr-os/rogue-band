"""Fine-tunes a tracker network on photos turned into webcam pictures (aug.py). python train.py body|limb <photos folder> <name> [size=t] [hw=224] [steps=5000] [batch=48|64] [init=<pth or our .pt>]
[every=4: new renders (the expensive part) only every 4th step; each is used about batch*every/fresh times, always with another crop, camera and noise]
[hands=.5: part of the close-up pictures that show a hand, the rest are feet]
[share=.3: part of the pictures that come from the other folders, for example the simulated ones] ...
Can be stopped at any time and carries on from the last thousand steps when started again; the best weights are kept in test/out/drums/eyes/runs/<name>.pt"""
import sys, os, time, json, math, threading, queue, copy, glob, numpy as np, torch, torch.nn.functional as F
import rtm, aug
kind, folder, name = sys.argv[1:4]; O = dict(size='t', hw=224 if kind == 'body' else 128, steps=5000, batch=48 if kind == 'body' else 64, fresh=16 if kind == 'body' else 32, pool=4096, every=4, lr=4e-4, init='', share=.3, seed=1, mult=1 if kind == 'body' else 4, strength=1., hands=.5, gpu_mem=.17); O.update({k: type(O[k])(v) if not isinstance(O[k], str) else v for k, v in (a.split('=', 1) for a in sys.argv[4:])}); O = type('O', (), O)
d = 'cuda'; torch.manual_seed(O.seed); np.random.seed(O.seed); torch.cuda.set_per_process_memory_fraction(O.gpu_mem); torch.backends.cudnn.benchmark = True
run = 'test/out/drums/eyes/runs'; os.makedirs(run, exist_ok=True); hw = (O.hw, O.hw); body = kind == 'body'; KN = aug.K if body else aug.LIMB_K; SIG = 1.6 if body else 2.2                # label width in input pixels
net = rtm.Eye(O.size, KN, hw, O.mult, thin=not body); dl = 'test/out/drums/dl'
if O.init.endswith('.pt'):
    q = torch.load(O.init, map_location='cpu', weights_only=False)['net']; mine = net.state_dict()
    for k in ('head.final_layer.weight', 'head.final_layer.bias'):      # an older network with fewer outputs: the new ones start as copies of the knuckles
        a, b = q[k], mine[k]; n = len(b) - len(a)
        if n: q[k] = torch.cat([a, a[O.mult:O.mult + n] + torch.randn_like(b[len(a):]) * a.std() * .2])
    left = net.load_state_dict(q, strict=False); assert not left.unexpected_keys and all('.thin.' in k for k in left.missing_keys), left
else: net.start(O.init or glob.glob(f'{dl}/rtmpose-{O.size}-h26/*.pth')[0])
net = net.to(d).to(memory_format=torch.channels_last); ema = copy.deepcopy(net).eval()
P = [aug.Photos(f) for f in folder.split(',')]; T = aug.Photos(folder.split(',')[0], test=True); print(name, 'train people', [len(p.ids) for p in P], 'held out', len(T.ids), 'GMAC', round(rtm.macs(copy.deepcopy(net).cpu().eval(), hw) / 1e9, 3), flush=True)
def halve(im, kp, ed): kp = kp.clone(); kp[..., :2] = (kp[..., :2] + .5) / 2 - .5; return F.avg_pool2d(im, 2), kp, (ed + .5) / 2 - .5
R = np.random.default_rng(O.seed); Q = queue.Queue(6)
def feeder():
    rr = np.random.default_rng(O.seed + 9); n = np.array([1 - O.share] + [O.share / (len(P) - 1)] * (len(P) - 1)) if len(P) > 1 else [1.]
    while True: p = P[rr.choice(len(P), p=n)]; Q.put((p.sim, *p.host(np.sort(rr.choice(p.ids, O.fresh, replace=False)))))
for _ in range(2): threading.Thread(target=feeder, daemon=True).start()
over = 1.15 if body else 1.2; big = int(O.hw * over) // 8 * 8                                                    # renders are kept a little larger than the input, so that each can be reused with another crop and another camera
def render(n):
    """expensive part: motion. Returns uint8 pictures without camera faults, joints in crop heights"""
    sim, *h = Q.get(); im, kp, ed = aug.prep(*h, d); st = 0. if sim else O.strength
    with torch.no_grad():
        if body: im, kp, ed = halve(im, kp, ed) if im.shape[-1] > 600 else (im, kp, ed); return raw(aug.body_batch, st, im, kp, ed)
        w = torch.from_numpy(R.integers(0, 2, len(im)) + 2 * (R.random(len(im)) >= O.hands)).to(d); return raw(aug.limb_batch, st, im, kp, ed, w)
def raw(f, st, im, kp, ed, *a):
    # run the batch maker with the camera switched off
    keep = aug.webcam, aug.erase, aug.norm; aug.webcam, aug.erase, aug.norm = (lambda x, h=1.: x.clamp(0, 1)), (lambda x, p=0: x), (lambda x: x)
    try: kw = dict(strength=st); kw.update({} if body else dict(over=1.)); x, u, c, s = f(im, kp, ed, *a, (big, big), **kw)
    finally: aug.webcam, aug.erase, aug.norm = keep
    return (x * 255).round().to(torch.uint8), u, c
pool_x = torch.zeros(O.pool, 3, big, big, dtype=torch.uint8, device=d); pool_u = torch.zeros(O.pool, KN, 2, device=d); pool_c = torch.zeros(O.pool, KN, device=d); at = 0; full = 0
def refill():
    global at, full; x, u, c = render(O.fresh); n = len(x); i = (torch.arange(n, device=d) + at) % O.pool; pool_x[i] = x; pool_u[i] = u; pool_c[i] = c; at = (at + n) % O.pool; full = min(O.pool, full + n)
def draw(n):
    i = torch.randint(0, full, (n,), device=d); x = pool_x[i].float() / 255; u, c = pool_u[i], pool_c[i]; k = O.hw / big; z = torch.zeros(n, device=d); s = big * k * torch.exp(torch.randn(n, device=d) * .05); rot = torch.randn(n, device=d) * .06; cen = (big - 1) / 2 + (torch.rand(n, 2, device=d) - .5) * (big - s)[:, None].clamp(min=0) * 1.2
    g = aug.affine(cen, s, rot, z > 1, hw); x = aug.take(x, g); v = (x.sum(1, keepdim=True) > 0).float(); v = -F.max_pool2d(-v, 3, 1, 1); black = 1 - v; x = aug.webcam(x) ; edge = F.avg_pool2d(black, 9, 1, 4) > .98; x = x * (~edge); x = aug.erase(x, .25 if body else .15); px = u * big + (big - 1) / 2; return aug.norm(x).contiguous(memory_format=torch.channels_last), aug.back(px, cen, s, rot, z > 1), c
coarse = 1.
def target(u, c):
    """soft labels per axis + weight. Joints out of the picture or out of the crop: 'anywhere', so the network learns to say it does not know"""
    n = O.hw * 2; b = torch.arange(n, device=d) + .5; pos = (u + .5) * n; out = ((u.abs() > .5).any(-1) | (c == 0)); sure = ((c - .2) / .3).clamp(0, 1) * (~out); sig = torch.full((KN,), SIG * 2., device=d); sig[8:9] *= 1 if body else coarse; g = torch.exp(-(b[None, None, None] - pos[..., None]) ** 2 / (2 * sig[None, :, None, None] ** 2)); g = g / g.sum(-1, keepdim=True).clamp(min=1e-6); y = g * sure[..., None, None] + (1 - sure[..., None, None]) / n
    w = torch.where(out, .15, .25 + .75 * sure) * (c >= 0)
    if not body: w[:, 8] = torch.where(out[:, 8], .3, 1.) * (c[:, 8] >= 0)                      # an empty hand has to be known for one
    return y, w
W = torch.ones(KN, device=d)
if body: W[[5, 6, 7, 8, 13, 14, 15, 16]] = 1.6; W[17:] = .6
else: W[[2, 3, 6, 7]] = .5; W[8] = 2.5
def loss_of(o, u, c):
    y, w = target(u, c); l = 0
    for a in (0, 1): l = l - (y[:, :, a] * (o[a].float() * 10).log_softmax(-1)).sum(-1)
    e = (y * torch.log(y.clamp(min=1e-9))).sum(-1).sum(-1); return ((l + e) * w * W).sum() / (w * W).sum()
def evaluate(m, n=None):
    """held-out people, always the same pictures: half of them in motion. Errors in cm (body scale = 50 cm)"""
    st = torch.get_rng_state(), torch.cuda.get_rng_state(); torch.manual_seed(77); torch.cuda.manual_seed(77); E = []; C = []; Mv = []; N = []
    with torch.no_grad():
        for r, strength in ((0, 0.), (1, 1.), (2, 1.)):
            for i in range(0, len(T.ids), 48):
                im, kp, ed = T.batch(T.ids[i:i + 48])
                if body:
                    if im.shape[-1] > 600: im, kp, ed = halve(im, kp, ed)
                    x, u, c, s = aug.body_batch(im, kp, ed, hw, train=False, strength=strength, hard=.7); S = aug.scale_of(kp)
                else: w = (torch.arange(len(im), device=d) + r) % 4; x, u, c, s = aug.limb_batch(im, kp, ed, w, hw, train=False, strength=strength, hard=.7); S = aug.scale_of(kp)
                with torch.autocast('cuda', dtype=torch.float16): o = m(x)
                (px, qx), (py, qy) = rtm.decode(o[0]), rtm.decode(o[1]); e = (torch.stack([px, py], -1) - .5 - u).norm(dim=-1) * (s / S)[:, None] * 50; good = (c > .5) & (u.abs().max(-1).values < .5); N.append(torch.where(c[:, -1] == 0, 0., torch.where(good[:, -1], 1., torch.nan))); E.append(torch.where(good, e, torch.nan)); C.append(qx * qy); Mv.append(torch.full((len(e),), strength))
    torch.set_rng_state(st[0]); torch.cuda.set_rng_state(st[1]); E = torch.cat(E).cpu().numpy(); C = torch.cat(C).cpu().numpy(); M = torch.cat(Mv).numpy(); G = dict(wrist=[5, 6], hand=[7, 8], ankle=[13, 14], toe=[15, 16], knee=[11, 12]) if body else dict(wrist=[0], hand=[1], ankle=[4], toe=[5], tip=[8]); out = {}
    for k, j in G.items():
        for tag, sel in (('still', M == 0), ('move', M == 1)): e = E[sel][:, j]; e = e[np.isfinite(e)]; out[f'{k}_{tag}'] = (round(float(np.median(e)), 2), round(float(np.quantile(e, .9)), 2), round(float((e < 5).mean()), 3))
    if not body: n = torch.cat(N).cpu().numpy(); c = C[:, -1]; out['stick_seen'] = (round(float(np.median(c[n == 1])), 2), round(float((c[n == 1] < .3).mean()), 2), round(float((c[n == 0] > .3).mean()), 3))      # how sure, sticks overlooked, sticks imagined
    return out
if O.steps == 0:                                                                                 # steps=0: where does the time go?
    def clock(f, n=6): f(); torch.cuda.synchronize(); a = time.time(); [f() for _ in range(n)]; torch.cuda.synchronize(); return round((time.time() - a) / n * 1000)
    def one(x, u, c):
        with torch.autocast('cuda', dtype=torch.bfloat16): o = net(x)
        loss_of(o, u, c).backward()
    a = time.time(); Q.get(); print('ms: render', clock(refill), 'draw', clock(lambda: draw(O.batch)), 'learn', clock(lambda b=draw(O.batch): one(*b)), flush=True); sys.exit()
new = [p for n, p in net.head.named_parameters() if not n.startswith('gau')]; ids = {id(p) for p in new}; old = [p for p in net.parameters() if id(p) not in ids]; fresh_net = not O.init.endswith('.pt')
opt = torch.optim.AdamW([dict(params=new, lr=O.lr, base=O.lr), dict(params=old, lr=O.lr * (.4 if fresh_net else 1), base=O.lr * (.4 if fresh_net else 1))], weight_decay=.02); t0 = time.time(); best = 1e9; run_l = 0
EA, EB = zip(*[(a, b) for a, b in zip(ema.state_dict().values(), net.state_dict().values()) if a.dtype.is_floating_point]); EA, EB = list(EA), list(EB); hist = []; first = 0; keepf = f'{run}/{name}.state'
if os.path.exists(keepf):
    try: q = torch.load(keepf, map_location='cpu'); net.load_state_dict(q['net']); ema.load_state_dict(q['ema']); opt.load_state_dict(q['opt']); first = q['it'] + 1; best = q['best']; torch.manual_seed(O.seed + first); print('carrying on at', first, flush=True)
    except Exception as e: print('could not read the saved state', e, flush=True)
for _ in range(max(8, 1024 // O.fresh)): refill()
for it in range(first, O.steps + 1):
    if it % O.every == 0: refill()
    f = min(1, it / 400) * (.5 + .5 * math.cos(math.pi * it / O.steps)) + .01
    for g in opt.param_groups: g['lr'] = g['base'] * f
    coarse = 1 + 3 * max(0., 1 - it / O.steps * 4); x, u, c = draw(O.batch); net.train()      # a new output first learns roughly where, then exactly
    with torch.autocast('cuda', dtype=torch.bfloat16): o = net(x)
    l = loss_of(o, u, c); opt.zero_grad(set_to_none=True); l.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 5.); opt.step()
    if it % 10 == 0: run_l = run_l + l.detach()                                                   # nothing here waits for the graphics card: on a shared one every wait costs a turn in the queue
    k = min(.9995, (it + 1) / (it + 20))
    with torch.no_grad():
        torch._foreach_lerp_(EA, EB, 1 - k)
    if it % 200 == 0: print('.', it, f'{time.time() - t0:.0f}s', round(float(run_l) / (it % 1000 // 10 or 1), 3) if it % 1000 else '', flush=True)
    if it % 1000 == 0 and it > first or it == O.steps:
        e = evaluate(ema); s = sum(v[1] for k, v in e.items() if k != 'stick_seen'); hist.append((it, e)); print(it, f'{time.time() - t0:.0f}s loss {float(run_l) / 100:.3f} score {s:.1f}', json.dumps(e), flush=True); run_l = 0; ck = dict(net=ema.state_dict(), size=O.size, K=KN, hw=hw, mult=O.mult, thin=not body, kind=kind, step=it, eval=e); torch.save(ck, f'{run}/{name}.last.pt')
        if s < best: best = s; torch.save(ck, f'{run}/{name}.pt')
        torch.save(dict(net=net.state_dict(), ema=ema.state_dict(), opt=opt.state_dict(), it=it, best=best), keepf + '.tmp'); os.replace(keepf + '.tmp', keepf)
print('done', flush=True)
