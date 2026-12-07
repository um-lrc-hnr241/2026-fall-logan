// Dry-well ranch edge, more-life pass (S1E1 The Original): a fence line with a hitching rail and two horses, a wagon with hay, a trough,
// grazing cattle, a dog and chickens, plus wheel ruts and sage. Static low-poly props merged into the scene mesh (flat vertex colours, no
// new materials, no animation). Everything stays 5+ m from the well, so the ring, Peter (-40,-44) and the walk from town stay clear.
import { box, post, mound, rock, footprint } from "./parts.js";
import { heightAt } from "../height.js";
import { seated } from "./wave2.js";

const WOOD = 0x6a5e50, DARK = 0x4e3e2e, IRON = 0x58585e, HAY = 0xa89050, at = (x, z) => heightAt(x, z) - 0.05;
const rot = (x, z, u, v, yaw) => [x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)];

/** A rail fence run a -> b: posts every ~3 m, two rails, one lit lantern on the end post if lamp. */
function fence(w, [x0, z0], [x1, z1], lamp = false) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 3), yaw = Math.atan2(-(z1 - z0), x1 - x0);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n, y = at(x, z);
    w.raw(box(0.14, 1.35, 0.14, x, y, z, DARK, yaw), x, z);
    if (i < n) for (const h of [0.55, 1.0]) { const mx = x + (x1 - x0) / n / 2, mz = z + (z1 - z0) / n / 2; w.geos.push(box(L / n, 0.1, 0.07, mx, Math.max(at(x, z), at(mx + (x1 - x0) / n / 2, mz + (z1 - z0) / n / 2)) + h, mz, WOOD, yaw)); }
  }
  if (lamp) { const y = at(x1, z1) + 1.35; w.geos.push(box(0.2, 0.05, 0.2, x1, y, z1, IRON), box(0.15, 0.26, 0.15, x1, y + 0.05, z1, 0xffd27a), box(0.2, 0.05, 0.2, x1, y + 0.31, z1, IRON)); }
}
/** Standing cow facing local +u: body, legs, head with horns, tail, one dark patch. */
function cow(w, x, z, yaw, hex, patch) {
  const m = (u, v, y, W, H, D, col, rz = 0) => { const [px, pz] = rot(x, z, u, v, yaw); w.geos.push(box(W, H, D, px, y, pz, col, yaw, rz)); }, y0 = at(x, z);
  for (const [u, v] of [[-0.55, -0.2], [-0.55, 0.2], [0.55, -0.2], [0.55, 0.2]]) { const [px, pz] = rot(x, z, u, v, yaw); w.raw(box(0.14, 0.62, 0.14, px, at(px, pz), pz, 0x2a221c, yaw), px, pz); }
  m(0, 0, y0 + 0.55, 1.5, 0.62, 0.62, hex); m(0.1, 0.05, y0 + 0.9, 0.5, 0.06, 0.64, patch); m(0.85, 0, y0 + 0.78, 0.36, 0.4, 0.34, hex, -0.2);
  m(1.05, 0, y0 + 0.74, 0.12, 0.16, 0.22, 0xb89a80); m(0.85, -0.2, y0 + 1.15, 0.05, 0.14, 0.05, 0xd8d0b8); m(0.85, 0.2, y0 + 1.15, 0.05, 0.14, 0.05, 0xd8d0b8); m(-0.82, 0, y0 + 0.5, 0.06, 0.55, 0.06, 0x2a221c, 0.15);
}
/** Chicken facing local +u (about 35 tris); dog lying on its belly. */
function hen(w, x, z, yaw, hex) {
  const y = at(x, z), m = (u, yy, W, H, D, col, rz = 0) => { const [px, pz] = rot(x, z, u, 0, yaw); w.geos.push(box(W, H, D, px, y + yy, pz, col, yaw, rz)); };
  w.raw(box(0.04, 0.12, 0.04, x, y, z, 0xb08a40, yaw), x, z);
  m(0, 0.1, 0.3, 0.2, 0.18, hex); m(0.17, 0.26, 0.1, 0.16, 0.1, hex); m(0.2, 0.34, 0.03, 0.06, 0.04, 0xa83a30); m(-0.19, 0.2, 0.14, 0.18, 0.04, 0x2a2420, 0.5);
}
function dog(w, x, z, yaw) {
  const y = at(x, z), m = (u, v, yy, W, H, D, col, rz = 0) => { const [px, pz] = rot(x, z, u, v, yaw); w.geos.push(box(W, H, D, px, y + yy, pz, col, yaw, rz)); };
  w.raw(box(0.2, 0.05, 0.2, x, y, z, 0x7a5a3a, yaw), x, z);
  m(0, 0, 0.02, 0.62, 0.26, 0.3, 0x7a5a3a); m(0.42, 0, 0.18, 0.24, 0.22, 0.22, 0x7a5a3a); m(0.58, 0, 0.18, 0.12, 0.1, 0.12, 0x2a221c); m(0.4, 0.1, 0.38, 0.06, 0.12, 0.05, 0x2a221c); m(-0.36, 0.06, 0.16, 0.3, 0.05, 0.07, 0x7a5a3a, 0.3);
}
function wagon(w, x, z, yaw) {
  const W = (u, v, y, a, b, c, col, rz = 0) => { const [px, pz] = rot(x, z, u, v, yaw); w.geos.push(box(a, b, c, px, y, pz, col, yaw, rz)); }, y0 = Math.max(...footprint(x, z, 3, 1.6, yaw).map(([a, b]) => at(a, b)));
  for (const [u, v] of [[-0.9, -0.75], [-0.9, 0.75], [0.9, -0.75], [0.9, 0.75]]) { const [px, pz] = rot(x, z, u, v, yaw); w.raw(post(0.46, 0.46, 0.07, 10, px, at(px, pz) + 0.46, pz, DARK, Math.PI / 2, yaw), px, pz); w.geos.push(post(0.1, 0.1, 0.12, 6, px, at(px, pz) + 0.46, pz, IRON, Math.PI / 2, yaw)); }
  W(0, 0, y0 + 0.85, 2.6, 0.08, 1.3, WOOD); W(0, -0.62, y0 + 0.9, 2.6, 0.45, 0.07, 0x7a6a56); W(0, 0.62, y0 + 0.9, 2.6, 0.45, 0.07, 0x7a6a56); W(-1.27, 0, y0 + 0.9, 0.07, 0.45, 1.3, 0x7a6a56); W(1.27, 0, y0 + 0.9, 0.07, 0.45, 1.3, 0x7a6a56);
  W(0, 0, y0 + 0.9, 2.4, 0.5, 1.15, HAY); W(0.4, 0.1, y0 + 1.3, 1.2, 0.14, 0.8, 0xb89c58); W(2.0, 0, y0 + 0.45, 1.7, 0.07, 0.09, DARK, 0.18); // load of hay, drawbar
}
const hay = (w, x, z, yaw, st = 1) => { for (let i = 0; i < st; i++) w.add(seated(x, z, 0.95, 0.5, 0.45, i % 2 ? 0xb0954f : HAY, yaw + i * 0.15, i ? at(x, z) + 0.4 * i + 0.05 : null)); };

// Where the yard animals stand ([x, z] horses; [x, z, yaw, colour] hens). The second horse and three hens sit east of the arrival view (the Locations
// arrival at the well looks north-east): they used to stand half out of the right edge of the frame. Tests read these.
export const WELL_HORSES = Object.freeze([[-38.8, -49.3], [-30.5, -48.6]]);
export const WELL_HENS = Object.freeze([[-32.5, -45.2, 0.4, 0x8a5a3a], [-31.3, -44.4, 2.2, 0xd8d0b8], [-33.3, -46.4, 1.0, 0x5a3a28], [-30.6, -46.0, -0.8, 0xd8d0b8], [-38, -47.2, 3.6, 0x8a5a3a]]);

export function wellLife(w, H) { // H: the scene helpers { horse, barrel, lantern, strip }
  const f = (a, b, lamp) => fence(w, a, b, lamp);
  f([-56, -53], [-26, -53], true); f([-56, -53], [-56, -29]); f([-26, -53], [-26, -39]);   // a rail fence behind and around the yard
  for (const [x, z] of [[-39.6, -50.8], [-36.6, -50.8]]) w.raw(box(0.14, 1.2, 0.14, x, at(x, z), z, DARK), x, z);
  w.geos.push(box(3.1, 0.12, 0.1, -38.1, at(-38.1, -50.8) + 1.1, -50.8, WOOD));                // hitching rail
  H.horse(w, ...WELL_HORSES[0], 0, 0x4a3426, 0x7a3a30); H.horse(w, ...WELL_HORSES[1], 0.15, 0x7a5a3a, 0x3a5a7a);
  w.geos.push(box(0.5, 0.1, 0.34, -38.8 + 0.15, at(-38.8, -49.3) + 1.45, -49.3, 0x6a4430));       // saddle on the first horse
  wagon(w, -49.5, -45.5, 0.5); hay(w, -45, -47.8, 0.3, 3); hay(w, -54, -36, -0.2, 2);
  H.barrel(w, -47.6, -48.2, DARK); H.barrel(w, -46.9, -47.4, WOOD);
  { const x = -46.8, z = -44.8, y = at(x, z); w.raw(post(0.06, 0.07, 1.9, 5, x, y, z, DARK), x, z); H.lantern(w, x, y + 1.9, z); }
  { const x = -34.2, z = -42.6, y = at(x, z) + 0.3; w.add(seated(x, z, 2.2, 0.6, 0.5, WOOD, 0.1)); w.geos.push(box(2.0, 0.02, 0.42, x, y + 0.3, z, 0x4a6a78, 0.1)); } // water trough
  [[-54, -43, 0.5, 0x7a4a30, 0x2a221c], [-52, -40, -0.4, 0x8a8478, 0x3a2e24], [-51, -36.5, 1.2, 0x5a3a28, 0xd0c4a8], [-53, -48.5, 2.4, 0x7a4a30, 0xd0c4a8], [-44, -34, 0.9, 0x8a8478, 0x7a4a30]].forEach(([x, z, yaw, c, p]) => cow(w, x, z, yaw, c, p));
  dog(w, -45, -41, 0.9);
  WELL_HENS.forEach(([x, z, yaw, c]) => hen(w, x, z, yaw, c));
  for (const s of [-0.6, 0.6]) H.strip(w, -42 - s * 0.77, -37.5 - s * 0.64, 18, 0.12, 0x33291f, -0.9); // wheel ruts from the wagon toward town
  [[-33, -36], [-47, -46], [-37, -53.8], [-27, -34], [-55, -48], [-30, -30]].forEach(([x, z], i) => { w.geos.push(mound(0.55, 0.55, 6, x, at(x, z), z, 0x5a6048), mound(0.35, 0.8, 5, x + 0.2, at(x, z), z - 0.1, 0x6a7058)); if (i % 2) w.raw(rock(0.28, 0.2, x + 1, at(x + 1, z + 1), z + 1, 0x6a665e, i), x + 1, z + 1); });
}
