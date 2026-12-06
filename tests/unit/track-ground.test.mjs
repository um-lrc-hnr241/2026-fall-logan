// One height source for the track: the train poses (biome track path), the rail mesh and the ride legs all sit about 0.15 m above the ground.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildBiome } from "../../js/world/biome.js";
import { trackPath } from "../../js/world/biome-data.js";
import { heightAt, slopeAt, radiusOf } from "../../js/world/height.js";
import { createRoute } from "../../js/train/route.js";
import { createRide } from "../../js/train/ride.js";
import { railLines, buildRailGeometry } from "../../js/train/halts.js";

const data = JSON.parse(readFileSync(new URL("../../data/train.json", import.meta.url)));
const route = createRoute(data);
const ground = (x, z) => (radiusOf(x, z) <= 150 ? 0 : heightAt(x, z));
const TOL = 0.1, WANT = 0.15;

test("track path (the train poses) is 0.15 m above the ground every 5 m, smooth across r 150", () => {
  const b = buildBiome({ tier: "high" });
  const len = b.track.length;
  let worst = 0, far = 0, prev = null;
  for (let s = 0; s <= len; s += 5) {
    const p = b.track.sample(s), e = Math.abs(p.y - (ground(p.x, p.z) + WANT));
    worst = Math.max(worst, e);
    if (radiusOf(p.x, p.z) > 300) far++;
    const r = radiusOf(p.x, p.z); if (prev !== null && r > 100 && r < 220) assert.ok(Math.abs(p.y - prev) < 0.6, `no step across r 150: ${(p.y - prev).toFixed(2)} at s ${s}`);
    prev = p.y;
  }
  assert.ok(far > 20, "samples out on the hills");
  assert.ok(worst <= TOL, `worst |y - (ground + 0.15)| = ${worst.toFixed(3)}`);
});

test("rail mesh (track + ride legs) tops sit 0.15 m above the ground", () => {
  const lines = railLines(route, trackPath);
  const g = buildRailGeometry(lines, ground), pos = g.getAttribute("position");
  let worst = 0, n = 0;
  for (let i = 0; i < pos.count; i += 7) { const x = pos.getX(i), z = pos.getZ(i); worst = Math.max(worst, Math.abs(pos.getY(i) - ground(x, z) - 0.14) - 1.7 * slopeAt(x, z, 1)); n++; } // the section is flat across: the side slope is allowed for
  assert.ok(n > 100);
  assert.ok(worst <= TOL, `rail mesh off by ${worst.toFixed(3)}`);
});

test("ride legs: every ride pose (all trips, 0.25 s steps) sits 0.15 m above the ground", () => {
  const ride = createRide(route, { heightAt: ground });
  let n = 0, worst = 0;
  for (let from = 0; from < route.stops.length; from++) for (let to = 0; to < route.stops.length; to++) {
    if (from === to || !route.planTrip(from, to)) continue;
    ride.board(from); ride.choose(to);
    for (let k = 0; k < 400 && (ride.out.phase === "departing" || ride.out.phase === "riding"); k++) {
      const o = ride.update(0.25); worst = Math.max(worst, Math.abs(o.y - (ground(o.x, o.z) + WANT))); n++;
    }
    ride.skip(); ride.getOff();
  }
  assert.ok(n > 200, "samples " + n);
  assert.ok(worst <= TOL, `ride pose off by ${worst.toFixed(3)}`);
});
