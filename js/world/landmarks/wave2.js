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
function house(name, x, z, w, d, h, yaw, hex, flat, detail = false) {
  const s = seated(x, z, w, d, h, hex, yaw), geos = [s.geo];
  if (detail) geos.push(...adobeDetail(x, z, w, d, h, yaw, s.y));
  if (flat) geos.push(box(w + 0.3, 0.3, d + 0.3, x, s.y + h, z, ADOBE2, yaw));
  else geos.push(gable(w + 0.4, 1.2, d * 0.95, x, s.y + h, z, ROOF, yaw + Math.PI / 2));
  return piece(name, geos, x, z, s.y, s.foot);
}
/** Village house details on the wall facing the well (local -v side): a plank door under a lintel, a window either side, a window in
 *  the end wall, and four roof beams (vigas) poking through the front parapet. Boxes sit on heightAt at their own spot. */
function adobeDetail(x, z, w, d, h, yaw, y0) {
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v) => [x + u * c + v * s, z - u * s + v * c], out = [], DARK = 0x1c1812, FRAME = 0x5a4a38;
  const [dx, dz] = P(0, -d / 2 - 0.04), gy = heightAt(dx, dz) - 0.06;
  out.push(box(1.05, y0 + 1.95 - gy, 0.1, dx, gy, dz, DARK, yaw), box(1.4, 0.18, 0.2, dx, y0 + 1.9, dz, FRAME, yaw));
  for (const u of [-w * 0.3, w * 0.3]) { const [wx, wz] = P(u, -d / 2 - 0.03); out.push(box(0.7, 0.6, 0.08, wx, y0 + 1.35, wz, DARK, yaw), box(0.86, 0.1, 0.14, wx, y0 + 1.95, wz, FRAME, yaw)); }
  { const [wx, wz] = P(w / 2 + 0.03, 0.4); out.push(box(0.08, 0.55, 0.65, wx, y0 + 1.4, wz, DARK, yaw)); }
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

export function buildMudas() {
  const pcs = [], { x, z } = MUDAS_PARTS.well;
  { // the well: a stone block with two posts and a beam
    const w = 2.4, s = seated(x, z, w, w, 1, STONE), top = s.y + 1;
    pcs.push(piece("well", [s.geo, post(0.08, 0.1, 1.9, 5, x - 0.9, top, z, WOOD), post(0.08, 0.1, 1.9, 5, x + 0.9, top, z, WOOD), box(2.2, 0.14, 0.14, x, top + 1.9, z, WOOD),
      box(1.3, 0.02, 1.3, x, top + 0.01, z, 0x14161c), // the dark mouth of the well
      post(0.015, 0.015, 0.8, 4, x, top + 1.1, z, TIE), post(0.14, 0.11, 0.26, 7, x, top + 0.84, z, WOOD), // rope and bucket from the beam
      box(2.6, 0.12, 0.3, x, top, z - 1.15, STONE), box(2.6, 0.12, 0.3, x, top, z + 1.15, STONE)], x, z, s.y, s.foot));
  }
  MUDAS_PARTS.houses.forEach((h, i) => pcs.push(house("house-" + i, h.x, h.z, h.w, h.d, 2.9 + (i % 3) * 0.2, h.yaw, i % 2 ? ADOBE : ADOBE2, true, true)));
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
  { // the line: ties and two rails along the ledge below, then into the rock
    const len = F.stubTo - F.stubFrom, geos = [], foot = [], ties = Math.floor(len / 2), segs = Math.ceil(len / 3);
    for (let i = 0; i <= ties; i++) { const [tx, tz] = F.at(F.stubFrom + (i * len) / ties, F.stubV), s = seated(tx, tz, 0.35, 1.7, 0.14, TIE, yaw, "max", 0.03); geos.push(s.geo); foot.push(...s.foot.slice(1)); }
    for (const side of [-0.7, 0.7]) for (let i = 0; i < segs; i++) {
      const u = F.stubFrom + ((i + 0.5) * len) / segs, [rx, rz] = F.at(u, F.stubV + side), s = seated(rx, rz, len / segs + 0.02, 0.12, 0.24, IRON, yaw, "max", 0.03);
      geos.push(s.geo); foot.push(...s.foot.slice(1));
    }
    pcs.push(piece("line", geos, F.at(0, F.stubV)[0], F.at(0, F.stubV)[1], groundMin(foot) - 0.05, foot));
  }
  { // the rock the line runs into
    const geos = [], foot = [], [bx, bz] = F.rockAt;
    [[0, 0, 3.4, 6.5], [2.6, 3.2, 2.7, 5], [-2.4, 3.4, 2.5, 4.4]].forEach(([u, v, r, h], i) => {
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
