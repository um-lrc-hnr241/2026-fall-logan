// js/train/route.js (P3-16a): the ride route graph. Pure data + math, no three, no DOM, no clock.
// Stops are nodes, legs are undirected polylines [x,z] with an arc-length table and a duration (length / mps, clamped to minT..maxT).
// createRoute(data) takes the parsed data/train.json. planTrip(from, to) is a breadth-first path of directed leg steps.

export function createRoute(data) {
  const cfg = { mps: 30, minT: 10, maxT: 20, ...(data.ride || {}) };
  const stops = data.stops.map((s) => ({ id: s.id, label: s.label, x: s.x, z: s.z }));
  const index = new Map(stops.map((s, i) => [s.id, i]));
  const legs = data.legs.map((l, id) => {
    const cum = [0];
    for (let i = 1; i < l.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][1] - l.pts[i - 1][1]));
    const length = cum[cum.length - 1];
    return { id, a: index.get(l.a), b: index.get(l.b), pts: l.pts, cum, length, duration: Math.min(cfg.maxT, Math.max(cfg.minT, length / cfg.mps)) };
  });
  const adj = stops.map(() => []);
  for (const l of legs) { adj[l.a].push({ leg: l.id, from: l.a, to: l.b, rev: false }); adj[l.b].push({ leg: l.id, from: l.b, to: l.a, rev: true }); }

  /** Position and heading at arc distance s along a leg (rev: s measured from the b end). out {x,z,h}; h = atan2(dx, dz). No allocation. */
  function sampleLeg(leg, s, rev, out) {
    const L = legs[leg], pts = L.pts, cum = L.cum;
    let t = s < 0 ? 0 : s > L.length ? L.length : s;
    if (rev) t = L.length - t;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= t) lo = m; else hi = m; }
    const seg = cum[hi] - cum[lo], u = seg > 0 ? (t - cum[lo]) / seg : 0;
    const dx = pts[hi][0] - pts[lo][0], dz = pts[hi][1] - pts[lo][1];
    out.x = pts[lo][0] + dx * u; out.z = pts[lo][1] + dz * u;
    out.h = rev ? Math.atan2(-dx, -dz) : Math.atan2(dx, dz);
    return out;
  }

  /** sampleLeg that continues straight past either end (s < 0 or s > length), so a consist longer than the leg keeps its shape. */
  function sampleExt(leg, s, rev, out) {
    const L = legs[leg], c = s < 0 ? 0 : s > L.length ? L.length : s;
    sampleLeg(leg, c, rev, out);
    const o = s - c;
    if (o !== 0) { out.x += Math.sin(out.h) * o; out.z += Math.cos(out.h) * o; }
    return out;
  }

  /** Steps [{leg, from, to, rev}] from stop index a to b (fewest legs); null if unreachable; [] if a === b. */
  function planTrip(a, b) {
    if (a === b) return [];
    const prev = new Array(stops.length).fill(null), seen = new Array(stops.length).fill(false);
    const q = [a]; seen[a] = true;
    for (let qi = 0; qi < q.length; qi++) {
      const n = q[qi];
      if (n === b) break;
      for (const e of adj[n]) if (!seen[e.to]) { seen[e.to] = true; prev[e.to] = e; q.push(e.to); }
    }
    if (!seen[b]) return null;
    const out = [];
    for (let n = b; n !== a; n = prev[n].from) out.unshift(prev[n]);
    return out;
  }

  const reachable = (a) => stops.map((_, i) => i).filter((i) => i !== a && planTrip(a, i));
  return { cfg, stops, legs, index, adj, sampleLeg, sampleExt, planTrip, reachable, stopIndex: (id) => index.get(id) };
}

// ---- P3-16b: tie data/train.json to the real track (was legs.js) ----
// snapLegs re-cuts legs whose stops and points lie on the track polyline from that polyline; other legs (the spur) keep their points.
function project(poly, x, z) {
  let best = { d: Infinity, i: 0, u: 0 };
  for (let i = 0; i + 1 < poly.length; i++) {
    const ax = poly[i][0], az = poly[i][1], ex = poly[i + 1][0] - ax, ez = poly[i + 1][1] - az;
    const u = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    const d = Math.hypot(x - ax - ex * u, z - az - ez * u);
    if (d < best.d) best = { d, i, u };
  }
  return best;
}
export const distToLine = (poly, x, z) => project(poly, x, z).d;

/** Returns a copy of data whose track-following legs are resampled from poly ([[x,z]], north to south). tol: metres a leg point may be off the line. */
export function snapLegs(data, poly, tol = 12) {
  const stop = new Map(data.stops.map((s) => [s.id, s]));
  const legs = data.legs.map((l) => {
    const a = stop.get(l.a), b = stop.get(l.b);
    const pa = project(poly, a.x, a.z), pb = project(poly, b.x, b.z);
    if (pa.d > 3 || pb.d > 3 || l.pts.some((p) => project(poly, p[0], p[1]).d > tol)) return l;
    const ta = pa.i + pa.u, tb = pb.i + pb.u, up = ta <= tb;
    const lo = up ? pa : pb, hi = up ? pb : pa;
    const at = (q) => [poly[q.i][0] + (poly[q.i + 1][0] - poly[q.i][0]) * q.u, poly[q.i][1] + (poly[q.i + 1][1] - poly[q.i][1]) * q.u];
    const pts = [at(lo)];
    for (let i = lo.i + 1; i <= hi.i; i++) pts.push([poly[i][0], poly[i][1]]);
    pts.push(at(hi));
    if (!up) pts.reverse();
    pts[0] = [a.x, a.z]; // endpoints are exactly the stops
    pts[pts.length - 1] = [b.x, b.z];
    return { ...l, pts };
  });
  return { ...data, legs };
}
