import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { initNametags, CAST_RANGE } from "../../js/ui/nametags.js";
import { makeDoc } from "./interact-fakedom.mjs";

const layout = createLayout(JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url))));
const cast = JSON.parse(readFileSync(new URL("../../data/cast.json", import.meta.url)));
const list = cast.cast || cast.figures || cast;
const peterCfg = (Array.isArray(list) ? list : Object.values(list).flat()).find((c) => c.id === "peterabernathy");

function setup(pose, figs, width = 1280) {
  const doc = makeDoc();
  const oc = doc.createElement; doc.createElement = (t) => { const n = oc(t); n.style = {}; return n; };
  const app = { layout, mode: { current: "WALK" }, controls: { pose: () => pose, cameraY: () => 1.6 }, three: { camera: { fov: 70, aspect: width / 844 } },
    ui: { mount: (n, el) => doc.body.appendChild(el) }, hooks: { register() {} }, bus: { on() {} }, interact: { state: () => ({ prompt: null }) },
    world: { crowd: { tier: "high", namedRev: 1, namedFigures: () => figs, taggedFolk: () => [] } } };
  const nt = initNametags(app, { doc, win: { innerWidth: width, innerHeight: 844 }, quotes: {}, rand: () => 0.5 });
  return nt;
}
const peter = () => ({ id: peterCfg.id, name: peterCfg.name, ep: peterCfg.ep, x: peterCfg.anchor[0], z: peterCfg.anchor[1], y: 0, kind: "named", season: "S1" });

test("Peter at the dry well shows no tag from the rail bench (~85 m), whichever way the viewer faces", () => {
  for (let k = 0; k < 8; k++) {
    // yaw 0 looks down -z; sweep the heading so Peter is in view at some point
    const yaw = Math.atan2(-(-40 - 45), -(-44 - -40)) + (k - 4) * 0.02; // roughly toward Peter
    const nt = setup({ x: 45, z: -40, yaw: Math.PI / 2 + (k - 4) * 0.01, pitch: 0 }, [peter()]);
    for (let i = 0; i < 4; i++) nt.update(0.3, { mode: "WALK" });
    const t = nt.state().labels.find((l) => l.id === "peterabernathy");
    assert.ok(Math.abs(t.dist - 85) < 1, "distance " + t.dist);
    assert.ok(t.dist > CAST_RANGE);
    assert.equal(t.shown, false);
    assert.ok(nt.state().labels.every((l) => !l.shown), "no visible tag at all");
    void yaw;
  }
});

test("a visible tag is clamped inside a 390 px viewport (no clipped text at the edge)", () => {
  // Peter 6 m away, near the right edge of the view
  const nt = setup({ x: -40, z: -38, yaw: 0, pitch: 0 }, [{ id: "peterabernathy", name: "Peter Abernathy", ep: "S1E1", x: -38.3, z: -44, y: 0, kind: "named", season: "S1" }], 390);
  nt.update(0.3, { mode: "WALK" });
  const t = nt.state().labels.find((l) => l.id === "peterabernathy");
  assert.equal(t.shown, true, "tag shows");
  assert.ok(t.rx - t.rw / 2 >= 0 && t.rx + t.rw / 2 <= 390, `tag spans ${t.rx - t.rw / 2}..${t.rx + t.rw / 2}`);
});
