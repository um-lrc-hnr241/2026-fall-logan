import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../../js/store.js";
import { createVisited } from "../../js/interact/visited.js";

function mem(init = {}) { const m = new Map(Object.entries(init)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
const setup = (local = {}, session = {}) => {
  const L = mem(local), S = mem(session);
  const win = new EventTarget();
  const events = [];
  win.addEventListener("logan:visited", (e) => events.push(["visited", e.detail.id]));
  win.addEventListener("logan:loop", (e) => events.push(["loop", e.detail.n]));
  return { L, S, win, events, v: createVisited(createStore({ local: L, session: S }), win) };
};

test("mark stores the id, fires logan:visited once, lives in memory only and a new store starts empty", () => {
  const { v, L, win, events } = setup();
  assert.equal(v.mark("build-3"), true);
  assert.equal(v.mark("build-3"), false);
  assert.deepEqual(events, [["visited", "build-3"]]);
  assert.equal(L.getItem("logan3d.visited"), null, "nothing written to localStorage");
  assert.deepEqual(v.get(), ["build-3"]);
  assert.deepEqual(createVisited(createStore({ local: L, session: mem() }), win).get(), []);
  assert.equal(v.has("build-3"), true);
  assert.equal(v.mark(""), false);
  assert.equal(v.mark(null), false);
});

test("old or corrupt stored values are ignored and removed: visited empty, loop 1", () => {
  for (const bad of ["{not json", "42", '{"a":1}', "null", '[1,2,{"x":1}]', "4"]) {
    const { v, L } = setup({ "logan3d.visited": bad, "logan3d.loop": bad });
    assert.deepEqual(v.get(), []);
    assert.equal(v.loop(), 1);
    assert.equal(L.getItem("logan3d.visited"), null);
    assert.doesNotThrow(() => v.mark("build-1"));
    assert.deepEqual(v.get(), ["build-1"]);
    assert.equal(v.startSessionLoop(), 1);
  }
});

test("loop is 1 on every load and nothing is stored; old keys are removed at startup", () => {
  const first = setup({ "logan3d.visited": '["build-1"]', "logan3d.found": '["x"]', "logan3d.loop": "5", "logan3d.quality": "low" });
  for (const k of ["logan3d.visited", "logan3d.found", "logan3d.loop"]) assert.equal(first.L.getItem(k), null, k);
  assert.equal(first.L.getItem("logan3d.quality"), "low");
  assert.deepEqual(first.v.get(), []);
  assert.equal(first.v.startSessionLoop(), 1);
  assert.equal(first.v.startSessionLoop(), 1, "same page");
  assert.deepEqual(first.events, [["loop", 1]], "event only when the loop starts");
  assert.equal(first.L.getItem("logan3d.loop"), null);
  assert.equal(first.S.getItem("logan3d.session"), null);
  // reload or revisit: same storages, still loop 1
  const again = createVisited(createStore({ local: first.L, session: first.S }), new EventTarget());
  assert.equal(again.startSessionLoop(), 1);
  assert.equal(again.loop(), 1);
});

test("resetVisited clears the list", () => {
  const { v } = setup();
  v.mark("build-1");
  v.reset();
  assert.deepEqual(v.get(), []);
});
