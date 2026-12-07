// Las Mudas Halt more-life pass (S1E4 Dissonance Theory village, adapted as a rail halt; props are interpretive, not shot-exact):
// adobe yard walls with a gap, clay water jars, firewood stack, chile-string drying rack, hay bales, a second hitched horse at a rail,
// a feed trough, a fire barrel (vertex-colour glow, no smoke: smoke at Las Mudas is unsure), edging stones along the wheel ruts and scrub.
// All geometry merges into the existing halt scene mesh (+0 draw calls). P(u, v) is the village-side frame used by mudasForecourt.
import { heightAt } from "../height.js";
import { box, post, mound, rock, rng } from "./parts.js";
import { seated } from "./wave2.js";

const ADOBE = 0x9a8466, ADOBE_D = 0x7e6a50, WOOD = 0x6a5e50, DARK_WOOD = 0x4e3e2e, CLAY = 0x8a5a3c, CLAY_D = 0x6e4630;
const IRON = 0x58585e, IRON_D = 0x24201e, HAY = 0xa89050, CHILE = 0x9a2a22, EMBER = 0xff7a2a, STONE = 0x6e6a62, TAU = Math.PI * 2, HIDE_S = 0x9b8060;
const at = (x, z) => heightAt(x, z) - 0.05;
const wall = (w, x, z, W, D, h, hex, yaw = 0, y0 = null, sink = 0.1) => w.add(seated(x, z, W, D, h, hex, yaw, y0, sink));

function jar(w, x, z, r, h, hex) {
  const y = at(x, z);
  w.raw(post(r * 0.55, r, h * 0.7, 8, x, y, z, hex), x, z);
  w.geos.push(post(r * 0.4, r * 0.55, h * 0.3, 8, x, y + h * 0.7, z, hex), post(r * 0.5, r * 0.4, 0.05, 8, x, y + h, z, CLAY_D));
}

function adobeWall(w, x, z, len, yaw) {
  const k = wall(w, x, z, len, 0.5, 0.95, ADOBE, yaw, "max", 0.08), c = Math.cos(yaw), s = Math.sin(yaw);
  w.geos.push(box(len + 0.12, 0.1, 0.62, x, k.y + 0.95, z, ADOBE_D, yaw));
  for (const u of [-len / 2 + 0.2, len / 2 - 0.2]) w.geos.push(box(0.4, 1.2, 0.56, x + u * c, k.y, z - u * s, ADOBE, yaw));
}

/** Build the Las Mudas halt village-side dressing; horse(w, x, z, yaw, hex, blanket) is the scene's static horse. */
export function mudasHaltLife(w, P, yawAlong, horse) {
  const put = (u, v, f) => { const [x, z] = P(u, v); f(x, z); return [x, z]; };

  // 1. Low adobe yard walls flanking the approach, gap left for the ruts (S1E4 village architecture)
  put(-11.5, 15.5, (x, z) => adobeWall(w, x, z, 4.2, yawAlong + 0.08));
  put(11.8, 16.2, (x, z) => adobeWall(w, x, z, 3.6, yawAlong - 0.1));

  // 2. Clay water jars by the apron
  for (const [u, v, r, h] of [[-8.3, 8.2, 0.34, 0.8], [-9.0, 8.9, 0.28, 0.62], [-8.1, 9.2, 0.25, 0.55], [-9.4, 7.9, 0.3, 0.7]]) put(u, v, (x, z) => jar(w, x, z, r, h, (u * 10) % 2 ? CLAY : CLAY_D));

  // 3. Firewood stack: three tiers of split logs on two bearers
  put(9.0, 8.4, (x, z) => {
    const c = Math.cos(yawAlong), s = Math.sin(yawAlong), base = at(x, z);
    for (const u of [-0.55, 0.55]) w.geos.push(box(0.14, 0.12, 0.8, x + u * c, base, z - u * s, DARK_WOOD, yawAlong));
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - (row > 1 ? 1 : 0); i++) {
      const v = (i - 1.5 + row * 0.15) * 0.2, lx = x + v * Math.sin(yawAlong), lz = z + v * Math.cos(yawAlong);
      w.geos.push(post(0.085, 0.085, 1.3, 6, lx, base + 0.12 + row * 0.17, lz, row % 2 ? WOOD : DARK_WOOD, Math.PI / 2, yawAlong + (i % 2) * 0.05));
    }
  });

  // 4. Chile-string drying rack on two posts (strings of dried red chiles hang from the beam)
  put(-12.4, 11.0, (x, z) => {
    const c = Math.cos(yawAlong), s = Math.sin(yawAlong), y = at(x, z);
    for (const u of [-1.0, 1.0]) w.raw(post(0.05, 0.07, 1.9, 5, x + u * c, at(x + u * c, z - u * s), z - u * s, DARK_WOOD), x + u * c, z - u * s);
    w.geos.push(box(2.3, 0.07, 0.07, x, y + 1.85, z, WOOD, yawAlong));
    for (let i = -3; i <= 3; i++) {
      const u = i * 0.3;
      w.geos.push(post(0.05, 0.09, 0.62, 5, x + u * c, y + 1.2, z - u * s, CHILE), box(0.02, 0.08, 0.02, x + u * c, y + 1.8, z - u * s, DARK_WOOD));
    }
  });

  // 5. Hay bales and a feed trough beside the wagon
  put(8.1, 12.4, (x, z) => { const k = wall(w, x, z, 0.9, 0.5, 0.45, HAY, yawAlong + 0.2); w.geos.push(box(0.8, 0.4, 0.46, x, k.y + 0.43, z, HAY, yawAlong + 0.35)); });
  put(12.2, 10.6, (x, z) => {
    for (const [du, dv, W, D] of [[0, -0.2, 1.5, 0.07], [0, 0.2, 1.5, 0.07], [-0.75, 0, 0.07, 0.47], [0.75, 0, 0.07, 0.47]]) {
      const [tx, tz] = P(12.2 + du, 10.6 + dv);
      wall(w, tx, tz, W, D, 0.36, DARK_WOOD, yawAlong, "max", 0.04);
    }
    wall(w, x, z, 1.4, 0.34, 0.05, HAY, yawAlong, "max", 0.04);
  });

  // 6. Hitching rail with a second horse, beyond the wagon
  put(13.4, 13.6, (x, z) => {
    const c = Math.cos(yawAlong), s = Math.sin(yawAlong);
    for (const u of [-1.4, 1.4]) w.raw(box(0.11, 1.1, 0.11, x + u * c, at(x + u * c, z - u * s), z - u * s, DARK_WOOD, yawAlong), x + u * c, z - u * s);
    w.geos.push(box(3.0, 0.09, 0.09, x, at(x, z) + 0.98, z, WOOD, yawAlong));
  });
  put(13.4, 14.5, (x, z) => horse(w, x, z, yawAlong + 0.1, 0x8a7056, 0x485464));

  // 7. Fire barrel with ember top (vertex-colour glow only)
  put(-6.6, 11.8, (x, z) => {
    const y = at(x, z);
    w.raw(post(0.34, 0.38, 0.85, 8, x, y, z, IRON_D), x, z);
    w.geos.push(post(0.36, 0.36, 0.05, 8, x, y + 0.85, z, IRON), box(0.4, 0.07, 0.4, x, y + 0.88, z, EMBER, 0.5), box(0.2, 0.1, 0.2, x + 0.02, y + 0.92, z, 0xffc060, 0.2));
    for (const a of [0.8, 2.6, 4.4]) w.geos.push(box(0.55, 0.07, 0.09, x + Math.cos(a) * 0.5, y + 0.06, z + Math.sin(a) * 0.5, DARK_WOOD, a));
  });

  // 8. Edging stones along both rut lines, leaving the middle open
  for (let i = 0; i < 9; i++) for (const u of [-1.7, 1.7]) {
    put(u + ((i * 37) % 5) * 0.06, 12 + i * 2.4, (x, z) => w.raw(rock(0.2, 0.14, x, at(x, z), z, STONE, i), x, z));
  }


  // 8b. Brush-roofed ramada (shade shelter) over a bench, left of the approach, with a folded blanket and saddle on a rack
  put(-14.2, 13.8, (x, z) => {
    const yaw = yawAlong + 0.1, c = Math.cos(yaw), s = Math.sin(yaw), y = Math.max(at(x - 1.5 * c, z + 1.5 * s), at(x + 1.5 * c, z - 1.5 * s));
    for (const [u, v] of [[-1.5, -0.8], [-1.5, 0.8], [1.5, -0.8], [1.5, 0.8]]) {
      const px = x + u * c + v * s, pz = z - u * s + v * c;
      w.raw(post(0.06, 0.08, 2.2 + y - at(px, pz), 5, px, at(px, pz), pz, DARK_WOOD), px, pz);
    }
    for (const v of [-0.8, 0, 0.8]) w.geos.push(box(3.5, 0.08, 0.08, x + v * s, y + 2.2, z + v * c, WOOD, yaw));
    for (let i = -6; i <= 6; i++) w.geos.push(box(0.12, 0.05, 2.1, x + i * 0.26 * c, y + 2.3, z - i * 0.26 * s, i % 2 ? 0x6a5a3c : 0x54482e, yaw, 0, 0.03 * i));
    w.geos.push(box(2.0, 0.07, 0.4, x, y + 0.45, z + 0.1, WOOD, yaw));
    for (const u of [-0.8, 0.8]) w.geos.push(box(0.07, 0.4, 0.3, x + u * c, y + 0.05, z - u * s + 0.1, DARK_WOOD, yaw));
    w.geos.push(box(0.6, 0.1, 0.34, x + 0.4 * c, y + 0.52, z - 0.4 * s + 0.1, 0x7a3a30, yaw));
    const [rx, rz] = [x + 1.25 * c + 0.2 * s, z - 1.25 * s + 0.2 * c];
    w.raw(post(0.04, 0.05, 1.0, 5, rx, at(rx, rz), rz, DARK_WOOD), rx, rz);
    w.geos.push(box(0.8, 0.07, 0.07, rx, at(rx, rz) + 0.98, rz, DARK_WOOD, yaw), box(0.6, 0.18, 0.34, rx, at(rx, rz) + 1.02, rz, HIDE_S, yaw), box(0.2, 0.32, 0.3, rx - 0.15 * c, at(rx, rz) + 0.95, rz + 0.15 * s, HIDE_S, yaw));
  });

  // 8c. Leaning spare wagon wheels and a water cask by the apron
  for (const [u, v, a] of [[-10.4, 9.4, 0.4], [-10.7, 9.9, -0.3]]) put(u, v, (x, z) => {
    const y = at(x, z);
    w.geos.push(box(0.9, 0.9, 0.08, x, y, z, IRON_D, yawAlong + a, 0.25), box(0.8, 0.07, 0.1, x, y + 0.4, z, WOOD, yawAlong + a, 0.25), box(0.07, 0.8, 0.1, x, y + 0.04, z, WOOD, yawAlong + a, 0.25));
  });
  put(-9.6, 10.6, (x, z) => { const y = at(x, z); w.raw(post(0.4, 0.4, 0.9, 10, x, y, z, 0x5a3e28), x, z); for (const h of [0.13, 0.7]) w.geos.push(post(0.425, 0.425, 0.06, 10, x, y + h, z, IRON)); w.geos.push(mound(0.4, 0.03, 10, x, y + 0.9, z, 0x8a7650)); });

  // 9. Dry scrub around the margins, clear of the walking lane, ruts, apron and platform
  const rnd = rng(1204);
  for (let i = 0; i < 100; i++) {
    const u = (rnd() - 0.5) * 34, v = 6 + rnd() * 20;
    if (Math.abs(u) < 3.2 || (Math.abs(u) < 12 && v < 12.5 && v > 6.5)) continue;
    put(u, v, (x, z) => {
      const r = 0.2 + rnd() * 0.2;
      for (let q = 0; q < 2; q++) w.raw(mound(r * 1.1, r * (1.4 + q * 0.3), 5, x + q * 0.16, at(x + q * 0.16, z), z + (q % 2) * 0.12, q % 2 ? 0x3c4a34 : 0x4e5238), x + q * 0.16, z + (q % 2) * 0.12);
    });
  }
}
