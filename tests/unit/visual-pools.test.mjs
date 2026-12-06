import test from "node:test";
import assert from "node:assert/strict";
import { makePools, poolColor, GROUND_POOL_Y } from "../../js/world/pools.js";

test("ground light continues onto rotated decks without extending onto walls; visited spill dims", () => {
  const deck = { x: 10, z: 20, rot: Math.PI / 2, w: 6, z0: 4, z1: 6.8 };
  const pools = makePools([{ x: 16, z: 20, r: 3, y: GROUND_POOL_Y }], [deck]);
  const spill = pools.children.find((m) => m.name === "deck-pool-spill");
  assert.ok(spill);
  const pos = spill.geometry.getAttribute("position"), uv = spill.geometry.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Math.abs(pos.getY(i) - 0.195) < 1e-6);
    const localX = -(pos.getZ(i) - deck.z), localZ = pos.getX(i) - deck.x;
    assert.ok(Math.abs(localX) <= deck.w / 2 + 1e-6);
    assert.ok(localZ >= deck.z0 - 1e-6 && localZ <= deck.z1 + 1e-6);
    assert.ok(Math.abs(uv.getX(i) - (0.5 + (pos.getX(i) - 16) / 6)) < 1e-6);
  }
  const dim = poolColor(true);
  pools.userData.setDeckColor(0, dim);
  const colors = spill.geometry.getAttribute("color");
  for (let i = 0; i < colors.count; i++) assert.ok(Math.abs(colors.getX(i) - dim.r) < 1e-6);
});

test("door pools already above the deck do not gain a second light patch", () => {
  const pools = makePools([{ x: 0, z: 5, r: 3 }], [{ x: 0, z: 0, rot: 0, w: 6, z0: 4, z1: 6.8 }]);
  assert.equal(pools.children.length, 0);
});
