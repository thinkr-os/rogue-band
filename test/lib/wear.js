// "vane/body:surgeon,dye:moss;stitch;vane/head:own" → [{who, wear}], and the same as a look.wear map.
export const parseFigures = (s) => (s || '').split(';').filter(Boolean).map(f => { const [who, w = ''] = f.split('/'); return { who, wear: Object.fromEntries(w.split(',').filter(Boolean).map(p => p.split(':'))) }; });
export const parseWear = (s) => Object.fromEntries(parseFigures(s).map(f => [f.who, f.wear]));
