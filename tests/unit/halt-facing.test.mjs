// Getting off at a halt: the player faces the halt's landmark (the stockade, the village...), not the rails.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as H from "../../js/train/halts.js";
import { createRoute, snapLegs } from "../../js/train/route.js";
import { walkable } from "../../js/world/height.js";
import { trackPath } from "../../js/world/biome-data.js";

const rd = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url)));
const train = rd("train.json"), lms = rd("landmarks.json");
const route = createRoute(snapLegs(train, trackPath));
const PAIR = { forlorn: "fort-forlorn-hope", mudas: "las-mudas", pariah: "pariah", endline: "end-of-the-line", escalante: "escalante" };
const faces = {};
for (const [h, l] of Object.entries(PAIR)) { const it = lms.items.find((q) => q.id === l); assert.ok(it, l); faces[h] = { x: it.pos[0], z: it.pos[1] }; }

test("every halt with a landmark: the stand yaw looks within 30 degrees of it", () => {
  const halts = H.layoutHalts(route, (x, z) => walkable(x, z, 905), ["sweetwater"], faces);
  assert.equal(halts.length, 5);
  for (const h of halts) {
    const lm = faces[h.id];
    const fx = -Math.sin(h.stand.yaw), fz = -Math.cos(h.stand.yaw);
    const dx = lm.x - h.stand.x, dz = lm.z - h.stand.z, d = Math.hypot(dx, dz);
    const deg = Math.acos(Math.min(1, (fx * dx + fz * dz) / d)) * 180 / Math.PI;
    assert.ok(deg <= 30, `${h.id} stand faces ${deg.toFixed(0)} degrees off the landmark`);
  }
});

test("a halt with no landmark still faces the track", () => {
  const h = H.layoutHalts(route, (x, z) => walkable(x, z, 905), ["sweetwater"], {})[0];
  const fx = -Math.sin(h.stand.yaw), fz = -Math.cos(h.stand.yaw), tx = h.x - h.stand.x, tz = h.z - h.stand.z;
  assert.ok((fx * tx + fz * tz) / Math.hypot(tx, tz) > 0.9);
});

test("haltFaces maps every halt's landmark from data/landmarks.json", () => {
  const f = H.haltFaces(lms);
  assert.deepEqual(Object.keys(f).sort(), Object.keys(PAIR).sort());
  assert.deepEqual(f.forlorn, { x: 610, z: -484 });
});
