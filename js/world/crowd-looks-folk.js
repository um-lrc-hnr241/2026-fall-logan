// js/world/crowd-looks-folk.js (p2-02 WP-C1): townsfolk looks. Six archetypes x three muted colour variants, same box / cylinder
// vocabulary as hosts.js but at most 240 tris each, no glow parts, no lantern. A figure is a list of part specs in figure-local
// space (feet at y 0, front +z); each carries a `part` id the crowd shader swings about PIVOTS[part]:
//   0 body, 1 head+hat (yaws about the neck), 2/3 legs (x -/+), 4/5 arms (x -/+, 5 is the hat-tip arm), 6-10 reserved (C2 horses).
// Named figures (C2) add their own look module and reuse PIVOTS and `partGeometry`.
import * as THREE from "three";
import { bakeColor } from "./merge.js";

export const HIP = 0.9;
export const PIVOTS = Object.freeze([[0, 0, 0], [0, 1.5, 0], [-0.13, HIP, 0], [0.13, HIP, 0], [-0.32, 1.4, 0], [0.32, 1.4, 0]]);
const BOOT = 0x2a1c16, SHIRT = 0xd8d0b8;
const SKIN = [0xcfa586, 0xa87a58, 0xe0bd9c], HAIR = [0x3a2a20, 0x6a4a2a, 0x8a8478];

/** Coat colour per archetype and variant. Tests hold every one at least 60 RGB units from the six host coats. */
export const FOLK_COATS = Object.freeze({
  cowhand: [0x4a4038, 0x3e4452, 0xa09078], rancher: [0xb4a898, 0x3a4a52, 0xa09a8a], shopkeeper: [0x4e4a44, 0x5a4a3c, 0xa8a090],
  drifter: [0x4a3f32, 0x383430, 0x9a8a70], prospector: [0x403c30, 0x5a4838, 0x364048], washerwoman: [0xb8b0c4, 0x3c4a44, 0xa0a0a8],
});
export const ARCHETYPES = Object.freeze(Object.keys(FOLK_COATS));
export const FOLK_IDS = Object.freeze(ARCHETYPES.flatMap((a) => [0, 1, 2].map((v) => `${a}-${v}`)));

/** Sweetwater folk who are show characters: figure id -> look id (crowd-looks-named.js SHOW_COLORS). town.json keeps the archetype look
 *  (the validator's schema) and the display name; the crowd draws this look instead. The other four folk (incl. the sweeper) stay generic. */
export const FOLK_SHOW_LOOK = Object.freeze({
  "folk-01": "mariposabartender", "folk-02": "maurice", "folk-03": "kissy", "folk-04": "walter", "folk-05": "cookie", "folk-06": "marti", "folk-07": "deputyfoss",
  "folk-08": "samuelwalrus", "folk-09": "tenderloin", "folk-10": "deputyroe", "folk-11": "craig", "folk-12": "horacecalhoun", "folk-14": "holden", "folk-17": "sheriffreed",
});

/** Colour hex scaled by f (darker below 1). */
export const shade = (hex, f) => (Math.round(((hex >> 16) & 255) * f) << 16) | (Math.round(((hex >> 8) & 255) * f) << 8) | Math.round((hex & 255) * f);
const pln = (w, h, x, y, z, c, rz = 0) => ({ s: "pln", d: [w, h, rz], p: [x, y, z], c, part: 1 });
/** Face of the 0.16 m, 6x4 head sphere centred at height y (front +z): flat low-poly features that sit just proud of its front facets
 *  (the facet is 0.1386 m deep at the equator and recedes 0.359 m per m up or down), so they never sink into it or float far off.
 *  Eyes (white, iris, glint), brows, nose, mouth: 30 triangles, all on the head part (1) so they turn with it and a hat or hair cap (both
 *  start above y + 0.04 and sit back of the brow line) never shows them through. Options: iris, brow (colours), hard (a lowered, angled
 *  brow), stubble / beard (a chin block of that colour), glasses (dark frames). */
export function faceSpec({ skin, y = 1.64, brow = 0x2a1c16, iris = 0x1c1410, hard = false, stubble = 0, beard = 0, glasses = 0 }) {
  const zs = (dy, e) => 0.1386 - 0.359 * Math.abs(dy) + e;
  const out = [];
  for (const s of [-1, 1]) {
    const x = s * 0.05, ey = y + 0.004, ez = zs(0.004, 0.006);
    out.push(pln(0.06, 0.034, x, ey, ez, 0xe8e2d4), pln(0.028, 0.034, x, ey, ez + 0.003, iris), pln(0.009, 0.009, x + s * 0.004, ey + 0.009, ez + 0.006, 0xffffff));
    const by = y + (hard ? 0.03 : 0.036);
    out.push(pln(hard ? 0.066 : 0.058, hard ? 0.02 : 0.012, x, by, zs(by - y, 0.012), brow, hard ? s * 0.22 : -s * 0.1));
    if (glasses) out.push(pln(0.07, 0.007, x, ey + 0.0285, 0.152, glasses), pln(0.07, 0.007, x, ey - 0.0205, 0.152, glasses), pln(0.007, 0.05, x - 0.0335, ey + 0.004, 0.152, glasses), pln(0.007, 0.05, x + 0.0335, ey + 0.004, 0.152, glasses));
  }
  if (glasses) out.push(pln(0.034, 0.007, 0, y + 0.018, 0.152, glasses));
  out.push({ s: "box", d: [0.03, 0.055, 0.05], p: [0, y - 0.03, 0.145], c: shade(skin, 0.86), part: 1 });
  out.push(pln(0.06, 0.012, 0, y - 0.07, zs(0.07, 0.007) + (stubble || beard ? 0.03 : 0), shade(0x6a2a24, stubble || beard ? 0.9 : 1)));
  if (beard) out.push({ s: "box", d: [0.17, 0.1, 0.12], p: [0, y - 0.1, 0.075], c: beard, part: 1 });
  else if (stubble) out.push({ s: "box", d: [0.13, 0.06, 0.06], p: [0, y - 0.1, 0.105], c: stubble, part: 1 });
  return out;
}

const box = (w, h, d, x, y, z, c, part = 0) => ({ s: "box", d: [w, h, d], p: [x, y, z], c, part });
const cyl = (rt, rb, h, x, y, z, c, part = 0, seg = 6) => ({ s: "cyl", d: [rt, rb, h, seg], p: [x, y, z], c, part });
const sph = (r, x, y, z, c, part = 1) => ({ s: "sph", d: [r, 6, 4], p: [x, y, z], c, part });

function legs(pants) {
  return [-1, 1].flatMap((s) => [box(0.2, 0.8, 0.24, s * 0.13, 0.5, 0, pants, s < 0 ? 2 : 3), box(0.22, 0.14, 0.34, s * 0.13, 0.07, 0.05, BOOT, s < 0 ? 2 : 3)]);
}
function arms(sleeve, skin) {
  return [-1, 1].flatMap((s) => [box(0.13, 0.6, 0.15, s * 0.32, 1.1, 0, sleeve, s < 0 ? 4 : 5), box(0.11, 0.11, 0.11, s * 0.32, 0.76, 0, skin, s < 0 ? 4 : 5)]);
}
const head = (skin, hair, y = 1.64) => [sph(0.16, 0, y, 0, skin), ...faceSpec({ skin, y, brow: shade(hair, 0.7) })];
const brimHat = (c, r, y = 1.8, h = 0.22) => [cyl(r, r, 0.03, 0, y, 0, c, 1), cyl(0.14, 0.17, h, 0, y + h / 2, 0, c, 1)];

const BUILD = {
  cowhand: (c, k) => [...legs(0x3a4458), box(0.5, 0.55, 0.3, 0, 1.18, 0, c.coat), box(0.28, 0.45, 0.02, 0, 1.2, 0.16, SHIRT), ...arms(c.coat, c.skin), ...head(c.skin, c.hair), ...brimHat(0x4a3a2a, 0.32)],
  rancher: (c, k) => [box(0.22, 0.14, 0.3, -0.1, 0.07, 0.06, BOOT, 2), box(0.22, 0.14, 0.3, 0.1, 0.07, 0.06, BOOT, 3), cyl(0.2, 0.42, 0.85, 0, 0.55, 0, c.coat), box(0.46, 0.4, 0.28, 0, 1.2, 0, c.coat), box(0.5, 0.06, 0.32, 0, 1.0, 0, SHIRT), ...arms(c.coat, c.skin), ...head(c.skin, c.hair), cyl(0.2, 0.2, 0.08, 0, 1.78, 0, SHIRT, 1)],
  shopkeeper: (c, k) => [...legs(0x3a3632), box(0.52, 0.55, 0.3, 0, 1.18, 0, c.coat), box(0.4, 0.75, 0.03, 0, 1.0, 0.17, SHIRT), ...arms(c.coat, c.skin), ...head(c.skin, c.hair), cyl(0.27, 0.27, 0.03, 0, 1.78, 0, 0x2a2622, 1), cyl(0.15, 0.17, 0.14, 0, 1.86, 0, 0x2a2622, 1)],
  drifter: (c, k) => [box(0.22, 0.2, 0.3, -0.13, 0.1, 0.05, BOOT, 2), box(0.22, 0.2, 0.3, 0.13, 0.1, 0.05, BOOT, 3), cyl(0.28, 0.4, 1.05, 0, 0.88, 0, c.coat), box(0.56, 0.3, 0.32, 0, 1.4, 0, c.coat), ...arms(c.coat, c.skin), ...head(c.skin, c.hair), ...brimHat(0x3a342c, 0.42, 1.8, 0.2)],
  prospector: (c, k) => [...legs(0x4a4034), box(0.5, 0.55, 0.3, 0, 1.18, 0, c.coat), box(0.4, 0.5, 0.2, 0, 1.2, -0.26, 0x6a5a40), ...arms(c.coat, c.skin), ...head(c.skin, c.hair), cyl(0.3, 0.3, 0.03, 0, 1.79, 0, 0x7a6a50, 1), cyl(0.14, 0.2, 0.16, 0, 1.88, 0, 0x7a6a50, 1)],
  washerwoman: (c, k) => [box(0.22, 0.14, 0.3, -0.1, 0.07, 0.06, BOOT, 2), box(0.22, 0.14, 0.3, 0.1, 0.07, 0.06, BOOT, 3), cyl(0.2, 0.4, 0.85, 0, 0.55, 0, c.coat), box(0.46, 0.4, 0.28, 0, 1.2, 0, c.coat), ...arms(c.coat, c.skin), box(0.4, 0.2, 0.3, 0.5, 0.98, 0.05, 0x8a6a40, 5), ...head(c.skin, c.hair), cyl(0.18, 0.18, 0.1, 0, 1.76, 0, 0xc8c0d0, 1)],
};

/** Part specs of a look id such as "drifter-1". Fresh array each call. */
export function folkSpec(id) {
  const m = /^([a-z]+)-([0-2])$/.exec(id);
  if (!m || !BUILD[m[1]]) throw new RangeError(`folk look "${id}" unknown`);
  const v = Number(m[2]);
  return BUILD[m[1]]({ coat: FOLK_COATS[m[1]][v], skin: SKIN[v], hair: HAIR[(v + m[1].length) % 3] });
}

/** Spec -> {geo: baked non-indexed BufferGeometry in figure-local space, part, pivot}. */
export function partGeometry(spec) {
  const [a, b, c, d] = spec.d;
  const g = spec.s === "pln" ? new THREE.PlaneGeometry(a, b).rotateZ(c) : spec.s === "box" ? new THREE.BoxGeometry(a, b, c) : spec.s === "cyl" ? new THREE.CylinderGeometry(a, b, c, d) : new THREE.SphereGeometry(a, b, c);
  g.translate(...spec.p);
  return { geo: bakeColor(g, spec.c), part: spec.part, pivot: PIVOTS[spec.part], color: spec.c };
}
export const folkParts = (id) => folkSpec(id).map(partGeometry);
export const tris = (id) => folkParts(id).reduce((n, p) => n + p.geo.getAttribute("position").count / 3, 0);
