// js/train/halts.js (P3-16b): the five halts besides Sweetwater, and the visiting train that serves them.
// layoutHalts(route, walkable) is pure: per halt the heading of the line, a 14 x 3 m platform 4.6 m from the centreline on a walkable side
// (so a player standing on it is >= 3.5 m from the rails), the spot to stand on and the sign. createHalts adds the meshes (platform, posts, a
// canvas-texture sign board) and the E provider: "Call the train" -> the train rolls in under physical control -> "Board" -> onBoard(stopIndex, heading).
import * as THREE from "three";
import { toon } from "../style/materials.js";
import { bakeColor, mergeChunk } from "../world/merge.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createTrainController, CONSIST_LEN } from "./controller.js";
import { RAIL_NIGHT } from "../style/materials.js";
import { ORIGIN } from "../world/biome-data.js";
import { distToLine } from "./route.js";
import { STR } from "../interact/strings.js";
import { buildHaltScene } from "../world/landmarks/scenes.js";
import { sweetwaterHaltLife } from "../world/landmarks/sweetwater-halt-life.js";

export const PLAT = Object.freeze({ len: 14, wid: 3, off: 4.6, top: 0.3 });
export const APPROACH_FROM = 140, LEAVE_FAR = 180, WAIT_MAX = 60, WAIT_AWAY = 60;
const WOOD = 0x5a4030, POST = 0x2a1e16;

/** Scene-props: the real Westworld S1/S2 scene each halt recalls (tag = episode, line = what the sign's second line says, body = the card). Sweetwater has no new props. */
export const HALT_CARDS = Object.freeze({
  forlorn: { tag: "S2E2 Reunion", line: "Confederados, S2E2", body: "A gray Confederado flag hangs from the halt post. Major Craddock's Confederados hold the fort up the line (S2E2 Reunion)." },
  mudas: { tag: "S1E2 Chestnut", line: "Lawrence's cantina, S1E2 / S1E4", body: "Lawrence's cantina sign points the way to Las Mudas, where the Man in Black drags him home (S1E2 Chestnut) and his daughter draws the maze in the dirt (S1E4 Dissonance Theory)." },
  sweetwater: { tag: "S1E1 The Original", line: "Teddy and William arrive, S1E1 / S1E2", body: "Teddy steps off the train here (S1E1 The Original), and William and Logan arrive on the same platform (S1E2 Chestnut)." },
  pariah: { tag: "S1E5 Contrapasso", line: "El Lazo's train, S1E5 / S1E7", body: "A freight car with nitroglycerin crates stands for El Lazo's train (S1E5 Contrapasso). On a train like it William plays poker with Lawrence (S1E7 Trompe L'Oeil)." },
  endline: { tag: "S1E7 Trompe L'Oeil", line: "Ghost Nation masks, S1E7", body: "Ghost Nation masks on poles line the tracks, as seen from the train (S1E7 Trompe L'Oeil)." },
  escalante: { tag: "S2E3 Virtu e Fortuna", line: "Wyatt's trail, S2E3", body: "A stub of rail lies buried in the sand at Escalante, on the trail Wyatt's story follows (S2E3 Virtu e Fortuna)." },
});

/** The landmark (data/landmarks.json id) each halt's visitor should walk to: a getting-off player faces it, not the rails. */
export const HALT_LANDMARK = Object.freeze({ forlorn: "fort-forlorn-hope", mudas: "las-mudas", pariah: "pariah", endline: "end-of-the-line", escalante: "escalante" });
/** Yaw that looks from (fx,fz) at (tx,tz): forward is (-sin yaw, -cos yaw). */
export const yawToward = (fx, fz, tx, tz) => Math.atan2(fx - tx, fz - tz);
/** {haltId: {x,z}} from the landmarks file's items (pos [x,z]); halts without an entry are left out. */
export function haltFaces(landmarks) {
  const items = (landmarks && landmarks.items) || [], out = {};
  for (const [hid, lid] of Object.entries(HALT_LANDMARK)) { const it = items.find((q) => q.id === lid); if (it && it.pos) out[hid] = { x: it.pos[0], z: it.pos[1] }; }
  return out;
}

export function layoutHalts(route, walkable, skip = ["sweetwater"], faces = {}) {
  const out = [], t = { x: 0, z: 0, h: 0 };
  route.stops.forEach((s, i) => {
    if (skip.includes(s.id) || !route.adj[i].length) return;
    const e = route.adj[i][0];
    route.sampleLeg(e.leg, 0, e.rev, t);
    const h = t.h, nx = Math.cos(h), nz = -Math.sin(h), tx = Math.sin(h), tz = Math.cos(h); // sideways (right of outward), along
    let side = 1, ok = false;
    for (const sd of [1, -1]) {
      const cx = s.x + nx * sd * PLAT.off, cz = s.z + nz * sd * PLAT.off;
      ok = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => walkable(cx + tx * a * PLAT.len / 2 + nx * b * PLAT.wid / 2, cz + tz * a * PLAT.len / 2 + nz * b * PLAT.wid / 2));
      if (ok) { side = sd; break; }
    }
    const cx = s.x + nx * side * PLAT.off, cz = s.z + nz * side * PLAT.off;
    out.push({
      i, id: s.id, label: s.label, x: s.x, z: s.z, h: h + Math.PI, side, walkable: ok,
      plat: { cx, cz, rot: h }, stand: { x: cx, z: cz, yaw: faces[s.id] ? yawToward(cx, cz, faces[s.id].x, faces[s.id].z) : Math.atan2(nx * side, nz * side) }, // faces the halt's landmark; with none, the track (forward (-sin, -cos) = -side * n)
      sign: { x: cx + tx * 5, z: cz + tz * 5, rot: h, face: -side }, card: HALT_CARDS[s.id] || null,
    });
  });
  return out;
}


const IRON_D = 0x24201e, CRATE = 0x7a5836, CRATE_D = 0x5e4228, BARREL = 0x6a4a30, LAMP_GLOW = 0xffd27a, BOARD = 0x3a2c22;
/**
 * Sweetwater platform dressing (the platform itself is drawn by world/props.js): [{geo, hex}] in world space, placed on the platform data box
 * {x:[a,b], z:[a,b]} and kept to its two edges (wall side x0+0.5, track side x1-0.3), away from the door zone at stopZ and the cast marks.
 * Two lamp posts, two benches, a crate stack, a water barrel, a blank timetable board. About 450 triangles.
 */
export function sweetwaterDressing(platform, stopZ, y0 = 0.05) {
  const [x0, x1] = platform.x, [z0, z1] = platform.z, out = [];
  const box = (w, h, d, x, y, z, hex, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateY(ry); g.translate(x, y0 + y, z); out.push({ geo: g, hex }); };
  const wx = x0 + 0.65, ex = x1 - 0.3; // wall-side and track-side lines
  const lamp = (x, z) => {
    box(0.22, 0.3, 0.22, x, 0.15, z, IRON_D); box(0.1, 3.0, 0.1, x, 1.5, z, IRON_D);
    box(0.5, 0.06, 0.06, x - 0.2, 3.0, z, IRON_D); // arm toward the walkway
    box(0.26, 0.34, 0.26, x - 0.42, 2.8, z, LAMP_GLOW); box(0.34, 0.06, 0.34, x - 0.42, 3.0, z, IRON_D);
  };
  lamp(ex, z0 + 4.5); lamp(ex, z1 - 8);
  const bench = (z) => { // faces east, back to the wall side
    box(0.42, 0.08, 2.0, wx, 0.46, z, WOOD); box(0.06, 0.5, 2.0, wx - 0.18, 0.75, z, WOOD);
    for (const dz of [-0.85, 0.85]) box(0.36, 0.42, 0.08, wx, 0.21, z + dz, IRON_D);
  };
  bench(z0 + 5); bench(z1 - 6.5);
  const cz = z1 - 9.2; // crates
  box(0.6, 0.5, 0.6, wx, 0.25, cz, CRATE, 0.1); box(0.5, 0.42, 0.5, wx + 0.05, 0.71, cz, CRATE_D, -0.2); box(0.46, 0.4, 0.5, wx + 0.1, 0.2, cz - 0.62, CRATE_D, 0.05);
  const bz = z1 - 1.2; // water barrel with two hoops
  const barrel = new THREE.CylinderGeometry(0.34, 0.34, 0.9, 8); barrel.translate(wx, y0 + 0.45, bz); out.push({ geo: barrel, hex: BARREL });
  for (const y of [0.25, 0.65]) { const h = new THREE.CylinderGeometry(0.36, 0.36, 0.05, 8); h.translate(wx, y0 + y, bz); out.push({ geo: h, hex: IRON_D }); }
  // timetable board: blank slate in a frame on two posts, track side, readable from the walkway
  const tz = stopZ - 3.4;
  for (const dz of [-0.55, 0.55]) box(0.1, 1.9, 0.1, ex, 0.95, tz + dz, POST);
  box(0.06, 0.9, 1.4, ex - 0.04, 1.4, tz, BOARD); box(0.08, 0.06, 1.5, ex - 0.04, 1.88, tz, WOOD); box(0.08, 0.06, 1.5, ex - 0.04, 0.92, tz, WOOD);
  return out;
}

const MUDAS_DECK = 0x8a6c4a, MUDAS_EDGE = 0xd8b868, MUDAS_ROOF = 0x6b4a34, SACK = 0xb9a27a, TIN = 0x7d868c;
/**
 * Las Mudas halt dressing (keyed by the halt id "mudas"): [{geo, hex}] in world space on the halt's platform layout hl.
 * A small open shelter with a bench under it, a lamp post, a water tank on legs, crates, a mail sack and a bucket, and a pale edge strip on
 * the track side of the deck. Kept to the back (landmark-side) edge so the 3 m deck stays walkable; about 450 triangles.
 */
export function mudasDressing(hl, gy) {
  const out = [], k = -hl.side, y0 = gy + PLAT.top; // k: local +x points at the track when k = +1 (track is -side * n)
  const put = (g, x, y, z, hex, ry = 0) => { g.rotateY(ry); g.translate(x, y, z); g.rotateY(hl.plat.rot); g.translate(hl.plat.cx, y0, hl.plat.cz); out.push({ geo: g, hex }); };
  const box = (w, h, d, x, y, z, hex, ry = 0) => put(new THREE.BoxGeometry(w, h, d), k * x, y, z, hex, ry);
  const cyl = (r, h, x, y, z, hex, seg = 10) => put(new THREE.CylinderGeometry(r, r, h, seg), k * x, y, z, hex);
  const bx = -1.05; // back-edge line (away from the rails)
  box(0.14, 0.03, PLAT.len - 0.4, 1.38, 0.015, 0, MUDAS_EDGE); // pale strip along the track edge
  // shelter: four posts, a back wall, a slanted roof
  const sz = -3.6;
  for (const [x, z] of [[-1.3, -1.2], [-0.7, -1.2], [-1.3, 1.2], [-0.7, 1.2]]) box(0.1, 2.3, 0.1, x, 1.15, sz + z, POST);
  box(0.06, 1.7, 2.5, -1.34, 1.1, sz, WOOD);
  const roof = new THREE.BoxGeometry(1.6, 0.08, 2.9); roof.rotateZ(k * 0.12); put(roof, k * -1.0, 2.4, sz, MUDAS_ROOF);
  box(0.42, 0.07, 1.9, -1.0, 0.45, sz, WOOD); // bench under it
  for (const dz of [-0.8, 0.8]) box(0.36, 0.4, 0.07, -1.0, 0.2, sz + dz, IRON_D);
  // lamp post at the track edge
  const lz = -1.7;
  box(0.2, 0.3, 0.2, 1.2, 0.15, lz, IRON_D); box(0.09, 2.8, 0.09, 1.2, 1.4, lz, IRON_D); box(0.5, 0.06, 0.06, 1.0, 2.8, lz, IRON_D);
  box(0.24, 0.32, 0.24, 0.78, 2.62, lz, LAMP_GLOW); box(0.32, 0.06, 0.32, 0.78, 2.82, lz, IRON_D);
  // water tank on four legs, at the far end
  const tz = 5.9;
  for (const [x, z] of [[-0.85, -0.3], [-0.85, 0.3], [-1.3, -0.3], [-1.3, 0.3]]) box(0.08, 0.9, 0.08, x, 0.45, tz + z, POST);
  cyl(0.55, 0.9, -1.075, 1.35, tz, TIN, 12); for (const y of [1.05, 1.65]) cyl(0.57, 0.05, -1.075, y, tz, IRON_D, 12);
  // crates, mail sack, bucket
  const cz = 1.9;
  box(0.6, 0.5, 0.6, bx - 0.15, 0.25, cz, CRATE, 0.12); box(0.5, 0.42, 0.5, bx - 0.12, 0.71, cz, CRATE_D, -0.2); box(0.46, 0.4, 0.5, bx - 0.1, 0.2, cz + 0.65, CRATE_D, 0.05);
  box(0.5, 0.3, 0.34, bx - 0.2, 0.15, 3.7, SACK, 0.3); box(0.3, 0.14, 0.26, bx - 0.2, 0.37, 3.7, SACK, -0.2);
  cyl(0.15, 0.26, -1.15, 0.13, -6.2, IRON_D, 8);
  return out;
}

const PARIAH_DECK = 0x735f48, PARIAH_EDGE = 0xc2a870, TRUNK = 0x4a3426, TRUNK_B = 0xa88a4a;
/**
 * Pariah halt dressing (keyed by the halt id "pariah"): [{geo, hex}] in world space on the halt's platform layout hl.
 * A bench on the back edge facing the rails, a lamp post at the track edge, a water tank on legs, a crate stack, a mail sack, two travelling
 * trunks and a pale edge strip. Kept off the platform centre (spawn spot and the sign at +5 m) and to the two edges; about 400 triangles.
 */
export function pariahDressing(hl, gy) {
  const out = [], k = -hl.side, y0 = gy + PLAT.top; // k: local +x points at the track when k = +1
  const put = (g, x, y, z, hex, ry = 0) => { g.rotateY(ry); g.translate(x, y, z); g.rotateY(hl.plat.rot); g.translate(hl.plat.cx, y0, hl.plat.cz); out.push({ geo: g, hex }); };
  const box = (w, h, d, x, y, z, hex, ry = 0) => put(new THREE.BoxGeometry(w, h, d), k * x, y, z, hex, ry);
  const cyl = (r, h, x, y, z, hex, seg = 10) => put(new THREE.CylinderGeometry(r, r, h, seg), k * x, y, z, hex);
  box(0.14, 0.03, PLAT.len - 0.4, 1.38, 0.015, 0, PARIAH_EDGE); // pale strip along the track edge
  // bench against the back edge, facing the rails
  const bz = -3.2;
  box(0.42, 0.08, 1.9, -1.0, 0.46, bz, WOOD); box(0.06, 0.55, 1.9, -1.2, 0.78, bz, WOOD);
  for (const dz of [-0.8, 0.8]) box(0.36, 0.42, 0.07, -1.0, 0.21, bz + dz, IRON_D);
  // lamp post at the track edge
  const lz = 2.9;
  box(0.2, 0.3, 0.2, 1.2, 0.15, lz, IRON_D); box(0.09, 2.8, 0.09, 1.2, 1.4, lz, IRON_D); box(0.5, 0.06, 0.06, 1.0, 2.8, lz, IRON_D);
  box(0.24, 0.32, 0.24, 0.78, 2.62, lz, LAMP_GLOW); box(0.32, 0.06, 0.32, 0.78, 2.82, lz, IRON_D);
  // water tank on four legs, back edge, far end behind the sign
  const tz = -6.0;
  for (const [x, z] of [[-0.8, -0.35], [-0.8, 0.35], [-1.3, -0.35], [-1.3, 0.35]]) box(0.08, 1.2, 0.08, x, 0.6, tz + z, POST);
  cyl(0.6, 1.0, -1.05, 1.7, tz, TIN, 12); for (const y of [1.4, 2.0]) cyl(0.62, 0.05, -1.05, y, tz, IRON_D, 12);
  box(0.7, 0.06, 0.7, -1.05, 1.2, tz, WOOD); // tank cradle
  // crate stack, mail sack, two trunks at the back edge between the spawn spot and the sign
  const cz = 2.7;
  box(0.6, 0.5, 0.6, -1.15, 0.25, cz, CRATE, 0.12); box(0.5, 0.42, 0.5, -1.12, 0.71, cz, CRATE_D, -0.2);
  box(0.5, 0.3, 0.34, -1.2, 0.15, -1.9, SACK, 0.3); box(0.3, 0.14, 0.26, -1.2, 0.37, -1.9, SACK, -0.2);
  box(0.7, 0.4, 0.42, -1.15, 0.2, 4.2, TRUNK, 0.1); box(0.72, 0.05, 0.44, -1.15, 0.42, 4.2, TRUNK_B, 0.1);
  box(0.55, 0.32, 0.36, -1.1, 0.16, 5.3, TRUNK_B, -0.15);
  return out;
}

const ESC_DECK = 0x66533e, ESC_EDGE = 0xb09a6c, ESC_SAND = 0x8c6a48;
/**
 * Escalante halt dressing (keyed by the halt id "escalante"): [{geo, hex}] in world space on the halt's platform layout hl.
 * Sand-blown desert halt: a bench on the back edge facing the rails, a lamp post at the track edge, two water barrels with a lid plank, a crate
 * stack, a mail sack, a half-buried crate, a sand drift over the far end and a pale edge strip. Kept to the two edges so the 3 m deck stays
 * walkable and nothing stands on the spawn spot or at the sign (+5 m); a few hundred triangles.
 */
export function escalanteDressing(hl, gy) {
  const out = [], k = -hl.side, y0 = gy + PLAT.top; // k: local +x points at the track when k = +1
  const put = (g, x, y, z, hex, ry = 0) => { g.rotateY(ry); g.translate(x, y, z); g.rotateY(hl.plat.rot); g.translate(hl.plat.cx, y0, hl.plat.cz); out.push({ geo: g, hex }); };
  const box = (w, h, d, x, y, z, hex, ry = 0) => put(new THREE.BoxGeometry(w, h, d), k * x, y, z, hex, ry);
  const cyl = (r, h, x, y, z, hex, seg = 10) => put(new THREE.CylinderGeometry(r, r, h, seg), k * x, y, z, hex);
  box(0.14, 0.03, PLAT.len - 0.4, 1.38, 0.015, 0, ESC_EDGE); // pale strip along the track edge
  // bench against the back edge, facing the rails
  const bz = -3.3;
  box(0.42, 0.08, 1.9, -1.0, 0.46, bz, WOOD); box(0.06, 0.55, 1.9, -1.2, 0.78, bz, WOOD);
  for (const dz of [-0.8, 0.8]) box(0.36, 0.42, 0.07, -1.0, 0.21, bz + dz, IRON_D);
  // lamp post at the track edge
  const lz = 2.9;
  box(0.2, 0.3, 0.2, 1.2, 0.15, lz, IRON_D); box(0.09, 2.8, 0.09, 1.2, 1.4, lz, IRON_D); box(0.5, 0.06, 0.06, 1.0, 2.8, lz, IRON_D);
  box(0.24, 0.32, 0.24, 0.78, 2.62, lz, LAMP_GLOW); box(0.32, 0.06, 0.32, 0.78, 2.82, lz, IRON_D);
  // two water barrels at the back edge, far end, with a plank across the tops
  const wz = -6.0;
  cyl(0.3, 0.8, -1.1, 0.4, wz - 0.35, BARREL); cyl(0.3, 0.8, -1.1, 0.4, wz + 0.35, BARREL);
  for (const [z, y] of [[wz - 0.35, 0.25], [wz - 0.35, 0.6], [wz + 0.35, 0.25], [wz + 0.35, 0.6]]) cyl(0.32, 0.05, -1.1, y, z, IRON_D);
  box(0.3, 0.05, 1.3, -1.1, 0.83, wz, WOOD);
  // crate stack and a mail sack on the back edge, a crate half buried in the drift
  const cz = 2.7;
  box(0.6, 0.5, 0.6, -1.15, 0.25, cz, CRATE, 0.12); box(0.5, 0.42, 0.5, -1.12, 0.71, cz, CRATE_D, -0.2);
  box(0.5, 0.3, 0.34, -1.2, 0.15, -1.9, SACK, 0.3); box(0.3, 0.14, 0.26, -1.2, 0.37, -1.9, SACK, -0.2);
  box(0.5, 0.4, 0.5, -1.1, 0.2, 4.6, CRATE_D, 0.5);
  // sand drift over the far end of the deck, back edge
  box(1.0, 0.24, 2.0, -0.9, 0.12, 5.9, ESC_SAND, 0.1);
  return out;
}

const FORLORN_DECK = 0x6b5642, FORLORN_EDGE = 0xcab072, FORLORN_ROOF = 0x564234;
/**
 * Fort Forlorn Hope halt dressing (keyed by the halt id "forlorn"): [{geo, hex}] in world space on the halt's platform layout hl.
 * Outpost supply stop: a small open shelter with a bench under it, a lamp post at the track edge, a water barrel on a timber cradle,
 * a supply crate stack, a mail sack, an iron-bound supply chest, a bucket, and a pale edge strip. Kept to the two edges so the 3 m deck
 * stays walkable and nothing stands on the spawn spot or at the sign (+5 m); about 400 triangles.
 */
export function forlornDressing(hl, gy) {
  const out = [], k = -hl.side, y0 = gy + PLAT.top; // k: local +x points at the track when k = +1
  const put = (g, x, y, z, hex, ry = 0) => { g.rotateY(ry); g.translate(x, y, z); g.rotateY(hl.plat.rot); g.translate(hl.plat.cx, y0, hl.plat.cz); out.push({ geo: g, hex }); };
  const box = (w, h, d, x, y, z, hex, ry = 0) => put(new THREE.BoxGeometry(w, h, d), k * x, y, z, hex, ry);
  const cyl = (r, h, x, y, z, hex, seg = 10) => put(new THREE.CylinderGeometry(r, r, h, seg), k * x, y, z, hex);
  box(0.14, 0.03, PLAT.len - 0.4, 1.38, 0.015, 0, FORLORN_EDGE); // pale strip along the track edge
  // small open shelter with a bench under it
  const sz = -4.0;
  for (const [x, z] of [[-1.3, -1.2], [-0.7, -1.2], [-1.3, 1.2], [-0.7, 1.2]]) box(0.1, 2.3, 0.1, x, 1.15, sz + z, POST);
  box(0.06, 1.7, 2.5, -1.34, 1.1, sz, WOOD);
  const roof = new THREE.BoxGeometry(1.6, 0.08, 2.9); roof.rotateZ(k * 0.12); put(roof, k * -1.0, 2.4, sz, FORLORN_ROOF);
  box(0.42, 0.07, 1.9, -1.0, 0.45, sz, WOOD);
  for (const dz of [-0.8, 0.8]) box(0.36, 0.4, 0.07, -1.0, 0.2, sz + dz, IRON_D);
  // lamp post at the track edge
  const lz = 2.3;
  box(0.2, 0.3, 0.2, 1.2, 0.15, lz, IRON_D); box(0.09, 2.8, 0.09, 1.2, 1.4, lz, IRON_D); box(0.5, 0.06, 0.06, 1.0, 2.8, lz, IRON_D);
  box(0.24, 0.32, 0.24, 0.78, 2.62, lz, LAMP_GLOW); box(0.32, 0.06, 0.32, 0.78, 2.82, lz, IRON_D);
  // water barrel on a low timber cradle at the far end
  const wz = -6.0;
  box(0.5, 0.16, 0.6, -1.1, 0.08, wz, WOOD);
  cyl(0.32, 0.82, -1.1, 0.57, wz, BARREL);
  for (const y of [0.32, 0.78]) cyl(0.34, 0.05, -1.1, y, wz, IRON_D);
  // supply crates, mail sack, supply chest, and bucket along the back edge
  const cz = 2.2;
  box(0.6, 0.5, 0.6, -1.15, 0.25, cz, CRATE, 0.1); box(0.5, 0.42, 0.5, -1.12, 0.71, cz, CRATE_D, -0.18); box(0.46, 0.4, 0.5, -1.1, 0.2, cz + 0.65, CRATE_D, 0.06);
  box(0.5, 0.3, 0.34, -1.18, 0.15, -1.7, SACK, 0.25); box(0.3, 0.14, 0.26, -1.18, 0.37, -1.7, SACK, -0.2);
  box(0.7, 0.38, 0.42, -1.15, 0.19, 3.8, TRUNK, 0.08); box(0.72, 0.05, 0.44, -1.15, 0.4, 3.8, TRUNK_B, 0.08);
  cyl(0.15, 0.26, -1.15, 0.13, -6.5, IRON_D, 8);
  return out;
}

const ENDLINE_DECK = 0x6e5944, ENDLINE_EDGE = 0xc8ae74, ENDLINE_ROOF = 0x4f3e32, ENDLINE_TIN = 0x626a70; // darker tank: the pale tin glared blue-white at night
/**
 * End of the Line halt dressing (keyed by the halt id "endline"): [{geo, hex}] in world space on the halt's platform layout hl.
 * Terminus stop: a small open shelter with a bench under it, a lamp post at the track edge, an elevated water tank on legs with a bucket,
 * a banded water barrel, a crate stack, a mail sack, a travelling trunk, and a pale edge strip. Kept to the two edges so the 3 m deck stays
 * walkable and nothing stands on the spawn spot or at the sign (+5 m); about 480 triangles.
 */
export function endlineDressing(hl, gy) {
  const out = [], k = -hl.side, y0 = gy + PLAT.top; // k: local +x points at the track when k = +1
  const put = (g, x, y, z, hex, ry = 0) => { g.rotateY(ry); g.translate(x, y, z); g.rotateY(hl.plat.rot); g.translate(hl.plat.cx, y0, hl.plat.cz); out.push({ geo: g, hex }); };
  const box = (w, h, d, x, y, z, hex, ry = 0) => put(new THREE.BoxGeometry(w, h, d), k * x, y, z, hex, ry);
  const cyl = (r, h, x, y, z, hex, seg = 10) => put(new THREE.CylinderGeometry(r, r, h, seg), k * x, y, z, hex);
  box(0.14, 0.03, PLAT.len - 0.4, 1.38, 0.015, 0, ENDLINE_EDGE); // pale strip along the track edge
  // small open shelter with a bench under it
  const sz = -3.8;
  for (const [x, z] of [[-1.3, -1.2], [-0.7, -1.2], [-1.3, 1.2], [-0.7, 1.2]]) box(0.1, 2.3, 0.1, x, 1.15, sz + z, POST);
  box(0.06, 1.7, 2.5, -1.34, 1.1, sz, WOOD);
  for (const dz of [-1.0, -0.5, 0, 0.5, 1.0]) box(0.04, 1.7, 0.07, -1.3, 1.1, sz + dz, POST); // battens break up the blank back wall
  const roof = new THREE.BoxGeometry(1.6, 0.08, 2.9); roof.rotateZ(k * 0.12); put(roof, k * -1.0, 2.4, sz, ENDLINE_ROOF);
  box(0.42, 0.07, 1.9, -1.0, 0.45, sz, WOOD);
  for (const dz of [-0.8, 0.8]) box(0.36, 0.4, 0.07, -1.0, 0.2, sz + dz, IRON_D);
  // lamp post at the track edge
  const lz = 2.2;
  box(0.2, 0.3, 0.2, 1.2, 0.15, lz, IRON_D); box(0.09, 2.8, 0.09, 1.2, 1.4, lz, IRON_D); box(0.5, 0.06, 0.06, 1.0, 2.8, lz, IRON_D);
  box(0.24, 0.32, 0.24, 0.78, 2.62, lz, LAMP_GLOW); box(0.32, 0.06, 0.32, 0.78, 2.82, lz, IRON_D);
  // elevated water tank on four legs at the far end, plus a bucket beside it
  const tz = -6.0;
  for (const [x, z] of [[-0.8, -0.35], [-0.8, 0.35], [-1.3, -0.35], [-1.3, 0.35]]) box(0.08, 1.1, 0.08, x, 0.55, tz + z, POST);
  box(0.7, 0.06, 0.7, -1.05, 1.1, tz, WOOD);
  cyl(0.58, 0.95, -1.05, 1.6, tz, ENDLINE_TIN, 12); for (const y of [1.32, 1.88]) cyl(0.6, 0.05, -1.05, y, tz, IRON_D, 12);
  cyl(0.15, 0.26, -1.15, 0.13, -5.25, IRON_D, 8);
  // banded water barrel, mail sack, crate stack, and travelling trunk along the back edge
  const bz = -1.7;
  cyl(0.3, 0.84, -1.1, 0.42, bz, BARREL);
  for (const y of [0.24, 0.62]) cyl(0.32, 0.05, -1.1, y, bz, IRON_D);
  box(0.5, 0.3, 0.34, -1.18, 0.15, 1.5, SACK, 0.25); box(0.3, 0.14, 0.26, -1.18, 0.37, 1.5, SACK, -0.2);
  const cz = 2.5;
  box(0.6, 0.5, 0.6, -1.15, 0.25, cz, CRATE, 0.1); box(0.5, 0.42, 0.5, -1.12, 0.71, cz, CRATE_D, -0.18); box(0.46, 0.4, 0.5, -1.1, 0.2, cz + 0.65, CRATE_D, 0.06);
  box(0.7, 0.38, 0.42, -1.15, 0.19, 4.0, TRUNK, 0.08); box(0.72, 0.05, 0.44, -1.15, 0.4, 4.0, TRUNK_B, 0.08);
  return out;
}

function signTexture(label, line) {
  const cv = document.createElement("canvas");
  cv.width = 512; cv.height = line ? 176 : 128;
  const g = cv.getContext("2d");
  g.fillStyle = "#2a1e16"; g.fillRect(0, 0, 512, cv.height);
  g.strokeStyle = "#ffc062"; g.lineWidth = 6; g.strokeRect(6, 6, 500, cv.height - 12);
  g.fillStyle = "#ffc062"; g.textAlign = "center"; g.textBaseline = "middle";
  let px = 54; g.font = `bold ${px}px Georgia, serif`;
  while (g.measureText(label).width > 470 && px > 20) { px -= 2; g.font = `bold ${px}px Georgia, serif`; }
  g.fillText(label, 256, 66);
  if (line) { let q = 28; g.font = `${q}px Georgia, serif`; while (g.measureText(line).width > 470 && q > 14) { q -= 2; g.font = `${q}px Georgia, serif`; } g.fillText(line, 256, 136); }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** opts {route, heightAt, walkable, cars (4 x {x,y,z,h}, shared with the train mesh), collide?, emit?, onBoard(i, h)} */
export function createHalts(opts) {
  const { route, heightAt, cars } = opts;
  const halts = layoutHalts(route, opts.walkable, undefined, opts.faces || {});
  const group = new THREE.Group();
  group.name = "ride-halts";
  const parts = [];
  const add = (g, x, y, z, rot, hex) => { g.rotateY(rot); g.translate(x, y, z); parts.push(bakeColor(g, hex)); };
  if (opts.sweetwater) for (const { geo, hex } of sweetwaterDressing(opts.sweetwater.platform, opts.sweetwater.z)) parts.push(bakeColor(geo, hex));
  if (opts.sweetwater) for (const g of sweetwaterHaltLife()) parts.push(g); // round 2: east-of-rails station dressing (+0 draw calls)
  const signs = [], scenes = [];
  let scenesAll = null, lowTier = false;
  const scenePer = [], LOW_HALT_R = 90, LOW_HALT_HYST = 30; // low: a halt's dressing draws within 90 m (30 m hysteresis)
  function setTier(t) {
    lowTier = t === "low";
    if (scenesAll) scenesAll.visible = !lowTier;
    for (const s of scenePer) s.mesh.visible = lowTier && s.near !== false;
  }
  function cull(p) {
    if (!lowTier || !p) return;
    for (const s of scenePer) { const d = Math.hypot(p.x - s.x, p.z - s.z); s.near = s.mesh.visible ? d < LOW_HALT_R + LOW_HALT_HYST : d < LOW_HALT_R - LOW_HALT_HYST; s.mesh.visible = s.near; }
  }
  for (const hl of halts) {
    const gy = heightAt(hl.plat.cx, hl.plat.cz);
    add(new THREE.BoxGeometry(PLAT.wid, PLAT.top, PLAT.len), hl.plat.cx, gy + PLAT.top / 2, hl.plat.cz, hl.plat.rot, hl.id === "mudas" ? MUDAS_DECK : hl.id === "pariah" ? PARIAH_DECK : hl.id === "escalante" ? ESC_DECK : hl.id === "forlorn" ? FORLORN_DECK : hl.id === "endline" ? ENDLINE_DECK : WOOD);
    if (hl.id === "endline" || hl.id === "forlorn") add(new THREE.BoxGeometry(PLAT.wid - 0.08, 0.55, PLAT.len - 0.08), hl.plat.cx, gy - 0.275, hl.plat.cz, hl.plat.rot, POST); // timber foundation so the downhill end meets the slope
    if (hl.id === "mudas") for (const { geo, hex } of mudasDressing(hl, gy)) parts.push(bakeColor(geo, hex));
    if (hl.id === "pariah") for (const { geo, hex } of pariahDressing(hl, gy)) parts.push(bakeColor(geo, hex));
    if (hl.id === "escalante") for (const { geo, hex } of escalanteDressing(hl, gy)) parts.push(bakeColor(geo, hex));
    if (hl.id === "forlorn") for (const { geo, hex } of forlornDressing(hl, gy)) parts.push(bakeColor(geo, hex));
    if (hl.id === "endline") for (const { geo, hex } of endlineDressing(hl, gy)) parts.push(bakeColor(geo, hex));
    const sy = heightAt(hl.sign.x, hl.sign.z);
    const sx = Math.cos(hl.sign.rot) * hl.sign.face, sz = -Math.sin(hl.sign.rot) * hl.sign.face; // toward the track
    for (const k of [-0.9, 0.9]) add(new THREE.BoxGeometry(0.12, 2.6, 0.12), hl.sign.x + Math.sin(hl.sign.rot) * k, sy + 1.3, hl.sign.z + Math.cos(hl.sign.rot) * k, 0, POST);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, hl.card ? 0.75 : 0.55), new THREE.MeshBasicMaterial({ map: signTexture(hl.label, hl.card && hl.card.line), toneMapped: false }));
    m.position.set(hl.sign.x + sx * 0.1, sy + 2.3, hl.sign.z + sz * 0.1);
    m.rotation.y = Math.atan2(sx, sz);
    m.name = "halt-sign-" + hl.id;
    group.add(m); signs.push(m);
    const sp = buildHaltScene(hl); if (sp) { scenes.push(sp); hl.scene = sp.name; }
  }
  if (scenes.length) {
    const sm = mergeChunk(scenes.flatMap((p) => p.geos).map((geo) => ({ geo, outline: false })), { name: "ride-halt-scenes", outline: false });
    sm.frustumCulled = false; sm.userData.centers = halts.filter((h) => h.scene).map((h) => [h.x, h.z]); // landmarks/index.js culls this mesh on low (beyond 60 m of every centre)
    group.add(sm);
    scenesAll = sm;
    // Low only: the same dressing split per halt so each can be hidden when far (swapped in by setTier; medium/high keep the single mesh).
    scenes.forEach((sp, i) => {
      const m = mergeChunk(sp.geos.map((geo) => ({ geo, outline: false })), { name: "ride-halt-scene-" + i, outline: false });
      m.frustumCulled = false; m.visible = false; group.add(m); scenePer.push({ mesh: m, x: sp.x, z: sp.z });
    });
  }
  if (parts.length) {
    const mesh = new THREE.Mesh(mergeGeometries(parts, false), toon());
    mesh.name = "ride-halt-platforms"; mesh.frustumCulled = false;
    group.add(mesh);
  }

  // ---- the visiting train: phase idle | approach | wait | leave, one at a time ----
  const sh = { phase: "idle", halt: null, d: 0 };
  let ctl = null;
  // Controller +s runs toward the halt; the route's outward distance runs the other way.
  // Include room for the whole consist at entry and beyond the departure cutoff.
  const stopS = APPROACH_FROM + 60;
  function pose() {
    const st = ctl.state();
    sh.d = stopS - st.s;
    for (let k = 0; k < cars.length; k++) Object.assign(cars[k], ctl.cars[k]);
    if (sh.phase !== "boarded") sh.phase = { idle: "idle", approach: "approach", dwell: "wait", depart: "leave" }[st.state];
    if (sh.phase === "idle") sh.halt = null;
  }
  const find = (i) => halts.find((h) => h.i === i) || null;
  function call(i) {
    const hl = find(i);
    if (!hl || sh.phase !== "idle") return false;
    const e = route.adj[hl.i][0];
    const track = {
      length: stopS + LEAVE_FAR + 60,
      sample(s) {
        const o = { x: 0, z: 0, h: 0 };
        route.sampleExt(e.leg, stopS - s, e.rev, o);
        return { x: o.x, z: o.z, y: heightAt(o.x, o.z) + 0.15 };
      },
    };
    ctl = createTrainController({
      track, stopS, spawnS: stopS - APPROACH_FROM, platform: { x: hl.x, z: hl.z },
      fogFar: () => LEAVE_FAR - CONSIST_LEN / 2 - 20,
      idPrefix: "halt-train", collide: opts.collide, emit: opts.emit,
      cfg: { dwell: WAIT_MAX, leave: WAIT_AWAY, passEvery: Infinity },
    });
    sh.halt = hl; sh.phase = "approach";
    ctl.call(); pose();
    return true;
  }
  const atPlat = (p, hl, pad) => Math.hypot(p.x - hl.plat.cx, p.z - hl.plat.cz) <= 8 + pad;
  function update(dt, p) {
    cull(p);
    if (sh.phase === "idle" || sh.phase === "boarded") return;
    // An absent player used to leave a halt waiting until its timeout.
    ctl.update(dt, { pose: p || sh.halt.stand }); pose();
  }
  const visible = () => sh.phase !== "idle";
  /** Hands the waiting train to the ride (it stays where it stands). */
  function take() { if (sh.phase !== "wait") return null; sh.phase = "boarded"; return sh.halt; }
  /** Esc before departure: the train waits again. */
  function release() { if (sh.phase === "boarded") { sh.phase = "wait"; ctl.restartDwell(); } }
  /** The ride has left: the visiting train is the ride's now. */
  function drop() { if (ctl) ctl.reset(); sh.phase = "idle"; sh.halt = null; }

  const provider = {
    kind: "board",
    pick(p, curId) {
      for (const hl of halts) {
        const verb = sh.halt === hl ? (sh.phase === "wait" ? "board" : null) : sh.phase === "idle" ? "call" : null;
        if (!verb) continue;
        const id = `halt-${hl.id}-${verb}`;
        if (!atPlat(p, hl, curId === id ? 1.5 : 0)) continue;
        const dist = Math.hypot(p.x - hl.plat.cx, p.z - hl.plat.cz);
        return { kind: "board", id, ref: { id, x: hl.plat.cx, z: hl.plat.cz, verb, hl }, dist, angle: 0, score: dist / 40 };
      }
      return null;
    },
    model(ref) { const action = ref.verb === "board" ? STR.keyBoard : STR.keyCallTrain; return { id: ref.id, kind: "board", coming: false, key: "E", action, label: ref.hl.label, sub: ref.hl.card ? ref.hl.card.tag : null, text: action }; },
    activate(ref) {
      if (ref.verb === "call") return call(ref.hl.i);
      const hl = take();
      if (hl && opts.onBoard) opts.onBoard(hl.i, hl.h);
      return !!hl;
    },
  };
  return { group, halts, provider, call, update, setTier, visible, take, release, drop, find, state: () => ({ phase: sh.phase, stop: sh.halt && sh.halt.id, d: sh.d }) };
}

// ---- rails (was rails.js): rail bed and two rails for the land beyond the town (terrain.js draws them inside r 146) ----
export const BED_W = 3.2, GAUGE = 0.72, RAIL_W = 0.14, TOWN_R = 146, STEP = 5;
const BED = 0x3a3036;

/** Polylines to draw, resampled every <= STEP metres: [trackPath, spur parts...]. */
export function railLines(route, trackPoly) {
  const lines = [trackPoly];
  const o = { x: 0, z: 0, h: 0 };
  for (const l of route.legs) {
    let run = null;
    const n = Math.max(1, Math.ceil(l.length / STEP));
    for (let k = 0; k <= n; k++) {
      route.sampleLeg(l.id, (k / n) * l.length, false, o);
      if (distToLine(trackPoly, o.x, o.z) > 2.5) { if (!run) run = []; run.push([o.x, o.z]); }
      else if (run) { lines.push(run); run = null; }
    }
    if (run) lines.push(run);
  }
  return lines;
}

/** Builds the geometry for the lines (skipping pieces inside the town). Triangles: 6 per segment. */
export function buildRailGeometry(lines, heightAt) {
  const pos = [], col = [];
  const c = new THREE.Color();
  const quad = (a, b, cc, d, hex) => {
    c.set(hex);
    for (const v of [a, b, cc, a, cc, d]) { pos.push(v[0], v[1], v[2]); col.push(c.r, c.g, c.b); }
  };
  for (let li = 0; li < lines.length; li++) {
    const L = lines[li];
    for (let i = 0; i + 1 < L.length; i++) {
      const a = L[i], b = L[i + 1];
      if (li === 0 && Math.hypot(a[0] - ORIGIN[0], a[1] - ORIGIN[1]) < TOWN_R && Math.hypot(b[0] - ORIGIN[0], b[1] - ORIGIN[1]) < TOWN_R) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1, nx = -dz / len, nz = dx / len; // sideways
      const ya = heightAt(a[0], a[1]), yb = heightAt(b[0], b[1]);
      const strip = (off, w, lift, hex) => quad(
        [a[0] + nx * (off - w / 2), ya + lift, a[1] + nz * (off - w / 2)], [a[0] + nx * (off + w / 2), ya + lift, a[1] + nz * (off + w / 2)],
        [b[0] + nx * (off + w / 2), yb + lift, b[1] + nz * (off + w / 2)], [b[0] + nx * (off - w / 2), yb + lift, b[1] + nz * (off - w / 2)], hex);
      strip(0, BED_W, 0.07, BED);
      strip(GAUGE, RAIL_W, 0.14, RAIL_NIGHT);
      strip(-GAUGE, RAIL_W, 0.14, RAIL_NIGHT);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const nrm = new Float32Array(pos.length);
  for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  g.computeBoundingSphere();
  return g;
}

export function createRails(route, trackPoly, heightAt) {
  const geo = buildRailGeometry(railLines(route, trackPoly), heightAt);
  const mesh = new THREE.Mesh(geo, toon());
  mesh.name = "ride-rails";
  mesh.frustumCulled = false;
  return { mesh, tris: geo.getAttribute("position").count / 3 };
}
