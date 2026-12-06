// WP13 perf tiers (plan 07): start-tier pick, pixel ratio, tier fan-out and the frame-time probe (logic level;
// t35_perf.py checks the same in the browser).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pickTier, pixelRatio, applyTier, createProbe, exposePerf, PROBE, lower } from "../../js/perf/tiers.js";

const feedN = (p, ms, n) => { for (let i = 0; i < n; i++) p.feed(ms); return p; };

test("pickTier: ?tier= wins and pins; then ?quality= / stored quality; else the gate's GPU guess (auto)", () => {
  assert.deepEqual(pickTier("?tier=low", { startTier: "high" }), { tier: "low", pinned: true });
  assert.deepEqual(pickTier("?tier=medium&quality=low", {}), { tier: "medium", pinned: true });
  assert.deepEqual(pickTier("?quality=low", { startTier: "high" }), { tier: "low", pinned: true });
  assert.deepEqual(pickTier("", { startTier: "high" }, "medium"), { tier: "medium", pinned: true });
  assert.deepEqual(pickTier("", { startTier: "medium" }, "auto"), { tier: "medium", pinned: false });
  assert.deepEqual(pickTier("?tier=ultra", {}), { tier: "high", pinned: false });
  assert.deepEqual(pickTier("", undefined), { tier: "high", pinned: false });
});

test("pixel ratio per tier: High min(dpr, 1.5), Medium 1, Low 0.75; lower() never goes below low", () => {
  assert.equal(pixelRatio("high", 2), 1.5);
  assert.equal(pixelRatio("high", 1), 1);
  assert.equal(pixelRatio("medium", 2), 1);
  assert.equal(pixelRatio("low", 2), 0.75);
  assert.deepEqual(["high", "medium", "low"].map(lower), ["medium", "low", "low"]);
});

test("applyTier: pixel ratio, ONE world.setTier call (the fan-out point) and a perf:tier bus event", () => {
  const calls = [];
  const app = {
    three: { renderer: { setPixelRatio: (r) => calls.push(["pr", r]) } },
    world: { setTier: (t) => calls.push(["world", t]) },
    bus: { emit: (n, d) => calls.push([n, d.tier]) },
  };
  applyTier(app, "low", 2);
  assert.deepEqual(calls, [["pr", 0.75], ["world", "low"], ["perf:tier", "low"]]);
});

test("start probe: first 30 frames ignored, then median of 90 > 22 ms drops exactly one tier", () => {
  const drops = [];
  const p = createProbe({ tier: "high", onDrop: (t, prev) => drops.push([prev, t]) });
  feedN(p, 500, PROBE.skip); // shader-compile frames do not count
  feedN(p, 40, PROBE.startN - 1);
  assert.deepEqual(drops, []);
  p.feed(40);
  assert.deepEqual(drops, [["high", "medium"]]);
  assert.equal(p.tier, "medium");
});

test("hysteresis: one slow stretch costs one tier per fresh 3 s window, at most 2 drops, never raises", () => {
  const drops = [];
  const p = createProbe({ tier: "high", onDrop: (t) => drops.push(t) });
  feedN(p, 40, PROBE.skip + PROBE.startN);
  assert.deepEqual(drops, ["medium"]);
  feedN(p, 40, 74); // 2,960 ms: window not full yet, no second drop
  assert.deepEqual(drops, ["medium"]);
  p.feed(40);
  assert.deepEqual(drops, ["medium", "low"]);
  feedN(p, 40, 1000);
  assert.deepEqual(drops, ["medium", "low"]);
  feedN(p, 5, 3000); // fast again: never raises
  assert.equal(p.tier, "low");
});

test("fast frames never drop; a run window must beat 28 ms (22-28 ms only matters at the start check)", () => {
  const drops = [];
  const p = createProbe({ tier: "high", onDrop: (t) => drops.push(t) });
  feedN(p, 16, 200);
  feedN(p, 25, 1000);
  assert.deepEqual(drops, []);
  assert.ok(Math.abs(p.avgMs - 25) < 0.5, `avg ${p.avgMs}`);
  assert.equal(p.state().avgMs, +p.avgMs.toFixed(2));
});

test("pinned tier (?tier= / quality) never drops; Low > 50 ms for 5 s sets slow once", () => {
  const drops = [];
  const pinned = createProbe({ tier: "high", pinned: true, onDrop: (t) => drops.push(t) });
  feedN(pinned, 60, 1000);
  assert.deepEqual(drops, []);
  assert.equal(pinned.tier, "high");
  let slow = 0;
  const low = createProbe({ tier: "low", onSlow: () => slow++ });
  feedN(low, 60, PROBE.skip + PROBE.startN + 49); // start window (5.4 s) + under 3 s
  assert.equal(slow, 1);
  feedN(low, 60, 500);
  assert.equal(slow, 1);
  assert.equal(low.state().slow, true);
});

test("main.js wires it: start tier from pickTier before the world builds, MSAA off on Low, probe only outside ?test=1", () => {
  const src = readFileSync(new URL("../../js/main.js", import.meta.url), "utf8");
  assert.match(src, /from "\.\/perf\/tiers\.js"/);
  assert.ok(src.indexOf("caps.startTier = pick.tier") < src.indexOf("await initApp(app)"), "start tier is set before initApp");
  assert.match(src, /antialias: pick\.tier !== "low"/);
  assert.match(src, /!flags\.test && [^\n]*probe\.feed\(ms\)/);
  const light = readFileSync(new URL("../../js/style/lighting.js", import.meta.url), "utf8"); // K10: fog far unchanged
  for (const l of ["low: { shadow: 0, far: 140, points: 0 }", "medium: { shadow: 1024, far: 220, points: 2 }", "high: { shadow: 2048, far: 320, points: 2 }"]) assert.ok(light.includes(l), l);
});

test("exposePerf: window.__perf, __logan.perf(), live tier in state(), and __logan getters (ready, mode) still live", () => {
  let ready = false, tier = "high";
  const base = Object.freeze({ get ready() { return ready; }, state: () => ({ mode: "WALK", tier: "high" }), step() {} });
  const win = { __logan: base };
  const perf = { get tier() { return tier; }, avgMs: 17, state: () => ({ tier, drops: 0 }) };
  exposePerf(win, perf);
  assert.equal(win.__perf, perf);
  tier = "low"; ready = true;
  assert.equal(win.__logan.ready, true);
  assert.deepEqual(win.__logan.state(), { mode: "WALK", tier: "low", avgMs: 17 });
  assert.deepEqual(win.__logan.perf(), { tier: "low", drops: 0 });
  assert.equal(typeof win.__logan.step, "function");
  assert.ok(Object.isFrozen(win.__logan));
});
