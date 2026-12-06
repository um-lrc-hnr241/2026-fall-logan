import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TRAILS, LANDMARK_SPOTS, trailDistance, trailWeightAt, railDistance, TOWN_BOX, TRAIL_EDGE } from "../../js/world/trails.js";
import { groundColorAt } from "../../js/world/chunks.js";

const items = JSON.parse(readFileSync(new URL("../../data/landmarks.json", import.meta.url))).items;
const segDist = (x, z, a, b) => { const bx = b[0] - a[0], bz = b[1] - a[1], l2 = bx * bx + bz * bz; let t = l2 ? ((x - a[0]) * bx + (z - a[1]) * bz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - a[0] - bx * t, z - a[1] - bz * t); };
const brute = (x, z) => { let m = Infinity; for (const t of TRAILS) for (let i = 0; i < t.pts.length - 1; i++) m = Math.min(m, segDist(x, z, t.pts[i], t.pts[i + 1])); return m; };
const inBox = (x, z) => x > TOWN_BOX.x0 && x < TOWN_BOX.x1 && z > TOWN_BOX.z0 && z < TOWN_BOX.z1;

test("trails: spots mirror landmarks.json and every landmark has a trail ending within 6 m", () => {
  const lmFile = items.filter((i) => LANDMARK_SPOTS.some((s) => s[0] === i.id));
  assert.equal(lmFile.length, LANDMARK_SPOTS.length);
  for (const [id, x, z] of LANDMARK_SPOTS) {
    const it = items.find((i) => i.id === id);
    assert.deepEqual([x, z], it.pos, id);
    const tr = TRAILS.find((t) => t.id === id);
    assert.ok(tr, "trail for " + id);
    const e = tr.pts[tr.pts.length - 1];
    assert.ok(Math.hypot(e[0] - x, e[1] - z) <= 6, id + " end within 6 m");
    assert.ok(railDistance(e[0], e[1]) >= 6, id + " does not end on the rail track");
  }
});

test("trails: distance function matches brute force on seeded samples", () => {
  let a = 77; const r = () => (a = (a * 1664525 + 1013904223) >>> 0) / 4294967296;
  let near = 0;
  for (let i = 0; i < 4000; i++) {
    const t = TRAILS[Math.floor(r() * TRAILS.length)], p = t.pts[Math.floor(r() * t.pts.length)];
    const x = p[0] + (r() - 0.5) * 8, z = p[1] + (r() - 0.5) * 8;
    const d = inBox(x, z) ? Infinity : brute(x, z), got = trailDistance(x, z);
    if (d < TRAIL_EDGE) { near++; assert.ok(Math.abs(got - d) < 1e-6, `${got} vs ${d}`); } else assert.equal(got, Infinity);
  }
  assert.ok(near > 1000);
  assert.equal(trailDistance(0, 20), Infinity, "inside town box");
  assert.equal(trailDistance(5000, 5000), Infinity);
  assert.equal(trailWeightAt(5000, 5000), 0);
});

test("trails: groundColorAt differs on vs off trail, day and night, and the edge is soft", () => {
  const t = TRAILS.find((q) => q.id === "cemetery"), m = t.pts[Math.floor(t.pts.length / 2)];
  assert.equal(trailWeightAt(m[0], m[1]), 1);
  for (const rig of ["night", "day"]) {
    const on = groundColorAt(m[0], m[1], rig), off = groundColorAt(m[0] + 40, m[1] + 40, rig);
    assert.notEqual(on, off, rig);
  }
  // soft edge: weight falls through intermediate values along a line away from a segment
  const a = t.pts[10], b = t.pts[11], nx = -(b[1] - a[1]), nz = b[0] - a[0], nl = Math.hypot(nx, nz);
  const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, ws = [];
  for (let d = 0; d <= 3; d += 0.25) ws.push(trailWeightAt(mx + (nx / nl) * d, mz + (nz / nl) * d));
  assert.ok(ws[0] > 0.9 && ws[ws.length - 1] === 0 && ws.some((w) => w > 0.1 && w < 0.9), ws.join(","));
});

test("trails: a coarse grid (8 m spacing) always catches the trail with a visible weight", () => {
  const t = TRAILS.find((q) => q.id === "pariah"), a = t.pts[20], b = t.pts[21];
  const ux = (b[0] - a[0]), uz = (b[1] - a[1]), l = Math.hypot(ux, uz);
  // a vertex on the worst-case offset (half the 8 m spacing, 4 m off the centre) with the 9.6 m edge still gets > 0.3
  const w = trailWeightAt(a[0] - (uz / l) * 4, a[1] + (ux / l) * 4, 9.6);
  assert.ok(w > 0.3, "w=" + w);
});

test("trails: lookup does not allocate meaningfully", () => {
  const t = TRAILS[3], p = t.pts[5]; let s = 0;
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 300000; i++) s += trailWeightAt(p[0] + (i % 7) * 0.3, p[1]);
  assert.ok(process.memoryUsage().heapUsed - before < 2e7 && s > 0);
});

test("fix-suite4: coarse-grid trail smears fade out (full at edge <= 5 m, gone at >= 8 m)", async () => {
  const { trailFade } = await import("../../js/world/chunks.js");
  assert.equal(trailFade(2.5), 1);
  assert.equal(trailFade(5), 1);
  assert.ok(trailFade(6.5) > 0 && trailFade(6.5) < 1);
  assert.equal(trailFade(8), 0);
  assert.equal(trailFade(12), 0, "overview grid (edge 12) paints no trail smear");
});
