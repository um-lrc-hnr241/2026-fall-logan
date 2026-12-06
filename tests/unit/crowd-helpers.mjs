// Shared by the crowd unit tests (BUG-4). Not a test file (no .test.mjs suffix).
// makeSim() builds the real crowd sim from whichever data shape the checkout has (walk graph, or the old fixed routes) so the same
// behaviour tests run against main (and fail there) and against the fix (and pass). obstacleList() is the test's own oracle for
// "what a person must not walk into": it uses layout.crowdObstacles() when present, else computes the same list from the same formulas.
import { readFileSync } from "node:fs";
import * as layoutMod from "../../js/world/layout.js";
import { createCrowdSim } from "../../js/world/crowd-sim.js";

export const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url), "utf8"));
export const L = layoutMod.createLayout(town);
export const DT = 1 / 30;
export const FAR = { x: 1e6, z: 1e6, vx: 0, vz: 0 };
export const BODY = 0.4; // metres, a person's radius (hat brim 0.45; the sim holds 0.45 from solids)
const dist = layoutMod.distanceToCollider;

export function obstacleList() {
  if (typeof L.crowdObstacles === "function") return L.crowdObstacles();
  // main: colliders() plus porch posts, barrels/crates and the troughs as real boxes (the formulas of buildings.js and props.js)
  const out = L.colliders().map((c) => ({ ...c, type: "wall" }));
  const places = L.places();
  places.forEach((p, i) => {
    if (p.kind !== "building") return;
    const to = (lx, lz) => [p.x + lx * Math.cos(p.rot) + lz * Math.sin(p.rot), p.z - lx * Math.sin(p.rot) + lz * Math.cos(p.rot)];
    if (["falsefront", "gable", "corner"].includes(p.variant)) for (const lx of [-p.w / 2, -p.w / 6, p.w / 6, p.w / 2]) { const [x, z] = to(lx, p.d / 2 + 2.6); out.push({ kind: "circle", id: `post:${p.id}`, cx: x, cz: z, r: 0.15, type: "post" }); }
    if (p.variant === "church" || p.variant === "arch") return;
    const z = p.d / 2 + 0.75, x = p.w / 2 - 0.55, s = i % 2 ? -1 : 1, add = (lx, lz, r) => { const [wx, wz] = to(lx, lz); out.push({ kind: "circle", id: `clutter:${p.id}`, cx: wx, cz: wz, r, type: "clutter" }); };
    if (p.status === "coming") { add(s * x, z, 0.57); add(s * x - s * 0.1, z, 0.43); }
    else if (i % 3 === 0) { add(s * x, z, 0.36); add(s * (x - 0.7), z + 0.15, 0.36); }
    else { add(s * x, z, 0.5); add(s * (x - 0.75), z + 0.1, 0.36); }
  });
  return out;
}

const decks = L.boardwalks();
export const heightAt = (x, z) => { for (const d of decks) if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return d.y; return 0.02; };

export function makeSim(extra = {}, over = {}) {
  const data = L.crowd();
  const obstacles = obstacleList();
  if (data.graph) return createCrowdSim({ graph: data.graph, figures: data.figures, obstacles, doors: L.doorLines ? L.doorLines() : [], bounds: L.bounds, heightAt, seed: 1337, ...extra, ...over });
  return createCrowdSim({ routes: data.routes, figures: data.figures, colliders: L.colliders(), distanceToCollider: dist, heightAt, seed: 1337, ...extra, ...over });
}

export const run = (sim, secs, player = FAR, each) => {
  for (let t = 0; t < secs; t += DT) { sim.step(DT, typeof player === "function" ? player(t) : player); if (each) each(sim, t); }
};
