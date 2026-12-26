// Cheap levels of detail: vertices sharing a cell, a facing and a surface collapse onto one of them, so a coarser level is only
// another index buffer over the same vertices.
/** The vertex nearest the middle of its cluster stands in for all of it, so outlines neither swell nor jump when the level changes. surface: keep materials and parts apart (d.part: one number per mesh). */
export function clusterIndex(d, cell, surface = true) {
  const n = d.pos.length / 3, map = new Uint32Array(n), P = d.pos, N = d.nrm, bits = Math.ceil(Math.log2(n * 1.6 + 16)), size = 1 << bits, wrap = size - 1, keys = new Float64Array(size).fill(-1), vals = new Uint32Array(size), k = 1 / cell, part = d.part, sum = new Float64Array(n * 4), rep = new Uint32Array(n), far = new Float32Array(n).fill(1e9); let c = 0;
  for (let i = 0; i < n; i++) {
    const q = i * 3, x = Math.floor(P[q] * k) + 512, y = Math.floor(P[q + 1] * k) + 512, z = Math.floor(P[q + 2] * k) + 512, o = (N[q] > 0 ? 1 : 0) | (N[q + 1] > 0 ? 2 : 0) | (N[q + 2] > 0 ? 4 : 0), m = !surface ? 0 : part ? part[i] * 5 + (d.col[i * 4] >> 6) & 255 : (d.mt[i * 4] >> 3) * 31 + (d.mt[i * 4 + 1] >> 5) * 7 + d.mt[i * 4 + 2] * 3 + d.fx[i * 4 + 2] + (d.col[i * 4] >> 5) & 255;
    const key = ((x * 2048 + y) * 2048 + z) * 2048 + (m << 3 | o); let g = (Math.imul(x * 73856093 ^ y * 19349663 ^ z * 83492791 ^ (m << 3 | o) * 2654435, 0x9E3779B1) >>> 32 - bits) & wrap; while (keys[g] !== key && keys[g] !== -1) g = g + 1 & wrap; if (keys[g] === -1) { keys[g] = key; vals[g] = c; rep[c++] = i; } const v = map[i] = vals[g], s = v * 4; sum[s] += P[q]; sum[s + 1] += P[q + 1]; sum[s + 2] += P[q + 2]; sum[s + 3]++;
  }
  for (let i = 0; i < n; i++) { const v = map[i], s = v * 4, c = 1 / sum[s + 3], q = i * 3, e = (P[q] - sum[s] * c) ** 2 + (P[q + 1] - sum[s + 1] * c) ** 2 + (P[q + 2] - sum[s + 2] * c) ** 2; if (e < far[v]) { far[v] = e; rep[v] = i; } }
  const I = d.idx, out = new Uint32Array(I.length); c = 0; for (let i = 0; i < I.length; i += 3) { const a = map[I[i]], b = map[I[i + 1]], e = map[I[i + 2]]; if (a !== b && b !== e && a !== e) { out[c] = rep[a]; out[c + 1] = rep[b]; out[c + 2] = rep[e]; c += 3; } }
  return out.slice(0, c);
}
/** Triangles in the order a vertex cache likes (Tipsify): the graphics card skins each vertex about once instead of again and again. Same triangles, same picture. */
export function cacheOrder(I, n, size = 16) {
  const T = I.length / 3, live = new Uint32Array(n + 1), at = new Uint32Array(n + 1); for (let i = 0; i < I.length; i++) live[I[i]]++; for (let v = 0; v < n; v++) at[v + 1] = at[v] + live[v];
  const adj = new Uint32Array(I.length), put = at.slice(); for (let i = 0; i < I.length; i++) adj[put[I[i]]++] = i / 3 | 0;
  const time = new Uint32Array(n), done = new Uint8Array(T), out = new Uint32Array(I.length), dead = new Uint32Array(I.length), near = new Uint32Array(1 << 12); let nd = 0; let s = size + 1, o = 0, cur = 0, f = n ? 0 : -1;
  while (f >= 0) {
    let nn = 0; for (let a = at[f]; a < at[f + 1]; a++) { const t = adj[a]; if (done[t]) continue; done[t] = 1; for (let k = 0; k < 3; k++) { const v = I[t * 3 + k]; out[o++] = v; dead[nd++] = v; if (nn < 4096) near[nn++] = v; live[v]--; if (s - time[v] > size) time[v] = s++; } }
    f = -1; let best = -1; for (let e = 0; e < nn; e++) { const v = near[e]; if (!live[v]) continue; const p = s - time[v] + 2 * live[v] <= size ? s - time[v] : 0; if (p > best) { best = p; f = v; } }
    while (f < 0 && nd) { const v = dead[--nd]; if (live[v] > 0) f = v; } while (f < 0 && cur < n) { if (live[cur] > 0) f = cur; else cur++; } if (f < 0) break;
  } return out;
}
