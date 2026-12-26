/**
 * Pipelines, shaders and buffers for something new in a scene that goes on being drawn. One mesh per turn: `turn()` resolves when the next one may take its share of the
 * main thread. What is warmed must hang in its scene (for the lights) and may be invisible. where: 'stage' (the band behind the menu) or 'guest' (the wardrobe's own picture).
 * @returns {Promise<boolean>} false when the engine lost its device or `go()` said stop
 */
export async function warm(engine, root, { scene = engine.scene, camera = engine.camera, where = 'stage', turn, go = () => true } = {}) {
  const r = engine.renderer, list = [], wait = []; root.updateMatrixWorld(true); root.traverse(o => { if (o.isMesh && (where === 'stage' || o.visible)) list.push(o); });
  for (const o of list) for (const pass of passes(engine, o, where)) { await turn(); if (!go() || engine.lost || engine.renderer !== r) return false; const p = one(engine, o, scene, camera, pass); if (p) wait.push(p); }
  await Promise.all(wait); return go() && !engine.lost && engine.renderer === r;
}
const passes = (e, o, where) => where === 'guest' ? ['guest'] : o.material.colorWrite === false && !e.gbuffer ? ['colour'] : o.material.transparent ? ['colour'] : [e.gbuffer ? 'solid' : 'colour'];
/** three remembers fog, lights and environment per draw, by its number, and a compile borrows the number of the last draw: without one of its own it would now and then get what the pass before had. Real ones are positive. */
let number = -2;
/** three does everything but waiting for the graphics card inside the call, so the renderer is back in order before anybody else gets a turn. */
function one(e, o, scene, camera, pass) {
  const r = e.renderer, was = { t: r.getRenderTarget(), m: r.getMRT(), v: o.visible, c: o.children, op: r.opaque, tr: r.transparent }, f = r._nodes.nodeFrame, id = f.renderId, env = [scene.environment, scene.environmentNode, scene.fog, scene.fogNode], up = []; let p;
  for (let q = o.parent; q; q = q.parent) if (!q.visible) { up.push(q); q.visible = true; } o.visible = true; o.children = []; const cull = o.frustumCulled; o.frustumCulled = false;
  try {
    if (pass === 'solid') { scene.environment = scene.environmentNode = scene.fog = scene.fogNode = null; r.setMRT(e.gbuffer.mrt); r.setRenderTarget(e.gbuffer.target); r.transparent = false; } else if (pass === 'colour') { const k = e._st; if (k) { scene.environment = k.env; scene.environmentNode = k.en; scene.fog = k.fog; scene.fogNode = k.fn; } /* put aside between two slices of the stage */ r.setMRT(e.colorMRT); r.setRenderTarget(e.color); } else { r.setMRT(null); r.setRenderTarget(e.overlay.target); }
    f.renderId = number -= 2; p = r.compileAsync(o, camera, scene);
  } finally { f.renderId = id; r.setMRT(was.m); r.setRenderTarget(was.t); r.opaque = was.op; r.transparent = was.tr;[scene.environment, scene.environmentNode, scene.fog, scene.fogNode] = env; o.children = was.c; o.visible = was.v; o.frustumCulled = cull; for (const q of up) q.visible = false; }
  return p;
}
