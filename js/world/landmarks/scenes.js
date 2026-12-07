// js/world/landmarks/scenes.js (scene-props): one small low-poly set piece per landmark and per train halt, taken from a real Westworld
// S1/S2 scene (the episode tag lives in data/landmarks.json and in HALT_CARDS in js/train/halts.js). Props and static camp silhouettes.
// Every base sits on heightAt (seated boxes are conformed to it; posts start at heightAt - 0.05). Flat night colours, no textures.
import { ghostLife } from "./ghost-life.js";
import { wellLife } from "./well-life.js";
import { pariahHaltLife } from "./pariah-halt-life.js";
import { forlornHaltLife } from "./forlorn-halt-life.js";
import { endlineHaltLife } from "./endline-halt-life.js";
import { escalanteHaltLife } from "./escalante-halt-life.js";
import { mudasHaltLife } from "./lasmudas-halt-life.js";
import { heightAt } from "../height.js";
import { box, post, cross, mound, rock, flat, piece, groundMin, footprint, gable, disc, rng } from "./parts.js";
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
/** A thin strip conformed on both top and bottom to heightAt, for lines scratched in sloped dirt. */
function scratchedStrip(w, mx, mz, W, D, hex, yaw = 0) {
  const g = box(W, 0.04, D, mx, 0, mz, hex, yaw), pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)) + (pos.getY(i) > 0.02 ? 0.022 : -0.02));
  pos.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingBox();
  w.geos.push(g);
  for (const pt of footprint(mx, mz, W, D, yaw).slice(1)) w.foot.push(pt);
}
/** A maze drawn from thin strips: concentric squares each with a gap. */
function mazeMarks(w, x, z, size, hex, yaw = 0, th = 0.06) {
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v) => [x + u * c + v * s, z - u * s + v * c], h = size / 2;
  const seg = (u0, v0, u1, v1) => { const [mx, mz] = P((u0 + u1) / 2, (v0 + v1) / 2); scratchedStrip(w, mx, mz, Math.max(Math.abs(u1 - u0), th), Math.max(Math.abs(v1 - v0), th), hex, yaw); };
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
/** Large Ghost Nation mask on a tall pole (stylised): pale hide face, dark eye holes, nose and mouth slits, a dark and a red paint stripe, three feathers, two hide strips. The face box is symmetric so it reads from both sides; `ry` turns the face normal like box(). */
function bigMask(w, x, z, ry, h = 3.4) {
  const y = at(x, z), top = y + h, b = top - 0.8, c = Math.cos(ry), s = Math.sin(ry), U = (u) => [x + u * c, z - u * s];
  const FACE = 0xa89e86, DK = 0x0c0c10, RED = 0x8a3022, FEA = 0x2c2c34, FEB = 0xa89868, HIDE = 0x6a4a34;
  w.raw(post(0.06, 0.09, h, 5, x, y, z, DARK_WOOD), x, z);
  const put = (W, H, D, u, yy, hex, rz = 0) => { const [px, pz] = U(u); w.geos.push(box(W, H, D, px, yy, pz, hex, ry, rz)); };
  put(0.66, 0.84, 0.1, 0, b, FACE);
  put(0.16, 0.13, 0.14, -0.16, b + 0.5, DK); put(0.16, 0.13, 0.14, 0.16, b + 0.5, DK);
  put(0.07, 0.26, 0.13, 0, b + 0.2, DK); put(0.3, 0.07, 0.13, 0, b + 0.08, DK);
  put(0.07, 0.42, 0.12, -0.26, b + 0.1, DK); put(0.07, 0.42, 0.12, 0.26, b + 0.1, RED);
  put(0.68, 0.07, 0.12, 0, b + 0.72, DK);
  put(0.05, 0.6, 0.03, -0.2, b + 0.84, FEA, 0.28); put(0.05, 0.7, 0.03, 0, b + 0.84, FEB); put(0.05, 0.6, 0.03, 0.2, b + 0.84, FEA, -0.28);
  put(0.07, 0.7, 0.03, -0.2, b - 0.62, HIDE); put(0.07, 0.55, 0.03, 0.18, b - 0.47, HIDE);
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
  wellLife(w, { horse, barrel, lantern, strip: scratchedStrip }); // round 2: ranch-edge life, S1E1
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
  railBenchLife(w, x, z, top);
  return w.done(x, z);
}
/** Rail-bench "more life" (round 2): the arrival platform dressed as in S1E1 (Teddy's luggage and the Sweetwater station furniture), data rows + loops, merged into this scene's mesh (+0 draw calls).
 * Episode-sourced: S1E1 Teddy steps off the train with luggage (second case, carpet bag). Generic station dressing, not episode-specific: lantern posts, barrel, crates and mail sack, blank timetable board, boarding planks, scrub and stones.
 * Lantern heads use a bright flat vertex colour (no light source). No text anywhere. Nothing new is solid; the approach (SW of the deck) stays open. */
function railBenchLife(w, x, z, top) {
  const LAMP = 0xffd890, g = w.geos, P = (px, pz, hh, hex, rr = 0.05, y0 = null) => g.push(post(rr, rr * 1.3, hh, 6, px, y0 ?? at(px, pz), pz, hex));
  // lantern posts: [x, z, y0 (null = ground), height]: one on the deck's east corner, one at the rails, one on the approach side
  for (const [lx, lz, y0, hh] of [[x + 1.75, z + 1.7, top, 2.5], [x + 3.2, z - 3.2, null, 2.4], [x - 2.6, z + 3.0, null, 2.3]]) {
    const y = y0 ?? at(lx, lz); P(lx, lz, hh, DARK_WOOD, 0.05, y); g.push(box(0.34, 0.06, 0.34, lx, y + hh, lz, IRON), box(0.22, 0.3, 0.22, lx, y + hh + 0.06, lz, LAMP), box(0.3, 0.05, 0.3, lx, y + hh + 0.36, lz, IRON), box(0.4, 0.04, 0.04, lx + 0.2, y + hh - 0.25, lz, IRON)); }
  // deck: water barrel with lid and hoops, a second case standing by the trunk, a carpet bag, a small hand lantern
  { const bx = x + 0.1, bz = z - 1.55; g.push(post(0.3, 0.3, 0.8, 8, bx, top, bz, 0x6a4c30), box(0.62, 0.05, 0.62, bx, top + 0.8, bz, 0x8a7048, 0.4), post(0.31, 0.31, 0.06, 8, bx, top + 0.15, bz, IRON), post(0.31, 0.31, 0.06, 8, bx, top + 0.55, bz, IRON)); }
  g.push(box(0.5, 0.62, 0.2, x + 0.95, top, z - 0.45, 0x3e3a34, 0.35), box(0.06, 0.62, 0.22, x + 0.95, top, z - 0.45, IRON, 0.35), box(0.5, 0.04, 0.22, x + 0.95, top + 0.62, z - 0.45, 0x6a5238, 0.35)); // standing case
  g.push(box(0.5, 0.3, 0.3, x + 1.4, top, z + 0.2, 0x6a3a30, -0.3), box(0.34, 0.05, 0.16, x + 1.4, top + 0.3, z + 0.2, 0x3a2a20, -0.3)); // carpet bag
  g.push(box(0.12, 0.16, 0.12, x + 0.35, top, z + 1.5, 0x3a3a3e), box(0.1, 0.1, 0.1, x + 0.35, top + 0.04, z + 1.5, LAMP)); // hand lantern, lit
  // ground at the south end: stacked crates, a mail sack, a leaning plank
  for (const [dx, dz, ww, hh, yy, hex, yaw] of [[1.0, 2.8, 0.7, 0.5, 0, CRATE, 0.2], [1.1, 2.75, 0.55, 0.45, 0.5, LID, 0.5], [0.0, 3.1, 0.6, 0.45, 0, CRATE, -0.2], [-0.6, 2.6, 0.5, 0.4, 0, 0x4a3a2c, 0.1]]) g.push(box(ww, hh, ww, x + dx, at(x + dx, z + dz) + yy, z + dz, hex, yaw));
  g.push(mound(0.3, 0.45, 7, x + 2.0, at(x + 2.0, z + 2.6), z + 2.6, 0x8a7a5c), box(0.05, 1.1, 0.14, x + 1.7, at(x + 1.7, z + 3.2), z + 3.2, WOOD, 0.4, 0.25));
  // blank timetable board on two posts behind the deck (S1E1 station; no text)
  { const tx = x - 0.9, tz = z - 2.4; P(tx - 0.5, tz, 1.9, DARK_WOOD, 0.06); P(tx + 0.5, tz, 1.9, DARK_WOOD, 0.06); g.push(box(1.3, 0.8, 0.06, tx, at(tx, tz) + 1.0, tz + 0.04, 0x8a7a60), box(1.4, 0.06, 0.1, tx, at(tx, tz) + 1.8, tz + 0.04, DARK_WOOD)); }
  // plank walk from the step to the line (boarding path): flat planks across the dust, every 1.2 m
  for (let px = x + 3.6; px < 62.4; px += 1.25) { const pz = z + Math.sin(px) * 0.12; g.push(box(0.5, 0.05, 1.1, px, heightAt(px, pz) - 0.02, pz, px % 2.5 < 1.25 ? 0x5a4c3e : 0x4a3e32, 0.05 * Math.sin(px * 3))); }
  // back-edge railing (west side of the deck): posts and two rails, open at the bench so nothing blocks the way on
  for (let k = 0; k < 4; k++) { const rz = z - 1.65 + k * 1.1; P(x - 0.62, rz, 0.9, DARK_WOOD, 0.045, top); }
  g.push(box(0.06, 0.07, 1.4, x - 0.62, top + 0.82, z - 1.1, DARK_WOOD), box(0.06, 0.07, 1.4, x - 0.62, top + 0.5, z - 1.1, DARK_WOOD));
  // bench: armrests and a plank brace; a worn strap on the bag
  g.push(box(0.5, 0.05, 0.07, x - 0.15, top + 0.7, z + 1.45, DARK_WOOD), box(0.5, 0.05, 0.07, x - 0.15, top + 0.7, z - 0.25, DARK_WOOD), box(0.04, 0.1, 1.9, x - 0.15, top + 0.18, z + 0.4, DARK_WOOD));
  // two-wheeled luggage handcart south-west of the deck with a roped case on it (generic station dressing)
  { const cx = x - 3.2, cz = z - 1.6, y = at(cx, cz), ca = 0.4; g.push(box(1.3, 0.08, 0.7, cx, y + 0.4, cz, 0x6a5238, ca), box(0.06, 0.06, 1.4, cx - 0.9, y + 0.5, cz + 0.4, WOOD, ca - 0.5, 0, 0.0), box(0.9, 0.4, 0.5, cx, y + 0.48, cz, 0x3e3a34, ca), box(0.92, 0.05, 0.52, cx, y + 0.7, cz, IRON, ca), disc(0.38, 0.08, 8, cx + 0.1, y, cz + 0.42, DARK_WOOD, ca + Math.PI / 2), disc(0.38, 0.08, 8, cx + 0.1, y, cz - 0.42, DARK_WOOD, ca + Math.PI / 2)); }
  // rope coil and bucket by the barrel; a pile of spare rail ties and a lit lantern post at the line
  g.push(post(0.22, 0.22, 0.1, 8, x - 0.05, top, z - 1.0 - 0.4, 0x8a7a58), post(0.13, 0.1, 0.22, 6, x + 0.5, top, z - 1.9, 0x80808a));
  for (let k = 0; k < 4; k++) g.push(box(0.25, 0.2, 2.2, 60.6, at(60.6, -37.4) + k * 0.2, -37.4, 0x4a3a2c, 0.1 * k - 0.1), box(0.25, 0.2, 2.2, 60.9, at(60.9, -37.8) + k * 0.2, -37.8, 0x3e3226, 0.05 * k));
  { const lx = 61.6, lz = -42.2, y = at(lx, lz); P(lx, lz, 3.0, DARK_WOOD, 0.05, y); g.push(box(0.36, 0.06, 0.36, lx, y + 3.0, lz, IRON), box(0.24, 0.34, 0.24, lx, y + 3.06, lz, LAMP), box(0.32, 0.05, 0.32, lx, y + 3.4, lz, IRON)); }
  // two wagon ruts running in from the west to the platform
  for (const rz of [z + 4.6, z + 6.0]) for (let px = x - 26; px < x - 4; px += 1.6) { const q = rz + Math.sin(px * 0.2) * 0.9 - (px - x + 26) * 0.08; g.push(box(1.7, 0.03, 0.22, px, heightAt(px, q) - 0.005, q, 0x2a2018, Math.cos(px * 0.2) * 0.12)); }
  // stones and dry scrub round the platform: [dx, dz, size, kind]
  const rnd = rng(45);
  for (let i = 0; i < 64; i++) { // scrub clumps and stones within 15 m of the deck, kept off the planks, the ruts' line and the approach corner
    const dx = (rnd() - 0.5) * 30, dz = (rnd() - 0.5) * 24, px = x + dx, pz = z + dz;
    if ((dx > 1.2 && dx < 3.8 && Math.abs(dz) < 2.5) || (Math.abs(dz) < 0.8 && dx > 0) || (Math.abs(dx + 0.5) < 2.0 && Math.abs(dz) < 2.4) || Math.hypot(px - 43.1, pz + 37.4) < 2.2) continue;
    const y = at(px, pz), r = 0.18 + rnd() * 0.22;
    if (i % 3 === 0) g.push(rock(r, r * 0.7, px, y, pz, 0x625e58, dx));
    else for (let q = 0; q < 3; q++) g.push(mound(r * 1.1, r * (1.5 + q * 0.3), 6, px + (q - 1) * 0.18, at(px + (q - 1) * 0.18, pz), pz + (q % 2) * 0.12, q % 2 ? 0x3c4a34 : 0x4e5238));
  }
}
function sceneEscalante() { // S1E10: Dolores meets Arnold beneath the white church: a small door at the foot of the sunk steeple
  const w = group("scene-escalante"), [sx, sz] = ESCALANTE.steeple, x = sx, z = sz + 1.56, y = at(x, z), PEW = 0x6a5a44, PEW_DK = 0x4e4030, drift = [groundColorAt(x, z, "night"), groundColorAt(x, z, "day")];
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
  pew(x - 2.9, z + 2.4, 0.5, 0.07);
  pew(x + 4.4, z + 0.5, 0.2, -0.06);
  pew(x - 5.0, z + 3.6, 0.25, 0.05); // more pews spilled out of the church, in loose rows (S1E10 interior: plain wooden pews)
  pew(x + 7.5, z + 2.2, -0.15, -0.04);
  pew(x + 8.6, z + 0.2, 0.4, 0.05);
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
  mazeLife(w, x, z);
  return w.done(x, z);
}
/** Round 2 more-life dressing for the dig site (merged into the same scene mesh). S1E10: the dig itself (lantern by the box, pick, bucket, sack, rope, coiled rope),
 *  a horse tethered to a stake beside it (owner request; the horse is generic, not shown at the grave), boot prints from the dig up the slope to the toy table and on up the hill, dry grass and sage on the bare slope. */
function mazeLife(w, x, z) {
  const R = rng(77), [tx, tz] = MAZE_HILL.pedestal, PRINT = 0x33241b, GRASS = [0x5a5a38, 0x6a6440, 0x4c5030], SAGE = 0x58573a;
  const print = (px, pz, yaw) => w.geos.push(seated(px, pz, 0.11, 0.25, 0.05, PRINT, yaw, "max", 0.03).geo); // sunk boot print, no footing point (flat, walkable)
  // 1. boot prints, alternating feet: dig -> toy table, then from the table on up the slope toward the top
  for (const [x0, z0, x1, z1, n] of [[x - 0.9, z - 1.3, tx - 0.3, tz + 1.2, 11], [tx + 1.2, tz - 0.3, tx + 17, tz - 3.5, 22]]) {
    const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, yaw = Math.atan2(ux, uz);
    for (let i = 0; i < n; i++) { const t = (i + R() * 0.2) / n, side = i % 2 ? 0.13 : -0.13; print(x0 + (x1 - x0) * t - uz * side, z0 + (z1 - z0) * t + ux * side, yaw + (R() - 0.5) * 0.2); }
  }
  // 2. lanterns (lit, vertex colour only): one on the ground by the box, one on a post at the pit
  lantern(w, x + 0.75, at(x + 0.75, z - 0.65), z - 0.65);
  { const px = x - 1.6, pz = z + 1.3; w.raw(post(0.04, 0.05, 1.5, 5, px, at(px, pz), pz, DARK_WOOD), px, pz); w.geos.push(box(0.5, 0.04, 0.04, px + 0.2, at(px, pz) + 1.5, pz, DARK_WOOD)); lantern(w, px + 0.4, at(px, pz) + 1.12, pz); }
  // 3. tools and gear from the dig
  { const bx = x + 2.1, bz = z - 0.3; w.raw(post(0.17, 0.14, 0.3, 8, bx, at(bx, bz), bz, IRON), bx, bz); w.geos.push(box(0.04, 0.3, 0.04, bx + 0.17, at(bx, bz) + 0.15, bz, IRON, 0, 0.9)); } // bucket with its bail
  { const pxx = x + 1.7, pzz = z + 1.6, y = at(pxx, pzz); w.raw(post(0.03, 0.035, 1.3, 5, pxx, y + 0.05, pzz, WOOD, 1.1), pxx, pzz); w.geos.push(box(0.5, 0.06, 0.06, pxx - 0.5, y + 0.55, pzz, IRON, 0, -0.55)); } // pick laid against the spoil
  { const sx = x + 2.8, sz = z + 0.9; w.raw(mound(0.38, 0.34, 8, sx, at(sx, sz), sz, BAG), sx, sz); w.geos.push(box(0.2, 0.06, 0.2, sx, at(sx, sz) + 0.3, sz, DARK_WOOD)); } // sack tied at the neck
  for (const [u, v] of [[-2.4, 0.2], [-2.7, 0.55]]) w.raw(post(0.22 - 0.03 * (u + 2.7), 0.24, 0.14, 8, x + u, at(x + u, z + v), z + v, 0x6a5a40), x + u, z + v); // coiled rope
  // 4. a horse tethered to a stake on the flat west of the dig, saddle blanket on, rope to the halter
  { const hx = x - 5.2, hz = z + 2.4, sx = hx + 1.5, sz = hz - 1.2; horse(w, hx, hz, 2.6, 0x3e2c20, 0x7a3a30);
    w.raw(post(0.05, 0.06, 0.9, 5, sx, at(sx, sz), sz, DARK_WOOD), sx, sz); w.geos.push(box(1.3, 0.025, 0.025, sx - 0.55, at(sx, sz) + 0.82, sz + 0.6, 0x6a5a40, -0.46));
    for (const [u, v] of [[-0.2, 0.5], [0.3, 0.9]]) w.geos.push(box(0.5, 0.18, 0.2, hx + u, at(hx, hz) + 1.18, hz + v - 0.4, BAG, 0.4)); } // saddlebags
  // 5. dry grass and sage scattered over the bare ground, kept off the dig, the table and the path between them
  const nearPath = (px, pz) => { const ax = x - tx, az = z - tz, t = Math.max(0, Math.min(1, ((px - tx) * ax + (pz - tz) * az) / (ax * ax + az * az))); return Math.hypot(px - tx - ax * t, pz - tz - az * t) < 1.6; };
  for (let i = 0, n = 0; i < 400 && n < 55; i++) {
    const px = x - 14 + R() * 38, pz = z - 12 + R() * 22;
    if (Math.hypot(px - x, pz - z) < 3.6 || Math.hypot(px - tx, pz - tz) < 2.2 || nearPath(px, pz) || Math.hypot(px - (tx - 7), pz - tz) < 5 || Math.hypot(px - (x - 5.2), pz - (z + 2.4)) < 2.2 || heightAt(px, pz) - heightAt(x, z) > 7) continue;
    n++; const y = at(px, pz), c = GRASS[n % 3];
    if (n % 7 === 0) { w.geos.push(mound(0.55 + R() * 0.2, 0.5, 7, px, y, pz, SAGE), mound(0.35, 0.34, 6, px + 0.4, y, pz + 0.2, SAGE)); continue; } // sage
    for (let k = 0; k < 4; k++) w.geos.push(box(0.05, 0.35 + R() * 0.25, 0.05, px + (R() - 0.5) * 0.4, y, pz + (R() - 0.5) * 0.4, c, R() * 3, (R() - 0.5) * 0.5));
    if (n % 5 === 0) w.geos.push(rock(0.22 + R() * 0.15, 0.3, px + 0.5, y, pz - 0.3, 0x6a665c, R() * 3));
  }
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
/** Lit lantern standing or hanging at y: warm bright body (vertex colour only), dark cap and base. */
function lantern(w, x, y, z) {
  w.geos.push(box(0.2, 0.05, 0.2, x, y, z, IRON), box(0.15, 0.26, 0.15, x, y + 0.05, z, 0xffd27a), box(0.2, 0.05, 0.2, x, y + 0.31, z, IRON), box(0.03, 0.12, 0.03, x, y + 0.36, z, IRON));
}
/** Static low-poly horse along local +u (head at +u); yaw turns it. Legs seated on the ground. */
function horse(w, x, z, yaw, hex = 0x4a3426, blanket = 0x7a3a30) {
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v) => [x + u * c + v * s, z - u * s + v * c], y0 = groundMin(footprint(x, z, 1.7, 0.5, yaw)) - 0.05, DK = 0x241a14;
  for (const [u, v] of [[-0.55, -0.17], [-0.55, 0.17], [0.55, -0.17], [0.55, 0.17]]) { const [px, pz] = P(u, v); w.raw(box(0.12, 0.95, 0.12, px, at(px, pz), pz, hex, yaw), px, pz); }
  const m = (u, v, y, W, H, D, col, rz = 0) => { const [px, pz] = P(u, v); w.geos.push(box(W, H, D, px, y0 + y, pz, col, yaw, rz)); };
  m(0, 0, 0.85, 1.5, 0.56, 0.5, hex); m(0, 0, 1.41, 0.5, 0.05, 0.48, blanket); m(0.82, 0, 1.15, 0.28, 0.7, 0.24, hex, -0.5); m(1.22, 0, 1.62, 0.5, 0.2, 0.2, hex, -0.35); m(0.98, 0, 1.3, 0.1, 0.5, 0.06, DK, -0.5);
  m(-0.8, 0, 0.7, 0.1, 0.65, 0.12, DK, 0.3); m(1.06, -0.09, 1.78, 0.06, 0.14, 0.05, DK); m(1.06, 0.09, 1.78, 0.06, 0.14, 0.05, DK);
}
/** Chair at (x,z) facing local +u of yaw. */
function chair(w, x, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw), y = groundMin(footprint(x, z, 0.4, 0.4, yaw)) - 0.05, P = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  for (const [u, v] of [[-0.17, -0.17], [-0.17, 0.17], [0.17, -0.17], [0.17, 0.17]]) { const [px, pz] = P(u, v); w.raw(box(0.05, 0.45, 0.05, px, at(px, pz), pz, DARK_WOOD, yaw), px, pz); }
  w.geos.push(box(0.4, 0.05, 0.4, x, y + 0.45, z, WOOD, yaw)); const [bx, bz] = P(-0.19, 0); w.geos.push(box(0.04, 0.45, 0.4, bx, y + 0.5, bz, DARK_WOOD, yaw));
}
/** A card table with felt, chairs, cards, chips, a bottle and a lantern. */
function cardTable(w, x, z, yaw) {
  const top = table(w, x, z, 1.3, 1.3, 0x2f5a3a, yaw), c = Math.cos(yaw), s = Math.sin(yaw);
  for (const [u, v, a] of [[-1.05, 0, 0], [1.05, 0, Math.PI], [0, -1.05, -Math.PI / 2], [0, 1.05, Math.PI / 2]]) chair(w, x + u * c + v * s, z - u * s + v * c, yaw + a);
  for (const [u, v, r] of [[-0.35, -0.2, 0.3], [-0.18, -0.25, -0.2], [0.3, 0.3, 0.8], [0.05, 0.1, 0.1]]) w.geos.push(box(0.1, 0.01, 0.15, x + u * c + v * s, top + 0.005, z - u * s + v * c, 0xe8e0c8, yaw + r));
  for (const [u, v, col] of [[0.35, -0.3, 0xa63c38], [0.38, -0.25, 0xa63c38], [0.3, -0.28, 0xd8d4c8]]) w.geos.push(post(0.04, 0.04, 0.03, 6, x + u * c + v * s, top, z - u * s + v * c, col));
  w.geos.push(post(0.05, 0.05, 0.22, 6, x - 0.45 * c + 0.4 * s, top, z + 0.45 * s + 0.4 * c, 0x3a5a3a), post(0.02, 0.03, 0.08, 6, x - 0.45 * c + 0.4 * s, top + 0.22, z + 0.45 * s + 0.4 * c, 0x3a5a3a));
  lantern(w, x + 0.4 * c - 0.4 * s, top, z - 0.4 * s - 0.4 * c);
}
/** Plain false-front store facing -z: body, taller front plate, awning on two posts, door, windows (warm when lit), a lantern, a barrel and crates. */
function shop(w, x, z, W, H, hex, i) {
  const k = wall(w, x, z, W, 3, H, hex), y = k.y, f = z - 1.5, a = 0x5a4a3a;
  w.geos.push(box(W + 0.1, 1, 0.14, x, y + H, f, hex), box(W, 0.08, 1.3, x, y + 2.5, f - 0.65, a), box(0.9, 1.8, 0.05, x, y, f - 0.03, 0x2a2018));
  for (const u of [-1, 1]) w.geos.push(box(0.7, 0.7, 0.05, x + u * 1.15, y + 1, f - 0.03, i % 2 ? 0x2a2a30 : 0xb08a4a), post(0.05, 0.05, 2.5, 5, x + u * (W / 2 - 0.1), y, f - 1.3, DARK_WOOD));
  lantern(w, x + 0.9, y + 1.95, f - 1.2); barrel(w, x - W / 2 + 0.6, f - 0.8); if (i % 2) crates(w, x + W / 2 - 0.9, f - 0.8, 0.1); else barrel(w, x + W / 2 - 0.5, f - 0.7);
}
/** Fire ring: stones, glowing embers, flames, crossed logs; optional kettle tripod and a static smoke column. */
function fireRing(w, x, z, smoke = true, tripod = true) {
  const y = at(x, z);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, sx = x + Math.cos(a) * 0.6, sz = z + Math.sin(a) * 0.6; w.raw(box(0.24, 0.18, 0.24, sx, at(sx, sz), sz, STONE, a), sx, sz); }
  w.geos.push(box(0.8, 0.08, 0.8, x, y + 0.02, z, 0x24201c), box(0.5, 0.1, 0.5, x, y + 0.08, z, 0xff7a2a, 0.4), box(0.7, 0.1, 0.1, x, y + 0.14, z, 0x3a2a1c, 0.5), box(0.7, 0.1, 0.1, x, y + 0.14, z, 0x3a2a1c, -0.6), mound(0.24, 0.55, 6, x, y + 0.2, z, 0xffc060), mound(0.14, 0.4, 5, x + 0.1, y + 0.2, z, 0xfff0a0));
  if (tripod) { for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; w.geos.push(post(0.02, 0.03, 1.5, 4, x + Math.cos(a) * 0.45, y, z + Math.sin(a) * 0.45, IRON, -Math.cos(a) * 0.3, 0)); } w.geos.push(post(0.2, 0.17, 0.26, 8, x, y + 0.72, z, 0x2c2c32)); }
  if (smoke) for (let i = 0; i < 3; i++) w.geos.push(post(0.34 - i * 0.09, 0.22 - i * 0.05, 0.75, 6, x + 0.1 + i * 0.35, y + 1.5 + i * 0.7, z + i * 0.15, [0x74747a, 0x66666d, 0x585860][i], 0.15, 0.2));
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
  // ROUND 2 "more life" (S1E5 Contrapasso: a lawless town of bandits, card tables, saloons; Union soldiers at the gate)
  lantern(w, x - 4.2 - 0.3, at(x - 4.2, 250) + 3.4, 250.4); lantern(w, x + 4.2 + 0.3, at(x + 4.2, 250) + 3.4, 250.4); // arch lanterns
  { const bx = x - 2.6, bz = 246.6, y = at(bx, bz); // gate brazier: iron bowl on a tripod, embers
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; w.geos.push(post(0.02, 0.03, 0.9, 4, bx + Math.cos(a) * 0.3, y, bz + Math.sin(a) * 0.3, IRON, -Math.cos(a) * 0.3, 0)); }
    w.geos.push(post(0.4, 0.2, 0.22, 8, bx, y + 0.85, bz, 0x2c2c32), box(0.5, 0.06, 0.5, bx, y + 1.05, bz, 0xff7a2a, 0.4), mound(0.2, 0.5, 6, bx, y + 1.08, bz, 0xffc060)); w.foot.push([bx, bz]); }
  fireRing(w, x + 5.2, 251.2); // the soldiers' camp fire by the tent
  for (const [lx, lz, a] of [[x + 3.3, 253.2, 0.2], [x + 5.6, 248.7, 1.5]]) { w.raw(post(0.2, 0.2, 1.3, 7, lx, at(lx, lz) + 0.2, lz, DARK_WOOD, Math.PI / 2, a), lx, lz); } // log seats
  // hitching rail with three horses and a water trough, hay, in the arrival sight line
  { const rx = x + 4.2, rz = 260.7;
    for (const k of [-2.2, 2.2]) w.raw(box(0.14, 1.2, 0.14, rx, at(rx, rz + k), rz + k, DARK_WOOD), rx, rz + k);
    w.geos.push(box(0.1, 0.1, 4.6, rx, at(rx, rz) + 1.0, rz, WOOD));
    horse(w, rx - 0.9, rz - 1.2, Math.PI / 2, 0x4a3426); horse(w, rx - 0.9, rz + 1.0, Math.PI / 2, 0x6a5848, 0x3a5a7a); horse(w, rx + 0.9, rz + 0.2, -Math.PI / 2, 0x2e2622, 0x8a6a3a);
    const tx = rx - 0.9, tz = rz + 3.7; for (const [px, pz, W, D] of [[tx, tz - 0.2, 1.6, 0.07], [tx, tz + 0.2, 1.6, 0.07], [tx - 0.8, tz, 0.07, 0.47], [tx + 0.8, tz, 0.07, 0.47]]) wall(w, px, pz, W, D, 0.4, DARK_WOOD, 0, "max", 0.05);
    wall(w, tx, tz, 1.5, 0.4, 0.04, 0x14161c, 0, "max", 0.05);
    wall(w, rx + 1.7, rz + 2.9, 0.9, 0.5, 0.45, 0xa89860, 0.2); wall(w, rx + 2.2, rz + 3.3, 0.7, 0.45, 0.4, 0x988850, -0.3); } // hay
  // a row of plain false-front stores behind the arch, a lantern string over the street in front of them
  [[x + 8.6, 2.8, 0x8a8070], [x + 12.4, 3.2, 0x7a6a58], [x + 16.2, 2.7, 0x8e7e66]].forEach(([sx, H, c], i) => shop(w, sx, 262, 3.5, H, c, i));
  for (const px of [x + 6.8, x + 18.2]) w.raw(post(0.06, 0.06, 3.4, 5, px, at(px, 258.4), 258.4, DARK_WOOD), px, 258.4);
  w.geos.push(box(11.4, 0.03, 0.03, x + 12.5, at(x + 13, 258.4) + 3.3, 258.4, IRON)); for (let i = 0; i < 4; i++) lantern(w, x + 8.4 + i * 3, at(x + 8.4 + i * 3, 258.4) + 2.75, 258.4);
  // supply wagon beside the shelter
  { const wx = x + 3.6, wz = 270, y0 = groundMin(footprint(wx, wz, 2.8, 1.5)) - 0.05;
    w.geos.push(box(2.8, 0.18, 1.4, wx, y0 + 0.75, wz, DARK_WOOD), box(2.8, 0.4, 0.08, wx, y0 + 0.93, wz - 0.66, WOOD), box(2.8, 0.4, 0.08, wx, y0 + 0.93, wz + 0.66, WOOD), box(0.08, 0.4, 1.4, wx - 1.36, y0 + 0.93, wz, WOOD), box(0.08, 0.4, 1.4, wx + 1.36, y0 + 0.93, wz, WOOD), box(0.12, 0.12, 1.9, wx + 0.8, y0 + 0.45, wz, IRON), box(0.12, 0.12, 1.9, wx - 0.8, y0 + 0.45, wz, IRON), box(2.4, 0.1, 0.1, wx + 3.1, y0 + 0.5, wz, DARK_WOOD));
    for (const [u, k] of [[-0.8, -0.95], [-0.8, 0.95], [0.8, -0.95], [0.8, 0.95]]) { for (let i = 0; i < 4; i++) w.geos.push(box(1.0, 0.07, 0.07, wx + u, at(wx + u, wz + k) + 0.5, wz + k, DARK_WOOD, 0, (i * Math.PI) / 4)); w.foot.push([wx + u, wz + k]); }
    w.geos.push(post(0.28, 0.28, 0.5, 8, wx - 0.8, y0 + 0.93, wz, DARK_WOOD), mound(0.5, 0.2, 8, wx - 0.8, y0 + 1.43, wz, LID), post(0.3, 0.26, 0.4, 7, wx + 0.1, y0 + 0.93, wz - 0.2, 0x8a7a5a), mound(0.3, 0.14, 7, wx + 0.1, y0 + 1.33, wz - 0.2, 0x8a7a5a), box(0.5, 0.35, 0.8, wx + 0.8, y0 + 0.93, wz + 0.2, 0x8a7a5a, 0.3)); }
  // card tables with lanterns in the street in front of the shelter, a blank notice board
  cardTable(w, x + 11.4, 257, 0.3); cardTable(w, x + 15.2, 256.4, -0.4);
  lantern(w, x + 7.35, at(x + 7.35, 268.5) + 2.0, 268.5); lantern(w, 422.9, at(422.9, 272.4) + 0.1, 272.4); // lantern hung on the shelter front post, one at the hut door step
  { const nx = x - 3.6, nz = 259;
    for (const k of [-0.9, 0.9]) w.raw(box(0.1, 2.0, 0.1, nx, at(nx, nz + k), nz + k, DARK_WOOD), nx, nz + k);
    w.geos.push(box(0.06, 1.1, 1.9, nx, at(nx, nz) + 0.9, nz, WOOD), box(0.02, 0.4, 0.3, nx - 0.04, at(nx, nz) + 1.4, nz - 0.5, 0xd8d0b8, 0, 0.1), box(0.02, 0.35, 0.28, nx - 0.04, at(nx, nz) + 1.1, nz + 0.1, 0xc8c0a8, 0, -0.1), box(0.02, 0.3, 0.25, nx - 0.04, at(nx, nz) + 1.5, nz + 0.5, 0xd8d0b8, 0, 0.05)); }
  // wagon ruts down the street
  for (let k = 0; k < 4; k++) for (const sx of [-0.9, 0.9]) thin(w, x - 0.4 + sx + (k % 2) * 0.15, 258 + k * 6.5, 0.14, 6.2, 0x5a3838, 0.03 * (k - 1.5), 0.02);
  return w.done(x, z);
}
function sceneMudas() { // S1E4: the maze drawn in the dirt by the fountain; S1E2: the cafe table. Round 2: hitching rail, cook fire, jugs, crates, barrels, sacks
  const w = group("scene-las-mudas"), [x, z] = SCENE_SPOTS["las-mudas"];
  mazeMarks(w, x, z, 2.6, DIRT, 0.2, 0.11);
  scratchedStrip(w, x + 1.85, z + 1.35, 1.3, 0.05, 0x7a6244, 0.7); // the stick that drew it, lying flat on the dirt
  { const tx = MUDAS.x - 4.2, tz = MUDAS.z - 2.6, top = table(w, tx, tz, 1.1, 1.1, WOOD, 0.3);
    for (const [u, v] of [[-1, 0], [1, 0.2]]) { const sx = tx + u * 0.85, sz = tz + v, sy = at(sx, sz); w.raw(post(0.18, 0.2, 0.42, 6, sx, sy, sz, DARK_WOOD), sx, sz); w.geos.push(box(0.38, 0.05, 0.38, sx, sy + 0.42, sz, WOOD, 0.3)); }
    w.geos.push(post(0.05, 0.05, 0.09, 6, tx - 0.12, top, tz + 0.05, 0x8a7a62), post(0.05, 0.05, 0.09, 6, tx + 0.15, top, tz - 0.1, 0x8a7a62), post(0.04, 0.05, 0.22, 6, tx + 0.05, top, tz + 0.12, 0x263822)); } // two cups and a bottle
  for (const [jx, jz, r] of [[MUDAS.x + 2.2, MUDAS.z - 1.9, 0.2], [MUDAS.x + 2.7, MUDAS.z - 1.4, 0.16], [MUDAS.x + 2.3, MUDAS.z - 1.2, 0.14], [MUDAS.x + 6.9, MUDAS.z - 1.4, 0.18], [MUDAS.x - 3.6, MUDAS.z - 7.8, 0.19]]) { // clay water jugs
    const y = at(jx, jz); w.raw(post(r * 0.6, r, r * 2.1, 8, jx, y, jz, CLAY), jx, jz); w.geos.push(mound(r * 0.6, r * 0.5, 8, jx, y + r * 2.1, jz, CLAY));
  }
  { const tx = MUDAS.x - 4.4, tz = MUDAS.z + 1.8; // plank water trough + hitching rail beside it
    for (const [px, pz, W, D] of [[tx, tz - 0.2, 1.8, 0.07], [tx, tz + 0.2, 1.8, 0.07], [tx - 0.9, tz, 0.07, 0.47], [tx + 0.9, tz, 0.07, 0.47]]) wall(w, px, pz, W, D, 0.4, DARK_WOOD, 0, "max", 0.05);
    wall(w, tx, tz, 1.7, 0.4, 0.04, 0x1b2b38, 0, "max", 0.05);
    const hz = tz + 0.65;
    for (const u of [-1.2, 1.2]) w.raw(post(0.06, 0.08, 1.25, 5, tx + u, at(tx + u, hz), hz, DARK_WOOD), tx + u, hz);
    w.geos.push(box(2.7, 0.09, 0.09, tx, at(tx, hz) + 1.05, hz, WOOD)); }
  { const fx = MUDAS.x - 1.5, fz = MUDAS.z - 6.2, y = at(fx, fz); // cook fire with stone ring, embers, iron kettle, and firewood
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, sx = fx + Math.cos(a) * 0.65, sz = fz + Math.sin(a) * 0.65; w.geos.push(rock(0.2, 0.18, sx, at(sx, sz), sz, STONE, a)); w.foot.push([sx, sz]); }
    w.geos.push(flat(fx - 0.42, fz - 0.42, fx + 0.42, fz + 0.42, y + 0.03, 0xd85820), flat(fx - 0.25, fz - 0.25, fx + 0.25, fz + 0.25, y + 0.04, 0xf08830));
    w.geos.push(post(0.06, 0.07, 0.65, 5, fx - 0.18, y + 0.04, fz, DARK_WOOD, 1.2, 0.4), post(0.06, 0.07, 0.65, 5, fx + 0.15, y + 0.04, fz + 0.08, DARK_WOOD, -1.2, 2.1));
    w.geos.push(post(0.2, 0.22, 0.24, 7, fx, y + 0.14, fz, IRON)); // iron kettle over coals
    for (const [lx, lz, ly] of [[fx + 1.1, fz - 0.3, 0.2], [fx + 1.25, fz - 0.1, 0.35]]) wall(w, lx, lz, 0.7, 0.14, 0.14, DARK_WOOD, ly); }
  crates(w, MUDAS.x + 6.8, MUDAS.z - 2.2, 0.35);
  { const bx = MUDAS.x + 7.5, bz = MUDAS.z - 3.3, by = at(bx, bz); // iron-hooped barrel + grain sacks
    w.raw(post(0.28, 0.28, 0.85, 8, bx, by, bz, DARK_WOOD), bx, bz); w.geos.push(post(0.295, 0.295, 0.05, 8, bx, by + 0.18, bz, IRON), post(0.295, 0.295, 0.05, 8, bx, by + 0.62, bz, IRON)); }
  for (const [sx, sz, r] of [[MUDAS.x - 1.5, MUDAS.z + 7.1, 0.32], [MUDAS.x - 2.0, MUDAS.z + 7.4, 0.28]]) {
    w.geos.push(mound(r, 0.42, 6, sx, at(sx, sz), sz, BAG)); w.foot.push([sx, sz]);
  }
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
    w.raw(post(0.3, 0.3, 0.9, 8, bx, y, bz, DARK_WOOD), bx, bz); w.geos.push(post(0.315, 0.315, 0.05, 8, bx, y + 0.18, bz, IRON), post(0.315, 0.315, 0.05, 8, bx, y + 0.65, bz, IRON), mound(0.3, 0.025, 8, bx, y + 0.9, bz, LID)); }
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
function sceneEndline() { // S1E7: Ghost Nation masks on poles at the park edge, buffer stop; Round 2: cairns, watch-fire + smoke, survey transit, rail-crew stores, spare ties, bench, lanterns, scrub
  const w = group("scene-end-of-the-line"), F = endlineFrame(), { dx, dz, tx, tz } = F, yawD = Math.atan2(-dz, dx), yawL = yawD + 0.5 * Math.PI;
  const face = (side) => { const nx = side * 0.87 * tx - 0.5 * dx, nz = side * 0.87 * tz - 0.5 * dz; return Math.atan2(nx, nz); }; // inward, turned toward the approach
  [-9, -5.5, -2, 1.5].forEach((v, i) => [-1, 1].forEach((side, k) => {
    const [px, pz] = F.at(side * 3.4, v);
    bigMask(w, px, pz, face(side), 3.3 + ((i + k) % 3) * 0.2);
    // Stone cairn around each pole base (S1E7)
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * TAU + i * 0.5, sx = px + Math.cos(a) * 0.28, sz = pz + Math.sin(a) * 0.28;
      w.raw(rock(0.18, 0.16, sx, at(sx, sz) - 0.02, sz, STONE, a), sx, sz);
    }
  }));
  // Conformed trodden path between the pole rows and standing pad at the rail (no stepped slab edges)
  [-8.5, -5.5, -2.5, 0.3].forEach((v, i) => { const [px, pz] = F.at(0.15 * (i % 2), v); scratchedStrip(w, px, pz, 1.8, 2.8, 0x4a3a2e, yawL); });
  { const [px, pz] = F.at(0, 2.0); scratchedStrip(w, px, pz, 5.4, 1.7, 0x4a3a2e, yawL); }
  // Dark gravel ballast strip under the rail stub (u = -18..10, clear of the buffer stop)
  for (let u = -18; u <= 10; u += 4) { const [px, pz] = F.at(u, F.stubV); scratchedStrip(w, px, pz, 4.1, 2.2, 0x3a3430, yawL); }
  // Rocks along the ridge and by the rail
  [[-7.2, 1.8, 0.7, 0.8], [7.6, 1.2, 0.6, 0.65], [-8.6, -1.4, 0.45, 0.5], [6.4, -2.2, 0.4, 0.45],
    [-4.8, 4.1, 0.55, 0.5], [4.5, 4.2, 0.5, 0.48], [11.2, 3.6, 0.85, 0.9]].forEach(([u, v, r, hh], i) => {
    const [px, pz] = F.at(u, v); w.raw(rock(r, hh, px, at(px, pz) - 0.05, pz, 0x58504a, i * 1.7), px, pz);
  });
  { // Buffer stop where the line ends at the foot of the rock + lantern post (S1E7)
    const [bx, bz] = F.at(15.6, F.stubV), by = at(bx, bz);
    for (const side of [-0.85, 0.85]) { const [px, pz] = F.at(15.6, F.stubV + side); w.raw(post(0.12, 0.15, 1.05, 6, px, at(px, pz), pz, DARK_WOOD), px, pz); }
    w.geos.push(box(0.34, 0.3, 2.3, bx, by + 0.6, bz, 0x2e2822, yawL), box(0.36, 0.08, 2.3, bx, by + 0.92, bz, 0x6a3a2c, yawL));
    const [sx, sz] = [bx + tx * 0.9, bz + tz * 0.9];
    w.geos.push(box(0.5, 0.2, 2.1, sx, at(sx, sz), sz, 0x2e2822, yawL));
    const [lx, lz] = F.at(14.6, F.stubV - 1.4), ly = at(lx, lz);
    w.raw(post(0.05, 0.06, 1.9, 5, lx, ly, lz, DARK_WOOD), lx, lz);
    w.geos.push(box(0.35, 0.05, 0.05, lx + dx * 0.14, ly + 1.82, lz + dz * 0.14, IRON, yawL));
    lantern(w, lx + dx * 0.24, ly + 1.44, lz + dz * 0.24);
  }
  // Lit lanterns on the two end posts of the lookout rail (S1E7 night visibility)
  for (const u of [-F.railHalf, F.railHalf]) {
    const [px, pz] = F.at(u, F.railV), py = at(px, pz);
    w.raw(post(0.05, 0.06, 1.95, 5, px, py, pz, DARK_WOOD), px, pz);
    w.geos.push(box(0.34, 0.05, 0.05, px - dx * 0.15, py + 1.88, pz - dz * 0.15, IRON, yawL));
    lantern(w, px - dx * 0.26, py + 1.5, pz - dz * 0.26);
  }
  // Wooden overlook bench just inside the rail (west of center path) with hat & canteen (S1E7)
  { const [bx, bz] = F.at(-1.8, 1.9), by = groundMin(footprint(bx, bz, 1.7, 0.5, yawL)) - 0.05;
    for (const u of [-0.65, 0.65]) { const [lx, lz] = F.at(-1.8 + u, 1.9); w.raw(post(0.05, 0.06, by + 0.45 - at(lx, lz), 5, lx, at(lx, lz), lz, DARK_WOOD), lx, lz); }
    w.geos.push(box(1.65, 0.07, 0.46, bx, by + 0.45, bz, WOOD, yawL));
    hat(w, bx - tx * 0.35, by + 0.52, bz - tz * 0.35, HAT, 0.24);
    w.geos.push(post(0.11, 0.11, 0.09, 8, bx + tx * 0.38, by + 0.52, bz + tz * 0.38, 0x5c5848, Math.PI / 2, yawL));
  }
  // Ghost Nation boundary watch-fire with static smoke, kettle tripod, log seats & firewood (S1E7 / S2E8)
  { const [fx, fz] = F.at(-6.2, -3.8);
    fireRing(w, fx, fz, true, true);
    for (const [du, dv, rYaw] of [[-1.3, 0.4, yawD + 0.3], [0.4, -1.35, yawL - 0.2]]) {
      const [lx, lz] = F.at(-6.2 + du, -3.8 + dv);
      wall(w, lx, lz, 1.35, 0.28, 0.26, DARK_WOOD, rYaw, null, 0.04);
    }
    for (let i = 0; i < 4; i++) {
      const [wx, wz] = F.at(-7.5 + (i % 2) * 0.22, -2.5 + Math.floor(i / 2) * 0.22);
      w.raw(post(0.07, 0.08, 0.9, 5, wx, at(wx, wz), wz, WOOD, 0.15, yawD + i * 0.3), wx, wz);
    }
    // Leaning spears & hide shield on a wooden stand beside the watch-fire (S2E8 / S1E7)
    const [sx, sz] = F.at(-7.8, -4.6), sy = at(sx, sz);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.3, lx = sx + Math.cos(a) * 0.28, lz = sz + Math.sin(a) * 0.28;
      w.raw(post(0.02, 0.026, 2.2, 5, lx, at(lx, lz), lz, DARK_WOOD, -0.15, Math.atan2(sz - lz, lx - sx)), lx, lz);
    }
    w.raw(post(0.04, 0.05, 1.05, 5, sx + 0.6, at(sx + 0.6, sz), sz, DARK_WOOD), sx + 0.6, sz);
    w.geos.push(box(0.52, 0.52, 0.06, sx + 0.6, sy + 0.38, sz + 0.05, BAG, yawD, 0, -0.15));
  }
  // Surveyor's tripod & brass transit by the east end of the lookout rail (S1E7)
  { const [tx0, tz0] = F.at(4.8, 2.1), ty0 = at(tx0, tz0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4, lx = tx0 + Math.cos(a) * 0.42, lz = tz0 + Math.sin(a) * 0.42;
      w.raw(post(0.025, 0.032, 1.42, 5, lx, at(lx, lz), lz, DARK_WOOD, -0.26, Math.atan2(tz0 - lz, lx - tx0)), lx, lz);
    }
    w.geos.push(box(0.24, 0.06, 0.24, tx0, ty0 + 1.32, tz0, IRON, yawL),
      post(0.05, 0.05, 0.42, 8, tx0, ty0 + 1.42, tz0, 0x9c8248, Math.PI / 2, yawD));
  }
  // Rail-crew supply crates, water barrel, burlap sacks, coiled rope, pickaxe, shovel & lantern (S1E7)
  { const [cx, cz] = F.at(4.8, -0.8);
    crates(w, cx, cz, yawL + 0.15);
    lantern(w, cx + 0.22, at(cx, cz) + 0.91, cz - 0.1);
    const [bx, bz] = F.at(5.8, -1.1); barrel(w, bx, bz, DARK_WOOD);
    for (const [su, sv, syw] of [[5.3, -1.7, 0.2], [5.7, -1.6, -0.4]]) {
      const [sx, sz] = F.at(su, sv); wall(w, sx, sz, 0.55, 0.36, 0.24, 0x7c6e54, yawL + syw, null, 0.03);
    }
    const [rx, rz] = F.at(4.2, -1.4), ry = at(rx, rz);
    w.raw(post(0.24, 0.24, 0.12, 8, rx, ry, rz, 0x8a7858), rx, rz); // coiled rope
    const [px, pz] = F.at(4.3, -0.4), py = at(px, pz); // leaning shovel & pickaxe
    w.raw(post(0.022, 0.025, 1.25, 5, px, py, pz, WOOD, 0.22, yawL), px, pz);
    w.geos.push(box(0.22, 0.26, 0.03, px + tx * 0.12, py + 0.08, pz + tz * 0.12, IRON, yawL, 0.22));
  }
  // Stacked spare railroad ties & leaning broken wagon wheel east of the overlook (S1E7)
  { for (let row = 0; row < 2; row++) for (let k = 0; k < 3 - row; k++) {
      const [ux, uz] = F.at(7.2 + (k - (2 - row) * 0.5) * 0.42, 2.2);
      if (row === 0) wall(w, ux, uz, 0.32, 1.75, 0.16, DARK_WOOD, yawL, null, 0.03);
      else w.geos.push(box(0.32, 0.16, 1.75, ux, at(ux, uz) + 0.16, uz, DARK_WOOD, yawL));
    }
    const [wx, wz] = F.at(9.5, 2.8), wy = at(wx, wz);
    w.raw(post(0.52, 0.52, 0.08, 10, wx, wy + 0.45, wz, WOOD, Math.PI / 2 - 0.25, yawD), wx, wz);
    for (let s = 0; s < 4; s++) w.geos.push(box(0.05, 0.96, 0.05, wx, wy + 0.02, wz, DARK_WOOD, yawD, s * Math.PI / 4));
  }
  // Hitching rail, water trough & tethered horse outside the west pole row (S1E7 riders at the park border)
  { const [hx, hz] = F.at(-6.6, -7.2);
    for (const u of [-1.1, 1.1]) { const [px, pz] = F.at(-6.6 + u, -7.2); w.raw(post(0.06, 0.08, 1.25, 5, px, at(px, pz), pz, DARK_WOOD), px, pz); }
    w.geos.push(box(2.4, 0.09, 0.09, hx, at(hx, hz) + 1.02, hz, WOOD, yawL));
    const [tx1, tz1] = F.at(-6.6, -8.2); wall(w, tx1, tz1, 1.6, 0.48, 0.4, WOOD, yawL);
    const [hrx, hrz] = F.at(-6.8, -6.1); horse(w, hrx, hrz, yawD + 0.35, 0x5c3824, 0x7a3a30);
  }
  // Desert agave/scrub clusters breaking up the bare dirt outside the walking path
  const scrub = [[-5.6, -7.2], [-6.8, -1.2], [-7.5, 1.0], [-4.8, -8.5], [5.4, -5.8], [6.8, -4.2], [8.2, -1.8], [10.4, 0.5], [12.5, 2.2], [-9.2, -5.5], [-8.8, -2.5], [6.2, 0.8], [9.0, -3.5], [11.5, 4.2]];
  scrub.forEach(([u, v], idx) => {
    const [sx, sz] = F.at(u, v), sy = at(sx, sz), col = idx % 2 ? 0x3e5434 : 0x526042;
    w.foot.push([sx, sz]);
    for (let b = 0; b < 5; b++) {
      const a = (b / 5) * TAU + idx * 0.7;
      w.geos.push(box(0.11, 0.48 + (b % 2) * 0.12, 0.05, sx + Math.cos(a) * 0.12, sy, sz + Math.sin(a) * 0.12, col, a, 0.42));
    }
  });
  const [cx, cz] = F.at(0, -2);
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
    w.raw(post(0.035, 0.05, 1.9, 5, lx, at(lx, lz), lz, DARK_WOOD, 0.5, Math.atan2(fz - lz, lx - fx)), lx, lz);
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
  ghostLife(w);
  return w.done(sx, sz);
}

export const SCENES = Object.freeze([["dry-well", sceneDryWell], ["rail-bench", sceneRailBench], ["escalante", sceneEscalante], ["maze-hill", sceneMazeHill], ["cemetery", sceneCemetery],
  ["pariah", scenePariah], ["las-mudas", sceneMudas], ["fort-forlorn-hope", sceneFort], ["end-of-the-line", sceneEndline], ["ghost-nation", sceneGhost]]);
export const SCENE_BUDGET = 420;
export const SCENE_CAPS = Object.freeze({ pariah: 3890, "ghost-nation": 2937, "end-of-the-line": 3400, "maze-hill": 3600, "rail-bench": 2300, "dry-well": 4000, "escalante-halt": 4000, "mudas-halt": 4700 }); // per-place cap (tris) where the more-life pass added dressing; others use SCENE_BUDGET * 3
export const buildScenes = () => SCENES.map(([id, build]) => ({ id, piece: build() }));

// ---- halts: props placed from the stop's own frame (u along the line, v toward the platform) ----
/** Requested rail forecourt dressing; the halt is an adaptation of Las Mudas, S1E4, not a shot reconstruction. */
function mudasForecourt(w, P, yaw) {
  const put = (u, v, f) => { const [x, z] = P(u, v); f(x, z); };
  // Freight apron off the platform: planks follow the terrain, centre exit stays open.
  for (const u of [-5.8, -5.4, -5, -4.6, -4.2, -3.8, -3.4, -3, -2.6, -2.2, -1.8, -1.4]) put(u, 7.7, (x, z) => wall(w, x, z, 0.36, 3.2, 0.13, WOOD, yaw));
  // Braced freight crates, each with individual side boards and lid battens.
  for (const [u, v, h] of [[-5.4, 8.3, .8], [-4.3, 8.5, 1.1], [-2.6, 8.6, .7], [5, 7.8, .8]]) put(u, v, (x, z) => {
    const base = wall(w, x, z, .9, .8, h, CRATE, yaw).y;
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      const a = (i - 2) * .17, b = side * .415;
      w.geos.push(box(.14, h, .025, x + a * Math.cos(yaw) + b * Math.sin(yaw), base, z - a * Math.sin(yaw) + b * Math.cos(yaw), i % 2 ? WOOD : LID, yaw));
    }
    for (const a of [-.32, .32]) w.geos.push(box(.075, .06, .85, x + a * Math.cos(yaw), base + h, z - a * Math.sin(yaw), DARK_WOOD, yaw));
  });
  // Water casks with staves and iron hoops, beside the freight rather than in the walking lane.
  for (const [u, v] of [[-6.8, 8.5], [-6.8, 7.5], [5.8, 8.5]]) put(u, v, (x, z) => {
    const y = at(x, z); w.raw(post(.4, .4, .95, 12, x, y, z, BAG), x, z);
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12; w.geos.push(box(.045, .92, .045, x + Math.cos(a) * .4, y, z + Math.sin(a) * .4, WOOD, a)); }
    for (const h of [.13, .72]) w.geos.push(post(.425, .425, .065, 12, x, y + h, z, IRON));
    w.geos.push(mound(.4, .025, 12, x, y + .95, z, LID));
  });
  // Waiting wagon, four solid low-poly wheels with iron tyres and spoke overlays.
  put(5.2, 11, (x, z) => {
    const y = at(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
    const B = (u, v, h, W, H, D, col, rz = 0) => w.geos.push(box(W, H, D, x + u*c + v*s, y+h, z-u*s+v*c, col, yaw, rz));
    B(0,0,.8,2.8,.16,1.5,DARK_WOOD);
    for (const v of [-.74,.74]) for (const h of [.98,1.18,1.38]) B(0,v,h,2.8,.16,.07,WOOD);
    for (const u of [-1.35,1.35]) B(u,0,.96,.08,.58,1.5,WOOD);
    for (const u of [-.9,.9]) {
      B(u,0,.48,.12,.12,2,IRON);
      for (const v of [-.94,.94]) {
        const wx=x+u*c+v*s,wz=z-u*s+v*c;
        w.geos.push(disc(.5,.11,12,wx,at(wx,wz),wz,IRON,yaw+Math.PI/2),disc(.43,.13,12,wx,at(wx,wz)+.07,wz,DARK_WOOD,yaw+Math.PI/2));
        for (let i=0;i<4;i++) B(u,v,.48,.9,.045,.15,LID,i*Math.PI/4);
      }
    }
    for (const v of [-.38,.38]) B(2.4,v,.68,2.5,.09,.09,DARK_WOOD);
    B(-.6,0,.96,.8,.65,.75,CRATE); B(.5,0,.96,.7,.48,.8,BAG);
  });
  put(9.4, 11, (x,z) => horse(w,x,z,yaw,0x694932));
  // Two-wheel freight handcart parked beside the loading apron.
  put(-3.4, 10.5, (x,z) => {
    const y=at(x,z); w.geos.push(box(1.4,.12,.85,x,y+.5,z,WOOD,yaw));
    for (const k of [-.52,.52]) { const wx=x+Math.sin(yaw)*k,wz=z+Math.cos(yaw)*k; w.geos.push(disc(.32,.1,10,wx,at(wx,wz),wz,IRON,yaw+Math.PI/2)); w.foot.push([wx,wz]); }
    for (const k of [-.3,.3]) w.geos.push(box(1.9,.07,.07,x+Math.cos(yaw)*.65+Math.sin(yaw)*k,y+.55,z-Math.sin(yaw)*.65+Math.cos(yaw)*k,DARK_WOOD,yaw));
    w.geos.push(box(.7,.65,.65,x,y+.62,z,CRATE,yaw));
  });
  // Lamp-lit approach and paired worn wheel ruts toward the village; no invented lettering.
  for (const u of [-7.5, 7.5]) put(u, 7, (x,z) => { const y=at(x,z);w.raw(post(.055,.08,2.8,6,x,y,z,DARK_WOOD),x,z);lantern(w,x,y+2.35,z); });
  for (let i=0;i<8;i++) for (const u of [-.8,.8]) put(u, 8+i*2, (x,z) => scratchedStrip(w,x,z,.16,1.95,0x72573e,yaw));
}

export function buildHaltScene(hl) {
  const rot = hl.plat.rot, tx = Math.sin(rot), tz = Math.cos(rot), nx = Math.cos(rot) * hl.side, nz = -Math.sin(rot) * hl.side;
  const P = (u, v) => [hl.x + tx * u + nx * v, hl.z + tz * u + nz * v], yawAlong = rot + Math.PI / 2, w = group("scene-halt-" + hl.id);
  const into = (u, v, f) => { const [x, z] = P(u, v); f(x, z); return [x, z]; };
  if (hl.id === "forlorn") forlornHaltLife(w, P, rot, yawAlong);
  else if (hl.id === "mudas") into(-5, 7.2, (x, z) => { // cantina sign
    for (const k of [-0.8, 0.8]) { const [px, pz] = P(-5 + k, 7.2), y = at(px, pz); w.raw(post(0.06, 0.08, 2.4, 5, px, y, pz, WOOD), px, pz); }
    w.geos.push(box(1.9, 0.6, 0.06, x, at(x, z) + 1.7, z, BARN, yawAlong), box(0.4, 0.3, 0.07, x, at(x, z) + 1.85, z, 0xd8c070, yawAlong), box(0.9, 0.06, 0.07, x, at(x, z) + 1.75, z, 0xd8c070, yawAlong));
    // Dark plank seams on both faces; merged with the sign into the existing halt mesh.
    for (const side of [-1, 1]) for (const dy of [0.2, 0.4]) {
      const v = side * 0.036;
      w.geos.push(box(1.86, 0.018, 0.012, x + Math.sin(yawAlong) * v, at(x, z) + 1.7 + dy, z + Math.cos(yawAlong) * v, DARK_WOOD, yawAlong));
    }
  });
  else if (hl.id === "pariah") pariahHaltLife(w, P, rot, yawAlong);
  else if (hl.id === "endline") { // masks on poles across the tracks from the platform, plus a second rank, cairns and brush (endline-halt-life.js)
    for (let i = 0; i < 5; i++) { const [x, z] = P(-8 + i * 4, -5.2); bigMask(w, x, z, yawAlong, 2.9 + (i % 2) * 0.2); }
    endlineHaltLife(w, P, rot, yawAlong, bigMask);
  }
  else if (hl.id === "escalante") { // rail stub half buried in sand
    const [sx, sz] = P(-1, -5), y = at(sx, sz);
    w.raw(mound(3, 0.7, 10, sx, y, sz, groundColorAt(sx, sz, "night"), groundColorAt(sx, sz, "day")), sx, sz + 3);
    for (let i = 0; i < 4; i++) { const [px, pz] = P(2.4 + i * 1.3, -5); wall(w, px, pz, 0.3, 1.5, 0.12, DARK_WOOD, yawAlong, "max", 0.03); }
    for (const k of [-0.5, 0.5]) { const [rx, rz] = P(4.6, -5 + k); wall(w, rx, rz, 4.4, 0.1, 0.2, IRON, yawAlong, "max", 0.03); }
    escalanteHaltLife(w, P, yawAlong); // collapsed boardwalks, shutters, footings, rubble (escalante-halt-life.js)
  }
  if (hl.id === "mudas") { mudasForecourt(w, (u, v) => P(u, -v), yawAlong); mudasHaltLife(w, (u, v) => P(u, -v), yawAlong, horse); }
  const [cx, cz] = P(0, 6);
  return w.geos.length ? w.done(cx, cz) : null;
}
