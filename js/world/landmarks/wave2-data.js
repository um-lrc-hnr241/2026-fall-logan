// js/world/landmarks/wave2-data.js (P3-17): layout of the second wave of places (Pariah, Las Mudas, Fort Forlorn Hope, the End of
// the Line overlook, the Ghost Nation watchers) as plain numbers. No three.js: solids.js reads the collider list from here,
// the builders in wave2.js read the same list, so what you see is what you bump into.
import { heightAt } from "../height.js";
import { LANDMARKS } from "../biome-data.js";

export const PARIAH = Object.freeze({ id: "pariah", x: 430, z: 260, budget: 600 });
export const MUDAS = Object.freeze({ id: "las-mudas", x: 330, z: -300, budget: 2522 });
export const FORT = Object.freeze({ id: "fort-forlorn-hope", x: 610, z: -500, half: 12, gate: 2.6, budget: 4822 });
export const FORT_TOWER = Object.freeze({ tx: FORT.x + FORT.half - 1.8, tz: FORT.z - FORT.half + 1.8, w: 2.2 }); // north-east corner, inside the wall
export const FORT_POLE = Object.freeze({ px: FORT.x - 6, pz: FORT.z + 6 });
export const ENDLINE = Object.freeze({ id: "end-of-the-line", x: 606, z: 516, budget: 800 });
const C = LANDMARKS.camp;
export const GHOST = Object.freeze({
  id: "ghost-nation", x: C.x, z: C.z, budget: 700, r: C.r, turnRange: 30, turnRate: 0.7,
  watchers: Object.freeze([-5, 0, 5].map((t) => { const a = 35 * Math.PI / 180, x = C.x + 27 * Math.cos(a) - t * Math.sin(a), z = C.z + 27 * Math.sin(a) + t * Math.cos(a); return Object.freeze({ x, z, y: heightAt(x, z), yaw: Math.atan2(C.x - x, C.z - z) }); })), // a loose line across the approach from town, 5 m apart
  plaque: Object.freeze((() => { const a = 107 * Math.PI / 180; return { x: C.x + 22 * Math.cos(a), z: C.z + 22 * Math.sin(a) }; })()),
});

/** Downhill direction (unit, [x, z]) at the overlook. */
export function overlookDir() {
  const { x, z } = ENDLINE, gx = heightAt(x + 1, z) - heightAt(x - 1, z), gz = heightAt(x, z + 1) - heightAt(x, z - 1), l = Math.hypot(gx, gz) || 1;
  return [-gx / l, -gz / l];
}

// colliders: {id, kind: "rect"|"circle"|"capsule", ...}. Rect: centre, w x d, yaw (builder rotation). h = height above ground.
const rect = (id, x, z, w, d, yaw, h) => ({ id, kind: "rect", x, z, w, d, yaw, h });
const circ = (id, x, z, r, h) => ({ id, kind: "circle", x, z, r, h });
const wall = (id, x0, z0, x1, z1, r, h) => ({ id, kind: "capsule", x0, z0, x1, z1, r, h });

/** Pariah: a small shelter and a hut either side of the street stub, the arch posts. */
export const PARIAH_PARTS = Object.freeze({
  archZ: 250, archHalf: 4.2, street: [256, 280],
  shelter: rect("solid:pariah-shelter", 440, 266, 5.5, 4, 0, 3), hut: rect("solid:pariah-hut", 420, 272, 4.6, 3.8, 0.1, 3),
});
export const MUDAS_PARTS = Object.freeze({
  well: circ("solid:mudas-well", MUDAS.x, MUDAS.z, 1.6, 1),
  houses: Object.freeze([0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * Math.PI * 2 + 0.5, x = MUDAS.x + 12.5 * Math.cos(a), z = MUDAS.z + 12.5 * Math.sin(a); return Object.freeze(rect("solid:mudas-house-" + i, x, z, 6 + (i % 2), 5, a + Math.PI / 2, 3)); })),
});

export function fortWalls() {
  const { x, z, half: H, gate: G } = FORT, out = [];
  out.push(wall("solid:fort-n", x - H, z - H, x + H, z - H, 0.25, 3.4), wall("solid:fort-e", x + H, z - H, x + H, z + H, 0.25, 3.4), wall("solid:fort-w", x - H, z + H, x - H, z - H, 0.25, 3.4));
  out.push(wall("solid:fort-s1", x - H, z + H, x - G, z + H, 0.25, 3.4), wall("solid:fort-s2", x + G, z + H, x + H, z + H, 0.25, 3.4));
  out.push(circ("solid:fort-gate-w", x - G, z + H, 0.45, 4.4), circ("solid:fort-gate-e", x + G, z + H, 0.45, 4.4));
  out.push(rect("solid:fort-barracks", x + 6, z - 6, 8, 4, 0, 3));
  // Camp footprints hug the perimeter, leaving the gate and barracks approach open.
  for (const [i, u, v] of [[0,-8.4,-8.3],[1,-8.4,-0.2],[2,8.5,6.5]]) out.push(rect(`solid:fort-tent-${i}`, x+u, z+v, 3.5, 3.8, 0, 2.5));
  out.push(rect("solid:fort-wagon", x-8.1, z+5, 2.9, 2.2, 0, 1.8));
  for (const [i,u,v] of [[0,6,8.6],[1,7.1,9],[2,8.3,9],[3,9.4,9],[4,-3.1,-9.5],[5,-4.3,-9.5],[6,9.3,-1.8],[7,9.3,-0.6],[8,7.9,-1.8]]) out.push(circ(`solid:fort-store-barrel-${i}`, x+u, z+v, 0.43, 1.2));
  for (const [i,u,v] of [[0,3.4,8.8],[1,4.6,8.8],[2,-0.8,-9.5],[3,-2,-9.5]]) out.push(rect(`solid:fort-stores-${i}`, x+u,z+v,1.05,0.9,0,1.5));

  out.push(rect("solid:fort-tower", FORT_TOWER.tx, FORT_TOWER.tz, FORT_TOWER.w + 0.4, FORT_TOWER.w + 0.4, 0, 4.6), circ("solid:fort-pole", FORT_POLE.px, FORT_POLE.pz, 0.3, 9));
  return out;
}

/** Overlook: rail line at the drop, rock the line runs into. All positions derive from ENDLINE and the downhill direction. */
export function endlineFrame() {
  const [dx, dz] = overlookDir(), tx = -dz, tz = dx, { x, z } = ENDLINE;
  const at = (u, v) => [x + tx * u + dx * v, z + tz * u + dz * v]; // u along the ledge, v out over the drop
  return { dx, dz, tx, tz, at, railV: 3.2, railHalf: 5.5, stubV: 6, stubFrom: -22, stubTo: 15, rockAt: at(20, 6) };
}
export function endlineSolids() {
  const F = endlineFrame(), [ax, az] = F.at(-F.railHalf, F.railV), [bx, bz] = F.at(F.railHalf, F.railV), out = [wall("solid:endline-rail", ax, az, bx, bz, 0.2, 1.2)];
  [[0, 0, 3.2, 6], [2.6, 3.2, 2.5, 5], [-2.4, 3.4, 2.4, 4.5]].forEach(([u, v, r, h], i) => { const [rx, rz] = F.at(20 + u, 6 + v); out.push(circ("solid:endline-rock-" + i, rx, rz, r, h)); });
  return out;
}

export const wave2Colliders = () => [PARIAH_PARTS.shelter, PARIAH_PARTS.hut, ...[-1, 1].map((s) => circ("solid:pariah-arch-" + s, PARIAH.x + s * PARIAH_PARTS.archHalf, PARIAH_PARTS.archZ, 0.35, 4.2)),
  rect("solid:pariah-halt-car", 411.67, 314.46, 6.4, 2.4, -1.8152 + Math.PI / 2, 3.0),
  MUDAS_PARTS.well, ...MUDAS_PARTS.houses, ...fortWalls(), ...endlineSolids(),
  ...[["brown", -549, -322], ["dun", -546, -325]].map(([id, x, z]) => rect("solid:ghost-horse-" + id, x, z, 0.9, 2.2, 0, 2.2)),
  ...GHOST.watchers.map((w, i) => circ("solid:ghost-watcher-" + i, w.x, w.z, 0.5, 1.9)), circ("solid:ghost-plaque", GHOST.plaque.x, GHOST.plaque.z, 0.5, 1.1)];
