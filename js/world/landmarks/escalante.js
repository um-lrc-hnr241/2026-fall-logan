// js/world/landmarks/escalante.js (P3-15a): Escalante, the first town, left to the wind. Five weathered false fronts, the intact
// white church, a graveyard of small crosses, a dead tree, and (apart from the street) a steeple standing out of a sand mound.
// No stairs and no room under the church. Flat night colours. Budget: 600 tris (R4) + 4000 for the round-2 lived-in dressing.
import { heightAt } from "../height.js";
import { box, gable, pyramid, cross, post, mound, rock, disc, rng, footprint, groundMin, piece, conform } from "./parts.js";
import { groundColorAt } from "../chunks.js";

// The whole site stands beside the Escalante train halt (data/train.json, -380,-380): the steeple, the one landmark the card, trail, map pin
// and halt facing key on, is ~35 m off the platform. The street/church/graveyard coordinates below are authored around the old origin
// (-420, 370) and shifted by (DX, DZ) as one block, so the layout stays together.
const DX = 43, DZ = -799;
export const ESCALANTE = Object.freeze({ id: "escalante", x: -420 + DX, z: 370 + DZ, steeple: [-395 + DX, 398 + DZ], budget: 4600 });
const CHX = -460 + DX, GRX = CHX - 12 + 0 * 0; // the church stands west of the street fronts (it used to sit behind the middle one), graveyard behind it
const WOOD = [0x6a5e50, 0x5e5448, 0x72665a, 0x665a4c, 0x585046], ROOF = 0x4a423a, WHITE = 0xd6d2c6, GREY = 0x6a665e, DEAD = 0x3e362e, WHITE_DK = 0x9a9486, WOOD_DK = 0x463a2c, WINLIT = 0xe8a850;

function front(name, x, z, w, d, h, facing, hex, lit = -1) { // false front: a body with a taller flat face on the street side
  const foot = footprint(x, z, w, d, facing), y = groundMin(foot) - 0.05, sk = 1.2, c = Math.cos(facing), s = Math.sin(facing);
  const fx = x + s * (d / 2 - 0.15), fz = z + c * (d / 2 - 0.15); // face centre: local +z turned by `facing`
  const on = (u, v) => [fx + u * c + s * v, fz - u * s + c * v]; // u along the face, v out from it
  const dk = [], door = on(0, 0.2), face = [];
  dk.push(box(1.15, 2.3, 0.12, door[0], y - 0.1, door[1], 0x1a1612, facing)); // door
  dk.push(box(1.5, 0.12, 0.22, ...[on(0, 0.2)[0], y + 2.3, on(0, 0.2)[1]], WHITE_DK, facing)); // lintel
  [-1, 1].forEach((k, i) => { const wp = on(k * w * 0.3, 0.2), lamp = lit === i; // two windows, one lit on some fronts
    face.push(box(1.1, 1.3, 0.1, wp[0], y + 1.0, wp[1], WHITE_DK, facing), box(0.82, 1.02, 0.14, ...[wp[0], y + 1.14, wp[1]], lamp ? WINLIT : 0x14181e, facing)); });
  const aw = on(0, 1.1); // porch roof over the door, on two posts
  face.push(box(w * 0.8, 0.14, 2.0, aw[0], y + 3.0, aw[1], ROOF, facing, 0, 0.06));
  for (const k of [-1, 1]) { const pp = on(k * w * 0.38, 1.9); face.push(post(0.07, 0.09, 3.0, 5, pp[0], heightAt(pp[0], pp[1]) - 0.05, pp[1], WOOD_DK)); }
  const sg = on(0, 0.19); face.push(box(w * 0.55, 0.55, 0.06, sg[0], y + 3.45, sg[1], 0x3a3026, facing)); // blank signboard above the porch, no lettering
  return piece(name, [...dk, ...face,
    conform(box(w, h + sk, d, x, y - sk, z, hex, facing)),
    conform(box(w, h * 1.35 + sk, 0.3, fx, y - sk, fz, hex - 0x0a0a0a, facing)),
    gable(w, 1.1, d * 0.9, x - s * 0.1, y + h, z - c * 0.1, ROOF, facing + Math.PI / 2),
  ], x, z, y, foot);
}


// ---- Round 2 "more life": set dressing. Genre frontier clutter (rails, troughs, barrels, crates, a wagon, a camp, ruts, lanterns) around the
// street and the sunk steeple; flat colours, merged into this place's one mesh. Only the pews/steeple/cross are claimed from S1E10.
const GY = (x, z) => heightAt(x, z) - 0.05;
const TIM = 0x5a4a38, TIM_DK = 0x463a2c, IRONC = 0x2c2a28, HAY = 0x8a7442, LAMP = 0xf0b45a, CAMP = 0x201a16, EMBER = 0xd4541c, SAND = 0x7a6248;
const rot = (x, z, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (u, v) => [x + u * c + v * s, z - u * s + v * c]; };
/** Ground-seated block: bottom conformed to the terrain, top `h` above the lowest corner. Returns {g, f}. */
function blk(w, h, d, x, z, hex, yaw = 0, raise = 0) {
  const f = footprint(x, z, w, d, yaw), y = groundMin(f) - 0.05 + raise, sk = 0.3 + raise;
  return { g: conform(box(w, h + sk, d, x, y - sk, z, hex, yaw)), f: f.slice(1) };
}
const pst = (x, z, r, h, hex, seg = 6) => ({ g: post(r * 0.85, r, h, seg, x, GY(x, z), z, hex), f: [[x, z]] });
const loose = (g, x, z) => ({ g, f: [[x, z]] }); // free geometry authored on the ground at x,z
function prop(name, parts) {
  const f = parts.flatMap((p) => p.f), geos = parts.map((p) => p.g);
  return piece(name, geos, f[0][0], f[0][1], groundMin(f) - 0.05, f);
}
const barrel = (x, z, hex = TIM_DK) => [pst(x, z, 0.34, 0.9, hex, 8), loose(mound(0.33, 0.04, 8, x, GY(x, z) + 0.9, z, IRONC), x, z)];
const crate = (x, z, s, yaw, hex = TIM) => blk(s, s * 0.9, s, x, z, hex, yaw);
const lamppost = (x, z, h = 2.3) => [pst(x, z, 0.05, h, IRONC, 5), loose(box(0.2, 0.26, 0.2, x, GY(x, z) + h - 0.1, z, LAMP), x, z), loose(pyramid(0.3, 0.14, x, GY(x, z) + h + 0.16, z, IRONC), x, z)];
function hitch(name, x, z, len, yaw) { // hitching rail: two forked posts and a rail
  const P = rot(x, z, yaw), a = P(-len / 2, 0), b = P(len / 2, 0);
  return prop(name, [pst(a[0], a[1], 0.08, 1.25, TIM, 5), pst(b[0], b[1], 0.08, 1.25, TIM, 5), loose(box(len, 0.09, 0.09, x, (GY(a[0], a[1]) + GY(b[0], b[1])) / 2 + 1.05, z, TIM, yaw), a[0], a[1])]);
}
function trough(name, x, z, yaw) { // water trough: boards round a dark water surface
  const P = rot(x, z, yaw), parts = [blk(2.2, 0.55, 0.12, ...P(0, -0.35), TIM, yaw), blk(2.2, 0.55, 0.12, ...P(0, 0.35), TIM, yaw), blk(0.12, 0.55, 0.82, ...P(-1.05, 0), TIM_DK, yaw), blk(0.12, 0.55, 0.82, ...P(1.05, 0), TIM_DK, yaw)];
  const f = parts.flatMap((p) => p.f), y = groundMin(f) - 0.05;
  parts.push(loose(box(2.0, 0.04, 0.6, x, y + 0.36, z, 0x1a2630, yaw), ...f[0]));
  return prop(name, parts);
}
function wagon(name, x, z, yaw) { // wrecked wagon: bed on one good wheel and one sunk, the tongue in the sand
  const P = rot(x, z, yaw), y = groundMin(footprint(x, z, 3, 1.4, yaw)) - 0.05, parts = [];
  const wl = (u, v, r) => { const [wx, wz] = P(u, v); return [loose(disc(r, 0.08, 10, wx, GY(wx, wz) - 0.02, wz, IRONC, yaw + Math.PI / 2), wx, wz), loose(box(0.05, r * 1.9, 0.05, wx, GY(wx, wz) + 0.02, wz, TIM_DK, yaw + Math.PI / 2, 0, 0.5), wx, wz), loose(box(0.05, r * 1.9, 0.05, wx, GY(wx, wz) + 0.02, wz, TIM_DK, yaw + Math.PI / 2, 0, -0.5), wx, wz)]; };
  parts.push(...wl(-0.9, 0.78, 0.5), ...wl(0.9, 0.78, 0.5), ...wl(-0.9, -0.78, 0.42)); // third wheel half down: broken axle on the far side
  parts.push({ g: box(2.5, 0.1, 1.3, x, y + 0.5, z, TIM, yaw, 0, 0.06), f: [P(-0.9, 0.78)] });
  parts.push({ g: box(2.5, 0.38, 0.07, ...[P(0, 0.62)[0], y + 0.58, P(0, 0.62)[1]], TIM_DK, yaw, 0, 0.06), f: [P(-0.9, 0.78)] });
  const [tx, tz] = P(2.2, 0), te = P(3.1, 0); parts.push({ g: box(1.9, 0.08, 0.1, tx, Math.min(GY(tx, tz), GY(te[0], te[1])) - 0.02, tz, TIM_DK, yaw), f: [te] }); // the tongue lying in the sand
  return prop(name, parts);
}
function camp(name, x, z) { // dead fire: stone ring, charred logs, a few embers, a pot on a tripod
  const parts = [], R = rng(31);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, rx = x + Math.cos(a) * 0.75, rz = z + Math.sin(a) * 0.75; parts.push(loose(rock(0.24, 0.17, rx, GY(rx, rz), rz, 0x5a554c, R() * 3), rx, rz)); }
  parts.push(loose(post(0.07, 0.07, 1.0, 5, x, GY(x, z) + 0.05, z, CAMP, 1.3, 0.4), x, z), loose(post(0.07, 0.07, 0.9, 5, x, GY(x, z) + 0.05, z, CAMP, -1.3, 1.9), x, z), loose(mound(0.3, 0.1, 6, x, GY(x, z) + 0.02, z, EMBER), x, z));
  for (let i = 0; i < 3; i++) { const a = i * 2.09 + 0.4, lx = x + Math.cos(a) * 0.35, lz = z + Math.sin(a) * 0.35; parts.push(loose(post(0.025, 0.035, 1.5, 4, lx, GY(lx, lz), lz, IRONC, -Math.cos(a) * 0.35, 0), lx, lz)); }
  parts.push(loose(post(0.16, 0.2, 0.26, 8, x, GY(x, z) + 0.78, z, CAMP), x, z));
  return prop(name, parts);
}
function rutRow(name, pts, off) { // wheel ruts: short dark strips on the sand
  const parts = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], yaw = Math.atan2(bx - ax, bz - az), len = Math.hypot(bx - ax, bz - az), nx = Math.cos(yaw) * off, nz = -Math.sin(yaw) * off;
    const f = footprint((ax + bx) / 2 + nx, (az + bz) / 2 + nz, 0.3, len, yaw), y = groundMin(f) - 0.05;
    parts.push({ g: conform(box(0.3, 0.3, len, (ax + bx) / 2 + nx, y - 0.25, (az + bz) / 2 + nz, 0x4e2e26, yaw), 0.07), f: f.slice(1) });
  }
  return prop(name, parts);
}

export function escalanteDressingPieces() {
  const pcs = [], [sx, sz] = ESCALANTE.steeple, Zs = 372 + DZ;
  // lit lanterns either side of the church door, a tall one by the sunk steeple (S1E10 door; lantern itself unsure, genre)
  pcs.push(prop("door-lamps", [...lamppost(sx - 2.1, sz + 2.2), ...lamppost(sx + 2.1, sz + 2.2)]));
  // the church pews (S1E10): two more rows spilled out of the door, one stacked on its side
  // street: hitching rails and troughs in front of the south row, barrels and crates at the doors, blank signboards and lit lamps
  pcs.push(hitch("rail-0", -400 + DX, Zs - 4.2, 5, 0), hitch("rail-1", -380 + DX, Zs - 4.2, 5, 0), hitch("rail-2", -429 + DX, Zs + 4.6, 5, Math.PI));
  pcs.push(trough("trough-0", -389 + DX, Zs - 3.7, 0), trough("trough-1", -437 + DX, Zs + 4.2, Math.PI));
  pcs.push(prop("barrels-0", [...barrel(-411 + DX, Zs - 8), ...barrel(-410 + DX, Zs - 6.9)]), prop("barrels-1", [...barrel(-427 + DX, Zs - 6.2)]), prop("barrels-2", [...barrel(-424 + DX, Zs + 6.3), ...barrel(-423 + DX, Zs + 7.4)]));
  pcs.push(prop("crates-0", [crate(-424 + DX, Zs - 6.5, 0.8, 0.2), crate(-423.1 + DX, Zs - 5.8, 0.6, -0.3), crate(-424 + DX, Zs - 6.5, 0.55, 0.9, TIM_DK)]));
  pcs.push(prop("hay", [blk(1.1, 0.5, 0.55, -444 + DX, Zs - 6.5, HAY, 0.3), blk(1.1, 0.5, 0.55, -443.4 + DX, Zs - 6.0, HAY, -0.1, 0.5)]));
  pcs.push(prop("street-lamps", [...lamppost(-436 + DX, Zs - 1.5), ...lamppost(-406 + DX, Zs + 1.5), ...lamppost(-383 + DX, Zs - 1.5)]));
  pcs.push(prop("signboards", [pst(-450 + DX, Zs - 4.8, 0.05, 2.1, TIM, 5), pst(-446 + DX, Zs - 4.8, 0.05, 2.1, TIM, 5), blk(3.4, 0.6, 0.06, -448 + DX, Zs - 4.8, TIM_DK, 0, 1.55)]));
  // wrecked wagon and a dead camp between the halt and the steeple, wheel ruts from the platform to the church
  pcs.push(wagon("wagon", sx - 9.5, sz + 3.8, 0.5), camp("camp", sx + 5.5, sz + 0.6));
  pcs.push(prop("stack-0", [...barrel(sx - 6.5, sz - 1), ...barrel(sx - 5.7, sz - 1.9, TIM), crate(sx - 7.0, sz - 2.6, 0.8, 0.4), crate(sx - 6.2, sz - 3.6, 0.65, 0.1)]));
  pcs.push(rutRow("ruts-a", [[-369, -394], [-366, -396.5], [-362, -398.5], [-358, -400.5]], -0.75), rutRow("ruts-b", [[-369, -394], [-366, -396.5], [-362, -398.5], [-358, -400.5]], 0.75));
  // graveyard fence: posts and two rails round the crosses, a gap left at the middle of the south side for the gate
  { const x0 = GRX - 8.5, x1 = GRX + 8.5, zA = 332 + DZ + 3.5, zB = 332 + DZ - 6.5, fence = [];
    const run = (ax, az, bx, bz, skip) => { const n = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) / 2.4)), yaw = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
      for (let i = 0; i <= n; i++) { const t = i / n, px = ax + (bx - ax) * t, pz = az + (bz - az) * t; if (!skip || !skip(t)) fence.push(pst(px, pz, 0.06, 1.1, TIM, 5)); if (i < n && (!skip || (!skip(t) && !skip(t + 1 / n)))) { const mx = ax + (bx - ax) * (t + 0.5 / n), mz = az + (bz - az) * (t + 0.5 / n); for (const hh of [0.45, 0.85]) fence.push(loose(box(Math.hypot(bx - ax, bz - az) / n, 0.07, 0.05, mx, GY(mx, mz) + hh, mz, TIM_DK, yaw), px, pz)); } } };
    run(x0, zA, x1, zA, (t) => t > 0.4 && t < 0.6); run(x0, zB, x1, zB); run(x0, zA, x0, zB); run(x1, zA, x1, zB);
    pcs.push(prop("graveyard-fence", fence)); }
  // tumbleweeds blown against the drifts
  const R = rng(77);
  for (let i = 0; i < 5; i++) { const x = sx - 18 + R() * 30, z = sz - 12 + R() * 22; pcs.push(piece(`tumbleweed-${i}`, rock(0.4, 0.4, x, GY(x, z), z, 0x6a5736, R() * 3), x, z, GY(x, z), [[x, z]])); }
  return pcs;
}

export function buildEscalante() {
  const pcs = [], R = rng(2024);
  const Z0 = 372 + DZ; // street runs along x at this z
  [[-446, -1], [-430, -1], [-414, -1]].forEach(([x], i) => pcs.push(front(`front-${i}`, x + DX, Z0 - 10, 8 + (i % 2), 6, 4.2 + i * 0.3, 0, WOOD[i], i === 1 ? 0 : -1)));
  [[-440, 1], [-418, 1]].forEach(([x], i) => pcs.push(front(`front-${i + 3}`, x + DX, Z0 + 10, 8, 6, 4.4 + i * 0.4, Math.PI, WOOD[i + 3], i === 0 ? 1 : -1)));

  { // the intact white church, behind the street, door facing south
    const x = CHX, z = 349 + DZ, foot = footprint(x, z, 7, 12), y = groundMin(foot) - 0.05, sk = 1.2;
    pcs.push(piece("church", [
      conform(box(7, 5 + sk, 12, x, y - sk, z, WHITE)),
      gable(7.4, 3, 12.4, x, y + 5, z, GREY, Math.PI / 2),
      box(2.6, 4 + sk, 2.6, x, y - sk + 5, z + 4.2, WHITE),   // plain square steeple, sits on the front end
      pyramid(3, 3.2, x, y + 9, z + 4.2, GREY),
      cross(1.6, x, y + 12.2, z + 4.2, 0xcfc8b8, 0, 0, 0.1),
      box(1.25, 2.4, 0.12, x, y, z + 6.04, 0x1a1612), box(1.7, 0.14, 0.24, x, y + 2.4, z + 6.06, WHITE_DK), box(2.2, 0.18, 0.8, x, y - 0.05, z + 6.4, WHITE_DK), // door, lintel, step
      ...[-3.5, 0.5].flatMap((dz) => [-1, 1].flatMap((k) => [box(0.1, 1.9, 1.1, x + k * 3.52, y + 1.5, z + dz, WHITE_DK), box(0.14, 1.55, 0.8, x + k * 3.54, y + 1.67, z + dz, 0x1c2430)])), // four side windows
    ], x, z, y, foot));
  }
  { // graveyard behind the church: small white crosses, slightly crooked
    for (let i = 0; i < 12; i++) {
      const x = GRX - 6 + (i % 6) * 2.6 + R() * 0.5, z = 332 + DZ - Math.floor(i / 6) * 3 + R() * 0.4, y = heightAt(x, z) - 0.05;
      pcs.push(piece(`grave-${i}`, cross(0.9 + R() * 0.3, x, y, z, 0x9a9486, R() * 0.5 - 0.25, R() * 0.2 - 0.1), x, z, y, [[x, z]]));
    }
  }
  { // dead tree at the end of the street
    const x = -452 + DX, z = 384 + DZ, y = heightAt(x, z) - 0.05;
    pcs.push(piece("dead-tree", [
      post(0.12, 0.28, 4.2, 5, x, y, z, DEAD),
      post(0.04, 0.09, 2.0, 4, x, y + 2.8, z, DEAD, -0.9, 0.3),
      post(0.04, 0.09, 1.7, 4, x, y + 3.2, z, DEAD, 0.8, -0.4),
      post(0.03, 0.07, 1.4, 4, x, y + 3.6, z, DEAD, -0.5, 2.2),
    ], x, z, y, [[x, z]]));
  }
  { // the buried steeple: only the top shows above a sand mound; the tower base is sunk 6 m (its top stands 1.5 m clear)
    const [x, z] = ESCALANTE.steeple, g = heightAt(x, z), foot = [[x, z]];
    pcs.push(piece("buried-steeple", [
      mound(18, 1.2, 12, x, g - 0.1, z, groundColorAt(x, z, "night"), groundColorAt(x, z, "day")), // the chunk ground colour, so the mound blends in
      box(3, 7.5, 3, x, g - 6, z, WHITE),
      pyramid(3.2, 2.5, x, g + 1.5, z, GREY),
      cross(2, x, g + 3.9, z, 0xcfc8b8, 0.3, 0.12, 0.15),
      box(2.8, 0.14, 1.9, x + 4.2, g + 0.3, z - 1, GREY, 0.2, 0.3, 0.1), // a roof panel fallen into the sand
    ], x, z, g, foot, true));
  }
  pcs.push(...escalanteDressingPieces());
  return pcs;
}
