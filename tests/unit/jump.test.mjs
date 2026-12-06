import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { createBus } from "../../js/bus.js";
import { createMode } from "../../js/mode.js";
import { createInput } from "../../js/controls/input.js";
import { initControls, WALK_SPEED, RUN_SPEED } from "../../js/controls/controller.js";
import { createJump, JUMP_HEIGHT, COYOTE, BUFFER, GRAVITY, JUMP_SPEED } from "../../js/controls/jump.js";
import { createThreshold, AIR_MAX } from "../../js/interact/threshold.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const key = (code, extra = {}) => ({ code, target: null, preventDefault() { this.prevented = true; }, ...extra });

function setup(env = {}) {
  const canvas = Object.assign(new EventTarget(), { style: {} });
  const app = { layout: createLayout(town), bus: createBus(), three: { canvas }, hud: null };
  app.mode = createMode(app);
  const win = new EventTarget();
  const c = initControls(app, { win, doc: null, canvas, ...env });
  app.controls = c;
  assert.ok(app.mode.request("FLY_IN")); assert.ok(app.mode.request("WALK"));
  const events = [];
  app.bus.on("player:jump", (e) => events.push(["jump", e]));
  app.bus.on("player:land", (e) => events.push(["land", e]));
  c.setPose({ x: 0, z: 70, yaw: 0, pitch: 0 }); // open street, flat ground
  return { app, c, win, events };
}
const press = (c, code = "Space", extra) => c.input.handleKeyDown(key(code, extra));
const release = (c, code = "Space") => c.input.handleKeyUp(key(code));

/** Space pressed now; advance until landed (or 2 s). Returns {apex, air} measured on the controller. */
function hop(c, hz, { holdFor = Infinity } = {}) {
  const dt = 1 / hz;
  press(c);
  let apex = 0, t = 0, took = false;
  for (let i = 0; i < hz * 2; i++) {
    if (t >= holdFor) release(c);
    c.update(dt); t += dt;
    const v = c.vertical();
    apex = Math.max(apex, v.y);
    if (v.airborne) took = true;
    else if (took) break;
  }
  release(c);
  return { apex, air: t };
}

for (const hz of [30, 60, 120]) {
  test(`jump: apex 1.1 m +/- 0.05 and airtime 0.61 s +/- 0.04 at ${hz} Hz`, () => {
    const { c } = setup();
    const r = hop(c, hz);
    assert.ok(Math.abs(r.apex - JUMP_HEIGHT) <= 0.05, `apex ${r.apex}`);
    assert.ok(Math.abs(r.air - 0.61) <= 0.04, `airtime ${r.air}`);
    assert.equal(c.vertical().y, 0, "back on the ground exactly");
  });
}

test("jump: constants are the plan's (g 24, apex 1.1, v0 7.27)", () => {
  assert.equal(GRAVITY, 24);
  assert.ok(Math.abs(JUMP_SPEED - 7.27) < 0.01);
});

test("jump: a tap (released at once) stays under 0.6 m; a held jump reaches the full height", () => {
  const a = setup(); const tap = hop(a.c, 60, { holdFor: 0 });
  assert.ok(tap.apex < 0.6 && tap.apex > 0.1, `tap apex ${tap.apex}`);
  const b = setup(); const full = hop(b.c, 60);
  assert.ok(full.apex > 1.0, `hold apex ${full.apex}`);
});

test("jump: holding Space with auto-repeat events gives exactly one jump (no bunny-hop)", () => {
  const { c, events } = setup();
  press(c);
  for (let i = 0; i < 120; i++) { if (i % 6 === 0) press(c, "Space", { repeat: true }); c.update(1 / 60); }
  assert.equal(events.filter((e) => e[0] === "jump").length, 1);
  assert.equal(events.filter((e) => e[0] === "land").length, 1);
  assert.equal(c.vertical().airborne, false);
  release(c); press(c);
  c.update(1 / 60);
  assert.equal(c.vertical().airborne, true, "release and press again jumps again");
});

test("jump: a press that is not a fresh keydown (repeat only) never fires", () => {
  const { c } = setup();
  press(c, "Space", { repeat: true });
  c.update(1 / 60);
  assert.equal(c.vertical().airborne, false);
});

test("jump: coyote 0.08 s after leaving an edge still jumps, 0.15 s does not", () => {
  const sim = (wait) => {
    const j = createJump();
    j.step(1 / 60, { groundY: 0, held: true }); // standing
    let g = -5; // the ground drops away
    let t = 0;
    while (t < wait - 1e-9) { j.step(1 / 240, { groundY: g, held: true, landing: () => null }); t += 1 / 240; }
    j.press();
    return j.step(1 / 240, { groundY: g, held: true, landing: () => null }).fired;
  };
  assert.equal(sim(0.08), true);
  assert.equal(sim(0.15), false);
  assert.ok(COYOTE === 0.1);
});

test("jump: buffer 0.1 s before landing jumps on landing, 0.2 s does not", () => {
  const trial = (before) => {
    const j = createJump();
    j.press(); const h = 1 / 240;
    j.step(h, { groundY: 0, held: true });
    // fall until `before` s from landing: the airtime is 0.61 s
    let t = 0, pressed = false, fired = 0;
    for (let i = 0; i < 240 * 2; i++) {
      if (!pressed && t >= JUMP_SPEED * 2 / GRAVITY - before) { j.press(); pressed = true; }
      const r = j.step(h, { groundY: 0, held: true });
      t += h;
      if (r.landed !== null && !pressed) j.reset(0);
      if (r.fired && pressed) fired++;
      if (fired) break;
      if (j.grounded && pressed && j.buffer === 0) break;
    }
    return fired;
  };
  assert.equal(trial(0.1), 1);
  assert.equal(trial(0.2), 0);
  assert.ok(BUFFER === 0.12);
});

test("jump: air control keeps a sprint jump's momentum; on the ground letting go still stops at once", () => {
  const { c } = setup();
  press(c, "ShiftLeft"); press(c, "KeyW");
  for (let i = 0; i < 30; i++) c.update(1 / 60);
  const z0 = c.pose().z;
  press(c); c.update(1 / 60);
  release(c, "KeyW"); release(c, "ShiftLeft"); // let go of W in mid air
  const zAir = c.pose().z;
  for (let i = 0; i < 10; i++) c.update(1 / 60);
  assert.ok(c.vertical().airborne);
  const drift = zAir - c.pose().z;
  assert.ok(drift > 0.2 * RUN_SPEED * (10 / 60) * 1.3 && drift < RUN_SPEED * (10 / 60), `still carrying ${drift}`);
  assert.ok(z0 > c.pose().z);
  for (let i = 0; i < 120 && c.vertical().airborne; i++) c.update(1 / 60);
  assert.equal(c.vertical().airborne, false);
  const z1 = c.pose().z; c.update(1 / 60);
  assert.ok(Math.abs(c.pose().z - z1) < 0.2, "ground: stop again");
  void WALK_SPEED;
});

test("jump: Space on a BUTTON, link, summary or [role=button] is ignored (no jump, no preventDefault)", () => {
  const { c } = setup();
  for (const target of [{ tagName: "BUTTON" }, { tagName: "A" }, { tagName: "SUMMARY" }, { tagName: "DIV", getAttribute: (k) => (k === "role" ? "button" : null) }]) {
    const e = key("Space", { target });
    assert.equal(c.input.handleKeyDown(e), false);
    assert.ok(!e.prevented, "the focused control keeps its own Space");
    c.update(1 / 60);
    assert.equal(c.vertical().airborne, false);
  }
  const ok = key("Space", { target: { tagName: "DIV", getAttribute: () => null } });
  assert.equal(c.input.handleKeyDown(ok), true);
  assert.ok(ok.prevented, "plain targets: Space is a game key and never scrolls");
  c.update(1 / 60);
  assert.equal(c.vertical().airborne, true);
  const guard = createInput(null, null);
  assert.equal(guard.handleKeyDown(key("Space", { target: { tagName: "INPUT" } })), false);
});

test("jump: pause, mode change and respawn leave no buffered jump", () => {
  const { app, c } = setup();
  press(c); c.pause(); c.resume(); c.update(1 / 60);
  assert.equal(c.vertical().airborne, false, "pause cleared the buffer");
  press(c); app.mode.request("FLY_UP"); app.mode.request("WALK"); c.update(1 / 60);
  assert.equal(c.vertical().airborne, false, "mode change cleared the buffer");
  release(c);
  press(c, "Space"); app.mode.request("FLY_UP"); // Space in the map: no jump queued
  press(c); c.update(1 / 60);
  app.mode.request("WALK"); c.update(1 / 60);
  assert.equal(c.vertical().airborne, false, "Space while not in WALK gives no jump");
});

test("jump: airborne state freezes on pause and resumes; setPose lands you on the ground", () => {
  const { c } = setup();
  press(c); for (let i = 0; i < 12; i++) c.update(1 / 60);
  const y = c.vertical().y; assert.ok(y > 0.3);
  c.pause(); for (let i = 0; i < 30; i++) c.update(1 / 60);
  assert.equal(c.vertical().y, y);
  c.resume(); c.update(1 / 60);
  assert.notEqual(c.vertical().y, y);
  c.setPose({ x: 0, z: 70, yaw: 0 });
  assert.deepEqual([c.vertical().y, c.vertical().vy, c.vertical().airborne], [0, 0, false]);
});

test("jump: camera height follows y; reduced motion is exactly y + eyeHeight with no landing dip", () => {
  const rm = setup({ reducedMotion: () => true });
  press(rm.c);
  for (let i = 0; i < 20; i++) { rm.c.update(1 / 60); assert.equal(rm.c.cameraY(), rm.c.vertical().y + rm.c.eyeHeight); }
  for (let i = 0; i < 40; i++) rm.c.update(1 / 60);
  assert.equal(rm.c.cameraY(), rm.c.eyeHeight);
  const n = setup(); let minCam = Infinity;
  press(n.c);
  for (let i = 0; i < 60; i++) { n.c.update(1 / 60); minCam = Math.min(minCam, n.c.cameraY()); }
  assert.ok(minCam < n.c.eyeHeight - 0.03 && minCam >= n.c.eyeHeight - 0.121, `landing dip ${n.c.eyeHeight - minCam}`);
  for (let i = 0; i < 30; i++) n.c.update(1 / 60);
  assert.ok(Math.abs(n.c.cameraY() - n.c.eyeHeight) < 0.002, "dip springs back");
});

test("jump: pose() keeps its four fields on the ground and adds y, height, airborne in the air", () => {
  const { app, c } = setup();
  c.setPose(app.layout.spawn());
  assert.deepEqual(c.pose(), app.layout.spawn());
  press(c); for (let i = 0; i < 12; i++) c.update(1 / 60);
  const p = c.pose();
  assert.ok(p.y > 0.3 && p.height === p.y && p.airborne === true);
});

test("jump: Space does not cancel a click-walk; the walk still arrives while hopping", () => {
  const { c } = setup();
  const target = { x: 0, z: 40 };
  let arrived = 0;
  c.walkTo(target, { onArrive: () => arrived++ });
  for (let i = 0; i < 20; i++) c.update(1 / 60);
  press(c);
  for (let i = 0; i < 30; i++) c.update(1 / 60);
  assert.ok(c.walking, "still walking after Space");
  assert.ok(c.vertical().airborne || c.vertical().y === 0);
  for (let i = 0; i < 60 * 8 && !arrived; i++) c.update(1 / 60);
  assert.equal(arrived, 1);
  assert.ok(Math.hypot(c.pose().x - target.x, c.pose().z - target.z) < 0.6);
});

test("jump: a thin collider cannot be tunnelled by a 30 m/s fall (landing is swept)", () => {
  const j = createJump();
  let landedAt = null;
  j.reset(2);
  j.step(1 / 60, { groundY: -50, held: true, landing: () => null }); // falls off (ground far below)
  for (let i = 0; i < 400 && landedAt === null; i++) {
    const r = j.step(1 / 60, { groundY: 0, held: true, landing: (a, b) => (a >= 0.5 && b <= 0.5 ? 0.5 : null) });
    if (r.landed !== null) landedAt = j.y;
  }
  assert.equal(landedAt, 0.5);
});

test("threshold: a door does not open while the feet are more than 0.6 m above the ground; walking in still does", () => {
  const layout = createLayout(town);
  const places = layout.places();
  const p = places.find((x) => x.id === "build-1");
  const th = createThreshold(places);
  const a = p.approach;
  const nx = Math.sin(p.rot), nz = Math.cos(p.rot);
  const run = (height) => {
    th.sync({ x: a.x, z: a.z });
    let fired = null;
    // walk straight at the door from the approach: inward = -(nx, nz)
    for (let i = 1; i <= 40 && !fired; i++) {
      const d = 2.5 - i * 0.1;
      const out = th.update({ x: p.x + nx * (p.d / 2 + d), z: p.z + nz * (p.d / 2 + d), height }, 0.0143, { active: true, walking: false });
      if (out.fire) fired = out.fire;
    }
    return fired;
  };
  assert.equal(run(1.0), null, "airborne at the door: no open");
  const th2 = createThreshold(places);
  void th2;
  assert.ok(AIR_MAX === 0.6);
  assert.equal(run(0), "build-1", "on the ground: opens");
});
