// js/style/lighting.js (WP4a): the night/day light rig (02 decisions 4-8, 16; master conv. 30).
// Fixed light set: hemisphere + one directional (moon at night, sun in the day rig) + a pool of PointLights
// that is exactly 2 on High/Medium and 0 on Low. Nothing is added to or removed from the scene at runtime
// except by a tier change (the only moment shaders may recompile).
import * as THREE from "three";
import { PAL } from "./materials.js";

export const TIERS = {
  low: { shadow: 0, far: 140, points: 0 },
  medium: { shadow: 1024, far: 220, points: 2 },
  high: { shadow: 2048, far: 320, points: 2 },
};

export const RIGS = {
  night: {
    moon: { color: 0xbfd2ff, intensity: 3.6, pos: [-77, 129, -133] },
    hemi: { sky: 0x4a5c8c, ground: 0x2a2430, intensity: 9 },
    fog: { color: PAL.fog, near: 25 },
    background: PAL.sky,
    points: true,
  },
  // LANDING look: the night rig with relaxed fog (the whole view reads) and a warm dusk-coloured horizon band; hemi ground a touch warmer.
  landing: {
    moon: { color: 0xbfd2ff, intensity: 3.6, pos: [-77, 129, -133] },
    hemi: { sky: 0x5a6a9a, ground: 0x64424d, intensity: 10 },
    fog: { color: 0x844d58, near: 90, far: 1700 },
    background: PAL.sky,
    points: true,
    night: true,
  },
  day: {
    moon: { color: 0xfff1dc, intensity: 2.4, pos: [-40, 80, 50] },
    hemi: { sky: 0xc9b79a, ground: 0xd2ad78, intensity: 1.3 },
    fog: { color: 0xefe3c8, near: 400, far: 900 },
    background: 0xefe3c8,
    points: false,
  },
};

const SHADOW_HALF = 115; // light-space half extent: covers the town box (x +-60, z -50..96) and the diorama plate

/**
 * setupLighting(scene, tier, {center}) -> {moon, hemi, lantern, door, setRig(name), applyTier(tier), update(playerPos, doors), rig, tier}
 * `center` is the shadow target (town centre).
 */
export function setupLighting(scene, tier = "high", { center = [0, 0, 23] } = {}) {
  const hemi = new THREE.HemisphereLight(RIGS.night.hemi.sky, RIGS.night.hemi.ground, RIGS.night.hemi.intensity);
  hemi.name = "hemi";
  const moon = new THREE.DirectionalLight(RIGS.night.moon.color, RIGS.night.moon.intensity);
  moon.name = "moon-light";
  moon.target.position.set(...center);
  moon.shadow.camera.left = -SHADOW_HALF; moon.shadow.camera.right = SHADOW_HALF;
  moon.shadow.camera.top = SHADOW_HALF; moon.shadow.camera.bottom = -SHADOW_HALF;
  moon.shadow.camera.near = 10; moon.shadow.camera.far = 480;
  moon.shadow.bias = -0.0006;
  moon.shadow.radius = 0.5; // default 1 smears neighbour shadows into wide soft diagonal bands across the walls
  moon.shadow.normalBias = 0.04;
  moon.shadow.intensity = 0.6;
  scene.add(hemi, moon, moon.target);

  // fixed PointLight pool: the player's lantern and the nearest open door
  const lantern = new THREE.PointLight(PAL.litDoor, 9, 12, 1.6);
  lantern.name = "lantern";
  const door = new THREE.PointLight(PAL.litDoor, 0, 15, 1.6);
  door.name = "door-light";

  const api = { moon, hemi, lantern, door, rig: "night", look: "night", tier: null, doorBase: 18, lanternBase: 9 };

  api.setRig = (name) => {
    const r = RIGS[name] || RIGS.night;
    api.look = RIGS[name] ? name : "night";
    api.rig = r.night ? "night" : api.look; // "landing" is the night rig with its own fog/hemi
    moon.color.set(r.moon.color);
    moon.intensity = r.moon.intensity;
    moon.position.set(center[0] + r.moon.pos[0], center[1] + r.moon.pos[1], center[2] + r.moon.pos[2]);
    hemi.color.set(r.hemi.sky); hemi.groundColor.set(r.hemi.ground); hemi.intensity = r.hemi.intensity;
    scene.background = new THREE.Color(r.background);
    const t = TIERS[api.tier] || TIERS.high;
    scene.fog = new THREE.Fog(r.fog.color, r.fog.near, r.fog.far ?? t.far);
    applyPointState();
    return api;
  };

  function applyPointState() {
    const pool = (TIERS[api.tier] || TIERS.high).points > 0;
    // Low tier: the pool is absent from the scene (0 PointLights). Only a tier change adds or removes them.
    if (pool && !lantern.parent) scene.add(lantern, door);
    if (!pool && lantern.parent) scene.remove(lantern, door);
    const on = pool && api.rig === "night";
    lantern.intensity = on ? api.lanternBase : 0;
    if (!on) door.intensity = 0;
  }

  /** Tier: shadow map size (or none), fog far, point-light pool size. Re-flag the shadow render in the caller. */
  api.applyTier = (name) => {
    const t = TIERS[name] || TIERS.high;
    api.tier = TIERS[name] ? name : "high";
    const wasShadow = moon.castShadow, size = t.shadow;
    moon.castShadow = size > 0;
    if (size > 0 && (moon.shadow.mapSize.x !== size || !wasShadow)) {
      moon.shadow.mapSize.set(size, size);
      if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null; }
    }
    if (scene.fog && api.look === "night") scene.fog.far = t.far;
    applyPointState();
    return api;
  };

  /** Per frame: lantern follows the player; the door light goes to the nearest open door within 15 m (else intensity 0). */
  api.update = (playerPos, doors = []) => {
    if (!lantern.parent || api.rig !== "night") return;
    lantern.position.set(playerPos.x, (playerPos.y ?? 1.6) - 0.3, playerPos.z);
    let best = null, bd = 15 * 15;
    for (const d of doors) {
      const dx = d.x - playerPos.x, dz = d.z - playerPos.z, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = d; }
    }
    if (best) { door.position.set(best.x, 2.2, best.z); door.intensity = api.doorBase; } else door.intensity = 0;
  };

  api.applyTier(tier);
  api.setRig("night");
  return api;
}

/** Count lights by type in a scene (used by the unit test for conv. 30). */
export function countLights(scene) {
  const c = { point: 0, directional: 0, hemisphere: 0 };
  scene.traverse((o) => { if (o.isPointLight) c.point++; else if (o.isDirectionalLight) c.directional++; else if (o.isHemisphereLight) c.hemisphere++; });
  return c;
}
