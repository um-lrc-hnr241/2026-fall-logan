// js/world/pools.js (WP5): lantern pools, one InstancedMesh of flat additive discs (02 decision 10, conv. 21).
// One draw call for all ground/door discs, plus one batch clipped to raised decks; visited dims both.
import * as THREE from "three";
import { PAL } from "../style/materials.js";

export const POOL_FULL = 0.6; // pool colour scale at "unvisited"; visited is 35% of that (02 decision 10/13)
export const VISITED_FACTOR = 0.35;
export const GROUND_POOL_Y = 0.05; // street pools (lamps, well, hosts): a 0.22 m lift overlaid the bottom 0.22 m of every wall they reach (pale strip)
export const POOL_Y = 0.22; // clears the boardwalk deck (02 says 0.04, which would hide under it)

/** Flat radial falloff as a DataTexture (no canvas, so it also works in node tests). */
export function radialTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2;
    const v = Math.max(0, 1 - r); const f = Math.round(255 * v * v * (3 - 2 * v));
    data.set([f, f, f, 255], (y * size + x) * 4);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** list: [{x, z, r, y?}], decks: local rectangles {x,z,rot,w,z0,z1}. Returns the disc InstancedMesh with optional deck-spill child. */
export function makePools(list, decks = []) {
  const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: radialTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  mesh.name = "lantern-pools";
  mesh.userData.pool = true;
  mesh.userData.noOutline = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const m = new THREE.Matrix4(), c = new THREE.Color(PAL.pool).multiplyScalar(POOL_FULL);
  list.forEach((p, i) => {
    m.makeScale(p.r, 1, p.r).setPosition(p.x, p.y ?? POOL_Y, p.z);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c);
  });
  mesh.count = list.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  // Continue ground light across raised porch decks. Each patch is clipped to the
  // deck rectangle, so it cannot paint the wall foot as an elevated full disc did.
  const pos = [], uv = [], colors = [], ranges = [];
  list.forEach((p, i) => {
    const start = pos.length / 3;
    if (p.y !== undefined && p.y < 0.1) for (const deck of decks) {
      const sn = Math.sin(deck.rot || 0), cs = Math.cos(deck.rot || 0);
      const dx = p.x - deck.x, dz = p.z - deck.z;
      const px = dx * cs - dz * sn, pz = dx * sn + dz * cs;
      const x0 = Math.max(-deck.w / 2, px - p.r), x1 = Math.min(deck.w / 2, px + p.r);
      const z0 = Math.max(deck.z0, pz - p.r), z1 = Math.min(deck.z1, pz + p.r);
      if (x0 >= x1 || z0 >= z1) continue;
      for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z0], [x0, z1], [x1, z1]]) {
        const wx = deck.x + x * cs + z * sn, wz = deck.z - x * sn + z * cs;
        pos.push(wx, 0.195, wz); // boardwalk top is 0.19
        uv.push(0.5 + (wx - p.x) / (2 * p.r), 0.5 + (wz - p.z) / (2 * p.r));
        colors.push(c.r, c.g, c.b);
      }
    }
    ranges[i] = [start, pos.length / 3];
  });
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const deckMat = mat.clone(); deckMat.vertexColors = true;
    const spill = new THREE.Mesh(g, deckMat);
    spill.name = "deck-pool-spill"; spill.userData.noOutline = true; spill.renderOrder = 2;
    mesh.add(spill);
    mesh.userData.setDeckColor = (i, color) => {
      const attr = g.getAttribute("color"), [start, end] = ranges[i];
      for (let j = start; j < end; j++) attr.setXYZ(j, color.r, color.g, color.b);
      attr.needsUpdate = true;
    };
  }
  return mesh;
}

/** Colour of a pool instance in the visited / unvisited state. */
export function poolColor(visited) {
  return new THREE.Color(PAL.pool).multiplyScalar(POOL_FULL * (visited ? VISITED_FACTOR : 1));
}
