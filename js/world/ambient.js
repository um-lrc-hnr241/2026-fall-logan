// js/world/ambient.js (P3-18): light ambient life for the open land. Two draw calls total: one THREE.Points of pale dust wisps drifting
// around the player (wrapped inside a 60 m box) and one InstancedMesh of dark night-bird chevrons circling high over a few places.
// Visual only, no audio. Reduced motion: dust is frozen, birds hidden. Low tier: half counts. update() allocates nothing.
import * as THREE from "three";

export const DUST = Object.freeze({ count: 150, radius: 60, minY: 0.4, maxY: 7, wind: [0.45, 0.12] });
// Flocks circle high over Escalante, Las Mudas and the cemetery; drawn only while the player is within SHOW_R of the place.
export const FLOCKS = Object.freeze([
  Object.freeze({ id: "escalante", x: -377, z: -429, n: 7, r: 38, y: 52, speed: 0.16 }),
  Object.freeze({ id: "las-mudas", x: 330, z: -300, n: 6, r: 30, y: 46, speed: -0.2 }),
  Object.freeze({ id: "cemetery", x: -70, z: -120, n: 5, r: 24, y: 40, speed: 0.14 }),
]);
export const SHOW_R = 300;
export const BIRD_TRIS = 4;
export const TOWN = Object.freeze({ x: 0, z: 23, r: 110 }); // nothing is drawn inside the town (its street views are budgeted and crowd-only motion)

const TAU = Math.PI * 2;
const hash = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

function softTexture() { // soft round sprite; skipped where there is no DOM (unit tests)
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const g = c.getContext("2d"); if (!g) return null;
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, "rgba(255,255,255,0.9)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c); return t;
}

function chevronGeometry() { // flat V seen from above/below: two wings, double sided (4 triangles)
  const g = new THREE.BufferGeometry();
  const v = new Float32Array([0, 0, 0.5, -1.4, 0, -0.5, -0.25, 0, 0.2, /* left */ 0, 0, 0.5, 1.4, 0, -0.5, 0.25, 0, 0.2]);
  g.setAttribute("position", new THREE.BufferAttribute(v, 3));
  g.setIndex([0, 1, 2, 3, 5, 4, 0, 2, 1, 3, 4, 5]);
  return g;
}

/** opts: {tier, reducedMotion}. Returns {meshes, update(dt, ctx), setTier(name), state()}. */
export function createAmbient(opts = {}) {
  const st = { tier: opts.tier || "high", reduced: !!opts.reducedMotion, t: 0, px: 0, py: 0, pz: 0, placed: false };
  const maxDust = DUST.count;
  const dpos = new Float32Array(maxDust * 3), dphase = new Float32Array(maxDust);
  const R = DUST.radius, D = R * 2;
  for (let i = 0; i < maxDust; i++) {
    dpos[i * 3] = (hash(i, 1) * 2 - 1) * R; dpos[i * 3 + 1] = DUST.minY + hash(i, 2) * (DUST.maxY - DUST.minY); dpos[i * 3 + 2] = (hash(i, 3) * 2 - 1) * R; dphase[i] = hash(i, 4) * TAU;
  }
  const dgeo = new THREE.BufferGeometry();
  const dattr = new THREE.BufferAttribute(new Float32Array(maxDust * 3), 3);
  dgeo.setAttribute("position", dattr);
  const map = softTexture();
  const dmat = new THREE.PointsMaterial({ color: 0xb9b2a0, size: 0.55, sizeAttenuation: true, transparent: true, opacity: 0.32, depthWrite: false, map: map || null });
  const dust = new THREE.Points(dgeo, dmat);
  dust.name = "ambient-dust"; dust.frustumCulled = false; dust.renderOrder = 2;

  const maxBirds = FLOCKS.reduce((n, f) => n + f.n, 0);
  const bmat = new THREE.MeshBasicMaterial({ color: 0x090b12, side: THREE.DoubleSide });
  const birds = new THREE.InstancedMesh(chevronGeometry(), bmat, maxBirds);
  birds.name = "ambient-birds"; birds.frustumCulled = false; birds.castShadow = false; birds.receiveShadow = false; birds.userData.noOutline = true;
  birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const bm = birds.instanceMatrix.array;
  const bph = new Float32Array(maxBirds), bofs = new Float32Array(maxBirds), bdr = new Float32Array(maxBirds); // per-bird phase, altitude offset, radius jitter
  for (let i = 0; i < maxBirds; i++) { bph[i] = hash(i, 5) * TAU; bofs[i] = (hash(i, 6) - 0.5) * 7; bdr[i] = (hash(i, 7) - 0.5) * 9; }
  bm.fill(0);

  const counts = { dust: maxDust, birds: maxBirds, drawn: 0 };
  const apply = () => {
    const half = st.tier === "low";
    counts.dust = half ? maxDust >> 1 : maxDust;
    dgeo.setDrawRange(0, counts.dust);
  };

  const writeDust = () => {
    const a = dattr.array, x0 = st.px, y0 = st.py, z0 = st.pz;
    const tt = st.reduced ? 0 : st.t;
    for (let i = 0; i < counts.dust; i++) {
      const o = i * 3, wob = Math.sin(tt * 0.35 + dphase[i]);
      a[o] = x0 + dpos[o]; a[o + 1] = y0 + dpos[o + 1] + wob * 0.35; a[o + 2] = z0 + dpos[o + 2];
    }
    dattr.needsUpdate = true;
  };

  function update(dt, ctx) {
    const p = ctx && ctx.pose; if (!p) return;
    st.px = p.x; st.pz = p.z;
    const tx = p.x - TOWN.x, tz = p.z - TOWN.z, inTown = tx * tx + tz * tz < TOWN.r * TOWN.r;
    dust.visible = !inTown;
    if (inTown) { birds.visible = false; birds.count = 0; counts.drawn = 0; return; } st.py = Number.isFinite(p.y) ? p.y : 0;
    if (!st.reduced) {
      st.t += dt;
      const wx = DUST.wind[0] * dt, wz = DUST.wind[1] * dt;
      for (let i = 0; i < counts.dust; i++) { // drift the offsets; they wrap in a box around the player so the cloud follows them
        const o = i * 3, s = 1 + hash(i, 8) * 0.8;
        let x = dpos[o] + wx * s - 0, z = dpos[o + 2] + wz * s + Math.sin(st.t * 0.2 + dphase[i]) * 0.01;
        dpos[o] = x > R ? x - D : x < -R ? x + D : x; dpos[o + 2] = z > R ? z - D : z < -R ? z + D : z;
      }
    }
    writeDust();
    // birds: hidden under reduced motion, beyond SHOW_R of their place, and on nothing else
    let n = 0, k = 0;
    const half = st.tier === "low";
    for (let f = 0; f < FLOCKS.length; f++) {
      const fl = FLOCKS[f], cnt = half ? Math.ceil(fl.n / 2) : fl.n, dx = fl.x - st.px, dz = fl.z - st.pz;
      const on = !st.reduced && dx * dx + dz * dz < SHOW_R * SHOW_R;
      for (let b = 0; b < fl.n; b++, k++) {
        if (!on || b >= cnt) continue;
        const ang = bph[k] * 0.25 + st.t * fl.speed + b * (TAU / fl.n), rad = fl.r + bdr[k];
        const cx = fl.x + Math.cos(ang) * rad, cz = fl.z + Math.sin(ang) * rad, cy = fl.y + bofs[k] + Math.sin(st.t * 0.5 + bph[k]) * 1.5;
        const yaw = -ang + (fl.speed > 0 ? 0 : Math.PI), c = Math.cos(yaw), s = Math.sin(yaw), sc = 1.1, o = n * 16;
        bm[o] = c * sc; bm[o + 1] = 0; bm[o + 2] = -s * sc; bm[o + 3] = 0;
        bm[o + 4] = 0; bm[o + 5] = sc; bm[o + 6] = 0; bm[o + 7] = 0;
        bm[o + 8] = s * sc; bm[o + 9] = 0; bm[o + 10] = c * sc; bm[o + 11] = 0;
        bm[o + 12] = cx; bm[o + 13] = cy; bm[o + 14] = cz; bm[o + 15] = 1;
        n++;
      }
    }
    counts.drawn = n; birds.count = n; birds.visible = n > 0; birds.instanceMatrix.needsUpdate = true;
  }
  function setTier(name) { st.tier = name; apply(); }
  apply();
  birds.count = 0; birds.visible = false; dust.visible = false;
  return {
    meshes: [dust, birds], dust, birds, update, setTier, setReduced(v) { st.reduced = !!v; },
    state: () => ({ tier: st.tier, reduced: st.reduced, dust: counts.dust, birdsDrawn: counts.drawn, maxBirds, drawCalls: 2, birdTris: BIRD_TRIS * counts.drawn }),
  };
}

export function initAmbient(app) {
  const mm = typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const a = createAmbient({ tier: app.world && app.world.tier, reducedMotion: !!(mm && mm.matches) });
  if (mm && mm.addEventListener) mm.addEventListener("change", (e) => a.setReduced(e.matches));
  if (app.world && app.world.register) app.world.register({ meshes: a.meshes, runIn: ["WALK"], update: a.update, setTier: a.setTier });
  if (app.hooks && app.hooks.register) app.hooks.register("ambient.state", () => a.state());
  return a;
}
