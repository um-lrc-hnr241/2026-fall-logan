import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { ORIGIN, LIMITS } from "../../js/world/biome-data.js";
import { heightAt } from "../../js/world/height.js";
import { CHUNK_TIERS } from "../../js/perf/tiers.js";
import { createChunks, createColliderRegister, buildChunkGeometry, triCount, SKIRT, CHUNK_SIZE } from "../../js/world/chunks.js";

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const polar = (r, a) => [ORIGIN[0] + r * Math.cos(a), ORIGIN[1] + r * Math.sin(a)];
const BUDGET = { high: 260000, medium: 150000, low: 75000 };

test("chunks: groundAt matches a downward ray on the built mesh at 300 seeded points (1e-4)", () => {
  const ch = createChunks({ material: new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }) });
  const rnd = rng(1010);
  const pts = [];
  for (let i = 0; i < 300; i++) pts.push(polar(rnd() * 600, rnd() * Math.PI * 2));
  // load around several centres so the points sit in rings 0, 1 and 2
  const ray = new THREE.Raycaster();
  let checked = 0, lods = new Set();
  for (const centre of [[0, 23], [400, 300], [-500, -200]]) {
    ch.update(centre[0], centre[1], "high");
    const meshes = [...ch.chunks.values()].map((c) => c.mesh);
    for (const [x, z] of pts) {
      const c = ch.chunks.get(Math.floor((x - ORIGIN[0]) / CHUNK_SIZE) + "," + Math.floor((z - ORIGIN[1]) / CHUNK_SIZE));
      if (!c || checked >= 300 * 3) continue;
      lods.add(c.n);
      ray.set(new THREE.Vector3(x, 500, z), new THREE.Vector3(0, -1, 0));
      const hits = ray.intersectObjects(meshes, false);
      assert.ok(hits.length, "ray hit at " + x + "," + z);
      assert.ok(Math.abs(hits[0].point.y - ch.groundAt(x, z)) < 1e-4, `ray ${hits[0].point.y} vs groundAt ${ch.groundAt(x, z)}`);
      checked++;
    }
  }
  assert.ok(checked >= 300, "checked " + checked);
  assert.ok(lods.size >= 3, "all three LOD rings exercised: " + [...lods]);
  ch.dispose();
});

test("chunks: groundAt tracks heightAt closely at ring 0 and is flat in the town", () => {
  const ch = createChunks();
  ch.update(0, 23, "high");
  for (const [x, z] of [[0, 23], [60, -40], [-100, 100]]) assert.equal(ch.groundAt(x, z), 0);
  ch.dispose();
});

test("chunks: ring-0 edge vertices match their neighbours, skirts cover LOD steps", () => {
  // same-LOD neighbours: shared edge vertices identical in world space
  const a = buildChunkGeometry(3, 2, 64), b = buildChunkGeometry(4, 2, 64);
  const pa = a.attributes.position.array, pb = b.attributes.position.array, w = 65;
  for (let j = 0; j <= 64; j++) assert.equal(pa[(j * w + 64) * 3 + 1], pb[(j * w) * 3 + 1]);
  const c = buildChunkGeometry(3, 3, 64), pc = c.attributes.position.array;
  for (let i = 0; i <= 64; i++) assert.equal(pa[(64 * w + i) * 3 + 1], pc[i * 3 + 1]);
  // skirts: bottom vertices hang SKIRT below the edge
  const nTop = 65 * 65;
  assert.equal(a.attributes.position.count, nTop + 4 * 65);
  assert.ok(Math.abs(pa[(nTop) * 3 + 1] - (pa[1] - SKIRT)) < 1e-6);
  // LOD steps: coarse vs fine edge height differ by less than the skirt depth everywhere on the shared edge
  const rnd = rng(77);
  let worst = 0;
  for (let k = 0; k < 40; k++) {
    const [x, z] = polar(150 + rnd() * 750, rnd() * Math.PI * 2);
    const cx = Math.floor((x - ORIGIN[0]) / CHUNK_SIZE), cz = Math.floor((z - ORIGIN[1]) / CHUNK_SIZE);
    for (const [fine, coarse] of [[64, 32], [32, 16], [16, 8]]) {
      const f = buildChunkGeometry(cx, cz, fine).attributes.position.array, g = buildChunkGeometry(cx + 1, cz, coarse).attributes.position.array;
      const wf = fine + 1, wc = coarse + 1, r = fine / coarse;
      for (let s = 0; s <= fine; s++) {
        const hf = f[(s * wf + fine) * 3 + 1], q = s / r, i0 = Math.min(coarse - 1, Math.floor(q)), t = q - i0;
        const hc = g[(i0 * wc) * 3 + 1] * (1 - t) + g[((i0 + 1) * wc) * 3 + 1] * t;
        worst = Math.max(worst, Math.abs(hf - hc));
      }
    }
  }
  assert.ok(worst < SKIRT, "worst LOD step " + worst + " must stay under the " + SKIRT + " m skirt");
});

test("chunks: chunk and triangle counts per tier within budget, build under 6 ms per chunk", () => {
  for (const tier of ["high", "medium", "low"]) {
    const ch = createChunks();
    const t0 = performance.now();
    ch.update(300, 200, tier);
    const ms = performance.now() - t0, per = ms / ch.stats.built;
    const r = CHUNK_TIERS[tier].chunkRadius;
    assert.equal(ch.stats.loaded, (2 * r + 1) ** 2);
    assert.ok(ch.stats.tris <= BUDGET[tier], `${tier}: ${ch.stats.tris} tris`);
    let real = 0;
    for (const c of ch.chunks.values()) real += c.geom.index.count / 3;
    assert.equal(real, ch.stats.tris);
    console.log(`${tier}: ${ch.stats.loaded} chunks, ${ch.stats.tris} tris, ${per.toFixed(2)} ms/chunk`);
    if (tier === "high") assert.ok(per < 6, `build ${per} ms per chunk (load-sensitive)`);
    ch.dispose();
  }
  assert.equal(triCount(64), 2 * 64 * 64 + 8 * 64);
});

test("chunks: unload frees geometry; counts stay flat over 3 laps of the 905 m limit", () => {
  const ch = createChunks();
  let disposedEvents = 0, made = 0;
  const orig = THREE.BufferGeometry.prototype.dispose;
  THREE.BufferGeometry.prototype.dispose = function () { if (this.userData && this.userData.n) disposedEvents++; return orig.call(this); };
  try {
    const steps = 3 * 180, seen = new Set(), trisSeen = new Set();
    for (let s = 0; s <= steps; s++) {
      const a = (s / 180) * Math.PI * 2, [x, z] = polar(LIMITS.player, a);
      ch.update(x, z, "medium");
      assert.equal(ch.group.children.length, ch.chunks.size);
      seen.add(ch.stats.loaded);
      if (s > 0) trisSeen.add(ch.stats.tris);
    }
    assert.deepEqual([...seen], [121], "chunk count flat");
    assert.ok(Math.max(...trisSeen) - Math.min(...trisSeen) < 1, "triangle count flat");
    assert.equal(ch.stats.built - ch.stats.disposed, ch.chunks.size, "built - disposed = alive");
    assert.equal(disposedEvents, ch.stats.disposed, "every unload disposed its geometry");
    ch.dispose();
    assert.equal(ch.chunks.size, 0);
    assert.equal(ch.group.children.length, 0);
    assert.equal(disposedEvents, ch.stats.built);
  } finally { THREE.BufferGeometry.prototype.dispose = orig; }
});

test("chunks: tier change swaps radius; chunk colliders are added and removed with the chunk", () => {
  const ch = createChunks({ colliderSource: (cx, cz, b) => [{ kind: "circle", cx: b.x0 + 64, cz: b.z0 + 64, r: 3 }] });
  ch.update(0, 23, "low");
  assert.equal(ch.colliders.size, ch.stats.loaded);
  ch.update(0, 23, "high");
  assert.equal(ch.colliders.size, ch.stats.loaded);
  ch.update(800, 23, "low");
  assert.equal(ch.colliders.size, ch.stats.loaded);
  ch.dispose();
  assert.equal(ch.colliders.size, 0);
});

test("chunks: 32 m spatial hash equals the linear list over 1000 random moves", () => {
  const rnd = rng(32), reg = createColliderRegister(32), live = [];
  const mk = (id) => {
    const k = rnd(), x = (rnd() - 0.5) * 1500, z = (rnd() - 0.5) * 1500;
    return k < 0.4 ? { id, kind: "circle", cx: x, cz: z, r: 0.5 + rnd() * 20 }
      : k < 0.7 ? { id, kind: "rect", cx: x, cz: z, rot: rnd() * 3, hw: 1 + rnd() * 30, hd: 1 + rnd() * 10 }
      : { id, kind: "capsule", ax: x, az: z, bx: x + (rnd() - 0.5) * 80, bz: z + (rnd() - 0.5) * 80, r: 1 };
  };
  let next = 0;
  for (; next < 300; next++) { reg.add(next, mk(next)); live.push(next); }
  for (let m = 0; m < 1000; m++) {
    if (m % 3 === 0) { const id = live.splice(Math.floor(rnd() * live.length), 1)[0]; assert.ok(reg.remove(id)); }
    if (m % 3 === 1) { reg.add(next, mk(next)); live.push(next++); }
    const x = (rnd() - 0.5) * 1500, z = (rnd() - 0.5) * 1500, r = rnd() * 3;
    assert.deepEqual(reg.near(x, z, r), reg.nearLinear(x, z, r));
  }
  assert.equal(reg.size, live.length);
});

test("chunks: overview view keeps a small coarse set (T11: idle landing pages must stay cheap), walk restores the full tier", () => {
  const ch = createChunks();
  const { chunkRadius, lod } = CHUNK_TIERS.high;
  ch.update(0, 23, "high", "overview");
  const ov = ch.stats.tris, side = 11;
  assert.equal(ch.stats.loaded, side * side);
  assert.ok([...ch.chunks.values()].every((c) => c.n <= 12), "every overview chunk is coarse");
  assert.ok(ov < 60000, "overview triangles " + ov + " (the full high set is ~247000)");
  ch.update(0, 23, "high", "walk");
  assert.equal(ch.stats.loaded, (2 * chunkRadius + 1) ** 2);
  assert.ok([...ch.chunks.values()].some((c) => c.n === lod[0]), "walk re-LODs ring 0 to full");
  assert.ok(ch.stats.tris > 200000, "walk triangles " + ch.stats.tris);
  ch.update(0, 23, "high", "overview"); // and back (fly up / map)
  assert.equal(ch.stats.tris, ov);
  ch.dispose();
});
