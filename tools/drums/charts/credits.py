"""python credits.py : names behind the CC BY material, from the lists the downloads and the packs left behind -> credits.txt"""
import json, os
from kits import OUT, DL
one = lambda s: ' '.join(str(s).split())
used = {m["track"] for k in ("fma", "fma2") if os.path.exists(os.path.join(OUT, f"pack-{k}.json")) for m in json.load(open(os.path.join(OUT, f"pack-{k}.json")))}; from prep import having
p = os.path.join(DL, 'chart-fma', 'picked.json'); L = [m for m in (json.load(open(p)) if os.path.exists(p) else having(os.path.join(DL, 'chart-fma'))) if m['id'] in used]
S = json.load(open(os.path.join(OUT, 'oneshots-used.json')))
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'credits.txt'), 'w', encoding='utf8', newline='\n') as f:
    f.write(f'Music clips from the Free Music Archive ({len(L)}): artist - title (licence)\n'); [f.write(f"{one(m['artist'])} - {one(m['title'])} ({one(m['licence_url'])})\n") for m in sorted(L, key=lambda m: one(m['artist']).lower())]
    by = {}; [by.setdefault((one(a), one(l)), []).append(one(n)) for _, a, n, l in S]
    f.write(f'\nOne-shot samples from Freesound ({len(S)}): author (licence): sounds\n'); [f.write(f"{a} ({l}): {', '.join(n)}\n") for (a, l), n in sorted(by.items(), key=lambda x: x[0][0].lower())]
print('ok')
