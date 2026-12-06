// initLocations: a win without setInterval must not throw; the controls retry stops after a cap.
import test from "node:test";
import assert from "node:assert/strict";
import { initLocations } from "../../js/ui/locations.js";

const el = () => {
  const o = { style: {}, dataset: {}, children: [], classList: { add() {}, remove() {} }, hidden: false, value: "" };
  return new Proxy(o, { get: (t, k) => (k in t ? t[k] : typeof k === "symbol" ? undefined : () => el()), set: (t, k, v) => ((t[k] = v), true) });
};
const fakeDoc = () => ({ createElement: () => el(), head: el(), body: el(), addEventListener() {}, removeEventListener() {}, getElementById: () => null });
const app = () => ({ bus: { emit() {}, on() {} }, mode: { current: "WORLD" } });

test("win without setInterval: no throw", () => {
  const errs = [], orig = console.error;
  console.error = (...a) => errs.push(a.join(" "));
  try { assert.doesNotThrow(() => initLocations(app(), { win: {}, doc: fakeDoc() })); } finally { console.error = orig; }
  assert.equal(errs.length, 0);
});

test("retry interval is cleared after the cap when controls never appear", () => {
  let fn = null, cleared = 0, calls = 0;
  const win = { setInterval: (f) => { fn = f; return 7; }, clearInterval: (t) => { if (t === 7) cleared++; } };
  initLocations(app(), { win, doc: fakeDoc() });
  assert.ok(fn, "interval started");
  while (!cleared && calls < 1000) { calls++; fn(); }
  assert.equal(cleared, 1);
  assert.ok(calls <= 200, "stops within 200 ticks, got " + calls);
});
