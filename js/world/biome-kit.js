// js/world/biome-kit.js (p2-03 WP-R3b): piece builders for the far biome and the colour bake.
// Every piece writes flat-shaded triangles into a Mesher: positions, a material tag per triangle and a per-vertex height
// above the piece's base. `bakeColors(mesher, rig)` then turns that into per-vertex colours for ONE unlit material:
// 3 toon bands of N.L against the rig's light, a cap band on up-facing faces, distance haze and base melt. Pure geometry
// + colour maths: no scene access (surfaceAt is passed in), so it is node-testable and deterministic (seeded rng).
import * as THREE from "three";
import { COLORS, ORIGIN, MAP_EYE, LANDMARKS, GLOWS, TRACK } from "./biome-data.js";
import { RIGS } from "../style/lighting.js";

export const TAGS = ["rock", "rim", "cap", "river", "house", "barn", "roof", "wood", "tipi", "cattle", "inlay", "scrub", "portal", "boulder", "hill", "hilltop"];
const TAG_ID = Object.fromEntries(TAGS.map((t, i) => [t, i]));

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Collects triangles. A vertex is [x, y, z] or [x, y, z, rel] (rel = height above the piece base, for base melt). */
export class Mesher {
  constructor() { this.pos = []; this.tag = []; this.rel = []; this.base = 0; this.pieces = []; this._start = 0; }
  begin(name, baseY = 0) { this.base = baseY; this._name = name; this._start = this.tag.length; }
  end() { this.pieces.push({ name: this._name, tris: this.tag.length - this._start, from: this._start }); }
  /** Triangle a,b,c with a tag; with `hint` the face is wound to face away from that point. */
  tri(a, b, c, tag, hint = null) {
    if (hint) {
      const n = cross(sub(b, a), sub(c, a));
      const cx = (a[0] + b[0] + c[0]) / 3 - hint[0], cy = (a[1] + b[1] + c[1]) / 3 - hint[1], cz = (a[2] + b[2] + c[2]) / 3 - hint[2];
      if (n[0] * cx + n[1] * cy + n[2] * cz < 0) { const t = b; b = c; c = t; }
    }
    for (const v of [a, b, c]) { this.pos.push(v[0], v[1], v[2]); this.rel.push(v[3] !== undefined ? v[3] : v[1] - this.base); }
    this.tag.push(TAG_ID[tag]);
  }
  quad(a, b, c, d, tag, hint) { this.tri(a, b, c, tag, hint); this.tri(a, c, d, tag, hint); }
  get tris() { return this.tag.length; }
}

// ---------------------------------------------------------------- primitives

/** Axis-aligned-then-yawed box, no bottom face (10 tris). y0..y0+sy. */
export function box(M, cx, y0, cz, sx, sy, sz, yaw, tag, { bottom = false, rel0 } = {}) {
  const c = Math.cos(yaw), s = Math.sin(yaw), hx = sx / 2, hz = sz / 2;
  const P = (lx, lz, y) => [cx + lx * c - lz * s, y, cz + lx * s + lz * c, rel0 !== undefined ? rel0 + (y - y0) : undefined];
  const b = [P(-hx, -hz, y0), P(hx, -hz, y0), P(hx, hz, y0), P(-hx, hz, y0)];
  const t = [P(-hx, -hz, y0 + sy), P(hx, -hz, y0 + sy), P(hx, hz, y0 + sy), P(-hx, hz, y0 + sy)];
  const h = [cx, y0 + sy / 2, cz];
  for (let i = 0; i < 4; i++) M.quad(b[i], b[(i + 1) % 4], t[(i + 1) % 4], t[i], tag, h);
  M.quad(t[0], t[1], t[2], t[3], tag, h);
  if (bottom) M.quad(b[0], b[1], b[2], b[3], tag, h);
}

/** Gable roof over a w x d footprint (w along local x), ridge along x. 8 tris (2 slopes + 2 gables). */
export function gable(M, cx, y0, cz, w, d, rise, yaw, tag, gableTag = tag) {
  const c = Math.cos(yaw), s = Math.sin(yaw), hx = w / 2 + 0.4, hz = d / 2 + 0.5;
  const P = (lx, ly, lz) => [cx + lx * c - lz * s, y0 + ly, cz + lx * s + lz * c];
  const a = P(-hx, 0, -hz), b = P(hx, 0, -hz), cc = P(hx, 0, hz), dd = P(-hx, 0, hz), r0 = P(-hx, rise, 0), r1 = P(hx, rise, 0);
  const h = [cx, y0 - 2, cz];
  M.quad(a, b, r1, r0, tag, h); M.quad(dd, cc, r1, r0, tag, h);
  M.tri(a, dd, r0, gableTag, h); M.tri(b, cc, r1, gableTag, h);
}

/** Cone / frustum with `sides` sides from y0 (radius r0) to y1 (radius r1), cap on top when r1 > 0. */
export function cone(M, cx, y0, cz, r0, r1, y1, sides, tag, { capTag = tag, rot = 0, rel0 } = {}) {
  const ring = (r, y, rel) => Array.from({ length: sides }, (_, i) => { const a = rot + (i / sides) * Math.PI * 2; return [cx + r * Math.cos(a), y, cz + r * Math.sin(a), rel]; });
  const lo = ring(r0, y0, rel0 !== undefined ? rel0 : undefined), hi = ring(r1, y1, rel0 !== undefined ? rel0 + (y1 - y0) : undefined);
  const h = [cx, (y0 + y1) / 2, cz];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    if (r1 <= 1e-6) M.tri(lo[i], lo[j], [cx, y1, cz, rel0 !== undefined ? rel0 + (y1 - y0) : undefined], tag, h);
    else M.quad(lo[i], lo[j], hi[j], hi[i], tag, h);
  }
  if (r1 > 1e-6) for (let i = 1; i + 1 < sides; i++) M.tri(hi[0], hi[i], hi[i + 1], capTag, [cx, y0 - 50, cz]);
}

/** A flat strip along a polyline (vertical or horizontal), used for rails, the river, ring arcs. */
function ribbonQuads(M, left, right, tag, hint) { for (let i = 0; i + 1 < left.length; i++) M.quad(left[i], left[i + 1], right[i + 1], right[i], tag, hint); }

// ---------------------------------------------------------------- landscape pieces

/**
 * Butte: `tiers` stacked tapered prisms with jittered radii, a pale rim band under each lip and a cap. Per-vertex
 * base on the terrain (2 m below it) so nothing floats. spire: one tall prism plus a wider cap block.
 */
export function butte(M, b, detail, surf, seed) {
  const rnd = rng(seed), sides = detail.sides, rot = rnd() * 6.28;
  const jit = Array.from({ length: sides }, () => 0.86 + rnd() * 0.28), ang = Array.from({ length: sides }, (_, i) => rot + ((i + (rnd() - 0.5) * 0.3) / sides) * Math.PI * 2);
  const ground = surf(b.x, b.z);
  M.begin(b.id, ground - 2);
  const top = ground + b.h;
  const plan = b.kind === "spire"
    ? [{ y0: 0, y1: 0.9, r0: 1, r1: 0.45 }, { y0: 0.9, y1: 1, r0: 0.7, r1: 0.62 }]
    : b.kind === "mesa" || detail.tiers === 2
      ? [{ y0: 0, y1: 0.7, r0: 1, r1: 0.82 }, { y0: 0.7, y1: 1, r0: 0.62, r1: 0.56 }]
      : [{ y0: 0, y1: 0.55, r0: 1, r1: 0.8 }, { y0: 0.55, y1: 0.85, r0: 0.72, r1: 0.64 }, { y0: 0.85, y1: 1, r0: 0.52, r1: 0.46 }];
  const rim = Math.max(2.5, b.h * 0.03);
  const ringPts = (rr, y, baseRel) => Array.from({ length: sides }, (_, i) => {
    const x = b.x + b.r * rr * jit[i] * Math.cos(ang[i]), z = b.z + b.r * rr * jit[i] * Math.sin(ang[i]);
    return [x, y, z, baseRel];
  });
  const hint = [b.x, ground + b.h / 2, b.z];
  plan.forEach((t, k) => {
    const yLo = ground + b.h * t.y0, yHi = ground + b.h * t.y1;
    const lo = ringPts(t.r0, yLo, null).map((v, i) => { const gy = surf(v[0], v[2]) - 2; if (k === 0) { v[1] = gy; v[3] = 0; } else v[3] = yLo - (ground - 2); return v; });
    const mid = ringPts(t.r1 + (t.r0 - t.r1) * (rim / (yHi - yLo)), yHi - rim, null).map((v) => { v[3] = yHi - rim - (ground - 2); return v; });
    const hi = ringPts(t.r1, yHi, null).map((v) => { v[3] = yHi - (ground - 2); return v; });
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      M.quad(lo[i], lo[j], mid[j], mid[i], "rock", hint);
      M.quad(mid[i], mid[j], hi[j], hi[i], "rim", hint);
    }
    for (let i = 1; i + 1 < sides; i++) M.tri(hi[0], hi[i], hi[i + 1], "cap", [b.x, ground - 80, b.z]);
  });
  M.end();
  return { x: b.x, y: top, z: b.z };
}

/** A canyon wall along a polyline: jagged top every `jag` m, rim band on the town-facing side, dark portal rectangles. */
export function canyonWall(M, w, detail, surf, seed, portals = []) {
  const rnd = rng(seed), jag = detail.jag, half = 5;
  M.begin(w.id, 0);
  // resample the polyline every `jag` metres
  const pts = [];
  for (let i = 0; i + 1 < w.pts.length; i++) {
    const a = w.pts[i], b = w.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / jag));
    for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  pts.push(w.pts[w.pts.length - 1]);
  const H = 75;
  const rows = pts.map((p, i) => {
    const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)];
    let tx = q[0] - o[0], tz = q[1] - o[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    let nx = -tz, nz = tx; // pick the side facing the origin as "front"
    if (nx * (ORIGIN[0] - p[0]) + nz * (ORIGIN[1] - p[1]) < 0) { nx = -nx; nz = -nz; }
    const top = H * (0.72 + rnd() * 0.5) * (i % 2 ? 1 : 0.88);
    const fp = [p[0] + nx * half, p[1] + nz * half], bp = [p[0] - nx * half, p[1] - nz * half];
    const gf = surf(fp[0], fp[1]), gb = surf(bp[0], bp[1]);
    return { fp, bp, nx, nz, tx, tz, p, gf, gb, y0f: gf - 3, y0b: gb - 3, yt: Math.max(gf, gb) + top };
  });
  for (let i = 0; i + 1 < rows.length; i++) {
    const a = rows[i], b = rows[i + 1], rimH = 4, mid = (r, k) => [(r.fp[0] + r.bp[0]) / 2, k, (r.fp[1] + r.bp[1]) / 2];
    const FA = (y, r, rel) => [r.fp[0], y, r.fp[1], rel], BA = (y, r, rel) => [r.bp[0], y, r.bp[1], rel];
    const frontHint = [a.fp[0] - a.nx * 4, 20, a.fp[1] - a.nz * 4], backHint = [a.bp[0] + a.nx * 4, 20, a.bp[1] + a.nz * 4];
    M.quad(FA(a.y0f, a, 0), FA(b.y0f, b, 0), FA(b.yt - rimH, b, 99), FA(a.yt - rimH, a, 99), "rock", frontHint); // toward the town
    M.quad(FA(a.yt - rimH, a, 99), FA(b.yt - rimH, b, 99), FA(b.yt, b, 99), FA(a.yt, a, 99), "rim", frontHint);
    M.quad(BA(a.y0b, a, 0), BA(b.y0b, b, 0), BA(b.yt, b, 99), BA(a.yt, a, 99), "rock", backHint);
    M.quad(FA(a.yt, a, 99), FA(b.yt, b, 99), BA(b.yt, b, 99), BA(a.yt, a, 99), "cap", mid(a, -80));
  }
  // portals: a dark rectangle just in front of the wall face
  for (const pc of portals) {
    let best = null, bd = Infinity;
    for (const r of rows) { const d = Math.hypot(r.p[0] - pc[0], r.p[1] - pc[1]); if (d < bd) { bd = d; best = r; } }
    if (!best || bd > 40) continue;
    const fx = best.fp[0] + best.nx * 0.4, fz = best.fp[1] + best.nz * 0.4, g = surf(pc[0], pc[1]);
    const hw = 5.5, hh = 7.5;
    const A = [fx - best.tx * hw, g + 0.4, fz - best.tz * hw], B = [fx + best.tx * hw, g + 0.4, fz + best.tz * hw];
    const C = [fx + best.tx * hw, g + hh, fz + best.tz * hw], D = [fx - best.tx * hw, g + hh, fz - best.tz * hw];
    M.quad(A, B, C, D, "portal", [fx - best.nx * 10, g, fz - best.nz * 10]);
  }
  M.end();
}

/** The river surface: a ribbon above the bank band; widens from 14 m (near) to 24 m (far). */
export function river(M, path, widths, surf, lift) {
  M.begin("river", 0);
  const L = [], R = [];
  for (let i = 0; i < path.length; i++) {
    const p = path[i], q = path[Math.min(path.length - 1, i + 1)], o = path[Math.max(0, i - 1)];
    const d = Math.hypot(p[0] - ORIGIN[0], p[1] - ORIGIN[1]);
    if (d > 400 && i % 2 && i + 1 < path.length) continue; // every 20 m in the far ring
    let tx = q[0] - o[0], tz = q[1] - o[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const hw = widths(d) / 2, y = (x, z) => surf(x, z) + lift(Math.hypot(x - ORIGIN[0], z - ORIGIN[1]));
    const l = [p[0] - tz * hw, 0, p[1] + tx * hw], r = [p[0] + tz * hw, 0, p[1] - tx * hw];
    l[1] = y(l[0], l[2]); r[1] = y(r[0], r[2]);
    L.push(l); R.push(r);
  }
  ribbonQuads(M, L, R, "river", [0, -500, 0]);
  M.end();
}

/** Ranch: house with porch and chimney, barn, windmill, corral (all dark boxes at night, warm colours by day). */
export function ranch(M, R, surf) {
  const h = R.house;
  M.begin("ranch-house", surf(h.x, h.z));
  const y = surf(h.x, h.z);
  box(M, h.x, y, h.z, h.w, h.h - 1.6, h.d, 0, "house");
  gable(M, h.x, y + h.h - 1.6, h.z, h.w, h.d, 2.6, 0, "roof", "house");
  box(M, h.x + h.w / 2 + 1.2, y, h.z, 2.4, 0.3, h.d - 1, 0, "wood"); // porch deck on the town side (east)
  for (const dz of [-3.6, 3.6]) box(M, h.x + h.w / 2 + 2.1, y, h.z + dz, 0.2, 2.6, 0.2, 0, "wood");
  box(M, h.x + h.w / 2 + 1.2, y + 2.6, h.z, 2.6, 0.2, h.d - 0.6, 0, "roof");
  box(M, h.x - 3.2, y + h.h, h.z - 1.2, 0.9, 2.4, 0.9, 0, "wood"); // chimney
  M.end();
  const b = R.barn;
  M.begin("ranch-barn", surf(b.x, b.z));
  box(M, b.x, surf(b.x, b.z), b.z, b.w, b.h - 3.2, b.d, b.rot, "barn");
  gable(M, b.x, surf(b.x, b.z) + b.h - 3.2, b.z, b.w, b.d, 3.6, b.rot, "roof", "barn");
  M.end();
  const w = R.windmill, wy = surf(w.x, w.z);
  M.begin("ranch-windmill", wy);
  cone(M, w.x, wy - 0.3, w.z, 1.9, 0.8, wy + w.h, 4, "wood", { rot: Math.PI / 4 });
  for (let k = 0; k < 4; k++) { // blades: thin quads around the hub, facing +x (the town side)
    const a = Math.PI / 4 + (k * Math.PI) / 2, ux = Math.cos(a), uy = Math.sin(a);
    const hubY = wy + w.h + 0.2, hubX = w.x + 1.0;
    const base = [hubX, hubY + uy * 0.8, w.z + ux * 0.8], tip = [hubX, hubY + uy * 5.4, w.z + ux * 5.4];
    const sx = [hubX, hubY + uy * 0.8 - ux * 0.45, w.z + ux * 0.8 + uy * 0.45];
    const tx2 = [hubX, hubY + uy * 5.4 - ux * 0.45, w.z + ux * 5.4 + uy * 0.45];
    M.quad(base, tip, tx2, sx, "wood", [hubX - 20, hubY, w.z]);
    M.quad(base, tip, tx2, sx, "wood", [hubX + 20, hubY, w.z]);
  }
  M.end();
  const c = R.corral, cy = surf(c.x, c.z);
  M.begin("ranch-corral", cy);
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    box(M, c.x + c.r * Math.cos(a0), cy, c.z + c.r * Math.sin(a0), 0.3, 1.7, 0.3, 0, "wood");
    for (const hy of [0.7, 1.4]) {
      const A = [c.x + c.r * Math.cos(a0), cy + hy, c.z + c.r * Math.sin(a0)], B = [c.x + c.r * Math.cos(a1), cy + hy, c.z + c.r * Math.sin(a1)];
      M.quad(A, B, [B[0], hy + cy + 0.22, B[2]], [A[0], hy + cy + 0.22, A[2]], "wood", [c.x, cy + hy, c.z]);
      M.quad(A, B, [B[0], hy + cy + 0.22, B[2]], [A[0], hy + cy + 0.22, A[2]], "wood", [c.x + 3 * (A[0] - c.x), cy + hy, c.z + 3 * (A[2] - c.z)]);
    }
  }
  M.end();
}

/** Cattle: seeded grazing poses in the herd rectangle, kept out of the corral and off the river. Returns the positions. */
export function cattle(M, herd, count, surf, seed, avoid = () => false) {
  const rnd = rng(seed), out = [];
  M.begin("cattle", 0);
  let tries = 0;
  while (out.length < count && tries++ < 400) {
    const x = herd.x[0] + rnd() * (herd.x[1] - herd.x[0]), z = herd.z[0] + rnd() * (herd.z[1] - herd.z[0]), yaw = rnd() * Math.PI * 2;
    if (avoid(x, z) || out.some((o) => Math.hypot(o.x - x, o.z - z) < 4)) continue;
    const y = surf(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
    box(M, x, y, z, 2.4, 1.3, 1.0, yaw, "cattle", { rel0: 0 });
    box(M, x + 1.55 * c, y + 0.6, z + 1.55 * s, 0.7, 0.6, 0.55, yaw, "cattle", { rel0: 0 });
    out.push({ x, z });
  }
  M.end();
  return out;
}

/** Tipis on a ring, with the fire-ring centres kept free. */
export function camp(M, C, surf) {
  M.begin("ghost-nation-camp", surf(C.x, C.z));
  for (let i = 0; i < C.tipis; i++) {
    const a = (i / C.tipis) * Math.PI * 2 + 0.3, x = C.x + C.r * Math.cos(a), z = C.z + C.r * Math.sin(a);
    cone(M, x, surf(x, z), z, 3.1, 0.15, surf(x, z) + 6, 8, "tipi", { rot: i });
  }
  for (const [fx, fz] of GLOWS.camp) { // dark stone ring and log stack under each fire glow
    const y = surf(fx, fz);
    cone(M, fx, y, fz, 1.2, 0.8, y + 0.4, 6, "boulder");
  }
  M.end();
}

/** Maze hill: a frustum with a flat top and the concentric-maze line drawing inlaid on it. */
export function mazeHill(M, H, surf) {
  const y = surf(H.x, H.z);
  M.begin("maze-hill", y - 1);
  cone(M, H.x, y - 1, H.z, H.r, H.topR, y + H.h, 14, "hill", { capTag: "hilltop", rel0: 0 });
  M.end();
  M.begin("maze-inlay", y + H.h);
  const top = y + H.h + 0.3, rings = 5;
  const hint = [H.x, y - 30, H.z];
  for (let k = 0; k < rings; k++) {
    const r0 = 3.2 + k * 2.3, r1 = r0 + 1.0, segs = 18 + k * 4, gapAt = (k * 2.4 + 1) % segs, gapLen = k % 2 ? 2 : 1;
    for (let i = 0; i < segs; i++) {
      if (((i - Math.floor(gapAt) + segs) % segs) < gapLen) continue; // the opening in each ring
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const P = (r, a) => [H.x + r * Math.cos(a), top, H.z + r * Math.sin(a)];
      M.quad(P(r0, a0), P(r0, a1), P(r1, a1), P(r1, a0), "inlay", hint);
    }
  }
  const e = 2.6; // centre figure: a plus mark
  for (const [sx, sz] of [[e, 0.55], [0.55, e]]) {
    M.quad([H.x - sx, top, H.z - sz], [H.x + sx, top, H.z - sz], [H.x + sx, top, H.z + sz], [H.x - sx, top, H.z + sz], "inlay", hint);
  }
  M.end();
}

/** Trestle over the river (timber bents every 5 m, plus a rail-height beam), and the road bridge (posts and rails). */
export function trestle(M, X, dirX, dirZ, surf, lift) {
  const yaw = Math.atan2(dirZ, dirX), n = Math.round(X.len / 5);
  M.begin("rail-trestle", 0);
  for (let i = -n / 2; i <= n / 2; i++) {
    const px = X.x + dirX * i * 5, pz = X.z + dirZ * i * 5, g = surf(px, pz), top = g + lift(Math.hypot(px - ORIGIN[0], pz - ORIGIN[1])) + 1.2;
    for (const side of [-1.9, 1.9]) box(M, px - dirZ * side, g - 0.8, pz + dirX * side, 0.5, top - g + 0.8, 0.5, yaw, "wood");
    box(M, px, top - 0.3, pz, 0.5, 0.35, 4.6, yaw + Math.PI / 2 * 0, "wood");
  }
  for (const side of [-2.1, 2.1]) { // long stringers
    const a = [X.x - dirX * X.len / 2 - dirZ * side, 0, X.z - dirZ * X.len / 2 + dirX * side], b = [X.x + dirX * X.len / 2 - dirZ * side, 0, X.z + dirZ * X.len / 2 + dirX * side];
    const ya = surf(a[0], a[2]) + 1.5, yb = surf(b[0], b[2]) + 1.5;
    M.quad([a[0], ya, a[2]], [b[0], yb, b[2]], [b[0], yb + 0.5, b[2]], [a[0], ya + 0.5, a[2]], "wood", [X.x - dirZ * side * 4, 1, X.z + dirX * side * 4]);
    M.quad([a[0], ya, a[2]], [b[0], yb, b[2]], [b[0], yb + 0.5, b[2]], [a[0], ya + 0.5, a[2]], "wood", [X.x + dirZ * side * 4, 1, X.z - dirX * side * 4]);
  }
  M.end();
}
export function bridge(M, X, dirX, dirZ, surf, lift) {
  const yaw = Math.atan2(dirZ, dirX), n = Math.round(X.len / 4);
  M.begin("road-bridge", 0);
  for (let i = -n / 2; i <= n / 2; i++) {
    const px = X.x + dirX * i * 4, pz = X.z + dirZ * i * 4, g = surf(px, pz) + lift(Math.hypot(px - ORIGIN[0], pz - ORIGIN[1]));
    for (const side of [-3.2, 3.2]) box(M, px - dirZ * side, g - 0.5, pz + dirX * side, 0.25, 1.5, 0.25, yaw, "wood");
  }
  for (const side of [-3.2, 3.2]) {
    const a = [X.x - dirX * X.len / 2 - dirZ * side, 0, X.z - dirZ * X.len / 2 + dirX * side], b = [X.x + dirX * X.len / 2 - dirZ * side, 0, X.z + dirZ * X.len / 2 + dirX * side];
    const ya = surf(a[0], a[2]) + 1.0, yb = surf(b[0], b[2]) + 1.0;
    for (const sgn of [-1, 1]) M.quad([a[0], ya, a[2]], [b[0], yb, b[2]], [b[0], yb + 0.2, b[2]], [a[0], ya + 0.2, a[2]], "wood", [X.x - dirZ * sgn * 9, 1, X.z + dirX * sgn * 9]);
  }
  M.end();
}

/** Telegraph poles: a pole and a crossarm, offset to the outer side of the track. */
export function poles(M, trackPath, every, maxR, surf, lift) {
  if (!every) return 0;
  M.begin("poles", 0);
  let count = 0, acc = 0;
  for (let i = 1; i < trackPath.length - 1; i++) {
    acc += 5;
    if (acc < every) continue;
    acc = 0;
    const p = trackPath[i], d = Math.hypot(p[0] - ORIGIN[0], p[1] - ORIGIN[1]);
    if (d > maxR || (p[1] >= TRACK.townZ[0] - 5 && p[1] <= TRACK.townZ[1] + 5)) continue; // the town section is the station's (R3c)
    const q = trackPath[i + 1], o = trackPath[i - 1];
    let tx = q[0] - o[0], tz = q[1] - o[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const px = p[0] + tz * 3.2, pz = p[1] - tx * 3.2, g = surf(px, pz) + lift(d), yaw = Math.atan2(tz, tx);
    box(M, px, g - 0.3, pz, 0.28, 8.2, 0.28, yaw, "wood", { rel0: 0 });
    box(M, px, g + 6.9, pz, 0.18, 0.18, 2.0, yaw, "wood", { rel0: 0 });
    count++;
  }
  M.end();
  return count;
}

export function cabin(M, c, surf, seed) {
  const y = surf(c.x, c.z), yaw = rng(seed)() * 3;
  M.begin(c.id, y);
  box(M, c.x, y, c.z, 4.4, 2.5, 3.4, yaw, "house");
  gable(M, c.x, y + 2.5, c.z, 4.4, 3.4, 1.4, yaw, "roof", "house");
  M.end();
}

/** Scrub and boulders, seeded, kept away from the river, roads, track, structures and the town. */
export function scatter(M, count, boulders, surf, seed, ok, clear = null) {
  const rnd = rng(seed);
  M.begin("scrub", 0);
  let n = 0, tries = 0;
  while (n < count && tries++ < count * 30) {
    const a = rnd() * Math.PI * 2, r = 130 + rnd() * 260, x = ORIGIN[0] + r * Math.cos(a), z = ORIGIN[1] + r * Math.sin(a);
    if (!ok(x, z, 6)) continue;
    const s = 0.9 + rnd() * 0.9, y = surf(x, z), rot = rnd() * 6;
    if (!(clear && clear(x, z))) cone(M, x, y - 0.1, z, 1.1 * s, 0.0, y + 1.1 * s, 5, "scrub", { rot, rel0: 0 }); // `clear` is tested after every draw, so skipping a piece never shifts the others
    n++;
  }
  M.end();
  M.begin("boulders", 0);
  n = 0; tries = 0;
  while (n < boulders && tries++ < boulders * 30) {
    const a = rnd() * Math.PI * 2, r = 150 + rnd() * 900, x = ORIGIN[0] + r * Math.cos(a), z = ORIGIN[1] + r * Math.sin(a);
    if (!ok(x, z, 12)) continue;
    const s = 1.4 + rnd() * 2.6, y = surf(x, z), rot = rnd() * 6;
    if (!(clear && clear(x, z))) cone(M, x, y - 0.5, z, 1.4 * s, 0.7 * s, y + 1.2 * s, 5, "boulder", { rot, capTag: "boulder", rel0: 0 });
    n++;
  }
  M.end();
}

// ---------------------------------------------------------------- colour bake

const _a = new THREE.Color(), _b = new THREE.Color(), _c = new THREE.Color();
const norm3 = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function lightDir(rig) { return norm3(RIGS[rig].moon.pos); }

/**
 * Bake the colours of a Mesher for a rig ("night" | "day"). Returns Float32Array (3 per vertex).
 * Night: dark rock bands, pale rim/cap, haze toward the horizon colour with distance from the town, base melt toward fog.
 * Day: warm rock, haze measured from MAP_EYE. River and inlay are flat colours (no bands).
 */
export function bakeColors(M, rig) {
  const P = COLORS[rig], L = lightDir(rig), out = new Float32Array(M.pos.length), night = rig === "night";
  const eye = MAP_EYE;
  const tri = M.tag.length;
  const hazeC = _c.set(P.haze).clone(), fogC = new THREE.Color(P.fog);
  for (let t = 0; t < tri; t++) {
    const tag = TAGS[M.tag[t]], i0 = t * 9;
    const A = [M.pos[i0], M.pos[i0 + 1], M.pos[i0 + 2]], B = [M.pos[i0 + 3], M.pos[i0 + 4], M.pos[i0 + 5]], Cc = [M.pos[i0 + 6], M.pos[i0 + 7], M.pos[i0 + 8]];
    const n = norm3(cross(sub(B, A), sub(Cc, A)));
    const ndl = dot(n, L), up = n[1] > 0.85;
    // base colour for this face
    const flat = tag === "river" || tag === "inlay" || tag === "portal";
    // Muted limestone in the existing vertex-colour batch: readable at night without emission.
    if (tag === "inlay" && night) _a.set(0xb9bba9);
    else if (tag === "cap") _a.set(P.cap);
    else if (tag === "rim") _a.set(P.rim);
    else if (tag === "rock" || tag === "boulder" || tag === "hill" || tag === "hilltop") {
      const base = tag === "boulder" ? P.boulder : tag === "hill" ? P.hill : tag === "hilltop" ? P.hilltop : null;
      if (base !== null) { _a.set(base); if (ndl > 0.45) _a.lerp(_b.set(P.lit), 0.5); else if (ndl < 0.05) _a.multiplyScalar(0.7); }
      else _a.set(ndl > 0.45 ? P.lit : ndl > 0.08 ? P.rock[0] : P.rock[2]);
      if (up && tag === "rock") _a.set(P.cap);
    } else {
      _a.set(P[tag]);
      if (!flat) _a.multiplyScalar(ndl > 0.45 ? 1.35 : ndl < 0.05 ? 0.75 : 1);
    }
    for (let v = 0; v < 3; v++) {
      const x = M.pos[i0 + v * 3], y = M.pos[i0 + v * 3 + 1], z = M.pos[i0 + v * 3 + 2];
      _b.copy(_a);
      const dN = Math.hypot(x - ORIGIN[0], z - ORIGIN[1]);
      const dEye = Math.hypot(x - eye[0], y - eye[1], z - eye[2]);
      // base melt (tall landscape pieces only): vertices within 3 m of the base mix toward the fog colour
      const meltable = tag === "rock" || tag === "hill";
      if (meltable && M.rel[t * 3 + v] < 3) _b.lerp(fogC, night ? 0.85 : 0.85 * clamp01((dEye - 400) / 500));
      // distance haze
      const hz = P.hazeAmt * clamp01(((night ? dN : dEye) - P.hazeFrom) / P.hazeSpan);
      if (tag !== "portal") _b.lerp(hazeC, hz);
      const o = i0 + v * 3;
      out[o] = _b.r; out[o + 1] = _b.g; out[o + 2] = _b.b;
    }
  }
  return out;
}

export { LANDMARKS };
