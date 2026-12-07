// arrival-fixes: every cast person and landmark arrival keeps the camera clear of solids (with a near-plane margin), people are seen
// without a wall between, and a narrow screen backs the town arrival off.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as people from "../../js/map/people.js";
import { landmarkApproach } from "../../js/map/region.js";
import * as locs from "../../js/ui/locations.js";
import { allSolids } from "../../js/world/solids.js";
import { distanceToCollider } from "../../js/world/layout.js";

const { personApproach } = people, seesFigure = (...a) => people.seesFigure(...a), narrowBackoff = (...a) => locs.narrowBackoff(...a), NARROW_BACKOFF = locs.NARROW_BACKOFF;
const json = (p) => JSON.parse(readFileSync(new URL("../../" + p, import.meta.url), "utf8"));
const cast = json("data/cast.json").figures, items = json("data/landmarks.json").items;
const NEAR = 0.1, PLAYER_R = 0.4; // camera near plane and player radius
const minClear = (x, z) => { let m = Infinity, id = ""; for (const c of allSolids()) { const d = distanceToCollider(c, x, z); if (d < m) { m = d; id = c.id; } } return { m, id }; };
const figOf = (f) => { const [ax, az] = f.anchor || [f.x, f.z]; return { x: ax, z: az, yaw: ((f.face ?? 0) * Math.PI) / 180 }; };

test("every cast arrival: player and near plane clear of all solids, and the figure in line of sight", () => {
  for (const f of cast) {
    const fig = figOf(f), a = personApproach(fig), c = minClear(a.x, a.z);
    assert.ok(c.m >= PLAYER_R + NEAR, `${f.id}: ${c.m.toFixed(2)} m from ${c.id}`);
    assert.ok(seesFigure(a.x, a.z, fig.x, fig.z), `${f.id}: a solid stands between the visitor and the figure`);
  }
});

test("Arnold is met inside the lab, not outside its west wall", () => {
  const f = cast.find((q) => q.id === "arnold"), a = personApproach(figOf(f));
  assert.ok(a.x > -243.6, "x " + a.x);
});

test("every landmark arrival stands in open ground, 2 m from any solid", () => {
  for (const it of items) {
    const pos = it.pos, a = landmarkApproach({ ...it, x: pos[0], z: pos[1], radius: it.radius || 6 }), c = minClear(a.x, a.z);
    assert.ok(c.m >= 2 - 1e-9, `${it.id}: ${c.m.toFixed(2)} m from ${c.id}`);
  }
});

test("narrow screens back the arrival off along the approach; wide ones keep it", () => {
  const pose = { x: 10, z: 20, yaw: 0, pitch: 0 }; // forward is -z, so back is +z
  const n = narrowBackoff(pose, 390 / 844);
  assert.ok(Math.abs(n.z - 20 - NARROW_BACKOFF) < 1e-9 && n.x === 10 && n.yaw === 0);
  assert.deepEqual(narrowBackoff(pose, 1280 / 800), pose);
  const half = narrowBackoff(pose, 0.5, (x, z) => z <= 22.1); // a wall at 2.1 m: take the longest free step
  assert.ok(Math.abs(half.z - 22) < 1e-9, "z " + half.z);
  assert.deepEqual(narrowBackoff(pose, 0.5, () => false), pose);
});
