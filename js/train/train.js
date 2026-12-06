// js/train/train.js (P3-12): the look of the Sweetwater train. Flat low-poly boxes and cylinders (the crowd-looks-folk vocabulary) in the night
// palette: a dark 4-4-0, its tender and two deep red coaches. ONE merged toon mesh plus ONE unlit glow mesh (headlamp, firebox, windows);
// each vertex carries aCar (0..3) and the vertex shader moves it to its car's pose from the uniform uCar[4] = (x, y, z, heading), so the
// cars follow the curves of the line without any per-frame geometry work. Wheels are static (the spec's fallback). Low hides the glow mesh.
// No lights are added; a tier change only toggles visibility (no rebuild, no new program). Nothing here reads a clock or a random number.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bakeColor } from "../world/merge.js";
import { toon, PAL } from "../style/materials.js";
import { CAR_LENS } from "./controller.js";

const COL = { loco: 0x1d1c26, boiler: 0x262630, brass: 0x7d6b3f, wheel: 0x121118, frame: 0x17161d, red: 0x6b1d27, redDark: 0x4a1620, roof: 0x2a2230, coal: 0x0e0e12, trim: 0x8a7a5a };
const GLOW = { lamp: 0xffe9a8, fire: 0xff8a2a, window: 0xffc46b };

const box = (w, h, d, x, y, z, c) => ({ g: new THREE.BoxGeometry(w, h, d), p: [x, y, z], c });
const cylZ = (r, len, x, y, z, c, seg = 8) => ({ g: new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2), p: [x, y, z], c });
const cylX = (r, len, x, y, z, c, seg = 8) => ({ g: new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2), p: [x, y, z], c });
const cylY = (rt, rb, h, x, y, z, c, seg = 8) => ({ g: new THREE.CylinderGeometry(rt, rb, h, seg), p: [x, y, z], c });
const WY = 0; // geometry is relative to the railhead; the pose carries the rail height

function wheels(zs, r, c = COL.wheel) { return zs.flatMap((z) => [-1, 1].map((sd) => cylX(r, 0.14, sd * 0.78, r, z, c, 8))); }

/** Specs per car, each in car-local space (front +z, centre 0, railhead y 0). */
export function carSpecs() {
  const loco = [
    box(2.1, 0.4, 8.6, 0, 0.95, -0.2, COL.frame),
    cylZ(0.9, 5.4, 0, 1.95, 1.4, COL.boiler, 10),
    cylY(0.5, 0.35, 1.2, 0, 3.15, 3.0, COL.loco, 8), // smokestack
    cylY(0.42, 0.42, 0.5, 0, 3.0, 0.6, COL.brass, 8), // dome
    box(2.6, 2.7, 2.4, 0, 2.35, -2.9, COL.loco), // cab
    box(2.9, 0.18, 2.8, 0, 3.78, -2.9, COL.roof),
    { g: new THREE.BoxGeometry(2.0, 0.2, 1.3), p: [0, 0.5, 4.75], c: COL.frame, r: [0.55, 0, 0] }, // cowcatcher
    box(0.5, 0.5, 0.5, 0, 2.95, 3.05, COL.brass),
    ...wheels([-3.4, -1.6], 0.65), ...wheels([0.6, 2.3], 0.5), // drivers and the 2 + 2 pony / lead truck... (4-4-0: 4 leading, 4 driving)
    ...wheels([3.3, 4.2], 0.32),
  ];
  const tender = [
    box(2.3, 0.4, 4.9, 0, 0.85, 0, COL.frame),
    box(2.5, 1.35, 4.5, 0, 1.7, 0, COL.loco),
    box(2.0, 0.4, 3.8, 0, 2.55, 0, COL.coal),
    ...wheels([-1.6, -0.55, 0.55, 1.6], 0.42),
  ];
  const coach = (tag) => [
    box(2.7, 0.35, 11.4, 0, 0.8, 0, COL.frame),
    box(2.8, 2.35, 11.6, 0, 2.1, 0, tag),
    box(2.6, 0.22, 11.8, 0, 3.4, 0, COL.roof),
    box(2.0, 0.2, 10.8, 0, 3.58, 0, COL.roof),
    box(2.5, 0.12, 11.9, 0, 0.98, 0, COL.trim),
    ...wheels([-4.2, -3.3, 3.3, 4.2], 0.4),
  ];
  // The seat: the inside of the first coach (car 2), shown as car 4 only while riding (the real coach, loco and tender are hidden then).
  // Right-hand wall has one window opening (z -1.1..1.1, y 1.9..3.0) with sill, head and jamb trim; the camera sits at x 0.55, y 2.4, z 0.
  const seat = () => {
    const W = COL.red, T = COL.trim, D = COL.redDark, L = 11.4;
    return [
      box(2.6, 0.12, L, 0, 1.0, 0, 0x2a1a14), box(2.6, 0.12, L, 0, 3.3, 0, D),
      box(0.12, 2.3, L, -1.3, 2.15, 0, W), box(2.6, 2.3, 0.12, 0, 2.15, -L / 2, W), box(2.6, 2.3, 0.12, 0, 2.15, L / 2, W),
      box(0.12, 0.9, L, 1.3, 1.45, 0, W), box(0.12, 0.3, L, 1.3, 3.15, 0, W), // wall below the sill and above the head
      box(0.12, 1.1, L / 2 - 1.1, 1.3, 2.45, -(L / 2 + 1.1) / 2, W), box(0.12, 1.1, L / 2 - 1.1, 1.3, 2.45, (L / 2 + 1.1) / 2, W), // between windows
      box(0.34, 0.1, 2.5, 1.18, 1.92, 0, T), box(0.3, 0.1, 2.5, 1.18, 3.0, 0, T), // sill, head
      box(0.3, 1.2, 0.1, 1.18, 2.45, -1.15, T), box(0.3, 1.2, 0.1, 1.18, 2.45, 1.15, T), // jambs
      box(0.5, 0.5, 1.0, -0.9, 1.35, -0.2, D), box(0.5, 0.7, 0.15, -0.9, 1.7, 0.3, D), // a bench
    ];
  };
  const glow = (len, windows) => {
    const out = [];
    for (let i = 0; i < windows; i++) { const z = -len / 2 + (len / windows) * (i + 0.5); for (const sd of [-1, 1]) out.push(box(0.06, 0.8, 0.85, sd * 1.42, 2.4, z, GLOW.window)); }
    return out;
  };
  return {
    solid: [loco, tender, coach(COL.red), coach(COL.redDark), seat()],
    glow: [
      [box(0.55, 0.55, 0.2, 0, 2.0, 4.15, GLOW.lamp), box(1.4, 0.7, 0.1, 0, 1.8, -4.2, GLOW.fire)],
      [], glow(CAR_LENS[2], 5), glow(CAR_LENS[3], 5), [],
    ],
  };
}

function build(specLists) {
  const parts = [];
  specLists.forEach((list, car) => {
    for (const s of list) {
      const g = s.g.clone();
      if (s.r) g.rotateX(s.r[0]);
      g.translate(s.p[0], s.p[1] + WY, s.p[2]);
      const b = bakeColor(g, s.c);
      const aCar = new Float32Array(b.getAttribute("position").count).fill(car);
      b.setAttribute("aCar", new THREE.BufferAttribute(aCar, 1));
      parts.push(b);
    }
  });
  const geo = mergeGeometries(parts, false);
  geo.computeBoundingSphere();
  return geo;
}

const VERT_DECL = "attribute float aCar; uniform vec4 uCar[5]; uniform float uHide[5];";
function shaded(base, name, uniforms) {
  const m = base.clone();
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + VERT_DECL)
      .replace("#include <beginnormal_vertex>", "vec4 cpN = uCar[int(aCar + 0.5)]; float csN = cos(cpN.w), snN = sin(cpN.w); vec3 objectNormal = vec3(normal.x * csN + normal.z * snN, normal.y, -normal.x * snN + normal.z * csN);")
      .replace("#include <begin_vertex>", "vec4 cp = uCar[int(aCar + 0.5)]; float cs = cos(cp.w), sn = sin(cp.w); vec3 transformed = vec3(position.x * cs + position.z * sn + cp.x, position.y + cp.y - uHide[int(aCar + 0.5)] * 600.0, -position.x * sn + position.z * cs + cp.z);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uFade; uniform vec3 uFogCol;")
      .replace("#include <dithering_fragment>", "#include <dithering_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogCol, uFade);");
  };
  m.customProgramCacheKey = () => name;
  return m;
}

/** createTrainMesh() -> {group, mesh, glowMesh, update(cars, fade, visible), setTier(name), setRig(name), stats(), programs(), tierChanges}. */
export function createTrainMesh() {
  const specs = carSpecs();
  const solidGeo = build(specs.solid), glowGeo = build(specs.glow);
  const uniforms = { uCar: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector4(0, -50, 0, 0)) }, uHide: { value: [0, 0, 0, 0, 1] }, uFade: { value: 0 }, uFogCol: { value: new THREE.Color(PAL.fog) } };
  const solidMat = shaded(toon(), "logan-train", uniforms);
  const glowMat = shaded(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), "logan-train-glow", uniforms);
  const mesh = new THREE.Mesh(solidGeo, solidMat), glowMesh = new THREE.Mesh(glowGeo, glowMat);
  mesh.name = "train"; glowMesh.name = "train-glow";
  mesh.frustumCulled = false; glowMesh.frustumCulled = false;
  const group = new THREE.Group();
  group.name = "train-group";
  group.add(mesh, glowMesh);
  group.visible = false;
  const api = {
    group, mesh, glowMesh, uniforms, tierChanges: 0, tier: "high", shown: false,
    update(cars, fade, visible) {
      group.visible = api.shown = !!visible;
      for (let i = 0; i < 4; i++) { const c = cars[i]; uniforms.uCar.value[i].set(c.x, c.y, c.z, c.h); }
      uniforms.uCar.value[4].copy(uniforms.uCar.value[2]);
      uniforms.uFade.value = fade;
    },
    /** Seated: hide the loco, tender and the ridden coach's shell and glow, show the coach interior (car 4). Uniform writes only. */
    setSeated(on) {
      const h = uniforms.uHide.value, v = on ? 1 : 0;
      h[0] = h[1] = h[2] = v; h[4] = 1 - v;
    },
    setTier(name) {
      if (name === api.tier) return false;
      api.tier = name; api.tierChanges++;
      glowMesh.visible = name !== "low"; // the one thing a tier changes: no rebuild, no new program, no light
      return true;
    },
    setRig() {},
    programs: () => new Set([solidMat.customProgramCacheKey(), glowMat.customProgramCacheKey()]).size,
    stats() {
      const tris = (g) => g.getAttribute("position").count / 3;
      return { tris: tris(solidGeo) + tris(glowGeo), solidTris: tris(solidGeo), glowTris: tris(glowGeo), calls: !group.visible ? 0 : glowMesh.visible ? 2 : 1, tier: api.tier };
    },
  };
  return api;
}
