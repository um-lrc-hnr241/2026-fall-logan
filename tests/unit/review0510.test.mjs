import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { personApproach } from "../../js/map/people.js";
import { allSolids } from "../../js/world/solids.js";
import { distanceToCollider } from "../../js/world/layout.js";
import { buildLocations, initLocations } from "../../js/ui/locations.js";
import { TRAILS, TRAIL_MAX_EDGE, TOWN_BOX, trailDistance } from "../../js/world/trails.js";
import { createCrowd } from "../../js/world/crowd.js";
import { L } from "./crowd-helpers.mjs";
import { makeDoc } from "./interact-fakedom.mjs";

const cast = JSON.parse(readFileSync(new URL("../../data/cast.json", import.meta.url))).figures;

test("review0510: Mesa arrivals clear walls and furniture by the player radius", () => {
  for (const id of ["ford", "bernard", "elsie", "theresa", "hale", "stubbs"]) {
    const f = cast.find((f) => f.id === id);
    const pose = personApproach({ x: f.anchor[0], z: f.anchor[1], yaw: f.face * Math.PI / 180 });
    for (const s of allSolids()) assert.ok(distanceToCollider(s, pose.x, pose.z) >= 0.4, `${id} intersects ${s.id}`);
  }
});

test("review0510: Locations forwards an extra clearance test to person arrivals", () => {
  const fig = { id: "test", x: 0, z: 120, yaw: 0 };
  const [entry] = buildLocations({ figures: [fig], walkable: () => true, clear: (x, z) => z < 120 });
  assert.ok(entry.pose.z < 120, "arrival must respect the caller's obstacles");
});

function menuDoc() {
  const doc = makeDoc(), create = doc.createElement;
  doc.createElement = (tag) => {
    const n = create(tag);
    n.querySelector = () => null;
    n.blur = () => { doc.activeElement = doc.body; };
    return n;
  };
  doc.body.classList = { add() {}, remove() {} };
  return doc;
}

test("review0510: Locations meets a walker at its live position and yaw", async (t) => {
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (url) => ({ ok: true, json: async () => url.includes("cast") ? { figures: [cast[0]] } : { stops: [] } });
  t.after(() => { globalThis.fetch = oldFetch; });
  const fig = { id: cast[0].id, x: 0, z: 120, yaw: 0 };
  let arrived;
  const app = { mode: { current: "WALK" }, controls: { setPose: (p) => { arrived = p; }, input: { on: () => () => {} } }, world: { crowd: { namedFigures: () => [fig] } } };
  const menu = initLocations(app, { doc: menuDoc(), win: {} });
  t.after(() => menu.dispose());
  assert.equal(menu.open(), true);
  await new Promise((resolve) => setImmediate(resolve));
  const stale = menu.all().find((p) => p.kind === "person").pose;
  Object.assign(fig, { x: 30, z: 130, yaw: Math.PI / 2 });
  assert.equal(menu.travel("person:" + fig.id), true);
  assert.notDeepEqual(arrived, stale);
  assert.deepEqual(arrived, personApproach(fig));
});

const segmentDistance = (x, z, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};
test("review0510: wide trail queries match a brute-force oracle on both sides", () => {
  let checked = 0;
  for (const trail of TRAILS) for (const p of trail.pts) for (const [dx, dz] of [[-10, 0], [0, -10], [10, 0], [0, 10]]) {
    const x = p[0] + dx, z = p[1] + dz;
    if (x > TOWN_BOX.x0 && x < TOWN_BOX.x1 && z > TOWN_BOX.z0 && z < TOWN_BOX.z1) continue;
    let expected = Infinity;
    for (const t of TRAILS) for (let i = 1; i < t.pts.length; i++) expected = Math.min(expected, segmentDistance(x, z, t.pts[i - 1], t.pts[i]));
    if (expected > TRAIL_MAX_EDGE) continue;
    assert.ok(Math.abs(trailDistance(x, z, TRAIL_MAX_EDGE) - expected) < 1e-7, `wide trail missed at ${x},${z}`);
    checked++;
  }
  assert.ok(checked > 100);
});

test("review0510: broom storage is reused and public snapshots are independent", () => {
  const crowd = createCrowd({ mode: { current: "WALK" } }, L, "high");
  assert.equal(typeof crowd._broomArray, "function", "storage identity must be inspectable");
  const storage = crowd._broomArray();
  for (let i = 0; i < 3; i++) {
    crowd.update(1 / 30, { x: 0, z: 85 });
    assert.equal(crowd._broomArray(), storage);
    const snapshot = crowd.brooms();
    assert.deepEqual(snapshot, storage);
    snapshot.push("not-a-sweeper");
    assert.ok(!crowd.brooms().includes("not-a-sweeper"));
  }
});

test("review0510: no-sweeper crowds skip the broom scan", () => {
  const data = L.crowd();
  const layout = Object.create(L);
  layout.crowd = () => ({ ...data, figures: data.figures.filter((f) => !f.post || f.post[3] !== "sweep") });
  const crowd = createCrowd({ mode: { current: "WALK" } }, layout, "high");
  let reads = 0;
  for (const f of crowd.sim.figures) Object.defineProperty(f, "broom", { configurable: true, get() { reads++; return false; } });
  crowd.holdUpdate(1 / 30, { x: 0, z: 85 }, []); // writes state without advancing the simulation
  assert.equal(reads, crowd.sim.figures.length, "only the state texture loop reads broom flags");
  assert.deepEqual(crowd.brooms(), []);
  assert.equal(crowd.broomMesh.visible, false);
});
