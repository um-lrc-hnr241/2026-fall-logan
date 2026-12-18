import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { createLayout } from "../../js/world/layout.js";
import { makeBuilding, prismGeometry, BUILT_VARIANTS } from "../../js/world/buildings.js";
import { mergeChunk, mergeGlow, chunkKey, bakeColor } from "../../js/world/merge.js";
import { initWorld } from "../../js/world/town.js";
import { countLights } from "../../js/style/lighting.js";
import { PAL } from "../../js/style/materials.js";
import { comingTown } from "./coming-fixture.mjs";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const L = createLayout(town);
const LC = createLayout(comingTown(town)); // build 8 back in its unposted shape
const vertexCount = (parts) => parts.reduce((n, p) => n + p.geo.getAttribute("position").count, 0);
const bbox = (parts) => { const b = new THREE.Box3(); for (const p of parts) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox); } return b; };

function makeApp(layout = L, visited = []) {
  return {
    three: { renderer: { shadowMap: { enabled: false, autoUpdate: true, needsUpdate: false }, getDrawingBufferSize: (v) => v.set(1600, 900) }, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), canvas: {} },
    layout, data: { town }, store: { visited: () => visited },
  };
}

test("bakeColor writes a colour attribute and drops uv", () => {
  const g = bakeColor(new THREE.BoxGeometry(1, 1, 1), 0xff8000);
  assert.ok(g.getAttribute("color") && !g.getAttribute("uv") && !g.index);
  const c = new THREE.Color(0xff8000);
  assert.ok(Math.abs(g.getAttribute("color").getX(0) - c.r) < 1e-6);
});

test("prism: 8 triangles, apex at the rise", () => {
  const g = prismGeometry(10, 3, 12);
  assert.equal(g.getAttribute("position").count, 24);
  g.computeBoundingBox();
  assert.ok(Math.abs(g.boundingBox.max.y - 3) < 1e-9 && Math.abs(g.boundingBox.max.x - 5) < 1e-9);
});

test("every place builds; geometry is world-space near its footprint; variants falsefront, gable, church built", () => {
  for (const v of ["falsefront", "gable", "church"]) assert.ok(BUILT_VARIANTS.includes(v));
  for (const p of L.places()) {
    if (p.kind === "host") continue;
    const b = makeBuilding(p);
    assert.ok(b.solid.length >= (b.open && b.placeholder ? 3 : 4), p.id); // open gray-box: door is glow, not solid
    for (const part of b.solid) assert.ok(part.geo.getAttribute("color"));
    const box = bbox(b.solid);
    const c = box.getCenter(new THREE.Vector3());
    assert.ok(Math.hypot(c.x - p.x, c.z - p.z) < Math.max(p.w, p.d) * 0.6, `${p.id} centred on its place`);
    assert.ok(box.max.y >= p.h - 0.01 && box.max.y < p.h + 20, `${p.id} height`);
    assert.equal(b.sign.yaw, p.rot);
  }
});

test("lit doorways: every open place has glow and a door; coming places have no windowGlow vertices (N6)", () => {
  for (const p of L.places()) {
    if (p.kind === "host") continue;
    const b = makeBuilding(p);
    if (p.status === "open") { assert.ok(vertexCount(b.glow) > 0, p.id); assert.ok(b.door && b.pool, p.id); }
    else { assert.equal(vertexCount(b.glow), 0, p.id + " is coming: dark"); assert.equal(b.door, null); assert.equal(b.pool, null); }
  }
  assert.deepEqual(L.places().filter((p) => p.status === "coming"), [], "real data: nothing is coming");
  for (const p of LC.places()) {
    if (p.kind === "host") continue;
    const b = makeBuilding(p);
    if (p.id === "build-8") { assert.equal(p.status, "coming"); assert.equal(vertexCount(b.glow), 0); assert.equal(b.door, null); assert.equal(b.pool, null); }
    else if (p.status === "open") assert.ok(vertexCount(b.glow) > 0 && b.door && b.pool, p.id);
  }
});

test("door sits at the middle of the front face on the approach side (layout.js frame)", () => {
  for (const id of ["build-1", "build-2", "dreams"]) {
    const p = L.place(id), b = makeBuilding(p);
    const a = p.approach;
    assert.ok(Math.hypot(a.x - b.door.x, a.z - b.door.z) < p.d / 2 + 2.6 - p.d / 2 + 0.01 + 0.01, id); // 2.5 m from the front face
  }
});

test("status in spec decides the look: the same building coming has no glow, open has", () => {
  const p = { ...L.place("build-1") };
  assert.ok(vertexCount(makeBuilding({ ...p, status: "open" }).glow) > 0);
  assert.equal(vertexCount(makeBuilding({ ...p, status: "coming" }).glow), 0);
  assert.equal(vertexCount(makeBuilding({ ...p, state: "coming" }).glow), 0);
});

test("church: rose window is glow when open and a plain 0x3a3a44 disc when coming", () => {
  const p = L.place("build-8");
  const coming = makeBuilding({ ...p, status: "coming" });
  assert.equal(vertexCount(coming.glow), 0);
  assert.ok(coming.solid.some((s) => { const c = s.geo.getAttribute("color"); const t = new THREE.Color(PAL.roseComing); return Math.abs(c.getX(0) - t.r) < 1e-5 && Math.abs(c.getY(0) - t.g) < 1e-5; }));
  assert.ok(vertexCount(makeBuilding({ ...p, status: "open" }).glow) > 0);
});

test("merge: parts become one chunk with the shared vertex-colour toon material; glow becomes one MeshBasic mesh", () => {
  const parts = L.places().filter((p) => p.kind !== "host").slice(0, 3).map((p) => makeBuilding(p));
  const chunk = mergeChunk(parts.flatMap((b) => b.solid), { name: "t" });
  assert.equal(chunk.geometry.getAttribute("position").count, vertexCount(parts.flatMap((b) => b.solid)));
  assert.ok(chunk.geometry.getAttribute("smoothN"));
  assert.equal(chunk.material.vertexColors, true);
  const g = mergeGlow(parts.flatMap((b) => b.glow));
  assert.equal(g.name, "windowGlow");
  assert.equal(g.material.toneMapped, false);
  assert.equal(chunkKey(-15, 20), "nw"); assert.equal(chunkKey(15, 70), "se");
});

test("initWorld: one proxy per place with placeId, few chunks, one windowGlow, one pool mesh, light pool of 2", async () => {
  const app = makeApp();
  const w = await initWorld(app);
  assert.deepEqual(w.targets.map((t) => t.userData.placeId).sort(), L.ids().sort());
  for (const t of w.targets) assert.equal(t.material.visible, false);
  assert.ok(w.chunks.length <= 8, "chunks: " + w.chunks.length);
  const meshes = []; app.three.scene.traverse((o) => { if (o.isMesh || o.isPoints) meshes.push(o); });
  const drawable = meshes.filter((m) => m.material && m.material.visible !== false);
  assert.ok(drawable.length <= 40, "draw objects (before shadows): " + drawable.length); // p2-03: the cap does not rise (8 mesas out)
  assert.equal(w.mesas, undefined, "the old mesas are gone (p2-03: the far biome replaces them)");
  assert.equal(app.three.scene.getObjectByName("mesas"), undefined);
  const ground = app.three.scene.getObjectByName("ground");
  assert.ok(ground && ground.geometry.type === "BufferGeometry" && !(ground.geometry.parameters && ground.geometry.parameters.width === 1400), "ground is the polar terrain, not the 1400 m plane");
  assert.equal(meshes.filter((m) => m.userData.windowGlow).length, 1);
  assert.equal(countLights(app.three.scene).point, 2);
  for (const k of ["setVisited", "setRig", "update", "pause", "resume", "setTier"]) assert.equal(typeof w[k], "function", k);
});

test("N6: setVisited(id) dims that place's pool; coming places have no pool", async () => {
  const w = await initWorld(makeApp(LC));
  const before = w.poolColor("build-1").clone();
  assert.ok(before.r > 0.1);
  const other = w.poolColor("build-2").clone();
  w.setVisited("build-1");
  const after = w.poolColor("build-1");
  assert.ok(Math.abs(after.r / before.r - 0.35) < 0.02, `${after.r} / ${before.r}`);
  assert.deepEqual(w.poolColor("build-2").toArray(), other.toArray());
  assert.ok(w.poolColor("build-7"), "build-7 is open: has a pool");
  assert.equal(w.poolColor("build-8"), null);
  const real = await initWorld(makeApp());
  assert.ok(real.poolColor("build-8"), "build-8 is open in the real data: has a pool");
  w.setVisited("not-a-place"); // harmless
});

test("visited places from the store start dim", async () => {
  const w = await initWorld(makeApp(L, ["build-3"]));
  const lit = w.poolColor("build-1"), dim = w.poolColor("build-3");
  assert.ok(dim.r < lit.r * 0.4);
});

test("setRig hides night-only objects in the day rig and restores them", async () => {
  const app = makeApp();
  const w = await initWorld(app);
  w.setRig("day");
  assert.equal(w.windowGlow.visible, false);
  assert.equal(w.pools.visible, false);
  assert.equal(app.three.renderer.shadowMap.needsUpdate, true);
  assert.equal(w.rig, "day");
  assert.equal(countLights(app.three.scene).point, 2, "light count never changes with the rig");
  w.setRig("night");
  assert.equal(w.windowGlow.visible, true);
  assert.equal(w.pools.visible, true);
});

test("setTier(low) removes the point lights and the shadow; shadows are static", async () => {
  const app = makeApp();
  const w = await initWorld(app);
  assert.equal(app.three.renderer.shadowMap.autoUpdate, false);
  w.setTier("low");
  assert.equal(countLights(app.three.scene).point, 0);
  assert.equal(app.three.renderer.shadowMap.enabled, false);
  w.setTier("medium");
  assert.equal(countLights(app.three.scene).point, 2);
  assert.equal(app.three.renderer.shadowMap.enabled, true);
});

test("update follows the camera and survives pause/resume", async () => {
  const app = makeApp();
  const w = await initWorld(app);
  app.three.camera.position.set(0, 1.6, 60);
  w.update(0.016);
  assert.equal(w.light.lantern.position.z, 60);
  w.pause(); app.three.camera.position.set(0, 1.6, 20); w.update(0.016);
  assert.equal(w.light.lantern.position.z, 60);
  w.resume(); w.update(0.016);
  assert.equal(w.light.lantern.position.z, 20);
});
