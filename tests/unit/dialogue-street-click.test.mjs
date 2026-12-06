// fix-cast-e: why T30/T45 broke after the cast landed. The Man in Black walks the street centre (x 0, z 60..16); a ground click
// aimed at his feet is a click ON a talkable (TALK by design), so e2e ground clicks must use a lane off his route. This pins
// the click rule, and that no cast figure stands on or walks across a door approach.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "../../vendor/three/three.module.js";
import { clickedFigure } from "../../js/dialogue/index.js";
import { createLayout } from "../../js/world/layout.js";

const root = path.resolve(import.meta.dirname, "../..");
const J = (p) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));
const cast = J("data/cast.json").figures;
const mib = cast.find((f) => f.id === "mib");

function view(px, pz) {
  const cam = new THREE.PerspectiveCamera(70, 1280 / 800, 0.1, 500);
  cam.position.set(px, 1.65, pz);
  cam.rotation.set(0, 0, 0); // yaw 0 looks -z
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 800 }) };
  return { three: { camera: cam, canvas } };
}
// screen point of a ground spot (x, z) as seen from (px, pz)
function ground(app, x, z) {
  const v = new THREE.Vector3(x, 0, z).project(app.three.camera);
  return { x: ((v.x + 1) / 2) * 1280, y: ((1 - v.y) / 2) * 800 };
}

test("a ground click at the Man in Black's feet is a click on him (T30/T45 aimed there)", () => {
  const app = view(0, 90);
  const list = [{ id: "mib", name: "Man in Black", x: mib.anchor[0], z: mib.anchor[1] }];
  const hit = clickedFigure(app, null, list, ground(app, 0, 60));
  assert.equal(hit && hit.id, "mib");
});

test("a ground click in the lane 3 m off his route is not", () => {
  const app = view(3, 90);
  const list = [{ id: "mib", name: "Man in Black", x: mib.anchor[0], z: mib.anchor[1] }];
  assert.equal(clickedFigure(app, null, list, ground(app, 3, 60)), null);
});

test("no cast anchor or route point is within 3.4 m of a door approach (a place and a person never tie there)", () => {
  const places = createLayout(J("data/town.json")).places().filter((p) => p.approach && !p.id.startsWith("host-"));
  for (const f of cast) {
    const pts = [f.anchor, ...(f.route || [])];
    for (const [x, z] of pts) for (const p of places) {
      assert.ok(Math.hypot(x - p.approach.x, z - p.approach.z) >= 3.4, `${f.id} (${x},${z}) vs ${p.id}`);
    }
  }
});
