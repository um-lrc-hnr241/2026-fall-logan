// P3-02: window.__logan is frozen and exposePerf rebuilds it, yet a module that loads after first-frame must be reachable
// through __logan.ext(name). The registry lives in a closure (app.hooks), so neither the freeze nor the copy matters.
import test from "node:test";
import assert from "node:assert/strict";
import { installHooks, createHookRegistry } from "../../js/hooks.js";
import { exposePerf } from "../../js/perf/tiers.js";

const flagsObs = { obs: true, test: false, biome: true, crowd: true };
const makeApp = () => ({ mode: { current: "WALK" }, store: { visited: () => [] }, controls: { pose: () => ({}) }, three: { camera: {}, renderer: {} } });

test("registry: register, get, has, names, unregister (only the registered fn), bad arguments throw", () => {
  const r = createHookRegistry();
  const f = () => 1, g = () => 2;
  const off = r.register("a", f);
  assert.equal(r.get("a"), f); assert.deepEqual(r.names(), ["a"]);
  r.register("a", g);
  off();
  assert.equal(r.get("a"), g, "an old unregister does not remove the newer fn");
  assert.equal(r.get("zzz"), null);
  assert.throws(() => r.register("", f), TypeError);
  assert.throws(() => r.register("x", 5), TypeError);
});

test("installHooks puts app.hooks on the app even without ?obs=1; no window.__logan then", () => {
  const app = makeApp(), win = {};
  installHooks(app, { obs: false, test: false, biome: true, crowd: true }, win);
  assert.equal(typeof app.hooks.register, "function");
  assert.equal(win.__logan, undefined);
});

test("a module registered after first frame is reachable through __logan.ext() after the freeze", () => {
  const app = makeApp(), win = {};
  const api = installHooks(app, flagsObs, win);
  api.setReady();
  assert.ok(Object.isFrozen(win.__logan));
  assert.equal(win.__logan.ext("train"), null, "nothing yet");
  const train = () => "choo";
  app.hooks.register("train", train); // the lazy module, after first-frame
  assert.equal(win.__logan.ext("train"), train);
  assert.equal(win.__logan.ext("train")(), "choo");
  assert.throws(() => { "use strict"; win.__logan.train = 1; }, TypeError, "still frozen");
});

test("it also works after exposePerf rebuilt __logan, for modules registered before and after the rebuild", () => {
  const app = makeApp(), win = {};
  installHooks(app, flagsObs, win);
  const before = () => "before", after = () => "after";
  app.hooks.register("before", before);
  const first = win.__logan;
  exposePerf(win, { tier: "high", avgMs: 5, state: () => ({ tier: "high" }) });
  assert.notEqual(win.__logan, first, "exposePerf replaced the object");
  assert.ok(Object.isFrozen(win.__logan));
  assert.equal(win.__logan.ext("before"), before);
  app.hooks.register("after", after);
  assert.equal(win.__logan.ext("after"), after);
  assert.equal(first.ext("after"), after, "the old object resolves at call time too");
  app.hooks.register("after", () => "newer");
  assert.equal(win.__logan.ext("after")(), "newer", "re-registering replaces");
});

test("state() carries promptKind, talk and ride summaries from registered hooks (null until registered)", () => {
  const app = makeApp(), win = {};
  app.interact = { state: () => ({ prompt: "x", readerOpen: false, visited: [], loop: 1, door: null }), promptKind: () => "place" };
  installHooks(app, flagsObs, win);
  let s = win.__logan.state();
  assert.equal(s.promptKind, "place"); assert.equal(s.talk, null); assert.equal(s.ride, null);
  app.hooks.register("talk.state", () => ({ open: true, id: "dolores" }));
  app.hooks.register("ride.state", () => ({ leg: 2 }));
  s = win.__logan.state();
  assert.deepEqual(s.talk, { open: true, id: "dolores" });
  assert.deepEqual(s.ride, { leg: 2 });
  for (const k of ["mode", "test", "prompt", "readerOpen", "visited", "loop", "tier", "door"]) assert.ok(k in s, k);
});
