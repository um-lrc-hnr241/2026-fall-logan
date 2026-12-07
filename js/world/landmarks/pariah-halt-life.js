// Pariah Halt (S1E5 Contrapasso & S1E7 Trompe L'Oeil): El Lazo's freight car on a rail spur,
// nitroglycerin crates & supply wagon, poker table with stools & lantern, outlaw campfire,
// hitching rail with saddled horses & trough, and trackside handcart.
// All geometry merges into the existing halt scene mesh (+0 draw calls).
import { heightAt } from "../height.js";
import { box, post, mound, rock, disc, footprint } from "./parts.js";
import { seated } from "./wave2.js";

const WOOD = 0x6a5e50, DARK_WOOD = 0x4e3e2e, CRATE = 0x5a4632, LID = 0x8a7650, STONE = 0x6e6a62;
const IRON = 0x58585e, IRON_D = 0x24201e, BARN = 0x6a3a30, ROOF = 0x3a2a24, PLANK = 0x4a2a22, DOOR = 0x3a2420;
const GLOW = 0xffd27a, HIDE = 0x9b8060, WATER = 0x22364a, FELT = 0x2f5a3a, PALE = 0xe8e0c8;
const at = (x, z) => heightAt(x, z) - 0.05;

function wall(w, x, z, W, D, h, hex, yaw = 0, y0 = null, sink = 0.1) {
  return w.add(seated(x, z, W, D, h, hex, yaw, y0, sink));
}

function barrel(w, x, z, hex = WOOD) {
  const y = at(x, z);
  w.raw(post(0.28, 0.25, 0.78, 8, x, y, z, hex), x, z);
  for (const dy of [0.18, 0.58]) w.geos.push(post(0.295, 0.295, 0.05, 8, x, y + dy, z, IRON_D));
  w.geos.push(mound(0.27, 0.04, 8, x, y + 0.78, z, DARK_WOOD));
}

function crateStack(w, x, z, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const u of [-0.34, 0.34]) {
    const cx = x + u * c, cz = z - u * s, k = wall(w, cx, cz, 0.62, 0.62, 0.46, CRATE, yaw);
    w.geos.push(box(0.64, 0.06, 0.64, cx, k.y + 0.4, cz, LID, yaw));
    if (u > 0) {
      w.geos.push(box(0.6, 0.44, 0.6, cx, k.y + 0.46, cz, CRATE, yaw + 0.2), box(0.62, 0.05, 0.62, cx, k.y + 0.86, cz, LID, yaw + 0.2));
    }
  }
}

function table(w, x, z, W, D, hex, yaw = 0, legH = 0.75) {
  const pts = footprint(x, z, W - 0.16, D - 0.16, yaw).slice(1), base = Math.max(...pts.map(([a, b]) => at(a, b)));
  for (const [a, b] of pts) w.raw(post(0.04, 0.05, base + legH - at(a, b), 5, a, at(a, b), b, hex), a, b);
  w.geos.push(box(W, 0.06, D, x, base + legH, z, hex, yaw));
  return base + legH + 0.06;
}

function lanternPost(w, x, z, yaw, armDir = 1) {
  const y = at(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
  w.raw(post(0.05, 0.07, 2.7, 6, x, y, z, IRON_D), x, z);
  w.geos.push(box(0.18, 0.22, 0.18, x, y, z, IRON_D, yaw));
  const ax = x + armDir * 0.24 * c, az = z - armDir * 0.24 * s;
  const lx = x + armDir * 0.44 * c, lz = z - armDir * 0.44 * s;
  w.geos.push(box(0.5, 0.06, 0.06, ax, y + 2.66, az, IRON_D, yaw),
    box(0.22, 0.28, 0.22, lx, y + 2.36, lz, GLOW, yaw),
    box(0.28, 0.05, 0.28, lx, y + 2.64, lz, IRON_D, yaw));
}

function horse(w, x, z, col, yaw) {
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
    box(0.76, 0.1, 0.78, x, y + 1.42, z, HIDE, yaw),
    box(0.46, 0.16, 0.54, x, y + 1.52, z, DARK_WOOD, yaw)
  );
}

/** Build all Pariah Halt scene props around P(u, v). */
export function pariahHaltLife(w, P, rot, yawAlong) {
  const cy = Math.cos(yawAlong), sy = Math.sin(yawAlong);

  // 1. Rail spur / siding under the freight car (S1E5)
  for (let i = 0; i < 14; i++) {
    const [tx, tz] = P(-5.8 + i * 0.85, 9.5);
    wall(w, tx, tz, 0.22, 2.0, 0.1, DARK_WOOD, yawAlong, "max", 0.03);
  }
  const [r1x, r1z] = P(-0.3, 9.5 - 0.72), [r2x, r2z] = P(-0.3, 9.5 + 0.72);
  const spurY = Math.max(at(r1x, r1z), at(r2x, r2z)) + 0.08;
  w.geos.push(box(12.2, 0.08, 0.1, r1x, spurY, r1z, IRON, yawAlong), box(12.2, 0.08, 0.1, r2x, spurY, r2z, IRON, yawAlong));
  const [bx, bz] = P(-6.1, 9.5);
  wall(w, bx, bz, 0.35, 1.9, 0.75, DARK_WOOD, yawAlong);

  // 2. El Lazo's freight car stub on wheel bogies, battens, sliding door, ramp & lantern (S1E5)
  const [cx, cz] = P(-1, 9.5), Q = (u, v) => [cx + u * cy + v * sy, cz - u * sy + v * cy];
  const carY = spurY + 0.58;
  w.geos.push(box(6.4, 2.25, 2.4, cx, carY, cz, BARN, yawAlong), box(6.6, 0.14, 2.6, cx, carY + 2.25, cz, ROOF, yawAlong));
  for (const bu of [-2.1, 1.5]) {
    for (const du of [-0.45, 0.45]) {
      for (const dv of [-0.74, 0.74]) {
        const [wx, wz] = Q(bu + du, dv);
        w.geos.push(disc(0.28, 0.09, 8, wx, spurY + 0.04, wz, IRON_D, yawAlong + Math.PI / 2));
      }
      const [ax, az] = Q(bu + du, 0);
      w.geos.push(box(0.1, 0.1, 1.6, ax, spurY + 0.28, az, IRON, yawAlong));
    }
    const [fx, fz] = Q(bu, 0);
    w.geos.push(box(1.3, 0.18, 1.7, fx, spurY + 0.42, fz, IRON_D, yawAlong));
  }
  for (const sg of [-1, 1]) {
    const vv = sg * 1.24;
    for (let i = 0; i < 12; i++) {
      const uu = -3.0 + i * 0.545;
      if (Math.abs(uu - 0.4) > 0.9) { const [px, pz] = Q(uu, vv); w.geos.push(box(0.09, 1.95, 0.04, px, carY + 0.2, pz, PLANK, yawAlong)); }
    }
    const [dx, dz] = Q(0.4, vv + sg * 0.02), [rx, rz] = Q(0.9, vv + sg * 0.06), [hx, hz] = Q(-0.2, vv + sg * 0.07);
    w.geos.push(box(1.7, 1.95, 0.06, dx, carY + 0.2, dz, DOOR, yawAlong),
      box(3.4, 0.09, 0.1, rx, carY + 2.08, rz, ROOF, yawAlong),
      box(0.06, 0.4, 0.06, hx, carY + 0.95, hz, IRON, yawAlong));
    for (const u of [-3.1, 3.1]) {
      const [qx, qz] = Q(u, vv);
      w.geos.push(box(0.16, 2.28, 0.1, qx, carY, qz, ROOF, yawAlong));
    }
  }
  // End ladder, brake wheel & hanging lantern by the door
  const [lx, lz] = Q(-3.24, 0.6), [llx, llz] = Q(-1.5, -1.32), [rmpx, rmpz] = Q(0.4, -1.65);
  for (const dv of [-0.2, 0.2]) { const [rx, rz] = Q(-3.24, 0.6 + dv); w.geos.push(box(0.06, 2.2, 0.06, rx, carY + 0.1, rz, IRON, yawAlong)); }
  for (let r = 0; r < 5; r++) w.geos.push(box(0.06, 0.05, 0.42, lx, carY + 0.35 + r * 0.42, lz, IRON, yawAlong));
  w.geos.push(box(0.22, 0.26, 0.22, llx, carY + 1.55, llz, GLOW, yawAlong), box(0.26, 0.05, 0.26, llx, carY + 1.81, llz, IRON_D, yawAlong));
  w.geos.push(box(1.4, 0.12, 0.9, rmpx, carY - 0.32, rmpz, DARK_WOOD, yawAlong, 0, 0.25));

  // 3. Nitroglycerin crates, barrels & supply wagon (S1E5)
  const [kx, kz] = P(3.4, 8.3); crateStack(w, kx, kz, yawAlong);
  for (const [u, v] of [[2.6, 11.4], [3.3, 11.6], [4.6, 7.6]]) { const [bx2, bz2] = P(u, v); barrel(w, bx2, bz2); }
  const [wx, wz] = P(5.4, 10.2), wy = at(wx, wz), wc = Math.cos(yawAlong + 0.25), ws = Math.sin(yawAlong + 0.25);
  w.geos.push(box(2.1, 0.12, 1.25, wx, wy + 0.48, wz, DARK_WOOD, yawAlong + 0.25),
    box(2.1, 0.35, 0.08, wx + 0.6 * ws, wy + 0.6, wz + 0.6 * wc, WOOD, yawAlong + 0.25),
    box(2.1, 0.35, 0.08, wx - 0.6 * ws, wy + 0.6, wz - 0.6 * wc, WOOD, yawAlong + 0.25));
  for (const [du, dv] of [[-0.75, -0.7], [0.75, -0.7], [-0.75, 0.7], [0.75, 0.7]]) {
    const wwx = wx + du * wc + dv * ws, wwz = wz - du * ws + dv * wc;
    w.geos.push(disc(0.38, 0.09, 10, wwx, wy, wwz, WOOD, yawAlong + 0.25 + Math.PI / 2));
  }
  w.geos.push(box(0.58, 0.44, 0.58, wx - 0.35 * wc, wy + 0.6, wz + 0.35 * ws, CRATE, yawAlong + 0.25),
    box(0.6, 0.05, 0.6, wx - 0.35 * wc, wy + 1.04, wz + 0.35 * ws, LID, yawAlong + 0.25),
    box(0.5, 0.38, 0.5, wx + 0.4 * wc, wy + 0.6, wz - 0.4 * ws, CRATE, yawAlong + 0.4));

  // 4. Poker table with stools, chips, bottle & lantern (S1E7)
  const [tx2, tz2] = P(-6.4, 10.6), top = table(w, tx2, tz2, 1.35, 1.35, FELT, rot);
  w.geos.push(box(0.14, 0.01, 0.2, tx2 - 0.2, top + 0.005, tz2, PALE, rot + 0.3),
    box(0.14, 0.01, 0.2, tx2 + 0.1, top + 0.005, tz2 + 0.15, PALE, rot - 0.2),
    post(0.05, 0.05, 0.06, 6, tx2 - 0.3, top, tz2 + 0.28, 0xc83e2b),
    post(0.05, 0.05, 0.08, 6, tx2 + 0.28, top, tz2 - 0.22, PALE),
    post(0.04, 0.05, 0.24, 6, tx2 - 0.05, top, tz2 - 0.32, 0x3b4e2b),
    box(0.16, 0.22, 0.16, tx2 + 0.38, top, tz2 + 0.34, GLOW, rot),
    box(0.2, 0.04, 0.2, tx2 + 0.38, top + 0.22, tz2 + 0.34, IRON_D, rot));
  for (const [du, dv] of [[-1.05, 0], [1.05, 0], [0, -1.05]]) {
    const [sx, sz] = P(-6.4 + du, 10.6 + dv), sy2 = at(sx, sz);
    w.raw(post(0.22, 0.24, 0.45, 7, sx, sy2, sz, DARK_WOOD), sx, sz);
    w.geos.push(mound(0.24, 0.04, 7, sx, sy2 + 0.45, sz, WOOD));
  }

  // 5. Outlaw campfire, static embers/flames/smoke & bedrolls (S1E5)
  const [fx, fz] = P(-9.6, 10.2), fy = at(fx, fz);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, rx = fx + Math.cos(a) * 0.65, rz = fz + Math.sin(a) * 0.65;
    w.raw(rock(0.22, 0.22, rx, at(rx, rz), rz, STONE, a), rx, rz);
  }
  w.geos.push(mound(0.55, 0.12, 8, fx, fy + 0.02, fz, 0xe54b16));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.3, qx = fx + Math.cos(a) * 0.24, qz = fz + Math.sin(a) * 0.24;
    w.geos.push(mound(0.16, 0.38 + (k % 2) * 0.14, 5, qx, fy + 0.08, qz, 0xff9b27),
      mound(0.08, 0.22, 5, qx, fy + 0.1, qz, 0xffdc72));
  }
  for (let s = 0; s < 3; s++) {
    w.geos.push(mound(0.22 + s * 0.08, 0.35, 6, fx + s * 0.08, fy + 0.9 + s * 0.55, fz - s * 0.05, 0x625e68));
  }
  const [lgx, lgz] = P(-9.6, 11.8); wall(w, lgx, lgz, 1.8, 0.42, 0.35, DARK_WOOD, yawAlong + 0.1);
  const [brx, brz] = P(-11.1, 11.2); wall(w, brx, brz, 1.5, 0.85, 0.1, HIDE, yawAlong - 0.3);
  w.geos.push(post(0.16, 0.16, 0.8, 7, brx - 0.5, at(brx, brz) + 0.16, brz, 0x755742, Math.PI / 2, yawAlong - 0.3));

  // 6. Arrival-side hitching rail, water trough & two saddled horses (S1E5)
  const [hrx, hrz] = P(-6.5, -5.2), hry = at(hrx, hrz);
  for (const du of [-1.6, 0, 1.6]) {
    const [px, pz] = P(-6.5 + du, -5.2);
    w.raw(post(0.06, 0.08, 1.25, 6, px, at(px, pz), pz, DARK_WOOD), px, pz);
  }
  w.geos.push(box(3.5, 0.09, 0.09, hrx, hry + 1.12, hrz, WOOD, yawAlong));
  const [trx, trz] = P(-6.5, -4.3), try2 = at(trx, trz);
  wall(w, trx, trz, 1.7, 0.62, 0.42, DARK_WOOD, yawAlong);
  w.geos.push(box(1.5, 0.04, 0.46, trx, try2 + 0.42, trz, WATER, yawAlong));
  const [h1x, h1z] = P(-7.3, -6.5), [h2x, h2z] = P(-5.6, -6.6);
  horse(w, h1x, h1z, 0x5e4030, rot + 0.15);
  horse(w, h2x, h2z, 0x9a8061, rot - 0.2);

  // 7. Arrival-side lantern post, handcart & barrels (S1E5)
  const [lpx, lpz] = P(4.8, -4.6); lanternPost(w, lpx, lpz, yawAlong, -1);
  const [hcx, hcz] = P(6.3, -5.2), hcy = at(hcx, hcz);
  w.geos.push(box(1.4, 0.1, 0.9, hcx, hcy + 0.38, hcz, WOOD, yawAlong - 0.2),
    box(0.55, 0.38, 0.42, hcx, hcy + 0.48, hcz, 0x4a3426, yawAlong - 0.2));
  for (const dv of [-0.5, 0.5]) {
    const [wx2, wz2] = P(6.3 + dv * 0.2, -5.2 + dv * 0.95);
    w.geos.push(disc(0.32, 0.08, 8, wx2, hcy, wz2, DARK_WOOD, yawAlong - 0.2 + Math.PI / 2));
  }
  const [b3x, b3z] = P(5.2, -6.0); barrel(w, b3x, b3z);
  // Coiled rope & saddle crate by the hitching rail
  const [rcx, rcz] = P(-4.2, -5.5), rcy = at(rcx, rcz);
  w.raw(post(0.22, 0.24, 0.14, 10, rcx, rcy, rcz, LID), rcx, rcz);
  w.geos.push(post(0.14, 0.14, 0.15, 8, rcx, rcy + 0.02, rcz, DARK_WOOD));

  // 8. Yard perimeter: split-rail fence behind the horses, firewood stack, camp dog & water barrel by the car (S1E5)
  for (let i = 0; i < 4; i++) {
    const [fx1, fz1] = P(-10.2 + i * 2.1, -8.5), fy1 = at(fx1, fz1);
    w.raw(post(0.06, 0.08, 1.15, 6, fx1, fy1, fz1, DARK_WOOD), fx1, fz1);
    if (i < 3) {
      const [rx1, rz1] = P(-9.15 + i * 2.1, -8.5), ry1 = at(rx1, rz1);
      w.geos.push(box(2.15, 0.07, 0.07, rx1, ry1 + 0.55, rz1, WOOD, yawAlong),
        box(2.15, 0.07, 0.07, rx1, ry1 + 0.95, rz1, WOOD, yawAlong));
    }
  }
  // Firewood stack beside the campfire
  const [fwx, fwz] = P(-10.8, 9.2), fwy = at(fwx, fwz);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3 - row; col++) {
    const [lx2, lz2] = P(-10.8 + (col - (2 - row) * 0.5) * 0.2, 9.2);
    w.geos.push(post(0.08, 0.08, 0.75, 6, lx2, fwy + 0.08 + row * 0.15, lz2, DARK_WOOD, Math.PI / 2, yawAlong));
  }
  // Static low-poly camp dog resting near the campfire
  const [dgx, dgz] = P(-8.2, 9.6), dgy = at(dgx, dgz);
  w.raw(box(0.55, 0.28, 0.28, dgx, dgy, dgz, 0x7c5a3c, rot + 0.4), dgx, dgz);
  w.geos.push(box(0.24, 0.24, 0.22, dgx - 0.28, dgy + 0.22, dgz - 0.12, 0x7c5a3c, rot + 0.4),
    box(0.14, 0.12, 0.14, dgx - 0.4, dgy + 0.24, dgz - 0.17, 0x4e3e2e, rot + 0.4),
    box(0.08, 0.12, 0.06, dgx - 0.24, dgy + 0.44, dgz - 0.18, 0x5a3e28, rot + 0.4),
    box(0.08, 0.12, 0.06, dgx - 0.24, dgy + 0.44, dgz - 0.06, 0x5a3e28, rot + 0.4),
    post(0.04, 0.03, 0.3, 5, dgx + 0.3, dgy + 0.16, dgz + 0.12, 0x7c5a3c, 0.6, rot + 0.4));
  // Extra water barrel & crate stack behind the freight car
  const [b4x, b4z] = P(-2.2, 12.2); barrel(w, b4x, b4z);
  const [c2x, c2z] = P(0.6, 12.0); crateStack(w, c2x, c2z, yawAlong - 0.3);
}
