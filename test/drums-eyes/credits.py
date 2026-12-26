"""Lists every photo the training used with its author, for the CC BY 2.0 licence. python test/drums-eyes/credits.py <photos folder> [...]   -> test/drums-eyes/credits.txt"""
import sys, json, os
seen = {}
for f in sys.argv[1:]:
    for m in json.load(open(f + '/meta.json', encoding='utf8')):
        if not m.get('sim'): seen[m['id']] = m['author'] or 'unknown'
by = {}
for i, a in seen.items(): by.setdefault(a, []).append(i)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'credits.txt')
with open(out, 'w', encoding='utf8', newline='\n') as h:
    h.write(f'{len(seen)} photos by {len(by)} photographers taught the drum camera where joints are. None of them is part of the game.\nAll from Open Images V7 (https://storage.googleapis.com/openimages/web/index.html), CC BY 2.0 (https://creativecommons.org/licenses/by/2.0/). Changes: cropped, blurred, darkened, recompressed.\nAuthor: Open Images ids of the photos\n\n')
    for a in sorted(by, key=str.lower): h.write(f'{a}: {" ".join(sorted(by[a]))}\n')
print(len(seen), 'photos', len(by), 'authors', os.path.getsize(out) // 1024, 'KB')
