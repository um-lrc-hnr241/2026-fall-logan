// P3-06: picking a figure to talk to (js/dialogue/talkable.js) and its tie with places (pick.js).
import test from "node:test";
import assert from "node:assert/strict";
import { pickTalkable, talkProvider, talkModel, approachFor, yawToward, TALK_RADIUS, TALK_KEEP } from "../../js/dialogue/talkable.js";
import { createPicker, TIE_M } from "../../js/interact/pick.js";
import { angleTo } from "../../js/interact/places.js";

const fig = (id, x, z) => ({ id, name: id.toUpperCase(), char: id, x, z });
const POSE = { x: 0, z: 0, yaw: 0 }; // yaw 0 looks -z

test("radii are 3.5 / 4.5 m and the prompt reads E · Talk to <Name>", () => {
  assert.equal(TALK_RADIUS, 3.5); assert.equal(TALK_KEEP, 4.5);
  const m = talkModel({ id: "d", name: "Dolores" });
  assert.equal(m.action, "E · Talk to Dolores"); assert.equal(m.key, "E"); assert.equal(m.kind, "talk"); assert.equal(m.sub, null);
});

test("nearest figure in the view cone wins; one behind or off to the side is ignored", () => {
  const list = [fig("near", 0, -2), fig("far", 0, -3), fig("behind", 0, 1), fig("side", 3, 0)];
  assert.equal(pickTalkable(list, POSE).id, "near");
  assert.equal(pickTalkable([fig("behind", 0, 1), fig("side", 3, 0)], POSE), null);
  assert.equal(pickTalkable([fig("out", 0, -3.6)], POSE), null, "beyond 3.5 m");
});

test("hysteresis: picked at 3.4, kept to 4.4, dropped at 4.6, not re-picked at 4.0", () => {
  const f = fig("d", 0, -3.4);
  let cur = null;
  const at = (d) => { f.z = -d; const h = pickTalkable([f], POSE, cur); cur = h && h.id; return h; };
  assert.ok(at(3.4)); assert.ok(at(4.4)); assert.equal(at(4.6), null); assert.equal(at(4.0), null);
  assert.ok(at(3.0));
});

test("a moving figure stays picked while it walks away, and its prompt follows the live position", () => {
  const f = fig("d", 0, -2);
  let cur = null, last = null;
  for (let z = -2; z >= -4.4; z -= 0.2) { f.z = z; f.x = 0.3 * Math.sin(z); const h = pickTalkable([f], POSE, cur); assert.ok(h, `lost at z=${z}`); cur = h.id; last = h; }
  assert.equal(last.ref, f);
  f.z = -4.7; assert.equal(pickTalkable([f], POSE, cur), null);
});

test("place vs person: a place wins only inside the 0.5 m tie margin", () => {
  assert.equal(TIE_M, 0.5);
  const place = { id: "build-1", kind: "place" };
  const placeProv = { kind: "place", pick: () => ({ kind: "place", id: "build-1", ref: place, dist: 2.5, angle: 0, score: 2.5 / 4 }), model: () => ({}) };
  const kindAt = (dist) => createPicker([placeProv, talkProvider(() => [fig("d", 0, -dist)], () => {})]).pick(POSE).kind;
  assert.equal(kindAt(2.2), "place", "person 0.3 m nearer than the place: inside the margin, the place wins");
  assert.equal(kindAt(2.0), "place", "exactly 0.5 m nearer: still a tie");
  assert.equal(kindAt(1.9), "talk", "0.6 m nearer: outside the margin, the person wins");
});

test("place vs person: beyond the margin the nearer, better-scoring person is picked", () => {
  const place = { id: "build-1", kind: "place" };
  const placeProv = { kind: "place", pick: () => ({ kind: "place", id: "build-1", ref: place, dist: 3.4, angle: 30, score: 3.4 / 4 + 30 / 35 }), model: () => ({}) };
  const tp = talkProvider(() => [fig("d", 0, -1.0)], () => {});
  assert.equal(createPicker([placeProv, tp]).pick(POSE).kind, "talk", "person is 2.4 m nearer: no tie");
  const tp2 = talkProvider(() => [fig("d", 0, -3.2)], () => {});
  assert.equal(createPicker([placeProv, tp2]).pick(POSE).kind, "place", "distances within 0.5 m: place outranks talk");
});

test("approachFor: no walk when close, else a stop 1.6 m short facing the figure", () => {
  assert.equal(approachFor({ x: 0, z: 0 }, fig("d", 0, -3)), null);
  const go = approachFor({ x: 0, z: 0 }, fig("d", 0, -10));
  assert.ok(Math.abs(go.z + 8.4) < 1e-9 && Math.abs(go.x) < 1e-9);
  assert.ok(angleTo({ x: go.x, z: go.z, yaw: go.yaw }, 0, -10) < 0.01);
  assert.ok(angleTo({ x: 0, z: 0, yaw: yawToward(0, 0, 4, 3) }, 4, 3) < 0.01);
});
