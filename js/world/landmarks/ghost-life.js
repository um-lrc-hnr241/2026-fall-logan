// Ghost Nation daily life: hide shelters, bedding and hearths (S2E8 Kiksuya),
// horses and riding equipment (Ghost Nation riders, S1E2 / S2E3). All geometry
// joins the existing scene mesh; no new materials or animation systems.
import { seated } from './wave2.js';
import { heightAt } from '../height.js';
import { box, post, mound, rock } from './parts.js';
const WOOD = 0x574331, HIDE = 0x9b8060, DARK = 0x372b24;
const ground = (x,z) => heightAt(x,z)-0.04;
export function ghostLife(w) {
  // Bedding and belongings beside the six established shelters; keep their
  // inward-facing doorways and the plaque's town-side approach unobstructed.
  for (let i=0;i<6;i++) {
    const a=i*Math.PI/3+0.3, x=-560+14*Math.cos(a), z=-330+14*Math.sin(a), y=ground(x,z), yaw=-a;
    w.add(seated(x,z,2.2,1.2,0.08,HIDE,yaw));
    for (const u of [-0.7,0,0.7]) w.geos.push(box(0.14,0.012,1.16,x+u*Math.cos(yaw),y+0.08,z-u*Math.sin(yaw),DARK,yaw));
    w.geos.push(post(0.17,0.17,1.15,8,x-0.65,y+0.15,z,0x755742,Math.PI/2,yaw));
    const bx=x+1.6,bz=z+0.7,by=ground(bx,bz);
    w.raw(post(0.33,0.24,0.48,8,bx,by,bz,0x98784c),bx,bz);
    for (let k=0;k<5;k++) w.geos.push(post(0.335-k*0.014,0.335-k*0.014,0.025,8,bx,by+0.45-k*0.085,bz,0x5c4732));
    w.geos.push(mound(0.29,0.06,8,bx,by+0.45,bz,0x34291e));
    // Two smaller tied hide bundles at each household.
    for (const [dx,dz] of [[-1.3,0.7],[-1.2,1.15]]) {
      const qx=x+dx,qz=z+dz,qy=ground(qx,qz);
      w.raw(rock(0.3,0.28,qx,qy,qz,0x796149),qx,qz);
      w.geos.push(box(0.07,0.26,0.38,qx,qy,qz,0x403328));
    }
  }
  // Bright ember beds and yellow/orange flame tongues rise above the existing
  // stone fire bases; vertex colours reuse the scene's flat material.
  for (const [x,z] of [[-572,-326],[-560,-314],[-546,-334]]) {
    const y=ground(x,z);
    w.geos.push(mound(0.73,0.09,10,x,y+0.4,z,0xe54b16));
    for(let k=0;k<5;k++) {
      const a=k*Math.PI*2/5,qx=x+Math.cos(a)*0.38,qz=z+Math.sin(a)*0.38;
      w.geos.push(mound(0.2,0.45+(k%2)*0.16,5,qx,y+0.44,qz,0xff9b27),mound(0.1,0.28,5,qx,y+0.45,qz,0xffdc72));
    }
    for(const dx of [-1.75,1.75]) {
      const qx=x+dx,qy=ground(qx,z);
      w.add(seated(qx,z,0.65,1.6,0.12,0x80644b,0.15));
      w.geos.push(box(0.1,0.02,1.5,qx,qy+0.12,z,0x3f3028,0.15));
    }
  }
  // Quiet seated silhouettes around the family hearths (S2E8); preserve the
  // existing dark-figure treatment and keep the central walking line free.
  for (const [x,z,yaw] of [[-574,-327,0.7],[-571,-328,-0.3],[-548,-335,0.8],[-545,-336,-0.4]]) {
    const y=ground(x,z), col=0x252127;
    w.raw(mound(0.4,0.7,9,x,y,z,col),x,z);
    w.geos.push(box(0.62,0.18,0.3,x,y+0.6,z,col,yaw),post(0.13,0.14,0.26,8,x,y+0.8,z,col),
      box(0.14,0.4,0.18,x-0.3,y+0.33,z,col,yaw,-0.35),box(0.14,0.4,0.18,x+0.3,y+0.33,z,col,yaw,0.35));
  }
  // A central hide-working area connects the household clusters visually;
  // offset west of the open line between the arrival plaque and the hearths.
  for (const [x,z] of [[-562.5,-328.5],[-563.8,-330.8]]) {
    const y=ground(x,z);
    for(const dx of [-0.85,0.85]) w.raw(post(0.045,0.065,1.5,6,x+dx,ground(x+dx,z),z,WOOD),x+dx,z);
    w.geos.push(box(1.9,0.08,0.08,x,y+1.38,z,WOOD),box(1.35,0.85,0.05,x,y+0.43,z,HIDE),box(1.65,0.06,0.06,x,y+0.3,z,WOOD));
    for(const dx of [-0.5,0,0.5]) w.geos.push(box(0.04,0.18,0.06,x+dx,y+1.22,z,DARK));
    w.add(seated(x,z+0.8,1.7,0.7,0.08,HIDE));
    for(const dx of [-1,1]) {
      const qx=x+dx,qz=z+0.9,qy=ground(qx,qz);
      w.raw(post(0.16,0.22,0.4,8,qx,qy,qz,0x8a5a3c),qx,qz);
      w.geos.push(post(0.13,0.16,0.08,8,qx,qy+0.4,qz,0x8a5a3c));
    }
  }
  // Rider horses stand off the eastern approach, away from Akecheta's anchor.
  // Broad faceted bodies, four planted legs, mane, tail and riding blankets.
  for (const [x,z,col] of [[-549,-322,0x5e4030],[-546,-325,0x9a8061]]) {
    const y=ground(x,z);
    for (const [dx,dz] of [[-0.27,-0.65],[0.27,-0.65],[-0.27,0.65],[0.27,0.65]]) {
      const ly=ground(x+dx,z+dz);
      w.raw(post(0.09,0.07,y+1.05-ly,6,x+dx,ly,z+dz,col),x+dx,z+dz);
      w.geos.push(box(0.2,0.14,0.25,x+dx,ly,z+dz,0x28231f));
    }
    w.geos.push(box(0.7,0.64,1.65,x,y+0.85,z,col),box(0.42,0.75,0.48,x,y+1.15,z-0.63,col,0,-0.15),
      box(0.35,0.38,0.65,x,y+1.67,z-0.86,col),box(0.16,0.3,0.13,x-0.13,y+1.98,z-0.76,col),box(0.16,0.3,0.13,x+0.13,y+1.98,z-0.76,col),
      box(0.12,0.55,0.56,x,y+1.47,z-0.52,DARK),post(0.09,0.05,0.85,6,x,y+0.5,z+0.86,DARK,0.2),
      box(0.8,0.12,0.84,x,y+1.45,z+0.05,HIDE),box(0.48,0.18,0.58,x,y+1.56,z+0.06,DARK));
    for(const dx of [-0.42,0.42]) w.geos.push(box(0.06,0.5,0.1,x+dx,y+1.01,z+0.1,DARK),box(0.19,0.06,0.15,x+dx,y+0.98,z+0.1,0x80715a));
  }
}
