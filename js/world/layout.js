// js/world/layout.js: the ONLY adapter between data/town.json and the rest of the game
// (master 3.1). No three.js here, so node tests and the Python validator mirror it 1:1.
//
// Coordinates: meters, +z south, +x east, y up. A building with rot 0 faces +z, so its front
// normal is (sin rot, cos rot). Yaw 0 looks toward -z; the look direction is (-sin yaw, -cos yaw).
// Therefore the yaw that looks at a building's door from its approach point is exactly `rot`.

import { FEATURES, LIMITS, ORIGIN } from "./biome-data.js";
import { heightAt, terrain } from "./height.js";
export const PLAYER_RADIUS = 0.4;
export const FENCE_RADIUS = 0.2;
export const APPROACH_DIST = 2.5; // buildings: from the door (middle of the front face)
export const HOST_APPROACH_DIST = 1.8; // hosts: from the host center toward the street axis
export const GATE_POST = { w: 1.5, d: 2, dx: 6.25 }; // 1.5 x 2 m posts at x = +/-6.25 from center
export const GATE_APPROACH = { x: 0, z: 85.5, yaw: 0 }; // inside the arch (z=88 is the arch, outside is south)
export const PROP_RADIUS = { lamp: 0.2, trough: 0.8, cactus: 0.6 }; // defaults; others carry their own r
export const DEFAULT_PROP_RADIUS = 0.5; // unknown prop type without r
export const PROP_TOP = { deck: 0.19, trough: 0.7, crate: 0.7 }; // P3-04: standable surface heights (m); props.js meshes match within 0.05
export const STAND_MAX = 1.0; // no standable top may exceed this (a jump apex is 1.1 m, so walls and roofs stay out of reach)
export const BOARDWALK = { depth: 2.8, over: 0.6, top: 0.19 }; // buildings.js: box (w + 0.6) x 0.18 x 2.8 in front of the face, top at y 0.19

const num = (v, what) => {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`town.json: ${what} must be a finite number`);
  return v;
};

function rectCollider(id, cx, cz, rot, w, d) {
  return { kind: "rect", id, cx, cz, rot, hw: w / 2, hd: d / 2 };
}

/** Signed distance from point (x,z) to the collider surface; <= 0 means inside. */
export function distanceToCollider(c, x, z) {
  if (c.kind === "circle") return Math.hypot(x - c.cx, z - c.cz) - c.r;
  if (c.kind === "capsule") {
    const dx = c.bx - c.ax, dz = c.bz - c.az;
    const len2 = dx * dx + dz * dz;
    let t = len2 === 0 ? 0 : ((x - c.ax) * dx + (z - c.az) * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(x - (c.ax + t * dx), z - (c.az + t * dz)) - c.r;
  }
  // rect: move into the local frame (u = local x across the front, n = local z along the front normal)
  const s = Math.sin(c.rot), co = Math.cos(c.rot);
  const rx = x - c.cx, rz = z - c.cz;
  const lx = rx * co - rz * s; // dot with u = (cos, -sin)
  const lz = rx * s + rz * co; // dot with n = (sin, cos)
  const qx = Math.abs(lx) - c.hw, qz = Math.abs(lz) - c.hd;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
  const inside = Math.min(Math.max(qx, qz), 0);
  return outside + inside;
}


// ---- Frontage clutter and porch posts (the crowd's obstacle list shares these formulas with buildings.js / props.js) ----
// buildings.js frontage(): four 0.2 m posts at local x = -w/2, -w/6, w/6, w/2, local z = d/2 + 2.6 (falsefront, gable, corner).
// props.js makeClutter(place, i): `i` is the index in layout.places(); barrels and crates at the street-side corner of the deck.
export const POST_R = 0.15, BARREL_R = 0.36, CRATE_K = 0.71; // crate circle radius = 0.71 x its size (half diagonal)
export const POST_VARIANTS = ["falsefront", "gable", "corner"];
const toWorld = (p, lx, lz) => [p.x + lx * Math.cos(p.rot) + lz * Math.sin(p.rot), p.z - lx * Math.sin(p.rot) + lz * Math.cos(p.rot)];

/** Porch posts of a building as world circles [{x, z, r, lx}]; [] for places without a frontage. */
export function porchPosts(p) {
  if (p.kind !== "building" || !POST_VARIANTS.includes(p.variant)) return [];
  return [-p.w / 2, -p.w / 6, p.w / 6, p.w / 2].map((lx) => { const [x, z] = toWorld(p, lx, p.d / 2 + 2.6); return { x, z, r: POST_R, lx }; });
}

/** Barrels and crates of makeClutter(place, i) as world circles [{x, z, r, lx, lz, type}] (lx along the front, lz out from the wall). */
export function frontageClutter(p, i) {
  if (p.kind !== "building" || p.variant === "church" || p.variant === "arch") return [];
  const z = p.d / 2 + 0.75, x = p.w / 2 - 0.55, s = i % 2 ? -1 : 1, out = [];
  const add = (type, lx, lz, r) => { const [wx, wz] = toWorld(p, lx, lz); out.push({ x: wx, z: wz, r, lx, lz: lz - p.d / 2, type }); };
  if (p.status === "coming") { add("crate", s * x, z, 0.8 * CRATE_K); add("crate", s * x - s * 0.1, z, 0.6 * CRATE_K); }
  else if (i % 3 === 0) { add("barrel", s * x, z, BARREL_R); add("barrel", s * (x - 0.7), z + 0.15, BARREL_R); }
  else { add("crate", s * x, z, 0.7 * CRATE_K); add("barrel", s * (x - 0.75), z + 0.1, BARREL_R); }
  return out;
}
export const HOST_KEEP_OUT = 1.2; // crowd keep-out radius round a host (physical r is 0.6)
export const FOLK_POST_R = 0.35; // a standing figure as an obstacle
export const TROUGH = { w: 1.9, d: 0.7 }; // props.js trough(): 1.9 x 0.7 box

export function createLayout(town) {
  if (!town || !Array.isArray(town.places)) throw new TypeError("createLayout: town.json with places[] required");
  const places = new Map();
  const order = [];

  for (const p of town.places) {
    const fp = p.footprint || {};
    const [x, z] = p.pos || [];
    const rec = {
      id: p.id,
      kind: p.kind,
      label: p.label ?? null,
      sub: p.sub ?? null,
      build: p.build ?? null,
      variant: p.variant ?? null,
      color: p.color ?? null,
      status: p.status ?? "open",
      href: p.href ?? null,
      x: num(x, `${p.id}.pos[0]`),
      z: num(z, `${p.id}.pos[1]`),
      rot: num(p.rot ?? 0, `${p.id}.rot`),
      h: num(fp.h, `${p.id}.footprint.h`),
      solid: fp.solid ?? null,
    };
    if (p.kind === "host") {
      rec.r = num(fp.r, `${p.id}.footprint.r`); // hosts never read w,d
      rec.w = rec.d = rec.r * 2;
    } else {
      rec.w = num(fp.w, `${p.id}.footprint.w`);
      rec.d = num(fp.d, `${p.id}.footprint.d`);
    }
    rec.approach = computeApproach(rec);
    places.set(rec.id, rec);
    order.push(rec);
  }

  function isArch(rec) {
    return rec.variant === "arch" || rec.solid === "posts";
  }

  function computeApproach(rec) {
    if (rec.kind === "host") {
      // 1.8 m from the host center toward the street axis (x=0) at the host's z; face the host.
      const side = rec.x > 0 ? 1 : rec.x < 0 ? -1 : 0;
      if (side === 0) return { x: rec.x, z: rec.z + HOST_APPROACH_DIST, yaw: 0 };
      return { x: rec.x - side * HOST_APPROACH_DIST, z: rec.z, yaw: -side * Math.PI / 2 };
    }
    if (isArch(rec)) return { ...GATE_APPROACH };
    const sx = Math.sin(rec.rot), cz = Math.cos(rec.rot);
    const reach = rec.d / 2 + APPROACH_DIST;
    return { x: rec.x + sx * reach, z: rec.z + cz * reach, yaw: rec.rot };
  }

  const colliderList = [];
  for (const rec of order) {
    if (rec.kind === "host") {
      colliderList.push({ kind: "circle", id: rec.id, cx: rec.x, cz: rec.z, r: rec.r });
    } else if (isArch(rec)) {
      for (const sgn of [-1, 1]) {
        // posts sit along the arch's local x axis (rot 0 for the gate)
        const ox = Math.cos(rec.rot) * GATE_POST.dx * sgn, oz = -Math.sin(rec.rot) * GATE_POST.dx * sgn;
        colliderList.push(rectCollider(`${rec.id}:post${sgn > 0 ? "E" : "W"}`, rec.x + ox, rec.z + oz, rec.rot, GATE_POST.w, GATE_POST.d));
      }
    } else {
      colliderList.push(rectCollider(rec.id, rec.x, rec.z, rec.rot, rec.w, rec.d));
    }
  }

  const pair = (v, what) => [num(v?.[0], what), num(v?.[1], what)];
  const props = (town.props || []).map((pr, i) => {
    if (pr.type === "fence") { // invisible: true = collider only, no mesh (the perimeter fence, p2-03 2.6 / K11)
      return { type: "fence", index: i, from: pair(pr.from, "fence.from"), to: pair(pr.to, "fence.to"), invisible: pr.invisible === true };
    }
    if (pr.type === "track") { // rails + ties in the props chunk; outside the walk bounds, so no collider
      return { type: "track", index: i, from: pair(pr.from, "track.from"), to: pair(pr.to, "track.to") };
    }
    const rec = { type: pr.type, index: i, x: num(pr.pos[0], `prop${i}.pos`), z: num(pr.pos[1], `prop${i}.pos`) };
    if (pr.type === "board") { // a hanging name board (sign atlas cell only): no mesh in the props chunk, no collider
      return { ...rec, text: String(pr.text ?? ""), y: num(pr.y, `prop${i}.y`), yaw: num(pr.yaw ?? 0, `prop${i}.yaw`), w: num(pr.w, `prop${i}.w`), h: num(pr.h, `prop${i}.h`), at: pr.at ?? null };
    }
    if (pr.w !== undefined || pr.d !== undefined) { // rect prop (the station depot): rect collider w x d, rotated like a place
      rec.rot = num(pr.rot ?? 0, `prop${i}.rot`);
      rec.w = num(pr.w, `prop${i}.w`); rec.d = num(pr.d, `prop${i}.d`); rec.h = num(pr.h ?? 3, `prop${i}.h`);
      if (pr.sign !== undefined) rec.sign = String(pr.sign);
      if (pr.platform) rec.platform = { x: pair(pr.platform.x, `prop${i}.platform.x`), z: pair(pr.platform.z, `prop${i}.platform.z`) };
      return rec;
    }
    rec.r = num(pr.r ?? PROP_RADIUS[pr.type] ?? DEFAULT_PROP_RADIUS, `prop${i}.r`);
    if (pr.top !== undefined) rec.top = num(pr.top, `prop${i}.top`);
    if (pr.standable !== undefined) rec.standable = pr.standable === true;
    return rec;
  });
  for (const pr of props) {
    if (pr.type === "fence") {
      colliderList.push({ kind: "capsule", id: `fence:${pr.index}`, ax: pr.from[0], az: pr.from[1], bx: pr.to[0], bz: pr.to[1], r: FENCE_RADIUS });
    } else if (pr.type === "track" || pr.type === "board") {
      continue;
    } else if (pr.w !== undefined) {
      colliderList.push(rectCollider(`${pr.type}:${pr.index}`, pr.x, pr.z, pr.rot, pr.w, pr.d));
    } else if (pr.type === "trough") { // a true 1.9 x 0.7 box you can stand on (r kept as the nominal radius)
      colliderList.push({ ...rectCollider(`trough:${pr.index}`, pr.x, pr.z, 0, TROUGH.w, TROUGH.d), r: pr.r, top: pr.top ?? PROP_TOP.trough, standable: pr.standable ?? true });
    } else {
      colliderList.push({ kind: "circle", id: `${pr.type}:${pr.index}`, cx: pr.x, cz: pr.z, r: pr.r });
    }
  }

  // Boardwalk decks (world axis-aligned rects, top y) of every building that has one (not the church or the gate arch).
  const decks = order.filter((r) => r.kind === "building" && r.variant !== "church" && !isArch(r)).map((r) => {
    const sx = Math.sin(r.rot), cz = Math.cos(r.rot), u = [cz, -sx], n = [sx, cz];
    const hw = (r.w + BOARDWALK.over) / 2, near = r.d / 2, far = r.d / 2 + BOARDWALK.depth;
    const xs = [], zs = [];
    for (const a of [-hw, hw]) for (const b of [near, far]) { xs.push(r.x + u[0] * a + n[0] * b); zs.push(r.z + u[1] * a + n[1] * b); }
    return { id: r.id, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y: BOARDWALK.top };
  });

  // Standable colliders (P3-04): one rect per boardwalk deck (top 0.19, under STEP so it never blocks) and a circle per single crate.
  // They live in standList, not colliderList: they are surfaces, not obstacles, so colliders() consumers that treat every shape as a
  // wall (reachability, approach checks, the crowd) never see them. allColliders() is both lists, for the player's collision world.
  const standList = [];
  for (const d of decks) standList.push({ ...rectCollider(`deck:${d.id}`, (d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2, 0, d.x1 - d.x0, d.z1 - d.z0), top: d.y, standable: true });
  order.forEach((rec, i) => {
    if (rec.status === "coming") return; // stacked crates are a wall, not a step
    frontageClutter(rec, i).forEach((q, k) => { if (q.type === "crate") standList.push({ kind: "circle", id: `crate:${rec.id}:${k}`, cx: q.x, cz: q.z, r: q.r, top: PROP_TOP.crate, standable: true }); });
  });
  for (const c of [...colliderList, ...standList]) if (c.top === undefined) { c.top = Infinity; c.standable = false; } // everything else is a wall at every height

  // Crowd data (BUG-4): a walk graph (nodes + edges), figures and anchors. Validated numbers, fresh copies. No free text but a figure's `name`.
  const cr = town.crowd || {};
  const NODE_KINDS = ["lane", "cross", "deck", "visit", "lean", "open", "exit"];
  const grNodes = ((cr.graph && cr.graph.nodes) || []).map((n) => {
    if (!NODE_KINDS.includes(n.k)) throw new TypeError(`town.json: crowd node ${n.id} kind ${n.k} unknown`);
    const [x, z] = pair(n.p, `crowd.${n.id}.p`);
    return {
      id: String(n.id), x, z, k: n.k,
      ...(n.face !== undefined ? { face: num(n.face, `crowd.${n.id}.face`) } : {}),
      ...(n.look !== undefined ? { look: pair(n.look, `crowd.${n.id}.look`) } : {}),
      ...(n.s !== undefined ? { s: pair(n.s, `crowd.${n.id}.s`) } : {}),
      ...(n.act !== undefined ? { act: n.act.map(String) } : {}),
      ...(n.door !== undefined ? { door: String(n.door) } : {}),
    };
  });
  const grIds = new Set(grNodes.map((n) => n.id));
  const grEdges = ((cr.graph && cr.graph.edges) || []).map((e) => {
    if (!grIds.has(e[0]) || !grIds.has(e[1])) throw new RangeError(`town.json: crowd edge ${e} names an unknown node`);
    return [String(e[0]), String(e[1])];
  });
  const crowd = {
    graph: { nodes: grNodes, edges: grEdges },
    figures: (cr.figures || []).map((f) => ({
      id: String(f.id), kind: f.kind === "named" ? "named" : "folk", look: String(f.look), tiers: [...f.tiers], react: f.react ?? "head",
      ...(f.name !== undefined ? { name: String(f.name) } : {}),
      ...(f.post === undefined ? { speed: num(f.speed, `${f.id}.speed`) } : {}),
      ...(f.with !== undefined ? { with: String(f.with) } : {}),
      ...(f.post !== undefined ? { post: [num(f.post[0], `${f.id}.post`), num(f.post[1], `${f.id}.post`), num(f.post[2], `${f.id}.post`), String(f.post[3] || "idle")] } : {}),
    })),
    anchors: Object.fromEntries(Object.entries(cr.anchors || {}).map(([k, v]) => [k, pair(v, `crowd.anchors.${k}`)])),
  };

  // Cast (P3-02): data/cast.json figures, set later by the lazy cast module.
  let castList = [];
  const setCast = (data) => {
    const list = Array.isArray(data) ? data : data && Array.isArray(data.figures) ? data.figures : [];
    for (const f of list) if (!f || typeof f.id !== "string" || !f.id) throw new TypeError("layout.setCast: every figure needs a string id");
    if (new Set(list.map((f) => f.id)).size !== list.length) throw new RangeError("layout.setCast: duplicate figure id");
    castList = structuredClone(list);
  };

  // Everything a townsperson must not walk into, one list (BUG-4): building walls and the other colliders, porch posts, barrels,
  // crates, lamps, troughs (a true rect), the well, hosts (keep-out circle) and the standing figures. Same shapes as colliders().
  const typeOf = (c) => (c.id.startsWith("host-") ? "host" : places.has(c.id) ? (places.get(c.id).kind === "landmark" ? "gate" : "building") : c.id.includes(":") ? c.id.split(":")[0] : "wall");
  const crowdObstacles = () => {
    const out = [];
    for (const c of colliderList) {
      const type = typeOf(c);
      if (type === "host") out.push({ ...c, r: HOST_KEEP_OUT, type });
      else if (type === "trough") { const pr = props[Number(c.id.split(":")[1])]; out.push({ ...rectCollider(c.id, pr.x, pr.z, 0, TROUGH.w, TROUGH.d), type }); }
      else out.push({ ...c, type });
    }
    order.forEach((rec, i) => {
      porchPosts(rec).forEach((q, k) => out.push({ kind: "circle", id: `post:${rec.id}:${k}`, cx: q.x, cz: q.z, r: q.r, type: "post" }));
      frontageClutter(rec, i).forEach((q, k) => out.push({ kind: "circle", id: `clutter:${rec.id}:${k}`, cx: q.x, cz: q.z, r: q.r, type: q.type }));
    });
    for (const f of crowd.figures) if (f.post) out.push({ kind: "circle", id: `folk:${f.id}`, cx: f.post[0], cz: f.post[1], r: FOLK_POST_R, type: "folk", owner: f.id });
    return out;
  };
  // Door lines: building door (middle of the front face) to its reading/approach point. Folk keep off them while the player reads.
  const doorLines = order.filter((r) => r.kind === "building" && !isArch(r)).map((r) => ({
    id: r.id, dx: r.x + Math.sin(r.rot) * r.d / 2, dz: r.z + Math.cos(r.rot) * r.d / 2, ax: r.approach.x, az: r.approach.z,
  }));

  const sp = town.spawn || {};
  const spawnPose = { x: num(sp.pos[0], "spawn.pos"), z: num(sp.pos[1], "spawn.pos"), yaw: ((sp.yaw_deg ?? 0) * Math.PI) / 180, pitch: 0 };
  const plateSrc = (town.street && town.street.plaza) || { center: [0, 0] };
  const plate = { cx: 0, cz: 0, r: 100, plazaCenter: [...plateSrc.center], plazaR: plateSrc.r ?? 14 };

  const tb = town.town || town.bounds;
  const townBox = { x: [...tb.x], z: [...tb.z] };
  const worldLimit = (town.world && town.world.limit) || LIMITS.player;

  const get = (id) => {
    const rec = places.get(id);
    if (!rec) throw new RangeError(`layout: unknown place id "${id}"`);
    return rec;
  };

  return {
    town: townBox,
    bounds: townBox, // alias of `town` (old readers); the PLAYER limit is `limit` / playerArea()
    limit: worldLimit,
    /**
     * What controller.js hands to createCollision. FEATURES.radialLimit off (the shipped state): the OLD town box, so
     * the player cannot leave town. On: the radius `limit` from ORIGIN with terrain.walkable and the heightfield.
     */
    playerArea: (flag = FEATURES.radialLimit) => (flag
      ? { town: townBox, limit: worldLimit, origin: [...ORIGIN], groundHeight: heightAt, terrain }
      : townBox),
    street: town.street,
    plate,
    ids: () => order.map((r) => r.id),
    has: (id) => places.has(id),
    /** `{id,kind,label,sub,build,variant,color,status,href,x,z,rot,w,d,h,r?,approach}` */
    place: get,
    places: () => order.slice(),
    /** Door/interaction pose: {x,z,yaw}. Fresh copy each call. */
    approach: (id) => ({ ...get(id).approach }),
    /** Fresh pose usable with controls.setPose: {x,z,yaw,pitch}. */
    spawn: () => ({ ...spawnPose }),
    /** Prop records: circle {type,x,z,r}, rect {type,x,z,rot,w,d,h,sign?,platform?}, fence {from,to,invisible}, track {from,to}, board {x,z,y,yaw,w,h,text}. */
    props: () => props.slice(),
    /** Boardwalk decks: [{id,x0,x1,z0,z1,y}] (world rects, deck top y). Fresh copies. */
    boardwalks: () => decks.map((d) => ({ ...d })),
    /** Crowd data: {graph:{nodes:[{id,x,z,k,face?,look?,s?,act?,door?}],edges:[[a,b]]}, figures:[{id,kind,look,tiers,react,name?,speed?,with?,post?}], anchors}. Fresh copy. */
    crowd: () => structuredClone(crowd),
    /** Obstacle list for the crowd: colliders() shapes plus porch posts, clutter, hosts (keep-out), troughs as rects and standing figures; each has `type`. */
    crowdObstacles,
    /** [{id, dx, dz, ax, az}]: each building's door and its reading (approach) point. */
    doorLines: () => doorLines.map((d) => ({ ...d })),
    /** Cast figures (data/cast.json), [] until setCast. Fresh copy. */
    cast: () => structuredClone(castList),
    setCast,
    /** All colliders: rect {cx,cz,rot,hw,hd}, circle {cx,cz,r}, capsule {ax,az,bx,bz,r}. Fresh array. */
    colliders: () => colliderList.map((c) => ({ ...c })),
    /** Standable surfaces that are not obstacles: boardwalk decks (rect, top 0.19) and single crates (circle, top 0.7). Fresh copies. */
    standables: () => standList.map((c) => ({ ...c })),
    /** colliders() + standables(): the player's collision world (every shape carries top and standable). */
    allColliders: () => [...colliderList, ...standList].map((c) => ({ ...c })),
    distanceToCollider,
  };
}

export async function loadLayout(url = "data/town.json") {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`town.json: HTTP ${res.status}`);
  const town = await res.json();
  return { town, layout: createLayout(town) };
}
