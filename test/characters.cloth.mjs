// How the cloth moves, without a GPU: half a minute at 60 a second (TO=<beat> for longer).  SRC=<other src> node test/characters.cloth.mjs [villain ...]
// swing: how far the free ends travel against their rest place; shake: share of frames in which an end turns back on itself within one frame, moving more than half a millimetre; leg: how deep coat points sink into the leg bones' .09 m, and how often.
const { makeBand, play, JI } = await import('./characters.lab.mjs'); const who = process.argv.slice(2), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
for (const v of who.length ? who : ['vane', 'gorehorn', 'static', 'stitch', 'hollow', 'boiler', 'vesper']) {
  const band = await makeBand({ villain: v }), B = band.performers.lead.fig.body, P = B.p, LEG = ['L', 'R'].flatMap(s => [[JI['thigh' + s], JI['shin' + s]], [JI['shin' + s], JI['foot' + s]]]), last = new Map(); let swing = 0, n = 0, shake = 0, deep = 0, hits = 0, tests = 0;
  play(band, { from: 8, to: +(process.env.TO || 38), each: () => { for (const c of B.chains) {
    const k = c.x.length - 1, x = c.x[k].slice(), o = last.get(c), d = o && sub(x, o.x); swing += len(sub(x, c.rest[k])); n++; if (o?.d && dot(d, o.d) < 0 && len(d) > 5e-4 && len(o.d) > 5e-4) shake++; last.set(c, { x, d });
    if (c.o.legs) for (let i = 1; i <= k; i++) for (const [a, b] of LEG) { const e = sub(P[b], P[a]), t = Math.max(0, Math.min(1, dot(sub(c.x[i], P[a]), e) / dot(e, e))), r = .09 - len(sub(c.x[i], [P[a][0] + e[0] * t, P[a][1] + e[1] * t, P[a][2] + e[2] * t])); tests++; if (r > 0) { hits++; deep = Math.max(deep, r); } }
  } } });
  console.log(v.padEnd(9), 'chains', B.chains.length, 'swing', (swing / n * 1000).toFixed(1), 'mm  shake', (shake / n * 100).toFixed(2), '%  leg', (hits / (tests || 1) * 100).toFixed(2), '% deepest', (deep * 1000).toFixed(0), 'mm');
}
