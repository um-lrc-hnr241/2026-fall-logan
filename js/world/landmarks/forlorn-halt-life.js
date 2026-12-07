// Fort Forlorn Hope Halt (S2E2 Reunion, S2E3 Virtu e Fortuna): Confederado outpost camp
// below the stockade — canvas ridge tent, campfire with kettle tripod & static smoke,
// hitching rail with two cavalry horses & water trough, supply wagon, rifle rack,
// crates/barrels, timber barricades, lantern posts, flag, spare rail ties, wheel ruts & scrub.
// All geometry merges into the existing halt scene mesh (+0 draw calls).
import { heightAt } from "../height.js";
import { box, post, mound, rock, gable, disc, footprint, rng } from "./parts.js";
import { seated } from "./wave2.js";

const WOOD = 0x6a5e50, DARK_WOOD = 0x4e3e2e, CRATE = 0x5a4632, LID = 0x8a7650, STONE = 0x6e6a62;
const IRON = 0x58585e, IRON_D = 0x24201e, CANVAS = 0x9c927a, GRAY_FLAG = 0x9a9aa4;
const GLOW = 0xffd27a, HIDE = 0x9b8060, WATER = 0x22364a, HAY = 0xa89050, RUT = 0x4a3428;
const TAU = Math.PI * 2;
const at = (x, z) => heightAt(x, z) - 0.05;

function wall(w, x, z, W, D, h, hex, yaw = 0, y0 = null, sink = 0.1) {
  return w.add(seated(x, z, W, D, h, hex, yaw, y0, sink));
}

export function barrel(w, x, z, hex = WOOD) {
  const y = at(x, z);
  w.raw(post(0.28, 0.25, 0.78, 8, x, y, z, hex), x, z);
  for (const dy of [0.18, 0.58]) w.geos.push(post(0.295, 0.295, 0.05, 8, x, y + dy, z, IRON_D));
  w.geos.push(mound(0.27, 0.04, 8, x, y + 0.78, z, DARK_WOOD));
}

export function crateStack(w, x, z, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const u of [-0.36, 0.36]) {
    const cx = x + u * c, cz = z - u * s, k = wall(w, cx, cz, 0.64, 0.64, 0.48, CRATE, yaw);
    w.geos.push(box(0.66, 0.06, 0.66, cx, k.y + 0.42, cz, LID, yaw));
    if (u > 0) {
      w.geos.push(box(0.58, 0.44, 0.58, cx, k.y + 0.48, cz, CRATE, yaw + 0.22),
        box(0.6, 0.05, 0.6, cx, k.y + 0.88, cz, LID, yaw + 0.22));
    }
  }
}

export function lanternPost(w, x, z, yaw, armDir = 1) {
  const y = at(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
  w.raw(post(0.05, 0.07, 2.7, 6, x, y, z, IRON_D), x, z);
  w.geos.push(box(0.18, 0.22, 0.18, x, y, z, IRON_D, yaw));
  const ax = x + armDir * 0.24 * c, az = z - armDir * 0.24 * s;
  const lx = x + armDir * 0.44 * c, lz = z - armDir * 0.44 * s;
  w.geos.push(box(0.5, 0.06, 0.06, ax, y + 2.66, az, IRON_D, yaw),
    box(0.22, 0.28, 0.22, lx, y + 2.36, lz, GLOW, yaw),
    box(0.28, 0.05, 0.28, lx, y + 2.64, lz, IRON_D, yaw));
}

export function horse(w, x, z, col, blanket, yaw) {
  const y = at(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
  const Q = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  for (const [lu, lv] of [[-0.26, -0.62], [0.26, -0.62], [-0.26, 0.62], [0.26, 0.62]]) {
    const [lx, lz] = Q(lu, lv), ly = at(lx, lz);
    w.raw(post(0.08, 0.06, y + 1.0 - ly, 6, lx, ly, lz, col), lx, lz);
    w.geos.push(box(0.18, 0.12, 0.22, lx, ly, lz, IRON_D, yaw));
  }
  const [nx, nz] = Q(0, -0.62), [hx, hz] = Q(0, -0.86), [mx, mz] = Q(0, -0.52), [tx, tz] = Q(0, 0.84);
  const [ex1, ez1] = Q(-0.12, -0.76), [ex2, ez2] = Q(0.12, -0.76);
  w.geos.push(
    box(0.66, 0.6, 1.58, x, y + 0.85, z, col, yaw),
    box(0.4, 0.72, 0.44, nx, y + 1.15, nz, col, yaw, 0, -0.15),
    box(0.32, 0.34, 0.6, hx, y + 1.65, hz, col, yaw),
    box(0.14, 0.26, 0.12, ex1, y + 1.94, ez1, col, yaw),
    box(0.14, 0.26, 0.12, ex2, y + 1.94, ez2, col, yaw),
    box(0.1, 0.5, 0.52, mx, y + 1.44, mz, DARK_WOOD, yaw),
    post(0.08, 0.04, 0.8, 6, tx, y + 0.52, tz, DARK_WOOD, 0.2, yaw),
    box(0.76, 0.1, 0.78, x, y + 1.42, z, blanket, yaw),
    box(0.46, 0.16, 0.54, x, y + 1.52, z, DARK_WOOD, yaw)
  );
}

function fireRing(w, x, z) {
  const y = at(x, z);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, sx = x + Math.cos(a) * 0.58, sz = z + Math.sin(a) * 0.58;
    w.raw(box(0.22, 0.18, 0.22, sx, at(sx, sz), sz, STONE, a), sx, sz);
  }
  w.geos.push(
    box(0.75, 0.08, 0.75, x, y + 0.02, z, IRON_D),
    box(0.46, 0.1, 0.46, x, y + 0.08, z, 0xff7a2a, 0.4),
    box(0.68, 0.09, 0.1, x, y + 0.14, z, DARK_WOOD, 0.5),
    box(0.68, 0.09, 0.1, x, y + 0.14, z, DARK_WOOD, -0.6),
    mound(0.22, 0.5, 6, x, y + 0.2, z, 0xffc060),
    mound(0.12, 0.36, 5, x + 0.08, y + 0.2, z, 0xfff0a0)
  );
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    w.geos.push(post(0.02, 0.03, 1.45, 4, x + Math.cos(a) * 0.42, y, z + Math.sin(a) * 0.42, IRON, -Math.cos(a) * 0.28, 0));
  }
  w.geos.push(post(0.18, 0.16, 0.24, 8, x, y + 0.68, z, IRON_D));
  for (let i = 0; i < 3; i++) {
    w.geos.push(post(0.3 - i * 0.08, 0.2 - i * 0.05, 0.7, 6, x + 0.08 + i * 0.3, y + 1.45 + i * 0.65, z + i * 0.12, [0x74747a, 0x66666d, 0x585860][i], 0.14, 0.2));
  }
}

export function wagon(w, x, z, yaw) {
  const y0 = Math.max(...footprint(x, z, 2.8, 1.5, yaw).map(([a, b]) => at(a, b)));
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const B = (u, v, h, W, H, D, col, rz = 0) => w.geos.push(box(W, H, D, x + u * c + v * s, y0 + h, z - u * s + v * c, col, yaw, rz));
  B(0, 0, 0.78, 2.7, 0.14, 1.45, DARK_WOOD);
  for (const v of [-0.7, 0.7]) for (const h of [0.95, 1.15]) B(0, v, h, 2.7, 0.14, 0.07, WOOD);
  for (const u of [-1.32, 1.32]) B(u, 0, 0.92, 0.08, 0.52, 1.45, WOOD);
  for (const u of [-0.85, 0.85]) {
    B(u, 0, 0.46, 0.11, 0.11, 1.9, IRON);
    for (const v of [-0.9, 0.9]) {
      const wx = x + u * c + v * s, wz = z - u * s + v * c, wy = at(wx, wz);
      w.raw(disc(0.48, 0.1, 10, wx, wy, wz, IRON_D, yaw + Math.PI / 2), wx, wz);
      w.geos.push(disc(0.41, 0.12, 10, wx, wy + 0.07, wz, DARK_WOOD, yaw + Math.PI / 2));
      for (let i = 0; i < 4; i++) B(u, v, 0.46, 0.85, 0.045, 0.12, LID, i * Math.PI / 4);
    }
  }
  for (const v of [-0.34, 0.34]) B(2.2, v, 0.65, 2.2, 0.08, 0.08, DARK_WOOD);
  B(-0.55, 0, 0.92, 0.75, 0.55, 0.7, CRATE);
  B(0.45, 0.1, 0.92, 0.65, 0.42, 0.75, CANVAS);
}

function barricade(w, x, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const u of [-1.1, 0, 1.1]) {
    const px = x + u * c, pz = z - u * s, py = at(px, pz);
    w.raw(post(0.06, 0.08, 1.45, 5, px, py, pz, DARK_WOOD, 0.45, yaw), px, pz);
    w.geos.push(post(0.06, 0.08, 1.45, 5, px, py, pz, WOOD, -0.45, yaw));
  }
  w.geos.push(box(2.8, 0.12, 0.12, x, at(x, z) + 0.55, z, DARK_WOOD, yaw));
}

/** Build all Fort Forlorn Hope Halt scene props around P(u, v). */
export function forlornHaltLife(w, P, rot, yawAlong) {
  const put = (u, v, f) => { const [x, z] = P(u, v); f(x, z); return [x, z]; };

  // 1. Confederado grey flag on a tall pole clear of the halt sign's silhouette (S2E2)
  put(7.8, 8.2, (x, z) => {
    const y = at(x, z);
    w.raw(post(0.045, 0.075, 4.2, 5, x, y, z, WOOD), x, z);
    w.geos.push(box(1.4, 0.8, 0.03, x + 0.7 * Math.cos(rot), y + 3.3, z - 0.7 * Math.sin(rot), GRAY_FLAG, rot));
  });

  // 2. Plank step-down apron behind the platform centre + lantern posts flanking the trail exit
  for (const u of [-1.4, -0.7, 0, 0.7, 1.4]) {
    put(u, 6.45, (x, z) => wall(w, x, z, 0.58, 0.7, 0.14, WOOD, yawAlong, "max", 0.04));
  }
  for (const u of [-2.8, 2.8]) put(u, 7.6, (x, z) => lanternPost(w, x, z, yawAlong, u < 0 ? 1 : -1));

  // 3. Canvas Confederado ridge tent with poles & bedrolls on the left of the forecourt (S2E2/S2E3)
  put(-6.4, 11.4, (x, z) => {
    const yaw = yawAlong + 0.25, c = Math.cos(yaw), s = Math.sin(yaw);
    const y = Math.min(at(x - 1.5 * c, z + 1.5 * s), at(x + 1.5 * c, z - 1.5 * s));
    w.geos.push(gable(2.8, 1.65, 3.2, x, y, z, CANVAS, yaw));
    for (const k of [-1.5, 1.5]) {
      const px = x + k * c, pz = z - k * s;
      w.raw(post(0.055, 0.065, 1.7, 5, px, at(px, pz), pz, DARK_WOOD), px, pz);
    }
    for (const v of [-0.6, 0.5]) {
      const bx = x + v * s, bz = z + v * c;
      w.add(seated(bx, bz, 1.6, 0.55, 0.18, HIDE, yaw));
    }
  });

  // 4. Outpost campfire with stone ring, iron kettle tripod, static smoke & log seats (S2E2/S2E3)
  put(-4.0, 14.5, (x, z) => fireRing(w, x, z));
  for (const [u, v, a] of [[-5.4, 15.1, 0.4], [-2.7, 13.7, -0.8]]) {
    put(u, v, (x, z) => w.raw(post(0.18, 0.19, 1.35, 7, x, at(x, z) + 0.18, z, DARK_WOOD, Math.PI / 2, yawAlong + a), x, z));
  }

  // 5. Confederado rifle rack, supply crates & iron-hooped barrels near the platform (S2E2/S2E3)
  put(-4.2, 9.0, (x, z) => {
    const s = wall(w, x, z, 2.0, 0.35, 0.16, DARK_WOOD, yawAlong, null, 0.04), top = s.y + 0.16;
    const c = Math.cos(yawAlong), sn = Math.sin(yawAlong);
    for (const u of [-0.9, 0.9]) w.geos.push(post(0.045, 0.055, 0.95, 5, x + u * c, top, z - u * sn, DARK_WOOD));
    w.geos.push(box(2.1, 0.06, 0.08, x, top + 0.82, z, DARK_WOOD, yawAlong));
    for (let i = -3; i <= 3; i++) {
      const rx = x + i * 0.24 * c, rz = z - i * 0.24 * sn;
      w.geos.push(box(0.05, 0.95, 0.08, rx, top + 0.02, rz, GRAY_FLAG, yawAlong, 0.16),
        post(0.015, 0.015, 0.55, 4, rx - 0.08 * sn, top + 0.85, rz - 0.08 * c, IRON, 0.16, yawAlong));
    }
  });
  put(-5.8, 8.6, (x, z) => crateStack(w, x, z, yawAlong + 0.15));
  put(4.0, 8.2, (x, z) => { barrel(w, x, z); });
  put(4.8, 8.6, (x, z) => { barrel(w, x, z, DARK_WOOD); });
  put(3.9, 9.3, (x, z) => crateStack(w, x, z, yawAlong - 0.2));

  // 6. Hitching rail, two cavalry horses, water trough & hay on the right of the forecourt (S2E2/S2E3)
  put(6.4, 11.4, (x, z) => {
    const c = Math.cos(yawAlong), s = Math.sin(yawAlong);
    for (const u of [-1.7, 1.7]) {
      const px = x + u * c, pz = z - u * s;
      w.raw(box(0.12, 1.15, 0.12, px, at(px, pz), pz, DARK_WOOD, yawAlong), px, pz);
    }
    w.geos.push(box(3.6, 0.09, 0.09, x, at(x, z) + 1.0, z, WOOD, yawAlong));
  });
  put(5.5, 12.6, (x, z) => horse(w, x, z, 0x5c3e2c, 0x7c8490, yawAlong + Math.PI / 2));
  put(7.2, 12.7, (x, z) => horse(w, x, z, 0x8a7056, 0x485464, yawAlong + Math.PI / 2 - 0.15));
  put(8.9, 11.5, (x, z) => {
    for (const [du, dv, W, D] of [[0, -0.22, 1.6, 0.07], [0, 0.22, 1.6, 0.07], [-0.8, 0, 0.07, 0.5], [0.8, 0, 0.07, 0.5]]) {
      const [tx, tz] = P(8.9 + du, 11.5 + dv);
      wall(w, tx, tz, W, D, 0.38, DARK_WOOD, yawAlong, "max", 0.04);
    }
    wall(w, x, z, 1.5, 0.4, 0.04, WATER, yawAlong, "max", 0.04);
  });
  put(9.3, 12.5, (x, z) => wall(w, x, z, 0.85, 0.5, 0.42, HAY, yawAlong + 0.3));

  // 7. Confederado supply wagon angled along the trail toward Fort Forlorn Hope (S2E2/S2E3)
  put(5.2, 17.5, (x, z) => wagon(w, x, z, rot + 0.18));

  // 8. Timber chevaux-de-frise barricades flanking the fort approach trail (S2E3)
  put(-8.2, 16.5, (x, z) => barricade(w, x, z, yawAlong + 0.3));
  put(8.6, 15.8, (x, z) => barricade(w, x, z, yawAlong - 0.35));

  // 9. Paired wagon wheel ruts leading from the halt forecourt toward Fort Forlorn Hope
  for (let i = 0; i < 10; i++) {
    for (const u of [-0.85, 0.85]) {
      put(u, 8.2 + i * 2.0, (x, z) => wall(w, x, z, 0.16, 1.85, 0.03, RUT, rot, "max", 0.02));
    }
  }

  // 10. Trackside spare railway ties & lantern post across the line (v < 0)
  put(-5.2, -4.6, (x, z) => {
    const base = wall(w, x, z, 0.24, 2.0, 0.18, WOOD, yawAlong).y;
    for (let k = 1; k < 4; k++) {
      w.geos.push(box(0.24, 0.18, 2.0, x, base + k * 0.18, z, k % 2 ? DARK_WOOD : WOOD, yawAlong + k * 0.06));
    }
  });
  put(4.2, -4.6, (x, z) => lanternPost(w, x, z, yawAlong, -1));

  // 11. Scattered desert rocks and dry sage scrub around the perimeter (clear of trail and platform)
  const rnd = rng(549);
  for (let i = 0; i < 42; i++) {
    const u = (rnd() - 0.5) * 26, v = -9 + rnd() * 34;
    if ((Math.abs(u) < 2.2 && v > 5.5) || (Math.abs(u) < 8.0 && v > 2.5 && v < 6.8) || (v > -2.5 && v < 2.5)) continue;
    put(u, v, (x, z) => {
      const y = at(x, z), r = 0.18 + rnd() * 0.22;
      if (i % 3 === 0) w.raw(rock(r, r * 0.7, x, y, z, STONE, u), x, z);
      else for (let q = 0; q < 2; q++) w.raw(mound(r * 1.1, r * (1.4 + q * 0.3), 5, x + q * 0.16, at(x + q * 0.16, z), z + (q % 2) * 0.12, q % 2 ? 0x3c4a34 : 0x4e5238), x + q * 0.16, z + (q % 2) * 0.12);
    });
  }
}
