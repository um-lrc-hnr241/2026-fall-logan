// P3-03: pure parts of the Controls card (rows, mode rule) and the wiring with a fake input router and no DOM.
import test from "node:test";
import assert from "node:assert/strict";
import { HELP_ROWS, HELP_Z, SHOW_IN, shownIn, normRow, initHelp } from "../../js/ui/help.js";
import { Z } from "../../js/ui/layers.js";
import { GAME_KEYS } from "../../js/controls/input.js";

test("shown only in WALK and MAP", () => {
  for (const m of ["WALK", "MAP"]) assert.ok(shownIn(m), m);
  for (const m of ["LANDING", "FLY_IN", "FLY_UP", "READER", "TALK", "RIDE"]) assert.ok(!shownIn(m), m);
  assert.deepEqual([...SHOW_IN], ["WALK", "MAP"]);
});

test("every listed key code is a real binding: game keys or an on() handler key", () => {
  const rows = new Map(HELP_ROWS.map((r) => [r.id, r.keys]));
  for (const k of ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowLeft", "ArrowRight", "ShiftLeft", "Space"]) assert.ok(GAME_KEYS.has(k), k);
  assert.deepEqual(rows.get("walk"), ["W", "A", "S", "D"]);
  assert.deepEqual(rows.get("home"), ["G"]);
  assert.equal(new Set(HELP_ROWS.map((r) => r.id)).size, HELP_ROWS.length, "unique row ids");
  assert.ok(HELP_ROWS.every((r) => normRow(r)));
});

test("z sits above the name cards and below the ride HUD", () => { assert.ok(HELP_Z > Z.overhead && HELP_Z < Z.rideHud); });

test("normRow rejects bad rows and keeps good ones", () => {
  assert.equal(normRow(null), null);
  assert.equal(normRow({ id: "x", keys: [], action: "a" }), null);
  assert.deepEqual(normRow({ id: "x", keys: ["T"], action: "Talk" }), { id: "x", keys: ["T"], action: "Talk", note: "" });
});

test("without a DOM: addRow, hooks and the H handler are wired", () => {
  const regs = new Map(), handlers = new Map();
  const app = { mode: { current: "WALK" }, hooks: { register: (n, f) => regs.set(n, f) }, controls: { input: { on: (c, f) => handlers.set(c, f) } } };
  const h = initHelp(app, { doc: undefined, win: undefined });
  assert.ok(regs.has("help.state") && regs.has("help.addRow") && handlers.has("KeyH"));
  assert.equal(h.rows().length, HELP_ROWS.length);
  assert.ok(regs.get("help.addRow")({ id: "talk", keys: ["T"], action: "Talk" }));
  assert.equal(h.rows().length, HELP_ROWS.length + 1);
  handlers.get("KeyH")(); // no DOM: nothing to open, must not throw
  assert.equal(h.state().open, false);
});
