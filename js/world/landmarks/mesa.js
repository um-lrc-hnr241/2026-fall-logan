// js/world/landmarks/mesa.js: the Mesa, Delos's lab. A low white concrete-and-glass building with a flat roof, a wide open glass entrance in the
// south wall, and one open ground floor with four areas: Ford's office (the one warm room), Programming, the Repair lab and Operations.
// Pieces flagged `glow` are unlit emissive (glass bands, screens, ceiling lights, the sign) and go into one second mesh.
// Walls are seated on heightAt (conform); the floor is a grid that follows the ground, so nothing hovers.
import { heightAt } from "../height.js";
import { box, flat, conform, piece, fromTris, quad } from "./parts.js";
import { bakeColor } from "../merge.js";
import { MESA, WALLS, FURNITURE, toWorld, mesaBase } from "./mesa-plan.js";
import { mesaDressing } from "./mesa-dressing.js";

export { MESA };
const CONCRETE = 0xc9ccd0, INT_CONCRETE = 0x6b6f76, CEILING = 0x6a7078, DARK = 0x4a4f58, GLASS = 0x4a6a80, GLASS_WARM = 0x8c7058, WHITE = 0xe9ecef, GREY = 0x9aa0a8, COOL = 0xdcefff, WARM = 0xffc080;
const FRAME = 0x8d939b, ROOF = 0xa4a9b0; // structure frame (piers, header) and roof slab / sign band: toned down so the lit strips and screens are the brightest things
const WOOD = 0x6a4430, WOOD2 = 0x4e3322, SHEET = 0xd8d6cc, SCREEN = 0x7fd0ff, STRIP = 0xb4c4d4;
export const FLOOR = { office: 0x302016, programming: 0x3f444c, repair: 0x50555a, operations: 0x363b42, lobby: 0x444b52, apron: 0x44474b };
const tint = (hex, k) => { const c = [16, 8, 0].map((s) => Math.min(255, Math.round(((hex >> s) & 255) * k))); return (c[0] << 16) | (c[1] << 8) | c[2]; }; // floor tile shade
const ROOF_T = 0.5, FLOOR_LIFT = 0.06;

const glowPiece = (name, geos, x, z, y) => Object.assign(piece(name, geos, x, z, y, []), { glow: true });
const zoneOf = (u, v) => (u < -5 && v < -2 ? "office" : u > 2 && v < -1 ? "programming" : u < -4 && v > 1 ? "repair" : u > 3 && v > 1 ? "operations" : "lobby");

/** Floor grid following the ground: 2 m cells, per-zone colour, one geometry per zone. */
function floorGeos() {
  const lists = {}, C = 2, y = (u, v) => heightAt(MESA.x + u, MESA.z + v) + FLOOR_LIFT;
  const cell = (u, v, zone) => {
    const a = [u, y(u, v + C), v + C], b = [u + C, y(u + C, v + C), v + C], c = [u + C, y(u + C, v), v], d = [u, y(u, v), v];
    const key = zone + ((Math.round((u + 14.6) / C) + Math.round((v + 10.6) / C)) & 1); // checker: two shades per zone, one geometry each
    (lists[key] ||= []).push(...quad(...[a, b, c, d].map(([uu, yy, vv]) => [MESA.x + uu, yy, MESA.z + vv])));
  };
  for (let u = -14.6; u < 14.6 - 0.01; u += C) for (let v = -10.6; v < 10.6 - 0.01; v += C) cell(u, v, zoneOf(u + 1, v + 1));
  for (let u = -6; u < 6; u += C) for (let v = 11; v < 23; v += C) cell(u, v, "apron");
  return Object.entries(lists).map(([key, list]) => bakeColor(fromTris(list), tint(FLOOR[key.slice(0, -1)], key.endsWith("1") ? 1.12 : 0.92)));
}

/** Thin bar between two points on a vertical plane: axis "x" (wall facing south/north, plane x-y) or "z" (wall facing east/west, plane z-y). */
function bar(axis, c, a0, b0, a1, b1, t, depth, hex) { // plane coords: a = along the wall (x or z), b = height
  const dx = a1 - a0, dy = b1 - b0, L = Math.hypot(dx, dy);
  return axis === "x" ? box(t, L + t * 0.6, depth, a0, b0, c, hex, 0, Math.atan2(-dx, dy)) : box(depth, L + t * 0.6, t, c, b0, a0, hex, 0, 0, Math.atan2(dx, dy));
}

function letters(x, y, z) { // "MESA" on the south face, left to right along +x; letter 0.72 wide, 1.0 tall
  const S = 1, W = 0.72, G = 0.34, defs = [
    [[0, 0, 0, 1], [0, 1, 0.5, 0.35], [0.5, 0.35, 1, 1], [1, 1, 1, 0]],
    [[0, 0, 0, 1], [0, 1, 0.9, 1], [0, 0.5, 0.75, 0.5], [0, 0, 0.9, 0]],
    [[0.9, 1, 0, 1], [0, 1, 0, 0.5], [0, 0.5, 0.9, 0.5], [0.9, 0.5, 0.9, 0], [0.9, 0, 0, 0]],
    [[0, 0, 0.45, 1], [0.45, 1, 0.9, 0], [0.15, 0.35, 0.75, 0.35]],
  ], geos = [];
  const adv = [1, 0.9, 0.9, 0.9].map((w) => w * W + G), total = adv.reduce((s, a) => s + a, 0) - G;
  let ox = x - total / 2;
  defs.forEach((segs, i) => { for (const [a0, b0, a1, b1] of segs) geos.push(bar("x", z, ox + a0 * W, y + b0 * S, ox + a1 * W, y + b1 * S, 0.14, 0.12, 0xeef6ff)); ox += adv[i]; });
  return geos;
}

export function buildMesa() {
  const pcs = [], F = mesaBase(), H = MESA.h, top = F + H, [cx, cz] = [MESA.x, MESA.z];
  const gy = (u, v) => heightAt(cx + u, cz + v);
  // floor
  pcs.push(piece("floor", floorGeos(), cx, cz, gy(0, 0), []));
  // walls: a knee wall (conformed to the ground), a glass band, a lintel; solid runs are one concrete block
  for (const [n, u0, v0, u1, v1, t, glass] of WALLS) {
    const [x0, z0] = toWorld(u0, v0), [x1, z1] = toWorld(u1, v1), along = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = along ? Math.abs(x1 - x0) : t, d = along ? t : Math.abs(z1 - z0), warm = n.startsWith("office");
    const foot = [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]], lo = Math.min(...foot.map(([a, b]) => heightAt(a, b)));
    const y0 = lo - 0.4, base = (hh) => conform(box(w, hh, d, x, y0, z, warm ? INT_CONCRETE : CONCRETE));
    // interior skin: a thin darker slab on the room side of the outer walls, so only the inside is darkened (the outside keeps CONCRETE)
    const inner = !warm, sgn = (along ? Math.sign(cz - z) : Math.sign(cx - x)) || 1, ix = along ? x : x + sgn * (t / 2 + 0.015), iz = along ? z + sgn * (t / 2 + 0.015) : z;
    const skin = (y, hh) => box(along ? w : 0.03, hh, along ? 0.03 : d, ix, y, iz, INT_CONCRETE);
    if (!glass) { pcs.push(piece("wall-" + n, [base(top - y0), ...(inner ? [skin(F, top - F)] : [])], x, z, lo, foot)); continue; }
    const knee = F + 0.9;
    pcs.push(piece("wall-" + n, [base(knee - y0), box(w, top - (F + 3.5), d, x, F + 3.5, z, warm ? INT_CONCRETE : CONCRETE), ...(inner ? [skin(F, knee - F), skin(F + 3.5, top - (F + 3.5))] : [])], x, z, lo, foot));
    pcs.push(glowPiece("glass-" + n, [box(along ? w : t * 0.5, 2.6, along ? t * 0.5 : d, x, knee, z, warm ? GLASS_WARM : GLASS)], x, z, knee));
  }
  // entrance header over the open doorway, and the solid-glass head of the lobby
  { const [x, z] = toWorld(0, MESA.d / 2 - 0.2);
    pcs.push(piece("door-head", [box(2 * MESA.door, top - (F + 3.2), 0.4, x, F + 3.2, z, FRAME)], x, z, F, []));
    pcs.push(glowPiece("door-glass", [box(2 * MESA.door - 0.4, 0.9, 0.16, x, F + 3.25, z, GLASS)], x, z, F)); }
  // concrete piers at the corners and each side of the doorway (visual weight)
  for (const [u, v] of [[-15, -11], [15, -11], [-15, 11], [15, 11], [-4.2, 11], [4.2, 11]]) {
    const [x, z] = toWorld(u, v), lo = gy(u, v), foot = [[x - 0.45, z - 0.45], [x + 0.45, z - 0.45], [x + 0.45, z + 0.45], [x - 0.45, z + 0.45]];
    pcs.push(piece(`pier-${u}-${v}`, [conform(box(0.9, top - (lo - 0.4) + 0.2, 0.9, x, lo - 0.4, z, FRAME))], x, z, lo, foot));
  }
  // roof slab with a canopy over the entrance, edge light, sign band with MESA
  { const [x, z] = toWorld(0, 0), [cxn, czn] = toWorld(0, MESA.d / 2 + 1.4), [sx, sz] = toWorld(0, MESA.d / 2 + 2.9);
    pcs.push(piece("roof", [box(MESA.w + 0.8, ROOF_T, MESA.d + 0.8, x, top, z, ROOF), box(13, ROOF_T, 3.4, cxn, top, czn + 1.4 - 1.4 + 0.5, ROOF)], x, z, top, []));
    pcs.push(glowPiece("roof-edge", [box(13, 0.08, 0.1, sx, top + ROOF_T - 0.04, sz + 0.55 - 0.05, STRIP)], sx, sz, top));
    const sy = top + ROOF_T, [bx, bz] = toWorld(0, MESA.d / 2 + 2.9 + 0.2);
    pcs.push(piece("sign-band", [box(9, 1.5, 0.3, bx, sy, bz, ROOF)], bx, bz, sy, []));
    pcs.push(glowPiece("sign-letters", letters(bx, sy + 0.25, bz + 0.2), bx, bz, sy)); }
  // ceiling (underside) with cool lights; the office strips are warm
  { const y = top - 0.02, [x0, z0] = toWorld(-14.6, -10.6), [x1, z1] = toWorld(14.6, 10.6), strips = [];
    pcs.push(piece("ceiling", [flat(x1, z0, x0, z1, y, CEILING)], 0, 0, top, []));
    const light = (u0, v0, u1, v1, hex0) => { const hex = hex0 === COOL ? STRIP : hex0; const [a, b] = toWorld(u0, v0), [c, d] = toWorld(u1, v1); strips.push(flat(c, b, a, d, y - 0.02, hex)); };
    light(-0.25, -9.5, 0.25, 10, COOL); light(3, -7.8, 13, -7.4, COOL); light(3, -3.2, 13, -2.8, COOL);
    light(-13.5, 2.8, -4.5, 3.2, COOL); light(-13.5, 7.2, -4.5, 7.6, COOL); light(4, 2.8, 12, 3.2, COOL); light(4, 8.2, 12, 8.6, COOL);
    light(-13.6, -8.2, -6.2, -7.8, WARM); light(-13.6, -4.2, -6.2, -3.8, WARM);
    pcs.push(glowPiece("ceiling-lights", strips, 0, 0, top)); }
  // furniture
  const onFloor = (u, v) => gy(u, v) + FLOOR_LIFT;
  for (const [n, u, v, w, d, h, , kind] of FURNITURE) {
    const [x, z] = toWorld(u, v), y = onFloor(u, v), geos = [], glows = [];
    if (kind === "wood") geos.push(box(w, h, d, x, y, z, n.includes("shelves") ? WOOD2 : WOOD));
    else if (kind === "glass") { geos.push(box(w - 0.4, h - 0.1, d - 0.4, x, y, z, DARK)); glows.push(box(w, 0.08, d, x, y + h - 0.08, z, SCREEN)); }
    else if (kind === "console") { geos.push(box(w, h, d, x, y, z, GREY)); glows.push(box(w - 0.3, 0.05, d - 0.4, x, y + h, z, SCREEN)); }
    else geos.push(box(w, h, d, x, y, z, kind === "white" ? WHITE : GREY));
    pcs.push(piece(n, geos, x, z, y, [])); if (glows.length) pcs.push(glowPiece(n + "-glow", glows, x, z, y));
  }
  { // covered host on the first repair table: a sheet over a shape, a head at the north end
    const [x, z] = toWorld(-9.5, 4.5), y = onFloor(-9.5, 4.5) + 0.9;
    pcs.push(piece("covered-host", [box(1.7, 0.2, 0.55, x + 0.1, y, z, SHEET), box(0.34, 0.16, 0.34, x - 0.95, y + 0.02, z, SHEET), box(0.6, 0.12, 0.4, x + 0.7, y + 0.2, z, SHEET)], x, z, y, [])); }
  { // tools on the second table, a warm lamp-less Ford: rug and a low chair in the office
    const [x, z] = toWorld(-9.5, 8.2), y = onFloor(-9.5, 8.2) + 0.9;
    pcs.push(piece("tools", [box(0.5, 0.08, 0.3, x - 0.6, y, z, GREY), box(0.3, 0.12, 0.3, x + 0.5, y, z, DARK)], x, z, y, []));
    const [fx, fz] = toWorld(-10.5, -4.4), fy = onFloor(-10.5, -4.4);
    pcs.push(piece("visitor-chair", [box(0.6, 0.45, 0.6, fx, fy, fz, WOOD2)], fx, fz, fy, [])); }
  { // set dressing from S1E1 "The Original" (Bernard questions Dolores seated across a plain table in the lab; the repair lab has a tech's instrument trolley and stools). Small, walk-through.
    const at = (u, v) => [...toWorld(u, v), onFloor(u, v)], [tx, tz, ty] = at(-12.2, 0.4);
    pcs.push(piece("interview-table", [box(1, 0.06, 0.8, tx, ty + 0.72, tz, WHITE), box(0.08, 0.72, 0.08, tx - 0.4, ty, tz - 0.3, GREY), box(0.08, 0.72, 0.08, tx + 0.4, ty, tz - 0.3, GREY), box(0.08, 0.72, 0.08, tx - 0.4, ty, tz + 0.3, GREY), box(0.08, 0.72, 0.08, tx + 0.4, ty, tz + 0.3, GREY)], tx, tz, ty, []));
    const chair = (x, z, y, dir) => [box(0.46, 0.05, 0.46, x, y + 0.44, z, DARK), box(0.05, 0.44, 0.05, x - 0.18, y, z - 0.18, GREY), box(0.05, 0.44, 0.05, x + 0.18, y, z - 0.18, GREY), box(0.05, 0.44, 0.05, x - 0.18, y, z + 0.18, GREY), box(0.05, 0.44, 0.05, x + 0.18, y, z + 0.18, GREY), box(0.05, 0.5, 0.46, x - dir * 0.2, y + 0.46, z, DARK)];
    pcs.push(piece("interview-chairs", [...chair(tx - 1.1, tz, ty, 1), ...chair(tx + 1.1, tz, ty, -1)], tx, tz, ty, []));
    const [cx2, cz2, cy2] = at(-6.4, 1);
    pcs.push(piece("instrument-trolley", [box(0.8, 0.05, 0.5, cx2, cy2 + 0.85, cz2, GREY), box(0.8, 0.05, 0.5, cx2, cy2 + 0.3, cz2, GREY), box(0.05, 0.85, 0.05, cx2 - 0.37, cy2, cz2 - 0.2, DARK), box(0.05, 0.85, 0.05, cx2 + 0.37, cy2, cz2 - 0.2, DARK), box(0.05, 0.85, 0.05, cx2 - 0.37, cy2, cz2 + 0.2, DARK), box(0.05, 0.85, 0.05, cx2 + 0.37, cy2, cz2 + 0.2, DARK), box(0.5, 0.05, 0.2, cx2 - 0.1, cy2 + 0.9, cz2, SHEET), box(0.14, 0.05, 0.1, cx2 + 0.25, cy2 + 0.9, cz2, DARK)], cx2, cz2, cy2, []));
    const [sx2, sz2, sy2] = at(-7.4, 8.2);
    pcs.push(piece("tech-stool", [box(0.4, 0.06, 0.4, sx2, sy2 + 0.6, sz2, WHITE), box(0.06, 0.6, 0.06, sx2, sy2, sz2, GREY), box(0.36, 0.04, 0.36, sx2, sy2, sz2, GREY)], sx2, sz2, sy2, [])); }
  // programming screens on the north wall (dark frame, lit face)
  { const fr = [], faces = [];
    for (let i = 0; i < 4; i++) { const u = 4.2 + i * 2.7, [x, z] = toWorld(u, -10.5), y = F + 1.2;
      fr.push(box(2.3, 1.4, 0.12, x, y, z, DARK)); faces.push(box(2.1, 1.2, 0.05, x, y + 0.1, z + 0.08, SCREEN)); }
    const [x, z] = toWorld(8, -10.5);
    pcs.push(piece("screens", fr, x, z, F, [])); pcs.push(glowPiece("screens-glow", faces, x, z, F)); }
  // operations wall map: dark panel on the east wall, a lit outline of the park with markers
  { const [px, pz] = toWorld(14.5, 5.6), y0 = F + 0.7, wall = [], lit = [];
    wall.push(box(0.12, 3.2, 8.2, px, y0, pz, DARK));
    const map = [[0.04, 0.3], [0.2, 0.86], [0.55, 0.96], [0.9, 0.72], [0.96, 0.25], [0.62, 0.06], [0.3, 0.1]], at = ([a, b]) => [cz + 5.6 - 3.6 + a * 7.2, y0 + 0.3 + b * 2.6], lx = px - 0.08;
    map.forEach((p, i) => { const [a0, b0] = at(p), [a1, b1] = at(map[(i + 1) % map.length]); lit.push(bar("z", lx, a0, b0, a1, b1, 0.06, 0.05, SCREEN)); });
    const river = [[0.1, 0.55], [0.35, 0.45], [0.55, 0.62], [0.8, 0.5]];
    river.slice(1).forEach((p, i) => { const [a0, b0] = at(river[i]), [a1, b1] = at(p); lit.push(bar("z", lx, a0, b0, a1, b1, 0.05, 0.05, 0x9fe0ff)); });
    for (const [a, b] of [[0.3, 0.4], [0.5, 0.7], [0.75, 0.35], [0.45, 0.25], [0.65, 0.85]]) { const [za, ya] = at([a, b]); lit.push(box(0.05, 0.2, 0.2, lx, ya - 0.1, za - 0.1, 0xffd89a)); }
    pcs.push(piece("map-panel", wall, px, pz, F, [])); pcs.push(glowPiece("map-lit", lit, px, pz, F)); }
  pcs.push(...mesaDressing(F, top)); // round 2 "more life": set dressing merged into the same two meshes
  return pcs;
}
