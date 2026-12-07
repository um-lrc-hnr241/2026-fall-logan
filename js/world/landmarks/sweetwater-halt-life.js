// Sweetwater station more-life (S1E1 Teddy arrives, S1E2 William and Logan arrive): generic frontier-station dressing east of the rails (nothing solid, no text), reusing the Fort Forlorn makers.
import { heightAt } from "../height.js";
import { box, post, mound, rock, rng } from "./parts.js";
import { horse, wagon, lanternPost, crateStack, barrel } from "./forlorn-halt-life.js";

const at = (x, z) => heightAt(x, z) - 0.02;

export function sweetwaterHaltLife() {
  const g = [], rnd = rng(61), w = { geos: g, raw: (geo) => g.push(geo), add: (s) => (g.push(s.geo), s) };
  lanternPost(w, 66.2, 47, 0, -1); lanternPost(w, 66.2, 73, 0, -1);
  for (const dz of [-1.6, 0, 1.6]) g.push(post(0.06, 0.08, 1.25, 6, 69.5, at(69.5, 52 + dz), 52 + dz, 0x4e3e2e));
  g.push(box(0.1, 0.1, 3.5, 69.5, at(69.5, 52) + 1.1, 52, 0x6a5e50), box(0.08, 0.08, 3.5, 69.5, at(69.5, 52) + 0.75, 52, 0x6a5e50));
  horse(w, 70.5, 51.1, 0x694932, 0x7a3a30, Math.PI / 2); horse(w, 70.5, 52.9, 0x3e3028, 0x3a4a5a, Math.PI / 2);
  g.push(box(0.6, 0.45, 2.0, 68.2, at(68.2, 52), 52, 0x6a5e50), box(0.44, 0.04, 1.84, 68.2, at(68.2, 52) + 0.44, 52, 0x22364a));
  wagon(w, 70, 68, Math.PI / 2);
  crateStack(w, 67.8, 65.6, 0.3); barrel(w, 72.8, 50.2); barrel(w, 73.3, 51);
  for (const [hx, hz, h, ry] of [[71.8, 49.4, 0, 0.1], [72.5, 49.6, 0, -0.1], [72.1, 49.5, 0.4, 0.2], [71.9, 55.2, 0, 0.3]]) g.push(box(0.9, 0.4, 0.5, hx, at(hx, hz) + h, hz, 0xa89050, ry));
  g.push(box(0.5, 0.4, 0.86, 56.4, 0.05, 55, 0x4a3a2c, 0.1), box(0.52, 0.07, 0.88, 56.4, 0.45, 55, 0x6a5238, 0.1), box(0.4, 0.3, 0.6, 56.45, 0.52, 55, 0x5a4632, -0.2), box(0.5, 0.28, 0.3, 56.4, 0.05, 55.85, 0xb9a27a, 0.3));
  for (let i = 0; i < 64; i++) {
    const px = 66.6 + rnd() * 15, pz = 40 + rnd() * 44;
    if ((px > 68 && px < 74 && pz > 49 && pz < 56) || (px > 66.5 && px < 73.5 && pz > 64 && pz < 72.5)) continue;
    const y = at(px, pz), r = 0.18 + rnd() * 0.22;
    if (i % 3 === 0) g.push(rock(r, r * 0.7, px, y, pz, 0x625e58, rnd() * 3));
    else for (let q = 0; q < 3; q++) g.push(mound(r * 1.1, r * (1.5 + q * 0.3), 6, px + (q - 1) * 0.18, at(px + (q - 1) * 0.18, pz), pz + (q % 2) * 0.12, q % 2 ? 0x3c4a34 : 0x4e5238));
  }
  return g;
}
