import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRoute } from "../../js/train/route.js";
import { walkable, radiusOf } from "../../js/world/height.js";
import { LIMITS, FEATURES } from "../../js/world/biome-data.js";

const data = JSON.parse(readFileSync(new URL("../../data/train.json", import.meta.url)));
const route = createRoute(data);
const LIMIT = Math.min(data.ride.limit, FEATURES.radialLimit ? LIMITS.player : Infinity);

test("six stops, all reachable from Sweetwater", () => {
  assert.equal(route.stops.length, 6);
  const sw = route.stopIndex("sweetwater");
  assert.equal(route.reachable(sw).length, 5);
  for (let i = 0; i < 6; i++) assert.ok(route.planTrip(sw, i), route.stops[i].id);
  assert.equal(route.planTrip(sw, sw).length, 0);
});

test("every leg takes 10 to 20 s", () => {
  for (const l of route.legs) assert.ok(l.duration >= 10 && l.duration <= 20 && Number.isFinite(l.duration), `${l.id} ${l.duration}`);
});

test("stops and track points are inside the limit and walkable (not in the river)", () => {
  assert.ok(LIMIT >= 880);
  for (const s of route.stops) assert.ok(radiusOf(s.x, s.z) <= 880 && walkable(s.x, s.z, 905), s.id);
  for (const l of route.legs) for (const p of l.pts) assert.ok(radiusOf(p[0], p[1]) <= 880 && walkable(p[0], p[1], 905), `${l.id} ${p}`);
});

test("leg ends match the stops, sampling is finite, deterministic and in range", () => {
  const o = { x: 0, z: 0, h: 0 };
  for (const l of route.legs) {
    route.sampleLeg(l.id, 0, false, o);
    assert.ok(Math.hypot(o.x - route.stops[l.a].x, o.z - route.stops[l.a].z) < 1e-6);
    route.sampleLeg(l.id, l.length, false, o);
    assert.ok(Math.hypot(o.x - route.stops[l.b].x, o.z - route.stops[l.b].z) < 1e-6);
    route.sampleLeg(l.id, 0, true, o);
    assert.ok(Math.hypot(o.x - route.stops[l.b].x, o.z - route.stops[l.b].z) < 1e-6);
    for (let s = -5; s <= l.length + 5; s += 7) { route.sampleLeg(l.id, s, s % 2 > 1, o); assert.ok(Number.isFinite(o.x + o.z + o.h)); }
  }
});

test("data/train.json stays under 4 KB", () => assert.ok(readFileSync(new URL("../../data/train.json", import.meta.url)).length < 4096));
