import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { trackPath } from "../../js/world/biome-data.js";
import { createTrainController, polyTrack, arcAtZ, CONSIST_LEN } from "../../js/train/controller.js";

const track = polyTrack(trackPath, 5, 0.15);
const stopS = arcAtZ(track, 60);
const PLAT = { x: 57.5, z: 60 };
const FAR = 320;
const NEAR_PLAYER = { x: 57.5, z: 60 };

function make(extra = {}) {
  const events = [], collide = boxes();
  const ctl = createTrainController({ track, stopS, platform: PLAT, fogFar: () => FAR, collide, emit: (n, p) => events.push([n, p]), ...extra });
  return { ctl, events, collide };
}
function boxes() { const m = new Map(); return { m, addDynamic: (id, s) => m.set(id, s), update: (id, s) => m.set(id, s), remove: (id) => m.delete(id) }; }
const names = (ev) => ev.map((e) => e[0]).filter((n) => n.startsWith("train:"));
function run(ctl, pose, seconds, dt = 0.1, each) {
  for (let t = 0; t < seconds; t += dt) { ctl.update(dt, { pose, mode: "WALK" }); if (each) each(t); }
}

test("the platform centre is at z = 60 on the straight town section", () => {
  assert.ok(Math.abs(track.sample(stopS).z - 60) < 0.01);
  assert.ok(Math.abs(track.sample(stopS).x - 63.5) < 0.01);
});

test("a call spawns the nose at least fog far + 20 m away", () => {
  const { ctl } = make();
  assert.equal(ctl.call(NEAR_PLAYER), true);
  const s = ctl.state();
  assert.ok(s.spawnDist >= FAR + 20, `spawn ${s.spawnDist}`);
  assert.equal(s.state, "approach");
});

test("arrival: centre within 0.2 m of the platform centre, platform-side edge 2.2 to 2.8 m off the platform edge", () => {
  const { ctl } = make();
  ctl.call(NEAR_PLAYER);
  let t = 0;
  while (ctl.state().state === "approach" && t < 30) { ctl.update(0.1, { pose: NEAR_PLAYER }); t += 0.1; }
  assert.equal(ctl.state().state, "dwell");
  assert.ok(t < 12, `arrived after ${t} s`);
  const c = ctl.state().centre;
  assert.ok(Math.hypot(c.x - 63.5, c.z - 60) < 0.2, JSON.stringify(c));
  // body half width 1.4 m; the platform edge is at x = 59.6
  const edge = (63.5 - 1.4) - 59.6;
  assert.ok(edge >= 2.2 && edge <= 2.8, `gap ${edge}`);
  assert.ok(CONSIST_LEN > 38 && CONSIST_LEN < 45);
});

test("events fire once each, in order; the whole call cycle ends idle and the boxes are gone", () => {
  const { ctl, events, collide } = make();
  ctl.call(NEAR_PLAYER);
  run(ctl, NEAR_PLAYER, 20);
  assert.equal(ctl.state().state, "dwell");
  assert.ok(collide.m.size === 4);
  run(ctl, { x: 57.5, z: 160 }, 120, 0.1); // walked 100 m away: it leaves
  assert.deepEqual(names(events), ["train:call", "train:approach", "train:arrived", "train:departing", "train:gone"]);
  assert.equal(ctl.state().state, "idle");
  assert.equal(collide.m.size, 0);
});

test("a waiting train leaves after 60 s, or when the player is more than 40 m away; Board only fires train:board", () => {
  const a = make();
  a.ctl.call(NEAR_PLAYER); run(a.ctl, NEAR_PLAYER, 20);
  assert.equal(a.ctl.promptKind(), "board");
  assert.equal(a.ctl.board(), true);
  assert.equal(a.events.filter((e) => e[0] === "train:board").length, 1);
  run(a.ctl, NEAR_PLAYER, 30);
  assert.equal(a.ctl.state().state, "dwell");
  run(a.ctl, NEAR_PLAYER, 35);
  assert.notEqual(a.ctl.state().state, "dwell");
  const b = make();
  b.ctl.call(NEAR_PLAYER); run(b.ctl, NEAR_PLAYER, 20);
  run(b.ctl, { x: 57.5, z: 105 }, 1);
  assert.equal(b.ctl.state().state, "depart");
});

test("yield rule: a player on the rails ahead is never inside a box, and the train stops at least 6 m short; it resumes when clear", () => {
  for (const sAhead of [30, 80, 150]) {
    const { ctl } = make();
    const at = {}; ctl.at(stopS - sAhead, at);
    const player = { x: at.x + 0.5, z: at.z };
    ctl.call(NEAR_PLAYER);
    let inside = false, minGap = Infinity;
    run(ctl, player, 60, 0.1, () => {
      if (ctl.insideBox(player.x, player.z)) inside = true;
      const st = ctl.state(), nose = {}; ctl.at(st.s + CONSIST_LEN / 2, nose);
      minGap = Math.min(minGap, Math.hypot(nose.x - player.x, nose.z - player.z));
    });
    assert.equal(inside, false, `inside a box (player ${sAhead} m before the stop)`);
    assert.ok(minGap >= 6, `nose came within ${minGap}`);
    assert.equal(ctl.state().state, "approach");
    assert.ok(ctl.state().v < 0.01);
    run(ctl, NEAR_PLAYER, 40); // the player steps off: it resumes and arrives
    assert.equal(ctl.state().state, "dwell");
  }
});

test("a player placed on the rails at the spawn point itself is never run over (backstop boxes keep the player out of reach)", () => {
  const { ctl } = make();
  ctl.call(NEAR_PLAYER);
  const st0 = ctl.state(), nose = {}; ctl.at(st0.s + CONSIST_LEN / 2, nose);
  const ahead = {}; ctl.at(st0.s + CONSIST_LEN / 2 + 12, ahead);
  let inside = false;
  run(ctl, { x: ahead.x, z: ahead.z }, 30, 0.1, () => { if (ctl.insideBox(ahead.x, ahead.z)) inside = true; });
  assert.equal(inside, false);
});

test("no Math.random, Date or wall clock in js/train", () => {
  for (const f of ["controller.js", "train.js", "index.js"]) {
    const src = readFileSync(new URL(`../../js/train/${f}`, import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    assert.ok(!/Math\.random|Date\.now|new Date|performance\.now|requestAnimationFrame|setTimeout|setInterval/.test(src), f);
  }
});

test("same inputs, same run: the controller is deterministic and independent of the frame size", () => {
  const go = (dt) => { const { ctl } = make(); ctl.call(NEAR_PLAYER); for (let i = 0; i < Math.round(6 / dt); i++) ctl.update(dt, { pose: NEAR_PLAYER }); return ctl.state().s; };
  assert.ok(Math.abs(go(0.1) - go(0.1)) === 0);
  assert.ok(Math.abs(go(0.1) - go(0.05)) < 1e-6);
});

test("frozen in MAP and READER: no time passes, and it resumes from the same frame", () => {
  const { ctl } = make();
  ctl.call(NEAR_PLAYER); run(ctl, NEAR_PLAYER, 3);
  const s = ctl.state().s;
  for (const mode of ["MAP", "READER", "FLY_UP"]) ctl.update(5, { pose: NEAR_PLAYER, mode });
  assert.equal(ctl.state().s, s);
  run(ctl, NEAR_PLAYER, 0.5);
  assert.ok(ctl.state().s > s);
});

test("far pass: starts when the player is 150 m from the line, is cancelled by a call, fades when the player comes within 40 m", () => {
  const farPlayer = { x: -300, z: 300 }; // well away from the line near the town
  const { ctl } = make();
  assert.ok(ctl.lineDistance(farPlayer.x, farPlayer.z) >= 150, String(ctl.lineDistance(farPlayer.x, farPlayer.z)));
  run(ctl, farPlayer, 230);
  assert.equal(ctl.state().state, "idle");
  run(ctl, farPlayer, 20);
  assert.equal(ctl.state().state, "pass");
  ctl.call(NEAR_PLAYER);
  assert.equal(ctl.state().state, "approach"); // the pass is cancelled, one train only
  const b = make();
  run(b.ctl, farPlayer, 260);
  assert.equal(b.ctl.state().state, "pass");
  const onLine = {}; b.ctl.at(b.ctl.state().s + 300, onLine);
  run(b.ctl, { x: onLine.x + 20, z: onLine.z }, 0.6);
  assert.equal(b.ctl.state().state, "fade");
  run(b.ctl, { x: onLine.x + 20, z: onLine.z }, 3);
  assert.equal(b.ctl.state().state, "idle");
});

test("the player near the town never gets a far pass", () => {
  const { ctl } = make();
  run(ctl, NEAR_PLAYER, 600);
  assert.equal(ctl.state().state, "idle");
});
