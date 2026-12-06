import { snapLegs, distToLine } from "../../js/train/route.js";
import { layoutHalts, PLAT, railLines } from "../../js/train/halts.js";
import { walkable, riverDistance, riverWidthAt, heightAt, radiusOf } from "../../js/world/height.js";
import { trackPath, BUTTES, NEAR_MESAS } from "../../js/world/biome-data.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRoute } from "../../js/train/route.js";
import { createRide } from "../../js/train/ride.js";

const data = JSON.parse(readFileSync(new URL("../../data/train.json", import.meta.url)));
const route = createRoute(data);
const sw = route.stopIndex("sweetwater");
const stopAt = (i) => [route.stops[i].x, route.stops[i].z];
const near = (o, i) => Math.hypot(o.x - route.stops[i].x, o.z - route.stops[i].z) < 1e-6;

function trip(dest, dt = 0.05) {
  const r = createRide(route);
  r.board("sweetwater"); r.choose(dest);
  const trace = [];
  let t = 0;
  while (r.out.phase !== "arrived" && t < 200) { r.update(dt); t += dt; trace.push([r.out.x, r.out.z, r.out.h, r.out.seat.x, r.out.seat.z, r.out.timeLeft]); }
  return { r, t, trace };
}

test("direct trip: time = hold + leg duration, ends at the destination stop", () => {
  const { r, t } = trip("pariah");
  const leg = route.legs.find((l) => l.a === sw && l.b === route.stopIndex("pariah"));
  assert.ok(Math.abs(t - (data.ride.hold + leg.duration)) < 0.1, `${t}`);
  assert.ok(near(r.out, route.stopIndex("pariah")));
});

test("multi-leg trip total = sum of legs, passes through the middle stop", () => {
  const dest = route.stopIndex("endline");
  const plan = route.planTrip(sw, dest);
  assert.equal(plan.length, 2);
  const sum = plan.reduce((a, e) => a + route.legs[e.leg].duration, 0);
  const r = createRide(route);
  r.board(sw); r.choose(dest);
  assert.ok(Math.abs(r.out.total - sum) < 1e-9);
  const { t, trace } = trip("endline");
  assert.ok(Math.abs(t - (data.ride.hold + sum)) < 0.1);
  const [px, pz] = stopAt(route.stopIndex("pariah"));
  assert.ok(trace.some((p) => Math.hypot(p[0] - px, p[1] - pz) < 8)); // passed Pariah without needing to halt
});

test("every stop is reachable from every stop", () => {
  for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) if (a !== b) {
    const r = createRide(route); r.board(a); assert.ok(r.choose(b)); r.skip();
    assert.equal(r.out.phase, "arrived"); assert.ok(near(r.out, b));
  }
});

test("skip lands at the destination at once; getOff returns to idle", () => {
  const r = createRide(route);
  r.board(sw); r.choose("escalante"); r.update(3); assert.equal(r.out.phase, "riding");
  assert.ok(r.skip());
  assert.equal(r.out.phase, "arrived"); assert.equal(r.out.stop, route.stopIndex("escalante")); assert.equal(r.out.timeLeft, 0);
  assert.ok(near(r.out, route.stopIndex("escalante")));
  assert.ok(r.getOff()); assert.equal(r.out.phase, "idle");
});

test("cancel works while choosing and departing, not while riding", () => {
  const r = createRide(route);
  r.board(sw); assert.ok(r.cancel()); assert.equal(r.out.phase, "idle");
  r.board(sw); r.choose("mudas"); r.update(0.5); assert.equal(r.out.phase, "departing");
  assert.ok(r.cancel()); assert.equal(r.out.phase, "idle");
  r.board(sw); r.choose("mudas"); r.update(2); assert.equal(r.out.phase, "riding");
  assert.equal(r.cancel(), false); assert.equal(r.out.phase, "riding");
});

test("bad input is refused", () => {
  const r = createRide(route);
  assert.equal(r.choose("pariah"), false);
  r.board(sw); assert.equal(r.board(sw), false); assert.equal(r.choose(sw), false); assert.equal(r.choose("nowhere"), false);
  assert.equal(r.destinations().length, 5);
});

test("no NaN, timeLeft falls monotonically, deterministic, frame-size independent", () => {
  const a = trip("forlorn", 0.016), b = trip("forlorn", 0.016), c = trip("forlorn", 0.25);
  assert.deepEqual(a.trace, b.trace);
  let prev = Infinity;
  for (const p of a.trace) { for (const v of p) assert.ok(Number.isFinite(v)); assert.ok(p[5] <= prev + 1e-9); prev = p[5]; }
  assert.ok(Math.abs(a.r.out.total - c.r.out.total) < 1e-9);
  assert.deepEqual([a.r.out.x, a.r.out.z], [c.r.out.x, c.r.out.z]);
});

test("heightAt puts the seat above the ground", () => {
  const r = createRide(route, { heightAt: () => 2 });
  r.board(sw); assert.ok(Math.abs(r.out.y - 2.15) < 1e-9); assert.ok(r.out.seat.y > r.out.y);
});

// P3-16b: the ride lines follow the real track, every leg SEGMENT (sampled every 5 m, not just the points) is dry walkable ground,
// and the halts have a platform a player can stand on at least 3.5 m from the rails.

const legsData = JSON.parse(readFileSync(new URL("../../data/train.json", import.meta.url)));
const legsSnapped = snapLegs(legsData, trackPath);
const legsRoute = createRoute(legsSnapped);
const okAt = (x, z) => walkable(x, z, 905);

test("snapLegs: the four track legs are re-cut from the real line and still start and end on their stops", () => {
  const o = { x: 0, z: 0, h: 0 };
  for (const l of legsRoute.legs) {
    const a = legsRoute.stops[l.a], b = legsRoute.stops[l.b];
    legsRoute.sampleLeg(l.id, 0, false, o); assert.ok(Math.hypot(o.x - a.x, o.z - a.z) < 1e-6);
    legsRoute.sampleLeg(l.id, l.length, false, o); assert.ok(Math.hypot(o.x - b.x, o.z - b.z) < 1e-6);
  }
  const onTrack = legsRoute.legs.filter((l) => l.pts.length > 6 || l.pts.every((p) => distToLine(trackPath, p[0], p[1]) < 0.01));
  assert.ok(onTrack.length >= 4, "track legs re-cut: " + onTrack.length);
  for (const l of legsRoute.legs.slice(0, 4)) for (const p of l.pts) assert.ok(distToLine(trackPath, p[0], p[1]) < 0.01, `leg ${l.id} off the track`);
  assert.ok(legsRoute.legs[4].pts.some((p) => distToLine(trackPath, p[0], p[1]) > 50), "the spur keeps its own points");
});

test("every leg segment, sampled every 5 m, is walkable ground clear of the river", () => {
  const o = { x: 0, z: 0, h: 0 };
  for (const l of legsData.legs.map((_, i) => legsRoute.legs[i])) {
    for (let s = 0; s <= l.length; s += 5) {
      legsRoute.sampleLeg(l.id, s, false, o);
      assert.ok(radiusOf(o.x, o.z) <= 880, `leg ${l.id} s=${s} radius`);
      assert.ok(okAt(o.x, o.z), `leg ${l.id} s=${s.toFixed(0)} (${o.x.toFixed(0)},${o.z.toFixed(0)}) not walkable`);
      assert.ok(riverDistance(o.x, o.z) > riverWidthAt(o.x, o.z) * 0.5 + 6, `leg ${l.id} s=${s.toFixed(0)} in the river`);
    }
  }
});

test("the spur and every halt stay clear of buttes and mesas", () => {
  const o = { x: 0, z: 0, h: 0 };
  for (const l of legsRoute.legs) for (let s = 0; s <= l.length; s += 5) {
    legsRoute.sampleLeg(l.id, s, false, o);
    for (const b of [...BUTTES, ...NEAR_MESAS]) assert.ok(Math.hypot(o.x - b.x, o.z - b.z) > b.r + 12, `leg ${l.id} s=${s} near ${b.id}`);
  }
});

test("halts: every non-Sweetwater stop has a walkable platform and a stand spot at least 3.5 m from the centreline", () => {
  const halts = layoutHalts(legsRoute, okAt);
  assert.equal(halts.length, 5);
  for (const h of halts) {
    assert.ok(h.walkable, h.id);
    const d = Math.hypot(h.stand.x - h.x, h.stand.z - h.z);
    assert.ok(d >= 3.5 && Math.abs(d - PLAT.off) < 1e-6, `${h.id} ${d}`);
    let near = Infinity;
    for (const l of legsRoute.legs) for (let s = 0; s <= l.length; s += 2) { const o = { x: 0, z: 0, h: 0 }; legsRoute.sampleLeg(l.id, s, false, o); near = Math.min(near, Math.hypot(o.x - h.stand.x, o.z - h.stand.z)); }
    assert.ok(near >= 3.5, `${h.id} stand is ${near.toFixed(1)} m from a rail line`);
    assert.ok(Number.isFinite(h.stand.yaw));
  }
});

test("rail lines cover the whole track and the spur, and sampleExt keeps going straight past a leg end", () => {
  const lines = railLines(legsRoute, trackPath);
  assert.ok(lines.length >= 2 && lines[0] === trackPath);
  const spur = lines.slice(1).flat();
  assert.ok(spur.length > 50 && spur.every((p) => distToLine(trackPath, p[0], p[1]) > 2.5));
  const o = { x: 0, z: 0, h: 0 }, e = { x: 0, z: 0, h: 0 };
  legsRoute.sampleLeg(2, 0, false, o);
  legsRoute.sampleExt(2, -10, false, e);
  assert.ok(Math.abs(Math.hypot(e.x - o.x, e.z - o.z) - 10) < 1e-9 && e.h === o.h);
});

test("legsRide.out carries the leg, arc distance and direction while riding; board takes a heading; choose turns the train", () => {
  const legsRide = createRide(legsRoute, { heightAt });
  assert.ok(legsRide.board(legsRoute.stopIndex("sweetwater"), 0));
  assert.equal(legsRide.out.legId, -1);
  assert.ok(legsRide.choose(legsRoute.stopIndex("mudas")));
  assert.ok(Math.abs(Math.abs(legsRide.out.h) - Math.PI) < 0.5, "faces north: " + legsRide.out.h);
  legsRide.update(2);
  assert.equal(legsRide.out.phase, "riding");
  legsRide.update(3);
  assert.ok(legsRide.out.legId >= 0 && legsRide.out.s > 0 && legsRide.out.rev === true);
  legsRide.skip();
  assert.equal(legsRide.out.phase, "arrived");
  assert.ok(Math.abs(legsRide.out.s - legsRoute.legs[legsRide.out.legId].length) < 1e-6);
});
