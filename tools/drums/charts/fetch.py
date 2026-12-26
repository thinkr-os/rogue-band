"""Downloads the openly licensed material the drum ears are trained on. Everything goes to test/out/drums/dl/chart-*, nothing ships with the game.
   python -I tools/drums/charts/fetch.py <groove|egmd|fma|slakh|speech|oneshots>
Big archives are not taken whole: single files are read out of them with HTTP range requests."""
import sys, os, io, re, bz2, shutil, csv, json, time, random, struct, zipfile, zlib, tarfile, urllib.request
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..')); DL = os.path.join(ROOT, 'test', 'out', 'drums', 'dl')
UA = {'User-Agent': 'dataset-fetch/1.0'}

def get(url, a=None, b=None, tries=6):
    for k in range(tries):
        try:
            h = dict(UA)
            if a is not None: h['Range'] = f'bytes={a}-{b}'
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=60) as r: return r.read()
        except Exception as e:
            if k == tries - 1: raise
            time.sleep(1 + 2 * k)

def save(url, path, step=1 << 20, lanes=12):
    """Whole file in ranged pieces over several lines; pieces already on disk are kept, so it can be stopped and started again."""
    n = int(urllib.request.urlopen(urllib.request.Request(url, headers=UA, method='HEAD'), timeout=60).headers['Content-Length']); d = path + '.pieces'; os.makedirs(d, exist_ok=True); done = [0]
    def one(a):
        q = os.path.join(d, str(a)); want = min(n, a + step) - a
        if not (os.path.exists(q) and os.path.getsize(q) == want): put(q, get(url, a, a + want - 1, 30))
        done[0] += 1
        if done[0] % 10 == 0: print(os.path.basename(path), done[0] * step * 100 // n, '%', flush=True)
    list(ThreadPoolExecutor(lanes).map(one, range(0, n, step)))
    with open(path + '.part', 'wb') as f:
        for a in range(0, n, step): f.write(open(os.path.join(d, str(a)), 'rb').read())
    os.replace(path + '.part', path); shutil.rmtree(d)
def put(path, data):
    with open(path + '.part', 'wb') as f: f.write(data)
    os.replace(path + '.part', path)

class RemoteZip:
    """Central directory of a remote zip (zip64 aware); read(name) fetches one member."""
    def __init__(self, url, cache):
        self.url = url
        if os.path.exists(cache): self.items = json.load(open(cache)); return
        n = int(urllib.request.urlopen(urllib.request.Request(url, headers=UA, method='HEAD'), timeout=60).headers['Content-Length'])
        tail = get(url, n - 200000, n - 1); i = tail.rfind(b'PK\x05\x06'); cnt, size, off = struct.unpack('<HII', tail[i + 10:i + 20])
        j = tail.rfind(b'PK\x06\x06')
        if j >= 0: size, off = struct.unpack('<QQ', tail[j + 40:j + 56])
        cd = b''.join(get(url, a, min(off + size, a + (1 << 23)) - 1) for a in range(off, off + size, 1 << 23)); p = 0; self.items = {}
        while p + 46 <= len(cd) and cd[p:p + 4] == b'PK\x01\x02':
            m, cs, us, nl, xl, cl, lo = struct.unpack('<H', cd[p + 10:p + 12])[0], *struct.unpack('<II', cd[p + 20:p + 28]), *struct.unpack('<HHH', cd[p + 28:p + 34]), struct.unpack('<I', cd[p + 42:p + 46])[0]
            name = cd[p + 46:p + 46 + nl].decode('utf8', 'replace'); x = cd[p + 46 + nl:p + 46 + nl + xl]; q = 0
            while q + 4 <= len(x):
                t, s = struct.unpack('<HH', x[q:q + 4]); v = x[q + 4:q + 4 + s]; q += 4 + s
                if t == 1:
                    k = 0
                    if us == 0xffffffff: us = struct.unpack('<Q', v[k:k + 8])[0]; k += 8
                    if cs == 0xffffffff: cs = struct.unpack('<Q', v[k:k + 8])[0]; k += 8
                    if lo == 0xffffffff: lo = struct.unpack('<Q', v[k:k + 8])[0]
            self.items[name] = [lo, cs, us, m]; p += 46 + nl + xl + cl
        json.dump(self.items, open(cache, 'w'))
    def read(self, name):
        lo, cs, us, m = self.items[name]; z = lo + cs + 30 + 1024; q = 1 << 19; d = get(self.url, lo, z) if cs < q * 2 else b''.join(ThreadPoolExecutor(12).map(lambda a: get(self.url, a, min(z, a + q) - 1, 20), range(lo, z, q))); nl, xl = struct.unpack('<HH', d[26:30]); a = 30 + nl + xl
        if len(d) < a + cs: d = get(self.url, lo, lo + a + cs)
        raw = d[a:a + cs]; return raw if m == 0 else bz2.decompress(raw) if m == 12 else zlib.decompress(raw, -15)

def safe(base, name):
    p = os.path.abspath(os.path.join(base, name))
    if not p.startswith(os.path.abspath(base) + os.sep): raise ValueError('path leaves the folder: ' + name)
    os.makedirs(os.path.dirname(p), exist_ok=True); return p

def groove():
    d = os.path.join(DL, 'chart-groove'); z = zipfile.ZipFile(io.BytesIO(get('https://storage.googleapis.com/magentadata/datasets/groove/groove-v1.0.0-midionly.zip')))
    for n in z.namelist():
        if n.endswith(('.mid', '.midi', '.csv', '.md', '.txt', 'LICENSE', '.wav')): open(safe(d, n), 'wb').write(z.read(n))
    print('groove', len(z.namelist()))

def egmd(limit_mb=1500):
    d = os.path.join(DL, 'chart-egmd'); z = RemoteZip('https://storage.googleapis.com/magentadata/datasets/e-gmd/v1.0.0/e-gmd-v1.0.0.zip', os.path.join(d, 'index.json'))
    cs = [n for n in z.items if n.endswith('.csv')][0]; rows = list(csv.DictReader(io.StringIO(z.read(cs).decode()))); open(os.path.join(d, 'e-gmd.csv'), 'wb').write(z.read(cs)); base = cs.rsplit('/', 1)[0] + '/'
    kits = {}
    for r in rows: kits.setdefault(r['kit_name'], []).append(r)
    print(len(rows), 'files', len(kits), 'kits'); rnd = random.Random(5); pick = []; total = 0; have = set()
    per = limit_mb * 1e6 / len(kits)
    for k, l in sorted(kits.items()):
        rnd.shuffle(l); s = 0
        for r in l:
            n = base + r['audio_filename']; it = z.items.get(n)
            if not it or it[1] > 14e6 or float(r['duration']) < 6 or (r['beat_type'] == 'fill' and rnd.random() < .5) or (r['id'] in have and rnd.random() < .7): continue
            if s + it[1] > per: 
                if s > per * .85: break
                continue
            s += it[1]; have.add(r['id']); pick.append((r, n))
        total += s
    json.dump([r for r, _ in pick], open(os.path.join(d, 'picked.json'), 'w')); print(len(pick), 'picked', total / 1e6, 'MB'); done = [0]
    def one(x):
        r, n = x; p = safe(d, r['audio_filename']); m = safe(d, r['midi_filename'])
        if not os.path.exists(m): open(m, 'wb').write(z.read(base + r['midi_filename']))
        if not os.path.exists(p): t = p + '.part'; open(t, 'wb').write(z.read(n)); os.replace(t, p)
        done[0] += 1
        if done[0] % 50 == 0: print(done[0], flush=True)
    list(ThreadPoolExecutor(8).map(one, pick)); print('egmd done')

GENRES = {'Hip-Hop': 330, 'Electronic': 260, 'Rock': 130, 'Pop': 70, 'Soul-RnB': 40, 'Instrumental': 60, 'Experimental': 20, 'International': 40, 'Folk': 40, 'Jazz': 40, 'Classical': 20, 'Blues': 20, 'Country': 10}
def fma():
    """Real music under CC BY / CC0 / public domain only, chosen by the licence column of the FMA metadata, 30 s each."""
    d = os.path.join(DL, 'chart-fma'); csv.field_size_limit(1 << 30); m = RemoteZip('https://os.unil.cloud.switch.ch/fma/fma_metadata.zip', os.path.join(d, 'meta-index.json'))
    for f in ('raw_tracks.csv', 'tracks.csv'):
        p = os.path.join(d, f)
        if not os.path.exists(p): put(p, m.read('fma_metadata/' + f)); print(f, flush=True)
    top = {}
    with open(os.path.join(d, 'tracks.csv'), encoding='utf8') as h:
        r = csv.reader(h); a, b = next(r), next(r); gi = [i for i, (x, y) in enumerate(zip(a, b)) if (x, y) == ('track', 'genre_top')][0]; next(r)
        for row in r: top[row[0]] = row[gi]
    ok = []
    with open(os.path.join(d, 'raw_tracks.csv'), encoding='utf8') as h:
        for row in csv.DictReader(h):
            u = (row.get('license_url') or '').lower(); 
            if not re.search(r'creativecommons\.org/(licenses/by/\d|publicdomain/(zero|mark))', u): continue
            g = top.get(row['track_id']) or ''
            if not g:
                t = row.get('track_genres') or ''; g = next((k for k in GENRES if k.split('-')[0].lower() in t.lower()), '')
            if g in GENRES: ok.append(dict(id=row['track_id'], genre=g, licence=row['license_title'], licence_url=row['license_url'], artist=row['artist_name'], title=row['track_title'], url=row['track_url']))
    by = {}
    for x in ok: by.setdefault(x['genre'], []).append(x)
    print({k: len(v) for k, v in by.items()}); rnd = random.Random(11); pick = []
    for g, l in by.items():
        rnd.shuffle(l); c = {}; s = []
        for x in l:   # no artist may dominate
            if c.get(x['artist'], 0) >= 4: continue
            c[x['artist']] = c.get(x['artist'], 0) + 1; s.append(x)
            if len(s) >= GENRES[g]: break
        pick += s
    z = RemoteZip('https://os.unil.cloud.switch.ch/fma/fma_large.zip', os.path.join(d, 'audio-index.json')); rnd.shuffle(pick); print(len(pick), 'picked', flush=True); got = []
    def one(x):
        n = f"fma_large/{int(x['id']):06d}"[:13] + f"/{int(x['id']):06d}.mp3"; p = safe(d, f"audio/{x['id']}.mp3")
        try:
            if n not in z.items or z.items[n][1] < 100000: return
            if not os.path.exists(p): put(p, z.read(n))
            got.append(x)
            if len(got) % 50 == 0: print(len(got), flush=True)
        except Exception as e: print(x['id'], e, flush=True)
    list(ThreadPoolExecutor(24).map(one, pick)); json.dump(sorted(got, key=lambda x: int(x['id'])), open(os.path.join(d, 'picked.json'), 'w'), indent=0); print('fma done', len(got))

def head_tar(url, sub, mb, keep):
    """First `mb` megabytes of a .tar.gz, unpacked on the fly."""
    d = os.path.join(DL, sub); n = 0; left = [int(mb * 1e6)]
    class R:   # reconnects where it stopped when the server drops the line
        def __init__(s): s.at = 0; s.r = None; s.fails = 0
        def read(s, k):
            k = min(k, left[0])
            if k <= 0: return b''
            while True:
                try:
                    if s.r is None: s.r = urllib.request.urlopen(urllib.request.Request(url, headers={**UA, 'Range': f'bytes={s.at}-{int(mb * 1e6) - 1}'}), timeout=60)
                    b = s.r.read(k)
                    if b: s.at += len(b); left[0] -= len(b); s.fails = 0; return b
                    raise IOError('empty read')
                except Exception as e:
                    s.r = None; s.fails += 1
                    if s.fails > 20: raise
                    time.sleep(min(20, 2 * s.fails))
    try:
        with tarfile.open(fileobj=R(), mode='r|gz') as t:
            for m in t:
                if not m.isfile() or not keep(m.name): continue
                b = t.extractfile(m).read(); open(safe(d, m.name), 'wb').write(b); n += 1
                if n % 100 == 0: print(n, m.name, round(left[0] / 1e6), 'MB left', flush=True)
    except Exception as e: print('stopped:', type(e).__name__, e)
    print(sub, n, 'files')
def slakh(): head_tar('https://zenodo.org/api/records/4599666/files/slakh2100_flac_redux.tar.gz/content', 'chart-slakh', 1700, lambda n: n.endswith(('.flac', '.mid', '.yaml')) and '/._' not in n)
def speech(): head_tar('https://www.openslr.org/resources/60/dev-clean.tar.gz', 'chart-speech', 450, lambda n: n.endswith('.wav'))
def demucs():
    d = os.path.join(DL, 'chart-demucs'); os.makedirs(d, exist_ok=True); save('https://dl.fbaipublicfiles.com/demucs/hybrid_transformer/955717e8-8726e21a.th', os.path.join(d, '955717e8-8726e21a.th')); print('demucs done')
def oneshots():
    d = os.path.join(DL, 'chart-oneshots')
    for f in ('README.md', 'licenses.txt', 'one_shot_percussive_sounds.zip'):
        p = safe(d, f)
        if not os.path.exists(p): save(f'https://zenodo.org/api/records/3665275/files/{f}/content', p)
    z = zipfile.ZipFile(os.path.join(d, 'one_shot_percussive_sounds.zip'))
    for n in z.namelist():
        if n.endswith(('.mid', '.midi', '.csv', '.md', '.txt', 'LICENSE', '.wav')): open(safe(d, n), 'wb').write(z.read(n))
    print('oneshots', len(z.namelist()))
if __name__ == '__main__':
    for a in sys.argv[1:]: globals()[a]()
