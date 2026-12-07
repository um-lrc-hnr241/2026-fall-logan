// js/world/landmarks/cemetery.js (P3-15a): a small fenced yard just outside the north edge of town. Plain white crosses with no names,
// a few rough headstones, a fence with a gap for a gate, one dead tree. Location pass (loc-graveyard): solid crosses (flat paper crosses vanished edge-on),
// capped headstones, grave mounds, gate posts at the gap, a fallen cross and a field of crosses outside the fence (S1E5 field of crosses, as the card says). Budget measured below.
import { heightAt } from "../height.js";
import { box, mound, post, rng, groundMin, footprint, piece, rock } from "./parts.js";

export const CEMETERY = Object.freeze({ id: "cemetery", x: -70, z: -120, half: 7, budget: 3109 });
const WHITE = 0xd2cec2, STONE = 0x6c6c68, CAP = 0x86847c, FENCE = 0x6a5e50, DEAD = 0x3e362e, DIRT = 0x3a3028;

/** A white cross with thickness (20 tris): upright and cross-bar boxes, leaning rz about the foot, turned ry. Seen edge-on it still has a body. */
export function solidCross(h, x, y, z, hex, ry = 0, rz = 0, t = 0.1) {
  const by = h * 0.68 - t / 2, arm = h * 0.3, ox = -by * Math.sin(rz), oy = by * Math.cos(rz), c = Math.cos(ry), s = Math.sin(ry);
  return [box(t, h, t * 0.8, x, y, z, hex, ry, rz), box(arm * 2, t, t * 0.8, x + ox * c, y + oy, z - ox * s, hex, ry, rz)];
}

export function buildCemetery() {
  const pcs = [], R = rng(77), { x: cx, z: cz, half: H } = CEMETERY;
  const at = (x, z) => heightAt(x, z) - 0.05;
  // Posts sit at the corners and quarter points only: a post at the middle of the north, east or west side is the one spot a visitor standing 1 m outside the fence in front of the yard has dead centre, where it filled the view as a lantern-lit peach block (tour finding). Gate gap on the south side at x 0.
  const posts = [[-H, -H], [-H / 2, -H], [H / 2, -H], [H, -H], [H, -H / 2], [H, H / 2], [H, H], [H / 2, H], [-H / 2, H], [-H, H], [-H, H / 2], [-H, -H / 2]];
  const geos = [], foot = [];
  posts.forEach(([u, v]) => { const x = cx + u, z = cz + v, y = at(x, z); foot.push([x, z]); geos.push(box(0.22, 1.3, 0.22, x, y, z, FENCE)); });
  [[0, -H, 2 * H, 0.1], [H, 0, 0.1, 2 * H], [-H, 0, 0.1, 2 * H]].forEach(([u, v, w, d]) => { // rails along the north, east and west sides, hung on the posts
    const x = cx + u, z = cz + v, y = groundMin(footprint(x, z, w, d)) + 0.9;
    geos.push(box(w, 0.12, d, x, y, z, FENCE));
  });
  pcs.push(piece("fence", geos, cx, cz, groundMin(foot) - 0.05, foot));
  const crossAt = (name, h, x, z, ry, rz, hex = WHITE) => { const y = at(x, z); pcs.push(piece(name, solidCross(h, x, y, z, hex, ry, rz), x, z, y, [[x, z]])); };
  const graves = [], gfoot = [];
  for (let i = 0; i < 10; i++) { // two rows of five with an aisle between them (the coffin set stands in it, nothing crosses it)
    const x = cx - 4.5 + (i % 5) * 2.2 + R() * 0.4, z = cz + (i < 5 ? -3.4 : 1.3) + R() * 0.3;
    crossAt(`cross-${i}`, 0.85 + R() * 0.35, x, z, R() * 0.5 - 0.25, R() * 0.24 - 0.12);
    if (i % 2 === 0) { const mx = x, mz = z + 0.75; graves.push(mound(0.55, 0.16, 7, mx, at(mx, mz), mz, DIRT)); gfoot.push([mx + 0.5, mz]); } // a low grave mound in front of every other cross
  }
  pcs.push(piece("grave-mounds", graves, cx, cz, groundMin(gfoot) - 0.05, gfoot));
  [[-3, 3.6], [1, 3.9], [4, 3.4]].forEach(([u, v], i) => { // capped headstones on a base slab
    const x = cx + u, z = cz + v, y = at(x, z), ry = R() * 0.3 - 0.15;
    pcs.push(piece(`stone-${i}`, [box(0.72, 0.12, 0.26, x, y, z, STONE, ry), box(0.56, 0.7, 0.14, x, y + 0.1, z, STONE, ry), box(0.62, 0.1, 0.2, x, y + 0.8, z, CAP, ry)], x, z, y, [[x, z]]));
  });
  { // the field outside the fence: more plain white crosses, west and north (the six to the east are in the scene set)
    const out = [];
    for (let i = 0; i < 6; i++) out.push([cx - H - 3.2 - (i % 2) * 2.4, cz - 3.4 + Math.floor(i / 2) * 3]);
    for (let i = 0; i < 5; i++) out.push([cx - 4.4 + i * 2.3, cz - H - 3 - (i % 2) * 1.6]);
    out.forEach(([u, v], i) => crossAt(`field-${i}`, 0.8 + R() * 0.3, u + R() * 0.5, v + R() * 0.5, R() * 0.6 - 0.3, R() * 0.3 - 0.15));
  }
  { const gx = cx + 1.6, gz = cz + H - 0.9, y = at(gx, gz); // one cross knocked flat just inside the gap
    pcs.push(piece("fallen-cross", [box(1.0, 0.1, 0.08, gx, y, gz, WHITE, 0.5), box(0.08, 0.1, 0.5, gx + 0.18, y, gz - 0.1, WHITE, 0.5)], gx, gz, y, [[gx, gz]])); }
  { const gz = cz + H, ps = [-1.4, 1.4].map((u) => [cx + u, gz]), geos = []; // two taller posts frame the gap: no gate hangs between them (the card's gap where the gate should be)
    ps.forEach(([x, z]) => { const y = at(x, z); geos.push(box(0.28, 1.9, 0.28, x, y, z, FENCE), box(0.36, 0.1, 0.36, x, y + 1.9, z, 0x7a6c5a)); });
    pcs.push(piece("gate-posts", geos, cx, gz, groundMin(ps) - 0.05, ps)); }
  { const x = cx + 4.8, z = cz - 4.6, y = at(x, z);
    pcs.push(piece("dead-tree", [post(0.1, 0.24, 3.6, 5, x, y, z, DEAD), post(0.04, 0.08, 1.8, 4, x, y + 2.3, z, DEAD, -0.9, 0.3), post(0.04, 0.08, 1.5, 4, x, y + 2.7, z, DEAD, 0.8, -0.4)], x, z, y, [[x, z]])); }
  // S1E5 Contrapasso: the burial ground reads as a field, not a tiny isolated pen.
  // Seven staggered plots continue the anonymous, weathered crosses over the dry ground.
  // Keep the south approach and the central aisle open; all dressing shares the place mesh.
  const rows = [[-17, -16, 6], [1, -17, 6], [-18, -11, 6], [3, -11, 6],
    [-19, -5, 6], [10, 2, 6], [-18, 6, 6]];
  rows.forEach(([u, v, n], row) => {
    for (let i = 0; i < n; i++) {
      const x = cx + u + i * 2.35 + R() * 0.35, z = cz + v + R() * 0.6, y = at(x, z);
      const h = 0.95 + R() * 0.5, turn = R() * 0.36 - 0.18, lean = R() * 0.16 - 0.08;
      const mz = z + 1.0, my = at(x, mz), earth = mound(0.62, 0.19, 12, x, my, mz, 0x655747);
      // Elongated earth beds and two exposed stones break up the otherwise empty dirt.
      earth.translate(-x, -my, -mz); earth.scale(0.8, 1, 1.5); earth.translate(x, my, mz);
      pcs.push(piece(`outer-plot-${row}-${i}`, [
        ...solidCross(h, x, y, z, i % 3 ? WHITE : 0xb6b0a1, turn, lean), earth,
        box(0.045, h * 0.3, 0.085, x, y, z, FENCE, turn, lean),
        rock(0.13, 0.12, x - 0.42, at(x - 0.42, mz), mz, STONE, turn),
        rock(0.11, 0.09, x + 0.42, at(x + 0.42, mz + 0.4), mz + 0.4, CAP, -turn)
      ], x, z, y, [[x, z]]));
    }
  });
  // Complete the southern boundary on either side of the existing 2.8 m gate gap.
  // The foot posts seat each span on the shallow ground without blocking the gate.
  for (const side of [-1, 1]) {
    const x = cx + side * 4.2, z = cz + H, y = at(x, z);
    pcs.push(piece(`south-rail-${side}`, [0.38, 0.9].map((h) =>
      box(5.6, 0.12, 0.1, x, y + h, z, FENCE)), x, z, y, [[x, z]]));
    // A short foot below the rail anchors the piece for terrain-seating checks.
    pcs[pcs.length - 1].geos.push(box(0.14, 0.5, 0.14, x, y, z, FENCE));
  }
  return pcs;
}
