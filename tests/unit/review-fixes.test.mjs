// review-0510 fixes: Mesa-safe person approach, trail grid padding, allocation-free broom list, live travel pose.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { L } from "./crowd-helpers.mjs";
import { createCrowd } from "../../js/world/crowd.js";
import { personApproach } from "../../js/map/people.js";
import { mesaRects } from "../../js/world/landmarks/mesa-plan.js";
import { walkable } from "../../js/world/height.js";
import { TRAILS, trailDistance, TRAIL_MAX_EDGE } from "../../js/world/trails.js";

const cast = JSON.parse(readFileSync(new URL("../../data/cast.json", import.meta.url), "utf8")).figures;
const inRect = (r, x, z, m) => Math.abs(x - r.x) < r.w / 2 + m && Math.abs(z - r.z) < r.d / 2 + m;

test("1: every cast figure's approach point is clear of all Mesa rects (0.4 m) and walkable", () => {
  const rects = mesaRects();
  for (const f of cast) {
    const anchor = f.anchor || [f.x, f.z];
    const fig = { x: f.x ?? anchor[0], z: f.z ?? anchor[1], yaw: f.yaw ?? (((f.face ?? 0) * Math.PI) / 180) };
    const a = personApproach(fig);
    assert.ok(walkable(a.x, a.z), f.id + " not walkable");
    for (const r of rects) assert.ok(!inRect(r, a.x, a.z, 0.4), `${f.id} at (${a.x.toFixed(1)},${a.z.toFixed(1)}) inside ${r.id}`);
  }
});

const segDist = (x, z, a, b) => { const bx = b[0] - a[0], bz = b[1] - a[1], l2 = bx * bx + bz * bz; let t = l2 ? ((x - a[0]) * bx + (z - a[1]) * bz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - a[0] - bx * t, z - a[1] - bz * t); };
test("3: trail grid with edge 12 has no misses (brute-force sample)", () => {
  let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  let misses = 0, n = 0;
  for (const t of TRAILS) for (let i = 0; i < t.pts.length - 1; i++) {
    const a = t.pts[i], b = t.pts[i + 1];
    for (let k = 0; k < 40; k++) {
      const u = rnd(), ang = rnd() * Math.PI * 2, r = rnd() * 11.5;
      const x = a[0] + (b[0] - a[0]) * u + Math.cos(ang) * r, z = a[1] + (b[1] - a[1]) * u + Math.sin(ang) * r;
      let m = Infinity; for (const tt of TRAILS) for (let j = 0; j < tt.pts.length - 1; j++) m = Math.min(m, segDist(x, z, tt.pts[j], tt.pts[j + 1]));
      if (m >= TRAIL_MAX_EDGE - 0.01 || Math.abs(x) > 1000 || Math.abs(z) > 1000) continue;
      const d = trailDistance(x, z, TRAIL_MAX_EDGE);
      if (d === Infinity && !inTown(x, z)) misses++;
      n++;
    }
  }
  assert.ok(n > 1000);
  assert.equal(misses, 0);
});
import { TOWN_BOX } from "../../js/world/trails.js";
function inTown(x, z) { return x > TOWN_BOX.x0 && x < TOWN_BOX.x1 && z > TOWN_BOX.z0 && z < TOWN_BOX.z1; }

test("4: writeBrooms reuses one array across frames", () => {
  const app = { mode: { current: "WALK" } }; const crowd = createCrowd(app, L, "high"); app.world = { crowd };
  const a = crowd._broomArray();
  for (let i = 0; i < 3; i++) { crowd.update && crowd.update(0.05, { x: 0, z: 0 }); }
  assert.equal(crowd._broomArray(), a);
});
