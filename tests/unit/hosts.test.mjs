import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { createLayout } from "../../js/world/layout.js";
import { makeHost, HOST_LOOKS, hostYaw, hostStem } from "../../js/world/hosts.js";
import { makeBuilding } from "../../js/world/buildings.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url), "utf8"));
const L = createLayout(town);
const hosts = L.places().filter((p) => p.kind === "host");

test("six hosts, one look per member, with distinct coat colours, hat colours and silhouettes", () => {
  assert.equal(hosts.length, 6);
  const looks = hosts.map((h) => HOST_LOOKS[hostStem(h.id)]);
  assert.ok(looks.every(Boolean));
  for (const key of ["coat", "hat", "build"]) assert.equal(new Set(looks.map((l) => l[key])).size, 6, key);
});

test("each host has distinct geometry (vertex count and top-down footprint) and a lit lantern", () => {
  const sig = new Set();
  for (const h of hosts) {
    const m = makeHost(h);
    assert.ok(m.glow.length >= 1, h.id + " lantern bulb");
    const g = [...m.solid].map((p) => p.geo);
    const n = g.reduce((a, x) => a + x.getAttribute("position").count, 0);
    const b = new THREE.Box3(); for (const x of g) { x.computeBoundingBox(); b.union(x.boundingBox); }
    sig.add(n + ":" + (b.max.y - b.min.y).toFixed(2));
    assert.ok(b.min.y > -0.01 && b.max.y > 1.7 && b.max.y < 2.6, `${h.id} height ${b.max.y}`);
    for (const x of g) assert.ok(x.getAttribute("color"));
  }
  assert.equal(sig.size, 6);
});

test("hosts stand at their layout position and face the street axis, like layout.approach() looks at them", () => {
  for (const h of hosts) {
    const m = makeHost(h);
    const b = new THREE.Box3(); for (const p of m.solid) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox); }
    const c = b.getCenter(new THREE.Vector3());
    assert.ok(Math.hypot(c.x - h.x, c.z - h.z) < 0.5, h.id);
    assert.equal(m.pool.x, h.x); assert.equal(m.pool.z, h.z);
    const yaw = hostYaw(h);
    // front normal (sin yaw, cos yaw) must point toward x = 0
    assert.ok(Math.sin(yaw) * h.x < 0, h.id + " faces the street");
    // the player's approach pose looks along -frontNormal, so its yaw equals the host's yaw
    const a = L.approach(h.id);
    assert.ok(Math.abs(Math.sin(a.yaw) - Math.sin(yaw)) < 1e-9 && Math.abs(Math.cos(a.yaw) - Math.cos(yaw)) < 1e-9, h.id);
  }
});

test("no hosts or props leak into window glow of coming places; placeholders are gone from the building kit", async () => {
  const mod = await import("../../js/world/buildings.js");
  assert.equal(mod.makeHostPlaceholder, undefined);
  assert.equal(mod.makePropPlaceholder, undefined);
  for (const p of L.places().filter((x) => x.status === "coming" && x.kind !== "host")) assert.equal(makeBuilding(p).glow.length, 0);
});
