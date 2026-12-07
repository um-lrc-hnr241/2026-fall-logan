// js/world/landmarks/mesa-dressing.js: "more life" set dressing for the Mesa, as extra pieces merged into the existing solid and glow meshes (+0 draw calls).
// Interior (all from the lab scenes of S1E1-S1E10): cold storage row of standing hosts, gurneys in the repair lab, programming workstations, server racks.
// Exterior (generic lived-in dressing, not episode-sourced): parked utility buggies, transit cases, bollard lamps along the approach, roof plant.
// No text anywhere; nothing is solid (the entrance, the walk to the E prompt spot and the staff spots stay clear).
import { heightAt } from "../height.js";
import { box, piece } from "./parts.js";
import { MESA, toWorld } from "./mesa-plan.js";

const WHITE = 0xe9ecef, GREY = 0x9aa0a8, DARK = 0x4a4f58, SKIN = 0xe6d9cc, SCREEN = 0x7fd0ff, LED_G = 0x7dffa8, LED_A = 0xffc080, LAMP = 0xfff0c8, WOOD2 = 0x4e3322, TARP = 0x5a6a52;

/** A little builder: parts are given in a local frame (ox east, oz south, oy up from y) and rotated by `ang` about (cx, cz). */
function group(cx, cz, y, ang = 0) {
  const solid = [], lit = [], c = Math.cos(ang), s = Math.sin(ang);
  const put = (list) => (w, h, d, ox, oy, oz, hex) => list.push(box(w, h, d, cx + ox * c + oz * s, y + oy, cz - ox * s + oz * c, hex, ang));
  return { add: put(solid), glow: put(lit), solid, lit };
}
const ground = (x, z, r = 0.5) => Math.min(heightAt(x, z), heightAt(x + r, z), heightAt(x - r, z), heightAt(x, z + r), heightAt(x, z - r));

export function mesaDressing(F, top) {
  const out = [], solid = [], lit = [];
  const flush = (g, name, x, z, y) => { solid.push(...g.solid); lit.push(...g.lit); void name; void x; void z; void y; };
  const floorY = (u, v) => heightAt(MESA.x + u, MESA.z + v) + 0.06;

  // S1E1-S1E10: cold storage, hosts stored standing in a row against the north wall (blank, still, nothing written on them)
  { const [x0, z0] = toWorld(0, -9.7), y = floorY(0, -9.7), g = group(x0, z0, y, 0);
    g.add(8.2, 0.12, 0.9, -0.6, 0, 0, DARK); // low plinth rail they stand on
    g.add(8.2, 0.08, 0.1, -0.6, 2.05, -0.38, GREY); // overhead bar they hang from
    for (let i = 0; i < 6; i++) { const ox = -3.6 + i * 1.2;
      g.add(0.2, 0.85, 0.22, ox - 0.12, 0.12, 0, SKIN); g.add(0.2, 0.85, 0.22, ox + 0.12, 0.12, 0, SKIN);
      g.add(0.46, 0.62, 0.26, ox, 0.97, 0, SKIN);
      g.add(0.12, 0.7, 0.14, ox - 0.31, 0.88, 0, SKIN); g.add(0.12, 0.7, 0.14, ox + 0.31, 0.88, 0, SKIN);
      g.add(0.24, 0.26, 0.24, ox, 1.6, 0, SKIN);
      g.add(0.03, 0.4, 0.03, ox, 1.65, -0.38, GREY); } // hanging strap
    g.glow(8.2, 0.05, 0.05, -0.6, 2.3, -0.4, LED_G); // cold-storage status strip
    flush(g); }

  // S1E1: hosts are wheeled through the lab on gurneys; two stand in the repair lab beside the benches (one sheeted)
  for (const [u, v, covered] of [[-12.5, 4.6, true], [-12.5, 8.0, false]]) {
    const [x, z] = toWorld(u, v), y = floorY(u, v), g = group(x, z, y, Math.PI / 2);
    g.add(0.7, 0.05, 2.0, 0, 0.82, 0, WHITE);
    for (const [a, b] of [[-0.3, -0.9], [0.3, -0.9], [-0.3, 0.9], [0.3, 0.9]]) { g.add(0.05, 0.78, 0.05, a, 0.04, b, GREY); g.add(0.1, 0.06, 0.1, a, 0, b, DARK); }
    g.add(0.6, 0.05, 1.8, 0, 0.35, 0, GREY);
    g.add(0.68, 0.04, 0.5, 0, 0.87, -0.7, GREY); // raised head end
    if (covered) { g.add(0.5, 0.18, 1.5, 0, 0.87, 0.1, 0xd8d6cc); g.add(0.3, 0.14, 0.3, 0, 0.9, -0.55, 0xd8d6cc); }
    flush(g); }

  // programming: a workstation row under the north-wall screens (lit monitors, keyboards, stools); Elsie's and Bernard's spots stay open
  for (let i = 0; i < 4; i++) { const u = 4.5 + i * 2.7, [x, z] = toWorld(u, -9.6), y = floorY(u, -9.6), g = group(x, z, y, 0);
    g.add(1.9, 0.06, 0.8, 0, 0.74, 0, WHITE); g.add(0.06, 0.74, 0.7, -0.88, 0, 0, GREY); g.add(0.06, 0.74, 0.7, 0.88, 0, 0, GREY);
    g.add(0.08, 0.22, 0.08, 0, 0.8, -0.2, DARK); g.add(0.7, 0.42, 0.05, 0, 1.0, -0.28, DARK); g.glow(0.62, 0.34, 0.03, 0, 1.04, -0.24, SCREEN);
    g.add(0.5, 0.03, 0.18, 0, 0.8, 0.12, DARK); g.add(0.14, 0.04, 0.12, 0.7, 0.8, 0.1, GREY);
    g.add(0.4, 0.05, 0.4, 0.0, 0.5, 0.95, DARK); g.add(0.06, 0.5, 0.06, 0, 0, 0.95, GREY); g.add(0.3, 0.04, 0.3, 0, 0, 0.95, GREY);
    flush(g); }
  // programming: server racks along the east wall (dark cabinets, rows of status lights)
  for (let i = 0; i < 5; i++) { const v = -9.3 + i * 1.3, [x, z] = toWorld(14.0, v), y = floorY(14, v), g = group(x, z, y, 0);
    g.add(0.8, 2.1, 0.9, 0, 0, 0, DARK); g.add(0.84, 0.05, 0.94, 0, 2.1, 0, GREY);
    for (let k = 0; k < 6; k++) g.glow(0.04, 0.05, 0.5, -0.42, 0.35 + k * 0.28, 0, (k + i) % 3 ? LED_G : LED_A);
    flush(g); }
  // lobby: a long plain bench along the office wall, and a dark wall rack of lab coats beside the door (just shapes)
  { const [x, z] = toWorld(-4.5, 4.6), y = floorY(-4.5, 4.6), g = group(x, z, y, Math.PI / 2);
    g.add(2.4, 0.06, 0.5, 0, 0.44, 0, WHITE); g.add(0.06, 0.44, 0.4, -1.0, 0, 0, GREY); g.add(0.06, 0.44, 0.4, 1.0, 0, 0, GREY); g.add(2.4, 0.4, 0.06, 0, 0.5, -0.24, WHITE);
    flush(g); }

  // exterior: bollard lamps on both sides of the approach (lit heads, no light sources)
  for (const side of [-1, 1]) for (const v of [13, 16, 19, 22]) { const u = side * 5.2, [x, z] = toWorld(u, v), y = ground(x, z, 0.2), g = group(x, z, y - 0.1, 0);
    g.add(0.22, 1.2, 0.22, 0, 0, 0, DARK); g.add(0.3, 0.2, 0.3, 0, 1.15, 0, GREY); g.glow(0.24, 0.16, 0.24, 0, 1.22, 0, LAMP); flush(g); }
  // exterior: two parked white utility buggies nose-in to the south wall, west of the entrance, headlamps lit
  for (const [u, v, ang] of [[-9.6, 14.2, 0.15], [-13.2, 13.6, -0.1]]) { const [x, z] = toWorld(u, v), y = ground(x, z, 1.2) + 0.05, g = group(x, z, y, ang);
    g.add(1.5, 0.45, 2.7, 0, 0.35, 0, WHITE); g.add(1.3, 0.3, 0.9, 0, 0.8, -0.8, GREY);
    g.add(1.3, 0.12, 0.8, 0, 0.8, 0.55, DARK); g.add(1.3, 0.5, 0.1, 0, 0.9, 0.95, DARK);
    for (const px of [-0.65, 0.65]) { g.add(0.07, 1.0, 0.07, px, 0.8, -0.2, GREY); g.add(0.07, 1.0, 0.07, px, 0.8, 0.95, GREY); }
    g.add(1.45, 0.07, 1.4, 0, 1.78, 0.4, WHITE); // canopy
    for (const [wx, wz] of [[-0.78, -0.9], [0.78, -0.9], [-0.78, 0.95], [0.78, 0.95]]) g.add(0.22, 0.62, 0.62, wx, -0.05, wz, DARK);
    g.glow(0.22, 0.14, 0.05, -0.5, 0.55, -1.38, LAMP); g.glow(0.22, 0.14, 0.05, 0.5, 0.55, -1.38, LAMP);
    flush(g); }
  // exterior: stacked white transit cases (a long host-sized case on two blocks, a tarped pile) at the west end of the facade
  { const [x, z] = toWorld(-17.6, 12.4), y = ground(x, z, 1.5), g = group(x, z, y, 0.2);
    g.add(0.3, 0.2, 0.5, -1.1, 0, 0, WOOD2); g.add(0.3, 0.2, 0.5, 1.1, 0, 0, WOOD2); g.add(2.6, 0.5, 0.9, 0, 0.2, 0, WHITE); g.add(2.6, 0.06, 0.94, 0, 0.7, 0, GREY);
    g.add(1.2, 0.8, 0.9, -0.7, 0.76, 0, GREY); g.add(1.3, 0.5, 1.0, 1.4, 0, 1.4, WHITE); g.add(1.0, 0.45, 0.9, 1.4, 0.5, 1.4, TARP);
    g.add(0.8, 0.6, 0.8, -1.2, 0, 1.5, WHITE); g.add(0.7, 0.5, 0.7, -0.4, 0, 1.7, GREY);
    flush(g); }
  // exterior: roof plant (air handlers with fan grilles, a mast with a lit tip) set back from the edge
  { const gy = top + 0.5;
    for (const u of [-10, -1, 9]) { const [x, z] = toWorld(u, -5), g = group(x, z, gy, 0);
      g.add(3.0, 1.0, 1.8, 0, 0, 0, GREY); g.add(2.8, 0.1, 1.6, 0, 1.0, 0, DARK);
      for (let k = 0; k < 4; k++) g.add(0.5, 0.5, 0.06, -1.0 + k * 0.67, 0.25, 0.92, DARK);
      g.add(0.5, 0.5, 0.5, 1.9, 0, 0, DARK);
      flush(g); }
    const [x, z] = toWorld(12, 7), g = group(x, z, gy, 0);
    g.add(0.12, 4.0, 0.12, 0, 0, 0, GREY); g.add(1.2, 0.08, 0.08, 0, 3.0, 0, GREY); g.glow(0.2, 0.2, 0.2, 0, 4.0, 0, 0xff7060);
    flush(g); }

  out.push(piece("dressing", solid, MESA.x, MESA.z, F, []));
  out.push(Object.assign(piece("dressing-glow", lit, MESA.x, MESA.z, F, []), { glow: true }));
  return out;
}
