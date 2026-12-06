// P3-19: region map pins from data, the found / unfound rule, and arrival poses on walkable ground. No DOM.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPins, pinText, landmarkApproach, haltStand, onPlatform, toPlate, yawToward, PLATE } from "../../js/map/region.js";
import { normalize } from "../../js/interact/landmarks.js";
import { createRoute } from "../../js/train/route.js";
import { layoutHalts } from "../../js/train/halts.js";
import { walkable } from "../../js/world/height.js";
import { ORIGIN, LIMITS } from "../../js/world/biome-data.js";

const lm = JSON.parse(readFileSync(new URL("../../data/landmarks.json", import.meta.url)));
const train = JSON.parse(readFileSync(new URL("../../data/train.json", import.meta.url)));
const items = lm.items.filter((e) => !e.test).map(normalize).filter(Boolean);
const route = createRoute(train);
const layout = layoutHalts(route, (x, z) => walkable(x, z, LIMITS.player));
const pins = (o = {}) => buildPins({ items, stops: train.stops, haltLayout: layout, ...o });

test("one pin per place and per train halt, ids never clash (Escalante is both)", () => {
  const p = pins();
  assert.equal(p.length, items.length + train.stops.length);
  assert.equal(new Set(p.map((x) => x.id)).size, p.length);
  assert.ok(p.some((x) => x.id === "place:escalante") && p.some((x) => x.id === "halt:escalante"));
  for (const x of p) assert.ok(x.label && Number.isFinite(x.x) && Number.isFinite(x.z));
});

test("found rule: places by the found store, halts by standing on the platform or a found place of the same id, Sweetwater always", () => {
  const none = pins();
  assert.ok(none.find((x) => x.id === "halt:sweetwater").found);
  assert.deepEqual(none.filter((x) => x.kind === "place").map((x) => x.found), items.map(() => false));
  assert.deepEqual(none.filter((x) => x.kind === "halt" && x.ref !== "sweetwater").map((x) => x.found), [false, false, false, false, false].slice(0, train.stops.length - 1));
  const some = pins({ found: (id) => id === "cemetery" || id === "escalante", stood: (id) => id === "pariah" });
  const f = Object.fromEntries(some.map((x) => [x.id, x.found]));
  assert.equal(f["place:cemetery"], true);
  assert.equal(f["place:maze-hill"], false);
  assert.equal(f["halt:pariah"], true);
  assert.equal(f["halt:mudas"], false);
  assert.equal(f["halt:escalante"], true); // the place of that id is found
});

test("unfound pins read '?', found pins read their name", () => {
  const some = pins({ found: (id) => id === "cemetery" });
  assert.equal(pinText(some.find((x) => x.id === "place:cemetery")), "Old graveyard");
  assert.equal(pinText(some.find((x) => x.id === "place:maze-hill")), "?");
  assert.equal(pinText(some.find((x) => x.id === "halt:sweetwater")), "Sweetwater");
  assert.equal(pinText(some.find((x) => x.id === "halt:forlorn")), "?");
});

test("every arrival pose is on walkable ground inside the player limit, and faces its place or the track", () => {
  for (const p of pins()) {
    const a = p.arrive;
    assert.ok(walkable(a.x, a.z, LIMITS.player), `${p.id} arrives on walkable ground (${a.x}, ${a.z})`);
    assert.ok(Math.hypot(a.x - ORIGIN[0], a.z - ORIGIN[1]) < LIMITS.player);
    if (p.kind === "place") {
      const want = yawToward(a.x, a.z, p.x, p.z);
      assert.ok(Math.abs(Math.atan2(Math.sin(a.yaw - want), Math.cos(a.yaw - want))) < 1e-9);
      const it = items.find((i) => "place:" + i.id === p.id);
      assert.ok(Math.hypot(a.x - p.x, a.z - p.z) <= it.radius + 1e-6, `${p.id} approach is inside the prompt radius`);
    }
  }
});

test("halt arrival stands on the platform, >= 3.5 m from the rails, facing the track", () => {
  for (const hl of layout) {
    const s = train.stops.find((x) => x.id === hl.id), a = haltStand(s, layout);
    assert.ok(onPlatform(hl, a.x, a.z, 0.01));
    assert.ok(Math.hypot(a.x - s.x, a.z - s.z) >= 3.5);
    const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw), tx = s.x - a.x, tz = s.z - a.z, d = Math.hypot(tx, tz);
    assert.ok((fx * tx + fz * tz) / d > 0.7, `${hl.id} faces the line`);
  }
  const sw = train.stops.find((x) => x.id === "sweetwater"), a = haltStand(sw);
  assert.ok(a.x >= sw.platform.x[0] && a.x <= sw.platform.x[1] && walkable(a.x, a.z));
  assert.ok(Math.sin(a.yaw) > 0.4); // forward points west, toward the station door and the town, not east at the rails (x 63.5)
  const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw), tx = sw.platform.x[0] - a.x, tz = sw.z - a.z, d = Math.hypot(tx, tz);
  assert.ok((fx * tx + fz * tz) / d > 0.99, "Sweetwater arrival faces the station's platform door");
  assert.ok(fx * (sw.x - a.x) < 0, "Sweetwater arrival does not face the rails");
  assert.ok(Math.hypot(a.x - sw.x, a.z - sw.z) >= 3.5);
});

test("the plate maps the land square: centre in the middle, north up", () => {
  const c = toPlate(PLATE.cx, PLATE.cz);
  assert.deepEqual([c.u, c.v], [0.5, 0.5]);
  assert.ok(toPlate(0, PLATE.cz - 500).v < 0.5);
  for (const s of train.stops) { const q = toPlate(s.x, s.z); assert.ok(q.u > 0 && q.u < 1 && q.v > 0 && q.v < 1); }
});

test("approach falls back around obstacles (blocked town side)", () => {
  const it = items[0];
  const a = landmarkApproach(it, (x, z) => Math.hypot(x - it.x, z - it.z) > 0 && x > it.x + 0.1);
  assert.ok(a.x > it.x);
});
