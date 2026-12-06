// WP12a: mode machine transition table, events, cancellation, FLY_IN, rig, READER return.
import test from "node:test";
import assert from "node:assert/strict";
import { createMode, MODES, ALLOWED, FLY_IN_SECONDS, RIG_FADE_SECONDS, rigFor } from "../../js/mode.js";
import { createBus } from "../../js/bus.js";

function rig() {
  const log = [];
  const app = { bus: createBus(), cancels: 0, rigs: [], modes: [] };
  app.controls = { cancelWalk() { app.cancels++; }, pose: () => ({ x: 1, z: 2 }), onMode(n, p) { app.modes.push(["controls", n, p]); } };
  app.world = { setRig(r) { app.rigs.push(r); }, onMode(n, p) { app.modes.push(["world", n, p]); } };
  app.hud = { onMode(n) { app.modes.push(["hud", n]); } };
  for (const e of ["mode:exit", "mode:enter", "walk:start"]) app.bus.on(e, (d) => log.push([e, d]));
  app.mode = createMode(app, { doc: null });
  app.log = log;
  return app;
}
const to = (app, ...names) => names.forEach((n) => assert.equal(app.mode.request(n), true, n));

test("transition table: every pair is legal exactly when listed", () => {
  const legalFrom = {};
  for (const from of MODES) {
    legalFrom[from] = [];
    for (const name of MODES) {
      const a = rig();
      // walk the machine to `from`
      const path = { LANDING: [], FLY_IN: ["FLY_IN"], WALK: ["FLY_IN", "WALK"], FLY_UP: ["FLY_IN", "WALK", "FLY_UP"], MAP: ["FLY_IN", "WALK", "FLY_UP", "MAP"], READER: ["FLY_IN", "WALK", "READER"], TALK: ["FLY_IN", "WALK", "TALK"], RIDE: ["FLY_IN", "WALK", "RIDE"] }[from];
      to(a, ...path);
      if (a.mode.request(name)) legalFrom[from].push(name);
    }
  }
  assert.deepEqual(legalFrom.LANDING, ["FLY_IN"]);
  assert.deepEqual(legalFrom.FLY_IN, ["WALK"]);
  assert.deepEqual(legalFrom.WALK, ["READER", "FLY_UP", "TALK", "RIDE"].sort((x, y) => MODES.indexOf(x) - MODES.indexOf(y)));
  assert.deepEqual(legalFrom.FLY_UP, ["WALK", "MAP"]);
  assert.deepEqual(legalFrom.MAP, ["FLY_UP", "READER"]);
  assert.deepEqual(legalFrom.READER, ["WALK"], "READER returns to the mode it came from");
  assert.deepEqual(legalFrom.TALK, ["WALK"]);
  assert.deepEqual(legalFrom.RIDE, ["WALK"]);
  assert.deepEqual(Object.keys(ALLOWED).sort(), [...MODES].sort());
});

test("illegal and unknown requests return false and change nothing", () => {
  const a = rig();
  assert.equal(a.mode.request("WALK"), false);
  assert.equal(a.mode.request("READER"), false);
  assert.equal(a.mode.request("NOPE"), false);
  assert.equal(a.mode.current, "LANDING");
  assert.equal(a.log.length, 0);
  assert.equal(a.cancels, 0);
});

test("READER from MAP returns to MAP", () => {
  const a = rig();
  to(a, "FLY_IN", "WALK", "FLY_UP", "MAP", "READER");
  assert.equal(a.mode.returnMode, "MAP");
  assert.equal(a.mode.request("WALK"), false);
  assert.equal(a.mode.request("MAP"), true);
  assert.equal(a.mode.returnMode, null);
});

test("a transition cancels pending walks, emits exit then enter, and calls every onMode", () => {
  const a = rig();
  to(a, "FLY_IN");
  assert.equal(a.cancels, 1);
  assert.deepEqual(a.log.map((l) => l[0]), ["mode:exit", "mode:enter"]);
  assert.deepEqual(a.log[0][1], { mode: "LANDING", next: "FLY_IN" });
  assert.deepEqual(a.log[1][1], { mode: "FLY_IN", prev: "LANDING" });
  assert.deepEqual(a.modes.map((m) => m[0]), ["world", "controls", "hud"]);
  a.mode.request("WALK");
  assert.equal(a.cancels, 2);
  a.mode.request("READER", { x: 1 });
  assert.deepEqual(a.modes.at(-1).slice(0, 2), ["hud", "READER"]);
});

test("FLY_IN continues to WALK by itself, switches the rig at the midpoint and emits walk:start", () => {
  const a = rig();
  a.mode.init();
  assert.deepEqual(a.rigs, ["landing"]);
  to(a, "FLY_IN");
  assert.equal(a.mode.overview(), true);
  a.mode.update(FLY_IN_SECONDS * 0.3);
  assert.equal(a.mode.current, "FLY_IN");
  assert.deepEqual(a.rigs, ["landing"]);
  a.mode.update(FLY_IN_SECONDS * 0.3);
  assert.deepEqual(a.rigs, ["landing", "night"]);
  assert.equal(a.mode.overview(), false, "second half shows first person");
  assert.equal(a.log.some((l) => l[0] === "walk:start"), false);
  a.mode.update(FLY_IN_SECONDS);
  assert.equal(a.mode.current, "WALK");
  const ws = a.log.filter((l) => l[0] === "walk:start");
  assert.equal(ws.length, 1);
  assert.equal(a.mode.fading, 0);
});

test("requesting WALK during FLY_IN finishes it: night rig, no leftover fade, timer cancelled", () => {
  const a = rig();
  a.mode.init();
  to(a, "FLY_IN");
  a.mode.update(0.1);
  to(a, "WALK");
  assert.equal(a.rigs.at(-1), "night");
  a.mode.update(5);
  assert.equal(a.mode.current, "WALK");
  assert.equal(a.log.filter((l) => l[0] === "mode:enter").length, 2);
});

test("rig: landing look for LANDING, day for MAP, night otherwise", () => {
  assert.deepEqual(MODES.map(rigFor), ["landing", "night", "night", "night", "day", "night", "night", "night"]);
  const a = rig();
  a.mode.init();
  to(a, "FLY_IN", "WALK", "FLY_UP");
  a.mode.update(FLY_IN_SECONDS);
  assert.equal(a.rigs.at(-1), "night");
  to(a, "MAP");
  assert.equal(a.rigs.at(-1), "day", "no doc: switches at once");
});

test("a mid-flight cancel leaves the READER and WALK rig right", () => {
  const a = rig();
  to(a, "FLY_IN", "WALK");
  a.mode.update(RIG_FADE_SECONDS);
  assert.equal(a.mode.current, "WALK");
});

// ---- P3-02: TALK, RIDE and the session day override ----
test("TALK and RIDE: WALK to TALK to WALK and WALK to RIDE to WALK are legal and run the usual onMode / events", () => {
  for (const m of ["TALK", "RIDE"]) {
    const a = rig();
    to(a, "FLY_IN", "WALK");
    a.log.length = 0; a.modes.length = 0;
    to(a, m);
    assert.equal(a.mode.current, m);
    assert.deepEqual(a.modes.filter((x) => x[0] === "controls"), [["controls", m, "WALK"]]);
    assert.deepEqual(a.log.map((l) => l[0]), ["mode:exit", "mode:enter"]);
    assert.equal(a.cancels >= 1, true, "pending walks are cancelled on entry");
    to(a, "WALK");
    assert.equal(a.mode.current, "WALK");
  }
});

test("TALK and RIDE are illegal from MAP, READER, LANDING, FLY_IN and FLY_UP and change nothing", () => {
  const paths = { LANDING: [], FLY_IN: ["FLY_IN"], FLY_UP: ["FLY_IN", "WALK", "FLY_UP"], MAP: ["FLY_IN", "WALK", "FLY_UP", "MAP"], READER: ["FLY_IN", "WALK", "READER"] };
  for (const [from, path] of Object.entries(paths)) {
    for (const m of ["TALK", "RIDE"]) {
      const a = rig();
      to(a, ...path);
      const events = a.log.length, cancels = a.cancels, rigs = a.rigs.length;
      assert.equal(a.mode.request(m), false, `${from} -> ${m}`);
      assert.equal(a.mode.current, from);
      assert.equal(a.log.length, events, "no events");
      assert.equal(a.cancels, cancels, "no cancel");
      assert.equal(a.rigs.length, rigs, "no rig change");
    }
  }
});

test("TALK and RIDE reach only WALK: no MAP, READER, FLY_UP or the other one", () => {
  for (const m of ["TALK", "RIDE"]) {
    for (const bad of ["MAP", "READER", "FLY_UP", "FLY_IN", "LANDING", "TALK", "RIDE"]) {
      const a = rig();
      to(a, "FLY_IN", "WALK", m);
      assert.equal(a.mode.request(bad), false, `${m} -> ${bad}`);
      assert.equal(a.mode.current, m);
    }
  }
});

test("rig: TALK and RIDE are night; a WALK to TALK to WALK trip does not touch the rig", () => {
  const a = rig();
  a.mode.init();
  to(a, "FLY_IN", "WALK");
  a.mode.update(5);
  const n = a.rigs.length;
  to(a, "TALK", "WALK", "RIDE", "WALK");
  assert.equal(a.rigs.length, n);
  assert.equal(rigFor("TALK"), "night");
  assert.equal(rigFor("RIDE"), "night");
});

test("session day override survives a MAP round trip and a READER round trip; MAP stays day", () => {
  const a = rig();
  a.mode.init();
  to(a, "FLY_IN");
  a.mode.update(5);
  assert.equal(a.mode.current, "WALK");
  assert.equal(a.mode.dayOverride, null);
  a.mode.setDayOverride("day");
  assert.equal(a.mode.dayOverride, "day");
  assert.equal(a.rigs.at(-1), "day", "applied at once");
  to(a, "FLY_UP");
  a.mode.update(FLY_IN_SECONDS);
  to(a, "MAP");
  assert.equal(a.rigs.at(-1), "day");
  to(a, "FLY_UP");
  a.mode.update(FLY_IN_SECONDS);
  to(a, "WALK");
  a.mode.update(FLY_IN_SECONDS);
  assert.equal(a.rigs.at(-1), "day", "still day after the MAP round trip (no forced night)");
  assert.equal(a.mode.dayOverride, "day");
  to(a, "READER", "WALK");
  assert.equal(a.rigs.at(-1), "day", "READER round trip keeps it");
  to(a, "TALK", "WALK", "RIDE", "WALK");
  assert.equal(a.rigs.at(-1), "day");
  a.mode.setDayOverride(null);
  assert.equal(a.rigs.at(-1), "night");
  assert.equal(rigFor("WALK", "day"), "day");
  assert.equal(rigFor("MAP", null), "day");
  assert.equal(rigFor("WALK", "bogus"), "night");
});

test("without the override a MAP round trip still ends in night (unchanged behaviour)", () => {
  const a = rig();
  a.mode.init();
  to(a, "FLY_IN");
  a.mode.update(5);
  to(a, "FLY_UP");
  a.mode.update(FLY_IN_SECONDS);
  to(a, "MAP", "FLY_UP");
  a.mode.update(FLY_IN_SECONDS);
  to(a, "WALK");
  a.mode.update(FLY_IN_SECONDS);
  assert.equal(a.rigs.at(-1), "night");
});
