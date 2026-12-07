// js/world/biome-data.js (p2-03 WP-R3a): frozen data for the far Westworld park around the town. No three.js import,
// so node tests read it directly. World metres, x east, z south (north = -z). Rings are measured from ORIGIN.
// Allow-list rule (illusion): every id and label here is a park place or a landscape feature. No "mesa hq", "delos",
// "lab", "control" or modern object kinds (unit test 2 runs a word-anchored regex over every id, label and kind).

export const ORIGIN = Object.freeze([0, 23]); // centre of the town box
export const RINGS = Object.freeze({ town: 150, near: 400, far: 1200, edge: 1300 });
export const CAMERA_FAR = 2600; // P3-10b: covers the farthest butte from the farthest place (player r 905 + butte at ~1100, F9/F10 ~2000 m)

// P3-08 world seam. FEATURES.radialLimit is THE single switch for the player limit: off = the old town box (nothing
// visible changes), on = the radius LIMITS.player from ORIGIN. P3-10 flips it. Relief ramps up from RELIEF.from.
export const FEATURES = Object.freeze({ radialLimit: true });
export const LIMITS = Object.freeze({ player: 905, rimFrom: 900, rimTo: 960, rimMax: 40, townR: 150 });
export const RELIEF = Object.freeze({ from: 150, full: 400, max: 25 });
export const FORD = Object.freeze({ at: [[-215, 190], [-130, 295]], halfLen: 12 }); // river crossings the player may wade (pts of RIVER)
export const SKY_RADIUS_FAR = 1300; // sky.js SKY_RADIUS; the dome must sit inside CAMERA_FAR
export const MAP_EYE = Object.freeze([0, 220, 260]); // placeholder until the diorama camera is fixed (WP11)

export const ALLOWED_KINDS = Object.freeze([
  "butte", "spire", "mesa", "wall", "river", "road", "track", "ranch", "barn", "windmill", "corral", "cattle", "camp",
  "tipi", "maze-hill", "trestle", "bridge", "cabin", "pole", "scrub", "boulder", "portal",
]);

// ---- buttes: [id, x, z, radius, height, kind] ----
const f = (id, x, z, r, h, kind = "butte") => Object.freeze({ id, label: kind === "spire" ? "Spire" : "Butte", x, z, r, h, kind });
export const BUTTES = Object.freeze([
  f("F1", -180, -560, 55, 120), f("F2", 90, -700, 70, 150), f("F3", 330, -610, 45, 110), f("F4", -430, -650, 22, 95, "spire"),
  f("F5", 640, -330, 60, 70), f("F6", -720, 140, 80, 100), f("F7", -830, 520, 60, 80), f("F8", -700, -470, 60, 110),
  f("F9", -480, 1000, 110, 60), f("F10", 150, 1100, 90, 55), f("F11", 480, 1000, 50, 70), f("F12", -950, -150, 50, 90),
  f("F13", 870, 330, 55, 85), f("F14", -560, 780, 40, 65),
]);
// The Mesa lab keeps its surroundings clean: no random scrub or boulder within this radius of the lab centre (landmarks/mesa-plan.js MESA).
export const MESA_CLEAR = Object.freeze({ x: -229, z: -183, r: 26 });

export const NEAR_MESAS = Object.freeze([
  Object.freeze({ id: "N1", label: "Low mesa", x: -100, z: -250, r: 60, h: 28, kind: "mesa" }),
  Object.freeze({ id: "N2", label: "Low mesa", x: 100, z: -315, r: 45, h: 22, kind: "mesa" }),
  Object.freeze({ id: "N3", label: "Low mesa", x: -330, z: -40, r: 35, h: 40, kind: "mesa" }),
]);

// ---- canyon walls (polylines) ----
const wall = (id, pts) => Object.freeze({ id, label: "Canyon wall", kind: "wall", pts: Object.freeze(pts.map((p) => Object.freeze(p))) });
export const WALLS = Object.freeze([
  wall("W-NE", [[780, -920], [900, -740], [1000, -560], [1080, -280]]),
  wall("W-SE", [[740, 1000], [930, 840], [1060, 600], [1080, 320]]),
  wall("W-NW", [[-1100, -450], [-1000, -640], [-860, -820], [-700, -960]]),
]);

// ---- ribbons: waypoints (spline control points) ----
export const RIVER = Object.freeze({
  id: "river", label: "River", kind: "river",
  pts: Object.freeze([[-1000, -640], [-850, -430], [-640, -250], [-430, -250], [-270, -130], [-205, 40], [-215, 190], [-130, 295], [60, 340],
    [200, 335], [420, 385], [800, 520], [1100, 560]].map((p) => Object.freeze(p))),
  widthNear: 14, widthFar: 24,
});
export const ROAD = Object.freeze({
  id: "stagecoach-road", label: "Stagecoach road", kind: "road",
  pts: Object.freeze([[0, 96], [0, 200], [20, 330], [-40, 520], [-160, 800], [-200, 1130]].map((p) => Object.freeze(p))), width: 6,
});
export const RANCH_ROAD = Object.freeze({
  id: "ranch-road", label: "Ranch road", kind: "road",
  pts: Object.freeze([[0, 140], [-60, 148], [-140, 150]].map((p) => Object.freeze(p))), width: 4,
});
export const TRACK = Object.freeze({
  id: "railroad", label: "Railroad", kind: "track",
  townX: 63.5, townZ: Object.freeze([-60, 130]), stopZ: 60,
  north: Object.freeze([[90, -150], [200, -290], [278, -362], [420, -470], [550, -549], [680, -620], [900, -740]].map((p) => Object.freeze(p))),
  south: Object.freeze([[75, 187], [107, 236], [154, 266], [213, 280], [310, 291], [413, 305], [520, 345], [620, 400], [700, 560], [800, 700], [930, 840]].map((p) => Object.freeze(p))),
  portals: Object.freeze({ n: Object.freeze([900, -740]), se: Object.freeze([930, 840]) }),
  sample: 5, minRadius: 100,
});

const lm = (id, label, kind, x, z, extra = {}) => Object.freeze({ id, label, kind, x, z, ...extra });
export const LANDMARKS = Object.freeze({
  ranch: Object.freeze({
    house: lm("ranch-house", "Abernathy ranch", "ranch", -150, 150, { w: 12, d: 9, h: 6 }),
    barn: lm("ranch-barn", "Barn", "barn", -178, 124, { w: 14, d: 10, h: 8, rot: 0.2 }),
    windmill: lm("ranch-windmill", "Windmill", "windmill", -128, 126, { h: 12 }),
    corral: lm("ranch-corral", "Corral", "corral", -175, 180, { r: 14 }),
    herd: Object.freeze({ id: "herd", label: "Cattle", kind: "cattle", x: [-140, -80], z: [190, 250], high: 24, low: 12 }),
  }),
  camp: lm("ghost-nation-camp", "Ghost Nation camp", "camp", -560, -330, { r: 18, tipis: 6, fires: 3 }),
  mazeHill: lm("maze-hill", "Maze hill", "maze-hill", 250, 170, { r: 45, h: 18, topR: 16, inlay: 30 }),
  cabins: Object.freeze([lm("cabin-e", "Far cabin", "cabin", 420, -180), lm("cabin-w", "Far cabin", "cabin", -420, 520)]),
});

export const GLOWS = Object.freeze({
  camp: Object.freeze([[-572, -326], [-560, -314], [-546, -334]].map((p) => Object.freeze(p))), // 3 fire rings
  ranch: Object.freeze([ // 4 window glows on the house (x, y, z)
    Object.freeze([-156.2, 2.4, 152.4]), Object.freeze([-156.2, 2.4, 147.6]), Object.freeze([-143.8, 2.4, 152.4]), Object.freeze([-143.8, 2.4, 147.6]),
  ]),
  cabins: Object.freeze([[420, -180], [-420, 520]].map((p) => Object.freeze(p))),
  colors: Object.freeze({ camp: 0xff8a3a, ranch: 0xffc46a, cabins: 0xffc46a }),
  sizePx: 8,
});

// Baked colours. Night rock is kept darker than the spec's PAL.mesa so far buttes read DARKER than the sky behind them
// (the sky gradient is already 0x19233e at 11 degrees up); the moon-facing band and the cap/rim carry the pale edge.
export const COLORS = Object.freeze({
  night: Object.freeze({
    rock: [0x0f1322, 0x0c101e, 0x080b16], lit: 0x242038, cap: 0x8d9bc8, rim: 0x5b6892, haze: 0x1c2644, fog: 0x1f2a4a, hazeAmt: 0.55, hazeFrom: 150, hazeSpan: 1050,
    river: 0x5f73a8, house: 0x1c1a26, barn: 0x1c1a26, roof: 0x14121c, wood: 0x1c1a26, tipi: 0x2a2432, cattle: 0x15121a, inlay: 0x3a4466, scrub: 0x14201c,
    portal: 0x04050a, boulder: 0x151a2c, hill: 0x2a2f4a, hilltop: 0x4a557c,
  }),
  day: Object.freeze({
    rock: [0xb5553a, 0x9a4833, 0x8a3f2e], lit: 0xc96a47, cap: 0xd9875a, rim: 0xd9875a, haze: 0xefe3c8, fog: 0xefe3c8, hazeAmt: 0.75, hazeFrom: 400, hazeSpan: 800,
    river: 0x4f86a8, house: 0xe8e0cc, barn: 0x9a3b2a, roof: 0x7a4a3a, wood: 0x6a4a36, tipi: 0xe6d6b5, cattle: 0x5a3a2a, inlay: 0xf3ead2, scrub: 0x6f7a4a,
    portal: 0x2a1a14, boulder: 0xa04a33, hill: 0xb98152, hilltop: 0xc99a68,
  }),
});

// per-tier detail: telegraph pole spacing (0 = none), cattle, scrub, butte sides / tiers, wall jag spacing, angular segments
export const TIER_DETAIL = Object.freeze({
  high: Object.freeze({ poleEvery: 40, poleR: 600, cattle: 24, scrub: 80, boulders: 40, sides: 9, tiers: 3, jag: 25, angular: 128, tieEvery: 5 }),
  medium: Object.freeze({ poleEvery: 80, poleR: 600, cattle: 24, scrub: 80, boulders: 40, sides: 8, tiers: 3, jag: 25, angular: 128, tieEvery: 5 }),
  low: Object.freeze({ poleEvery: 0, poleR: 0, cattle: 12, scrub: 30, boulders: 16, sides: 7, tiers: 2, jag: 50, angular: 96, tieEvery: 10 }),
});

// terrain ring radii (before the circumscribed correction) and relief
export const TERRAIN = Object.freeze({
  rings: Object.freeze([150, 180, 220, 270, 330, 400, 480, 580, 700, 840, 1000, 1150, 1300]),
  ringsLow: Object.freeze([150, 270, 400, 580, 840, 1150, 1300]),
  flatR: 400, reliefMax: 25, lipMax: 40, lipFrom: 1150, edgeR: 1300,
  maskNear: 110, maskFar: 260, // relief is 0 within maskNear of the river/road/track and full beyond maskFar
  desert: 0x6b4438, ground: 0x3a3140, bank: 0x3f4a38, roadDirt: 0x5a463e, ballast: 0x3a3636, rail: 0x9aa0b0, tie: 0x3a2a20,
});

// ---------------------------------------------------------------- pure geometry helpers (no three.js)

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const norm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

/**
 * G1 Hermite spline through `pts` ([x,z] pairs). Interior directions are the bisector of the neighbouring chords,
 * tangent length = segment chord, so curvature is gentle and there is no overshoot. `startDir` / `endDir` pin the
 * end directions (default: the end chords). Returns a polyline resampled every `step` metres (arc length, last
 * point exact).
 */
export function splinePath(pts, { step = 5, startDir = null, endDir = null } = {}) {
  const n = pts.length;
  const dirs = pts.map((p, i) => {
    if (i === 0) return startDir ? norm(startDir) : norm([pts[1][0] - p[0], pts[1][1] - p[1]]);
    if (i === n - 1) return endDir ? norm(endDir) : norm([p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]]);
    const a = norm([p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]]), b = norm([pts[i + 1][0] - p[0], pts[i + 1][1] - p[1]]);
    return norm([a[0] + b[0], a[1] + b[1]]);
  });
  const dense = [];
  for (let i = 0; i < n - 1; i++) {
    const L = dist(pts[i], pts[i + 1]), p0 = pts[i], p1 = pts[i + 1], m0 = dirs[i], m1 = dirs[i + 1];
    const k = Math.max(8, Math.ceil(L / 1));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
      dense.push([h00 * p0[0] + h10 * L * m0[0] + h01 * p1[0] + h11 * L * m1[0], h00 * p0[1] + h10 * L * m0[1] + h01 * p1[1] + h11 * L * m1[1]]);
    }
  }
  dense.push([pts[n - 1][0], pts[n - 1][1]]);
  return resample(dense, step);
}

/** Resample a polyline to points every `step` metres by arc length (first and last points kept). */
export function resample(poly, step) {
  const out = [[poly[0][0], poly[0][1]]];
  let carry = 0;
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1], b = poly[i], L = dist(a, b);
    let d = step - carry;
    while (d <= L) {
      const t = d / L;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      d += step;
    }
    carry = L - (d - step);
  }
  const last = poly[poly.length - 1], tail = out[out.length - 1];
  if (dist(last, tail) > step * 0.25) out.push([last[0], last[1]]); else out[out.length - 1] = [last[0], last[1]];
  return out;
}

/** Radius (m) of the circle through three consecutive polyline points. */
export function radiusAt(a, b, c) {
  const ab = dist(a, b), bc = dist(b, c), ca = dist(c, a);
  const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return cross < 1e-9 ? Infinity : (ab * bc * ca) / (2 * cross);
}

export function polylineLength(poly) { let s = 0; for (let i = 1; i < poly.length; i++) s += dist(poly[i - 1], poly[i]); return s; }

/** Distance from (x,z) to a polyline. */
export function distToPolyline(poly, x, z) {
  let best = Infinity;
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1], b = poly[i], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
    const d = Math.hypot(x - (a[0] + t * dx), z - (a[1] + t * dz));
    if (d < best) best = d;
  }
  return best;
}

/** First intersection (x,z) of two polylines, or null. */
export function polylineCross(A, B) {
  for (let i = 1; i < A.length; i++) for (let j = 1; j < B.length; j++) {
    const p = A[i - 1], r = [A[i][0] - p[0], A[i][1] - p[1]], q = B[j - 1], s = [B[j][0] - q[0], B[j][1] - q[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-12) continue;
    const t = ((q[0] - p[0]) * s[1] - (q[1] - p[1]) * s[0]) / den, u = ((q[0] - p[0]) * r[1] - (q[1] - p[1]) * r[0]) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return [p[0] + r[0] * t, p[1] + r[1] * t];
  }
  return null;
}

// ---- derived paths (deterministic, computed once) ----
export const riverPath = splinePath(RIVER.pts, { step: 10 });
export const roadPath = splinePath(ROAD.pts, { step: 5, startDir: [0, 1] });
export const ranchRoadPath = splinePath(RANCH_ROAD.pts, { step: 5, startDir: [0, 1], endDir: [-1, 0] });

/** One polyline from portal N through the town section to portal SE, every 5 m. Index order: north -> south. */
export function buildTrack() {
  const x = TRACK.townX, [z0, z1] = TRACK.townZ;
  const north = splinePath([[x, z0], ...TRACK.north], { step: TRACK.sample, startDir: [0, -1] }).reverse(); // portal N ... (x, z0)
  const south = splinePath([[x, z1], ...TRACK.south], { step: TRACK.sample, startDir: [0, 1] }); // (x, z1) ... portal SE
  const town = [];
  for (let z = z0; z <= z1 + 1e-9; z += TRACK.sample) town.push([x, z]);
  // north ends at (x, z0) and south starts at (x, z1): stitch without duplicates
  return [...north.slice(0, -1), ...town, ...south.slice(1)];
}
export const trackPath = buildTrack();

// the trestle and the road bridge sit where the track / road actually cross the river
const _trestle = polylineCross(trackPath, riverPath), _bridge = polylineCross(roadPath, riverPath);
export const CROSSINGS = Object.freeze({
  trestle: lm("rail-trestle", "Rail trestle", "trestle", _trestle[0], _trestle[1], { len: 50 }),
  bridge: lm("road-bridge", "Road bridge", "bridge", _bridge[0], _bridge[1], { len: 24 }),
});
export const ALL_LANDMARKS = Object.freeze([
  LANDMARKS.ranch.house, LANDMARKS.ranch.barn, LANDMARKS.ranch.windmill, LANDMARKS.ranch.corral, LANDMARKS.camp, LANDMARKS.mazeHill,
  CROSSINGS.trestle, CROSSINGS.bridge, ...LANDMARKS.cabins, ...NEAR_MESAS, ...BUTTES,
]);
