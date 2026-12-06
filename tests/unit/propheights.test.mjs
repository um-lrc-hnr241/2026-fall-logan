// P3-04: the standable meshes are as tall as the collider tops (PROP_TOP) say, within 0.05 m.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { createLayout, PROP_TOP } from "../../js/world/layout.js";
import { makeProp, makeClutter } from "../../js/world/props.js";
import { makeBuilding } from "../../js/world/buildings.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const L = createLayout(town);
const maxY = (parts) => { const b = new THREE.Box3(); for (const p of parts) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox); } return b.max.y; };

test("the trough mesh top (water excluded by 0.01) matches PROP_TOP.trough", () => {
  const pr = L.props().find((p) => p.type === "trough");
  assert.ok(Math.abs(maxY(makeProp(pr).solid) - PROP_TOP.trough) <= 0.05);
});

test("a single crate mesh top matches PROP_TOP.crate", () => {
  const places = L.places();
  const i = places.findIndex((p, k) => p.kind === "building" && p.status !== "coming" && p.variant !== "church" && p.variant !== "arch" && k % 3 !== 0);
  const place = places[i], b = new THREE.Box3();
  const q = L.standables().find((c) => c.id.startsWith("crate:" + place.id));
  assert.ok(q, "that place has a crate collider");
  // crate parts: the clutter box taller than 0.5 m near the crate centre (barrels are cylinders, 0.9 m)
  const solid = makeClutter(place, i).solid.filter((p) => { p.geo.computeBoundingBox(); const c = p.geo.boundingBox.getCenter(new THREE.Vector3()); return Math.hypot(c.x - q.cx, c.z - q.cz) < 0.5; });
  assert.ok(solid.length > 0);
  assert.ok(Math.abs(maxY(solid) - PROP_TOP.crate) <= 0.05, "crate top " + maxY(solid));
});

test("the boardwalk deck mesh top matches PROP_TOP.deck", () => {
  const rec = L.places().find((p) => p.kind === "building" && p.variant !== "church" && p.variant !== "arch");
  const d = L.boardwalks().find((x) => x.id === rec.id);
  const b = makeBuilding(rec);
  const cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2;
  const deckParts = b.solid.filter((p) => { p.geo.computeBoundingBox(); const bb = p.geo.boundingBox, s = bb.getSize(new THREE.Vector3()); return bb.max.y < 0.3 && s.y > 0.1 && Math.abs((bb.min.x + bb.max.x) / 2 - cx) < 0.5 && Math.abs((bb.min.z + bb.max.z) / 2 - cz) < 0.5; });
  assert.ok(deckParts.length > 0, "found the deck part");
  assert.ok(Math.abs(maxY(deckParts) - PROP_TOP.deck) <= 0.05, "deck top " + maxY(deckParts));
});
