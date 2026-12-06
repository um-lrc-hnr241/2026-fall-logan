import test from "node:test";
import assert from "node:assert/strict";
import { createPicker, radialProvider } from "../../js/interact/pick.js";

// Teddy stands next to the platform: the train's board/call hit scores lower (dist / 40) than the talk hit, but a person beats a place.
const board = (id) => ({ kind: "board", pick: () => ({ kind: "board", id, ref: { id }, dist: 5, angle: 0, score: 0.125 }), model: (r) => ({ id: r.id }) });
const talk = radialProvider({ kind: "talk", items: () => [{ id: "teddy", x: 57.6, z: 66 }], model: (t) => ({ id: t.id }) });
const pose = { x: 57.6, z: 64, yaw: 0 };

test("a talkable person in range beats the train prompt", () => {
  for (const id of ["train-call", "train-board"]) {
    const pk = createPicker([board(id), talk]);
    const hit = pk.pick({ ...pose, yaw: Math.PI }, null);
    const alt = hit && hit.kind === "talk" ? hit : pk.pick({ ...pose, yaw: 0 }, null);
    assert.ok([hit, alt].some((h) => h && h.kind === "talk"), "talk reachable");
    assert.equal(hit.kind, "talk");
  }
});
test("a current train prompt gives way to a person who comes into range", () => {
  const pk = createPicker([board("train-call"), talk]);
  const hit = pk.pick({ ...pose, yaw: Math.PI }, { kind: "board", id: "train-call" });
  assert.equal(hit.kind, "talk");
});
test("with nobody to talk to the train prompt shows", () => {
  const pk = createPicker([board("train-call"), radialProvider({ kind: "talk", items: () => [], model: () => null })]);
  assert.equal(pk.pick(pose, null).kind, "board");
});
