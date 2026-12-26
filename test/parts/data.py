"""Training material as 24 kHz mono int16 with note lists. Items: (pcm, notes [t, d, midi, flag], info). Downloads are only parsed,
nothing in them is run. flag: 0 plain, 1 slurred (hammer-on, pull-off, slide), 2 palm-muted, 3 dead (struck, no pitch), 4 soft start, 5 technique unknown"""
import glob, io, json, os, re, struct, tarfile, zlib
import numpy as np
from scipy.signal import resample_poly
SR = 24000
FLAG = {'': 0, 'h': 1, 's': 1, 'm': 2, 'x': 3, 'p': 4, 'z': 0, 'b': 0}

def pcm(x, sr):
    if x.ndim > 1: x = x.mean(1)
    x = x.astype(np.float32)
    if sr != SR:
        from math import gcd; g = gcd(sr, SR); x = resample_poly(x, SR // g, sr // g)
    p = np.abs(x).max() + 1e-9; return (x / p * 30000).astype(np.int16)

def read_wav(b):
    """any PCM or float wav, by hand: wave cannot read 24 bit float headers"""
    assert b[:4] == b'RIFF'; p, fmt, data = 12, None, None
    while p + 8 <= len(b):
        k, n = b[p:p + 4], struct.unpack('<I', b[p + 4:p + 8])[0]
        if k == b'fmt ': fmt = struct.unpack('<HHIIHH', b[p + 8:p + 24]); sub = struct.unpack('<H', b[p + 32:p + 34])[0] if fmt[0] == 0xFFFE else fmt[0]
        if k == b'data': data = b[p + 8:p + 8 + n]
        p += 8 + n + (n & 1)
    _, ch, sr, _, _, bits = fmt
    if sub == 3: x = np.frombuffer(data[:len(data) // 4 * 4], np.float32)
    elif bits == 16: x = np.frombuffer(data[:len(data) // 2 * 2], np.int16) / 32768
    elif bits == 24: a = np.frombuffer(data[:len(data) // 3 * 3], np.uint8).reshape(-1, 3); x = ((a[:, 0].astype(np.int32) << 8 | a[:, 1].astype(np.int32) << 16 | a[:, 2].astype(np.int32) << 24) >> 8) / 8388608
    else: x = np.frombuffer(data, np.int32) / 2147483648
    x = np.nan_to_num(x.astype(np.float32)); return x[:len(x) // ch * ch].reshape(-1, ch), sr

def midi_notes(b):
    """[(t, d, pitch, channel, program, track)] of a standard MIDI file, tempo map applied"""
    assert b[:4] == b'MThd'; _, nt, div = struct.unpack('>HHH', b[8:14]); p, ev = 14, []
    for tr in range(nt):
        n = struct.unpack('>I', b[p + 4:p + 8])[0]; q, end, tick, st = p + 8, p + 8 + n, 0, 0
        def var(q):
            v = 0
            while True:
                c = b[q]; q += 1; v = v << 7 | c & 127
                if c < 128: return v, q
        while q < end:
            d, q = var(q); tick += d; s = b[q]
            if s & 128: st = s; q += 1
            else: s = st
            if s == 255: k = b[q]; n2, q = var(q + 1); (ev.append((tick, 0, 'tempo', int.from_bytes(b[q:q + n2], 'big'), 0, 0, tr)) if k == 81 else None); q += n2
            elif s in (240, 247): n2, q = var(q); q += n2
            else:
                h = s >> 4
                if h in (8, 9): ev.append((tick, 1, 'on' if h == 9 and b[q + 1] else 'off', b[q], b[q + 1], s & 15, tr)); q += 2
                elif h == 12: ev.append((tick, 0, 'prog', b[q], 0, s & 15, tr)); q += 1
                elif h == 13: q += 1
                else: q += 2
        p = end
    ev.sort(key=lambda e: (e[0], e[1], e[2] == 'on')); t = last = 0; us = 500000; op, pr, out = {}, {}, []
    for tick, _, k, a, v, ch, tr in ev:
        t += (tick - last) * us / 1e6 / div; last = tick
        if k == 'tempo': us = a
        elif k == 'prog': pr[ch] = a
        else:
            o = op.pop((tr, ch, a), None)
            if o: out.append((o, t - o, a, ch, pr.get(ch, 0), tr))
            if k == 'on': op[(tr, ch, a)] = max(t, 1e-6)
    return sorted(out)

def synth(root):
    for f in sorted(glob.glob(root + '/*.json')):
        m = json.load(open(f)); x = np.fromfile(f[:-5] + '.raw', np.int16); n = np.array([[t, d, p, FLAG[k]] for t, d, p, k in m['notes']], np.float32).reshape(-1, 4)
        yield x, n, dict(set='synth', kind=m['kind'], bleed=m['bleed'], bass=m['bass'], track=None, test=False)

def jams(f):
    n = []
    for a in json.load(open(f, encoding='utf8'))['annotations']:
        if a['namespace'] == 'note_midi':
            d = a['data']; rows = d if isinstance(d, list) else [dict(time=t, duration=u, value=v) for t, u, v in zip(d['time'], d['duration'], d['value'])]; n += [[r['time'], r['duration'], round(r['value']), 5] for r in rows]
    return np.array(sorted(n), np.float32).reshape(-1, 4)

def guitarset(root):
    """six players; the sixth is never trained on"""
    for f in sorted(glob.glob(root + '/mix/*.wav')):
        k = re.sub(r'_mix$', '', os.path.basename(f)[:-4]); j = f'{root}/jams/{k}.jams'
        if not os.path.exists(j): continue
        x, sr = read_wav(open(f, 'rb').read()); yield pcm(x, sr), jams(j), dict(set='guitarset', kind='pickup', bleed=None, bass=False, track=None, test=k.startswith('05'), name=k)

def slakh(root):
    f = root + '/babyslakh_16k.tar.gz'
    if not os.path.exists(f): return
    # the archive is cut off after the first part of the download: unpack what is there
    d, out, raw = zlib.decompressobj(31), [], open(f, 'rb')
    while c := raw.read(1 << 22):
        try: out.append(d.decompress(c))
        except zlib.error: break
    t, files = tarfile.open(fileobj=io.BytesIO(b''.join(out)), mode='r:'), {}
    try:
        for m in t:
            if m.isfile() and re.search(r'/(stems/S\d+\.wav|MIDI/S\d+\.mid|metadata\.yaml)$', m.name): b = t.extractfile(m).read(); files.setdefault(re.search(r'Track\d+', m.name)[0], {})[m.name.split('/', 2)[-1]] = b if len(b) == m.size else None
    except (tarfile.ReadError, EOFError): pass
    for tr, fs in sorted(files.items()):
        if not fs.get('metadata.yaml'): continue
        meta, cur = {}, None
        for l in fs['metadata.yaml'].decode().split('\n'):
            m = re.match(r'  (S\d+):', l); cur = m[1] if m else cur; m = re.match(r'    (inst_class|is_drum|midi_program_name|integrated_loudness|plugin_name): (.*)', l)
            if m and cur: meta.setdefault(cur, {})[m[1]] = m[2].strip()
        for s, m in meta.items():
            w, mid = fs.get(f'stems/{s}.wav'), fs.get(f'MIDI/{s}.mid')
            if not w or not mid: continue
            x, sr = read_wav(w); drum = m['is_drum'] == 'true'; n = np.array([[a, b, c, 5] for a, b, c, *_ in midi_notes(mid)] if not drum else [], np.float32).reshape(-1, 4); y = resample_poly(x[:, 0], 3, 2); y = (np.clip(y, -1, 1) * 32000).astype(np.int16)
            yield y, n, dict(set='slakh', kind=m['inst_class'], bleed='drums' if drum else None, bass=m['inst_class'] == 'Bass', track=tr, test=False, name=s, prog=m.get('midi_program_name'))

def gtechs(root):
    """an electric guitar straight into the desk and through an amplifier; pieces 11 and 12 are only ever test material"""
    mids = {os.path.splitext(os.path.basename(f))[0].lower(): f for f in glob.glob(root + '/**/*.mid*', recursive=True)}
    for f in sorted(glob.glob(root + '/**/*.wav', recursive=True)):
        k = os.path.splitext(os.path.basename(f))[0].lower(); m = mids.get(k) or next((v for q, v in mids.items() if re.sub(r'^midi_|_midi$', '', q) == re.sub(r'^(directinput|micamp|di)_|_(directinput|micamp|di)$', '', k)), None)
        if not m: continue
        x, sr = read_wav(open(f, 'rb').read()); n = np.array([[t, d, p, 5] for t, d, p, *_ in midi_notes(open(m, 'rb').read())], np.float32).reshape(-1, 4)
        if len(n) > 3: yield pcm(x, sr), n, dict(set='gtechs', kind='direct', bleed=None, bass=False, track=None, test=k[-2:] in ('11', '12'), name=k)
