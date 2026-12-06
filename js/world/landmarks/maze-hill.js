// js/world/landmarks/maze-hill.js (P3-15a): the pieces added to the existing Maze hill (the hill and its ring inlay stay in biome-kit):
// a wooden toy-maze table with a raised concentric maze on top at the foot and a ring of eight cairn stones around the hill. R4 budget: 520 tris.
import { heightAt } from "../height.js";
import { box, rock, flat, rng, footprint, groundMin, piece, conform } from "./parts.js";
import { LANDMARKS } from "../biome-data.js";

const H = LANDMARKS.mazeHill;
export const MAZE_HILL = Object.freeze({ id: "maze-hill", x: H.x, z: H.z, r: H.r, pedestal: [H.x - H.r - 3.5, H.z + 3], budget: 520 });
const STONE = 0x7e7a72, DARK = 0x4a4640, WOOD = 0x5c4630, SAND = 0xa8946a, FLOOR = 0x2c231a;

export function buildMazeHill() {
  const pcs = [], R = rng(31), [px, pz] = MAZE_HILL.pedestal;
  { // low wide wooden table; its top is a labyrinth of raised concentric square walls, each ring with a gap (the Westworld maze toy)
    const W = 1.4, foot = footprint(px, pz, W, W), y = groundMin(foot) - 0.05, topY = y + 0.5, t = 0.07, wh = 0.13;
    const walls = [];
    const add = (x0, z0, x1, z1) => walls.push(box(x1 - x0, wh, z1 - z0, px + (x0 + x1) / 2, topY, pz + (z0 + z1) / 2, SAND));
    // [half-size, side with the gap]: gaps alternate sides so the path winds inward; 0 = north, 1 = east, 2 = south, 3 = west
    for (const [h, gap] of [[0.6, 2], [0.45, 0], [0.3, 3], [0.15, 1]]) {
      const sides = [[-h, -h, h, -h + t], [h - t, -h, h, h], [-h, h - t, h, h], [-h, -h, -h + t, h]];
      sides.forEach(([x0, z0, x1, z1], i) => {
        if (i !== gap) return add(x0, z0, x1, z1);
        const g = 0.14; // doorway: keep the two ends of the gapped side, leave the middle open
        if (i % 2 === 0) { add(x0, z0, -g, z1); add(g, z0, x1, z1); } else { add(x0, z0, x1, -g); add(x0, g, x1, z1); }
      });
    }
    add(-0.04, -0.04, 0.04, 0.04); // the centre of the maze
    pcs.push(piece("pedestal", [
      conform(box(W, 0.35 + 0.3, W, px, y - 0.3, pz, WOOD)),
      box(W - 0.1, 0.15, W - 0.1, px, y + 0.35, pz, DARK),
      flat(px - 0.66, pz - 0.66, px + 0.66, pz + 0.66, topY + 0.005, FLOOR),
      ...walls,
    ], px, pz, y, foot));
  }
  for (let i = 0; i < 8; i++) { // cairn ring at the foot of the hill
    const a = (i / 8) * Math.PI * 2 + 0.2, r = MAZE_HILL.r + 6, x = MAZE_HILL.x + r * Math.cos(a), z = MAZE_HILL.z + r * Math.sin(a), y = heightAt(x, z) - 0.05;
    pcs.push(piece(`cairn-${i}`, rock(0.7 + R() * 0.3, 0.9 + R() * 0.5, x, y, z, i % 2 ? STONE : DARK, R() * 3), x, z, y, [[x, z]]));
  }
  return pcs;
}
