// js/style/outline.js (WP4a): pale moon-rim inverted hulls (02 decision 3, master conv. 20/21).
// The hull is a second mesh sharing the chunk's geometry. A vertex shader pushes each vertex along its
// `smoothN` attribute in clip space, so the rim is a constant `width` pixels at any distance.
// Vertices whose smoothN is zero are not pushed (trim, frames, posts): only walls and roofs carry a rim.
import * as THREE from "three";
import { PAL } from "./materials.js";

/** Shared by every hull: one uniform object, updated by world.update() from the drawing buffer size. */
export const outlineUniforms = { uPx: { value: new THREE.Vector2(0.002, 0.002) } };

export function setOutlineViewport(w, h, width = 2) {
  outlineUniforms.uPx.value.set((2 * width) / Math.max(1, w), (2 * width) / Math.max(1, h));
}

/** Add `smoothN` (position-averaged normals) to a non-indexed geometry. `weight(i)` 0 turns a vertex's push off. */
export function addSmoothNormals(geo, vertexOutline) {
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const n = pos.count;
  // Sum each *distinct* face normal once per position: a flat box corner appears in 2-4 triangles and would otherwise
  // be weighted by how the quad was split. Result: corner normals point exactly along the diagonal.
  const sums = new Map();
  const keyOf = (i) => {
    const x = Math.round(pos.getX(i) * 100) + 20000, y = Math.round(pos.getY(i) * 100) + 20000, z = Math.round(pos.getZ(i) * 100) + 20000;
    return (x * 40000 + y) * 40000 + z; // < 6.4e13: exact in a double
  };
  for (let i = 0; i < n; i++) {
    if (vertexOutline && !vertexOutline[i]) continue;
    const k = keyOf(i);
    let s = sums.get(k);
    if (!s) sums.set(k, (s = { v: [0, 0, 0], seen: new Set() }));
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    const nk = Math.round(nx * 50) * 10000 + Math.round(ny * 50) * 100 + Math.round(nz * 50);
    if (s.seen.has(nk)) continue;
    s.seen.add(nk);
    s.v[0] += nx; s.v[1] += ny; s.v[2] += nz;
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    if (vertexOutline && !vertexOutline[i]) continue;
    const v = sums.get(keyOf(i)).v;
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    out[i * 3] = v[0] / l; out[i * 3 + 1] = v[1] / l; out[i * 3 + 2] = v[2] / l;
  }
  geo.setAttribute("smoothN", new THREE.BufferAttribute(out, 3));
  return geo;
}

let hullMat = null;
export function hullMaterial(color = PAL.rim) {
  if (hullMat && color === PAL.rim) return hullMat;
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.userData.isHull = true;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPx = outlineUniforms.uPx;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 smoothN;\nuniform vec2 uPx;")
      .replace("#include <project_vertex>", `
        vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        if ( dot( smoothN, smoothN ) > 0.01 ) {
          vec3 nv = normalize( normalMatrix * smoothN );
          vec2 nc = ( projectionMatrix * vec4( nv, 0.0 ) ).xy;
          float nl = length( nc );
          if ( nl > 1e-5 ) gl_Position.xy += ( nc / nl ) * uPx * gl_Position.w;
        }`);
  };
  m.customProgramCacheKey = () => "logan-hull";
  if (color === PAL.rim) hullMat = m;
  return m;
}

/** Give `mesh` a rim: a child hull mesh on the same geometry. The geometry needs `smoothN` (addSmoothNormals). */
export function addHull(mesh, { width = 2, color = PAL.rim } = {}) {
  if (!mesh.geometry.getAttribute("smoothN")) addSmoothNormals(mesh.geometry);
  const hull = new THREE.Mesh(mesh.geometry, hullMaterial(color));
  hull.name = (mesh.name || "mesh") + ":hull";
  hull.userData.noOutline = true;
  hull.userData.hullWidth = width;
  hull.raycast = () => {};
  const size = new THREE.Vector2();
  hull.onBeforeRender = (renderer) => { // keep the rim a constant `width` pixels on any canvas size
    if (renderer.getDrawingBufferSize) { renderer.getDrawingBufferSize(size); setOutlineViewport(size.x, size.y, width); }
  };
  hull.frustumCulled = mesh.frustumCulled;
  mesh.add(hull);
  mesh.userData.hull = hull;
  return hull;
}

/** Walk `root` and add a hull to every mesh not flagged noOutline / windowGlow / pool / sign. */
export function outlineGroup(root) {
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && !o.userData.noOutline && !o.userData.windowGlow && !o.userData.pool && !o.userData.sign && !o.userData.proxy) meshes.push(o); });
  for (const m of meshes) if (!m.userData.hull) addHull(m);
  return meshes.length;
}
