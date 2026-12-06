import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout, distanceToCollider, PLAYER_RADIUS } from "../../js/world/layout.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const L = createLayout(town);
const near = (a, b, eps = 1e-9, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ""} ${a} != ${b}`);

test("place records carry {x,z,rot,w,d,h} and approach", () => {
  for (const p of L.places()) {
    for (const k of ["x", "z", "rot", "w", "d", "h"]) assert.ok(Number.isFinite(p[k]), `${p.id}.${k}`);
    for (const k of ["x", "z", "yaw"]) assert.ok(Number.isFinite(p.approach[k]), `${p.id}.approach.${k}`);
  }
  assert.equal(L.ids().length, 17);
  assert.throws(() => L.place("nope"), RangeError);
});

test("building approach: 2.5 m in front of the middle of the front face, yaw looks at the door", () => {
  for (const id of ["build-1", "build-2", "build-5", "build-7", "build-8", "dreams", "cornerstone"]) {
    const p = L.place(id), a = L.approach(id);
    const nx = Math.sin(p.rot), nz = Math.cos(p.rot);
    near((a.x - p.x) * nx + (a.z - p.z) * nz, p.d / 2 + 2.5, 1e-9, id + " distance along the front normal");
    near((a.x - p.x) * nz - (a.z - p.z) * nx, 0, 1e-9, id + " centered");
    // look direction (-sin yaw, -cos yaw) points from the approach to the door, i.e. -normal
    near(-Math.sin(a.yaw), -nx, 1e-9); near(-Math.cos(a.yaw), -nz, 1e-9);
  }
  // concrete: Build 1 stands at (-15,70) facing east, front face at x=-9, approach at x=-6.5
  const a1 = L.approach("build-1");
  near(a1.x, -6.5); near(a1.z, 70); near(a1.yaw, Math.PI / 2);
  // church faces +z: approach at z = 10 + 2.5
  const ac = L.approach("build-8");
  near(ac.x, 0); near(ac.z, 12.5); near(ac.yaw, 0);
});

test("host approach: 1.8 m toward the street axis at the host z, facing the host; collider is a circle", () => {
  for (const p of L.places().filter((q) => q.kind === "host")) {
    const a = L.approach(p.id);
    near(a.z, p.z);
    near(Math.abs(a.x - p.x), 1.8);
    assert.ok(Math.abs(a.x) < Math.abs(p.x), "toward x=0");
    const lx = -Math.sin(a.yaw), lz = -Math.cos(a.yaw);
    near(lx, Math.sign(p.x - a.x), 1e-9); near(lz, 0, 1e-9);
    const c = L.colliders().find((k) => k.id === p.id);
    assert.equal(c.kind, "circle");
    assert.equal(c.r, p.r);
  }
});

test("gate: interior approach (0,85.5) yaw 0, two 1.5x2 posts at x=+/-6.25, open span, no solid 14x2 box", () => {
  const a = L.approach("gate");
  assert.deepEqual([a.x, a.z, a.yaw], [0, 85.5, 0]);
  const cs = L.colliders().filter((c) => c.id.startsWith("gate"));
  assert.equal(cs.length, 2);
  assert.deepEqual(cs.map((c) => c.cx).sort((p, q) => p - q), [-6.25, 6.25]);
  for (const c of cs) { near(c.hw * 2, 1.5); near(c.hd * 2, 2); }
  assert.ok(L.colliders().every((c) => c.id !== "gate"));
  for (const x of [-4, 0, 4]) assert.ok(distanceToCollider(cs[0], x, 88) > 0 && distanceToCollider(cs[1], x, 88) > 0, "span is open at x=" + x);
  const s = L.spawn();
  assert.deepEqual([s.x, s.z, s.yaw, s.pitch], [0, 84, 0, 0]);
});

test("props: default radii by type, own r for well/watertower/windmill, fences are 0.2 m capsules", () => {
  const cs = L.colliders();
  const byPrefix = (p) => cs.filter((c) => c.id.startsWith(p + ":"));
  assert.ok(byPrefix("lamp").length > 0 && byPrefix("lamp").every((c) => c.r === 0.2));
  assert.ok(byPrefix("trough").every((c) => c.r === 0.8));
  assert.ok(byPrefix("cactus").every((c) => c.r === 0.6));
  assert.equal(byPrefix("well")[0].r, 1.4);
  assert.equal(byPrefix("watertower")[0].r, 4);
  assert.equal(byPrefix("windmill")[0].r, 2.5);
  const fences = byPrefix("fence");
  assert.equal(fences.length, 2); // 2 gate fences; the 8 invisible perimeter segments went with P3-08 (the box limit is in collide.js)
  for (const f of fences) { assert.equal(f.kind, "capsule"); assert.equal(f.r, 0.2); }
  const well = town.props.find((p) => p.type === "well");
  assert.deepEqual(well.pos, [-11, 8]);
  // fence ends clear the gate posts (x 5.5..7.0)
  for (const f of fences.filter((c) => c.az === 88 && c.bz === 88)) for (const x of [f.ax, f.bx]) if (Math.abs(x) < 10) assert.ok(Math.abs(x) - 0.2 >= 7.0);
});

test("distanceToCollider: rect, rotated rect, circle, capsule", () => {
  const rect = { kind: "rect", cx: 0, cz: 0, rot: 0, hw: 2, hd: 1 };
  near(distanceToCollider(rect, 0, 0), -1); near(distanceToCollider(rect, 3, 0), 1); near(distanceToCollider(rect, 3, 2), Math.SQRT2);
  const rot = { kind: "rect", cx: 10, cz: 0, rot: Math.PI / 2, hw: 2, hd: 1 }; // long side now along z
  near(distanceToCollider(rot, 10, 3), 1); near(distanceToCollider(rot, 12, 0), 1);
  near(distanceToCollider({ kind: "circle", cx: 0, cz: 0, r: 1 }, 3, 0), 2);
  near(distanceToCollider({ kind: "capsule", ax: 0, az: 0, bx: 10, bz: 0, r: 0.2 }, 5, 1), 0.8);
});

test("distance to the church strictly decreases with build number 1..8", () => {
  const ch = L.place("build-8");
  const d = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => { const p = L.place("build-" + n); return Math.hypot(p.x - ch.x, p.z - ch.z); });
  for (let i = 1; i < d.length; i++) assert.ok(d[i] < d[i - 1], `build-${i + 1} (${d[i]}) closer than build-${i} (${d[i - 1]})`);
  near(d[0], 71.6, 0.1); near(d[5], 25, 0.1);
});

function flood(layout, r = PLAYER_RADIUS, cell = 0.5) {
  const cs = layout.colliders();
  const [x0, x1] = layout.bounds.x, [z0, z1] = layout.bounds.z;
  const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell);
  const seen = new Uint8Array(nx * nz);
  const free = (i, j) => { const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell; return cs.every((c) => layout.distanceToCollider(c, x, z) >= r); };
  const s = layout.spawn();
  const stack = [[Math.floor((s.x - x0) / cell), Math.floor((s.z - z0) / cell)]];
  seen[stack[0][1] * nx + stack[0][0]] = 1;
  while (stack.length) {
    const [i, j] = stack.pop();
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (a < 0 || b < 0 || a >= nx || b >= nz || seen[b * nx + a] || !free(a, b)) continue;
      seen[b * nx + a] = 1; stack.push([a, b]);
    }
  }
  return (x, z) => seen[Math.floor((z - z0) / cell) * nx + Math.floor((x - x0) / cell)] === 1;
}

test("reachability: every approach is reachable from spawn and outside every collider", () => {
  const reach = flood(L);
  for (const p of L.places()) {
    const a = L.approach(p.id);
    assert.ok(reach(a.x, a.z), `${p.id} approach reachable`);
    for (const c of L.colliders()) assert.ok(distanceToCollider(c, a.x, a.z) > 0, `${p.id} approach inside ${c.id}`);
  }
});

test("old-well fixture (well at 0,6 inside the church rect) is caught", () => {
  const bad = structuredClone(town);
  bad.props.find((p) => p.type === "well").pos = [0, 6];
  const L2 = createLayout(bad);
  const well = L2.colliders().find((c) => c.id.startsWith("well:"));
  const church = L2.colliders().find((c) => c.id === "build-8");
  assert.ok(distanceToCollider(church, well.cx, well.cz) < 0, "well center is inside the church rect");
});

test("R3c props: the station is a rotated rect collider (depot x 48.5-55.5, z 53-67); track and board add none; perimeter fence is invisible", () => {
  const cs = L.colliders();
  const st = cs.find((c) => c.id.startsWith("station:"));
  assert.equal(st.kind, "rect");
  for (const [x, z, inside] of [[48.6, 53.1, true], [55.4, 66.9, true], [56.0, 60, false], [52, 52.8, false], [48.3, 60, false]]) {
    assert.equal(L.distanceToCollider(st, x, z) < 0, inside, `${x},${z}`);
  }
  assert.ok(!cs.some((c) => c.id.startsWith("track:") || c.id.startsWith("board:")));
  const props = L.props();
  const station = props.find((p) => p.type === "station");
  assert.equal(station.sign, "SWEETWATER");
  assert.deepEqual(station.platform, { x: [55.5, 59.6], z: [42, 78] });
  const track = props.find((p) => p.type === "track");
  assert.deepEqual([track.from, track.to], [[63.5, -60], [63.5, 130]]);
  const board = props.find((p) => p.type === "board");
  assert.equal(board.text, "Mariposa"); assert.equal(board.at, "build-3");
  assert.equal(props.filter((p) => p.type === "fence" && p.invisible).length, 0, "P3-08: the invisible perimeter fences are gone");
  assert.equal(props.filter((p) => p.type === "fence" && !p.invisible).length, 2, "the two gate fences stay visible");
});
