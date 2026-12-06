// A figure that does not change position must not walk: no leg swing (legAmp), no alternating (walk-style) arm swing.
// A sweeper may swing both arms together (armSync 1) and then holds a broom.
import test from "node:test";
import assert from "node:assert/strict";
import { makeSim as mk, DT, FAR } from "./crowd-helpers.mjs";

const WIN = Math.round(2 / DT); // 2 s window; the gait is read at its middle, so 1 s of stillness on each side

test("no gait without displacement: over 60 s, any figure that moves < 0.05 m in 2 s has still legs and no alternating arms", () => {
  const sim = mk();
  const hist = sim.figures.map(() => []);
  const bad = new Map();
  for (let i = 0; i < 60 / DT; i++) {
    sim.step(DT, FAR);
    for (const f of sim.figures) {
      const h = hist[f.idx];
      h.push([f.x, f.z, { id: f.id, state: f.state, action: f.action, legAmp: f.legAmp, armAmp: f.armAmp, armSync: f.armSync, broom: f.broom }]);
      if (h.length > WIN + 1) h.shift();
      if (h.length <= WIN || f.hidden) continue;
      const d = Math.hypot(f.x - h[0][0], f.z - h[0][1]);
      if (d >= 0.05) continue;
      const m = h[WIN >> 1][2];
      const alternating = m.armAmp > 0.02 && !((m.armSync || 0) > 0.99 && m.broom === true);
      if (m.legAmp >= 0.02 || alternating) bad.set(f.id, `${f.id} (${m.state}/${m.action}) legAmp ${m.legAmp.toFixed(3)} armAmp ${m.armAmp.toFixed(3)} armSync ${m.armSync} broom ${m.broom} at t=${((i - WIN / 2) * DT).toFixed(1)}s`);
    }
  }
  assert.equal(bad.size, 0, "walking in place: " + [...bad.values()].join("; "));
});

test("a sweeping figure holds a broom, swings both arms together, and keeps its legs still; a figure that is not sweeping has no broom", () => {
  const sim = mk();
  for (let i = 0; i < 20 / DT; i++) sim.step(DT, FAR);
  const sweepers = sim.figures.filter((f) => f.action === "sweep" && f.state !== "walk");
  assert.ok(sweepers.length > 0, "data has a sweeper");
  for (const f of sweepers) {
    assert.equal(f.broom, true, f.id + " broom");
    assert.ok(f.armSync > 0.99, f.id + " arms in phase");
    assert.ok(f.armAmp > 0.5 && f.legAmp < 0.02, f.id + " arms swing, legs still");
  }
  for (const f of sim.figures) if (!sweepers.includes(f)) assert.ok(!f.broom, f.id + " has no broom");
});

test("the renderer draws a broom instance for each sweeper and none otherwise", async () => {
  const { createCrowd } = await import("../../js/world/crowd.js");
  const { L } = await import("./crowd-helpers.mjs");
  const crowd = createCrowd({ mode: { current: "WALK" } }, L, "high");
  for (let i = 0; i < 20 / DT; i++) crowd.update(DT, { x: 1e6, z: 1e6 });
  const sweepers = crowd.sim.figures.filter((f) => f.broom).map((f) => f.id);
  assert.ok(sweepers.includes("folk-16"), "folk-16 sweeps");
  assert.deepEqual(crowd.brooms().sort(), sweepers.sort());
  assert.equal(crowd.broomMesh.count, sweepers.length);
  assert.equal(crowd.broomMesh.visible, true);
});
