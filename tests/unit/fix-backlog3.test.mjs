// fix-backlog3: Mesa name tags hidden from outside, no scrub pyramid beside the lab, a clean dry-well arrival view.
import test from "node:test";
import assert from "node:assert/strict";
import { buildBiome } from "../../js/world/biome.js";
import { MESA_CLEAR } from "../../js/world/biome-data.js";
import { occluderRects, occluded } from "../../js/ui/nametags.js";
import { allSolids } from "../../js/world/solids.js";
import { MESA, toWorld } from "../../js/world/landmarks/mesa-plan.js";
import { WELL_HORSES, WELL_HENS } from "../../js/world/landmarks/well-life.js";
import { landmarkApproach } from "../../js/map/region.js";

// ---- 1. name tags vs the Mesa glass walls ----
test("a tag inside the Mesa is occluded for a viewer outside the west glass wall, the south-wall piers and the north wall", () => {
  const rects = occluderRects(allSolids()), [tx, tz] = toWorld(-8, 5); // a figure in the repair lab
  const [wx, wz] = toWorld(-25, 5), [nx, nz] = toWorld(-8, -24), [ex, ez] = toWorld(25, 5);
  assert.equal(occluded(rects, wx, wz, tx, tz), true, "from 10 m west of the glass wall");
  assert.equal(occluded(rects, nx, nz, tx, tz), true, "from the north");
  assert.equal(occluded(rects, ex, ez, toWorld(8, 5)[0], toWorld(8, 5)[1]), true, "from the east");
  const [sx, sz] = toWorld(-9, 18); // in front of the closed part of the south glass wall
  assert.equal(occluded(rects, sx, sz, tx, tz), true, "through the south-w glass");
});
test("a tag is visible from inside the Mesa and through the open doorway", () => {
  const rects = occluderRects(allSolids());
  const [ax, az] = toWorld(-2, 4), [bx, bz] = toWorld(3, -8);
  assert.equal(occluded(rects, ax, az, bx, bz), false, "inside to inside");
  const [dx, dz] = toWorld(0, 20), [fx, fz] = toWorld(0, -6);
  assert.equal(occluded(rects, dx, dz, fx, fz), false, "straight in through the entrance");
  const [px, pz] = toWorld(-9, 9); // a figure standing against the south wall, viewer inside
  assert.equal(occluded(rects, ...toWorld(-9, 2), px, pz), false);
});

// ---- 2. no scrub pyramid beside the Mesa, and the rest of the scatter is untouched ----
test("no scrub or boulder within MESA_CLEAR of the Mesa; scrub just outside it is still there", () => {
  assert.ok(Math.abs(MESA_CLEAR.x - MESA.x) < 1e-6 && Math.abs(MESA_CLEAR.z - MESA.z) < 1e-6, "the clear zone is centred on the lab");
  const b = buildBiome({ tier: "high" }), g = b.silhouettes.geometry, pos = g.getAttribute("position");
  let near = 0, ring = 0;
  for (const p of g.userData.pieces) {
    if (p.name !== "scrub" && p.name !== "boulders") continue;
    for (let v = p.from * 3; v < (p.from + p.tris) * 3; v++) {
      const d = Math.hypot(pos.getX(v) - MESA_CLEAR.x, pos.getZ(v) - MESA_CLEAR.z);
      if (d < MESA_CLEAR.r - 1.6) near++; // 1.6 m = cone half-width at most
      if (d > MESA_CLEAR.r + 1 && d < 90) ring++;
    }
  }
  assert.equal(near, 0, "scatter vertices inside the clear zone");
  assert.ok(ring > 0, "scatter just outside the zone is still there");
});

// ---- 3. dry-well arrival view ----
test("no yard animal stands in the right-edge band of the dry-well arrival frame", () => {
  const it = { id: "dry-well", x: -40, z: -40, radius: 5 }, cam = landmarkApproach(it);
  const half = Math.atan(Math.tan((70 * Math.PI) / 360) * (1280 / 800)); // horizontal half fov at 1280x800, 70 deg vertical
  const at = (x, z) => { const dx = x - cam.x, dz = z - cam.z, fwd = dx * -Math.sin(cam.yaw) + dz * -Math.cos(cam.yaw), right = dx * Math.cos(cam.yaw) - dz * Math.sin(cam.yaw); return Math.atan2(right, fwd); };
  assert.ok(Math.abs(half * 180 / Math.PI - 48.3) < 0.5);
  for (const [x, z] of [...WELL_HORSES, ...WELL_HENS.map(([a, b]) => [a, b])]) {
    const a = Math.abs(at(x, z)) * 180 / Math.PI;
    assert.ok(a < 40 || a > 56, `animal at ${x},${z} sits ${a.toFixed(1)} deg off the view axis: cut by the frame edge`);
  }
});
