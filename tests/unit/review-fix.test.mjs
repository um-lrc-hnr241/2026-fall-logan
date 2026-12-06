import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { initNametags, OPEN_CLASSES } from "../../js/ui/nametags.js";
import { clampPinList } from "../../js/map/region.js";
import { makeDoc } from "./interact-fakedom.mjs";

const layout = createLayout(JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url))));

const pin = (left, right) => ({ style: { marginLeft: "" }, getBoundingClientRect: () => ({ left, right, width: right - left }) });

test("clampPins: a phone-width margin is cleared when the layout is wider", () => {
  const p = pin(300, 380);
  clampPinList([p], 360, true);
  assert.notEqual(p.style.marginLeft, "", "clamped on a phone");
  clampPinList([p], 1280, false);
  assert.equal(p.style.marginLeft, "", "reset when no longer narrow");
});

test("clampPins: narrow pins are slid inside the screen edge", () => {
  const p = pin(300, 380);
  clampPinList([p], 360, true);
  assert.equal(p.style.marginLeft, "-24.0px");
});

test("nametags: line of sight is re-tested on the first frame after a panel closes", () => {
  const doc = makeDoc();
  const oc = doc.createElement; doc.createElement = (t) => { const n = oc(t); n.style = {}; return n; };
  const pose = { x: 0, z: 85.5, yaw: 0, pitch: 0 };
  const app = { layout, mode: { current: "WALK" }, controls: { pose: () => pose, cameraY: () => 1.6 }, three: { camera: { fov: 70, aspect: 1.6 } },
    ui: { mount: (n, el) => doc.body.appendChild(el) }, hooks: { register() {} }, bus: { on() {} }, interact: { state: () => ({ prompt: null }) } };
  const nt = initNametags(app, { doc, win: { innerWidth: 1280, innerHeight: 800 }, quotes: {}, rand: () => 0.5 });
  const open = new Set();
  doc.body.classList = { contains: (c) => open.has(c) };
  nt.update(0.3, { mode: "WALK" });
  open.add("card-open");
  Object.assign(pose, { x: -30, z: 70, yaw: -Math.PI / 2 }); // behind Build 1 from Kaylee
  nt.update(0.3, { mode: "WALK" });
  open.delete("card-open");
  nt.update(0.01, { mode: "WALK" });
  assert.equal(nt.state().labels.find((x) => x.id === "host-kaylee").occluded, true);
});

test("nametags: panel-open is no longer a (dead) open class", () => {
  assert.ok(!OPEN_CLASSES.includes("panel-open"));
});
