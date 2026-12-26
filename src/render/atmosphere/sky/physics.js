// Earth's atmosphere on the CPU. Distances in km, coefficients per km, linear sRGB. No three imports: runs in Node.
// The two tables built here are uploaded for the GPU, so shader and CPU always agree on the light.
// Red is taken near 620 nm, the sRGB primary, not the usual 680: ozone then keeps twilight blue instead of magenta.
export const ATM = {
  ground: 6360, top: 6460,
  rayleigh: [6.3e-3, 13.558e-3, 33.1e-3], rayleighH: 8,
  mieScatter: 3.996e-3, mieExtinct: 8.396e-3, mieH: 1.2, mieG: .8,
  ozone: [1.32e-3, 1.881e-3, .085e-3], ozoneMid: 25, ozoneHalf: 15,
  albedo: .22,
};
export const T_W = 256, T_H = 64, MS_N = 32;
const { ground: Rg, top: Rt } = ATM, H = Math.sqrt(Rt * Rt - Rg * Rg);

/** Distance along a ray from radius r with zenith cosine mu to a sphere of radius R, or -1. */
export function raySphere(r, mu, R) { const d = r * r * (mu * mu - 1) + R * R; if (d < 0) return -1; const s = Math.sqrt(d), a = -r * mu - s, b = -r * mu + s; return a > 1e-6 ? a : b > 0 ? b : -1; }
const densities = (h, o) => { o[0] = Math.exp(-h / ATM.rayleighH); o[1] = Math.exp(-h / ATM.mieH); o[2] = Math.max(0, 1 - Math.abs(h - ATM.ozoneMid) / ATM.ozoneHalf); return o; };
const _d = [0, 0, 0];

function opticalDepth(r, mu, steps) {
  const len = raySphere(r, mu, Rt), o = [0, 0, 0]; if (len <= 0) return o;
  for (let i = 0; i < steps; i++) { const a = i / steps, b = (i + 1) / steps, t0 = len * a * a, t1 = len * b * b, t = (t0 + t1) / 2, dt = t1 - t0; densities(Math.sqrt(r * r + t * t + 2 * r * mu * t) - Rg, _d); for (let c = 0; c < 3; c++) o[c] += (ATM.rayleigh[c] * _d[0] + ATM.mieExtinct * _d[1] + ATM.ozone[c] * _d[2]) * dt; }
  return o;
}

let tTable = null, msTable = null;
/** RGBA float table over (zenith cosine, altitude) in Bruneton's mapping. */
export function transmittanceTable() {
  if (tTable) return tTable; tTable = new Float32Array(T_W * T_H * 4);
  for (let y = 0, k = 0; y < T_H; y++) for (let x = 0; x < T_W; x++, k += 4) {
    const rho = H * (y / (T_H - 1)), r = Math.sqrt(rho * rho + Rg * Rg), dMin = Rt - r, dMax = rho + H, d = dMin + (x / (T_W - 1)) * (dMax - dMin);
    const mu = d === 0 ? 1 : Math.max(-1, Math.min(1, (H * H - rho * rho - d * d) / (2 * r * d))), o = opticalDepth(Math.max(r, Rg + 1e-4), mu, 48);
    for (let c = 0; c < 3; c++) tTable[k + c] = Math.exp(-o[c]); tTable[k + 3] = 1;
  }
  return tTable;
}
function lookup(tab, w, h, u, v, out) {
  const x = Math.max(0, Math.min(1, u)) * (w - 1), y = Math.max(0, Math.min(1, v)) * (h - 1), i = Math.min(w - 2, x | 0), j = Math.min(h - 2, y | 0), fx = x - i, fy = y - j, a = (j * w + i) * 4, b = a + w * 4;
  for (let c = 0; c < 3; c++) out[c] = (tab[a + c] * (1 - fx) + tab[a + 4 + c] * fx) * (1 - fy) + (tab[b + c] * (1 - fx) + tab[b + 4 + c] * fx) * fy; return out;
}
/** Fraction of a light outside the atmosphere that reaches altitude h (km) with zenith cosine mu. Fades over half a degree at the horizon. */
export function transmittance(h, mu, out = [0, 0, 0]) {
  const r = Rg + Math.max(0, h), rho = Math.sqrt(Math.max(0, r * r - Rg * Rg)), d = Math.max(0, -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + Rt * Rt)));
  lookup(transmittanceTable(), T_W, T_H, (d - (Rt - r)) / (rho + H - (Rt - r)), rho / H, out);
  const dip = -Math.sqrt(Math.max(0, 1 - (Rg / r) ** 2)), x = Math.max(0, Math.min(1, (mu - dip + .0047) / .0094)), f = x * x * (3 - 2 * x);
  out[0] *= f; out[1] *= f; out[2] *= f; return out;
}

/** Hillaire 2020 multiple scattering: light bounced twice or more, per unit sun, over (sun zenith cosine, altitude). */
export function multiScatterTable() {
  if (msTable) return msTable; msTable = new Float32Array(MS_N * MS_N * 4);
  const DIRS = 24, STEPS = 12, T = [0, 0, 0], golden = Math.PI * (3 - Math.sqrt(5)), dirs = Array.from({ length: DIRS }, (_, i) => { const y = 1 - 2 * (i + .5) / DIRS, s = Math.sqrt(1 - y * y); return [Math.cos(i * golden) * s, y, Math.sin(i * golden) * s]; });
  for (let j = 0, k = 0; j < MS_N; j++) for (let i = 0; i < MS_N; i++, k += 4) {
    const muS = i / (MS_N - 1) * 2 - 1, r = Rg + .01 + (j / (MS_N - 1)) * (Rt - Rg - .02), sx = Math.sqrt(1 - muS * muS), L2 = [0, 0, 0], F = [0, 0, 0];
    for (const [dx, dy] of dirs) {
      const tG = raySphere(r, dy, Rg), hit = dy < 0 && tG > 0, len = hit ? tG : raySphere(r, dy, Rt), tr = [1, 1, 1];
      for (let s = 0; s < STEPS; s++) {
        const a = s / STEPS, b = (s + 1) / STEPS, t = len * ((a * a + b * b) / 2), dt = len * (b * b - a * a), py = r + dy * t, px = dx * t, pr = Math.sqrt(r * r + t * t + 2 * r * dy * t), mu = (px * sx + py * muS) / pr;
        densities(pr - Rg, _d); transmittance(pr - Rg, mu, T);
        for (let c = 0; c < 3; c++) { const sc = ATM.rayleigh[c] * _d[0] + ATM.mieScatter * _d[1], ex = Math.max(1e-9, ATM.rayleigh[c] * _d[0] + ATM.mieExtinct * _d[1] + ATM.ozone[c] * _d[2]), st = Math.exp(-ex * dt), w = tr[c] * (1 - st) / ex; L2[c] += w * sc * T[c] / (4 * Math.PI) / DIRS; F[c] += w * sc / DIRS; tr[c] *= st; }
      }
      if (hit) { const py = r + dy * len, px = dx * len, mu = (px * sx + py * muS) / Rg; transmittance(0, mu, T); for (let c = 0; c < 3; c++) L2[c] += tr[c] * T[c] * Math.max(0, mu) * ATM.albedo / Math.PI / DIRS; }
    }
    for (let c = 0; c < 3; c++) msTable[k + c] = L2[c] / (1 - Math.min(.99, F[c])); msTable[k + 3] = 1;
  }
  return msTable;
}
const _t = [0, 0, 0], _m = [0, 0, 0];
const phaseR = c => 3 / (16 * Math.PI) * (1 + c * c), phaseM = (c, g = ATM.mieG) => 3 / (8 * Math.PI) * (1 - g * g) * (1 + c * c) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * c, 1.5));

/** Radiance of a cloudless sky toward unit `dir` from sea level, for a light of irradiance 1 above the atmosphere. Adds into out. */
export function skyRadiance(dir, light, scale, out, steps = 14) {
  const r = Rg + .05, mu = Math.max(.005, dir[1]), len = raySphere(r, mu, Rt), nu = dir[0] * light[0] + dir[1] * light[1] + dir[2] * light[2], pR = phaseR(nu), pM = phaseM(nu), tr = [1, 1, 1]; multiScatterTable();
  for (let s = 0; s < steps; s++) {
    const a = s / steps, b = (s + 1) / steps, t = len * ((a * a + b * b) / 2), dt = len * (b * b - a * a), pr = Math.sqrt(r * r + t * t + 2 * r * mu * t), h = pr - Rg, muS = (light[0] * dir[0] * t + light[1] * (r + mu * t) + light[2] * dir[2] * t) / pr;
    densities(h, _d); transmittance(h, muS, _t); lookup(msTable, MS_N, MS_N, muS * .5 + .5, h / (Rt - Rg), _m);
    for (let c = 0; c < 3; c++) { const R = ATM.rayleigh[c] * _d[0], M = ATM.mieScatter * _d[1], ex = R + ATM.mieExtinct * _d[1] + ATM.ozone[c] * _d[2], st = Math.exp(-ex * dt); out[c] += scale * tr[c] * ((R * pR + M * pM) * _t[c] + (R + M) * _m[c]) * (1 - st) / Math.max(1e-9, ex); tr[c] *= st; }
  }
  return out;
}
const RING = []; for (const [el, w] of [[.12, .12], [.38, .33], [.72, .38], [1.2, .17]]) for (let a = 0; a < 6; a++) { const p = (a + .5 * (RING.length / 6 & 1)) * Math.PI / 3; RING.push([Math.cos(el) * Math.cos(p), Math.sin(el), Math.cos(el) * Math.sin(p), w / 6]); }
/** {ambient: sky irradiance / PI on level ground, horizon: mean radiance low in the sky} for one light. Adds into out. */
export function skyAmbient(light, scale, out) {
  const L = [0, 0, 0];
  for (const d of RING) { L[0] = L[1] = L[2] = 0; skyRadiance(d, light, scale, L, 9); for (let c = 0; c < 3; c++) { out.ambient[c] += L[c] * d[3]; if (d[1] < .2) out.horizon[c] += L[c] / 6; } }
  return out;
}
export const luminance = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
