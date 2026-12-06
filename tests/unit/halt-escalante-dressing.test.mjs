// Escalante halt dressing: pieces sit on the deck, stay off the spawn spot and the walkway, and stay within the triangle budget.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as H from "../../js/train/halts.js";
import { createRoute, snapLegs } from "../../js/train/route.js";
import { walkable } from "../../js/world/height.js";
import { trackPath } from "../../js/world/biome-data.js";

const rd = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url)));
const route = createRoute(snapLegs(rd("train.json"), trackPath));
const hl = H.layoutHalts(route, (x, z) => walkable(x, z, 905), ["sweetwater"], {}).find((h) => h.id === "escalante");

test("escalanteDressing: 4-8+ pieces, under 2000 triangles, all above the deck and over the platform footprint", () => {
  const parts = H.escalanteDressing(hl, 0);
  assert.ok(parts.length >= 10);
  let tris = 0;
  const nx = Math.cos(hl.plat.rot), nz = -Math.sin(hl.plat.rot), tx = Math.sin(hl.plat.rot), tz = Math.cos(hl.plat.rot);
  for (const { geo } of parts) {
    const g = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3; tris += g;
    geo.computeBoundingBox();
    const b = geo.boundingBox, cx = (b.min.x + b.max.x) / 2 - hl.plat.cx, cz = (b.min.z + b.max.z) / 2 - hl.plat.cz;
    assert.ok(b.min.y >= H.PLAT.top - 1e-6, "piece sunk into the deck");
    assert.ok(Math.abs(cx * nx + cz * nz) <= 1.5 && Math.abs(cx * tx + cz * tz) <= 7, "piece off the platform");
  }
  assert.ok(tris <= 2000, `${tris} triangles`);
});

test("escalanteDressing: nothing within 1.2 m of the spawn spot at the platform centre, 3 m deck keeps a clear walkway", () => {
  const nx = Math.cos(hl.plat.rot), nz = -Math.sin(hl.plat.rot);
  for (const { geo } of H.escalanteDressing(hl, 0)) {
    geo.computeBoundingBox();
    const b = geo.boundingBox;
    if (b.max.y - b.min.y < 0.1) continue; // the flat edge strip
    const cx = (b.min.x + b.max.x) / 2 - hl.plat.cx, cz = (b.min.z + b.max.z) / 2 - hl.plat.cz;
    assert.ok(Math.hypot(cx, cz) > 1.2, "piece on the spawn spot");
    assert.ok(Math.abs(cx * nx + cz * nz) > 0.35 || b.min.y > 2.2, "piece in the middle of the walkway");
  }
});
