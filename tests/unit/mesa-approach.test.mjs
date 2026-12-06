// loc-mesa: fast travel to every Mesa staff member (Locations menu, region map pins) must never land inside a Mesa wall or piece of furniture.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { personApproach } from "../../js/map/people.js";
import { mesaRects, MESA } from "../../js/world/landmarks/mesa-plan.js";

const cast = JSON.parse(readFileSync(new URL("../../data/cast.json", import.meta.url), "utf8")).figures;
const inBox = (f) => { const [x, z] = f.anchor || [f.x, f.z]; return Math.abs(x - MESA.x) < MESA.w / 2 && Math.abs(z - MESA.z) < MESA.d / 2; };
const staff = cast.filter(inBox);
const inRect = (r, x, z, m) => Math.hypot(Math.max(Math.abs(x - r.x) - r.w / 2, 0), Math.max(Math.abs(z - r.z) - r.d / 2, 0)) < m - 1e-9; // Euclidean, like solidsClear

test("the lab has staff in the cast", () => assert.ok(staff.length >= 6, "found " + staff.length));
for (const f of staff) {
  test("approach to " + f.id + " is outside every Mesa rect (0.4 m), at any facing", () => {
    const [ax, az] = f.anchor || [f.x, f.z];
    for (let deg = 0; deg < 360; deg += 15) {
      const a = personApproach({ x: ax, z: az, yaw: (deg * Math.PI) / 180 });
      for (const r of mesaRects()) assert.ok(!inRect(r, a.x, a.z, 0.4), `${f.id} yaw ${deg}: (${a.x.toFixed(1)},${a.z.toFixed(1)}) inside ${r.id}`);
    }
  });
}
