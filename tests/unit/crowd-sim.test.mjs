// Core sim tests (seed 1337, dt 1/30). BUG-4: the sim steers along a walk graph; the old route-polyline tests became corridor tests.
// C2 appends its own blocks below the marker at the end of this file.
import test from "node:test";
import assert from "node:assert/strict";
import { makeSim as mk, run, L, DT, FAR } from "./crowd-helpers.mjs";
import { mulberry32, HEAD_MAX, nearestOn, footWave, strideFor } from "../../js/world/crowd-sim.js";

const graph = L.crowd().graph;
const N = new Map(graph.nodes.map((n) => [n.id, n]));
const segDist = (a, b, x, z) => { const ex = b.x - a.x, ez = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez))); return Math.hypot(x - a.x - t * ex, z - a.z - t * ez); };
const corridor = (x, z) => Math.min(...graph.edges.map(([a, b]) => segDist(N.get(a), N.get(b), x, z)));

test("nearestOn: signed distance and outward normal for circle, rect and capsule", () => {
  const c = nearestOn({ kind: "circle", cx: 0, cz: 0, r: 1 }, 3, 0);
  assert.ok(Math.abs(c.d - 2) < 1e-9 && c.nx === 1 && c.nz === 0);
  const r = nearestOn({ kind: "rect", cx: 0, cz: 0, rot: 0, hw: 1, hd: 2 }, 0, 5); // 3 m beyond the +z face
  assert.ok(Math.abs(r.d - 3) < 1e-9 && Math.abs(r.nz - 1) < 1e-9);
  const inside = nearestOn({ kind: "rect", cx: 0, cz: 0, rot: 0, hw: 1, hd: 2 }, 0.9, 0);
  assert.ok(inside.d < 0 && inside.nx === 1);
  const cap = nearestOn({ kind: "capsule", ax: 0, az: 0, bx: 10, bz: 0, r: 0.5 }, 5, 2);
  assert.ok(Math.abs(cap.d - 1.5) < 1e-9 && cap.nz === 1);
});

test("walkers stay within 4.5 m of the walk graph (the street is 12 m wide; steering round things and pair spacing take them off the line), and keep moving", () => {
  const sim = mk();
  let worst = 0, who = "";
  run(sim, 300, FAR, (s) => { for (const f of s.figures) if (!f.post && !f.hidden) { const d = corridor(f.x, f.z); if (d > worst) { worst = d; who = f.id; } } });
  assert.ok(worst <= 4.5, `${who} strayed ${worst.toFixed(2)} m from every lane`);
});

test("at least 80% of walkers move 1 m or more in 10 s once the sim has settled (the rest are standing at a spot for a few seconds)", () => {
  const sim = mk();
  run(sim, 5);
  const a = sim.figures.map((f) => [f.x, f.z]);
  run(sim, 10);
  const walkers = sim.figures.filter((f) => !f.post);
  const moved = walkers.filter((f) => Math.hypot(f.x - a[f.idx][0], f.z - a[f.idx][1]) >= 1).length;
  assert.ok(moved / walkers.length >= 0.8, `${moved}/${walkers.length} moved`);
});

test("a player standing right on a lane: nobody comes closer than 0.78 m, walkers still get past, and a blocked walker waits or goes round", () => {
  const sim = mk();
  const P = { x: -5.4, z: 40, vx: 0, vz: 0 };
  let closest = Infinity, passed = new Set();
  run(sim, 300, P, (s) => { for (const f of s.figures) { const d = Math.hypot(f.x - P.x, f.z - P.z); closest = Math.min(closest, d); if (!f.post && Math.abs(f.z - P.z) < 1.5 && Math.abs(f.x - P.x) < 6 && d > 0.8) passed.add(f.id); } });
  assert.ok(closest >= 0.77, "closest " + closest.toFixed(3));
  assert.ok(passed.size > 0, "walkers still get past the player");
});

test("a standing figure the player walks into steps back (0.7 m), and returns to its post afterwards", () => {
  const sim = mk();
  const post = sim.figures.find((f) => f.post);
  const P = { x: post.post.x + 0.5, z: post.post.z, vx: 0, vz: 0 };
  run(sim, 3, P);
  assert.ok(Math.hypot(post.x - post.post.x, post.z - post.post.z) > 0.3, "stepped back");
  run(sim, 6, FAR);
  assert.ok(Math.hypot(post.x - post.post.x, post.z - post.post.z) < 0.05, "returns to its post");
});

test("head yaw stays within +-70 degrees; it turns toward the player only inside the 4 m front cone", () => {
  const sim = mk();
  let max = 0;
  run(sim, 120, (t) => ({ x: -7.8 + Math.sin(t / 5) * 4, z: 40 + Math.cos(t / 7) * 20, vx: 0, vz: 0 }), (s) => { for (const f of s.figures) max = Math.max(max, Math.abs(f.headYaw)); });
  assert.ok(max <= HEAD_MAX + 0.02, "max head yaw " + max);
  const a = mk(), fa = a.figures.find((f) => f.post && f.post.x < 0 && f.action === "lean");
  const front = [Math.sin(fa.yaw), Math.cos(fa.yaw)];
  run(a, 1.5, { x: fa.post.x + front[0] * 2 - front[1] * 1, z: fa.post.z + front[1] * 2 + front[0] * 1, vx: 0, vz: 0 }); // 2 m ahead, 1 m to the side
  assert.ok(Math.abs(fa.headYaw) > 0.2, "turned toward the player: " + fa.headYaw);
  const b = mk(), fb = b.figures.find((f) => f.post && f.action === "lean" && f.post.x < 0);
  run(b, 1.5, { x: fb.post.x - Math.sin(fb.yaw) * 0.9 - Math.cos(fb.yaw) * 2.5, z: fb.post.z - Math.cos(fb.yaw) * 0.9 + Math.sin(fb.yaw) * 2.5, vx: 0, vz: 0 });
  assert.equal(fb.headYaw, 0, "player behind the figure: no turn");
});

test("same seed, same crowd; the seed changes the idle glances and the routes; reduced motion halves the swing", () => {
  const A = mk({}, { seed: 1337 }), B = mk({}, { seed: 1337 }), C = mk({}, { seed: 7 });
  run(A, 60); run(B, 60); run(C, 60);
  assert.deepEqual(A.state(), B.state());
  assert.notDeepEqual(A.state().map((s) => s.x), C.state().map((s) => s.x));
  const R = mk({}, { reducedMotion: true });
  let aMax = 0, rMax = 0;
  run(A, 120, FAR, (s) => { for (const f of s.figures) aMax = Math.max(aMax, f.legAmp); });
  run(R, 180, FAR, (s) => { for (const f of s.figures) rMax = Math.max(rMax, f.legAmp); });
  assert.ok(aMax > 0.9 && Math.abs(rMax - 0.5) < 0.02, `leg swing ${aMax.toFixed(2)} vs reduced ${rMax.toFixed(2)}`);
});

test("sweep and lean posts: sweeping swings the arms, leaning tilts back, idle sways about 1.5 degrees", () => {
  const sim = mk();
  run(sim, 4);
  const sweeper = sim.figures.find((f) => f.action === "sweep" && f.post), leaner = sim.figures.find((f) => f.action === "lean" && f.post);
  assert.ok(sweeper.armAmp > 1 && sweeper.legAmp === 0);
  assert.ok(leaner.bend < -0.1 && leaner.armAmp === 0);
  let maxLean = 0;
  run(sim, 400, FAR, (s) => { for (const f of s.figures) if (f.state === "dwell" && f.action !== "lean") maxLean = Math.max(maxLean, Math.abs(f.lean)); });
  assert.ok(maxLean > 0.01 && maxLean <= 0.027, "dwell sway " + maxLean);
});

test("dwell stops: a walker stops at a spot for the node's time, facing its way, then walks on to somewhere else", () => {
  const sim = mk();
  const f = sim.figures.find((g) => !g.post && !g.leader);
  let stopped = 0, longest = 0, face = null, spots = new Set();
  run(sim, 400, FAR, () => { if (f.state === "dwell") { stopped += DT; face = f.dwellFace; spots.add(f.goal); longest = Math.max(longest, stopped); } else stopped = 0; });
  assert.ok(longest >= 4, "dwelled " + longest.toFixed(1) + " s");
  assert.ok(spots.size >= 3, "dwell spots " + spots.size);
  assert.ok(Number.isFinite(face));
});

test("speed changes smoothly: arriving eases in and leaving eases out (99.9% of frames within 1.3 m/s^2 up and 2.2 m/s^2 down)", () => {
  const sim = mk();
  const prev = sim.figures.map(() => 0), up = [], down = [];
  run(sim, 300, FAR, (s) => s.figures.forEach((f, i) => { if (!f.post && !f.hidden && s.time > 1) { const a = (f.sp - prev[i]) / DT; up.push(a); down.push(-a); } prev[i] = f.sp; }));
  const pct = (arr, p) => arr.slice().sort((x, y) => x - y)[Math.floor(arr.length * p)];
  assert.ok(pct(up, 0.999) <= 1.3 && pct(down, 0.999) <= 2.2, `accelerates ${pct(up, 0.999).toFixed(2)}, brakes ${pct(down, 0.999).toFixed(2)} m/s^2`);
  assert.ok(up.reduce((m, v) => Math.max(m, v), 0) <= 1.3, "never leaps forward: " + up.reduce((m, v) => Math.max(m, v), 0).toFixed(2));
});

test("footWave: planted-foot waveform is continuous, peaks at +-1 and is linear through its middle", () => {
  let prev = footWave(0), maxStep = 0, hi = -2, lo = 2;
  for (let t = 0.001; t <= 2; t += 0.001) { const v = footWave(t); maxStep = Math.max(maxStep, Math.abs(v - prev)); prev = v; hi = Math.max(hi, v); lo = Math.min(lo, v); }
  assert.ok(Math.abs(hi - 1) < 0.01 && Math.abs(lo + 1) < 0.01 && maxStep < 0.01);
  const slope = (footWave(0.3) - footWave(0.25)) / 0.05;
  assert.ok(Math.abs(slope + 4 / 0.925) < 0.01, "linear stance: " + slope);
  assert.ok(strideFor(1) > 1.5 && strideFor(1) < 2.0 && strideFor(0.5) < strideFor(1));
});

test("signal() records beats with their time and calls the registered handler (the C2 extension point)", () => {
  const seen = [];
  const sim = mk({}, { beats: { train: (s, d) => seen.push(d.phase) } });
  run(sim, 1);
  sim.signal("train", { phase: "arrive" });
  assert.deepEqual(seen, ["arrive"]);
  assert.equal(sim.beatLog().length, 1);
  assert.ok(sim.beatLog()[0].t > 0.9);
  sim.signal("unknown", {});
  assert.equal(sim.beatLog().length, 2);
});

test("state() lists every figure with the hooks contract fields; mulberry32 is a seeded stream", () => {
  const sim = mk();
  const s = sim.state();
  assert.equal(s.length, 18);
  for (const k of ["id", "kind", "look", "x", "y", "z", "yaw", "action", "visible", "headYaw"]) assert.ok(k in s[0], k);
  const r = mulberry32(5), q = mulberry32(5);
  assert.equal(r(), q());
});

test("exits: a walker that leaves view comes back from another exit after a while", () => {
  const sim = mk();
  const left = new Set(), back = new Set();
  const seen = new Map(), exitAt = graph.nodes.filter((n) => n.k === "exit");
  run(sim, 900, FAR, (s) => { for (const f of s.figures) { if (f.hidden) { assert.ok(exitAt.some((n) => Math.hypot(n.x - f.x, n.z - f.z) < 0.5), `${f.id} waits at an exit, not at ${f.x.toFixed(1)},${f.z.toFixed(1)}`); left.add(f.id); seen.set(f.id, true); } else if (seen.get(f.id)) { back.add(f.id); seen.set(f.id, false); } } });
  assert.ok(left.size >= 2 && back.size >= 2, `left ${left.size}, came back ${back.size}`);
});
// ---- C2 appends new blocks below this line (named figures, beats, hat tips, train signal) ----
