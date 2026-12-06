// js/style/crowd-shader.js (p2-02 WP-C1): the crowd is two merged meshes posed on the GPU.
// Vertices are figure-local and carry aFig (figure index), aPart (0 body, 1 head+hat, 2/3 legs, 4/5 arms) and aPivot (the joint).
// `crowdState` is an RGBA32F DataTexture, one column per figure, 4 rows (the CPU rewrites it once per frame):
//   row 0: x, y, z, yaw          row 1: gait phase, leg amplitude, head yaw, body bend (pitch, + forward)
//   row 2: arm amplitude, visible (0 collapses the figure), lean (roll), right-arm raise (hat tip)     row 3: arm sync (0 arms swing opposite, as in a walk; 1 together, as in sweeping), y: broom held (1 shows part 6)
// deformPoint() is the JS twin of the GLSL below (tests check them against each other and the pivots).
import * as THREE from "three";
import { toon, PAL } from "./materials.js";
import { hullMaterial } from "./outline.js";

export const STATE_ROWS = 4;
export const LEG_SWING = (28 * Math.PI) / 180, ARM_SWING = (20 * Math.PI) / 180, HAT_RAISE = (150 * Math.PI) / 180, BOB = 0.03, HIP_Y = 0.9;

export function createStateTexture(width) {
  const tex = new THREE.DataTexture(new Float32Array(width * STATE_ROWS * 4), width, STATE_ROWS, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const rx = ([x, y, z], a) => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
const ry = ([x, y, z], a) => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
const rz = ([x, y, z], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];

/** Figure-local point of part `part` (pivot [x,y,z]) -> world point. row = {x,y,z,yaw,phase,legAmp,headYaw,bend,armAmp,visible,lean,raise,armSync}. */
export function deformPoint(p, part, pivot, row) {
  const sw = Math.sin(row.phase);
  let q = [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]];
  if (part === 2) q = rx(q, -row.legAmp * LEG_SWING * sw);
  else if (part === 3) q = rx(q, row.legAmp * LEG_SWING * sw);
  else if (part === 4 || part === 6) q = rx(q, row.armAmp * ARM_SWING * sw);
  else if (part === 5) q = rx(q, -row.armAmp * ARM_SWING * sw * (1 - 2 * (row.armSync || 0)) - row.raise * HAT_RAISE);
  else if (part === 1) q = ry(q, row.headYaw);
  let w = [q[0] + pivot[0], q[1] + pivot[1], q[2] + pivot[2]];
  if (part < 2 || part > 3) { w[1] -= HIP_Y; w = rx(w, row.bend); w[1] += HIP_Y; }
  w = rz(w, row.lean);
  w[1] += BOB * row.legAmp * Math.abs(sw);
  w = ry(w, row.yaw);
  const vis = row.visible * (part === 6 ? (row.broom ? 1 : 0) : 1); // part 6: a sweeper's broom, shown only while held
  return [w[0] * vis + row.x, w[1] * vis + row.y, w[2] * vis + row.z];
}

export const CROWD_GLSL = /* glsl */ `
attribute float aFig; attribute float aPart; attribute vec3 aPivot; uniform sampler2D crowdState;
vec3 cRx(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(v.x,v.y*c-v.z*s,v.y*s+v.z*c);}
vec3 cRy(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(v.x*c+v.z*s,v.y,-v.x*s+v.z*c);}
vec3 cRz(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(v.x*c-v.y*s,v.x*s+v.y*c,v.z);}
void crowdPose(inout vec3 p,inout vec3 n){
  int f=int(aFig+0.5),pt=int(aPart+0.5);
  vec4 r0=texelFetch(crowdState,ivec2(f,0),0),r1=texelFetch(crowdState,ivec2(f,1),0),r2=texelFetch(crowdState,ivec2(f,2),0),r3=texelFetch(crowdState,ivec2(f,3),0);
  float sw=sin(r1.x),a=0.0;
  if(pt==2)a=-r1.y*${LEG_SWING}*sw;else if(pt==3)a=r1.y*${LEG_SWING}*sw;
  else if(pt==4||pt==6)a=r2.x*${ARM_SWING}*sw;else if(pt==5)a=-r2.x*${ARM_SWING}*sw*(1.0-2.0*r3.x)-r2.w*${HAT_RAISE};
  vec3 q=p-aPivot;
  if(pt>=2&&pt<=6){q=cRx(q,a);n=cRx(n,a);}else if(pt==1){q=cRy(q,r1.z);n=cRy(n,r1.z);}
  p=q+aPivot;
  if(pt<2||pt>3){vec3 h=vec3(0.0,${HIP_Y},0.0);p-=h;p=cRx(p,r1.w);n=cRx(n,r1.w);p+=h;}
  p=cRz(p,r2.z);n=cRz(n,r2.z);
  p.y+=${BOB}*r1.y*abs(sw);
  p=cRy(p,r0.w);n=cRy(n,r0.w);
  p=p*r2.y*(pt==6?r3.y:1.0)+r0.xyz;
}`;
/** Vertex-colour toon material posed by crowdPose (a clone of the shared one, so only crowd meshes are touched). */
export function crowdMaterial(stateTex) {
  const m = toon().clone();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.crowdState = { value: stateTex };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + CROWD_GLSL)
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3( normal ); vec3 cPos = position; crowdPose( cPos, objectNormal );")
      .replace("#include <begin_vertex>", "vec3 transformed = cPos;");
  };
  m.customProgramCacheKey = () => "logan-crowd";
  return m;
}

/** The pale rim hull for the crowd: the shared hull shader, with position and smoothN posed the same way. */
export function crowdHullMaterial(stateTex) {
  const m = hullMaterial(new THREE.Color(PAL.rim)); // a Color is never === PAL.rim, so this is a private copy, not the shared hull
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader) => {
    base(shader);
    shader.uniforms.crowdState = { value: stateTex };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + CROWD_GLSL)
      .replace("#include <begin_vertex>", "vec3 cN = smoothN; vec3 cPos = position; crowdPose( cPos, cN ); vec3 transformed = cPos;")
      .replace(/normalMatrix \* smoothN/, "normalMatrix * cN");
  };
  m.customProgramCacheKey = () => "logan-crowd-hull";
  return m;
}
