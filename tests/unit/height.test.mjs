import test from "node:test";
import assert from "node:assert/strict";
import { ORIGIN, LIMITS, RIVER, FORD, FEATURES, riverPath } from "../../js/world/biome-data.js";
import { heightAt, slopeAt, riverDistance, riverWidthAt, isFord, walkable, radiusOf, terrain } from "../../js/world/height.js";

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const polar = (r, a) => [ORIGIN[0] + r * Math.cos(a), ORIGIN[1] + r * Math.sin(a)];

test("height: 200-point table is deterministic (two passes agree, fixed checksum)", () => {
  const rnd = rng(308), pts = [];
  for (let i = 0; i < 200; i++) pts.push(polar(rnd() * 1000, rnd() * Math.PI * 2));
  const a = pts.map(([x, z]) => heightAt(x, z)), b = pts.map(([x, z]) => heightAt(x, z));
  assert.deepEqual(a, b);
  assert.ok(a.every(Number.isFinite));
  assert.ok(a.some((h) => h > 1) && a.some((h) => h === 0));
  const sum = a.reduce((s, h) => s + h, 0);
  assert.equal(Number(sum.toFixed(6)), 2431.834033);
});

test("height: flat (0) inside r 150, slope 0 there", () => {
  const rnd = rng(11);
  for (let i = 0; i < 400; i++) {
    const [x, z] = polar(rnd() * 150, rnd() * Math.PI * 2);
    assert.equal(heightAt(x, z), 0);
  }
  assert.equal(slopeAt(ORIGIN[0], ORIGIN[1]), 0);
  assert.equal(slopeAt(...polar(140, 1)), 0);
  assert.ok(heightAt(...polar(400, 0.3)) !== 0 || heightAt(...polar(300, 2)) !== 0, "relief exists beyond");
});

test("height: rim gradient rises over r 900..960 at 32 angles and is not walkable at the top", () => {
  for (let k = 0; k < 32; k++) {
    const a = (k / 32) * Math.PI * 2;
    let prev = heightAt(...polar(900, a)), maxSlope = 0;
    for (let r = 905; r <= 960; r += 5) {
      const h = heightAt(...polar(r, a));
      maxSlope = Math.max(maxSlope, slopeAt(...polar(r, a)));
      assert.ok(h >= prev - 3, `rim does not fall away at angle ${k}, r ${r}`); // relief noise is small against the rim
      prev = h;
    }
    assert.ok(heightAt(...polar(960, a)) - heightAt(...polar(900, a)) > LIMITS.rimMax - 26, `rim rise at angle ${k}`);
    assert.ok(maxSlope >= 0.75, `steep enough to stop a walker at angle ${k}: ${maxSlope}`);
    assert.equal(walkable(...polar(LIMITS.player + 1, a)), false, "outside the limit");
  }
});

test("height: river distance, width and fords", () => {
  for (const p of riverPath.filter((_, i) => i % 7 === 0)) assert.ok(riverDistance(p[0], p[1]) < 1e-9);
  assert.ok(riverDistance(0, 23) > 100, "the town is far from the water");
  assert.equal(riverWidthAt(...polar(150, 0)), RIVER.widthNear);
  assert.equal(riverWidthAt(...polar(900, 0)), RIVER.widthFar);
  const f = FORD.at[0];
  assert.ok(isFord(f[0], f[1]) && !isFord(0, 23));
  assert.ok(riverDistance(f[0], f[1]) < 1);
  assert.equal(walkable(f[0], f[1]), true, "a ford can be waded");
  // a centre-line point away from every ford is water; its bank 2 m beyond the half width is dry
  const wet = riverPath.find((p) => !isFord(p[0], p[1]) && radiusOf(p[0], p[1]) < 800 && radiusOf(p[0], p[1]) > 160);
  assert.equal(walkable(wet[0], wet[1]), false, "midstream is not walkable");
  assert.equal(terrain.walkable, walkable);
  assert.equal(walkable(0, 23), true);
  assert.equal(FEATURES.radialLimit, true, "the radial limit is ON from P3-10b");
});
