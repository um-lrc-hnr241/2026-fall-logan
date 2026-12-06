// P3-04: standing on porches (decks 0.19), troughs (0.7) and single crates (0.7); walls stay walls.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout, PROP_TOP, STAND_MAX } from "../../js/world/layout.js";
import { createCollision, STEP, PLAYER_RADIUS } from "../../js/controls/collide.js";
import { createJump } from "../../js/controls/jump.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const L = createLayout(town);
const R = PLAYER_RADIUS;
const mk = () => createCollision(L.allColliders(), { town: L.bounds, groundHeight: () => 0 });
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const trough = () => L.colliders().find((c) => c.id.startsWith("trough:"));

/** Drive the real createJump against the collision world: returns the final {x,z,y}. */
function simulate(col, x, z, y0, dx, dz, jumpAt, secs, walkFrames = Infinity) {
  const jmp = createJump(); jmp.reset(col.groundAt(x, z, y0));
  const h = 1 / 60;
  for (let i = 0; i < Math.round(secs / h); i++) {
    if (i === jumpAt) jmp.press();
    const w = i < walkFrames ? 1 : 0, m = col.move(x, z, dx * h * w, dz * h * w, R, jmp.y); x = m.x; z = m.z;
    jmp.step(h, { groundY: col.groundAt(x, z, jmp.y), held: i < jumpAt + 20, landing: (a, b) => col.landingOn(x, z, a, b) });
  }
  return { x, z, y: jmp.y };
}

test("walking up onto a boardwalk puts the feet at 0.19 m, and back off drops to 0", () => {
  const col = mk(), d = L.boardwalks()[0];
  assert.equal(d.y, PROP_TOP.deck);
  const cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2;
  assert.equal(col.groundAt(cx, cz, 0), 0.19);
  assert.equal(col.groundAt(d.x1 + 1, cz, 0), 0, "beside the deck is ground");
  const jmp = createJump(); jmp.reset(0);
  jmp.step(1 / 60, { groundY: col.groundAt(cx, cz, jmp.y) });
  assert.equal(jmp.y, 0.19);
  assert.ok(!col.blocked(cx, cz, R, 0), "the deck never blocks the walk");
});

test("a trough top at 0.7 blocks walking and can be landed on by jumping", () => {
  const col = mk(), t = trough();
  assert.equal(t.top, 0.7); assert.equal(t.standable, true);
  assert.ok(col.blocked(t.cx, t.cz, R, 0), "blocks at feet 0");
  assert.ok(col.blocked(t.cx, t.cz, R, 0.19), "blocks at deck height (0.7 > 0.19 + 0.35)");
  assert.equal(col.groundAt(t.cx, t.cz, 0), 0, "cannot be stepped onto");
  const m = col.move(t.cx, t.cz + 3, 0, -3, R, 0); // walk at it from the south
  assert.ok(m.z > t.cz + t.hd + R - 0.05, "stopped at its face: " + m.z);
  // jump from beside it onto it: stand 0.9 m south of its face, walk in while jumping
  const r = simulate(col, t.cx, t.cz + t.hd + R + 0.3, 0, 0, -2.5, 2, 1.6, 33);
  assert.equal(r.y, 0.7, "landed and stood on the trough: " + JSON.stringify(r));
  assert.ok(Math.abs(r.z - t.cz) < t.hd + 0.1);
  const off = simulate(col, r.x, r.z, 0.7, 0, 3, 1e9, 1.0); // walk off the south edge and fall
  assert.ok(off.y <= 0.19, "stepped off and fell to the deck or ground: " + off.y); // this trough stands in front of a deck
});

test("200 random landings near prop edges leave the player not blocked after resolve", () => {
  const col = mk(), rnd = rng(11);
  const cs = L.allColliders().filter((c) => c.standable);
  let n = 0;
  while (n < 200) {
    const c = cs[Math.floor(rnd() * cs.length)];
    const bx = c.kind === "circle" ? c.cx : c.cx, bz = c.cz;
    const x = bx + (rnd() - 0.5) * 6, z = bz + (rnd() - 0.5) * 6, y = c.top + rnd() * 1.2;
    const p = col.escape(x, z, R, y);
    assert.ok(!col.blocked(p.x, p.z, R, y), `free at ${p.x},${p.z},${y}`);
    n++;
  }
});

test("a crate next to a wall never lets you clear the wall", () => {
  const col = mk();
  const crates = L.standables().filter((c) => c.id.startsWith("crate:"));
  assert.ok(crates.length > 0, "there are single crates");
  for (const cr of crates) {
    const pl = L.place(cr.id.split(":")[1]);
    const nx = Math.sin(pl.rot), nz = Math.cos(pl.rot);
    // from the crate top (0.7), run and jump straight at the wall: the feet must never end inside its footprint
    const sx = cr.cx, sz = cr.cz;
    const r = simulate(col, sx, sz, 0.7, -nx * 3, -nz * 3, 1, 1.5);
    const dx = r.x - pl.x, dz = r.z - pl.z, u = dx * nz - dz * nx, v = dx * nx + dz * nz;
    assert.ok(!(Math.abs(u) < pl.w / 2 && Math.abs(v) < pl.d / 2), `${cr.id} stayed out of ${pl.id}: y=${r.y}`);
  }
  // and the wall is a wall at crate-top feet height and at the apex above it
  const wall = L.colliders().find((c) => c.id === "build-2");
  for (const y of [0.7, 1.8]) assert.ok(col.blocked(wall.cx, wall.cz, R, y), "wall blocks at y=" + y);
});

test("the perimeter clamp holds at y = 1 and y = 5", () => {
  const col = mk();
  const [x0, x1] = L.bounds.x, [z0, z1] = L.bounds.z;
  for (const y of [0, 1, 5]) {
    for (const [px, pz, dx, dz] of [[x1 - 1, 20, 8, 0], [x0 + 1, 20, -8, 0], [0, z0 + 1, 0, -8], [0, z1 - 1, 0, 8]]) {
      const m = col.move(px, pz, dx, dz, R, y);
      assert.ok(m.x <= x1 - R + 1e-3 && m.x >= x0 + R - 1e-3 && m.z <= z1 - R + 1e-3 && m.z >= z0 + R - 1e-3, `inside at y=${y}`);
    }
    assert.ok(col.blocked(x1 + 2, 20, R, y) && col.blocked(0, z0 - 2, R, y), "outside blocked at y=" + y);
  }
});

test("every standable top is at most 1.0 and every wall is Infinity", () => {
  const cs = L.allColliders();
  assert.ok(cs.some((c) => c.standable));
  for (const c of cs) {
    assert.equal(typeof c.top, "number", c.id + " has a top");
    if (c.standable) assert.ok(c.top > 0 && c.top <= STAND_MAX, `${c.id} top ${c.top}`);
    else assert.equal(c.top, Infinity, c.id + " is a wall");
  }
  assert.ok(STEP + 0.19 < PROP_TOP.trough, "a trough cannot be stepped onto from a deck");
});

test("standing still for 5 s stays put (deck, trough, crate)", () => {
  const col = mk(), t = trough(), d = L.boardwalks()[0], cr = L.standables().find((c) => c.id.startsWith("crate:"));
  for (const [x, z, y, want] of [[(d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2, 0.19, 0.19], [t.cx, t.cz, 0.7, 0.7], [cr.cx, cr.cz, 0.7, 0.7]]) {
    const r = simulate(col, x, z, y, 0, 0, 1e9, 5);
    assert.equal(r.y, want); assert.equal(r.x, x); assert.equal(r.z, z);
  }
});

test("the well and the water tower stay walls", () => {
  const col = mk();
  for (const pre of ["well:", "watertower:"]) {
    const c = L.colliders().find((q) => q.id.startsWith(pre));
    assert.equal(c.top, Infinity); assert.ok(!c.standable);
    for (const y of [0, 1, 1.8]) assert.ok(col.blocked(c.cx, c.cz, R, y), pre + " blocks at y=" + y);
    const r = simulate(col, c.cx + c.r + R + 0.5, c.cz, 0, -3, 0, 1, 1.5);
    assert.ok(Math.hypot(r.x - c.cx, r.z - c.cz) >= c.r + R - 0.05 && r.y === 0, pre + " never stood on");
  }
});

test("crowdObstacles still has troughs as rects and no decks or crate colliders", () => {
  const o = L.crowdObstacles();
  assert.ok(o.some((c) => c.type === "trough" && c.kind === "rect" && c.top === undefined));
  assert.ok(o.every((c) => !String(c.id).startsWith("deck:")));
});
