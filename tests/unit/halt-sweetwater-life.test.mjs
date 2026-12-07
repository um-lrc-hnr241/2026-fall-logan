// Sweetwater station more-life dressing: within the +4000 triangle cap, nothing on the platform walkway or the rails, no NaN geometry.
import test from "node:test";
import assert from "node:assert/strict";
import { sweetwaterHaltLife } from "../../js/world/landmarks/sweetwater-halt-life.js";

test("sweetwater dressing: budget, clear walkway and rails", () => {
  const geos = sweetwaterHaltLife();
  let tris = 0, minX = Infinity;
  for (const g of geos) {
    const p = g.getAttribute("position");
    tris += p.count / 3;
    for (let i = 0; i < p.count; i++) {
      assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)));
      const x = p.getX(i), z = p.getZ(i);
      if (z > 42 && z < 78 && x > 59.6 && x < 65.5) assert.fail(`piece in the rail corridor at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
  console.log("sweetwater life tris", tris);
  assert.ok(tris >= 2000 && tris <= 4000, `tris ${tris}`);
});
