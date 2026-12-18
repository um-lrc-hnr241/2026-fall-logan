// R6: door trigger. Real town.json layout; poses are driven by hand (no collision) so the worst frames are exact.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { buildPlaces } from "../../js/interact/places.js";
import {
  createThreshold, segmentTouchesZone, endPointInZone, faceCoords, DOOR_COOLDOWN, DOOR_DEPTH, DOOR_HALF_W,
} from "../../js/interact/threshold.js";
import { comingTown } from "./coming-fixture.mjs";
import { WALK_SPEED, RUN_SPEED } from "../../js/controls/controller.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const layout = createLayout(town);
const places = buildPlaces(layout);
const buildings = places.filter((p) => p.kind === "building");
const comingBuildings = buildPlaces(createLayout(comingTown(town))).filter((p) => p.kind === "building");
const ACTIVE = { active: true, walking: false, walkId: null };

const normal = (p) => ({ x: Math.sin(p.rot), z: Math.cos(p.rot) });
/** Point at face coords (u, v) of a place. */
function at(p, u, v) {
  const n = normal(p);
  const fx = p.x + n.x * p.d / 2, fz = p.z + n.z * p.d / 2;
  return { x: fx + n.x * v + n.z * u, z: fz + n.z * v - n.x * u };
}
/** Walk inward from v0 at `speed` with frame time dt, offset u, until v < vEnd. Returns what fired. */
function walkIn(th, p, { speed, dt, u = 0, v0 = 2.5, vEnd = -1.5 }) {
  const fired = [], toasts = [];
  let v = v0;
  th.update(at(p, u, v), dt, ACTIVE); // seed the sample
  th.sync(at(p, u, v));
  let t = 0;
  while (v > vEnd && t < 5) {
    v -= speed * dt; t += dt;
    const r = th.update(at(p, u, v), dt, ACTIVE);
    if (r.fire) fired.push({ id: r.fire, t });
    if (r.toast) toasts.push({ id: r.toast, t });
  }
  return { fired, toasts };
}

test("geometry: face coords of the approach point are (0, 2.5) for every building", () => {
  for (const p of buildings) {
    const c = faceCoords(p, p.approach.x, p.approach.z);
    assert.ok(Math.abs(c.u) < 1e-9 && Math.abs(c.v - 2.5) < 1e-9, `${p.id} ${JSON.stringify(c)}`);
  }
  assert.equal(buildings.length, 10);
});

test("1. walking inward at WALK_SPEED at 60 fps fires exactly once with the right id within 1 s (toast for coming)", () => {
  const comingPlaces = buildPlaces(createLayout(comingTown(town)));
  for (const p of comingBuildings) {
    const th = createThreshold(comingPlaces);
    const r = walkIn(th, p, { speed: WALK_SPEED, dt: 1 / 60 });
    if (p.status === "coming") {
      assert.deepEqual(r.fired, [], p.id);
      assert.equal(r.toasts.length, 1, p.id);
      assert.equal(r.toasts[0].id, p.id);
    } else {
      assert.equal(r.fired.length, 1, p.id);
      assert.equal(r.fired[0].id, p.id);
      assert.ok(r.fired[0].t < 1, p.id);
      assert.equal(r.toasts.length, 0);
    }
  }
  assert.ok(comingBuildings.some((p) => p.status === "coming"));
  assert.ok(!buildings.some((p) => p.status === "coming"), "the real data has no coming building");
});

test("2. RUN_SPEED and the worst frame (dt 0.1, 1.3 m per frame) still fire: the segment is tested, not the end point", () => {
  for (const p of buildings) {
    for (const [speed, dt] of [[RUN_SPEED, 1 / 60], [RUN_SPEED, 0.1], [WALK_SPEED, 0.1], [20, 0.1]]) {
      for (const u of [0, 0.9, -0.9]) {
        for (const v0 of [2.5, 2.3, 2.0]) {
          const th = createThreshold(places);
          const r = walkIn(th, p, { speed, dt, u, v0 });
          const n = r.fired.length + r.toasts.length;
          assert.equal(n, 1, `${p.id} speed ${speed} dt ${dt} u ${u} v0 ${v0}`);
        }
      }
    }
  }
});

test("8. committed negative: an end-point-only zone test MISSES the 0.1 s case (so the segment test cannot be removed quietly)", () => {
  let missed = 0;
  for (const p of buildings) {
    const th = createThreshold(places, { zoneTest: endPointInZone });
    const r = walkIn(th, p, { speed: RUN_SPEED, dt: 0.1, u: 0, v0: 2.5 }); // v: 2.5 -> 1.2 -> -0.1: no end point in [0, 1.1]
    if (r.fired.length + r.toasts.length === 0) missed++;
    // sanity: the same stub is fine at 60 fps, so the test is about the frame size only
    const th2 = createThreshold(places, { zoneTest: endPointInZone });
    const r2 = walkIn(th2, p, { speed: WALK_SPEED, dt: 1 / 60 });
    assert.equal(r2.fired.length + r2.toasts.length, 1, p.id);
  }
  assert.equal(missed, buildings.length, "end-point-only stub must fail every building at 0.1 s");
  // and the real zone test sees the same segment
  assert.equal(segmentTouchesZone({ u: 0, v: 1.2 }, { u: 0, v: -0.1 }), true);
  assert.equal(endPointInZone({ u: 0, v: 1.2 }, { u: 0, v: -0.1 }), false);
});

test("segmentTouchesZone: corners, parallel, misses", () => {
  assert.equal(segmentTouchesZone({ u: -3, v: 0.5 }, { u: 3, v: 0.5 }), true); // crosses the strip
  assert.equal(segmentTouchesZone({ u: -3, v: 1.5 }, { u: 3, v: 1.5 }), false); // passes in front of it
  assert.equal(segmentTouchesZone({ u: 2, v: 3 }, { u: 2, v: -1 }), false); // beside the door
  assert.equal(segmentTouchesZone({ u: DOOR_HALF_W, v: DOOR_DEPTH + 1 }, { u: DOOR_HALF_W, v: 0 }), true); // grazes the edge
});

test("3. backing out, walking parallel at v 0.7, standing still and teleporting in never fire", () => {
  const p = buildings.find((b) => b.id === "build-1");
  // backing out: start inside the zone (via sync = standing there), walk outward
  let th = createThreshold(places);
  th.sync(at(p, 0, 0.7));
  let fired = 0;
  for (let i = 1; i <= 60; i++) { const r = th.update(at(p, 0, 0.7 + i * 0.1), 1 / 60, ACTIVE); if (r.fire || r.toast) fired++; }
  assert.equal(fired, 0);
  // parallel to the face at v = 0.7, across the whole door strip and beyond
  th = createThreshold(places);
  th.sync(at(p, -4, 0.7));
  for (let i = 0; i < 200; i++) { const r = th.update(at(p, -4 + i * 0.05, 0.7), 1 / 60, ACTIVE); assert.equal(r.fire || r.toast, null); }
  // standing still inside
  th = createThreshold(places);
  th.sync(at(p, 0, 0.7));
  for (let i = 0; i < 120; i++) { const r = th.update(at(p, 0, 0.7), 1 / 60, ACTIVE); assert.equal(r.fire || r.toast, null); }
  // teleport into the zone moving inward (jump > 2.5 m), then keep still
  th = createThreshold(places);
  th.update(at(p, 0, 6), 1 / 60, ACTIVE);
  assert.deepEqual(th.update(at(p, 0, 0.8), 1 / 60, ACTIVE), { fire: null, toast: null });
  for (let i = 0; i < 30; i++) assert.equal(th.update(at(p, 0, 0.8), 1 / 60, ACTIVE).fire, null);
  // spawning inside a zone and then walking further in does not fire either (disarmed until it leaves the band)
  th = createThreshold(places);
  th.sync(at(p, 0, 1.0));
  let n = 0; let v = 1.0;
  for (let i = 0; i < 20; i++) { v -= 0.1; const r = th.update(at(p, 0, v), 1 / 60, ACTIVE); if (r.fire) n++; }
  assert.equal(n, 0);
});

test("4. hosts and the gate never fire", () => {
  const th = createThreshold(places);
  for (const p of places.filter((q) => q.kind !== "building")) {
    // walk straight through the middle of the place's footprint, toward it from every side
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const dx = Math.sin(a), dz = Math.cos(a);
      th.sync({ x: p.x + dx * 8, z: p.z + dz * 8 });
      for (let i = 1; i <= 160; i++) {
        const r = th.update({ x: p.x + dx * (8 - i * 0.1), z: p.z + dz * (8 - i * 0.1) }, 1 / 60 * 1.7, ACTIVE);
        const id = r.fire || r.toast; // a walk across the street may legitimately cross a neighbouring building's door
        assert.ok(!id || layout.place(id).kind === "building", p.id + " fired " + id);
        if (id) th.sync({ x: p.x + dx * 8, z: p.z + dz * 8 });
      }
    }
  }
  assert.equal(createThreshold(places).zone("host-aaron"), null);
  assert.equal(createThreshold(places).zone("gate"), null);
});

test("5. cooldown and re-arm: no re-fire for 1.5 s after the close, leaving the band re-arms, fires again once", () => {
  const p = buildings.find((b) => b.id === "build-2");
  const th = createThreshold(places);
  const r = walkIn(th, p, { speed: WALK_SPEED, dt: 1 / 60, vEnd: 0.5 });
  assert.equal(r.fired.length, 1);
  th.opened(p.id);
  // reader open: update with active false only syncs
  th.update(at(p, 0, 0.5), 1 / 60, { active: false });
  th.modeEnter({ mode: "READER", prev: "WALK" });
  const back = th.modeEnter({ mode: "WALK", prev: "READER" });
  assert.ok(back);
  assert.equal(th.cooldown(), DOOR_COOLDOWN);
  // pretend the player stayed in the band anyway (e.g. pose not applied): walking in does nothing during the cooldown
  th.sync(at(p, 0, 0.9));
  let v = 0.9, extra = 0;
  for (let i = 0; i < 80; i++) { v = 0.9 + (i % 2 ? 0.05 : -0.05); const rr = th.update(at(p, 0, v), 1 / 60, ACTIVE); if (rr.fire) extra++; }
  assert.equal(extra, 0);
  // leave to v > 1.4 + hysteresis, wait out the cooldown, come back
  for (let i = 0; i < 120; i++) th.update(at(p, 0, 2.5), 1 / 60, ACTIVE);
  assert.equal(th.cooldown(), 0);
  const again = walkIn(th, p, { speed: WALK_SPEED, dt: 1 / 60, vEnd: 0.5 });
  assert.equal(again.fired.length, 1);
});

test("cooldown blocks a second door within 1.5 s of a fire", () => {
  const a = buildings.find((b) => b.id === "build-1"), b = buildings.find((q) => q.id === "build-2");
  const th = createThreshold(places);
  assert.equal(walkIn(th, a, { speed: WALK_SPEED, dt: 1 / 60, vEnd: 0.5 }).fired.length, 1);
  th.sync(at(b, 0, 2.5));
  let v = 2.5, fires = 0;
  for (let i = 0; i < 40; i++) { v -= WALK_SPEED / 60; if (th.update(at(b, 0, v), 1 / 60, ACTIVE).fire) fires++; }
  assert.equal(fires, 0);
});

test("6. push-back: WALK -> READER -> WALK via the door puts the player at the approach facing the street, no re-fire", () => {
  const p = buildings.find((b) => b.id === "build-4");
  const th = createThreshold(places);
  const r = walkIn(th, p, { speed: WALK_SPEED, dt: 1 / 60, vEnd: 0.5 });
  assert.equal(r.fired[0].id, p.id);
  th.opened(p.id);
  assert.equal(th.modeEnter({ mode: "READER", prev: "WALK" }), null);
  const back = th.modeEnter({ mode: "WALK", prev: "READER" });
  const a = layout.approach(p.id);
  assert.deepEqual(back, { x: a.x, z: a.z, yaw: a.yaw + Math.PI, pitch: 0 });
  assert.equal(Math.abs(layout.place(p.id).rot - a.yaw) < 1e-12, true); // yaw rot + pi per the plan
  for (let i = 0; i < 120; i++) assert.equal(th.update(back, 1 / 60, ACTIVE).fire, null); // 2 s, nothing held
  // no opened() call (the places layer calls it for every route on place:open): nothing to push back
  assert.equal(th.modeEnter({ mode: "READER", prev: "WALK" }), null);
  assert.equal(th.modeEnter({ mode: "WALK", prev: "READER" }), null);
  // a map "Read it" reader that returns to MAP gets the same push-back, and it is spent once
  th.opened(p.id);
  assert.deepEqual(th.modeEnter({ mode: "MAP", prev: "READER" }), { x: a.x, z: a.z, yaw: a.yaw + Math.PI, pitch: 0 });
  assert.equal(th.modeEnter({ mode: "WALK", prev: "READER" }), null);
  // a mode that is neither WALK nor MAP clears the pending push-back
  th.opened(p.id);
  assert.equal(th.modeEnter({ mode: "LANDING", prev: "READER" }), null);
  assert.equal(th.modeEnter({ mode: "WALK", prev: "READER" }), null);
});

test("7. a click-walk in progress suppresses firing except for its own target; non-WALK never fires", () => {
  const p = buildings.find((b) => b.id === "build-5");
  let th = createThreshold(places);
  th.sync(at(p, 0, 2.5));
  let v = 2.5, fires = 0;
  const walking = { active: true, walking: true, walkId: null };
  for (let i = 0; i < 40; i++) { v -= 0.1; if (th.update(at(p, 0, v), 1 / 60, walking).fire) fires++; }
  assert.equal(fires, 0, "ground walk");
  th = createThreshold(places);
  th.sync(at(p, 0, 2.5));
  v = 2.5;
  for (let i = 0; i < 40; i++) { v -= 0.1; if (th.update(at(p, 0, v), 1 / 60, { active: true, walking: true, walkId: "build-6" }).fire) fires++; }
  assert.equal(fires, 0, "walk to another place");
  th = createThreshold(places);
  th.sync(at(p, 0, 2.5));
  v = 2.5;
  for (let i = 0; i < 40; i++) { v -= 0.1; if (th.update(at(p, 0, v), 1 / 60, { active: true, walking: true, walkId: p.id }).fire) fires++; }
  assert.equal(fires, 1, "walk to this building");
  th = createThreshold(places);
  th.sync(at(p, 0, 2.5));
  v = 2.5;
  let f2 = 0;
  for (let i = 0; i < 40; i++) { v -= 0.1; if (th.update(at(p, 0, v), 1 / 60, { active: false }).fire) f2++; }
  assert.equal(f2, 0, "reader/map/fly");
});

test("a street run past every door at x = -6 and x = +6 at RUN_SPEED never fires", () => {
  for (const x of [-6, 6, -3, 3]) {
    const th = createThreshold(places);
    th.sync({ x, z: 90 });
    for (let z = 90; z > -45; z -= RUN_SPEED * 0.1) {
      const r = th.update({ x, z }, 0.1, ACTIVE);
      assert.equal(r.fire || r.toast, null, `x ${x} z ${z}`);
    }
  }
  assert.ok(DOOR_DEPTH + 2 < 6); // the street lane is clear of the zone (face at |x| 9 -> v = 3 at x = 6)
});

test("egg-return: a reader opened from dialogue closes where the player stood; door/E routes still push back to the approach", () => {
  const p = buildings.find((b) => b.id === "build-1");
  const stood = { x: 3.5, z: 40, yaw: 1.2, pitch: 0 };
  let th = createThreshold(places);
  th.opened(p.id, { via: "dialogue", pose: stood });
  const back = th.modeEnter({ mode: "WALK", prev: "READER" });
  assert.deepEqual(back, stood);
  assert.equal(th.state().pending, null);
  for (const via of ["door", null, undefined]) {
    th = createThreshold(places);
    th.opened(p.id, { via, pose: stood });
    const r = th.modeEnter({ mode: "WALK", prev: "READER" });
    assert.ok(Math.abs(r.x - p.approach.x) < 1e-9 && Math.abs(r.z - p.approach.z) < 1e-9, "push-back to approach for via " + via);
  }
});
