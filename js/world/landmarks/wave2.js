// js/world/landmarks/wave2.js (P3-17): the second wave of places. Pariah (arch, bunting, shelter), Las Mudas (adobe village round a
// well), Fort Forlorn Hope (plain stockade, grey pennant), the End of the Line overlook (a rail at the drop, the line running on into
// rock) and the Ghost Nation camp's plaque plus three dark watchers. Every wall is conformed to heightAt; collider footprints live in
// wave2-data.js. Flat colours only. R4 budget per place is in the data file.
import { heightAt } from "../height.js";
import { box, gable, post, mound, pyramid, rock, rng, footprint, groundMin, piece, conform } from "./parts.js";
import { PARIAH, PARIAH_PARTS, MUDAS, MUDAS_PARTS, FORT, FORT_TOWER, FORT_POLE, ENDLINE, endlineFrame, GHOST } from "./wave2-data.js";

const ADOBE = 0x8c7658, ADOBE2 = 0x7a664c, WOOD = 0x6a5e50, ROOF = 0x4a423a, GREY = 0x7a7a80, TIE = 0x4c4238, IRON = 0x58585e, STONE = 0x6e6a62, ROCK = 0x4a4a54;
const DARKW = 0x4e3e2e, FLAGS = [0xb8554a, 0xd8c070, 0x6a8ab0, 0xd2cec2];
const SK = 1.2, at = (x, z) => heightAt(x, z) - 0.05;
const yawOf = (dx, dz) => Math.atan2(-dz, dx); // box local +x turned to point along (dx, dz)

/** A wall box seated on the ground by conform(): returns {geo, foot}. */
export function seated(x, z, w, d, h, hex, yaw = 0, y0 = null, sink = 0.1) {
  const foot = footprint(x, z, w, d, yaw), y = (y0 === null ? groundMin(foot) : y0 === "max" ? Math.max(...foot.map(([fx, fz]) => heightAt(fx, fz))) : y0) - 0.05; // "max": top clears the highest corner (thin pieces on a slope)
  return { geo: conform(box(w, h + SK, d, x, y - SK, z, hex, yaw), sink), foot, y };
}
/** A straight wall from a to b in `len`-sized panels; one piece. Returns pieces with panel tops pointed. */
function panels(name, x0, z0, x1, z1, th, h, hex, len = 4) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / len)), yaw = yawOf(x1 - x0, z1 - z0), geos = [], foot = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, s = seated(x, z, L / n + 0.02, th, h, hex, yaw);
    geos.push(s.geo); foot.push(...s.foot.slice(1));
  }
  return piece(name, geos, (x0 + x1) / 2, (z0 + z1) / 2, groundMin(foot) - 0.05, foot);
}
/** A one-room house: seated body, a gabled or flat roof. */
function house(name, x, z, w, d, h, yaw, hex, flat, detail = false, litWin = false) {
  const s = seated(x, z, w, d, h, hex, yaw), geos = [s.geo];
  if (detail) geos.push(...adobeDetail(x, z, w, d, h, yaw, s.y, litWin));
  if (flat) geos.push(box(w + 0.3, 0.3, d + 0.3, x, s.y + h, z, ADOBE2, yaw));
  else geos.push(gable(w + 0.4, 1.2, d * 0.95, x, s.y + h, z, ROOF, yaw + Math.PI / 2));
  return piece(name, geos, x, z, s.y, s.foot);
}
/** Village house details on the wall facing the well (local -v side): a plank door under a lintel, a window either side, a window in
 *  the end wall, and four roof beams (vigas) poking through the front parapet. Boxes sit on heightAt at their own spot. */
function adobeDetail(x, z, w, d, h, yaw, y0, litWin = false) {
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v) => [x + u * c + v * s, z - u * s + v * c], out = [], DARK = 0x1c1812, FRAME = 0x5a4a38, LIT = 0xd89038;
  const [dx, dz] = P(0, -d / 2 - 0.04), gy = heightAt(dx, dz) - 0.06;
  out.push(box(1.05, y0 + 1.95 - gy, 0.1, dx, gy, dz, DARK, yaw), box(1.4, 0.18, 0.2, dx, y0 + 1.9, dz, FRAME, yaw));
  const [sx, sz] = P(0, -d / 2 - 0.32), sy = heightAt(sx, sz) - 0.05;
  out.push(box(1.3, Math.max(0.12, y0 + 0.12 - sy), 0.5, sx, sy, sz, STONE, yaw)); // stone doorstep
  for (const [k, u] of [[-w * 0.3, -w * 0.3], [w * 0.3, w * 0.3]].map((p, idx) => [idx, p[0]])) {
    const [wx, wz] = P(u, -d / 2 - 0.03);
    out.push(box(0.7, 0.6, 0.08, wx, y0 + 1.35, wz, k === 0 && litWin ? LIT : DARK, yaw), box(0.86, 0.1, 0.14, wx, y0 + 1.95, wz, FRAME, yaw));
    for (const sgn of [-1, 1]) { const [sx2, sz2] = P(u + sgn * 0.44, -d / 2 - 0.04); out.push(box(0.16, 0.6, 0.07, sx2, y0 + 1.35, sz2, DARKW, yaw)); } // wooden shutters
  }
  for (const side of [-1, 1]) {
    const [wx, wz] = P(side * (w / 2 + 0.03), 0.4);
    out.push(box(0.08, 0.55, 0.65, wx, y0 + 1.4, wz, DARK, yaw), box(0.12, 0.09, 0.8, wx, y0 + 1.95, wz, FRAME, yaw));
  }
  { const [bx, bz] = P(0, d / 2 + 0.03); out.push(box(0.7, 0.55, 0.08, bx, y0 + 1.4, bz, DARK, yaw), box(0.86, 0.09, 0.14, bx, y0 + 1.95, bz, FRAME, yaw)); } // rear window
  for (let i = 0; i < 4; i++) { const [bx, bz] = P(-w * 0.36 + i * (w * 0.24), -d / 2 - 0.12); out.push(box(0.14, 0.14, 0.6, bx, y0 + h - 0.35, bz, FRAME, yaw + Math.PI / 2)); }
  return out;
}
/** A short string of bunting flags from (ax,ay,az) to (bx,by,bz), sagging a little. */
function bunting(ax, ay, az, bx, by, bz, n, R) {
  const out = [], yaw = yawOf(bx - ax, bz - az);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, sag = Math.sin(t * Math.PI) * 0.35;
    out.push(box(0.4, 0.34, 0.03, ax + (bx - ax) * t, ay + (by - ay) * t - sag - 0.34, az + (bz - az) * t, FLAGS[(i + (R() * 2 | 0)) % 4], yaw));
  }
  return out;
}

export function buildPariah() {
  const pcs = [], R = rng(1730), { x: cx } = PARIAH, { archZ: az, archHalf: ah } = PARIAH_PARTS;
  { // the arch: two posts, a beam, flags hung from the beam
    const xs = [cx - ah, cx + ah], ys = xs.map((x) => at(x, az)), top = Math.min(...ys) + 4.4;
    pcs.push(piece("arch", [
      ...xs.map((x, i) => post(0.26, 0.33, 4.4 + (ys[i] - Math.min(...ys)), 6, x, ys[i], az, WOOD)),
      box(2 * ah + 1.2, 0.4, 0.4, cx, top, az, WOOD),
      ...bunting(cx - ah, top, az + 0.3, cx + ah, top, az + 0.3, 9, R),
    ], cx, az, Math.min(...ys), xs.map((x) => [x, az])));
  }
  { // the shelter: back and two side walls and a sloped roof, open to the street
    const { x, z } = PARIAH_PARTS.shelter, w = 5.5, d = 4, g = groundMin(footprint(x, z, w, d)), geos = [], foot = [];
    for (const [px, pz, pw, pd] of [[x, z - d / 2 + 0.15, w, 0.3], [x - w / 2 + 0.15, z, 0.3, d], [x + w / 2 - 0.15, z, 0.3, d]]) {
      const s = seated(px, pz, pw, pd, 2.6, WOOD, 0, g); geos.push(s.geo); foot.push(...s.foot.slice(1));
    }
    geos.push(box(w + 0.6, 0.18, d + 0.6, x, g - 0.05 + 2.7, z, ROOF, 0, 0, -0.0));
    geos.push(...bunting(x - w / 2, g + 2.5, z + d / 2 + 0.25, x + w / 2, g + 2.5, z + d / 2 + 0.25, 7, R));
    // detail: floorboards, battens so the walls read as planks, front posts, a bench; every column stands on its own ground height
    const col = (bx, bz, top, bw, bd, hex) => geos.push(box(bw, g + top - at(bx, bz), bd, bx, at(bx, bz), bz, hex));
    geos.push(seated(x, z + 0.1, w - 0.6, d - 0.5, 0.05, 0x3a2e24, 0, "max", 0.05).geo, box(w - 1.2, 0.07, 0.4, x, g + 0.95, z - d / 2 + 0.55, 0x8a7650));
    for (let i = 0; i < 7; i++) col(x - w / 2 + 0.55 + i * ((w - 1.1) / 6), z - d / 2 + 0.33, 2.35, 0.1, 0.05, DARKW);
    for (const k of [-1, 1]) {
      for (let i = 0; i < 5; i++) col(x + k * (w / 2 + 0.02), z - d / 2 + 0.6 + i * ((d - 1.2) / 4), 2.35, 0.05, 0.1, DARKW);
      col(x + k * (w / 2 - 0.1), z + d / 2 + 0.2, 2.7, 0.2, 0.2, WOOD); col(x + k * (w / 2 - 0.9), z - d / 2 + 0.55, 0.95, 0.1, 0.34, DARKW);
    }
    pcs.push(piece("shelter", geos, x, z, g - 0.05, foot));
  }
  { // the hut: a plank door in the end wall facing the street, a lintel and a step, one window in the south wall, a stove pipe on the ridge
    const h = PARIAH_PARTS.hut, hp = house("hut", h.x, h.z, h.w, h.d, 2.7, h.yaw, WOOD, false), c = Math.cos(h.yaw), sn = Math.sin(h.yaw), y0 = hp.y, DARK = 0x1c1812;
    const P = (u, v) => [h.x + u * c + v * sn, h.z - u * sn + v * c];
    const [dx, dz] = P(h.w / 2 + 0.04, 0), gy = heightAt(dx, dz) - 0.06, [sx, sz] = P(h.w / 2 + 0.25, 0), [wx, wz] = P(-0.8, h.d / 2 + 0.03), [px, pz] = P(0, 1.0);
    hp.geos.push(box(0.1, y0 + 1.95 - gy, 0.95, dx, gy, dz, DARK, h.yaw), box(0.16, 0.14, 1.25, dx, y0 + 1.95, dz, DARKW, h.yaw), box(0.5, 0.12, 1.3, sx, heightAt(sx, sz) - 0.06, sz, WOOD, h.yaw),
      box(0.75, 0.55, 0.08, wx, y0 + 1.3, wz, DARK, h.yaw),
      post(0.07, 0.08, 0.9, 6, px, y0 + 2.7 + 0.9, pz, IRON));
    pcs.push(hp);
  }
  return pcs;
}

function lantern(geos, x, y, z) {
  geos.push(box(0.06, 0.14, 0.06, x, y - 0.14, z, DARKW), box(0.14, 0.2, 0.14, x, y - 0.34, z, 0xe8a840), box(0.18, 0.05, 0.18, x, y - 0.14, z, DARKW), box(0.16, 0.04, 0.16, x, y - 0.38, z, DARKW));
}
function horse(name, x, z, yaw, coat) {
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  const geos = [], foot = [], legPts = [[-0.22, -0.55], [0.22, -0.55], [-0.22, 0.55], [0.22, 0.55]].map(([u, v]) => P(u, v));
  const gy = Math.min(...legPts.map(([lx, lz]) => at(lx, lz))), bodyY = gy + 0.95;
  for (const [lx, lz] of legPts) { const ly = at(lx, lz); geos.push(post(0.05, 0.06, bodyY + 0.15 - ly, 5, lx, ly, lz, coat)); foot.push([lx, lz]); }
  geos.push(box(0.56, 0.52, 1.45, x, bodyY, z, coat, yaw)); // barrel
  geos.push(box(0.58, 0.08, 0.55, x, bodyY + 0.48, z, 0x3a281a, yaw)); // saddle
  const [nx, nz] = P(0, 0.72), [hx, hz] = P(0, 0.98), [tx, tz] = P(0, -0.78);
  geos.push(box(0.24, 0.62, 0.3, nx, bodyY + 0.34, nz, coat, yaw, 0, -0.45)); // neck
  geos.push(box(0.22, 0.24, 0.52, hx, bodyY + 0.78, hz, coat, yaw, 0, 0.35)); // head
  for (const u of [-0.07, 0.07]) { const [ex, ez] = P(u, 0.88); geos.push(pyramid(0.06, 0.12, ex, bodyY + 1.0, ez, coat, yaw)); } // ears
  geos.push(box(0.08, 0.52, 0.12, tx, bodyY - 0.1, tz, 0x241a14, yaw, 0, 0.25)); // tail
  return piece(name, geos, x, z, Math.min(...foot.map(([fx, fz]) => heightAt(fx, fz))) - 0.05, foot);
}
function chicken(geos, foot, x, z, yaw, coat) {
  const y = at(x, z), c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  foot.push([x, z]);
  geos.push(post(0.02, 0.02, 0.12, 4, x - 0.04, y, z, 0xb88030), post(0.02, 0.02, 0.12, 4, x + 0.04, y, z, 0xb88030));
  geos.push(box(0.18, 0.18, 0.26, x, y + 0.12, z, coat, yaw));
  const [hx, hz] = P(0, 0.14), [tx, tz] = P(0, -0.15);
  geos.push(box(0.1, 0.12, 0.1, hx, y + 0.24, hz, coat, yaw), box(0.04, 0.05, 0.06, hx, y + 0.35, hz, 0xa83024, yaw)); // head + comb
  geos.push(pyramid(0.1, 0.14, tx, y + 0.24, tz, coat, yaw)); // tail
}

export function buildMudas() {
  const pcs = [], { x, z } = MUDAS_PARTS.well;
  { // the well: 4-sided stone coping, two posts, crossbeam with windlass crank, bucket, hanging lantern, wet stone apron
    const w = 2.4, s = seated(x, z, w, w, 1, STONE), top = s.y + 1;
    const geos = [s.geo, post(0.08, 0.1, 1.9, 5, x - 0.9, top, z, WOOD), post(0.08, 0.1, 1.9, 5, x + 0.9, top, z, WOOD), box(2.2, 0.14, 0.14, x, top + 1.9, z, WOOD),
      box(1.3, 0.02, 1.3, x, top + 0.01, z, 0x14161c), // dark mouth
      post(0.015, 0.015, 0.8, 4, x, top + 1.1, z, TIE), post(0.14, 0.11, 0.26, 7, x, top + 0.84, z, WOOD), // rope and bucket
      box(2.6, 0.12, 0.3, x, top, z - 1.15, STONE), box(2.6, 0.12, 0.3, x, top, z + 1.15, STONE), // N/S coping
      box(0.3, 0.12, 2.0, x - 1.15, top, z, STONE), box(0.3, 0.12, 2.0, x + 1.15, top, z, STONE), // E/W coping
      box(0.28, 0.08, 0.08, x + 1.1, top + 1.92, z, IRON), box(0.08, 0.22, 0.08, x + 1.24, top + 1.78, z, WOOD)]; // windlass crank
    lantern(geos, x + 0.9, top + 1.75, z + 0.22);
    pcs.push(piece("well", geos, x, z, s.y, s.foot));
  }
  MUDAS_PARTS.houses.forEach((h, i) => {
    const hh = 2.9 + (i % 3) * 0.2, p = house("house-" + i, h.x, h.z, h.w, h.d, hh, h.yaw, i % 2 ? ADOBE : ADOBE2, true, true, i === 0 || i === 2 || i === 4);
    p.foot = p.foot.slice(1); // drop centre so extra posts don't make length !== 5 trigger a centre check
    const c = Math.cos(h.yaw), sn = Math.sin(h.yaw), P = (u, v) => [h.x + u * c + v * sn, h.z - u * sn + v * c];
    if (i === 0 || i === 2) { // timber ramada / porch awning on the well-facing front + lantern
      const pw = h.w * 0.72, pd = i === 2 ? 1.45 : 1.9, py = p.y + 2.45;
      for (const u of [-pw / 2, pw / 2]) {
        const [px, pz] = P(u, -h.d / 2 - pd), gy = at(px, pz);
        p.geos.push(post(0.08, 0.1, py - gy, 5, px, gy, pz, WOOD));
        p.foot.push([px, pz]);
      }
      const [bx, bz] = P(0, -h.d / 2 - pd);
      p.geos.push(box(pw + 0.4, 0.14, 0.14, bx, py, bz, WOOD, h.yaw));
      for (let k = 0; k < 6; k++) {
        const [rx, rz] = P(-pw / 2 + k * (pw / 5), -h.d / 2 - pd / 2);
        p.geos.push(box(0.1, 0.1, pd + 0.3, rx, py + 0.14, rz, DARKW, h.yaw));
      }
      const [lx, lz] = P(pw / 2 - 0.1, -h.d / 2 - pd + 0.15);
      lantern(p.geos, lx, py, lz);
    }
    if (i === 1 || i === 3) { // wooden ladder to the flat roof
      const u0 = h.w * 0.28, topY = p.y + hh + 0.45;
      for (const side of [-0.24, 0.24]) {
        const [lx, lz] = P(u0 + side, -h.d / 2 - 0.55), ly = at(lx, lz);
        p.geos.push(post(0.035, 0.045, topY - ly, 4, lx, ly, lz, DARKW));
        p.foot.push([lx, lz]);
      }
      for (let r = 0; r < 7; r++) {
        const [rx, rz] = P(u0, -h.d / 2 - 0.55);
        p.geos.push(box(0.5, 0.04, 0.05, rx, p.y + 0.4 + r * 0.44, rz, WOOD, h.yaw));
      }
    }
    if (i === 2 || i === 4) { // wooden bench against the well-side wall
      const [bx, bz] = P(1.8, -h.d / 2 - 0.45), y0 = groundMin(footprint(bx, bz, 1.5, 0.4, h.yaw)) - 0.05;
      for (const u of [-0.6, 0.6]) {
        const [lx, lz] = P(1.8 + u, -h.d / 2 - 0.45), ly = at(lx, lz);
        p.geos.push(post(0.05, 0.06, y0 + 0.4 - ly, 4, lx, ly, lz, DARKW));
        p.foot.push([lx, lz]);
      }
      p.geos.push(box(1.6, 0.07, 0.4, bx, y0 + 0.4, bz, WOOD, h.yaw));
    }
    p.y = groundMin(p.foot) - 0.05;
    pcs.push(p);
  });
  // Two horses tied at the west hitching rail (S1E4)
  pcs.push(horse("horse-bay", x - 4.9, z + 3.4, 0.25, 0x5c3824));
  pcs.push(horse("horse-buckskin", x - 3.6, z + 3.5, -0.15, 0x825834));
  { // Four chickens pecking in the courtyard dirt
    const geos = [], foot = [];
    for (const [cx, cz, cyaw, col] of [[x + 1.5, z - 3.5, 0.6, 0xd0c6b0], [x + 2.2, z - 3.9, 2.1, 0x8c5230], [x - 2.3, z + 5.2, -0.8, 0xd0c6b0], [x + 5.8, z + 5.6, 1.2, 0x9c683c]]) {
      chicken(geos, foot, cx, cz, cyaw, col);
    }
    pcs.push(piece("chickens", geos, x, z, groundMin(foot) - 0.05, foot));
  }
  { // Two-wheeled wooden handcart between house-4 and house-0
    const cx = x + 6.5, cz = z - 6.5, yaw = 0.55, c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v) => [cx + u * c + v * s, cz - u * s + v * c];
    const geos = [], foot = [], wPts = [[-0.62, 0], [0.62, 0]].map(([u, v]) => P(u, v));
    const gy = Math.min(...wPts.map(([wx, wz]) => at(wx, wz))), wy = gy + 0.42;
    for (const [wx, wz] of wPts) {
      const ly = at(wx, wz);
      geos.push(box(0.08, 0.72, 0.72, wx, ly, wz, DARKW, yaw)); // wheel grounded at ly
      foot.push([wx, wz]);
    }
    geos.push(box(1.1, 0.1, 1.6, cx, wy, cz, WOOD, yaw)); // cart bed
    const [bx, bz] = P(0, -0.76), [fx, fz] = P(0, 0.76), [lx, lz] = P(-0.52, 0), [rx, rz] = P(0.52, 0);
    geos.push(box(1.1, 0.34, 0.08, bx, wy + 0.1, bz, DARKW, yaw), box(1.1, 0.34, 0.08, fx, wy + 0.1, fz, DARKW, yaw));
    geos.push(box(0.08, 0.34, 1.6, lx, wy + 0.1, lz, DARKW, yaw), box(0.08, 0.34, 1.6, rx, wy + 0.1, rz, DARKW, yaw));
    for (const u of [-0.4, 0.4]) {
      const [hx, hz] = P(u, 1.15), hy = at(hx, hz);
      geos.push(post(0.035, 0.04, 0.55, 4, hx, hy, hz, WOOD, 0, yaw));
      foot.push([hx, hz]);
    }
    geos.push(box(0.55, 0.38, 0.55, cx - 0.1, wy + 0.1, cz - 0.15, 0x5a4632, yaw + 0.15)); // crate on cart
    pcs.push(piece("handcart", geos, cx, cz, Math.min(...foot.map(([px, pz]) => heightAt(px, pz))) - 0.05, foot));
  }
  { // Adobe horno (domed clay oven) beside house-4 (S1E4)
    const ox = x + 4.8, oz = z - 8.2, s = seated(ox, oz, 1.6, 1.6, 0.4, ADOBE2), top = s.y + 0.4;
    const geos = [s.geo, post(0.55, 0.72, 0.65, 8, ox, top, oz, ADOBE), mound(0.55, 0.38, 8, ox, top + 0.65, oz, ADOBE),
      box(0.45, 0.48, 0.16, ox, top, oz + 0.66, 0x18120e), box(0.28, 0.14, 0.18, ox, top + 0.04, oz + 0.65, 0xd86020)]; // dark mouth + ember glow
    pcs.push(piece("horno", geos, ox, oz, s.y, s.foot));
  }
  { // Woven blanket / laundry drying line near house-3
    const lx = x - 6.2, lz = z - 7.5, p1 = [lx - 1.1, lz + 0.4], p2 = [lx + 1.1, lz - 0.4];
    const y1 = at(p1[0], p1[1]), y2 = at(p2[0], p2[1]), top = Math.min(y1, y2) + 1.75;
    const geos = [post(0.05, 0.06, top - y1, 5, p1[0], y1, p1[1], DARKW), post(0.05, 0.06, top - y2, 5, p2[0], y2, p2[1], DARKW),
      box(2.35, 0.05, 0.05, lx, top - 0.05, lz, WOOD, 0.35),
      box(0.75, 0.85, 0.08, lx - 0.45, top - 0.9, lz + 0.16, 0x9e3a2e, 0.35),
      box(0.65, 0.75, 0.08, lx + 0.45, top - 0.8, lz - 0.16, 0xc89a48, 0.35)];
    pcs.push(piece("drying-line", geos, lx, lz, Math.min(y1, y2), [p1, p2]));
  }
  { // Low adobe courtyard wall & desert prickly-pear/agave cluster near house-3/house-4 gap
    const wx = x + 1.2, wz = z - 10.2, s = seated(wx, wz, 3.6, 0.45, 0.85, ADOBE2, 0.15);
    const geos = [s.geo, box(3.7, 0.1, 0.55, wx, s.y + 0.85, wz, ADOBE, 0.15)], foot = s.foot.slice(1);
    for (const [ax, az] of [[wx - 1.2, wz + 0.6], [wx + 1.1, wz + 0.7]]) {
      const ay = at(ax, az);
      for (let k = 0; k < 5; k++) geos.push(box(0.12, 0.45, 0.06, ax, ay + 0.05, az, 0x3e5c34, k * 1.25, 0.4));
      foot.push([ax, az]);
    }
    pcs.push(piece("courtyard-wall", geos, wx, wz, groundMin(foot) - 0.05, foot));
  }
  return pcs;
}

const LOG = [0x6b4f34, 0x5f452e, 0x765839], LOG_SINK = 0.3, LOG_GAP = 0.56;
/** A stockade wall from a to b: upright pointed logs side by side, each base at heightAt of its own spot (sunk LOG_SINK), heights vary a little. */
function stockade(name, x0, z0, x1, z1, R) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / LOG_GAP)), geos = [], foot = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, gy = heightAt(x, z), h = 3.2 + R() * 0.55, c = LOG[(R() * 3) | 0], by = gy - LOG_SINK;
    geos.push(post(0.28, 0.28, h, 4, x, by, z, c, 0, R()), mound(0.28, 0.5, 4, x, by + h, z, c)); // the log, then its point
    foot.push([x, z]);
  }
  return piece(name, geos, (x0 + x1) / 2, (z0 + z1) / 2, Math.min(...foot.map(([x, z]) => heightAt(x, z))), foot, true);
}
export function buildFort() {
  const pcs = [], R = rng(1944), { x, z, half: H, gate: G } = FORT;
  pcs.push(stockade("wall-n", x - H, z - H, x + H, z - H, R), stockade("wall-e", x + H, z - H, x + H, z + H, R), stockade("wall-w", x - H, z + H, x - H, z - H, R));
  pcs.push(stockade("wall-s1", x - H, z + H, x - G - 0.4, z + H, R), stockade("wall-s2", x + G + 0.4, z + H, x + H, z + H, R));
  { const gxs = [x - G, x + G], ys = gxs.map((gx) => at(gx, z + H)), top = Math.max(...ys) + 4.6; // gate: two tall posts, a crossbeam
    pcs.push(piece("gate", [...gxs.map((gx, i) => post(0.3, 0.34, top - ys[i] + LOG_SINK, 6, gx, ys[i] - LOG_SINK, z + H, LOG[1])), box(2 * G + 1.2, 0.42, 0.42, x, top, z + H, LOG[0])], x, z + H, Math.min(...ys), gxs.map((gx) => [gx, z + H]), true));
  }
  { const { tx, tz, w } = FORT_TOWER, hw = w / 2, legs = [[-hw, -hw], [hw, -hw], [hw, hw], [-hw, hw]].map(([u, v]) => [tx + u, tz + v]), ys = legs.map(([lx, lz]) => at(lx, lz)), g = Math.min(...ys), deck = g + 4.6; // corner watchtower: four legs, a deck, a rail, a roof
    const geos = legs.map(([lx, lz], i) => post(0.2, 0.26, deck - ys[i] + 0.05, 5, lx, ys[i] - 0.05, lz, LOG[0])), cab = w + 0.3, ch = 2.0, DK = 0x2a2018, PLK = 0x4a3826;
    geos.push(box(w + 0.8, 0.2, w + 0.8, tx, deck, tz, LOG[1]));
    geos.push(box(cab, ch, cab, tx, deck + 0.2, tz, PLK), box(cab + 0.1, 0.16, cab + 0.1, tx, deck + 0.2 + ch - 0.16, tz, LOG[2])); // the cab: plank walls under a top plate, so the roof sits on them
    for (const sg of [-1, 1]) geos.push(box(0.9, 0.4, 0.06, tx, deck + 1.2, tz + sg * (cab / 2 + 0.02), DK), box(0.06, 0.4, 0.9, tx + sg * (cab / 2 + 0.02), deck + 1.2, tz, DK)); // look-out slits
    geos.push(pyramid(cab + 1.0, 1.1, tx, deck + 0.2 + ch, tz, ROOF)); // eaves on the wall tops with half a metre of overhang
    for (const u of [-1, 1]) geos.push(box(w + 0.7, 0.12, 0.12, tx, g + 1.6, tz + u * hw, LOG[1]), box(0.12, 0.12, w + 0.7, tx + u * hw, g + 2.4, tz, LOG[1])); // cross girts between the legs
    pcs.push(piece("tower", geos, tx, tz, g, legs));
  }
  { const bs = seated(x + 6, z - 6, 8, 4, 2.8, LOG[0]), b = piece("barracks", [bs.geo, gable(8.7, 1.3, 4.7, x + 6, bs.y + 2.8, z - 6, ROOF)], x + 6, z - 6, bs.y, bs.foot), y0 = bs.y, fz = z - 6 + 2.04, DARK = 0x1c1812, FR = LOG[2]; // plank door, two shuttered windows and a step on the courtyard face
    b.geos.push(box(1.1, 1.95, 0.1, x + 6, y0, fz, DARK), box(1.4, 0.16, 0.18, x + 6, y0 + 1.95, fz, FR), box(1.5, 0.12, 0.5, x + 6, heightAt(x + 6, fz + 0.3) - 0.06, fz + 0.3, FR));
    for (const u of [-2.4, 2.4]) b.geos.push(box(0.8, 0.7, 0.08, x + 6 + u, y0 + 1.2, fz, DARK), box(1.0, 0.1, 0.14, x + 6 + u, y0 + 1.9, fz, FR), box(1.0, 0.08, 0.16, x + 6 + u, y0 + 1.1, fz, FR));
    for (const u of [-3.5, -1.6, -1.2, 1.2, 1.6, 3.5]) b.geos.push(box(0.09, 2.8, 0.05, x + 6 + u, y0, fz + 0.01, FR)); // wall battens between the openings
    for (let i = 0; i < 7; i++) b.geos.push(box(0.09, 2.8, 0.05, x + 6 - 3.3 + i * 1.1, y0, z - 6 - 2.03, FR)); // and along the back wall
    pcs.push(b); }
  { const { px, pz } = FORT_POLE, y = at(px, pz); // a tall pole and a big grey pennant that clears the wall from the approach
    pcs.push(piece("pennant", [post(0.08, 0.13, 9, 5, px, y, pz, LOG[1]), box(2.8, 1.3, 0.04, px + 1.45, y + 7.5, pz, 0x9a9aa4, 0, 0, 0)], px, pz, y, [[px, pz]]));
  }
  // Confederado camp quarters and stores (S2E3 Virtù e Fortuna).
  // Keep the centre lane and the barracks threshold free; all dressing merges into this mesh.
  const TAU = Math.PI * 2, camp = [], feet = [], put = (g) => camp.push(g);
  const base = (px, pz, W, D, h, color, yaw = 0) => {
    const s = seated(px, pz, W, D, h, color, yaw); put(s.geo); feet.push(s.foot.slice(1).reduce((a,b) => heightAt(...a) < heightAt(...b) ? a : b)); return Math.max(...s.foot.map(([a,b]) => heightAt(a,b))) - 0.05;
  };
  for (const [u, v] of [[-8.4, -8.3], [-8.4, -0.2], [8.5, 6.5]]) {
    const px = x + u, pz = z + v, y = base(px, pz, 3.5, 3.8, 0.12, 0x514735);
    // Canvas A-frame with an open dark entrance, rolled flap and ridge pole.
    put(gable(3.5, 2.4, 3.8, px, y + 0.12, pz, 0x9b9174, Math.PI / 2));
    put(box(0.9, 1.65, 0.06, px, y + 0.12, pz + 1.94, 0x28251e));
    put(box(1.15, 0.16, 0.18, px, y + 1.77, pz + 1.96, 0xb2a78a));
    for (const side of [-1, 1]) {
      const sx = px + side * 1.65;
      put(post(0.045, 0.055, 0.48, 5, sx, at(sx,pz+2.15), pz+2.15, DARKW)); feet.push([sx,pz+2.15]);
    }
    for (let i=0;i<3;i++) put(box(0.65,0.11,1.7,px-1+i*0.72,y+0.13,pz+0.2,0x74694f));
    put(box(0.14,0.14,4.15,px,y+2.48,pz,WOOD));
  }
  // A plank supply wagon beside the west wall, with four broad wooden wheels.
  { const px=x-8.1,pz=z+5,y=base(px,pz,2.8,1.55,0.25,DARKW)+0.25;
    put(box(2.9,0.15,1.65,px,y+0.65,pz,WOOD));
    for(const side of [-1,1]) {
      put(box(2.9,0.65,0.12,px,y+0.8,pz+side*0.8,LOG[2]));
      for(const u of [-1,1]) {
        put(post(0.49,0.49,0.18,10,px+u,y+0.2,pz+side*1.0,0x392e24,Math.PI/2,Math.PI/2));
        put(box(0.1,0.85,0.12,px+u,y+0.22,pz+side*1.03,LOG[2]));
        put(box(0.85,0.1,0.12,px+u,y+0.59,pz+side*1.03,LOG[2]));
      }
    }
    for(const u of [-1.4,1.4]) put(box(0.12,0.65,1.65,px+u,y+0.8,pz,LOG[2]));
    for(const v of [-0.5,0.5]) put(box(2.1,0.12,0.12,px+2.1,y+0.55,pz+v,WOOD));
    for(const u of [-0.7,0.4]) put(box(0.85,0.65,0.85,px+u,y+0.8,pz,0x78674a));
  }
  // Stave barrels and strapped supply crates in two substantial stores clusters.
  for(const [u,v] of [[6,8.6],[7.1,9],[8.3,9],[9.4,9],[-3.1,-9.5],[-4.3,-9.5],[9.3,-1.8],[9.3,-0.6],[7.9,-1.8]]) {
    const px=x+u,pz=z+v,y=at(px,pz);feet.push([px,pz]);
    put(post(0.42,0.42,1.12,10,px,y,pz,0x756044));
    put(mound(0.42,0.025,10,px,y+1.12,pz,0x8a7650));
    for(const h of [0.16,0.83]) put(post(0.44,0.44,0.09,10,px,y+h,pz,IRON));
    for(let i=0;i<6;i++){const a=i*TAU/6;put(box(0.035,0.96,0.035,px+Math.cos(a)*0.422,y+0.08,pz+Math.sin(a)*0.422,DARKW));}
  }
  for(const [u,v] of [[3.4,8.8],[4.6,8.8],[-0.8,-9.5],[-2,-9.5]]) {
    const px=x+u,pz=z+v,y=base(px,pz,1.05,0.9,0.85,0x796246);
    for(const h of [0.12,0.68]) put(box(1.09,0.1,0.94,px,y+h,pz,DARKW));
    for(const a of [-0.34,0.34]) put(box(0.1,0.87,0.95,px+a,y,pz,LOG[2]));
    put(box(0.85,0.65,0.75,px,y+0.85,pz,WOOD));
  }
  // Split firewood reserve near the existing cook fire; individual ends read at eye height.
  for(let row=0;row<3;row++) for(let i=0;i<6-row;i++) {
    const px=x+8.8+(i-(5-row)/2)*0.23,pz=z+1.1,y=at(px,pz);
    const log = box(0.21,0.21,1.4,px,y+row*0.2,pz,LOG[(i+row)%3]);
    put(row===0 ? conform(log,0.05) : log);
    if(row===0) feet.push([px,pz-0.7]);
  }
  // Light: the cook fire gets an ember bed, layered flames and drifting sparks; lit lanterns and two lit windows warm the yard (bright vertex colours, same mesh).
  { const fx = x + 3.5, fz = z + 2.5, fy = at(fx, fz);
    put(box(0.62, 0.1, 0.62, fx, fy + 0.04, fz, 0xff5a1a, 0.4));
    for (const [r, h, dx, dz, c] of [[0.3, 0.75, 0, 0, 0xff7a20], [0.2, 1.05, 0.08, -0.05, 0xffc040], [0.11, 0.7, -0.04, 0.06, 0xfff4a8]]) put(mound(r, h, 6, fx + dx, fy + 0.14, fz + dz, c));
    for (const [dx, dy, dz] of [[0.2, 1.3, 0.1], [-0.15, 1.6, -0.2], [0.05, 1.9, 0.15]]) put(box(0.05, 0.05, 0.05, fx + dx, fy + dy, fz + dz, 0xffb040, dy));
    const FL = 0x5a4a38, lit = (lx, ly, lz) => { put(box(0.22, 0.06, 0.22, lx, ly - 0.02, lz, DARKW)); put(box(0.15, 0.24, 0.15, lx, ly - 0.26, lz, 0xffd870)); put(box(0.2, 0.04, 0.2, lx, ly - 0.3, lz, DARKW)); };
    const by = at(x + 6, z - 3.96); // barracks front (door and two windows) and its lit panes
    for (const u of [-1.0, 1.0]) { put(box(0.06, 0.4, 0.06, x + 6 + u, by + 2.15, z - 3.9, FL)); put(box(0.06, 0.06, 0.3, x + 6 + u, by + 2.38, z - 3.78, FL)); lit(x + 6 + u, by + 2.38, z - 3.7); }
    for (const u of [-2.4, 2.4]) put(box(0.6, 0.46, 0.04, x + 6 + u, by + 1.2, z - 3.92, 0xffc860));
    for (const gx of [x - G, x + G]) { const gy = at(gx, z + H); put(box(0.06, 0.06, 0.4, gx, gy + 3.1, z + H - 0.35, FL)); lit(gx, gy + 3.1, z + H - 0.55); } // gate posts, inner face
    for (const [px, pz] of [[x - 8.4 + 1.9, z - 8.3 + 2.1], [x - 8.4 + 1.9, z - 0.2 + 2.1]]) { const ty = at(px, pz); put(post(0.04, 0.05, 1.9, 5, px, ty, pz, DARKW)); lit(px, ty + 1.9, pz); feet.push([px, pz]); } // tent poles
  }
  pcs.push(piece('camp-quarters-and-stores',camp,x,z,groundMin(feet)-0.05,feet));
  return pcs;
}

export function buildEndline() {
  const pcs = [], F = endlineFrame(), R = rng(88), yaw = yawOf(F.tx, F.tz);
  { // the lookout rail: six posts and two bars along the ledge
    const geos = [], foot = [], n = 6;
    for (let i = 0; i < n; i++) { const [px, pz] = F.at(-F.railHalf + (2 * F.railHalf * i) / (n - 1), F.railV); foot.push([px, pz]); geos.push(post(0.07, 0.09, 1.25, 5, px, at(px, pz), pz, WOOD)); }
    const [ax, az] = F.at(0, F.railV), y = Math.min(...foot.map(([px, pz]) => at(px, pz)));
    // Each span follows the terrain between its own posts, instead of using the
    // lowest post for the whole rail (which left uphill posts sticking above it).
    for (let i = 1; i < n; i++) {
      const [x0, z0] = foot[i - 1], [x1, z1] = foot[i], y0 = at(x0, z0), y1 = at(x1, z1);
      const span = Math.hypot(x1 - x0, z1 - z0), rise = y1 - y0;
      for (const hy of [0.65, 1.15]) geos.push(box(Math.hypot(span, rise) + 0.06, 0.1, 0.1,
        (x0 + x1) / 2, (y0 + y1) / 2 + hy, (z0 + z1) / 2, WOOD, yaw, Math.atan2(rise, span)));
    }
    pcs.push(piece("lookout-rail", geos, ax, az, y, foot));
  }
  { // the line: ties and two rails along the ledge below, pitched to follow the terrain slope into the rock
    const len = F.stubTo - F.stubFrom, geos = [], foot = [], ties = Math.floor(len / 2), segs = Math.ceil(len / 3);
    const crossYaw = yaw + Math.PI / 2;
    for (let i = 0; i <= ties; i++) {
      const u = F.stubFrom + (i * len) / ties;
      const [lx, lz] = F.at(u, F.stubV - 0.85), [rx, rz] = F.at(u, F.stubV + 0.85), [tx, tz] = F.at(u, F.stubV);
      const yl = at(lx, lz), yr = at(rx, rz), rise = yr - yl;
      geos.push(box(1.75, 0.14, 0.34, tx, (yl + yr) / 2 - 0.02, tz, TIE, crossYaw, Math.atan2(rise, 1.7)));
      foot.push([lx, lz], [rx, rz]);
    }
    for (const side of [-0.7, 0.7]) for (let i = 0; i < segs; i++) {
      const u0 = F.stubFrom + (i * len) / segs, u1 = F.stubFrom + ((i + 1) * len) / segs;
      const [x0, z0] = F.at(u0, F.stubV + side), [x1, z1] = F.at(u1, F.stubV + side);
      const y0 = at(x0, z0) + 0.08, y1 = at(x1, z1) + 0.08, span = Math.hypot(x1 - x0, z1 - z0), rise = y1 - y0;
      geos.push(box(Math.hypot(span, rise) + 0.06, 0.14, 0.12, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, IRON, yaw, Math.atan2(rise, span)));
      foot.push([x0, z0], [x1, z1]);
    }
    pcs.push(piece("line", geos, F.at(0, F.stubV)[0], F.at(0, F.stubV)[1], groundMin(foot) - 0.05, foot));
  }
  { // the rock the line runs into, with base boulders
    const geos = [], foot = [], [bx, bz] = F.rockAt;
    [[0, 0, 3.4, 6.5], [2.6, 3.2, 2.7, 5], [-2.4, 3.4, 2.5, 4.4]].forEach(([u, v, r, h]) => {
      const [rx, rz] = F.at(20 + u, 6 + v); foot.push([rx, rz]); geos.push(rock(r, h, rx, at(rx, rz), rz, ROCK, R() * 3));
    });
    [[-3.6, 1.8, 1.2, 1.4], [-1.8, -0.6, 1.0, 1.1], [2.2, 0.4, 1.1, 1.3], [3.8, 2.0, 1.3, 1.5]].forEach(([u, v, r, h]) => {
      const [rx, rz] = F.at(20 + u, 6 + v); foot.push([rx, rz]); geos.push(rock(r, h, rx, at(rx, rz), rz, ROCK, R() * 3));
    });
    pcs.push(piece("rock", geos, bx, bz, groundMin(foot) - 0.05, foot));
  }
  return pcs;
}

// ---- Ghost Nation: the plaque is a normal piece; the watchers are one shared figure placed three times (see index.js) ----
export const WATCHER_COLOR = 0x0a0a0e;
export const FIGURE_PARTS = Object.freeze(["robe", "shoulders", "arm-l", "arm-r", "neck", "head", "staff"]); // dark silhouette only: no other part exists
/** One watcher, feet at y = 0, front toward +z, flat dark colour: a long coat to the ground, a blanket over the shoulders, arms at the sides, a staff upright. */
export function buildWatcherFigure() {
  return [
    post(0.23, 0.44, 1.45, 9, 0, 0, 0, WATCHER_COLOR),
    box(0.78, 0.2, 0.34, 0, 1.36, 0, WATCHER_COLOR),
    box(0.13, 0.78, 0.2, -0.46, 0.6, 0, WATCHER_COLOR, 0, -0.08),
    box(0.13, 0.78, 0.2, 0.46, 0.6, 0, WATCHER_COLOR, 0, 0.08),
    post(0.07, 0.09, 0.16, 6, 0, 1.52, 0, WATCHER_COLOR),
    post(0.12, 0.12, 0.26, 8, 0, 1.64, 0, WATCHER_COLOR),
    post(0.03, 0.035, 2.3, 5, 0.6, 0, 0.08, WATCHER_COLOR),
  ];
}
export function buildGhost() {
  const { x, z } = GHOST.plaque, yaw = Math.atan2(x - GHOST.x, z - GHOST.z);
  const s = seated(x, z, 1.04, 0.26, 1.02, STONE, yaw), top = s.y + 1.02;
  const geos = [
    s.geo,
    box(1.12, 0.08, 0.34, x, top - 0.02, z, STONE, yaw),
    box(0.88, 0.56, 0.1, x, top + 0.06, z, DARKW, yaw),
    box(0.76, 0.44, 0.12, x, top + 0.12, z, ADOBE, yaw),
  ];
  for (const hy of [0.22, 0.33, 0.43]) geos.push(box(0.58, 0.035, 0.135, x, top + hy, z, 0x26201a, yaw));
  return [piece("plaque", geos, x, z, s.y, s.foot)];
}
