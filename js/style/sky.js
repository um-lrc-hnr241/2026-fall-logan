// js/style/sky.js (WP4a first pass; the old mesas moved into the far biome, p2-03): gradient dome, stars, moon.
// Everything sky-like follows the camera (a `sky` group) and sits inside the camera far plane (CAMERA_FAR 1400, biome-data.js).
import * as THREE from "three";
import { PAL } from "./materials.js";

export const SKY_RADIUS = 1300; // inside the camera far plane (1400)
const RIGS = {
  night: { top: PAL.sky, bottom: PAL.horizon },
  landing: { top: 0x0a1030, bottom: 0x9a5662 }, // dusk: deep indigo overhead, a warm band on the horizon (matches the landing fog)
  day: { top: 0xf4ead6, bottom: 0xefe3c8 },
};

export function makeSky() {
  const uniforms = { top: { value: new THREE.Color(RIGS.night.top) }, bottom: { value: new THREE.Color(RIGS.night.bottom) } };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false, uniforms,
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying vec3 vDir;\nvoid main(){ float h = clamp(vDir.y*1.5+0.05,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, pow(h,0.7)),1.0);\n#include <colorspace_fragment>\n}",
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 24, 12), mat);
  mesh.name = "sky";
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.userData.noOutline = true;
  mesh.setRig = (name) => { const r = RIGS[name] || RIGS.night; uniforms.top.value.set(r.top); uniforms.bottom.value.set(r.bottom); };
  return mesh;
}

/** 600 non-attenuated points, 1.2 px, above the horizon (seeded so the sky is the same every load). */
export function makeStars(count = 600) {
  let s = 12345;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, e = 0.08 + Math.acos(1 - rnd() * 0.95) * 0.95; // radians above the horizon
    const r = SKY_RADIUS - 20;
    pos[i * 3] = r * Math.cos(a) * Math.cos(e); pos[i * 3 + 1] = r * Math.sin(e); pos[i * 3 + 2] = r * Math.sin(a) * Math.cos(e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: PAL.stars, size: 1.2, sizeAttenuation: false, fog: false, toneMapped: false, depthTest: false, depthWrite: false });
  const pts = new THREE.Points(g, m);
  pts.name = "stars";
  pts.renderOrder = -9;
  pts.frustumCulled = false;
  return pts;
}

/** Moon disc: 9 m radius at 330 m, 24 degrees up, a little right of north so it sits inside the gate frame. */
export function makeMoon() {
  const el = (24 * Math.PI) / 180, az = (7 * Math.PI) / 180;
  const m = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: PAL.moon, fog: false, toneMapped: false, depthTest: false, depthWrite: false }));
  m.position.set(330 * Math.cos(el) * Math.sin(az), 330 * Math.sin(el), -330 * Math.cos(el) * Math.cos(az));
  m.lookAt(0, 0, 0);
  m.name = "moon";
  m.renderOrder = -8;
  m.frustumCulled = false;
  return m;
}
