// js/perf/gate.js is a classic script: run it in a vm with a fake window (T11 routing, logic level).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = readFileSync(new URL("../../js/perf/gate.js", import.meta.url), "utf8");

function run({ search = "", ua = "Mozilla/5.0 (Macintosh)", gpu = "Apple M2", webgl2 = true, fine = true, w = 1440, h = 900, mem, saveData, store = {}, hasGl = true } = {}) {
  const replaced = [];
  const gl = hasGl ? {
    getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }),
    getParameter: () => gpu,
  } : null;
  const win = {
    location: { search, replace: (u) => replaced.push(u) },
    navigator: { userAgent: ua, deviceMemory: mem, connection: saveData ? { saveData: true } : undefined },
    document: { createElement: () => ({ getContext: (type, opts) => (type === "webgl2" && opts && opts.failIfMajorPerformanceCaveat ? (webgl2 ? gl : null) : gl) }) },
    matchMedia: (q) => ({ matches: q.includes("any-pointer") ? fine : false }),
    localStorage: { getItem: (k) => (k in store ? store[k] : null) },
    innerWidth: w, innerHeight: h,
  };
  vm.runInNewContext(src, { window: win, URLSearchParams });
  return { caps: win.LOGAN_CAPS, replaced };
}

test("desktop with real GPU stays on the 3D page", () => {
  const r = run();
  assert.deepEqual(r.replaced, []);
  assert.equal(r.caps.route, null);
  assert.equal(r.caps.startTier, "high");
});
test("phone (touch only, Mobi UA, small screen) routes to the archive", () => {
  const r = run({ ua: "Mozilla/5.0 (iPhone) Mobile", fine: false, w: 390, h: 844 });
  assert.deepEqual(r.replaced, ["archive/index.html?why=mobile"]);
});
test("no WebGL at all routes to the archive", () => {
  assert.deepEqual(run({ hasGl: false, webgl2: false }).replaced, ["archive/index.html?why=nowebgl"]);
});
test("software renderer (SwiftShader) routes unless force3d=1", () => {
  const sw = { gpu: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))", webgl2: true };
  assert.deepEqual(run(sw).replaced, ["archive/index.html?why=software"]);
  assert.deepEqual(run({ ...sw, search: "?force3d=1" }).replaced, []);
  assert.deepEqual(run({ ...sw, webgl2: false, search: "?force3d=1" }).replaced, []);
});
test("low memory and save-data route", () => {
  assert.deepEqual(run({ mem: 2 }).replaced, ["archive/index.html?why=lowmem"]);
  assert.deepEqual(run({ saveData: true }).replaced, ["archive/index.html?why=lowmem"]);
  assert.deepEqual(run({ mem: 8 }).replaced, []);
});
test("?archive=1 and stored mode=archive route; force3d beats both", () => {
  assert.deepEqual(run({ search: "?archive=1" }).replaced, ["archive/index.html?why=archive"]);
  assert.deepEqual(run({ store: { "logan3d.mode": "archive" } }).replaced, ["archive/index.html?why=archive"]);
  assert.deepEqual(run({ search: "?archive=1&force3d=1" }).replaced, []);
});
test("start tier: query/storage win, Intel UHD low, CrOS low, Mali medium", () => {
  assert.equal(run({ search: "?quality=medium" }).caps.startTier, "medium");
  assert.equal(run({ store: { "logan3d.quality": "low" } }).caps.startTier, "low");
  assert.equal(run({ gpu: "Intel(R) UHD Graphics 620" }).caps.startTier, "low");
  assert.equal(run({ ua: "Mozilla/5.0 (X11; CrOS x86_64)" }).caps.startTier, "low");
  assert.equal(run({ gpu: "Mali-G78" }).caps.startTier, "medium");
});
