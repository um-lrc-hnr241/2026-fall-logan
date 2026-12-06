// js/world/landmarks/scenes.js (scene-props): one small low-poly set piece per landmark and per train halt, taken from a real Westworld
// S1/S2 scene (the episode tag lives in data/landmarks.json and in HALT_CARDS in js/train/halts.js). Props only: no figures.
// Every base sits on heightAt (seated boxes are conformed to it; posts start at heightAt - 0.05). Flat night colours, no textures.
import { heightAt } from "../height.js";
import { box, post, cross, mound, rock, flat, piece, groundMin, footprint, gable } from "./parts.js";
import { groundColorAt } from "../chunks.js";
import { seated } from "./wave2.js";
import { MAZE_HILL } from "./maze-hill.js";
import { ESCALANTE } from "./escalante.js";
import { CEMETERY } from "./cemetery.js";
import { PARIAH, MUDAS, MUDAS_PARTS, FORT, FORT_TOWER, GHOST, endlineFrame } from "./wave2-data.js";

const WOOD = 0x6a5e50, DARK_WOOD = 0x4e3e2e, CRATE = 0x5a4632, LID = 0x8a7650, STONE = 0x6e6a62, PALE = 0xb8b2a0, HAT = 0x3a2e24, BAG = 0x5a3e28, IRON = 0x58585e;
const CLAY = 0x8a5a3c, MASK = 0x121218, BONE = 0x8a8478, DIRT = 0x2e2620, UNION = 0x2a3c66, GRAY_FLAG = 0x9a9aa4, BARN = 0x6a3a30;
const at = (x, z) => heightAt(x, z) - 0.05;
const TAU = Math.PI * 2;

/** A group under construction: collects geometry and the ground points the test samples. */
function group(name) {
  const geos = [], foot = [];
  return {
    geos, foot,
    add(s) { geos.push(s.geo); foot.push(...s.foot.slice(1)); return s; },
    raw(g, x, z) { geos.push(g); foot.push([x, z]); return g; },
    done(x, z) { return piece(name, geos, x, z, groundMin(foot) - 0.05, foot); },
  };
}
const wall = (w, x, z, W, D, h, hex, yaw = 0, y0 = null, sink = 0.1) => w.add(seated(x, z, W, D, h, hex, yaw, y0, sink));
/** A thin flat mark lying on the ground (scratches, a photograph). */
const thin = (w, x, z, W, D, hex, yaw = 0, h = 0.04) => w.add(seated(x, z, W, D, h, hex, yaw, "max", 0.03));

/** Hat lying flat: a flat cone brim with a short crown. base = y of the surface it rests on. */
function hat(w, x, y, z, hex = HAT, r = 0.26) {
  w.geos.push(mound(r, 0.06, 8, x, y, z, hex), post(r * 0.5, r * 0.55, 0.12, 8, x, y + 0.03, z, hex), mound(r * 0.5, 0.03, 8, x, y + 0.15, z, hex));
}
/** Table on four legs; returns the y of its top. */
function table(w, x, z, W, D, hex, yaw = 0, legH = 0.75) {
  const pts = footprint(x, z, W - 0.16, D - 0.16, yaw).slice(1), base = Math.max(...pts.map(([a, b]) => at(a, b)));
  for (const [a, b] of pts) w.raw(post(0.04, 0.05, base + legH - at(a, b), 5, a, at(a, b), b, hex), a, b);
  w.geos.push(box(W, 0.06, D, x, base + legH, z, hex, yaw));
  return base + legH + 0.06;
}
/** Stack of nitroglycerin crates: two side by side and one on top (plain wooden crates with a pale lid band). */
function crates(w, x, z, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const u of [-0.34, 0.34]) {
    const cx = x + u * c, cz = z - u * s, k = wall(w, cx, cz, 0.62, 0.62, 0.46, CRATE, yaw);
    w.geos.push(box(0.64, 0.06, 0.64, cx, k.y + 0.4, cz, LID, yaw));
    if (u > 0) { w.geos.push(box(0.6, 0.44, 0.6, cx, k.y + 0.46, cz, CRATE, yaw + 0.2), box(0.62, 0.05, 0.62, cx, k.y + 0.86, cz, LID, yaw + 0.2)); }
  }
}
/** A maze drawn from thin strips: concentric squares each with a gap. */
function mazeMarks(w, x, z, size, hex, yaw = 0, th = 0.06) {
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v) => [x + u * c + v * s, z - u * s + v * c], h = size / 2;
  const seg = (u0, v0, u1, v1) => { const [mx, mz] = P((u0 + u1) / 2, (v0 + v1) / 2); thin(w, mx, mz, Math.max(Math.abs(u1 - u0), th), Math.max(Math.abs(v1 - v0), th), hex, yaw, 0.03); };
  for (const [r, gapSide] of [[h, 0], [h * 0.62, 1], [h * 0.25, 2]]) { // three squares; the gap sits on a different side of each
    const sides = [[-r, -r, r, -r], [r, -r, r, r], [r, r, -r, r], [-r, r, -r, -r]];
    sides.forEach(([a, b, d, e], i) => {
      if (i !== gapSide) seg(a, b, d, e);
      else { const mx = (a + d) / 2, mz = (b + e) / 2, q = r * 0.3; if (a === d) { seg(a, b, a, mz - q); seg(a, mz + q, a, e); } else { seg(a, b, mx - q, b); seg(mx + q, b, d, b); } }
    });
  }
}
/** Pole with a flat dark mask on top, plain: a box with one pale stripe. No head, no hair. */
function maskPole(w, x, z, yaw) {
  const y = at(x, z);
  w.raw(post(0.05, 0.08, 2.5, 5, x, y, z, DARK_WOOD), x, z);
  w.geos.push(box(0.34, 0.46, 0.05, x, y + 2.05, z, MASK, yaw), box(0.05, 0.38, 0.06, x, y + 2.09, z, BONE, yaw));
}
/** Well: stone block ring, dark opening, two posts, a beam and a bucket. */
function wellSet(w, x, z, size = 1.8) {
  const s = wall(w, x, z, size, size, 0.8, STONE), top = s.y + 0.8;
  w.geos.push(flat(x - size * 0.3, z - size * 0.3, x + size * 0.3, z + size * 0.3, top + 0.01, 0x14110e),
    post(0.07, 0.09, 1.7, 5, x - size / 2 + 0.1, top, z, WOOD), post(0.07, 0.09, 1.7, 5, x + size / 2 - 0.1, top, z, WOOD), box(size, 0.12, 0.12, x, top + 1.7, z, WOOD),
    box(0.22, 0.2, 0.22, x + 0.2, top + 0.9, z + 0.05, IRON));
}
const flagPole = (w, x, z, hex, h = 3.4, fw = 1.1, fh = 0.7, yaw = 0) => {
  const y = at(x, z); w.raw(post(0.04, 0.07, h, 5, x, y, z, WOOD), x, z);
  w.geos.push(box(fw, fh, 0.03, x + (fw / 2) * Math.cos(yaw), y + h - fh - 0.1, z - (fw / 2) * Math.sin(yaw), hex, yaw));
};

// ---- landmarks ----
export const SCENE_SPOTS = Object.freeze({
  "dry-well": [-40, -40], "rail-bench": [45, -40],
  "maze-hill": [MAZE_HILL.pedestal[0] - 2, MAZE_HILL.pedestal[1] + 7],
  cemetery: [CEMETERY.x + 0.5, CEMETERY.z - 1.4],
  pariah: [PARIAH.x, 254],
  "las-mudas": [MUDAS.x + 3.4, MUDAS.z + 0.5],
  "fort-forlorn-hope": [FORT.x, FORT.z],
});

/** Dry-well scene (S1E1): a round stone ring of 8 blocks (the card's "stone ring half sunk in the dust"), tally marks on the top stone, the photograph face down in scuffed dirt, Peter's hat, the bucket upside down. */
function sceneDryWell() { // S1E1: Peter Abernathy finds the photograph in the dirt
  const w = group("scene-dry-well"), [x, z] = SCENE_SPOTS["dry-well"], R = 0.95, H = 0.72, BLK = [0x6e6a62, 0x7a766c, 0x64605a, 0x72706a];
  const g = groundMin(footprint(x, z, 2.6, 2.6)) - 0.05, top = g - 0.05 + H, CAP = 0x908c80;
  w.geos.push(mound(1.25, 0.03, 10, x, g + 0.0, z, DIRT)); // scuffed dust skirt around the ring
  for (let i = 0; i < 8; i++) { // eight blocks, tangent to the circle
    const th = (i * Math.PI) / 4, bx = x + Math.cos(th) * R, bz = z + Math.sin(th) * R, ry = -th - Math.PI / 2;
    w.add(seated(bx, bz, 0.84, 0.36, H, BLK[i % 4], ry, g));
    w.geos.push(box(0.86, 0.06, 0.38, bx, top, bz, CAP, ry)); // pale worn capstone
  }
  w.geos.push(flat(x - 0.5, z - 0.5, x + 0.5, z + 0.5, top - 0.2, 0x0e0c0a), flat(x - 0.62, z - 0.2, x + 0.62, z + 0.2, top - 0.19, 0x0e0c0a), flat(x - 0.2, z - 0.62, x + 0.2, z + 0.62, top - 0.19, 0x0e0c0a)); // the dark shaft
  for (let k = 0; k < 4; k++) w.geos.push(box(0.26, 0.014, 0.04, x + R, top + 0.06, z - 0.15 + k * 0.1, 0x241f1a, 0)); // tally marks scratched into the top stone: four bars...
  w.geos.push(box(0.04, 0.014, 0.42, x + R, top + 0.07, z, 0x241f1a, 0)); // ...and the fifth, struck across them
  { const px = x + 1.75, pz = z + 1.0, gy = heightAt(px, pz); w.geos.push(mound(0.5, 0.02, 8, px, gy, pz, 0x4a3c30), box(0.4, 0.02, 0.32, px, gy + 0.025, pz, 0xd0c4a0, 0.4)); } // the photograph, face down on a bare scuffed patch (pale back)
  hat(w, x + 2.3, at(x + 2.3, z + 0.3) + 0.05, z + 0.3, HAT, 0.3); // his hat, dropped beside it
  { const bx = x - 1.7, bz = z + 0.5, by = at(bx, bz); w.raw(post(0.15, 0.21, 0.3, 8, bx, by, bz, 0x80808a), bx, bz); w.geos.push(mound(0.15, 0.02, 8, bx, by + 0.3, bz, 0x80808a), box(0.3, 0.025, 0.04, bx + 0.4, by + 0.0, bz - 0.2, 0x80808a, 0.5)); } // the bucket, upside down (narrow base up), its bail lying beside it
  { const rx = x - 1.0, rz = z - 1.55; w.geos.push(rock(0.3, 0.2, rx, at(rx, rz), rz, 0x6a665e, 0.4)); } // a stone knocked off the ring
  { const rx = x + 0.9, rz = z - 1.7; w.geos.push(rock(0.2, 0.14, rx, at(rx, rz), rz, 0x625e58, 1.2)); }
  return w.done(x, z);
}
/** Rail-bench layout (m). The Sweetwater line runs north-south at x = 63.5, so the bench faces +x (east) toward it. Tour finding: it used to face south, away from the line, and read as a grey box at 8 m. */
export const RAIL_BENCH = Object.freeze({ deckW: 2.4, deckL: 3.6, deckH: 0.26, benchL: 2.1 });
function sceneRailBench() { // S1E1: Teddy steps off the train onto the station platform: a bench with a bag and a hat, a trunk, the plank deck and its step
  const w = group("scene-rail-bench"), [x, z] = SCENE_SPOTS["rail-bench"], R = RAIL_BENCH;
  const dk = wall(w, x + 0.5, z, R.deckW, R.deckL, R.deckH, 0x5a4c3e), top = dk.y + R.deckH; // plank deck (S1E1: the arrival platform)
  w.geos.push(box(0.14, 0.05, R.deckL, x + 0.5 + R.deckW / 2 - 0.07, top, z, 0xa89878), box(0.14, 0.05, R.deckL, x + 0.5 - R.deckW / 2 + 0.07, top, z, 0x3e3226)); // pale edge board toward the line, dark one at the back
  for (let i = -2; i <= 2; i++) w.geos.push(box(R.deckW - 0.3, 0.012, 0.03, x + 0.5, top + 0.05, z + i * 0.6, 0x3e3226)); // plank seams
  wall(w, x + 0.5 + R.deckW / 2 + 0.3, z, 0.5, 1.5, 0.12, 0x6a5a48); // the step down toward the rails
  // bench, long side along z, back on the west, seat facing east
  const bx = x - 0.15, bz = z + 0.4;
  for (const u of [-0.9, 0.9]) w.geos.push(box(0.5, 0.42, 0.12, bx, top, bz + u, DARK_WOOD), box(0.1, 0.5, 0.12, bx - 0.2, top + 0.42, bz + u, DARK_WOOD));
  w.geos.push(box(0.54, 0.07, R.benchL, bx, top + 0.42, bz, 0x9a886c), box(0.06, 0.2, R.benchL, bx - 0.24, top + 0.49, bz, 0x9a886c, 0, 0.12), box(0.06, 0.2, R.benchL, bx - 0.28, top + 0.74, bz, 0x9a886c, 0, 0.12));
  const sy = top + 0.49; // seat surface
  w.geos.push(box(0.4, 0.34, 0.62, bx + 0.02, sy, bz + 0.5, BAG, 0.1), box(0.07, 0.36, 0.64, bx + 0.02, sy, bz + 0.5, DARK_WOOD, 0.1), box(0.1, 0.1, 0.2, bx + 0.2, sy + 0.2, bz + 0.5, IRON, 0.1)); // travel bag, strap across it, clasp
  hat(w, bx + 0.05, sy, bz - 0.35, 0x4e3e30, 0.3); // dark hat
  // trunk on the deck beside the bench (S1E1: luggage at the arrival)
  { const tx = x + 0.9, tz = z - 1.3, k = 0.78; w.geos.push(box(0.6, 0.4, k, tx, top, tz, 0x4a3a2c, 0.2), box(0.62, 0.1, k + 0.02, tx, top + 0.4, tz, 0x6a5238, 0.2), box(0.06, 0.52, k + 0.04, tx - 0.15, top, tz, IRON, 0.2), box(0.06, 0.52, k + 0.04, tx + 0.15, top, tz, IRON, 0.2)); }
  return w.done(x, z);
}
function sceneEscalante() { // S1E10: Dolores meets Arnold beneath the white church: a small door at the foot of the sunk steeple
  const w = group("scene-escalante"), [sx, sz] = ESCALANTE.steeple, x = sx, z = sz + 1.56, y = at(x, z), PEW = 0x8a7656, PEW_DK = 0x6a553c, drift = [groundColorAt(x, z, "night"), groundColorAt(x, z, "day")];
  w.raw(box(1.1, 1.8, 0.1, x, y, z, 0x2a2018), x - 0.5, z); w.foot.push([x + 0.5, z]);
  w.geos.push(box(1.4, 0.14, 0.14, x, y + 1.8, z + 0.02, 0xcfc8b8), box(0.14, 1.8, 0.14, x - 0.62, y, z + 0.02, 0xcfc8b8), box(0.14, 1.8, 0.14, x + 0.62, y, z + 0.02, 0xcfc8b8), box(0.09, 0.09, 0.09, x + 0.32, y + 0.9, z + 0.08, 0xb8a050));
  // door dressing: plank seams and two strap hinges on the leaf, a worn sill slab at its foot (the church door of S1E10)
  for (const k of [-0.28, 0.0, 0.28]) w.geos.push(box(0.03, 1.7, 0.03, x + k, y, z + 0.06, 0x14100c));
  for (const hy of [0.4, 1.35]) w.geos.push(box(0.5, 0.07, 0.04, x - 0.3, y + hy, z + 0.07, IRON));
  w.geos.push(box(1.5, 0.08, 0.5, x, y - 0.02, z + 0.3, 0x7a7466));
  // sand drifts banked against the tower either side of the door: the white base no longer ends in a hard line (S1E10: church half swallowed by the desert)
  for (const [dx, dz, r, h, hs] of [[-2.4, 0.1, 1.2, 0.55, 0], [2.4, 0.0, 1.1, 0.45, 0]]) { const mx = x + dx, mz = z + dz, rim = [[r, 0], [-r, 0], [0, r], [0, -r]].map(([u, v]) => [mx + u, mz + v]).reduce((a, q) => (heightAt(q[0], q[1]) < heightAt(a[0], a[1]) ? q : a)); w.raw(mound(r, h, 8, mx, at(rim[0], rim[1]) - 0.05, mz, ...drift), rim[0], rim[1]); } // base on the lowest rim point, the high side sinks in
  // two pews tipped out of the church and half sunk in the sand in front of the door (S1E10: the church interior is rows of plain wooden pews)
  const pew = (px, pz, yaw, tilt) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), L = (u, v) => [px + u * c + v * s, pz - u * s + v * c], ends = [L(-1.0, 0), L(1.0, 0)], low = ends.reduce((a, q) => (heightAt(q[0], q[1]) < heightAt(a[0], a[1]) ? q : a)), y0 = at(low[0], low[1]) + 0.02; // sits on the lower end, the other end sinks in
    const put = (u, v, ww, hh, dd, hex, yy = 0) => { const [bx, bz] = L(u, v); w.geos.push(box(ww, hh, dd, bx, y0 + yy, bz, hex, yaw, 0, tilt)); };
    put(0, 0, 2.1, 0.07, 0.46, PEW, 0.45);          // seat
    put(0, -0.23, 2.1, 0.5, 0.07, PEW_DK, 0.45);    // back rest
    put(-1.0, 0, 0.08, 0.52, 0.5, PEW_DK);          // end slabs
    put(1.0, 0, 0.08, 0.52, 0.5, PEW_DK);
    w.foot.push(low);
  };
  pew(x - 2.9, z + 2.4, 0.5, 0.18);
  pew(x + 3.0, z + 3.1, -0.35, -0.12);
  return w.done(x, z);
}
/** Maze-hill scene sizes (m). Tour finding: at the 8 m standoff the 0.7 m box, 1.2 m shovel and 0.9 m cross vanished; the box is now 0.8 m wide and the props are chunkier and taller. */
export const MAZE_SCENE = Object.freeze({ boxW: 0.8, boxD: 0.58, boxH: 0.3, shovelH: 1.9, crossH: 1.6 });
function sceneMazeHill() { // S1E10: Dolores digs up the maze box in the graveyard
  const w = group("scene-maze-hill"), [x, z] = SCENE_SPOTS["maze-hill"], M = MAZE_SCENE, k = M.boxW / 0.7;
  const b = wall(w, x, z, M.boxW, M.boxD, M.boxH, WOOD, 0.3), top = b.y + M.boxH;
  w.geos.push(box(0.66, 0.02, 0.44, x, top - 0.01, z, 0x1a1612, 0.3), mound(0.17, 0.05, 10, x, top + 0.01, z, PALE), post(0.09, 0.09, 0.05, 8, x, top + 0.03, z, 0x4a4640), mound(0.09, 0.02, 8, x, top + 0.08, z, 0x4a4640)); // open box, round maze toy
  w.geos.push(box(0.8, 0.05, 0.58, x - 0.22, b.y + M.boxH, z - 0.5, WOOD, 0.3, 0, -1.2)); // lid leaning against the box
  // S1E10 digging set: the open pit beside the box (dark floor, raised earth lip), the spoil heap and loose clods, the spade stuck in the heap
  const PIT = [x - 0.1, z + 0.95], pc = Math.cos(0.3), ps = Math.sin(0.3), P = (u, v) => [PIT[0] + u * pc + v * ps, PIT[1] - u * ps + v * pc];
  { const [fx, fz] = P(0, 0); thin(w, fx, fz, 1.0, 0.7, 0x0c0907, 0.3, 0.02); } // pit floor, dark
  for (const [u, v, ww, dd] of [[0, -0.42, 1.2, 0.16], [0, 0.42, 1.2, 0.16], [-0.58, 0, 0.16, 0.7], [0.58, 0, 0.16, 0.7]]) { const [lx, lz] = P(u, v); wall(w, lx, lz, ww, dd, 0.13, 0x4a3c30, 0.3, null, 0.05); } // earth lip round the pit
  wall(w, x + 1.2, z + 0.95, 1.3, 0.85, 0.3, 0x4a3c30, 0.5); // the spoil heap
  for (const [u, v, r] of [[1.9, 0.2, 0.2], [1.75, 1.6, 0.17], [-0.9, 0.2, 0.15], [0.6, 1.9, 0.16], [-1.1, 0.95, 0.14]]) { const cx = x + u, cz = z + v; w.raw(mound(r, r * 0.6, 6, cx, at(cx, cz), cz, 0x4a3c30), cx, cz); } // loose clods
  { const sx = x + 0.95, sz = z + 0.55, y = at(sx, sz) + 0.3, lean = 0.2; // spade stuck in the heap: shaft, blade shoulders and the D-grip at the top
    w.raw(post(0.04, 0.04, M.shovelH, 6, sx, y, sz, WOOD, lean), sx, sz);
    w.geos.push(box(0.3, 0.42, 0.04, sx, y - 0.25, sz, IRON, 0, lean), box(0.05, 0.05, 0.28, sx - Math.sin(lean) * M.shovelH, y + Math.cos(lean) * M.shovelH, sz, WOOD)); }
  { const cx = x + 0.1, cz = z + 1.7; w.raw(cross(M.crossH, cx, at(cx, cz), cz, WOOD, 0.4, 0, 0.2 * k), cx, cz); }
  return w.done(x, z);
}
function sceneCemetery() { // S1E5: the field of crosses over Pariah, a coffin with the maze on its lid
  const w = group("scene-cemetery"), [x, z] = SCENE_SPOTS.cemetery;
  const c = wall(w, x, z, 1.9, 0.7, 0.55, DARK_WOOD, 0.1), top = c.y + 0.55;
  w.geos.push(box(1.95, 0.05, 0.75, x, top, z, WOOD, 0.1));
  for (const [u, v] of [[-0.55, -0.15], [0.55, -0.15], [-0.55, 0.15], [0.55, 0.15], [0, 0]]) w.geos.push(box(0.5, 0.012, 0.06, x + u * Math.cos(0.1), top + 0.05, z - u * Math.sin(0.1) + v * 0.5, PALE, 0.1)); // maze strips on the lid
  w.geos.push(box(0.06, 0.012, 0.3, x - 0.15, top + 0.05, z, PALE, 0.1), box(0.06, 0.012, 0.3, x + 0.2, top + 0.05, z, PALE, 0.1));
  for (let i = 0; i < 6; i++) { const cx = CEMETERY.x + CEMETERY.half + 3 + (i % 3) * 2.4, cz = CEMETERY.z - 3 + Math.floor(i / 3) * 2.8; w.raw(cross(0.8 + (i % 3) * 0.12, cx, at(cx, cz), cz, 0xd2cec2, 0.2 * (i % 2 ? 1 : -1)), cx, cz); } // more crosses outside the fence, east, toward Pariah
  return w.done(x, z);
}
/** Union flag: five stripes, blue canton, stars; flies toward +x. */
function unionFlag(w, x, z, h = 4.2, fw = 1.8, fh = 1.0) {
  const y = at(x, z), top = y + h, RED = 0xa63c38, WHITE = 0xd8d4c8, sh = fh / 5;
  w.raw(post(0.04, 0.07, h, 6, x, y, z, WOOD), x, z);
  for (let i = 0; i < 5; i++) w.geos.push(box(fw, sh, 0.03, x + fw / 2 + 0.04, top - 0.12 - (i + 1) * sh, z, i % 2 ? WHITE : RED));
  const cw = fw * 0.42, ch = sh * 3;
  w.geos.push(box(cw, ch, 0.05, x + cw / 2 + 0.04, top - 0.12 - 3 * sh, z, UNION));
  for (const [u, v] of [[0.25, 0.28], [0.7, 0.28], [0.48, 0.5], [0.25, 0.72], [0.7, 0.72]]) w.geos.push(box(0.07, 0.07, 0.07, x + 0.04 + cw * u, top - 0.12 - 3 * sh + ch * (1 - v), z, WHITE));
}
/** Field cannon pointing +x. */
function cannon(w, x, z) {
  const y0 = groundMin(footprint(x, z, 1.8, 1.4)) - 0.05, R = 0.5, GREEN = 0x3e4a3a;
  for (const k of [-0.4, 0.4]) wall(w, x - 0.1, z + k, 1.5, 0.1, 0.5, GREEN, 0, y0 + 0.3);
  w.geos.push(box(0.14, 0.14, 1.5, x + 0.1, y0 + R - 0.07, z, DARK_WOOD));
  for (const k of [-0.68, 0.68]) { // wheels
    for (let i = 0; i < 3; i++) w.geos.push(box(2 * R, 0.07, 0.07, x + 0.1, y0 + R, z + k, DARK_WOOD, 0, (i * Math.PI) / 3));
    w.geos.push(post(0.1, 0.1, 0.12, 6, x + 0.1, y0 + R - 0.0, z + k - 0.06, IRON, 0, 0), box(0.1, 0.1, 0.1, x + 0.1, y0 + R - 0.05, z + k, IRON));
  }
  w.geos.push(post(0.17, 0.13, 1.7, 8, x - 0.55, y0 + 0.82, z, IRON, -Math.PI / 2 + 0.06), mound(0.18, 0.18, 8, x - 0.6, y0 + 0.82, z, IRON));
}
/** Three rifles stacked. */
function riflesStacked(w, x, z) {
  const y = at(x, z), t = 0.3, hgt = 1.3;
  for (let i = 0; i < 3; i++) {
    const ph = (i * TAU) / 3 + 0.4, bx = x + Math.cos(ph) * hgt * Math.sin(t), bz = z - Math.sin(ph) * hgt * Math.sin(t);
    w.raw(post(0.018, 0.035, hgt, 5, bx, at(bx, bz), bz, i % 2 ? DARK_WOOD : IRON, t, ph), bx, bz);
  }
  w.geos.push(post(0.05, 0.05, 0.14, 6, x, y + hgt * Math.cos(t) - 0.05, z, 0xb0aca0));
}
/** Rolled blanket. */
function bedroll(w, x, z, yaw = 0) {
  const y = at(x, z) + 0.14, c = Math.cos(yaw), s = Math.sin(yaw);
  w.raw(post(0.14, 0.14, 0.95, 8, x + 0.475 * c, y, z - 0.475 * s, 0x6a5a40, Math.PI / 2, yaw), x, z);
  for (const u of [-0.25, 0.25]) w.geos.push(box(0.05, 0.3, 0.3, x + u * c, y - 0.15, z - u * s, DARK_WOOD, yaw));
}
/** Sandbag wall, courses offset half a bag. */
function sandbags(w, x, z, n, courses, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw), BW = 0.62, BAGS = [0x8a7e62, 0x7c7258, 0x948868];
  for (let k = 0; k < courses; k++) for (let i = 0; i < n - (k % 2); i++) {
    const u = (i - (n - 1) / 2 + (k % 2) * 0.5) * (BW + 0.02), bx = x + u * c, bz = z - u * s, y = groundMin(footprint(x, z, n * BW, 0.4, yaw)) - 0.05;
    w.geos.push(box(BW, 0.2, 0.36, bx, y + k * 0.2, bz, BAGS[(i + k) % 3], yaw + ((i * 7 + k) % 3 - 1) * 0.04));
    if (k === 0) w.foot.push([bx, bz]);
  }
}
function barrel(w, x, z, hex = DARK_WOOD) {
  const y = at(x, z);
  w.raw(post(0.3, 0.26, 0.4, 10, x, y, z, hex), x, z); w.geos.push(post(0.26, 0.3, 0.4, 10, x, y + 0.4, z, hex), box(0.62, 0.04, 0.62, x, y + 0.8, z, LID, 0.3), post(0.31, 0.31, 0.05, 10, x, y + 0.36, z, IRON));
}
function scenePariah() { // S1E5: Union soldiers at the gates (flag, field cannon, gate guard dressing, no soldiers) and the nitroglycerin crates
  const w = group("scene-pariah"), x = PARIAH.x, z = 254;
  unionFlag(w, x - 7.5, z - 1);
  cannon(w, x - 6.2, z + 2.5);
  sandbags(w, x - 8.4, z + 2.5, 5, 3, Math.PI / 2);
  bedroll(w, x - 8.6, z + 5.4, 0.3);
  riflesStacked(w, x + 6.8, z - 0.8);
  { const tx = x + 9.2, tz = z - 2.5, y = (at(tx, tz - 1.5) + at(tx, tz + 1.5)) / 2; // tent
    w.geos.push(gable(2.7, 1.5, 3.0, tx, y, tz, 0x908a76, Math.PI / 2), box(0.06, 1.55, 0.06, tx, at(tx, tz - 1.5), tz - 1.5, DARK_WOOD), box(0.06, 1.55, 0.06, tx, at(tx, tz + 1.5), tz + 1.5, DARK_WOOD)); w.foot.push([tx, tz - 1.5], [tx, tz + 1.5]); }
  crates(w, x + 7.5, z + 2.5, 0.2);
  barrel(w, x + 8.8, z + 2.1); barrel(w, x + 8.5, z + 3.1);
  return w.done(x, z);
}
function sceneMudas() { // S1E4: the maze drawn in the dirt by the fountain; S1E2: the cafe table. Card dressing: a well that is used (jugs, trough) and a bench at a door
  const w = group("scene-las-mudas"), [x, z] = SCENE_SPOTS["las-mudas"];
  mazeMarks(w, x, z, 2.6, DIRT, 0.2, 0.11);
  thin(w, x + 1.9, z + 1.4, 1.5, 0.06, 0x7a6244, 0.7, 0.05); // the stick that drew it
  { const tx = MUDAS.x - 3.2, tz = MUDAS.z - 3.4, top = table(w, tx, tz, 1.1, 1.1, WOOD, 0.3);
    for (const [u, v] of [[-1, 0], [1, 0.2]]) { const sx = tx + u * 0.85, sz = tz + v, sy = at(sx, sz); w.raw(post(0.2, 0.2, 0.42, 6, sx, sy, sz, DARK_WOOD), sx, sz); }
    w.geos.push(post(0.05, 0.05, 0.09, 6, tx, top, tz, 0x8a7a62, 0, 0)); } // a cup on the table
  for (const [jx, jz, r] of [[MUDAS.x + 2.2, MUDAS.z - 1.9, 0.2], [MUDAS.x + 2.7, MUDAS.z - 1.4, 0.16]]) { // clay water jugs by the well
    const y = at(jx, jz); w.raw(post(r * 0.6, r, r * 2.1, 8, jx, y, jz, CLAY), jx, jz); w.geos.push(mound(r * 0.6, r * 0.5, 8, jx, y + r * 2.1, jz, CLAY));
  }
  { const tx = MUDAS.x - 3.4, tz = MUDAS.z + 1.8; // a plank water trough
    for (const [px, pz, W, D] of [[tx, tz - 0.2, 1.8, 0.07], [tx, tz + 0.2, 1.8, 0.07], [tx - 0.9, tz, 0.07, 0.47], [tx + 0.9, tz, 0.07, 0.47]]) wall(w, px, pz, W, D, 0.4, DARK_WOOD, 0, "max", 0.05);
    wall(w, tx, tz, 1.7, 0.4, 0.04, 0x14161c, 0, "max", 0.05); }
  { const h = MUDAS_PARTS.houses[0], c = Math.cos(h.yaw), sn = Math.sin(h.yaw), v = -(h.d / 2) - 0.45, px = h.x + 2.0 * c + v * sn, pz = h.z - 2.0 * sn + v * c; // a plank bench against the well-side wall
    const y0 = groundMin(footprint(px, pz, 1.6, 0.4, h.yaw)) - 0.05;
    for (const u of [-0.65, 0.65]) wall(w, px + u * c, pz - u * sn, 0.1, 0.34, 0.4, DARK_WOOD, h.yaw, y0, 0.05);
    w.geos.push(box(1.7, 0.07, 0.42, px, y0 + 0.4, pz, WOOD, h.yaw)); }
  return w.done(x, z);
}
function sceneFort() { // S2E2-3: Craddock's Confederados: gallows and courtyard well inside the stockade, nitro crates
  const w = group("scene-fort-forlorn-hope"), { x, z } = FORT;
  { const gx = x - 5, gz = z - 5, s = wall(w, gx, gz, 3.2, 2.2, 0.7, WOOD), top = s.y + 0.7;
    wall(w, gx + 2.1, gz, 0.9, 0.7, 0.35, WOOD);
    for (const u of [-1.3, 1.3]) w.geos.push(post(0.1, 0.12, 3.2, 5, gx + u, top, gz - 0.6, DARK_WOOD));
    w.geos.push(box(2.9, 0.16, 0.16, gx, top + 3.2, gz - 0.6, DARK_WOOD), post(0.02, 0.02, 1.0, 4, gx, top + 2.2, gz - 0.6, 0xb09a70), box(0.1, 0.1, 0.1, gx, top + 2.1, gz - 0.6, 0xb09a70)); } // rope with a plain knot
  wellSet(w, x - 3, z + 3, 1.7);
  crates(w, x + 6, z + 5, 0.1);
  { const rx = x + 3.4, rz = z - 2.4; // S2E2 Confederados: a plank rack of long guns leaning against the barracks front, grey-painted stocks
    const s = wall(w, rx, rz, 2.2, 0.35, 0.18, DARK_WOOD, 0, null, 0.05), top = s.y + 0.18;
    for (const u of [-1.0, 1.0]) w.geos.push(post(0.05, 0.06, 1.0, 5, rx + u, top, rz, DARK_WOOD));
    w.geos.push(box(2.3, 0.07, 0.09, rx, top + 0.85, rz, DARK_WOOD));
    for (let i = 0; i < 5; i++) { const gx = rx - 0.8 + i * 0.4; w.geos.push(box(0.05, 1.3, 0.05, gx, top, rz - 0.18, IRON, 0, 0, 0.16), box(0.07, 0.4, 0.07, gx, top, rz - 0.18, DARK_WOOD, 0, 0, 0.16)); } }
  { const fx = x + 3.5, fz = z + 2.5, y = at(fx, fz); // a cook fire: stone ring, ash, two logs to sit on
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, sx = fx + Math.cos(a) * 0.7, sz = fz + Math.sin(a) * 0.7; w.geos.push(rock(0.22, 0.2, sx, at(sx, sz), sz, STONE, a)); w.foot.push([sx, sz]); }
    w.geos.push(flat(fx - 0.5, fz - 0.5, fx + 0.5, fz + 0.5, y + 0.03, 0x1c1814), post(0.07, 0.08, 0.7, 5, fx - 0.2, y + 0.04, fz, DARK_WOOD, 1.2, 0.5), post(0.07, 0.08, 0.7, 5, fx + 0.15, y + 0.04, fz + 0.1, DARK_WOOD, -1.2, 2.2));
    for (const [bx, bz, yw] of [[fx - 1.6, fz + 0.2, 0.2], [fx + 0.3, fz + 1.7, 1.7]]) wall(w, bx, bz, 1.5, 0.28, 0.28, WOOD, yw); }
  for (const [bx, bz] of [[x - 5.2, z - 0.4], [x - 4.4, z + 0.4]]) { const y = at(bx, bz); // water barrels by the courtyard well
    w.raw(post(0.3, 0.3, 0.9, 8, bx, y, bz, DARK_WOOD), bx, bz); w.geos.push(post(0.315, 0.315, 0.05, 8, bx, y + 0.18, bz, IRON), post(0.315, 0.315, 0.05, 8, bx, y + 0.65, bz, IRON), flat(bx - 0.22, bz - 0.22, bx + 0.22, bz + 0.22, y + 0.91, 0x14110e)); }
  { const hx = x - 8, hz = z + 8.5; // hitching rail inside the west wall, clear of the gate lane
    for (const u of [-1.2, 1.2]) w.raw(post(0.07, 0.09, 1.3, 5, hx + u, at(hx + u, hz), hz, DARK_WOOD), hx + u, hz);
    w.geos.push(box(2.6, 0.1, 0.1, hx, at(hx, hz) + 1.05, hz, WOOD));
    wall(w, hx, hz + 1.1, 1.8, 0.5, 0.45, WOOD); } // a water trough
  { const { tx, tz, w: tw } = FORT_TOWER, lx = tx - 0.35, lz = tz + tw / 2 + 0.2; // ladder up the tower's south face
    const y = at(lx, lz), top = at(tx, tz) + 4.6;
    for (const u of [-0.25, 0.25]) w.raw(post(0.03, 0.03, top - y, 4, lx + u, y, lz, DARK_WOOD), lx + u, lz);
    for (let i = 0; i < 9; i++) w.geos.push(box(0.5, 0.04, 0.05, lx, y + 0.35 + i * 0.46, lz, DARK_WOOD)); }
  return w.done(x, z);
}
function sceneEndline() { // S1E7: Ghost Nation masks on poles along the tracks, seen from the train
  const w = group("scene-end-of-the-line"), F = endlineFrame(), yaw = Math.atan2(-F.tz, F.tx);
  // S1E7: extend the existing trackside mask display by four poles. Broad, two-sided
  // silhouettes stay legible from the overlook; no figures or speculative camp props.
  for (let i = 0; i < 9; i++) {
    const [px, pz] = F.at(-18 + i * 3.5, F.stubV + 2.6), y = at(px, pz), h = 2.6 + (i % 3) * 0.12;
    w.raw(post(0.055, 0.085, h, 5, px, y, pz, DARK_WOOD), px, pz);
    w.geos.push(box(0.5, 0.62, 0.09, px, y + h - 0.63, pz, MASK, yaw),
      box(0.07, 0.52, 0.11, px, y + h - 0.58, pz, BONE, yaw));
  }
  const [cx, cz] = F.at(-5, F.stubV + 2.6);
  return w.done(cx, cz);
}
function sceneGhost() { // S2E8: Akecheta's maze stone, drying rack, cooking tripod, firewood, clay jars, shield stand, leaning spears; S1E7: mask poles
  const w = group("scene-ghost-nation"), px = GHOST.plaque.x, pz = GHOST.plaque.z;
  // 1. Akecheta's carved maze stone (S2E8 Kiksuya)
  const sx = px + 2.2, sz = pz + 0.6, yaw = 0.35, c = Math.cos(yaw), sn = Math.sin(yaw);
  const s = wall(w, sx, sz, 1.15, 0.95, 0.24, STONE, yaw), top = s.y + 0.28;
  w.geos.push(box(0.96, 0.05, 0.78, sx, s.y + 0.23, sz, 0x58544e, yaw - 0.08));
  const P = (u, v) => [sx + u * c + v * sn, sz - u * sn + v * c];
  const seg = (u0, v0, u1, v1) => {
    const [mx, mz] = P((u0 + u1) / 2, (v0 + v1) / 2);
    w.geos.push(box(Math.max(Math.abs(u1 - u0), 0.045), 0.014, Math.max(Math.abs(v1 - v0), 0.045), mx, top, mz, PALE, yaw));
  };
  for (const [r, gap] of [[0.32, 0], [0.19, 1]]) {
    const sides = [[-r, -r, r, -r], [r, -r, r, r], [r, r, -r, r], [-r, r, -r, -r]];
    sides.forEach(([a, b, d, e], i) => {
      if (i !== gap) seg(a, b, d, e);
      else { const mx = (a + d) / 2, mz = (b + e) / 2, q = r * 0.34; if (a === d) { seg(a, b, a, mz - q); seg(a, mz + q, a, e); } else { seg(a, b, mx - q, b); seg(mx + q, b, d, b); } }
    });
  }
  seg(-0.08, 0, 0.08, 0); seg(0, -0.08, 0, 0.08);

  // 2. Two Ghost Nation spirit / mask poles flanking the camp edge (S1E7 Trompe L'Oeil, S2E8 Kiksuya)
  maskPole(w, px - 3.2, pz - 3.2, 0.25);
  maskPole(w, px + 5.6, pz + 1.2, -0.35);

  // 3. Wooden hide-drying rack with stretched pelt (S2E8 Kiksuya)
  const rx = px + 4.8, rz = pz - 2.6, ryaw = 0.4, rc = Math.cos(ryaw), rs = Math.sin(ryaw);
  for (const u of [-0.75, 0.75]) {
    const ux = rx + u * rc, uz = rz - u * rs;
    w.raw(post(0.05, 0.07, 1.75, 5, ux, at(ux, uz), uz, DARK_WOOD), ux, uz);
  }
  const ry = Math.max(at(rx - 0.75 * rc, rz + 0.75 * rs), at(rx + 0.75 * rc, rz - 0.75 * rs));
  w.geos.push(
    box(1.75, 0.08, 0.08, rx, ry + 1.62, rz, DARK_WOOD, ryaw),
    box(1.55, 0.06, 0.06, rx, ry + 0.42, rz, DARK_WOOD, ryaw),
    box(1.15, 0.98, 0.05, rx, ry + 0.56, rz, BAG, ryaw),
    box(0.85, 0.65, 0.06, rx, ry + 0.72, rz, CLAY, ryaw),
  );

  // 4. Campfire cooking tripod & iron kettle over the south fire ring + firewood stack (S2E8 Kiksuya)
  const fx = -560, fz = -314, fy = at(fx, fz);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.2, lx = fx + Math.cos(a) * 1.05, lz = fz + Math.sin(a) * 1.05;
    w.raw(post(0.035, 0.05, 1.9, 5, lx, at(lx, lz), lz, DARK_WOOD, -0.45, Math.atan2(fz - lz, lx - fx)), lx, lz);
  }
  w.geos.push(
    post(0.015, 0.015, 0.65, 4, fx, fy + 0.95, fz, IRON),
    post(0.15, 0.2, 0.24, 7, fx, fy + 0.72, fz, IRON),
    mound(0.2, 0.07, 7, fx, fy + 0.96, fz, IRON),
  );
  const wx = fx - 2.4, wz = fz - 0.8, wy = at(wx, wz);
  for (let i = 0; i < 3; i++) w.raw(post(0.07, 0.075, 0.75, 5, wx + (i - 1) * 0.16, wy, wz, CRATE, Math.PI / 2, 0.25), wx + (i - 1) * 0.16, wz);
  for (let i = 0; i < 2; i++) w.geos.push(post(0.065, 0.07, 0.72, 5, wx + (i - 0.5) * 0.16, wy + 0.12, wz, DARK_WOOD, Math.PI / 2, 0.25));

  // 5. Clay water jars & woven storage basket (S2E8 Kiksuya)
  const jx = -558.5, jz = -310.8;
  for (const [dx, dz, rt, rb, h, col] of [[0, 0, 0.13, 0.2, 0.42, CLAY], [0.46, 0.18, 0.11, 0.17, 0.35, CLAY], [0.22, -0.38, 0.28, 0.22, 0.3, LID]]) {
    const qx = jx + dx, qz = jz + dz, qy = at(qx, qz);
    w.raw(post(rt, rb, h, 7, qx, qy, qz, col), qx, qz);
    if (col === CLAY) w.geos.push(post(rt * 0.85, rt, 0.07, 7, qx, qy + h, qz, col));
  }

  // 6. Painted rawhide shield on a low wooden stand beside the maze stone (S2E8 Kiksuya)
  const shx = sx + 1.25, shz = sz + 0.55, shy = at(shx, shz);
  w.raw(post(0.03, 0.04, 0.75, 5, shx - 0.18, at(shx - 0.18, shz), shz, DARK_WOOD, -0.22), shx - 0.18, shz);
  w.raw(post(0.03, 0.04, 0.75, 5, shx + 0.18, at(shx + 0.18, shz), shz, DARK_WOOD, 0.22), shx + 0.18, shz);
  w.geos.push(box(0.54, 0.54, 0.06, shx, shy + 0.22, shz + 0.06, BAG, 0.35, 0, -0.15), box(0.42, 0.08, 0.075, shx, shy + 0.45, shz + 0.06, PALE, 0.35, 0, -0.15));

  // 7. Leaning wooden spears west of the plaque (S2E8 Kiksuya)
  const spx = px - 2.1, spz = pz - 0.4;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.4, lx = spx + Math.cos(a) * 0.35, lz = spz + Math.sin(a) * 0.35, ly = at(lx, lz);
    w.raw(post(0.022, 0.028, 2.25, 5, lx, ly, lz, DARK_WOOD, -0.16, Math.atan2(spz - lz, lx - spx)), lx, lz);
  }
  return w.done(sx, sz);
}

export const SCENES = Object.freeze([["dry-well", sceneDryWell], ["rail-bench", sceneRailBench], ["escalante", sceneEscalante], ["maze-hill", sceneMazeHill], ["cemetery", sceneCemetery],
  ["pariah", scenePariah], ["las-mudas", sceneMudas], ["fort-forlorn-hope", sceneFort], ["end-of-the-line", sceneEndline], ["ghost-nation", sceneGhost]]);
export const SCENE_BUDGET = 420;
export const buildScenes = () => SCENES.map(([id, build]) => ({ id, piece: build() }));

// ---- halts: props placed from the stop's own frame (u along the line, v toward the platform) ----
export function buildHaltScene(hl) {
  const rot = hl.plat.rot, tx = Math.sin(rot), tz = Math.cos(rot), nx = Math.cos(rot) * hl.side, nz = -Math.sin(rot) * hl.side;
  const P = (u, v) => [hl.x + tx * u + nx * v, hl.z + tz * u + nz * v], yawAlong = rot + Math.PI / 2, w = group("scene-halt-" + hl.id);
  const into = (u, v, f) => { const [x, z] = P(u, v); f(x, z); return [x, z]; };
  if (hl.id === "forlorn") into(6, 6.8, (x, z) => flagPole(w, x, z, GRAY_FLAG, 4, 1.4, 0.8, rot)); // gray Confederado flag on the halt post
  else if (hl.id === "mudas") into(-5, 7.2, (x, z) => { // cantina sign
    for (const k of [-0.8, 0.8]) { const [px, pz] = P(-5 + k, 7.2), y = at(px, pz); w.raw(post(0.06, 0.08, 2.4, 5, px, y, pz, WOOD), px, pz); }
    w.geos.push(box(1.9, 0.6, 0.06, x, at(x, z) + 1.7, z, BARN, yawAlong), box(0.4, 0.3, 0.07, x, at(x, z) + 1.85, z, 0xd8c070, yawAlong), box(0.9, 0.06, 0.07, x, at(x, z) + 1.75, z, 0xd8c070, yawAlong));
  });
  else if (hl.id === "pariah") { // freight car stub with nitro crates, and a poker table
    const [cx, cz] = P(-1, 9.5), s = wall(w, cx, cz, 6.4, 2.4, 2.3, BARN, yawAlong);
    w.geos.push(box(6.6, 0.14, 2.6, cx, s.y + 2.3, cz, 0x3a2a24, yawAlong), box(0.12, 1.6, 0.06, cx, s.y + 0.3, cz - 0.0, 0x24180f, yawAlong)); // roof, door slot
    { // battens, sliding door, rail, corner posts on both sides
      const cy = Math.cos(yawAlong), sy = Math.sin(yawAlong), Q = (u, v) => [cx + u * cy + v * sy, cz - u * sy + v * cy], PL = 0x4a2a22, DR = 0x3a2420;
      for (const sg of [-1, 1]) {
        const vv = sg * 1.24;
        for (let i = 0; i < 12; i++) { const [bx, bz] = Q(-3.0 + i * 0.545, vv); if (Math.abs(-3.0 + i * 0.545 - 0.4) > 0.9) w.geos.push(box(0.09, 1.95, 0.04, bx, s.y + 0.25, bz, PL, yawAlong)); }
        const [dx, dz] = Q(0.4, vv + sg * 0.02), [rx, rz] = Q(0.9, vv + sg * 0.06), [hx, hz] = Q(-0.2, vv + sg * 0.07);
        w.geos.push(box(1.7, 1.95, 0.06, dx, s.y + 0.25, dz, DR, yawAlong), box(3.4, 0.09, 0.1, rx, s.y + 2.12, rz, 0x24180f, yawAlong), box(0.06, 0.4, 0.06, hx, s.y + 1.0, hz, IRON, yawAlong));
        for (const u of [-3.1, 3.1]) { const [qx, qz] = Q(u, vv); const gq = heightAt(qx, qz) - 0.05; w.geos.push(box(0.16, s.y + 2.3 - gq, 0.1, qx, gq, qz, 0x24180f, yawAlong)); }
      }
    }
    const [kx, kz] = P(3.4, 8.3); crates(w, kx, kz, yawAlong);
    const [tx2, tz2] = P(-6, 8); const top = table(w, tx2, tz2, 1.3, 1.3, 0x2f5a3a, rot);
    w.geos.push(box(0.14, 0.01, 0.2, tx2 - 0.2, top + 0.005, tz2, 0xe8e0c8, rot + 0.3), box(0.14, 0.01, 0.2, tx2 + 0.1, top + 0.005, tz2 + 0.15, 0xe8e0c8, rot - 0.2));
  }
  else if (hl.id === "endline") for (let i = 0; i < 5; i++) { const [x, z] = P(-8 + i * 4, -5.2); maskPole(w, x, z, yawAlong); } // masks on poles across the tracks from the platform
  else if (hl.id === "escalante") { // rail stub half buried in sand
    const [sx, sz] = P(-1, -5), y = at(sx, sz);
    w.raw(mound(3, 0.7, 10, sx, y, sz, groundColorAt(sx, sz, "night"), groundColorAt(sx, sz, "day")), sx, sz + 3);
    for (let i = 0; i < 4; i++) { const [px, pz] = P(2.4 + i * 1.3, -5); wall(w, px, pz, 0.3, 1.5, 0.12, DARK_WOOD, yawAlong, "max", 0.03); }
    for (const k of [-0.5, 0.5]) { const [rx, rz] = P(4.6, -5 + k); wall(w, rx, rz, 4.4, 0.1, 0.2, IRON, yawAlong, "max", 0.03); }
  }
  const [cx, cz] = P(0, 6);
  return w.geos.length ? w.done(cx, cz) : null;
}
