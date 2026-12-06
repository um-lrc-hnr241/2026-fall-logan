// Locations menu: the pure list builder returns everything in the data files, search filters, every entry has a valid pose.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { L, town } from "./crowd-helpers.mjs";
import { buildLocations, filterLocations, groupLocations, episodeOf, KINDS } from "../../js/ui/locations.js";
import { normalize } from "../../js/interact/landmarks.js";

const json = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url), "utf8"));
const stops = json("train.json").stops, items = json("landmarks.json").items.map(normalize).filter(Boolean), figures = json("cast.json").figures;
const all = buildLocations({ places: L.places(), approach: (id) => L.approach(id), stops, items, figures });
const by = (k) => all.filter((l) => l.kind === k);

test("counts match the data files for every kind", () => {
  assert.equal(by("town").length, town.places.length);
  assert.equal(by("halt").length, stops.length);
  assert.equal(by("landmark").length, json("landmarks.json").items.length);
  assert.equal(by("person").length, figures.length);
  assert.equal(by("town").filter((l) => l.id.startsWith("town:host-")).length, town.places.filter((p) => p.kind === "host").length);
  assert.ok(new Set(all.map((l) => l.id)).size === all.length, "ids are unique");
});

test("every entry has a name, a finite pose and a kind label group", () => {
  for (const l of all) {
    assert.ok(l.name && typeof l.name === "string", l.id);
    for (const k of ["x", "z", "yaw", "pitch"]) assert.ok(Number.isFinite(l.pose[k]), `${l.id}.${k}`);
    assert.ok(l.kind in KINDS);
  }
  for (const l of by("landmark")) { const it = items.find((q) => "landmark:" + q.id === l.id); assert.ok(Math.hypot(l.pose.x - it.x, l.pose.z - it.z) <= Math.max(2.5, it.radius * 0.8) + 0.01, l.id); }
});

test("search: case-insensitive, by name and by kind, multi-word", () => {
  assert.equal(filterLocations(all, "").length, all.length);
  const fort = filterLocations(all, "FORT");
  assert.ok(fort.some((l) => l.id === "halt:forlorn"), "fort finds the Fort Forlorn Hope halt");
  assert.ok(fort.every((l) => /fort/i.test(`${l.name} ${l.detail} ${l.kind} ${l.episode}`)));
  assert.equal(filterLocations(all, "train stop").length, stops.length);
  assert.ok(filterLocations(all, "dolores").some((l) => l.id === "person:dolores"));
  assert.equal(filterLocations(all, "zzzzqq").length, 0);
});

test("groups come in menu order and episode tags are read from cards and cast", () => {
  assert.deepEqual(groupLocations(all).map((g) => g.kind), ["town", "halt", "landmark", "person"]);
  assert.equal(episodeOf("x (S1E10 The Bicameral Mind)"), "S1E10");
  assert.ok(by("landmark").some((l) => /^S\dE\d+$/.test(l.episode)));
  assert.ok(by("landmark").some((l) => l.name === "Fort Forlorn Hope (the stockade)"));
  assert.equal(all.find((l) => l.id === "person:wyatt").episode, "S2");
  assert.ok(!all.some((l) => /loop/i.test(l.name)));
});
