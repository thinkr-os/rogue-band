// Assembles the four inner loops of src/drums/chart/net.js as a tiny SIMD WebAssembly module (no toolchain needed) and prints it as base64.
//   node tools/drums/charts/wasm.mjs   → paste into KERNEL in net.js (tools/drums/charts/export.py does not touch it)
const leb = (n) => { const o = []; for (; ;) { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); if (!n) return o; } }, sleb = (n) => { const o = []; for (; ;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && b & 64)) { o.push(b); return o; } o.push(b | 128); } };
const vec = (l) => [...leb(l.length), ...l.flat()], str = (s) => [...leb(s.length), ...Buffer.from(s)], sec = (id, b) => [id, ...leb(b.length), ...b];
const I32 = 0x7f, V = 0x7b, get = (i) => [0x20, ...leb(i)], set = (i) => [0x21, ...leb(i)], tee = (i) => [0x22, ...leb(i)], c = (n) => [0x41, ...sleb(n)], add = [0x6a], sub = [0x6b], mul = [0x6c], shl = [0x74], simd = (n) => [0xfd, ...leb(n)];
const vload = (off = 0) => [...simd(0), 4 - 2, ...leb(off)], vstore = (off = 0) => [...simd(11), 2, ...leb(off)], splat = (off = 0) => [...simd(9), 2, ...leb(off)], fadd = simd(0xe4), fmul = simd(0xe6), fmax = simd(0xe9), zero = [...simd(12), ...Array(16).fill(0)];
const loopWhile = (cond, body) => [0x02, 0x40, 0x03, 0x40, ...cond, 0x45, 0x0d, 1, ...body, 0x0c, 0, 0x0b, 0x0b], inc = (i, by) => [...get(i), ...c(by), ...add, ...set(i)], lt = [0x48];
/** mma(in, rows, inStride, nIn, w, nOut, out, outStride): out[r][j] += sum_i in[r*inStride + i] * w. w is laid out in blocks of 16 (then 8, 4) outputs: [block][i][block size]. Strides in bytes. */
function mma() {
  const [IN, ROWS, IS, N, W, NO, OUT, OS, r, j, i, w, o, x, end] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], a = [15, 16, 17, 18], v = 19;
  const block = (k) => [ // k vectors of 4 outputs
    ...get(OUT), ...get(j), ...c(2), ...shl, ...add, ...set(o), ...a.slice(0, k).flatMap((q, n) => [...get(o), ...vload(n * 16), ...set(q)]), ...get(IN), ...set(x),
    ...loopWhile([...get(x), ...get(end), ...lt], [...get(x), ...splat(), ...set(v), ...a.slice(0, k).flatMap((q, n) => [...get(q), ...get(v), ...get(w), ...vload(n * 16), ...fmul, ...fadd, ...set(q)]), ...inc(w, k * 16), ...inc(x, 4)]),
    ...a.slice(0, k).flatMap((q, n) => [...get(o), ...get(q), ...vstore(n * 16)]), ...inc(j, k * 4)];
  return { params: 8, locals: [[7, I32], [5, V]], code: loopWhile([...get(r), ...get(ROWS), ...lt], [...get(W), ...set(w), ...c(0), ...set(j), ...get(IN), ...get(N), ...c(2), ...shl, ...add, ...set(end),
    ...loopWhile([...get(j), ...c(16), ...add, ...get(NO), 0x4c], block(4)), ...loopWhile([...get(j), ...c(8), ...add, ...get(NO), 0x4c], block(2)), ...loopWhile([...get(j), ...c(4), ...add, ...get(NO), 0x4c], block(1)), ...get(IN), ...get(IS), ...add, ...set(IN), ...get(OUT), ...get(OS), ...add, ...set(OUT), ...inc(r, 1)]) };
}
/** dw(in, stride, w, n, out, rows, rowStride): out[r][c] = relu(w5[c] + sum_k in[r + k*stride][c] * w[k][c]), 5 taps. w = [5 taps][n] then [n] bias. */
function dw() {
  const [IN, ST, W, N, OUT, ROWS, RS, r, i, p, w, nb] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], a = 12;
  return { params: 7, locals: [[5, I32], [1, V]], code: [...get(N), ...c(2), ...shl, ...set(nb), ...loopWhile([...get(r), ...get(ROWS), ...lt], [...c(0), ...set(i), ...loopWhile([...get(i), ...get(nb), ...lt], [...get(IN), ...get(i), ...add, ...set(p), ...get(W), ...get(i), ...add, ...set(w),
    ...get(w), ...get(nb), ...c(5), ...mul, ...add, ...vload(), ...set(a), ...[0, 1, 2, 3, 4].flatMap(k => [...get(a), ...get(p), ...vload(), ...get(w), ...vload(), ...fmul, ...fadd, ...set(a), ...(k < 4 ? [...get(p), ...get(ST), ...add, ...set(p), ...get(w), ...get(nb), ...add, ...set(w)] : [])]),
    ...get(OUT), ...get(i), ...add, ...get(a), ...zero, ...fmax, ...vstore(), ...inc(i, 16)]), ...get(IN), ...get(RS), ...add, ...set(IN), ...get(OUT), ...get(RS), ...add, ...set(OUT), ...inc(r, 1)])] };
}
/** relu(p, n) in place. */
const relu = () => ({ params: 2, locals: [[1, I32]], code: loopWhile([...get(2), ...get(1), ...lt], [...get(0), ...get(0), ...vload(), ...zero, ...fmax, ...vstore(), ...inc(0, 16), ...inc(2, 4)]) });
/** add(out, in, inStride, bias, n, rows): out[r] = in[r] + bias. inStride in bytes, 0 repeats one row. */
const plus = () => ({ params: 6, locals: [[2, I32]], code: loopWhile([...get(6), ...get(5), ...lt], [...c(0), ...set(7), ...loopWhile([...get(7), ...get(4), ...c(2), ...shl, ...lt], [...get(0), ...get(1), ...get(7), ...add, ...vload(), ...get(3), ...get(7), ...add, ...vload(), ...fadd, ...vstore(), ...inc(0, 16), ...inc(7, 16)]), ...get(1), ...get(2), ...add, ...set(1), ...inc(6, 1)]) });
const fns = { mma: mma(), dw: dw(), relu: relu(), add: plus() }, names = Object.keys(fns);
const types = names.map(n => [0x60, ...vec(Array(fns[n].params).fill([I32])), 0]), body = (f) => { const b = [...vec(f.locals.map(([n, t]) => [...leb(n), t])), ...f.code, 0x0b]; return [...leb(b.length), ...b]; };
const mod = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...sec(1, vec(types)), ...sec(2, vec([[...str('e'), ...str('m'), 2, 0, 1]])), ...sec(3, vec(names.map((_, i) => [i]))), ...sec(7, vec(names.map((n, i) => [...str(n), 0, i]))), ...sec(10, vec(names.map(n => body(fns[n]))))];
const bytes = Uint8Array.from(mod); new WebAssembly.Module(bytes); console.log(Buffer.from(bytes).toString('base64'));
