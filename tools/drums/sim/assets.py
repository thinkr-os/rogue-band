"""Fetch the pictures-only assets of the simulator into test/out/drums/dl/ and convert them into test/out/drums/sim/assets/. Safe to stop and start again.
  python tools/drums/sim/assets.py [people|rooms|moves|all]
People and motion capture: Microsoft Rocketbox (MIT, (c) 2020 Microsoft). Rooms: Poly Haven HDRIs (CC0). Nothing of this ships with the game."""
import json, os, sys, time, urllib.request, concurrent.futures as cf
import cv2, numpy as np
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..')); OUT = os.path.join(ROOT, 'test/out/drums'); DL = os.path.join(OUT, 'dl'); AS = os.path.join(OUT, 'sim/assets')
RB = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/'
PEOPLE = [x for i in range(1, 22) for x in ([f'Adults/Male_Adult_{i:02d}'] + ([f'Adults/Female_Adult_{i:02d}'] if i < 18 else []))] + \
         ['Professions/Sports_Male_01', 'Professions/Sports_Female_01', 'Professions/Sports_Male_02', 'Professions/Business_Male_01', 'Professions/Business_Female_01', 'Professions/Sports_Male_03',
          'Professions/Sports_Female_02', 'Professions/Gardener_Male_01', 'Professions/Business_Female_02', 'Professions/Business_Male_04']
ROOMS = '''anniversary_lounge art_studio blinds blue_photo_studio brown_photostudio_01 brown_photostudio_02 brown_photostudio_03 brown_photostudio_04 brown_photostudio_05 brown_photostudio_06 brown_photostudio_07 cabin
christmas_photo_studio_05 combination_room empty_play_room fireplace glasshouse_interior hotel_room kiara_interior lebombo lythwood_lounge lythwood_room neon_photostudio old_room photo_studio_loft_hall photo_studio_london_hall pine_attic
poly_haven_studio reading_room relax_inn_seaview_suite small_empty_house small_empty_room_1 small_empty_room_2 small_empty_room_3 small_empty_room_4 garage storeroom studio_country_hall marry_hall colorful_studio'''.split()
MOVES = '''m_drink_drinking m_gestic_talk_excited_01 m_gestic_talk_neutral_03 m_gestic_talk_cool m_claphands_01 m_cheer_01 m_cheer_03 m_dancing_cool m_dancing_aggressive m_dancing_neutral m_idle_scratch_head_01 m_idle_touch_face_01 m_idle_stretch_arms_01
m_idle_shake_arms_01 m_wave_01 m_wave_02 m_sit_chair_gestic_shrug_01 m_sit_chair_idle_scratch_head m_sit_chair_idle_nervous_01 m_sit_chair_idle_neutral_01 m_sit_chair_idle_touch_hair m_sit_chair_idle_dust m_sit_chair_idle_waiting_01 m_sit_chair_gestic_thoughtful
m_cell_phone_textmessage m_cell_phone_talk_01 m_idle_neutral_04 m_idle_nervous_02 m_headphones_idle m_gestic_presentation_left_01 f_dancing_cool f_gestic_talk_excited_02 f_drink_drinking f_claphands_01 f_cheer_02 m_sit_table_idle_nervous_01 m_sit_table_idle_neutral_01
m_idle_yawn_01 m_idle_dust_01 m_gestic_laugh_extreme'''.split()


def get(url, path):
    """Download to `path`, continuing a broken download where it stopped. Repository files come through the jsDelivr mirror, which allows that."""
    if os.path.exists(path): return path
    os.makedirs(os.path.dirname(path), exist_ok=True); part = path + '.part'; url = url.replace(RB, 'https://cdn.jsdelivr.net/gh/microsoft/Microsoft-Rocketbox@master/'); k = 0
    while True:
        have = os.path.getsize(part) if os.path.exists(part) else 0
        try:
            r = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch', 'Range': f'bytes={have}-'} if have else {'User-Agent': 'asset-fetch'})
            with urllib.request.urlopen(r, timeout=30) as f:
                if have and f.status != 206: have = 0
                total = have + int(f.headers['Content-Length']) if f.headers.get('Content-Length') else None
                with open(part, 'ab' if have else 'wb') as o:
                    while d := f.read(1 << 16): o.write(d); k = 0
            if total and os.path.getsize(part) < total: continue
            os.replace(part, path); return path
        except Exception as e:
            k += 1
            if k > 8: raise RuntimeError(f'{url}: {e}')
            time.sleep(2 * k)


def tree():
    p = get('https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/master?recursive=1', os.path.join(DL, 'rocketbox/tree.json'))
    return {x['path']: x.get('size', 0) for x in json.load(open(p, encoding='utf8'))['tree'] if x['type'] == 'blob'}


def person(name, files):
    short = name.split('/')[1]; out = os.path.join(AS, 'people', short); done = os.path.join(out, 'ok.json')
    if os.path.exists(done): return f'{short} have'
    pre = f'Assets/Avatars/{name}/'; tex = [f for f in files if f.startswith(pre + 'Textures/') and f.endswith(('.tga', '.png'))]; fbx = pre + f'Export/{short}.fbx'
    os.makedirs(out, exist_ok=True); info = dict(name=short, tex={})
    open(os.path.join(out, 'model.fbx'), 'wb').write(open(get(RB + fbx, os.path.join(DL, 'rocketbox', short, 'model.fbx')), 'rb').read())
    for f in tex:
        b = os.path.basename(f).lower()
        if 'specular' in b or 'normal' in b: continue   # the colour textures already carry the folds
        p = get(RB + f.replace(' ', '%20'), os.path.join(DL, 'rocketbox', short, os.path.basename(f)))
        im = cv2.imread(p, cv2.IMREAD_UNCHANGED)
        if im is None:
            from PIL import Image; im = np.array(Image.open(p)); im = im[..., [2, 1, 0, 3][:im.shape[2]]] if im.ndim == 3 else im
        key = 'opacity' if 'opacity' in b else ('head' if 'head' in b else 'body')
        if im.shape[0] > 1024 and key not in ('body', 'opacity'): im = cv2.resize(im, (1024, 1024), interpolation=cv2.INTER_AREA)
        fn = key + ('.png' if im.ndim == 3 and im.shape[2] == 4 else '.jpg'); k = 2
        while os.path.exists(os.path.join(out, fn)) and info['tex'].get(fn): fn = f'{key}{k}{os.path.splitext(fn)[1]}'; k += 1
        cv2.imwrite(os.path.join(out, fn), im, [cv2.IMWRITE_JPEG_QUALITY, 92]); info['tex'][fn] = os.path.basename(f); os.remove(p)
    json.dump(info, open(done, 'w')); return f'{short} ok {list(info["tex"])}'


def room(name):
    out = os.path.join(AS, 'rooms'); os.makedirs(out, exist_ok=True); j = os.path.join(out, name + '.jpg')
    if os.path.exists(j) and os.path.exists(os.path.join(out, name + '.hdr')): return f'{name} have'
    h = get(f'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/{name}_1k.hdr', os.path.join(DL, 'polyhaven', name + '_1k.hdr')); open(os.path.join(out, name + '.hdr'), 'wb').write(open(h, 'rb').read())
    p = get(f'https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/{name}.jpg', os.path.join(DL, 'polyhaven', name + '.jpg')); im = cv2.imread(p)
    if im.shape[1] > 6144: im = cv2.resize(im, (6144, 3072), interpolation=cv2.INTER_AREA)
    cv2.imwrite(j, im, [cv2.IMWRITE_JPEG_QUALITY, 90]); return f'{name} ok {im.shape}'


def move(name, files):
    out = os.path.join(AS, 'moves'); os.makedirs(out, exist_ok=True); p = os.path.join(out, name + '.fbx')
    if os.path.exists(p): return f'{name} have'
    f = next((f for d in ('static', 'xy', 'xyz') for f in files if f.endswith(f'_{d}/{name}.max.fbx')), None)
    if not f: return f'{name} not found'
    get(RB + f, p); return f'{name} ok'


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'; jobs = []; files = tree()
    if what in ('people', 'all'): jobs += [(person, (n, files)) for n in PEOPLE]
    if what in ('rooms', 'all'): jobs += [(room, (n,)) for n in ROOMS]
    if what in ('moves', 'all'): jobs += [(move, (n, files)) for n in MOVES]
    jobs = [j for t in zip(*[iter(jobs)] * 1) for j in t]
    with cf.ThreadPoolExecutor(int(os.environ.get('JOBS', 4))) as ex:
        for f in cf.as_completed([ex.submit(a, *b) for a, b in jobs]):
            try: print(time.strftime('%H:%M:%S'), f.result(), flush=True)
            except Exception as e: print('FAIL', repr(e)[:200], flush=True)
