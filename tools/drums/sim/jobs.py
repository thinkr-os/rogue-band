"""Writes filming jobs: who, where, which camera, what they play. Then `node tools/drums/sim/render/render.mjs <set>` films them.
  python tools/drums/sim/jobs.py <set> --split train --minutes 60 --seconds 30 [--seed 1] [--fps 30] [--view feet] [--kinds drum,...] [--move .1] [--held none,sticks,sticks,pens] [--drum .7]
Per clip in test/out/drums/sim/<set>/: name.json (labels, player, camera), name.npz (t = reported time of every video frame in seconds, src = picture index, true = (frames,17,2) exact joints as in docs/DRUMS.md, move = (frames,3) the camera's own movement, tip = (frames,2,2) the tips of the left and right stick, NaN for empty hands), name.mp4 (from the renderer), jobs/ (temporary)."""
import sys, os, json, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy.spatial.transform import Rotation
import drumsim
from drumsim import Sim, Player, Camera, LANES, tip
from drumsim.motion import mirror
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../test/out/drums/sim'); RATE = 240.
# directions (degrees in the panorama) with free floor in front, chosen by eye
YAW = dict(anniversary_lounge=[60, 190, 345], art_studio=[20, 60, 150, 240, 330], blinds=[215], blue_photo_studio=[30, 80, 135, 200, 250, 320], brown_photostudio_01=[20, 110, 170, 250, 310], brown_photostudio_02=[20, 70, 110, 250, 330], brown_photostudio_03=[0, 60, 120, 170, 230, 300],
  brown_photostudio_04=[30, 80, 130, 200, 270, 330], brown_photostudio_05=[30, 90, 150, 210, 250], brown_photostudio_06=[20, 60, 120, 180, 250, 310], brown_photostudio_07=[0, 60, 110, 180, 240, 310], christmas_photo_studio_05=[60, 110, 190, 240, 300], colorful_studio=[30, 100, 160, 200, 260, 300],
  combination_room=[40, 110, 200, 300], empty_play_room=[0, 60, 160, 230, 300, 340], fireplace=[60, 110, 190], garage=[30, 100, 160, 200, 270, 330], glasshouse_interior=[20, 225], hotel_room=[30, 165], lebombo=[30, 90, 150, 220, 300], lythwood_lounge=[60, 150, 200, 230], lythwood_room=[75, 130, 215],
  marry_hall=[20, 60, 110, 180, 240, 320], neon_photostudio=[20, 90, 170, 250, 310], old_room=[40, 110, 200, 280, 340], photo_studio_loft_hall=[20, 80, 140, 200, 250, 320], photo_studio_london_hall=[40, 100, 170, 240, 290, 340], pine_attic=[30, 90, 170, 290], poly_haven_studio=[0, 60, 115, 250], reading_room=[30, 90, 110, 190],
  relax_inn_seaview_suite=[0, 120, 200], small_empty_house=[30, 90, 150, 210, 270], small_empty_room_1=[20, 90, 130, 200, 290], small_empty_room_2=[20, 110, 200, 280], small_empty_room_3=[20, 90, 130, 200, 290], small_empty_room_4=[20, 110, 200, 280], storeroom=[130, 215], studio_country_hall=[20, 110, 170, 250, 320])
# distance from the panorama's centre to the walls, metres, read off the line where the floor ends
WALL = dict(anniversary_lounge=2.5, art_studio=2.8, blinds=2.2, blue_photo_studio=3.4, brown_photostudio_01=3.3, brown_photostudio_02=2.7, brown_photostudio_03=3.7, brown_photostudio_04=3.1, brown_photostudio_05=4.4, brown_photostudio_06=4.4, brown_photostudio_07=4.3, christmas_photo_studio_05=3.4, colorful_studio=3.2, combination_room=2.1,
  empty_play_room=3.8, fireplace=2.9, garage=6., glasshouse_interior=2.4, hotel_room=1.9, lebombo=2.9, lythwood_lounge=4., lythwood_room=2.4, marry_hall=3., neon_photostudio=3., old_room=3.6, photo_studio_loft_hall=2.5, photo_studio_london_hall=2.7, pine_attic=5.5, poly_haven_studio=3.8, reading_room=3., relax_inn_seaview_suite=2.2,
  small_empty_house=2.2, small_empty_room_1=1.9, small_empty_room_2=1.9, small_empty_room_3=1.9, small_empty_room_4=1.9, storeroom=2.3, studio_country_hall=3.)


def part(name, split):
    """People and rooms belong to one split only: 1 in 6 to validation, 1 in 5 to test (stable by name)."""
    import zlib
    h = zlib.crc32(name.encode()) % 30; return {'validation': h < 5, 'test': 5 <= h < 11, 'train': h >= 11}[split]


def rooms():
    """Brightness of each panorama against its HDR twin, and where its light comes from."""
    p = os.path.join(OUT, 'assets/rooms/rooms.json')
    have = json.load(open(p)) if os.path.exists(p) else {}
    import cv2
    for n in YAW:
        d = os.path.join(OUT, 'assets/rooms', n)
        if n in have or not os.path.exists(d + '.hdr') or not os.path.exists(d + '.jpg'): continue
        h = cv2.imread(d + '.hdr', cv2.IMREAD_UNCHANGED)[..., ::-1].astype(float); j = cv2.resize(cv2.imread(d + '.jpg', cv2.IMREAD_REDUCED_COLOR_4), (h.shape[1], h.shape[0]), interpolation=cv2.INTER_AREA)[..., ::-1] / 255.; j = np.where(j < .04045, j / 12.92, ((j + .055) / 1.055) ** 2.4)
        lh = h @ [.2126, .7152, .0722]; lj = j @ [.2126, .7152, .0722]; m = (lj > .06) & (lj < .55); k = float(np.median(lj[m] / np.maximum(lh[m], 1e-4))); H, W = lh.shape; lat = (.5 - (np.arange(H) + .5) / H) * np.pi; w = np.cos(lat)[:, None]; mean = float((lh * w).sum() / (w.sum() * W))
        b = cv2.GaussianBlur(np.minimum(lh, np.percentile(lh, 99.9)), (0, 0), 14); up = np.where(lat[:, None] > -.1, b, 0); y, x = np.unravel_index(np.argmax(up), up.shape); a = ((x + .5) / W - .5) * 2 * np.pi; el = lat[y]; c = h[max(0, y - 12):y + 12, max(0, x - 12):x + 12].reshape(-1, 3).mean(0); c = c / c.max()
        have[n] = dict(k=k, sun=dict(dir=[float(np.cos(el) * np.cos(a)), float(np.sin(el)), float(np.cos(el) * np.sin(a))], color=[float(v) for v in .5 + .5 * c], power=float(np.pi * mean * k)))
    json.dump(have, open(p, 'w')); return have


def look(R, cam):
    """Clothes, skin, light, and what a phone makes of it."""
    dark = 1 - cam.light; back = R.random() < .14; dim = R.random() < .5 * dark + .08; low = [(1280, 720), (960, 540), (640, 360)][int(R.choice(3, p=[.6, .26, .14]))]; asp = cam.aspect; tone = float(R.choice([1, 1, .75, .5, .32])) if R.random() < .6 else 1.
    t = R.uniform(.55, 1.25, 3) if R.random() < .5 else np.ones(3); g = float(np.exp(R.normal(0, .5))); wb = 1 + R.normal(0, .07, 3) * [1, .4, 1]; wb = wb / wb.mean()
    return dict(hue=float(R.uniform(-np.pi, np.pi)) if R.random() < .6 else 0., clothSat=float(R.uniform(.2, 1.5)), clothGain=min(max(g, .3), 2.2), tint=[float(v) for v in t], skin=[tone ** .85, tone, tone ** 1.12], fill=float(R.uniform(.65, 1.05) * (.42 if back else 1)), key=float(R.uniform(.15, .8) * (.25 if back else 1)), back=float(R.uniform(1.5, 2.6) if back else R.uniform(.85, 1.1)),
      shadow=float(R.uniform(.2, .55)), wb=[float(v) for v in wb], ex=float(R.uniform(.9, 1.35) * (R.uniform(.28, .6) if dim else 1)), contrast=float(R.uniform(0, .55)), sat=float(R.uniform(.7, 1.2)), vig=float(R.uniform(0, .45)), noise=float((.004 + .045 * dark ** 1.4 * R.uniform(.3, 1.)) * (1.5 if dim else 1)), chroma=float(R.uniform(.2, .9)),
      sharp=float(R.uniform(0, .7)), low=[round(low[1] * asp), low[1]], haze=float(R.uniform(0, .03) + (.035 if back else 0)), denoise=float(R.uniform(0, .9) * dark)), dict(backlit=bool(back), dim=bool(dim), low=low[1])


def pose_stream(clip, t):
    J, e = clip.joints(t, True); J = mirror(J) if clip.player.lefty else J; q = lambda M: Rotation.from_matrix(M).as_quat(); c = lambda k: e[k][:, None] if e[k].ndim == 1 else e[k]
    return np.concatenate([J.reshape(len(t), 51), c('handL'), c('handR'), c('rollL'), c('rollR'), c('freeL'), c('freeR'), c('footL'), c('footR'), q(e['Rp']), q(e['Rc']), q(e['Rh']), e['pelvis'], e['top'], e['neck']], 1).astype('<f4')


def write_job(out, name, clip, cam, person, scale, rng, room, stamps=None, looks=None, extra=None, bitrate=None):
    """One job folder entry plus the lasting labels. clip labels are in clip time; the video starts at clip time 0."""
    p = clip.player; os.makedirs(os.path.join(out, 'jobs'), exist_ok=True); tm, st, src = stamps or cam.clock(rng, 0., clip.seconds); t0 = -.2; T = np.arange(t0, clip.seconds + .25, 1 / RATE); pose_stream(clip, T).tofile(os.path.join(out, 'jobs', name + '.bin')); L, tags = looks or look(rng, cam)
    cam.moving and cam.track is None and cam.follow(clip, rng, clip.seconds); q, _ = cam.project(clip.joints(tm), tm); m = -1. if p.lefty else 1.; mir = lambda v: [float(v[0] * m), float(v[1]), float(v[2])]; r = cam.r * (-1 if p.lefty else 1)   # a left-hander is filmed as a right-hander by the mirrored camera, then the picture is flipped
    kind = str(rng.choice(['stool', 'chair', 'office', 'sofa', 'bed'], p=[.3, .25, .25, .1, .1])) if p.pose == 'sit' else None; hues = rng.uniform(.08, .6) + rng.normal(0, .06, 3); w, h = round(720 * cam.aspect), 720
    job = dict(person=person, scale=scale, girth=float(np.clip(p.girth, .9, 1.28)), held=p.held, stickColor=[float(v) for v in (rng.uniform(.6, .9) * np.array([1, .82, .6]) if rng.random() < .8 else rng.uniform(.05, .3) * np.ones(3))], t0=t0, rate=RATE, w=w, h=h, fps=cam.fps, exposure=cam.exposure, rolling=min(cam.rolling, max(0., .98 / cam.fps - cam.exposure)), flip=p.lefty,
      cam=dict(pos=mir(cam.pos), f=mir(cam.f), r=[float(r[0] * m), float(r[1]), float(r[2])], u=mir(cam.u), F=float(cam.F), k1=cam.k1, aspect=float(cam.aspect)), room=room, look=L, seat=kind and dict(kind=kind, h=p.seat, turn=float(rng.normal(0, .12)), color=[float(np.clip(v, .03, .95)) for v in hues], frame=[float(v) for v in rng.uniform(.05, .5) * np.ones(3)]),
      bitrate=bitrate or int(np.clip(np.exp(rng.normal(np.log(4.2e6), .55)), 9e5, 1.4e7) * (1.4 if cam.fps > 31 else 1)), realtime=bool(rng.random() < .5), frames=[[float(a), int(b)] for a, b in zip(tm, src)], stamps=[float(v) for v in st - st[0]])
    if cam.moving:   # where it looks, 120 times a second
        k = np.arange(-.5, clip.seconds + .5, 1 / 120); M = np.array([m, 1., 1.]); fa, ra, ua = cam.axes(k); job['cam']['move'] = dict(t0=-.5, rate=120, f=(fa * M).round(6).ravel().tolist(), r=(ra * m * M).round(6).ravel().tolist(), u=(ua * M).round(6).ravel().tolist(), zoom=cam.zoomed(k).round(5).tolist())
    json.dump(job, open(os.path.join(out, 'jobs', name + '.json'), 'w')); inside = lambda hh: [x for x in hh if 0 <= x['t'] <= clip.seconds]
    X = tip.of(clip, tm); X = np.full((len(tm), 2, 2), np.nan) if X is None else cam.project(X, tm)[0]
    np.savez_compressed(os.path.join(out, name + '.npz'), tip=X.astype('f4'), t=st, shown=tm, src=src, true=q.astype('f4'), move=cam.motion(tm).astype('f4'))
    meta = dict(video=name + '.mp4', simulated=True, seconds=clip.seconds, fps=cam.fps, w=w, h=h, frames=len(tm), hits=inside(clip.hits), taps=inside(clip.taps), gestures=[g for g in clip.gestures if g['t1'] > 0 and g['t0'] < clip.seconds], sections=[[k, round(max(a, 0), 3), round(min(b, clip.seconds), 3)] for k, a, b in clip.sections if b > 0 and a < clip.seconds],
      player={k: getattr(p, k) for k in 'H pose lefty held mind skill lazy grip kick tap seed A0 wrist brake'.split()}, camera=dict(view=cam.view, exposure=cam.exposure, height=cam.h, distance=cam.d, angle=cam.az, hfov=cam.hfov, light=cam.light, drop=cam.drop, repeat=cam.repeat, moving=cam.moving, **tags), person=person, room=room['name'], source=clip.source, bitrate=job['bitrate'], lanes=LANES, **(extra or {}))
    json.dump(meta, open(os.path.join(out, name + '.json'), 'w'), default=float); return meta


def cast(rng, split, people, ROOM, person=None, room=None):
    """A person, a scale, a body for drumsim and a room."""
    ps = [n for n in people if part(n, split)]; rs = [n for n in ROOM if n in YAW and n in WALL and part(n, split)]
    if not (ps and rs) and not (person and room): raise SystemExit(f'no person or room for the {split} films yet: run assets.py, then render/measure.mjs')
    who = person or str(rng.choice(ps)); sc = float(np.clip(rng.normal(.965, .045), .86, 1.07)); b = {k: v * sc for k, v in people[who].items() if k != 'female'}; b['foot'] *= .90; b['nosefwd'] *= .86; b['noseup'] *= 1.04; b['female'] = bool(people[who]['female']); rn = room or str(rng.choice(rs)); R = ROOM[rn]
    return who, sc, b, dict(name=rn, yaw=float(rng.choice(YAW[rn]) + rng.normal(0, 8)), k=R['k'], sun=R['sun'], hc=1.55, wall=WALL[rn])


def main():
    a = argparse.ArgumentParser(); a.add_argument('set'); a.add_argument('--split', default='train'); a.add_argument('--minutes', type=float, default=10); a.add_argument('--seconds', type=float, default=30); a.add_argument('--seed', type=int, default=1); a.add_argument('--fps', type=float); a.add_argument('--view'); a.add_argument('--kinds'); a.add_argument('--move', type=float, default=.1, help='share of cameras that follow the player'); a.add_argument('--first', type=int, default=0); a.add_argument('--held', default=''); a.add_argument('--drum', type=float, default=0., help='share of clips in which they drum all the time'); a = a.parse_args()
    out = os.path.join(OUT, a.set); people = json.load(open(os.path.join(OUT, 'assets/people/people.json'))); ROOM = rooms(); sim = Sim(a.split, a.seed + 1000); n = int(np.ceil(a.minutes * 60 / a.seconds)); tot = {}
    for i in range(a.first, a.first + n):
        name = f'{a.split}-{a.seed}-{i:04d}'
        if os.path.exists(os.path.join(out, name + '.json')): continue
        rng = np.random.default_rng([a.seed, i, {'train': 1, 'validation': 2, 'test': 3}[a.split], 77]); who, sc, body, room = cast(rng, a.split, people, ROOM); h = a.held.split(',') if a.held else None; pl = Player(rng, body=body, **({'held': h[i % len(h)]} if h else {})); cam = Camera(rng, pl, view=a.view, fps=a.fps, moving=a.move); tip.kit(pl, rng, cam); clip = sim.clip(a.seconds, player=pl, rng=rng, kinds=a.kinds.split(',') if a.kinds else ['drum'] if rng.random() < a.drum else None); m = write_job(out, name, clip, cam, who, sc, rng, room, extra=dict(split=a.split)); print(name, who, room['name'], pl.pose, cam.view, f'{cam.fps:.0f} fps', len(m['hits']), 'hits', flush=True)


if __name__ == '__main__': main()
