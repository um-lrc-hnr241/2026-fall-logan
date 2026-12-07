// js/world/hosts.js (WP5): six low-poly host figures, one per member, built from boxes, cylinders and cones (conv. 21).
// No likenesses: each figure is a mannequin with its own silhouette (coat cut, hat shape) and its own coat and hat colours
// (02 decision 15 identifier colours). Readable at night through the pale rim hull (town.js hulls the "hosts" chunk), a hand
// lantern (windowGlow bulb) and a lantern pool at the feet. Static: no bob, no head turn (cut list 1).
// Facing: town.json gives hosts rot 0, so each one turns to face the street axis (x = 0), the same way layout.approach()
// looks at them (yaw -side * PI/2).
import * as THREE from "three";
import { Kit } from "./buildings.js";
import { PAL } from "../style/materials.js";

const SKIN = 0xcfa586;
const BOOT = 0x2a1c16;
const EYE = 0x1a1210, BROW = 0x3a2a20, NOSE = 0xb88c6e, MOUTH = 0x6a2a24;
const LANTERN_IRON = 0x2b2630;

const cyl = (rt, rb, h, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg);
const sph = (r, ws = 8, hs = 6) => new THREE.SphereGeometry(r, ws, hs);
const dome = (r) => new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);

/** Per-member look. coat/hat are the identifier colours; `build` picks the silhouette function below. */
export const HOST_LOOKS = Object.freeze({
  aaron: { coat: 0x3f6fb0, hat: 0xd9cdb0, trim: 0xe8dcc0, build: "duster" },
  ian: { coat: 0x4f8a5a, hat: 0x3b2f2a, trim: 0xe8dcc0, build: "jacket" },
  jonah: { coat: 0x9a3b32, hat: 0x1c1c24, trim: 0xd8c27a, build: "frock" },
  kaylee: { coat: 0xd0a83a, hat: 0x2f5c63, trim: 0xf0e6d0, build: "dress" },
  neve: { coat: 0x7a4f9a, hat: 0xe6dcc8, trim: 0x4a2f60, build: "shawl" },
  noah: { coat: 0xc4733a, hat: 0x241c18, trim: 0xe8dcc0, build: "poncho" },
});

export const hostStem = (id) => String(id).replace(/^host-/, "");

function legs(k, color, h = 0.85, spread = 0.16) {
  for (const x of [-spread, spread]) {
    k.box(0.22, h, 0.26, x, 0.2 + h / 2, 0, color, { outline: true });
    k.box(0.26, 0.2, 0.4, x, 0.1, 0.05, BOOT, { outline: true });
  }
}

function head(k, y, hair) {
  k.geo(sph(0.18), 0, y, 0, SKIN, { outline: true });
  for (const x of [-0.07, 0.07]) {
    k.box(0.035, 0.045, 0.02, x, y + 0.02, 0.17, EYE);
    k.box(0.06, 0.014, 0.02, x, y + 0.066, 0.168, BROW);
  }
  k.box(0.036, 0.06, 0.05, 0, y - 0.025, 0.178, NOSE);
  k.box(0.08, 0.014, 0.02, 0, y - 0.08, 0.158, MOUTH);
  if (hair) hair(k, y);
}

/** Arms: left hangs, right is bent forward holding the lantern. */
function arms(k, color, shoulderY, x = 0.4) {
  k.box(0.16, 0.7, 0.18, -x, shoulderY - 0.36, 0, color, { outline: true });
  k.box(0.16, 0.34, 0.18, x, shoulderY - 0.16, 0.02, color, { outline: true });
  k.box(0.16, 0.16, 0.42, x, shoulderY - 0.3, 0.24, color, { outline: true }); // forearm forward
  k.box(0.12, 0.12, 0.12, x, shoulderY - 0.3, 0.5, SKIN);
  k.box(0.12, 0.12, 0.12, -x, shoulderY - 0.74, 0.02, SKIN);
}

/** Hand lantern at the right hand (local x, y 1.12, z 0.5): iron frame in solid, bulb in the shared glow list. */
function lantern(k, x, y, z) {
  k.box(0.04, 0.2, 0.04, x, y + 0.04, z, LANTERN_IRON); // handle
  k.box(0.22, 0.05, 0.22, x, y - 0.22, z, LANTERN_IRON);
  k.box(0.22, 0.05, 0.22, x, y + 0.08 - 0.02, z, LANTERN_IRON);
  k.glowBox(0.17, 0.24, 0.17, x, y - 0.07, z, PAL.litDoor);
}

const LOOKS = {
  duster(k, c) { // long straight coat to the shins, tall cattleman crown
    legs(k, 0x30343f);
    k.geo(cyl(0.3, 0.46, 1.15, 8), 0, 1.0, 0, c.coat, { outline: true });
    k.box(0.72, 0.3, 0.42, 0, 1.55, 0, c.coat, { outline: true });
    k.box(0.08, 1.0, 0.04, 0, 1.02, 0.4, c.trim); // coat opening
    arms(k, c.coat, 1.66);
    head(k, 1.86);
    k.geo(cyl(0.44, 0.44, 0.035, 10), 0, 1.95, 0, c.hat, { outline: true });
    k.geo(cyl(0.15, 0.19, 0.3, 8), 0, 2.1, 0, c.hat, { outline: true });
    k.geo(cyl(0.195, 0.195, 0.05, 8), 0, 2.0, 0, c.trim);
    lantern(k, 0.4, 1.0, 0.52);
  },
  jacket(k, c) { // short jacket, bowler, vest line
    legs(k, 0x403a36, 0.9);
    k.box(0.66, 0.72, 0.38, 0, 1.45, 0, c.coat, { outline: true });
    k.box(0.3, 0.6, 0.02, 0, 1.45, 0.2, 0xd8cdb0); // waistcoat front
    arms(k, c.coat, 1.74);
    head(k, 1.92);
    k.geo(dome(0.21), 0, 1.98, 0, c.hat, { outline: true });
    k.geo(cyl(0.3, 0.3, 0.03, 10), 0, 1.97, 0, c.hat, { outline: true });
    k.geo(cyl(0.215, 0.215, 0.05, 8), 0, 2.0, 0, c.trim);
    lantern(k, 0.4, 1.0, 0.52);
  },
  frock(k, c) { // knee-length frock coat with tails, tall top hat: the tallest silhouette
    legs(k, 0x25252e);
    k.box(0.7, 0.8, 0.4, 0, 1.5, 0, c.coat, { outline: true });
    k.box(0.62, 0.62, 0.34, 0, 0.95, -0.04, c.coat, { outline: true }); // skirt
    k.box(0.14, 0.3, 0.08, 0, 1.55, 0.2, 0xe8dcc0); // cravat
    arms(k, c.coat, 1.8);
    head(k, 1.98);
    k.geo(cyl(0.29, 0.29, 0.03, 10), 0, 2.07, 0, c.hat, { outline: true });
    k.geo(cyl(0.18, 0.18, 0.42, 10), 0, 2.3, 0, c.hat, { outline: true });
    k.geo(cyl(0.185, 0.185, 0.07, 10), 0, 2.15, 0, c.trim);
    lantern(k, 0.42, 1.05, 0.52);
  },
  dress(k, c) { // bell skirt, small bodice, wide round brim and a hair bun
    k.geo(cyl(0.22, 0.56, 1.0, 10), 0, 0.72, 0, c.coat, { outline: true });
    k.box(0.1, 0.2, 0.1, -0.12, 0.1, 0.1, BOOT); k.box(0.1, 0.2, 0.1, 0.12, 0.1, 0.1, BOOT);
    k.box(0.52, 0.5, 0.32, 0, 1.45, 0, c.coat, { outline: true });
    k.box(0.54, 0.08, 0.34, 0, 1.2, 0, c.trim);
    arms(k, c.coat, 1.66, 0.36);
    head(k, 1.82, (kk, y) => { kk.geo(sph(0.1, 6, 4), 0, y + 0.02, -0.2, 0x3a2a20, { outline: true }); kk.geo(dome(0.19), 0, y + 0.03, -0.01, 0x3a2a20); });
    k.geo(cyl(0.5, 0.5, 0.03, 12), 0, 1.97, 0, c.hat, { outline: true });
    k.geo(cyl(0.2, 0.2, 0.14, 10), 0, 2.05, 0, c.hat, { outline: true });
    k.geo(cyl(0.205, 0.205, 0.05, 10), 0, 2.0, 0, c.trim);
    lantern(k, 0.36, 1.02, 0.5);
  },
  shawl(k, c) { // long coat under a broad shawl, bare head with a braid and a small cap
    legs(k, 0x3a3340);
    k.geo(cyl(0.3, 0.42, 0.95, 8), 0, 0.95, 0, c.coat, { outline: true });
    k.box(0.96, 0.34, 0.5, 0, 1.5, 0, c.trim, { outline: true }); // shawl: widest silhouette at the shoulders
    k.box(0.5, 0.5, 0.3, 0, 1.25, 0.06, c.coat);
    arms(k, c.trim, 1.68, 0.5);
    head(k, 1.86, (kk, y) => { kk.box(0.1, 0.5, 0.1, 0, y - 0.3, -0.2, 0x3a2a20, { outline: true }); });
    k.geo(dome(0.2), 0, 1.9, 0, c.hat, { outline: true });
    k.geo(cyl(0.22, 0.22, 0.04, 8), 0, 1.93, 0, c.hat);
    lantern(k, 0.5, 1.0, 0.5);
  },
  poncho(k, c) { // cone poncho with a neck scarf, very wide pinched brim
    legs(k, 0x2b2420);
    k.geo(cyl(0.16, 0.62, 1.15, 8), 0, 1.02, 0, c.coat, { outline: true });
    k.geo(cyl(0.2, 0.22, 0.12, 8), 0, 1.62, 0, c.trim); // scarf
    arms(k, c.coat, 1.55, 0.42);
    head(k, 1.8);
    k.geo(cyl(0.56, 0.56, 0.03, 10), 0, 1.92, 0, c.hat, { outline: true });
    k.geo(cyl(0.12, 0.2, 0.26, 8), 0, 2.04, 0, c.hat, { outline: true });
    k.geo(cyl(0.2, 0.2, 0.04, 8), 0, 1.96, 0, c.trim);
    lantern(k, 0.42, 1.02, 0.52);
  },
};

/** Yaw that turns a host (front = +z at rot 0) toward the street axis. */
export function hostYaw(host) {
  const side = host.x > 0 ? 1 : host.x < 0 ? -1 : 0;
  return side === 0 ? 0 : -side * Math.PI / 2;
}

/** makeHost(host) -> {id, stem, solid, glow, pool, yaw}. host = layout place record (kind "host"). */
export function makeHost(host) {
  const stem = hostStem(host.id);
  const look = HOST_LOOKS[stem] || { coat: PAL.grey, hat: PAL.roof, trim: PAL.trim, build: "jacket" };
  const yaw = hostYaw(host);
  const kit = new Kit(new THREE.Matrix4().makeRotationY(yaw).setPosition(host.x, 0, host.z));
  LOOKS[look.build](kit, look);
  return { id: host.id, stem, solid: kit.solid, glow: kit.glow, pool: { x: host.x, z: host.z }, yaw };
}
