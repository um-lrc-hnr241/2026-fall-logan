// js/world/landmarks/parts.js (P3-15a): tiny low-poly part makers for the named places. Flat colours, no textures, world-space output.
// Every maker returns a BufferGeometry (non-indexed, position + normal + colour) with its triangles counted by `tris`.
// A "piece" is one placed thing: {name, geos, x, z, y (ground height it sits on), foot [[x,z]...] (sample points), sunk}.
import * as THREE from "three";
import { bakeColor } from "../merge.js";
import { heightAt } from "../height.js";

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
export const tris = (g) => g.getAttribute("position").count / 3;

function place(g, x, y, z, ry = 0, rz = 0, rx = 0) {
  _e.set(rx, ry, rz, "YXZ"); _q.setFromEuler(_e); _p.set(x, y, z);
  g.applyMatrix4(_m.compose(_p, _q, _s));
  return g;
}
export function fromTris(list, orient = false) { // list of [a, b, c] vertex triples (counter-clockwise seen from outside)
  if (orient) { // convex shapes: flip any triangle whose normal points toward the centre
    const c = [0, 1, 2].map((k) => list.reduce((n, t) => n + t[0][k] + t[1][k] + t[2][k], 0) / (list.length * 3));
    list = list.map(([a, b, d]) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const m = [(a[0] + b[0] + d[0]) / 3 - c[0], (a[1] + b[1] + d[1]) / 3 - c[1], (a[2] + b[2] + d[2]) / 3 - c[2]];
      return n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0 ? [a, d, b] : [a, b, d];
    });
  }
  const pos = new Float32Array(list.length * 9);
  list.forEach((t, i) => t.forEach((v, j) => pos.set(v, i * 9 + j * 3)));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
export const quad = (a, b, c, d) => [[a, b, c], [a, c, d]];

/** Box centred on x,z with its BOTTOM at y; the bottom face is dropped (10 tris). */
export function box(w, h, d, x, y, z, hex, ry = 0, rz = 0, rx = 0) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), pos = g.getAttribute("position"), nor = g.getAttribute("normal"), keep = [];
  for (let i = 0; i < pos.count; i += 3) if (nor.getY(i) > -0.9) keep.push(i);
  const out = fromTris(keep.map((i) => [0, 1, 2].map((k) => [pos.getX(i + k), pos.getY(i + k) + h / 2, pos.getZ(i + k)])));
  return bakeColor(place(out, x, y, z, ry, rz, rx), hex);
}
/** Seat a wall box on the terrain: every vertex on the geometry's bottom plane drops/rises to heightAt there, less `sink` (default 0.1 m). */
export function conform(g, sink = 0.1) {
  const pos = g.getAttribute("position");
  let lo = Infinity;
  for (let i = 0; i < pos.count; i++) lo = Math.min(lo, pos.getY(i));
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < lo + 1e-4) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)) - sink);
  pos.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingBox();
  return g;
}
/** Gabled roof, ridge along local x: eaves at y, ridge at y + rise (6 tris). */
export function gable(w, rise, d, x, y, z, hex, ry = 0) {
  const a = w / 2, b = d / 2; // ridge runs along x: eaves at z = -b and +b
  const A = [-a, 0, -b], B = [a, 0, -b], C = [a, 0, b], D = [-a, 0, b], E = [-a, rise, 0], F = [a, rise, 0];
  const g = fromTris([...quad(A, B, F, E), ...quad(D, E, F, C), [A, E, D], [B, C, F]], true);
  return bakeColor(place(g, x, y, z, ry), hex);
}
/** Four-sided pyramid, no base (4 tris). */
export function pyramid(w, h, x, y, z, hex, ry = 0) {
  const a = w / 2, A = [-a, 0, -a], B = [a, 0, -a], C = [a, 0, a], D = [-a, 0, a], T = [0, h, 0];
  return bakeColor(place(fromTris([[A, B, T], [B, C, T], [C, D, T], [D, A, T]], true), x, y, z, ry), hex);
}
/** Flat cross standing at x,z, front facing +z (two quads, both sides: 8 tris). h = height, t = bar thickness. */
export function cross(h, x, y, z, hex, ry = 0, rz = 0, t = 0.12) {
  const arm = h * 0.3, by = h * 0.68, rects = [[-t / 2, 0, t / 2, h], [-arm, by - t / 2, arm, by + t / 2]], list = [];
  for (const [x0, y0, x1, y1] of rects) {
    list.push(...quad([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]));
    list.push(...quad([x1, y0, 0], [x0, y0, 0], [x0, y1, 0], [x1, y1, 0]));
  }
  return bakeColor(place(fromTris(list), x, y, z, ry, rz), hex);
}
/** Round-ish post or trunk: open cylinder, `seg` sides (2 x seg tris plus seg for the top cap when cap). */
export function post(rt, rb, h, seg, x, y, z, hex, rz = 0, ry = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, true).toNonIndexed();
  g.translate(0, h / 2, 0);
  return bakeColor(place(g, x, y, z, ry, rz), hex);
}
/** Upright wheel or disc, axis along local x (then turned by ry), resting on y: `seg` sides, capped (4 x seg tris). */
export function disc(r, t, seg, x, y, z, hex, ry = 0) {
  const g = new THREE.CylinderGeometry(r, r, t, seg, 1, false).toNonIndexed();
  g.rotateZ(Math.PI / 2);
  return bakeColor(place(g, x, y + r, z, ry), hex);
}
/** Low cone, no base: `seg` tris. */
export function mound(r, h, seg, x, y, z, hex, dayHex = null) {
  const g = new THREE.ConeGeometry(r, h, seg, 1, true).toNonIndexed();
  g.translate(0, h / 2, 0);
  const out = bakeColor(place(g, x, y, z), hex);
  if (dayHex != null) { const d = bakeColor(out, dayHex); out.setAttribute("colorDay", d.getAttribute("color")); } // day rig colour; `color` is the night one
  return out;
}
/** Rough stone: triangular bipyramid (6 tris). */
export function rock(r, hgt, x, y, z, hex, ry = 0) {
  const P = [[r, 0, 0], [r * -0.5, 0, r * 0.87], [r * -0.5, 0, r * -0.87]], T = [0, hgt, 0], Bt = [0, -hgt * 0.35, 0], list = [];
  for (let i = 0; i < 3; i++) { const a = P[i], b = P[(i + 1) % 3]; list.push([a, b, T], [b, a, Bt]); }
  return bakeColor(place(fromTris(list, true), x, y + hgt * 0.35, z, ry), hex);
}
/** Flat horizontal quad strip pieces on a plane at y (2 tris each). Points are [x, z]. */
export function flat(x0, z0, x1, z1, y, hex) {
  return bakeColor(fromTris(quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0])), hex);
}

/** A tiny seeded random for repeatable rock and cross jitter. */
export function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

/** Lowest ground under a set of sample points. */
export const groundMin = (pts) => Math.min(...pts.map(([x, z]) => heightAt(x, z)));
/** Four corners and centre of a w x d footprint turned by ry. */
export function footprint(x, z, w, d, ry = 0) {
  const c = Math.cos(ry), s = Math.sin(ry), pts = [[0, 0]];
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push([u * w / 2, v * d / 2]);
  return pts.map(([u, v]) => [x + u * c + v * s, z - u * s + v * c]);
}
/** Piece record used by the build and by the test. */
export const piece = (name, geos, x, z, y, foot, sunk = false) => ({ name, geos: [].concat(geos), x, z, y, foot, sunk });
export const pieceTris = (pcs) => pcs.reduce((n, p) => n + p.geos.reduce((m, g) => m + tris(g), 0), 0);
