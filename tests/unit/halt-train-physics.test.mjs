import test from "node:test";
import assert from "node:assert/strict";
import { createHalts } from "../../js/train/halts.js";
import { CONSIST_LEN, CAR_OFFSETS, STOP_SHORT } from "../../js/train/controller.js";

// A real halt on a straight outward leg; canvas drawing is irrelevant to motion.
globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, strokeRect() {}, fillText() {}, measureText: () => ({ width: 100 }) }) }) };
function make() {
  const cars = CAR_OFFSETS.map(() => ({})), events = [], boxes = new Map();
  const sample = (_leg, d, _rev, out) => Object.assign(out, { x: 0, z: d, h: 0 });
  const route = { stops: [{ id: "test", label: "Test halt", x: 0, z: 0 }], adj: [[{ leg: 0, rev: false }]], sampleLeg: sample, sampleExt: sample };
  const halt = createHalts({ route, heightAt: () => 0, walkable: () => true, cars,
    collide: { addDynamic: (id, shape) => { assert.ok(!boxes.has(id)); boxes.set(id, { ...shape }); }, update: (id, shape) => { assert.ok(boxes.has(id)); boxes.set(id, { ...shape }); }, remove: (id) => { assert.ok(boxes.delete(id)); } },
    emit: (name, data) => events.push([name, data]) });
  const player = { x: 4.6, z: 0 };
  return { halt, cars, events, boxes, player };
}
function run(f, seconds, player = f.player, dt = 0.05) {
  for (let i = 0; i < Math.round(seconds / dt); i++) f.halt.update(dt, player);
}
const cues = (f) => f.events.filter(([n]) => n === "ambient:cue").map(([, p]) => p);

test("halt call uses a braking curve, takes more than seven seconds, and centres at the platform", () => {
  const f = make(); assert.equal(f.halt.call(0), true);
  run(f, 1); const d1 = f.halt.state().d;
  run(f, 1); const d2 = f.halt.state().d;
  assert.ok(Math.abs((140 - d1) - (d1 - d2)) < 0.05, "cruises before the braking curve");
  run(f, 5); assert.equal(f.halt.state().phase, "approach", "no fixed seven-second arrival");
  const ds = [];
  while (f.halt.state().phase === "approach" && ds.length < 300) { ds.push(f.halt.state().d); run(f, 0.05); }
  assert.equal(f.halt.state().phase, "wait"); assert.equal(f.halt.state().d, 0);
  assert.ok(ds[0] - ds[1] > ds.at(-3) - ds.at(-2), "slows toward the stop");
  f.cars.forEach((c, i) => assert.ok(Math.abs(c.z + CAR_OFFSETS[i]) < 0.01));
});

test("a halt train yields at least STOP_SHORT from a player on the rails and resumes when clear", () => {
  const f = make(); f.halt.call(0); const rail = { x: 0, z: 65 };
  let minGap = Infinity;
  for (let i = 0; i < 1200; i++) { f.halt.update(0.05, rail); minGap = Math.min(minGap, f.halt.state().d - CONSIST_LEN / 2 - rail.z); }
  assert.ok(minGap >= STOP_SHORT - 1e-6, `nose clearance ${minGap}`);
  assert.equal(f.halt.state().phase, "approach"); const d = f.halt.state().d;
  run(f, 1, rail); assert.ok(Math.abs(f.halt.state().d - d) < 0.01);
  assert.ok(cues(f).some((c) => c.cue === "whistle" && c.reason === "mind"));
  run(f, 20); assert.equal(f.halt.state().phase, "wait");
});

test("halt car boxes follow the train, persist during boarding, and disappear on departure or ride handoff", () => {
  const f = make(); assert.equal(f.boxes.size, 0); f.halt.call(0); assert.equal(f.boxes.size, 4);
  run(f, 1); [...f.boxes.values()].forEach((b, i) => { assert.equal(b.kind, "rect"); assert.equal(b.cz, f.cars[i].z); assert.ok(b.hw >= 1.9); });
  run(f, 19); assert.ok(f.halt.take()); run(f, 100); assert.equal(f.halt.state().phase, "boarded"); assert.equal(f.boxes.size, 4);
  f.halt.release(); run(f, 59); assert.equal(f.halt.state().phase, "wait");
  run(f, 30); assert.equal(f.halt.state().phase, "idle"); assert.equal(f.boxes.size, 0);
  f.halt.call(0); run(f, 20); f.halt.take(); f.halt.drop(); assert.equal(f.boxes.size, 0);
});

test("halt emits the shared call, approach, braking, arrival and departure cues", () => {
  const f = make(); f.halt.call(0); run(f, 20);
  assert.deepEqual(cues(f).map((c) => c.cue), ["whistle", "clatter", "brake", "bell"]);
  assert.equal(cues(f)[0].reason, "call");
  run(f, 0.1, { x: 100, z: 0 }); assert.equal(cues(f).at(-1).reason, "leave");
  for (const c of cues(f)) assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z));
});

test("halt motion and wait timeout use substeps independent of frame size", () => {
  const a = make(), b = make(); a.halt.call(0); b.halt.call(0);
  run(a, 8, a.player, 0.05); run(b, 8, b.player, 0.4);
  assert.ok(Math.abs(a.halt.state().d - b.halt.state().d) < 1e-6);
  a.halt.update(80, a.player); run(b, 80); assert.deepEqual(a.halt.state(), b.halt.state());
});
