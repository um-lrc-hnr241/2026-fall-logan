import test from "node:test";
import assert from "node:assert/strict";
import { createAmbient, DUST, FLOCKS, SHOW_R } from "../../js/world/ambient.js";

const ctx = (x = -70, z = -120) => ({ pose: { x, y: 0, z } });

test("draw calls <= 2 and triangles <= 2000", () => {
  const a = createAmbient({ tier: "high" });
  assert.equal(a.meshes.length, 2);
  const esc = FLOCKS.find((f) => f.id === "escalante");
  a.update(0.016, ctx(esc.x, esc.z));
  const s = a.state();
  assert.ok(s.drawCalls <= 2);
  assert.ok(s.birdTris + s.dust <= 2000, "points count as 1 tri each at most");
  assert.equal(s.dust, DUST.count);
  assert.ok(s.birdsDrawn > 0);
});

test("low tier halves the counts", () => {
  const hi = createAmbient({ tier: "high" }), lo = createAmbient({ tier: "low" });
  hi.update(0.016, ctx(-70, -120)); lo.update(0.016, ctx(-70, -120));
  assert.equal(lo.state().dust, DUST.count / 2);
  assert.equal(lo.state().birdsDrawn, Math.ceil(FLOCKS.find((f) => f.id === "cemetery").n / 2));
  assert.ok(lo.state().birdsDrawn <= Math.ceil(hi.state().birdsDrawn / 2) + 1);
  lo.setTier("high"); assert.equal(lo.state().dust, DUST.count);
});

test("birds hidden beyond the show radius", () => {
  const a = createAmbient({ tier: "high" });
  a.update(0.016, ctx(5000, 5000));
  assert.equal(a.state().birdsDrawn, 0);
  assert.equal(a.birds.visible, false);
});

test("reduced motion freezes dust drift and hides birds", () => {
  const a = createAmbient({ tier: "high", reducedMotion: true });
  a.update(0.016, ctx());
  const before = Float32Array.from(a.dust.geometry.getAttribute("position").array);
  for (let i = 0; i < 60; i++) a.update(0.1, ctx());
  const after = a.dust.geometry.getAttribute("position").array;
  assert.deepEqual(Array.from(after), Array.from(before));
  assert.equal(a.state().birdsDrawn, 0);
  const m = createAmbient({ tier: "high" }); m.update(0.016, ctx());
  const b0 = Float32Array.from(m.dust.geometry.getAttribute("position").array);
  for (let i = 0; i < 60; i++) m.update(0.1, ctx());
  assert.notDeepEqual(Array.from(m.dust.geometry.getAttribute("position").array), Array.from(b0));
});

test("dust stays within 60 m of the player and follows them", () => {
  const a = createAmbient({ tier: "high" });
  for (let i = 0; i < 200; i++) a.update(0.1, ctx(i * 3, -i));
  const p = a.dust.geometry.getAttribute("position").array, px = 199 * 3, pz = -199;
  for (let i = 0; i < DUST.count; i++) { assert.ok(Math.abs(p[i * 3] - px) <= DUST.radius + 1e-3); assert.ok(Math.abs(p[i * 3 + 2] - pz) <= DUST.radius + 1e-3); }
});

test("update() allocates no new buffers", () => {
  const a = createAmbient({ tier: "high" });
  const esc = FLOCKS.find((f) => f.id === "escalante");
  a.update(0.016, ctx(esc.x, esc.z));
  const pa = a.dust.geometry.getAttribute("position"), arr = pa.array, ma = a.birds.instanceMatrix.array;
  const c = ctx(esc.x, esc.z);
  for (let i = 0; i < 500; i++) a.update(0.016, c);
  assert.equal(a.dust.geometry.getAttribute("position"), pa);
  assert.equal(pa.array, arr);
  assert.equal(a.birds.instanceMatrix.array, ma);
  if (global.gc) { global.gc(); const h0 = process.memoryUsage().heapUsed; for (let i = 0; i < 20000; i++) a.update(0.016, c); assert.ok(process.memoryUsage().heapUsed - h0 < 2e6); }
});

test("nothing is drawn inside the town", () => {
  const a = createAmbient({ tier: "high" });
  a.update(0.016, ctx(0, 60));
  assert.equal(a.dust.visible, false); assert.equal(a.birds.visible, false);
  a.update(0.016, ctx(-70, -100));
  assert.equal(a.dust.visible, true); assert.equal(a.birds.visible, true);
});
