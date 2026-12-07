// js/world/buildings.js (WP4a): the building kit. makeBuilding(spec) turns one layout place record into
// world-space, vertex-coloured parts: `solid` (merged into chunks, rim on walls/roofs) and `glow` (one windowGlow mesh).
// Variants built here: falsefront, gable, church, plus arch (the gate) and gray-box fallbacks for corner/scaffold
// (WP4b replaces them). Signs, props and hosts are WP5 (style/signs.js, world/props.js, world/hosts.js): makeBuilding only
// returns `sign` (4:1 mount point, `both` = readable from both faces) and `door` mount points.
//
// Local frame: origin at footprint centre on the ground, front face at +z (rot 0 faces +z), rot turns it (layout.js).
import * as THREE from "three";
import { PAL, wallColor } from "../style/materials.js";
import { bakeColor } from "./merge.js";

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Collects boxes and prisms in the local frame, applies the placement matrix, bakes vertex colours. */
export class Kit {
  constructor(placement) {
    this.placement = placement; // Matrix4 local -> world
    this.solid = [];
    this.glow = [];
  }
  _push(list, geo, x, y, z, color, rot, outline, dayColor) {
    _e.set(rot?.[0] || 0, rot?.[1] || 0, rot?.[2] || 0, "XYZ");
    _q.setFromEuler(_e);
    _m.compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(1, 1, 1)).premultiply(this.placement);
    geo.applyMatrix4(_m);
    const baked = bakeColor(geo, color);
    if (dayColor !== undefined) { // day-rig colour: merge.js keeps it as colorDay, town.js swaps `color` on setRig
      const d = bakeColor(geo, dayColor).getAttribute("color");
      baked.setAttribute("colorDay", d);
    }
    list.push({ geo: baked, outline: !!outline });
  }
  /** Box w x h x d centred at (x,y,z). opts {rot:[rx,ry,rz], outline}. */
  box(w, h, d, x, y, z, color, opts = {}) {
    this._push(this.solid, new THREE.BoxGeometry(w, h, d), x, y, z, color, opts.rot, opts.outline, opts.dayColor);
  }
  /** Same, but into the unlit windowGlow list. */
  glowBox(w, h, d, x, y, z, color, opts = {}) {
    this._push(this.glow, new THREE.BoxGeometry(w, h, d), x, y, z, color, opts.rot, false);
  }
  geo(geo, x, y, z, color, opts = {}) {
    this._push(opts.glow ? this.glow : this.solid, geo, x, y, z, color, opts.rot, opts.outline);
  }
}

/** Triangular prism: base width w at y=0 (x from -w/2..w/2), apex at (0,rise), extruded along z from -d/2 to d/2. */
export function prismGeometry(w, rise, d) {
  const hw = w / 2, hd = d / 2;
  const A = [-hw, 0, hd], B = [hw, 0, hd], C = [0, rise, hd], A2 = [-hw, 0, -hd], B2 = [hw, 0, -hd], C2 = [0, rise, -hd];
  const tris = [
    [A, B, C], [B2, A2, C2], // front, back
    [A, C, A2], [C, C2, A2], // left slope
    [B, B2, C], [C, B2, C2], // right slope
    [A, A2, B], [B, A2, B2], // floor
  ];
  const pos = [];
  for (const t of tris) for (const v of t) pos.push(...v);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function placementMatrix(spec) {
  return new THREE.Matrix4().makeRotationY(spec.rot || 0).setPosition(spec.x, 0, spec.z);
}

const isOpen = (spec) => (spec.state ?? spec.status ?? "open") !== "coming";

/** A window pane on a face. face: 'front' (u = x along the front) or 'left'/'right' (u = z along the side). */
function pane(kit, spec, open, face, u, y, pw, ph) {
  const { w, d } = spec;
  const front = face === "front";
  const sx = face === "left" ? -1 : 1;
  const at = (off) => (front ? [u, y, d / 2 + off] : [sx * (w / 2 + off), y, u]);
  const dim = (width, height, thick) => (front ? [width, height, thick] : [thick, height, width]);
  kit.box(...dim(pw + 0.3, ph + 0.3, 0.12), ...at(0.03), open ? PAL.trim : PAL.comingStrip);
  if (open) {
    kit.glowBox(...dim(pw, ph, 0.04), ...at(0.1), PAL.litWindow);
  } else {
    kit.box(...dim(pw, ph, 0.06), ...at(0.09), PAL.darkPane);
    for (const s of [-1, 1]) { // two shutter leaves closed over the pane
      const p = at(0.15);
      p[front ? 0 : 2] += (s * pw) / 4;
      kit.box(...dim(pw / 2, ph, 0.08), ...p, PAL.comingShutter);
    }
  }
}

/** Boardwalk, porch roof, posts, door and the windows shared by falsefront and gable. */
function frontage(kit, spec, open, upperRows) {
  const { w, d, h } = spec;
  const roofY = 3.35;
  kit.box(w + 0.6, 0.18, 2.8, 0, 0.1, d / 2 + 1.4, PAL.boardwalk);
  kit.box(w + 0.6, 0.16, 2.7, 0, roofY, d / 2 + 1.4, PAL.roof, { rot: [0.1, 0, 0], outline: true });
  for (const x of [-w / 2, -w / 6, w / 6, w / 2]) kit.box(0.2, roofY - 0.1, 0.2, x, roofY / 2, d / 2 + 2.6, PAL.wood);
  // door: lit doorway panel on open places, shut and barred on coming ones
  kit.box(1.8, 2.7, 0.12, 0, 1.35 + 0.1, d / 2 + 0.03, open ? PAL.trim : PAL.comingStrip);
  if (open) {
    kit.glowBox(1.4, 2.4, 0.04, 0, 1.3, d / 2 + 0.1, PAL.litDoor);
  } else {
    kit.box(1.4, 2.4, 0.06, 0, 1.3, d / 2 + 0.09, PAL.door);
    for (const y of [0.7, 1.9]) kit.box(1.6, 0.16, 0.08, 0, y, d / 2 + 0.15, PAL.comingShutter);
  }
  // windows: two lower beside the door, upper rows, and two bays on each side wall
  for (const x of [-w * 0.31, w * 0.31]) pane(kit, spec, open, "front", x, 1.8, 1.5, 1.5);
  const ys = upperRows.length ? upperRows : [5.2];
  for (const y of ys) for (const x of [-w * 0.32, 0, w * 0.32]) pane(kit, spec, open, "front", x, y, 1.3, 1.5);
  for (const face of ["left", "right"]) for (const z of [-d / 4 - 0.5, d / 4 - 0.5]) {
    pane(kit, spec, open, face, z, 1.8, 1.3, 1.4);
    for (const y of ys) pane(kit, spec, open, face, z, y, 1.2, 1.4);
  }
  // hung lantern on the door-side post (a glow bulb: lit even when visited, nothing on coming places)
  // It hangs from a bracket on the post (it used to be a bare glow box floating 0.3 m beside the post: the "orange slab" up close).
  if (open) {
    const lz = d / 2 + 2.6, IRON = 0x2b2630;
    for (const s of [-1, 1]) {
      const lx = s * (w / 2 - 0.3);
      kit.box(0.34, 0.05, 0.05, s * (w / 2 - 0.17), 3.0, lz, IRON); // bracket arm from the post to the lantern
      kit.box(0.03, 0.22, 0.03, lx, 2.89, lz, IRON); // hanger
      kit.box(0.36, 0.06, 0.36, lx, 2.74, lz, IRON); // cap
      kit.glowBox(0.26, 0.36, 0.26, lx, 2.53, lz, PAL.litDoor);
      kit.box(0.34, 0.05, 0.34, lx, 2.32, lz, IRON); // base
      if (s === 1) {
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.box(0.03, 0.4, 0.03, lx + sx * 0.14, 2.53, lz + sz * 0.14, IRON);
      }
    }
  }
  void h;
}

function buildFalsefront(kit, spec, open) {
  const { w, d, h } = spec;
  const wall = open ? wallColor(spec.color) : PAL.comingWall;
  const tall = 2.6;
  kit.box(w, h, d, 0, h / 2, 0, wall, { outline: true });
  kit.box(w + 0.2, tall, 0.4, 0, h + tall / 2, d / 2 - 0.05, wall, { outline: true });
  // cornice cap on the sign parapet. Walk (night) view keeps main's pale cap; the day rig (landing / map) swaps it to
  // roof-dark (dayColor), because the pale, wider cap read from above as stray outline lines off the Build signs.
  kit.box(w + 0.7, 0.3, 0.55, 0, h + tall + 0.1, d / 2 + 0.03, open ? PAL.trim : PAL.comingStrip, { dayColor: PAL.roof });
  kit.box(w + 0.3, 0.2, d + 0.3, 0, h + 0.05, 0, PAL.roof, { outline: true });
  frontage(kit, spec, open, h > 9.5 ? [5.2, 7.7] : [5.2]);
  return { x: 0, y: h + tall / 2 - 0.05, z: d / 2 + 0.33, w: 8, h: 2.0 };
}

function buildGable(kit, spec, open) {
  const { w, d, h } = spec;
  const wall = open ? wallColor(spec.color) : PAL.comingWall;
  const rise = 3.2;
  kit.box(w, h, d, 0, h / 2, 0, wall, { outline: true });
  kit.geo(prismGeometry(w, rise, d), 0, h, 0, wall, { outline: true });
  const a = Math.atan2(rise, w / 2), L = Math.hypot(w / 2, rise) + 0.7;
  for (const s of [-1, 1]) {
    const cx = s * (w / 4 + 0.32 * Math.cos(a) * 0.5), cy = h + rise / 2 + 0.3 + 0.12 * Math.cos(a);
    kit.box(L, 0.26, d + 0.7, cx, cy - 0.02, 0, PAL.roof, { rot: [0, 0, -s * a], outline: true });
  }
  frontage(kit, spec, open, h > 9.5 ? [5.2, 7.7] : [5.2]);
  return { x: 0, y: h + 1.0, z: d / 2 + 0.45, w: 5.6, h: 1.4 };
}

function buildChurch(kit, spec, open) {
  const { w, d, h } = spec;
  const wallH = h - 1.8, rise = 4.6, towerW = 4.8, towerH = h + 4.5;
  const wall = PAL.churchWall; // the church keeps its pale walls even while Build 8 is coming (02 decision 14)
  kit.box(w, wallH, d, 0, wallH / 2, 0, wall, { outline: true });
  kit.geo(prismGeometry(w, rise, d), 0, wallH, 0, wall, { outline: true });
  const a = Math.atan2(rise, w / 2), L = Math.hypot(w / 2, rise) + 0.8;
  for (const s of [-1, 1]) {
    const cx = s * (w / 4 + 0.2), cy = wallH + rise / 2 + 0.3 + 0.12 * Math.cos(a);
    kit.box(L, 0.3, d + 0.8, cx, cy, 0, PAL.churchRoof, { rot: [0, 0, -s * a], outline: true });
  }
  // bell tower flush with the front face, steeple, cross
  const tz = d / 2 - towerW / 2;
  kit.box(towerW, towerH, towerW, 0, towerH / 2, tz, wall, { outline: true });
  kit.geo(new THREE.ConeGeometry(towerW * 0.78, 6.5, 4), 0, towerH + 3.25, tz, PAL.churchRoof, { rot: [0, Math.PI / 4, 0], outline: true });
  const crossY = towerH + 6.5 + 1.1;
  kit.box(0.28, 2.6, 0.28, 0, crossY, tz, PAL.cross);
  kit.box(1.3, 0.28, 0.28, 0, crossY + 0.45, tz, PAL.cross);
  kit.box(towerW + 0.5, 0.4, 0.5, 0, wallH + 0.5, d / 2 + 0.1, PAL.trim);
  // doors (shut unless open) and rose window above them
  kit.box(2.6, 3.6, 0.14, 0, 1.8, d / 2 + 0.04, open ? PAL.trim : PAL.comingStrip);
  if (open) kit.glowBox(2.2, 3.3, 0.05, 0, 1.7, d / 2 + 0.12, PAL.litDoor);
  else { kit.box(2.2, 3.3, 0.08, 0, 1.7, d / 2 + 0.1, PAL.door); kit.box(2.4, 0.2, 0.1, 0, 1.1, d / 2 + 0.17, PAL.comingShutter); kit.box(2.4, 0.2, 0.1, 0, 2.5, d / 2 + 0.17, PAL.comingShutter); }
  kit.geo(new THREE.CylinderGeometry(1.0, 1.0, 0.1, 18), 0, 7.4, d / 2 + 0.12, open ? PAL.rose : PAL.roseComing, { rot: [Math.PI / 2, 0, 0], glow: open });
  // nave windows
  for (const face of ["left", "right"]) for (const z of [-6.5, -2.5, 1.5]) pane(kit, spec, open, face, z, 3.4, 1.3, 3.2);
  return { x: 0, y: 5.0, z: d / 2 + 0.3, w: 4.8, h: 1.2 };
}

function buildArch(kit, spec, open) {
  const { w, d, h } = spec;
  const wood = wallColor(spec.color);
  for (const s of [-1, 1]) {
    kit.box(1.5, h, d, s * 6.25, h / 2, 0, wood, { outline: true });
    kit.box(2.0, 0.4, d + 0.5, s * 6.25, h + 0.1, 0, PAL.trim);
    if (open) kit.glowBox(0.35, 0.5, 0.35, s * 5.25, 3.6, d / 2 + 0.2, PAL.litDoor);
  }
  kit.box(w + 0.6, 1.2, d, 0, h - 0.6, 0, wood, { outline: true });
  kit.box(w + 1.0, 0.3, d + 0.5, 0, h + 0.15, 0, PAL.roof, { outline: true });
  return { x: 0, y: 6.85, z: 0, w: 7.2, h: 1.8, both: true }; // hangs under the lintel, text on both faces
}

/** Gray-box: a plain box with a flat roof and a door; stands in for corner/scaffold until WP4b. */
function buildGrayBox(kit, spec, open) {
  const { w, d, h } = spec;
  const wall = open ? wallColor(spec.color) : PAL.comingWall;
  kit.box(w, h, d, 0, h / 2, 0, wall, { outline: true });
  kit.box(w + 0.3, 0.25, d + 0.3, 0, h + 0.1, 0, PAL.roof, { outline: true });
  kit.box(w + 0.6, 0.18, 2.8, 0, 0.1, d / 2 + 1.4, PAL.boardwalk);
  if (open) kit.glowBox(1.4, 2.4, 0.05, 0, 1.3, d / 2 + 0.05, PAL.litDoor);
  else kit.box(1.4, 2.4, 0.05, 0, 1.3, d / 2 + 0.05, PAL.door);
  return { x: 0, y: h * 0.7, z: d / 2 + 0.1, w: 5.6, h: 1.4 };
}

const BUILDERS = { falsefront: buildFalsefront, gable: buildGable, church: buildChurch, arch: buildArch, corner: buildGable /* cut list 6 fallback */, scaffold: buildGrayBox };
/** Variants this module draws itself (the rest fall to the gray box). */
export const BUILT_VARIANTS = Object.freeze(Object.keys(BUILDERS));

/**
 * makeBuilding(spec): spec = layout place record {id, variant, color, status|state, x, z, rot, w, d, h}.
 * Returns {id, solid:[{geo,outline}], glow:[{geo}], door:{x,z,yaw}|null, pool:{x,z}|null, sign:{x,y,z,w,h,yaw},
 *          open, placeholder}. All geometry is world-space and vertex-coloured.
 */
export function makeBuilding(spec) {
  const open = isOpen(spec);
  const kit = new Kit(placementMatrix(spec));
  const fn = BUILDERS[spec.variant] || buildGrayBox;
  const s = fn(kit, spec, open);
  const sn = Math.sin(spec.rot || 0), cs = Math.cos(spec.rot || 0);
  const world = (lx, lz) => ({ x: spec.x + lx * cs + lz * sn, z: spec.z - lx * sn + lz * cs });
  const isArch = spec.variant === "arch";
  const doorLocal = isArch ? 0 : spec.d / 2;
  return {
    id: spec.id,
    solid: kit.solid,
    glow: kit.glow,
    open,
    placeholder: !["falsefront", "gable", "church", "arch"].includes(spec.variant),
    door: open ? { ...world(0, doorLocal), yaw: spec.rot || 0 } : null,
    pool: open ? world(0, isArch ? -3 : spec.d / 2 + 4.4) : null,
    sign: { ...world(s.x, s.z), y: s.y, w: s.w, h: s.h, yaw: spec.rot || 0, both: !!s.both },
  };
}
