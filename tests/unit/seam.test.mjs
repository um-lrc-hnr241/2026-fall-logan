import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { createCollision, PLAYER_RADIUS as R } from "../../js/controls/collide.js";
import { pickPoint, rayFromPose, intersectGround, clampToArea } from "../../js/controls/path.js";
import { FEATURES, LIMITS, ORIGIN } from "../../js/world/biome-data.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const L = createLayout(town);

test("seam: town.json has no invisible fences, world.limit 905 and a town box equal to the old bounds", () => {
  assert.equal(town.props.filter((p) => p.invisible).length, 0);
  assert.equal(town.world.limit, 905);
  assert.deepEqual(town.town, town.bounds);
  assert.deepEqual(L.bounds, L.town);
  assert.equal(L.limit, 905);
});

test("seam: flag OFF (explicit playerArea(false)): the player cannot leave the town box from any side, with the fences gone", () => {
  assert.equal(FEATURES.radialLimit, true, "shipped ON since P3-10b");
  const area = L.playerArea(false);
  assert.deepEqual(area, L.bounds);
  const c = createCollision(L.allColliders(), area);
  const [x0, x1] = L.bounds.x, [z0, z1] = L.bounds.z;
  const starts = [[0, 80, 0, 200], [0, 80, 0, -400], [0, 0, 400, 0], [0, 0, -400, 0], [-55, 80, -50, 0], [55, 60, 50, 0], [40, -45, 0, -50]];
  for (const [x, z, dx, dz] of starts) {
    let p = { x, z };
    for (let i = 0; i < 80; i++) p = c.move(p.x, p.z, dx / 80, dz / 80, R);
    assert.ok(p.x >= x0 + R - 1e-6 && p.x <= x1 - R + 1e-6 && p.z >= z0 + R - 1e-6 && p.z <= z1 - R + 1e-6, `stayed in the box from ${x},${z}: ${p.x},${p.z}`);
  }
  assert.equal(c.blocked(0, 200, R), true);
  assert.equal(c.blocked(61, 0, R), true);
});

test("seam: flag ON: the radial limit holds at 905 and the old box no longer binds", () => {
  const area = L.playerArea(true);
  assert.equal(area.limit, 905);
  const c = createCollision([], area);
  const r = (p) => Math.hypot(p.x - ORIGIN[0], p.z - ORIGIN[1]);
  assert.equal(c.blocked(200, 23, R), false, "outside the old box, inside the limit, flat in the relief ramp");
  assert.equal(c.blocked(ORIGIN[0] + 904.8, ORIGIN[1], R), true);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    let p = { x: ORIGIN[0] + 100 * Math.cos(a), z: ORIGIN[1] + 100 * Math.sin(a) };
    for (let i = 0; i < 120; i++) p = c.move(p.x, p.z, Math.cos(a) * 10, Math.sin(a) * 10, R);
    assert.ok(r(p) <= LIMITS.player - R + 1e-6, `held at angle ${k}: r ${r(p)}`);
  }
  assert.ok(r(c.resolve(ORIGIN[0] + 2000, ORIGIN[1], R)) <= LIMITS.player - R + 1e-6);
});

test("seam: clicks follow the heightfield and clamp to the player area, not the old box", () => {
  const ray = rayFromPose({ x: 0, z: 84, yaw: 0, pitch: 0 }, 1.6, 70, 1, 0, -0.5);
  const flat = intersectGround(ray), up = intersectGround(ray, () => 1);
  assert.ok(up.t < flat.t && Math.abs(up.y - 1) < 1e-6, "a raised ground is hit sooner");
  assert.equal(intersectGround({ o: { x: 0, y: 1, z: 0 }, d: { x: 0, y: 1, z: 0 } }, () => 0), null);
  const far = rayFromPose({ x: -50, z: 90, yaw: Math.PI / 2, pitch: 0 }, 1.6, 70, 1, 0, -0.01);
  assert.equal(pickPoint(L, far, L.playerArea(false)).x, L.bounds.x[0] + R, "flag off: town box");
  const on = pickPoint(L, far, L.playerArea(true));
  assert.ok(on.x < L.bounds.x[0] - 10, "flag on: past the old box " + on.x);
  assert.ok(Math.hypot(on.x - ORIGIN[0], on.z - ORIGIN[1]) <= LIMITS.player - R + 1e-6);
  const c = clampToArea(L.playerArea(true), 5000, 23);
  assert.ok(Math.abs(Math.hypot(c.x - ORIGIN[0], c.z - ORIGIN[1]) - (LIMITS.player - R)) < 1e-6);
});
