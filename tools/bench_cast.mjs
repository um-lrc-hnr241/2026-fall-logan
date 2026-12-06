// cast27 perf harness: crowd.update (sim step + state texture + colliders) with the first 10 vs all 27 named figures.
// Run: node --import ./tests/contract/register.mjs tools/bench_cast.mjs
import { readFileSync } from "node:fs";
import { L } from "../tests/unit/crowd-helpers.mjs";
import { createCrowd } from "../js/world/crowd.js";
const cast = JSON.parse(readFileSync(new URL("../data/cast.json", import.meta.url), "utf8")).figures;
function run(n, pos) {
  const app = { mode: { current: "WALK" } };
  const crowd = createCrowd(app, L, "high");
  crowd.addNamed(cast.slice(0, n));
  const p = { x: pos[0], z: pos[1] };
  for (let i = 0; i < 300; i++) crowd.update(1 / 60, p); // warm up
  const N = 3000, t0 = performance.now();
  for (let i = 0; i < N; i++) crowd.update(1 / 60, p);
  const ms = (performance.now() - t0) / N;
  return { ms, tris: crowd.stats().tris };
}
for (const [label, pos] of [["player in town (0, 40)", [0, 40]], ["player at the Mesa site (-250, -150)", [-250, -150]], ["player far east (800, 0)", [800, 0]]]) {
  const a = run(10, pos), b = run(27, pos);
  console.log(`${label}: 10 figures ${(a.ms * 1000).toFixed(1)} us/frame (${a.tris} tris); 27 figures ${(b.ms * 1000).toFixed(1)} us/frame (${b.tris} tris)`);
}
