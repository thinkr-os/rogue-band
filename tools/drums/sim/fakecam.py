"""Films the simulated drummer playing a GIVEN chart, as a file Chrome can use as its camera.
  python tools/drums/sim/fakecam.py <name> --chart chart.json [--difficulty hard] [--from 0] [--to 60] [--lead 6] [--tail 3] [--fps 30] [--y4m] [--size 1280x720] [--seed 7] [--skill .9] [--human] [--pose sit|stand] [--held none|sticks|pens] [--view feet|knees|waist] [--person NAME] [--room NAME] [--poor] [--no-render] [--queue]
chart.json: a chart of the game (tracks.drums[difficulty]), or a plain list [{"t": seconds, "lane": 0..5, "vel": 0..1}, ...]; "lanes" (one bit) works too.
Writes test/out/drums/sim/fake/<name>.mjpeg (or .y4m) and <name>.cam.json. Then: chrome --use-fake-device-for-media-stream --use-fake-ui-for-media-stream --use-file-for-fake-video-capture=<name>.mjpeg
Every picture carries its own number in a strip of black and white cells at the top left (strip.js reads it), so a test always knows which moment of the film the page is looking at: film time = number / fps, chart time = film time - zero."""
import sys, os, json, time, argparse, subprocess, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, cv2
import jobs
from drumsim import Player, Camera, Motion, Clip
from drumsim.stick import stick
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..'))
STRIP = dict(x=8, y=4, cell=20, height=14, bits=16, of=[1280, 720], layout='1 0, 16 bits of the picture number (high bit first), 1 parity bit (even), 1')


def notes_of(path, difficulty):
    j = json.load(open(path, encoding='utf8')); j = j.get('chart', j) if isinstance(j, dict) else j
    if isinstance(j, dict): d = j['tracks']['drums'] if 'tracks' in j else j; j = d.get(difficulty) or d.get('notes') or next(iter(d.values())) if isinstance(d, dict) else d
    lane = [n['lane'] if 'lane' in n else int(n['lanes']).bit_length() - 1 for n in j]; i = np.argsort([n['t'] for n in j], kind='stable'); return np.array([n['t'] for n in j], float)[i], np.array(lane, int)[i], np.array([n.get('vel', .7) for n in j], float)[i]


def strip(im, k):
    """Draws picture number k into the frame."""
    h, w = im.shape[:2]; s = h / STRIP['of'][1]; c = STRIP['cell']; b = [k >> (STRIP['bits'] - 1 - i) & 1 for i in range(STRIP['bits'])]; b = [1, 0] + b + [sum(b) & 1, 1]
    q = lambda v: int(round(v * s)); im[0:q(STRIP['y'] * 2 + STRIP['height']), 0:q(STRIP['x'] * 2 + c * len(b))] = 16
    for i, v in enumerate(b):
        if v: im[q(STRIP['y']):q(STRIP['y'] + STRIP['height']), q(STRIP['x'] + c * i):q(STRIP['x'] + c * (i + 1))] = 235


def convert(mp4, out, n, size, y4m, fps, quality=88):
    c = cv2.VideoCapture(mp4); w, h = size; k = 0
    with open(out + '.part', 'wb') as f:
        if y4m: f.write(f'YUV4MPEG2 W{w} H{h} F{int(fps)}:1 Ip A1:1 C420\n'.encode())
        while True:
            ok, im = c.read()
            if not ok: break
            if (im.shape[1], im.shape[0]) != (w, h): im = cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA)
            strip(im, k); f.write(b'FRAME\n' + cv2.cvtColor(im, cv2.COLOR_BGR2YUV_I420).tobytes() if y4m else cv2.imencode('.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, quality])[1].tobytes()); k += 1
    if k != n: raise RuntimeError(f'{k} pictures in the film, {n} expected')
    os.replace(out + '.part', out)


def main():
    a = argparse.ArgumentParser(); a.add_argument('name'); a.add_argument('--chart', required=True); a.add_argument('--difficulty', default='hard'); a.add_argument('--from', dest='t0', type=float, default=0.); a.add_argument('--to', dest='t1', type=float); a.add_argument('--lead', type=float, default=6.); a.add_argument('--tail', type=float, default=3.); a.add_argument('--fps', type=int, default=30)
    a.add_argument('--y4m', action='store_true'); a.add_argument('--size', default='1280x720'); a.add_argument('--seed', type=int, default=7); a.add_argument('--skill', type=float, default=.9); a.add_argument('--human', action='store_true'); a.add_argument('--pose', default='sit'); a.add_argument('--held', default='none'); a.add_argument('--view', default='feet'); a.add_argument('--person'); a.add_argument('--room'); a.add_argument('--split', default='test'); a.add_argument('--poor', action='store_true'); a.add_argument('--no-render', action='store_true'); a.add_argument('--queue', action='store_true', help='let a running render.mjs --serve film it'); a = a.parse_args()
    if not a.y4m and a.fps != 30: a.error('Chrome plays .mjpeg files at 30 pictures a second; use --y4m for another rate')
    out = os.path.join(jobs.OUT, 'fake'); os.makedirs(out, exist_ok=True); size = tuple(int(v) for v in a.size.split('x')); t, lane, vel = notes_of(a.chart, a.difficulty); t1 = a.t1 if a.t1 is not None else float(t[-1]) + .5 if len(t) else 10.; m = (t >= a.t0) & (t <= t1); t, lane, vel = t[m], lane[m], vel[m]
    n = int(round((a.lead + t1 - a.t0 + a.tail) * a.fps)); sec = n / a.fps; zero = a.lead - a.t0      # film time = chart time + zero
    rng = np.random.default_rng([a.seed, 4242]); people = json.load(open(os.path.join(jobs.OUT, 'assets/people/people.json'))); who, sc, body, room = jobs.cast(rng, a.split, people, jobs.rooms(), a.person, a.room)
    p = Player(rng, body=body, pose=a.pose, held=a.held, skill=a.skill, lefty=False)
    if not a.human: p.jit = min(p.jit, .008); p.drift_t = p.short = p.fake = p.tire = 0.; p.lazy = min(p.lazy, .3); p.A0 = float(np.clip(p.A0, .14, .30)); p.gapmin = .085; p.scatter = min(p.scatter, .025); p.wander = min(p.wander, .03); p.lift = max(p.lift, .035); p.kickgap = .16; p.tap = 'none' if p.tap == 'pedal' else p.tap
    mo = Motion(p, rng, 120.); tn = t + zero; limb = stick(tn, lane, vel, p.style, rng); g = np.diff(np.unique(np.round(tn, 2))); bpm = 60. / float(np.median(g)) if len(g) else 120.
    while bpm > 160: bpm /= 2
    while bpm < 60: bpm *= 2
    for h in (0, 1): mo._rest(h, -1., -.5)
    start = max(a.lead - 1.6, .3); mo.drum(start, zero + t1 + .3, dict(t=tn, lane=lane, vel=vel, limb=limb, late=a.human, tight=not a.human), bpm, float(tn[0]) if len(tn) else 0.)
    for h in (0, 1): mo._rest(h, zero + t1 + .9, zero + t1 + 1.6)
    clip = Clip(p, mo, sec, [('rest', 0., start), ('drum', start, zero + t1 + .3), ('rest', zero + t1 + .3, sec)], [os.path.basename(a.chart)]); cam = Camera(rng, p, view=a.view, fps=a.fps, aspect=size[0] / size[1])
    if not a.poor: cam.exposure = min(cam.exposure, 1 / 60); cam.light = .9
    cam.drop = cam.repeat = cam.jitter = 0.; tm = (np.arange(n) + .5) / a.fps; look = jobs.look(rng, cam) if a.poor else jobs.look(np.random.default_rng([a.seed, 3]), cam)
    if not a.poor: look[0].update(ex=1.1, noise=.006, back=1., denoise=0., low=[round(720 * cam.aspect), 720], haze=.02, fill=.95, contrast=.25, sat=1.)
    for h in clip.hits:   # which note of the chart this was
        i = int(np.argmin(np.abs(tn - h['ti']) + 10 * (lane != h['lane']))) if len(tn) else 0; h['chart'] = float(t[i]); h['note'] = i
    played = {h['note'] for h in clip.hits}; missed = [dict(t=float(t[i]), lane=int(lane[i])) for i in range(len(t)) if i not in played]
    ext = '.y4m' if a.y4m else '.mjpeg'; jobs.write_job(out, a.name, clip, cam, who, sc, rng, room, stamps=(tm, tm - tm[0], np.arange(n)), looks=look, extra=dict(zero=zero, missed=missed), bitrate=12_000_000)
    info = dict(file=a.name + ext, fps=a.fps, frames=n, seconds=sec, size=size, zero=zero, chart=dict(file=os.path.abspath(a.chart), difficulty=a.difficulty, t0=a.t0, t1=t1), strip=STRIP, simulated=True, note='picture k shows film time (k+.5)/fps; film time = chart time + zero; hits[].t = the hand or foot stops, tb = hardest braking (what a player puts on the beat), both film time', hits=clip.hits, missed=missed, player=dict(H=p.H, pose=p.pose, held=p.held, kick=p.kick, tap=p.tap), camera=dict(view=cam.view, exposure=cam.exposure))
    json.dump(info, open(os.path.join(out, a.name + '.cam.json'), 'w'), default=float); print(f'{a.name}: {len(t)} notes, {len(clip.hits)} played, {len(missed)} impossible for this drummer; film {sec:.1f} s, chart 0 at {zero:.2f} s; {who} in {room["name"]}', flush=True)
    if a.no_render: return
    mp4 = os.path.join(out, a.name + '.mp4')
    if os.path.exists(mp4): os.remove(mp4)
    if a.queue:
        q = os.path.join(jobs.OUT, 'queue', f'0{a.name}.json'); os.makedirs(os.path.dirname(q), exist_ok=True); json.dump(dict(set='fake', name=a.name), open(q + '.tmp', 'w')); os.replace(q + '.tmp', q)
        while os.path.exists(q): time.sleep(.5)      # the service removes the order when it is done
        if not os.path.exists(mp4): raise SystemExit('the film service could not film it, see its log')
    else: node = shutil.which('node') or 'C:/Program Files/nodejs/node.exe'; subprocess.run([node, 'tools/drums/sim/render/render.mjs', 'fake', '--name=' + a.name], cwd=ROOT, check=True)
    convert(mp4, os.path.join(out, a.name + ext), n, size, a.y4m, a.fps); print(os.path.join(out, a.name + ext), f'{os.path.getsize(os.path.join(out, a.name + ext)) / 1e6:.0f} MB', flush=True)


if __name__ == '__main__': main()
