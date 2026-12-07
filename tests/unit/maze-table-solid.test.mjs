import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allSolids } from "../../js/world/solids.js";
import { MAZE_HILL } from "../../js/world/landmarks/maze-hill.js";
import { distanceToCollider, PLAYER_RADIUS } from "../../js/world/layout.js";
import { createCollision } from "../../js/controls/collide.js";
import { createLandmarks, promptText } from "../../js/interact/landmarks.js";

const [x, z] = MAZE_HILL.pedestal;
const solids = allSolids();

test("toy maze table centre is inside a solid footprint", () => {
  assert.ok(solids.some((s) => distanceToCollider(s, x, z) <= 0), "the table centre must be inside a solid");
});

test("toy maze table leaves an unblocked approach with its E prompt", () => {
  const collision = createCollision(solids, { origin: [x, z], limit: 50 });
  const items = JSON.parse(readFileSync(new URL("../../data/landmarks.json", import.meta.url))).items;
  const landmarks = createLandmarks({ items, found: { has: () => true, add: () => false, list: () => [] } });
  for (const [dx, dz] of [[-1.2, 0], [1.2, 0], [0, -1.2], [0, 1.2]]) {
    const pose = { x: x + dx, z: z + dz, yaw: Math.atan2(dx, dz) };
    assert.equal(collision.blocked(pose.x, pose.z, PLAYER_RADIUS, 0), false, "can stand beside the table");
    const hit = landmarks.provider().pick(pose);
    assert.equal(hit?.id, "maze-hill");
    assert.equal(promptText(hit.ref), "E · Look at the toy maze");
  }
});
