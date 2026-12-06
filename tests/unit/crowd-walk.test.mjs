// BUG-4 behaviour tests ("the townsfolk walk like people"): fail on main (fixed rectangle loops, no steering), pass on the fix.
import test from "node:test";
import assert from "node:assert/strict";
import { L, DT, FAR, BODY, obstacleList, makeSim, run } from "./crowd-helpers.mjs";
import { distanceToCollider } from "../../js/world/layout.js";
import * as simMod from "../../js/world/crowd-sim.js";
import * as shader from "../../js/style/crowd-shader.js";
const LEG_SWING = simMod.LEG_SWING ?? shader.LEG_SWING, HIP_Y = simMod.HIP_Y ?? shader.HIP_Y; // main has no twins in the sim; the shader's are the truth there

const obstacles = obstacleList();
const folkObstacle = (o, f) => o.owner === f.id || (o.type === "folk" && o.id === "folk:" + f.id);
const bodyClear = (f) => Math.min(...obstacles.filter((o) => !folkObstacle(o, f)).map((o) => distanceToCollider(o, f.x, f.z) - BODY));

test("pinned: the sim's leg constants are the shader's", () => {
  assert.equal(simMod.LEG_SWING, shader.LEG_SWING);
  assert.equal(simMod.HIP_Y, shader.HIP_Y);
});

test("300 s, no player: nobody overlaps a wall, porch post, barrel, crate, lamp, trough, well, host or standing figure", () => {
  const sim = makeSim();
  let worst = Infinity, who = "";
  run(sim, 300, FAR, (s) => { for (const f of s.figures) { if (f.hidden) continue; const c = bodyClear(f); if (c < worst) { worst = c; who = f.id; } } });
  assert.ok(worst >= -0.02, `${who} sank ${(-worst).toFixed(2)} m into an obstacle`);
});

// Check every frame, including posted/dwelling figures pushed towards walls by the player.
// Fixed world positions make this oracle runnable against the old route data on main too.
for (const [name, player] of [
  ["without player", FAR],
  ["player beside church", { x: -9.4, z: -8, vx: 0, vz: 0 }],
  ["player beside Cornerstone post", { x: 7.7, z: 31.8, vx: 0, vz: 0 }],
]) test(`600 s wall/post clearance, ${name}: every visible centre stays at least 0.4 m clear`, () => {
  const sim = makeSim();
  const solids = obstacles.filter((o) => ["building", "wall", "post"].includes(o.type));
  assert.ok(solids.length > 0, "wall/post oracle is populated");
  let worst = Infinity, detail = "", shuffles = 0;
  run(sim, 600, player, (s, t) => {
    for (const f of s.figures) {
      if (f.hidden) continue;
      if ((f.state === "post" || f.state === "dwell") && Math.hypot(f.ox || 0, f.oz || 0) > 0.1) shuffles++;
      for (const o of solids) {
        const d = distanceToCollider(o, f.x, f.z);
        if (d < worst) { worst = d; detail = `${f.id} at ${t.toFixed(2)} s beside ${o.id}`; }
      }
    }
  });
  assert.ok(worst >= 0.4 - 1e-6, `${detail}: clearance ${worst.toFixed(4)} m`);
  if (player !== FAR && L.crowd().graph) assert.ok(shuffles > 0, "player exercised the standing shuffle");
});

test("300 s, no player: no two figures (walking, standing or posted) come closer than 0.6 m", () => {
  const sim = makeSim();
  let min = Infinity;
  run(sim, 300, FAR, (s) => { for (const a of s.figures) for (const b of s.figures) if (a.idx < b.idx && !a.hidden && !b.hidden) min = Math.min(min, Math.hypot(a.x - b.x, a.z - b.z)); });
  assert.ok(min >= 0.6 - 0.01, "closest pair " + min.toFixed(2) + " m");
});

function walkThrough(path) { // a player moving at 2.5 m/s through the middle of the crowd; returns the closest any figure got
  const sim = makeSim();
  run(sim, 20);
  let min = Infinity;
  const P = path();
  run(sim, 90, (t) => P(t), (s, t) => { const p = P(t); for (const f of s.figures) if (!f.hidden) min = Math.min(min, Math.hypot(f.x - p.x, f.z - p.z)); });
  return min;
}
const along = (x0, z0, x1, z1, v = 2.5) => () => { const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len; return (t) => { const s = (v * t) % (2 * len), d = s < len ? s : 2 * len - s, dir = s < len ? 1 : -1; return { x: x0 + ux * d, z: z0 + uz * d, vx: ux * v * dir, vz: uz * v * dir }; }; };
test("the player walking at 2.5 m/s up the west boardwalk, up the street, and across it: no figure within 0.7 m of the player", () => {
  const cases = { "up the west side": along(-6.6, 84, -6.6, 14), "up the east side": along(6.6, 14, 6.6, 84), "up the street": along(-2, 84, -2, 14), "across": along(-6, 45, 6, 45) };
  for (const [name, mk] of Object.entries(cases)) { const min = walkThrough(mk); assert.ok(min >= 0.7 - 0.02, `${name}: closest figure ${min.toFixed(2)} m`); }
});

test("a player standing in a walker's way (a lane, a boardwalk): nobody within 0.7 m, and the walkers still get by", () => {
  for (const P of [{ x: -5.4, z: 40 }, { x: 5.4, z: 60 }, { x: -7.3, z: 28 }]) {
    const sim = makeSim();
    let min = Infinity;
    run(sim, 240, { ...P, vx: 0, vz: 0 }, (s) => { for (const f of s.figures) if (!f.hidden) min = Math.min(min, Math.hypot(f.x - P.x, f.z - P.z)); });
    assert.ok(min >= 0.7 - 0.02, `at ${P.x},${P.z}: ${min.toFixed(2)} m`);
  }
});

const polyline = (sim, secs) => { // per figure: [{t, x, z, yaw, sp}]
  const tr = sim.figures.map(() => []);
  run(sim, secs, FAR, (s, t) => s.figures.forEach((f, i) => tr[i].push({ t, x: f.x, z: f.z, yaw: f.yaw, hidden: f.hidden })));
  return tr;
};

test("smooth motion: yaw rate <= 200 deg/s, facing the direction of travel (within 20 degrees) and acceleration <= 3 m/s^2 for 99.9% of moving frames (the hard-gap shoves of a jam are the rest)", () => {
  const tr = polyline(makeSim(), 300);
  let maxRate = 0; const acc = [], crab = [];
  tr.forEach((q) => {
    for (let i = 2; i < q.length; i++) {
      const a = q[i - 2], b = q[i - 1], c = q[i];
      if (a.hidden || b.hidden || c.hidden || Math.hypot(c.x - b.x, c.z - b.z) > 1 || Math.hypot(b.x - a.x, b.z - a.z) > 1) continue; // a respawn jump is not motion
      maxRate = Math.max(maxRate, Math.abs(Math.atan2(Math.sin(c.yaw - b.yaw), Math.cos(c.yaw - b.yaw))) / DT);
      const vx = (c.x - b.x) / DT, vz = (c.z - b.z) / DT, sp = Math.hypot(vx, vz);
      if (sp > 0.3) crab.push(Math.abs(Math.atan2(Math.sin(Math.atan2(vx, vz) - c.yaw), Math.cos(Math.atan2(vx, vz) - c.yaw))));
      acc.push(Math.hypot(vx - (b.x - a.x) / DT, vz - (b.z - a.z) / DT) / DT);
    }
  });
  const pct = (arr, p) => arr.slice().sort((x, y) => x - y)[Math.floor(arr.length * p)];
  const deg = (r) => (r * 180) / Math.PI;
  assert.ok(maxRate <= (200 * Math.PI) / 180, "yaw rate " + deg(maxRate).toFixed(0) + " deg/s");
  assert.ok(deg(pct(crab, 0.995)) <= 20, "99.5th percentile of heading vs travel " + deg(pct(crab, 0.995)).toFixed(0) + " deg");
  assert.ok(pct(acc, 0.999) <= 3.0, "99.9th percentile acceleration " + pct(acc, 0.999).toFixed(2) + " m/s^2");
  assert.ok(pct(acc, 0.9999) <= 25, "99.99th percentile acceleration " + pct(acc, 0.9999).toFixed(1) + " m/s^2 (a brief shove from the hard gap may exceed 2, never for more than a few frames)");
});

test("variety: speeds spread by >= 0.3 m/s; each walker has >= 3 distinct dwell spots; no two walkers share 6 destinations in a row", () => {
  const sim = makeSim();
  const spots = new Map(sim.figures.map((f) => [f.id, new Set()]));
  const speeds = [];
  run(sim, 900, FAR, (s) => { for (const f of s.figures) if (f.state === "dwell" && f.dwellKey !== undefined) spots.get(f.id).add(f.dwellKey); });
  // Use the configured role: a follower may leave a blocked pair late in this run,
  // so it has spent part of the observation sharing its partner's itinerary.
  const followers = new Set(L.crowd().figures.filter((f) => f.with).map((f) => f.id));
  const walkers = sim.figures.filter((f) => !f.post && !followers.has(f.id));
  walkers.forEach((f) => speeds.push(f.speed));
  assert.ok(Math.max(...speeds) - Math.min(...speeds) >= 0.3, "speeds " + speeds.join(","));
  const seqs = new Map();
  for (const f of walkers) {
    const goals = f.goals || [];
    assert.ok(new Set(goals).size >= 3, `${f.id} visited ${new Set(goals).size} distinct places`);
    for (let i = 0; i + 6 <= goals.length; i++) { const k = goals.slice(i, i + 6).join(">"); assert.ok(!seqs.has(k) || seqs.get(k) === f.id, `${f.id} and ${seqs.get(k)} share ${k}`); seqs.set(k, f.id); }
  }
});

test("variety: on each side of the street at most 70% of walking time is spent heading the same way (north or south)", () => {
  const sim = makeSim();
  const tally = { W: [0, 0], E: [0, 0] };
  const last = sim.figures.map((f) => [f.x, f.z]);
  run(sim, 600, FAR, (s) => s.figures.forEach((f, i) => {
    const vz = (f.z - last[i][1]) / DT, onStreet = f.z > 16;
    last[i] = [f.x, f.z];
    if (f.post || f.hidden || !onStreet || Math.abs(vz) < 0.4 || Math.abs(f.x) < 4) return;
    tally[f.x < 0 ? "W" : "E"][vz < 0 ? 0 : 1]++;
  }));
  for (const side of ["W", "E"]) { const [n, s] = tally[side], share = Math.max(n, s) / (n + s); assert.ok(n + s > 500 && share <= 0.7, `${side}: north ${n} south ${s} (${(share * 100).toFixed(0)}% one way)`); }
});

test("feet: the standing foot does not skate (<= 0.15 m/s over the planted part of each step) and the cycle follows distance travelled", () => {
  const sim = makeSim();
  const f = sim.figures.find((g) => !g.post && !g.leader);
  let prev = null, bad = 0, n = 0, worst = 0;
  const foot = (g) => HIP_Y * Math.sin(g.legAmp * LEG_SWING * Math.sin(g.phase)); // forward reach of the leg that swings with +sin
  run(sim, 400, FAR, (s) => {
    if (f.hidden) { prev = null; return; }
    const cur = { x: f.x, z: f.z, reach: foot(f), amp: f.legAmp };
    if (prev && Math.abs(cur.amp - prev.amp) < 0.002) {
      const v = ((cur.x - prev.x) * Math.sin(f.yaw) + (cur.z - prev.z) * Math.cos(f.yaw)) / DT;
      const dReach = (cur.reach - prev.reach) / DT; // the foot's motion relative to the body, along the heading
      const reachMax = HIP_Y * Math.sin(f.legAmp * LEG_SWING);
      if (v > 0.5 && dReach < -0.3 * v && Math.abs(cur.reach) < 0.8 * reachMax) { const ground = v + dReach; n++; worst = Math.max(worst, Math.abs(ground)); if (Math.abs(ground) > 0.15) bad++; } // stance
    }
    prev = cur;
  });
  assert.ok(n > 200, "stance samples " + n);
  assert.ok(bad / n < 0.02, `${bad}/${n} stance samples skated, worst ${worst.toFixed(2)} m/s`);
});

test("people stay inside the town bounds and off the railway at every time step", () => {
  const sim = makeSim();
  run(sim, 600, FAR, (s) => { for (const f of s.figures) { assert.ok(f.x > L.bounds.x[0] && f.x < L.bounds.x[1] && f.z > L.bounds.z[0] && f.z < L.bounds.z[1], `${f.id} left the town at ${f.x},${f.z}`); assert.ok(f.x < 50, `${f.id} at the station`); } });
});

for (const seed of [1337, 99]) test(`with a player standing on a boardwalk, nobody stays stuck standing for more than 12 s while walking (seed ${seed})`, () => {
  const sim = makeSim({ seed });
  const still = sim.figures.map(() => 0), last = sim.figures.map((f) => [f.x, f.z]);
  let longest = 0, who = "";
  const P = { x: -7.3, z: 28, vx: 0, vz: 0 };
  run(sim, 300, P, (s) => s.figures.forEach((f, i) => {
    const v = Math.hypot(f.x - last[i][0], f.z - last[i][1]) / DT; last[i] = [f.x, f.z];
    if (!f.post && !f.hidden && f.state === "walk" && v < 0.1) still[i] += DT; else still[i] = 0;
    if (still[i] > longest) { longest = still[i]; who = f.id; }
  }));
  assert.ok(longest < 12, `${who} stood still while 'walking' for ${longest.toFixed(1)} s`);
});
