"""Pick and download Open Images V7 pictures with one to three people in them (pictures CC BY 2.0, boxes CC BY 4.0). Writes picks.json with author + licence per picture."""
import csv, collections, json, os, sys, urllib.request, concurrent.futures as cf, random, time
D, OUT, N = sys.argv[1], sys.argv[2], int(sys.argv[3]); os.makedirs(OUT, exist_ok=True)
cl = {r[0]: r[1] for r in csv.reader(open(f'{D}/class-descriptions-boxable.csv', encoding='utf8'))}
P = {k for k, v in cl.items() if v in ('Person', 'Man', 'Woman', 'Boy', 'Girl')}; DR = {k for k, v in cl.items() if v == 'Drum'}
MU = {k for k, v in cl.items() if v in ('Guitar', 'Violin', 'Tennis racket', 'Baseball bat', 'Microphone', 'Chair', 'Stool', 'Dumbbell', 'Paddle', 'Racket')}
rows = []
for s in ('validation', 'test'):
    per = collections.defaultdict(dict); tags = collections.defaultdict(set)
    for r in csv.reader(open(f'{D}/{s}-annotations-bbox.csv')):
        if r[2] in P: per[r[0]][tuple(map(float, r[4:8]))] = (r[8], r[9], r[10], r[11])
        elif r[2] in DR: tags[r[0]].add('drum')
        elif r[2] in MU: tags[r[0]].add('mu')
    lic = {r['ImageID']: r for r in csv.DictReader(open(f'{D}/{s}-images-with-rotation.csv', encoding='utf8'))}
    for i, b in per.items():
        big = [(k, f) for k, f in b.items() if k[3] - k[2] > .45 and f[2] == '0' and f[3] == '0']
        if not big or len(big) > 3 or 'by/2.0' not in lic[i]['License']: continue
        full = sum(f[1] == '0' for k, f in big); pr = 3 * ('drum' in tags[i]) + ('mu' in tags[i]) + 1.2 * (full > 0) + .3 * (len(big) == 1)
        rows.append((pr + random.Random(i).random() * .5, s, i, [list(k) for k, f in big], lic[i]['Author'], lic[i]['License'], lic[i]['OriginalURL']))
rows.sort(key=lambda r: -r[0]); rows = rows[:N]; print('picked', len(rows), flush=True)
json.dump([dict(split=r[1], id=r[2], boxes=r[3], author=r[4], license=r[5], url=r[6]) for r in rows], open(f'{D}/picks.json', 'w'))
def get(r):
    f = f'{OUT}/{r[2]}.jpg'
    if os.path.exists(f): return 0
    for k in range(4):
        try: b = urllib.request.urlopen(f'https://open-images-dataset.s3.amazonaws.com/{r[1]}/{r[2]}.jpg', timeout=60).read(); open(f + '.tmp', 'wb').write(b); os.replace(f + '.tmp', f); return len(b)
        except Exception as e: time.sleep(1 + k)
    return 0
t = time.time(); tot = 0
with cf.ThreadPoolExecutor(24) as ex:
    for n, b in enumerate(ex.map(get, rows)):
        tot += b
        if n % 100 == 0: print(n, round(tot / 1e6), 'MB', round(tot / 1e6 / (time.time() - t), 2), 'MB/s', flush=True)
print('done', flush=True)
