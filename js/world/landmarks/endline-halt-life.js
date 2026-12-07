// End of the Line halt (S1E7 Trompe L'Oeil, Ghost Nation country): a second rank of Ghost Nation masks on poles across the tracks,
// stone cairns with feather stakes at the pole bases, and the empty ground around the platform filled with brush, stones and a trackside tie pile.
// Only the masks-on-poles motif is from the episode (the card's claim); brush, stones and ties are neutral terrain/railway dressing.
// Everything merges into the existing halt scene mesh (+0 draw calls). Nothing stands on the platform or within 2.4 m of the rails.
import { heightAt } from "../height.js";
import { box, post, rock, rng } from "./parts.js";

const DARK = 0x4e3e2e, STONE = 0x6e6a62, STONE_D = 0x55524c, TIE = 0x3e2f24, RAIL = 0x58585e, FEATHER = 0x2c2c34, FEATHER_B = 0xa89868, HIDE = 0x6a4a34;
const GRASS = [0x8a7a4a, 0x76693f, 0x5c6a50], at = (x, z) => heightAt(x, z) - 0.05;

/** `bigMask(w, x, z, yaw, h)` comes from scenes.js (passed in to avoid a cycle). P(u, v): u along the line, v toward the platform; the rails are v = 0, the platform v 3.1..6.1. */
export function endlineHaltLife(w, P, rot, yawAlong, bigMask) {
  const R = rng(7), TAU = Math.PI * 2;
  // 1. second rank of masks further out across the tracks, staggered against the first rank (u = -8 + 4i at v = -5.2)
  for (let i = 0; i < 5; i++) { const [x, z] = P(-6 + i * 4, -10.8); bigMask(w, x, z, yawAlong, 2.5 + (i % 3) * 0.25); }
  // 2. cairn of stones and a feather stake at each first-rank pole, on the rail side so the pole base reads as set in the ground
  for (let i = 0; i < 5; i++) {
    const [px, pz] = P(-8 + i * 4, -5.2);
    for (let k = 0; k < 5; k++) {
      const a = k * TAU / 5 + i, rx = px + Math.cos(a) * 0.42, rz = pz + Math.sin(a) * 0.42;
      w.geos.push(rock(0.2 + (k % 2) * 0.08, 0.2 + (k % 3) * 0.05, rx, at(rx, rz), rz, k % 2 ? STONE : STONE_D, a));
    }
    const [sx, sz] = P(-8 + i * 4 + 0.75, -5.2 + 0.35), sy = at(sx, sz);
    w.raw(post(0.025, 0.035, 1.1, 4, sx, sy, sz, DARK), sx, sz);
    w.geos.push(box(0.05, 0.4, 0.02, sx, sy + 0.75, sz, i % 2 ? FEATHER : FEATHER_B, yawAlong, 0.12), box(0.04, 0.3, 0.02, sx, sy + 0.55, sz, HIDE, yawAlong, -0.1));
  }
  // 3. spare ties and two rails stacked behind the platform's east end, off the walkway (v 8.5)
  const [tx, tz] = P(9.5, 8.5), base = Math.max(...[-1, 1].flatMap((a) => [-1, 1].map((b) => { const [qx, qz] = P(9.5 + a * 1.1, 8.5 + b * 0.8); return heightAt(qx, qz); })));
  for (let row = 0; row < 3; row++) for (let c = 0; c < 5 - row; c++) {
    const [qx, qz] = P(9.5 + (c - (4 - row) / 2) * 0.42, 8.5);
    w.geos.push(box(0.22, 0.14, 2.0, qx, base + row * 0.14 - 0.05, qz, TIE, yawAlong + Math.PI / 2));
  }
  for (const dv of [-0.3, 0.3]) { const [rx, rz] = P(9.5, 8.5 + dv); w.geos.push(box(0.1, 0.1, 4.2, rx, base + 0.45, rz, RAIL, yawAlong)); }
  w.raw(box(0.2, 0.01, 0.2, tx, base - 0.05, tz, TIE), tx, tz);
  // 4. brush tufts, stones and low rocks on the bare ground behind the platform and beyond the second mask rank
  const clear = (u, v) => Math.abs(v) < 2.6 || (v > 2.6 && v < 7.2 && Math.abs(u) < 9.5) || (Math.abs(u - 9.5) < 2.4 && Math.abs(v - 8.5) < 1.6);
  let n = 0;
  for (let tries = 0; n < 40 && tries < 400; tries++) {
    const u = -17 + R() * 34, v = R() < 0.62 ? 7.8 + R() * 16 : -3.4 - R() * 13, [x, z] = P(u, v);
    if (clear(u, v) || (v < 0 && v > -6.2 && Math.abs(((u + 8) % 4 + 4) % 4) < 1.2 && Math.abs(v + 5.2) < 1.2)) continue;
    n++;
    const y = at(x, z), col = GRASS[n % 3];
    for (let b = 0; b < 6; b++) {
      const a = b * TAU / 6 + R(), r = 0.06 + R() * 0.08;
      w.geos.push(post(0.012, 0.05, 0.42 + R() * 0.38, 3, x + Math.cos(a) * r, y, z + Math.sin(a) * r, col, Math.cos(a) * 0.35, Math.atan2(Math.sin(a), Math.cos(a))));
    }
  }
  for (let m = 0, tries = 0; m < 18 && tries < 300; tries++) {
    const u = -18 + R() * 36, v = R() < 0.55 ? 7.5 + R() * 18 : -3.2 - R() * 15, [x, z] = P(u, v);
    if (clear(u, v) || (v < 0 && v > -6.2 && Math.abs(v + 5.2) < 1.2)) continue;
    m++;
    w.geos.push(rock(0.22 + R() * 0.38, 0.18 + R() * 0.3, x, at(x, z), z, m % 3 ? STONE : STONE_D, R() * TAU));
  }
}
