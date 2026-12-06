// js/world/landmarks/mesa-plan.js: the Mesa (Delos's lab) as plain data: where the walls, furniture and standing spots are.
// Pure numbers (no three.js) so solids.js can build colliders from it and tests can read it. World x east, z south.
// Local frame (u, v) = (x - X, z - Z): u east, v south. The building is 30 x 22 m, the glass entrance is in the south wall.
import { heightAt } from "../height.js";

export const MESA = Object.freeze({ id: "mesa", x: -229, z: -183, w: 30, d: 22, wall: 0.4, h: 4.2, door: 4 /* half width */ });
const { x: X, z: Z } = MESA;
export const toWorld = (u, v) => [X + u, Z + v];

/** Wall runs: [name, u0, v0, u1, v1, thickness, glass]. Glass runs have a knee wall, a glass band and a lintel; others are solid concrete. */
export const WALLS = Object.freeze([
  ["north", -15, -10.8, 15, -10.8, 0.4, false], ["west", -14.8, -10.6, -14.8, 10.6, 0.4, true], ["east", 14.8, -10.6, 14.8, 10.6, 0.4, false],
  ["south-w", -15, 10.8, -4, 10.8, 0.4, true], ["south-e", 4, 10.8, 15, 10.8, 0.4, true],
  ["office-e", -5, -10.6, -5, -2, 0.2, true], ["office-s1", -14.6, -2, -9.5, -2, 0.2, true], ["office-s2", -7.5, -2, -5, -2, 0.2, true],
]);

// The eleven standing spots (who stands where) live in data/landmarks.json under the mesa item: names stay in data, not in shipped code.
/** Furniture: [name, u, v, w (along u), d (along v), h, solid, kind]. */
export const FURNITURE = Object.freeze([
  ["office-desk", -10.5, -6, 3, 1.3, 0.8, true, "wood"], ["office-shelves", -10.5, -10.3, 6, 0.5, 2.2, true, "wood"],
  ["tablet-table", 8.2, -5.2, 3.4, 1.6, 0.85, true, "glass"],
  ["bench-1", -9.5, 4.5, 2.6, 1, 0.9, true, "white"], ["bench-2", -9.5, 8.2, 2.6, 1, 0.9, true, "white"],
  ["shelves", -14.3, 6.2, 0.5, 6, 2, true, "grey"], ["console", 12.3, 5.5, 1, 5.2, 0.9, true, "console"],
]);

/** Collision rects (world): {id, x, z, w, d} for every solid wall and piece of furniture. The entrance and the office door are gaps. */
export function mesaRects() {
  const out = [];
  for (const [n, u0, v0, u1, v1, t] of WALLS) {
    const [x0, z0] = toWorld(u0, v0), [x1, z1] = toWorld(u1, v1);
    const along = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    out.push({ id: "solid:mesa-" + n, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: along ? Math.abs(x1 - x0) : t, d: along ? t : Math.abs(z1 - z0), h: MESA.h });
  }
  for (const [n, u, v, w, d, h, solid] of FURNITURE) if (solid) { const [x, z] = toWorld(u, v); out.push({ id: "solid:mesa-" + n, x, z, w, d, h }); }
  return out;
}
/** Level of the floor line: the highest ground under the footprint. */
export function mesaBase() {
  let hi = -Infinity;
  for (let u = -15; u <= 15; u += 3) for (let v = -11; v <= 11; v += 3) hi = Math.max(hi, heightAt(X + u, Z + v));
  return hi;
}
