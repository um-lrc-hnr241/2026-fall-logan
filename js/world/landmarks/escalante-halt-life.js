// Escalante's abandoned timber town and encroaching sand, S1E10 The Bicameral Mind.
// Environmental adaptation beside the existing halt, not a claim that a staffed station appears on screen.
// No animals, campers, invented lettering or active work: their presence here is uncertain.
import { heightAt } from "../height.js";
import { box, post, rock, mound } from "./parts.js";
import { seated } from "./wave2.js";
import { groundColorAt } from "../chunks.js";
const WOOD = 0x4a3f33, DARK = 0x30291f, STONE = 0x5c5446;

export function escalanteHaltLife(w, P, yaw) {
  const B = (u,v,W,D,H,col=WOOD,turn=0) => {
    const [x,z]=P(u,v); return w.add(seated(x,z,W,D,H,col,yaw+turn,"max",.05));
  };
  // Two collapsed boardwalk ends frame the open route from the platform to the church.
  // Individual uneven boards, exposed joists, short surviving porch posts, broken siding.
  for (const side of [-1,1]) {
    const u=side*5.7, v=10.5;
    for (let i=0;i<24;i++) B(u-2.1+i*.185,v,.245,2.6-(i%4)*.17,.13,i%3?WOOD:DARK);
    for (const dv of [-1,1]) B(u,v+dv,4.6,.16,.17,DARK);
    for (const du of [-2,2]) {
      const [x,z]=P(u+du,v+1.1), y=heightAt(x,z)-.05;
      w.raw(post(.085,.11,1.15+(du>0?.45:0),6,x,y,z,DARK),x,z);
    }
    // Fallen louvered shutters: recognizable former occupancy, lying in the sand.
    for (let i=0;i<15;i++) B(u-.8+i*.11,v+2.3,.13,1.25,.1,i%2?DARK:WOOD,.12*side);
    for (const du of [-.8,.8]) B(u+du,v+2.3,.1,1.5,.14,DARK,.12*side);
    // Collapsed siding in irregular overlapping layers; grounded individually on the slope.
    for (let i=0;i<12;i++) B(u-1.8+(i%6)*.6,v+3.4+Math.floor(i/6)*.45,.52,1.7,.09,WOOD,(i%3-1)*.15);
  }
  // Low broken masonry footings and fallen stones, rather than new habitable buildings.
  for (const side of [-1,1]) {
    for (let i=0;i<14;i++) {
      const u=side*(4.2+(i%3)*.47),v=15+Math.floor(i/3)*.6;
      B(u,v,.42,.48,.22+(i%3)*.07,i%2?STONE:0x4e473b,(i%3)*.13);
    }
    for (let i=0;i<23;i++) {
      const [x,z]=P(side*(3.7+(i%5)*.65),18+Math.floor(i/5)*.65);
      w.raw(rock(.18+(i%3)*.035,.18,x,heightAt(x,z)-.04,z,STONE,i),x,z);
    }
  }
  // A broken paling section lies flat off the platform; no collider crosses the walking lane.
  for (let i=0;i<18;i++) B(-8+i*.25,6.8,.17,1.65,.08,i%2?WOOD:DARK,.05);
  for (const v of [6.2,7.4]) B(-5.9,v,4.6,.1,.12,DARK,.05);
  // Smaller weathered fragments around the existing buried spur across the rails.
  for (let i=0;i<14;i++) B(-5+(i%7)*.6,-6.8-Math.floor(i/7)*.7,.45,1.3,.08,DARK,(i%4)*.23);
  // Small sand tongues soften the edges, coloured with the same terrain day/night pair.
  for (const [u,v] of [[-6,13],[6,13],[-6,19],[6,19]]) {
    const [x,z]=P(u,v);w.raw(mound(1.2,.18,10,x,heightAt(x,z)-.07,z,groundColorAt(x,z,"night"),groundColorAt(x,z,"day")),x,z);
  }
}
