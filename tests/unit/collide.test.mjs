import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout, PLAYER_RADIUS } from "../../js/world/layout.js";
import { createCollision } from "../../js/controls/collide.js";
import { RUN_SPEED } from "../../js/controls/controller.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const layout = createLayout(town);
const R = PLAYER_RADIUS;
const bounds = { x: [-50, 50], z: [-50, 50] };

test("circle: pushed out to exactly r", () => {
  const c = createCollision([{ kind: "circle", cx: 0, cz: 0, r: 1 }], bounds);
  const p = c.resolve(0.5, 0, R);
  assert.ok(Math.abs(Math.hypot(p.x, p.z) - (1 + R)) < 1e-3);
  assert.equal(c.blocked(p.x, p.z, R), false);
});

test("wall slides: diagonal into an axis-aligned wall keeps the tangential motion", () => {
  const wall = { kind: "rect", cx: 0, cz: 0, rot: 0, hw: 10, hd: 1 }; // wall along x, z in [-1,1]
  const c = createCollision([wall], bounds);
  let x = 0, z = 5;
  for (let i = 0; i < 60; i++) { const r = c.move(x, z, 0.05, -0.05, R); x = r.x; z = r.z; }
  assert.ok(x > 2.5, "kept sliding east: x=" + x);
  assert.ok(z >= 1 + R - 1e-3, "stopped at the wall face: z=" + z);
  assert.equal(c.blocked(x, z, R), false);
});

test("rotated rect: slides along a 30 degree wall and is never inside", () => {
  const wall = { kind: "rect", cx: 0, cz: 0, rot: Math.PI / 6, hw: 10, hd: 1 };
  const c = createCollision([wall], bounds);
  let x = 6, z = 6;
  for (let i = 0; i < 120; i++) { const r = c.move(x, z, -0.06, -0.06, R); x = r.x; z = r.z; assert.equal(c.blocked(x, z, R), false); }
  assert.ok(Math.hypot(x - 6, z - 6) > 1, "moved along the wall");
});

test("corner: walking at the corner of a rect rounds it without entering", () => {
  const box = { kind: "rect", cx: 0, cz: 0, rot: 0, hw: 2, hd: 2 };
  const c = createCollision([box], bounds);
  let x = 4, z = 4;
  for (let i = 0; i < 100; i++) { const r = c.move(x, z, -0.05, -0.05, R); x = r.x; z = r.z; assert.equal(c.blocked(x, z, R), false); }
});

test("concave corner (two walls) does not trap into the walls", () => {
  const a = { kind: "rect", cx: 0, cz: -5, rot: 0, hw: 10, hd: 1 };
  const b = { kind: "rect", cx: -5, cz: 0, rot: 0, hw: 1, hd: 10 };
  const c = createCollision([a, b], bounds);
  let x = 5, z = 5;
  for (let i = 0; i < 200; i++) { const r = c.move(x, z, -0.1, -0.1, R); x = r.x; z = r.z; assert.equal(c.blocked(x, z, R), false); }
});

test("fence capsule: cannot cross, slides along it, ends are rounded", () => {
  const fence = { kind: "capsule", ax: -5, az: 0, bx: 5, bz: 0, r: 0.2 };
  const c = createCollision([fence], bounds);
  let x = 0, z = 3;
  for (let i = 0; i < 80; i++) { const r = c.move(x, z, 0.05, -0.1, 0.4); x = r.x; z = r.z; }
  assert.ok(z >= 0.2 + R - 1e-3, "stayed on the near side: z=" + z);
  assert.ok(x > 1, "slid");
  // run past the end: allowed
  for (let i = 0; i < 400; i++) { const r = c.move(x, z, 0.1, -0.05, 0.4); x = r.x; z = r.z; }
  assert.ok(z < -1, "went around the end: z=" + z);
});

test("bounds: player stays inside bounds shrunk by r", () => {
  const c = createCollision([], { x: [-10, 10], z: [-10, 10] });
  const r = c.move(9, 0, 5, 0, R);
  assert.ok(Math.abs(r.x - (10 - R)) < 1e-3);
});

test("segmentClear: through a building false, along the street true", () => {
  const c = createCollision(layout.colliders(), layout.bounds);
  const b1 = layout.place("build-1");
  assert.equal(c.segmentClear({ x: 0, z: 70 }, { x: b1.x, z: b1.z }, R), false);
  assert.equal(c.segmentClear({ x: 0, z: 84 }, { x: 0, z: 20 }, R), true);
});

test("spawn and every approach are free", () => {
  const c = createCollision(layout.colliders(), layout.bounds);
  assert.equal(c.blocked(layout.spawn().x, layout.spawn().z, R), false);
  for (const id of layout.ids()) assert.equal(c.blocked(layout.approach(id).x, layout.approach(id).z, R), false, id);
});

test("real town: 8 directions x 180 frames at run speed from near every collider never ends inside an expanded footprint", () => {
  const c = createCollision(layout.colliders(), layout.bounds);
  const dt = 1 / 60, speed = RUN_SPEED;
  let frames = 0;
  const starts = [];
  for (const col of layout.colliders()) {
    // start 1.5 m off the collider's reference point on the street side so the walk heads into it from a free spot
    const cx = col.cx ?? (col.ax + col.bx) / 2, cz = col.cz ?? (col.az + col.bz) / 2;
    for (const [ox, oz] of [[0, 4], [0, -4], [4, 0], [-4, 0]]) starts.push([cx + ox, cz + oz]);
  }
  starts.push([0, 84], [0, 60], [0, 14], [-6.9, 70], [6.9, 70], [0, 94], [-59, 0], [59, 0]);
  for (const [sx, sz] of starts) {
    if (c.blocked(sx, sz, R)) continue; // start must be a legal position
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      let x = sx, z = sz;
      for (let f = 0; f < 180; f++) {
        const r = c.move(x, z, Math.cos(a) * speed * dt, Math.sin(a) * speed * dt, R);
        x = r.x; z = r.z; frames++;
        assert.equal(c.blocked(x, z, R), false, `inside at start ${sx},${sz} dir ${k} frame ${f} -> ${x.toFixed(2)},${z.toFixed(2)}`);
        // independent check against layout's own distance function
        for (const col of layout.colliders()) assert.ok(layout.distanceToCollider(col, x, z) >= R - 1e-3, `${col.id}`);
      }
    }
  }
  assert.ok(frames > 5000);
});

test("soak at 20 m/s with the worst frame (dt 0.1, 2 m per frame) never ends inside (guard: passes on 4.5/8 too)", () => {
  const c = createCollision(layout.colliders(), layout.bounds);
  let frames = 0;
  for (const [sx, sz] of [[0, 84], [0, 60], [0, 14], [-6.9, 70], [6.9, 50], [0, 94], [-59, 0], [59, 0], [-5, 55], [5, 55]]) {
    if (c.blocked(sx, sz, R)) continue;
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      let x = sx, z = sz;
      for (let f = 0; f < 40; f++) {
        const r = c.move(x, z, Math.cos(a) * 20 * 0.1, Math.sin(a) * 20 * 0.1, R);
        x = r.x; z = r.z; frames++;
        assert.equal(c.blocked(x, z, R), false, `inside at ${sx},${sz} dir ${k} frame ${f}`);
      }
    }
  }
  assert.ok(frames > 1000);
});

test("thinnest expanded obstacle is at least 4 sub-steps (0.8 m), so no frame can tunnel", () => {
  for (const col of layout.colliders()) {
    const half = col.kind === "rect" ? Math.min(col.hw, col.hd) : col.r;
    assert.ok(2 * (half + R) >= 4 * 0.2 - 1e-9, `${col.id} expanded width ${2 * (half + R)}`);
  }
});

test("zigzag (changing direction every few frames) never ends inside", () => {
  const c = createCollision(layout.colliders(), layout.bounds);
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let x = 0, z = 84, a = 0;
  for (let f = 0; f < 3000; f++) {
    if (f % 15 === 0) a = rnd() * Math.PI * 2;
    const r = c.move(x, z, Math.cos(a) * 8 / 60, Math.sin(a) * 8 / 60, R); x = r.x; z = r.z;
    assert.equal(c.blocked(x, z, R), false, `frame ${f}`);
  }
});
