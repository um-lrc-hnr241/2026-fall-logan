import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createTrainMesh, carSpecs } from "../../js/train/train.js";

test("about 2,000 triangles at most (plus any hull), two draw calls, one on Low", () => {
  const m = createTrainMesh();
  m.update([0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, h: 0 })), 0, true);
  const s = m.stats();
  assert.ok(s.tris <= 2000, `${s.tris} tris`);
  assert.ok(s.tris > 600, `${s.tris} tris is suspiciously few`);
  assert.equal(s.calls, 2);
  m.setTier("low");
  assert.equal(m.stats().calls, 1);
  m.setTier("high");
  assert.equal(m.stats().calls, 2);
});

test("exactly two meshes, no lights, two programs, and a tier change adds no program", () => {
  const m = createTrainMesh();
  let meshes = 0, lights = 0;
  m.group.traverse((o) => { if (o.isMesh) meshes++; if (o.isLight) lights++; });
  assert.equal(meshes, 2);
  assert.equal(lights, 0);
  const before = m.programs();
  for (const t of ["low", "medium", "high", "low"]) m.setTier(t);
  assert.equal(m.programs(), before);
  assert.equal(before, 2);
});

test("setTier only acts on a tier change", () => {
  const m = createTrainMesh();
  assert.equal(m.setTier("high"), false);
  assert.equal(m.tierChanges, 0);
  assert.equal(m.setTier("low"), true);
  assert.equal(m.setTier("low"), false);
  assert.equal(m.tierChanges, 1);
});

test("every vertex belongs to one of the four cars or the seat interior (car 4); the meshes are not frustum culled", () => {
  const m = createTrainMesh();
  for (const g of [m.mesh.geometry, m.glowMesh.geometry]) {
    const a = g.getAttribute("aCar");
    assert.equal(a.count, g.getAttribute("position").count);
    for (let i = 0; i < a.count; i++) assert.ok(a.getX(i) >= 0 && a.getX(i) <= 4);
  }
  assert.equal(m.mesh.frustumCulled, false);
  assert.equal(carSpecs().solid.length, 5);
  m.setSeated(true);
  assert.deepEqual(m.uniforms.uHide.value, [1, 1, 1, 0, 0]);
  m.setSeated(false);
  assert.deepEqual(m.uniforms.uHide.value, [0, 0, 0, 0, 1]);
});

test("update moves the car uniforms and the fade", () => {
  const m = createTrainMesh();
  m.update([{ x: 1, y: 2, z: 3, h: 0.5 }, { x: 4, y: 5, z: 6, h: 0.5 }, { x: 7, y: 8, z: 9, h: 0.5 }, { x: 1, y: 1, z: 1, h: 0 }], 0.25, true);
  assert.deepEqual(m.uniforms.uCar.value[1].toArray(), [4, 5, 6, 0.5]);
  assert.equal(m.uniforms.uFade.value, 0.25);
  assert.equal(m.group.visible, true);
  m.update([0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, h: 0 })), 0, false);
  assert.equal(m.group.visible, false);
  assert.ok(m.mesh.material instanceof THREE.MeshToonMaterial);
});
