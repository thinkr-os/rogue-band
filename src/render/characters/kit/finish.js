// What the kit is finished in: one sheet of artwork (front head, struck head, cymbal ink) and one material that also turns the lathe on the cymbals.
// Every round, flat thing is a "disc" with a number (written into the unused glow channel of its vertices); its own coordinates come out of the bind pose, so no
// extra vertex buffer is needed. One texture read, where a figure needs three and a cloth sheen on top.
import * as THREE from 'three/webgpu';
import { texture, vec2, vec4, float, int, uniformArray, attribute, positionGeometry, normalView, tangentView, dot, sin, cos, mix, step, smoothstep, saturate, fwidth } from 'three/tsl';
import { figureMaterial } from '../material.js';
const { sin: S, cos: C, PI, random: R, sqrt, log } = Math, TAU = PI * 2, F = 'Impact, "Haettenschweiler", "Arial Narrow", sans-serif';
export const CYMBAL = 1, SKIN = 2, FRONT = 3;

/** Front head art: the band's mark, drawn like a gig poster. */
function emblem(x) {
  x.fillStyle = '#0d0a0b'; x.fillRect(0, 0, 512, 512); x.translate(256, 262); x.strokeStyle = x.fillStyle = '#dccfb0'; x.lineWidth = 7; x.beginPath(); x.arc(0, -6, 226, 0, TAU); x.stroke(); x.lineWidth = 2; x.beginPath(); x.arc(0, -6, 210, 0, TAU); x.stroke();
  x.fillStyle = '#a3120d'; for (let i = 0; i < 36; i++) { const a = i / 36 * TAU; x.beginPath(); x.moveTo(C(a) * 96, S(a) * 96 - 6); x.lineTo(C(a + .10) * 204, S(a + .10) * 204 - 6); x.lineTo(C(a - .02) * 204, S(a - .02) * 204 - 6); x.fill(); }
  const mask = () => { x.beginPath(); x.moveTo(0, 150); x.bezierCurveTo(60, 128, 104, 70, 100, 0); x.bezierCurveTo(98, -60, 60, -96, 0, -96); x.bezierCurveTo(-60, -96, -98, -60, -100, 0); x.bezierCurveTo(-104, 70, -60, 128, 0, 150); }; x.fillStyle = '#0d0a0b'; x.save(); x.scale(1.10, 1.08); mask(); x.fill(); x.restore(); x.fillStyle = '#e6dabd'; mask(); x.fill(); x.fillStyle = '#0d0a0b';
  for (const s of [1, -1]) { x.beginPath(); x.moveTo(s * 14, 18); x.quadraticCurveTo(s * 52, -34, s * 86, -34); x.quadraticCurveTo(s * 74, 22, s * 14, 18); x.fill(); x.beginPath(); x.moveTo(s * 8, -22); x.quadraticCurveTo(s * 40, -76, s * 92, -74); x.quadraticCurveTo(s * 48, -54, s * 14, -8); x.fill(); x.beginPath(); x.moveTo(s * 2, 70); x.quadraticCurveTo(s * 34, 52, s * 74, 34); x.quadraticCurveTo(s * 60, 72, s * 26, 78); x.quadraticCurveTo(s * 10, 80, s * 2, 74); x.fill(); x.beginPath(); x.moveTo(s * 40, -90); x.quadraticCurveTo(s * 74, -150, s * 128, -176); x.quadraticCurveTo(s * 128, -100, s * 92, -50); x.closePath(); x.fillStyle = '#e6dabd'; x.fill(); x.fillStyle = '#0d0a0b'; } x.beginPath(); x.moveTo(-9, 96); x.quadraticCurveTo(0, 112, 9, 96); x.lineTo(5, 146); x.lineTo(-5, 146); x.fill(); x.beginPath(); x.moveTo(-5, 30); x.lineTo(0, 52); x.lineTo(5, 30); x.fill();
  for (let i = 0; i < 260; i++) { const a = R() * TAU, q = sqrt(R()) * 236, l = 1 + R() * R() * 16; x.strokeStyle = R() < .5 ? 'rgba(8,6,6,.5)' : 'rgba(214,200,168,.13)'; x.lineWidth = .4 + R() * 1.1; x.beginPath(); x.moveTo(C(a) * q, S(a) * q); x.lineTo(C(a) * q + (R() - .5) * l, S(a) * q + (R() - .5) * l); x.stroke(); }
}
const gauss = () => sqrt(-2 * log(1 - R())) * C(TAU * R()), arc = (x, r, a, txt) => { x.save(); x.rotate(a); const w = x.measureText(txt).width; let p = -w / 2; for (const ch of txt) { const k = x.measureText(ch).width; x.save(); x.rotate((p + k / 2) / r); x.translate(0, -r); x.fillText(ch, 0, 0); x.restore(); p += k; } x.restore(); };
/** A coated head after a month on tour: the coat is worn grey in the middle and somebody has taped the ring out of it. */
function batter(x) {
  x.fillStyle = '#c9c3b4'; x.fillRect(0, 0, 512, 512); x.translate(256, 256); const g = x.createRadialGradient(8, 14, 0, 8, 14, 165); g.addColorStop(0, 'rgba(92,88,82,.82)'); g.addColorStop(.45, 'rgba(112,107,99,.55)'); g.addColorStop(1, 'rgba(140,134,122,0)'); x.fillStyle = g; x.fillRect(-256, -256, 512, 512);
  x.strokeStyle = 'rgba(70,60,48,.45)'; x.lineWidth = 9; x.beginPath(); x.arc(0, 0, 241, 0, TAU); x.stroke(); x.strokeStyle = 'rgba(255,250,236,.35)'; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 229, 0, TAU); x.stroke();
  for (let i = 0; i < 900; i++) { const px = 8 + gauss() * 62, py = 14 + gauss() * 58, a = .5 + gauss() * .5 + (R() < .5 ? PI / 2 : 0), l = 2 + R() * R() * 20; x.strokeStyle = R() < .72 ? `rgba(34,30,28,${.05 + R() * .17})` : `rgba(236,230,214,${.08 + R() * .2})`; x.lineWidth = 1 + R() * 4.5; x.lineCap = 'round'; x.beginPath(); x.moveTo(px, py); x.lineTo(px + C(a) * l, py + S(a) * l); x.stroke(); }
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(20,16,15,.85)'; x.font = `900 34px ${F}`; arc(x, 192, PI, 'SPITE'); x.font = `400 13px ${F}`; arc(x, 168, PI, 'COATED  WITH  CONTEMPT');
  for (const [a, w] of [[-.62, 112], [.30, 84]]) { x.save(); x.rotate(a); x.translate(0, -196); x.fillStyle = '#19181a'; x.beginPath(); x.moveTo(-w / 2, -17); x.lineTo(w / 2 + 3, -19); x.lineTo(w / 2 - 2, 15); x.lineTo(-w / 2 + 3, 17); x.fill(); x.fillStyle = 'rgba(120,116,110,.28)'; for (let i = 0; i < 5; i++) x.fillRect(-w / 2 + 6, -13 + i * 6, w - 12, .8); x.restore(); }
}
/** Cymbal ink and grime; white is clean bronze. */
function bronze(x) {
  x.fillStyle = '#efe9e0'; x.fillRect(0, 0, 512, 512); x.translate(256, 256); for (let i = 0; i < 46; i++) { const a = R() * TAU, q = sqrt(R()) * 225, r = 14 + R() * 58, g = x.createRadialGradient(C(a) * q, S(a) * q, 0, C(a) * q, S(a) * q, r), k = R() < .3 ? '96,124,92' : R() < .5 ? '128,72,30' : '255,250,236'; g.addColorStop(0, `rgba(${k},${.10 + R() * .16})`); g.addColorStop(1, `rgba(${k},0)`); x.fillStyle = g; x.fillRect(-256, -256, 512, 512); }
  for (let i = 0; i < 70; i++) { const r = 60 + R() * 186; x.strokeStyle = R() < .6 ? `rgba(74,44,16,${.05 + R() * .16})` : `rgba(255,255,255,${.08 + R() * .2})`; x.lineWidth = .8 + R() * 3; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); } x.strokeStyle = 'rgba(52,34,18,.5)'; x.lineWidth = 7; x.beginPath(); x.arc(0, 0, 246, 0, TAU); x.stroke(); x.strokeStyle = 'rgba(40,24,10,.55)'; x.lineWidth = 6; x.beginPath(); x.arc(0, 0, 52, 0, TAU); x.stroke();
  for (let i = 0; i < 130; i++) { const a = -PI / 2 + gauss() * .8, r = 240 - Math.abs(gauss()) * 34; x.save(); x.rotate(a); x.fillStyle = `rgba(36,26,18,${.12 + R() * .3})`; x.fillRect(r - 7, -1.5, 5 + R() * 12, 1.5 + R() * 3); x.restore(); }
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(18,12,10,.88)'; x.font = `900 58px ${F}`; arc(x, 168, 0, 'MALICE'); x.font = `400 17px ${F}`; arc(x, 126, 0, 'BEATEN BY HAND'); x.font = `900 30px ${F}`; arc(x, 178, PI, 'NO REFUNDS');
}
export function kitArt() {
  const c = document.createElement('canvas'); c.width = 1536; c.height = 1024; const x = c.getContext('2d', { willReadFrequently: true }); for (const [px, py, s, f] of [[0, 0, 2, emblem], [1024, 0, 1, batter], [1024, 512, 1, bronze]]) { x.save(); x.translate(px, py); x.beginPath(); x.rect(0, 0, 512 * s, 512 * s); x.clip(); x.scale(s, s); f(x); x.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.name = 'kit art'; return t;
}

/** discs: [{ c centre, x, y axes in its plane, r, kind }], numbered from 1. */
export function kitMaterial({ env, tier, art, discs }) {
  const all = [{ c: [0, 0, 0], x: [0, 0, 0], y: [0, 0, 0], r: 1, kind: 0 }, ...discs], A = uniformArray(all.map(d => new THREE.Vector4(...d.c, d.r)), 'vec4'), X = uniformArray(all.map(d => new THREE.Vector4(...d.x, d.kind)), 'vec4'), Y = uniformArray(all.map(d => new THREE.Vector4(...d.y, 0)), 'vec4');
  const id = int(attribute('aFx', 'vec4').z.mul(255).add(.5)), a = A.element(id), ax = X.element(id), l = positionGeometry.sub(a.xyz).div(a.w), q = vec4(dot(l, ax.xyz), dot(l, Y.element(id).xyz), ax.w, a.w).toVarying('vDisc');
  const kind = q.z, disc = step(.5, kind), cym = disc.mul(step(kind, 1.5)), front = step(2.5, kind), r = q.xy.length(), m = r.mul(q.w), at = mix(vec2(q.x.mul(.1617).add(.83333), q.y.mul(.2425).add(mix(float(.75), float(.25), cym))), vec2(q.x.mul(.32).add(.33333), q.y.mul(.48).add(.5)), front), ink = texture(art, at).rgb;
  // the lathe: a groove every 2.6 mm where the pixels are fine enough, wide tonal bands that carry to the back of the hall, a bell left polished
  const bow = cym.mul(smoothstep(.20, .27, r)), PITCH = .0026, fine = saturate(float(1.15).sub(fwidth(m).mul(1.9 / PITCH))), g = m.mul(TAU / PITCH), band = sin(m.mul(231).add(sin(m.mul(97)).mul(2.1))).mul(.6).add(sin(m.mul(613)).mul(.4)).mul(bow), groove = cos(g).mul(fine).mul(bow);
  // none of this reads the surface grain the figures use (three textures): ink, rings and, on the better tiers, bent normals say it all on lacquer and metal
  const v = attribute('aCol', 'vec4').toVarying('vCol'), s = attribute('aMat', 'vec4').toVarying('vMat'), mt = figureMaterial({ env, tier }), full = tier !== 'low' && tier !== 'medium';
  mt.colorNode = v.rgb.mul(v.rgb).mul(mix(float(1), ink, disc)).mul(band.mul(full ? .13 : .16).add(full ? groove.mul(.10) : 0).add(1)).mul(v.a.mul(.55).add(.45)); mt.roughnessNode = saturate(s.x.add(cym.mul(ink.g.oneMinus()).mul(.35)).add(band.mul(.05)).sub(front.mul(ink.g.oneMinus()).mul(.12))).max(.05); mt.metalnessNode = s.y; mt.aoNode = v.a; mt.sheenNode = mt.sheenRoughnessNode = null; mt.normalNode = normalView;
  if (full) {
    const p = positionGeometry.toVarying('vPB').mul(170), dent = sin(p.x.add(sin(p.z.mul(.61)).mul(1.7))).mul(sin(p.z.add(sin(p.x.mul(.53)).mul(1.9)))).mul(bow).mul(s.w); // hammer marks: strong on the raw bronze of the china, a hint on the rest
    mt.normalNode = normalView.add(tangentView.normalize().mul(groove.mul(.13).add(band.mul(.035)).add(dent.mul(.55)))).normalize(); mt.clearcoatNormalNode = normalView; // three's anisotropy would add a finer sweep of light, for .03 ms of a close-up on `high`: measured, left out
  }
  mt.name = 'kit'; return mt;
}
