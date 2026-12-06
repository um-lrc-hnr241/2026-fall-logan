// Region map on a phone: person pins cluster in screen space, place pins keep priority, nothing overlaps; wide plates keep the fan-out.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { L } from "./crowd-helpers.mjs";
import { createCrowd } from "../../js/world/crowd.js";
import { peoplePins, clusterIndex, layoutRegionPins, NARROW_PLATE } from "../../js/map/people.js";
import { buildPins, toPlate } from "../../js/map/region.js";
import { normalize } from "../../js/interact/landmarks.js";

const data = (f) => JSON.parse(readFileSync(new URL("../../data/" + f, import.meta.url), "utf8"));
const items = data("landmarks.json").items.filter((e) => !e.test).map(normalize).filter(Boolean);
const train = data("train.json");
const app = { mode: { current: "WALK" } };
const crowd = createCrowd(app, L, "high"); app.world = { crowd };
crowd.addNamed(data("cast.json").figures);
const places = buildPins({ items, stops: train.stops });
const people = peoplePins(crowd.namedFigures(), {});
const hubs = [{ x: -231, z: -183, name: "Mesa staff" }, { x: places.find((p) => p.id === "halt:sweetwater").x, z: places.find((p) => p.id === "halt:sweetwater").z, name: "Sweetwater" }];
const lay = (w) => layoutRegionPins({ places, people, plateW: w, proj: (p) => { const u = toPlate(p.x, p.z); return { x: u.u * w, y: u.v * w }; }, hubs });
const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

test("360 px plate: no two visible pin rects overlap, all places visible, every person reachable", () => {
  const r = lay(360);
  assert.equal(r.mode, "cluster");
  assert.ok(360 < NARROW_PLATE);
  for (let i = 0; i < r.items.length; i++) for (let j = i + 1; j < r.items.length; j++) {
    assert.ok(!hit(r.items[i].rect, r.items[j].rect), `${r.items[i].id} overlaps ${r.items[j].id}`);
  }
  for (const it of r.items) assert.ok(it.rect.l >= 0 && it.rect.r <= 360 && it.rect.t >= 0 && it.rect.b <= 360, it.id + " inside plate");
  const shown = new Set(r.items.filter((i) => i.type === "place").map((i) => i.id));
  for (const p of places) assert.ok(shown.has(p.id), p.id + " visible");
  const reach = r.items.filter((i) => i.type !== "place").flatMap((i) => i.members.map((m) => m.id));
  assert.deepEqual(reach.sort(), people.map((p) => p.id).sort());
  const names = r.items.filter((i) => i.type === "cluster").map((i) => i.label);
  assert.ok(names.some((n) => /^Mesa staff · \d+$/.test(n)), names.join("|"));
  assert.ok(r.items.filter((i) => i.type === "cluster").every((i) => i.members.length >= 2));
});

test("900 px plate: the existing fan-out, unchanged", () => {
  const r = lay(900);
  assert.equal(r.mode, "fan");
  assert.deepEqual([...r.fan], [...clusterIndex(people)]);
  assert.equal(r.items.length, 0);
});
