import { K } from './core';
import { G, AB, WORLD, blockCells } from './world_head';
import { addLight, DIGITS, solid } from './city_fns';

const iron = [.055,.08,.115], zinc = [.24,.32,.38], rust = [.53,.205,.048];
const sodium = [1,.315,.044], blue = [.048,.55,.88], red = [1,.022,.036];
const lit = (strength:number) => [K.LAMP,strength,0,0];

// Three ochre slashes, painted directly onto the steel.
function unitMark(x:number,y:number,z:number,h:number) {
  for (const i of [-1,0,1]) {
    const l=x+(i*.59-.38)*h, r=l+.36*h, lean=.4*h;
    G.quad([l,y,z],[r,y,z],[r+lean,y+h,z],[l+lean,y+h,z],
      [0,0,1],[.89,.44,.105],AB);
  }
}

// The checkpoint and the vehicle bay share the same orange steel frames.
function gantry(z:number) {
  for (const x of [108,118]) {
    G.box(x-.4,0,z-.46,x+.4,3.8,z+.46,iron,AB);
    for(let i=0;i<3;i++) G.box(x-.42,.32+i*.62,z-.48,x+.42,.62+i*.62,z+.48,rust,AB);
    G.box(x-.2,3.91,z-.2,x+.2,4.3,z+.2,red,lit(1.6));
    G.box(x-.25,2.55,z+.44,x+.25,2.76,z+.52,sodium,lit(1.25));
  }
  G.box(107.3,3.17,z-.52,118.7,3.92,z+.51,iron,AB);
  G.box(107.25,3.91,z-.58,118.75,4.04,z+.58,zinc,AB);
  unitMark(113,3.24,z+.53,.59);
  for (const x of [109.5,116.5]) {
    G.box(x-.93,3.28,z+.51,x+.93,3.79,z+.72,iron,AB);
    G.box(x-.74,3.36,z+.72,x+.74,3.51,z+.74,[1,.64,.27],lit(.85));
  }
  for (const x of [103,123]) addLight(x,2.6,z+1,10,[2.8,.49,.09],'flood');
}

function approach() {
  // Stop line, worn crossing bars and recessed road studs.
  for (let i=0;i<10;i++) {
    const x=109.5+i*.72;
    G.box(x,.023,155,x+.34,.034,156.3,[.65,.62,.47],AB);
  }
  G.box(109.4,.024,157,116.6,.035,157.24,[.76,.49,.14],AB);
  for (const side of [-1,1]) {
    const x=113+side*4.12;
    for(let z=158;z<205;z+=5) {
      G.box(x-.14,.01,z-.25,x+.14,.12,z+.25,iron,AB);
      G.box(x-.1,.12,z-.16,x+.1,.15,z+.16,z<171?sodium:blue,lit(.66));
    }
  }
  // The roadside uplink has a roof, a terminal and a pool of cool light.
  G.box(106.5,0,180.7,107.5,1.9,181.3,iron,AB);
  G.box(106.6,1,181.31,107.4,1.55,181.34,blue,lit(1.2));
  G.box(106.86,1.9,180.82,107.14,3,181.15,zinc,AB);
  G.box(105.9,2.92,180.52,108.1,3.17,181.95,iron,AB);
  G.box(106,2.83,181.68,108,2.94,181.9,blue,lit(1.32));
  addLight(107,2.7,182,12,[.05,1.35,2.6],'flood');

}

// Paired precast barriers mark the two approaches to the guardhouse.
function checkpointBarrier(x:number,z:number) {
  WORLD.cover.push({x0:x,z0:z,x1:x+5,z1:z+1,top:1});
  blockCells(x,z,x+5,z+1,true);
  for (const start of [x,x+2.5]) {
    const mid=[start+1.25,.4,z+.5], concrete=[.29,.315,.32];
    const section=(u:number)=>[[0,0],[.18,0],[.47,.26],[1,.34],
      [1,.66],[.47,.74],[.18,1],[0,1]].map(([h,v])=>[u,h,z+v]);
    const a=section(start+.025), b=section(start+2.475);
    for (let j=0;j<a.length-1;j++) {
      G.poly([a[j],a[j+1],b[j+1],b[j]],concrete,AB,mid);
      for (const end of [a,b]) G.poly([[end[0][0],.4,z+.5],end[j],end[j+1]],concrete,AB,mid);
    }
    for (const u of [start+.22,start+1.94]) {
      G.box(u,.966,z+.33,u+.34,1.012,z+.67,rust,AB);
      for (const side of [-1,1]) {
        const face=(dx:number,y:number)=>[u+dx,y,z+.5+side*(.167+(1-y)*.08/.53)];
        G.poly([face(0,1),face(.34,1),face(.34,.48),face(0,.48)],rust,AB,mid);
      }
    }
    for (const u of [start+.45,start+1.7]) {
      G.box(u,.01,z-.01,u+.35,.135,z+1.01,iron,AB);
    }
  }
}

// The island breaks the sightline up the parade road. Both lanes take trucks.
function guardhouse() {
  checkpointBarrier(102,134);
  checkpointBarrier(121,118);
  G.box(108.6,0,111.6,117.4,.15,120.4,zinc,AB);
  solid(109,0,112,117,3.2,120,iron,AB);
  blockCells(109,112,117,120);
  G.box(108.95,.16,111.95,117.05,1.3,120.05,zinc,AB);
  G.box(108.96,1.4,111.96,117.04,2.65,120.04,[.11,.26,.34],AB);
  for (let x=109;x<=117;x+=2) G.box(x-.11,1.3,111.88,x+.11,2.7,120.12,iron,AB);
  for (let z=114;z<120;z+=2) G.box(108.89,1.3,z-.1,117.11,2.7,z+.1,iron,AB);
  // Side entrance and two dimly lit observation windows facing the gate.
  G.box(117.06,.15,114.2,117.14,2.72,115.8,iron,AB);
  G.box(117.14,.2,114.32,117.18,2.6,115.68,zinc,AB);
  G.box(117.18,1.5,114.56,117.21,2.34,115.44,iron,AB);
  G.box(117.18,1,115.37,117.25,1.12,115.58,sodium,AB);
  for (const x of [111,113]) G.box(x+.13,1.42,120.05,x+1.87,2.63,120.08,[.86,.55,.3],lit(.58));
  G.box(108.55,3,111.55,117.45,3.25,120.45,rust,AB);
  for (let x=109;x<=117;x++) G.box(x-.05,3.25,111.6,x+.05,3.32,120.4,iron,AB);
  G.box(114.1,3.32,113,116,3.85,114.6,zinc,AB);
  for (let x=114.3;x<116;x+=.3) G.box(x,3.85,113.2,x+.15,3.89,114.4,iron,AB);
  for (const x of [110,116]) G.box(x-.5,2.83,120.1,x+.5,2.98,120.28,sodium,lit(1.2));
  unitMark(113,.35,120.07,.75);
  addLight(113,2.7,121,9,[2,.65,.14],'flood');
  for (let i=0;i<4;i++) {
    const w=4-i;
    G.box(113-w,.035,121+i,113+w,.05,121.35+i,[.72,.46,.12],AB);
  }
}

function radioApproach() {
  // Reflective bands on the cut fence ends, with the loose panel on the ground.
  for (const z of [94.8,100.2]) {
    G.box(59.82,0,z-.16,60.18,2.55,z+.16,iron,AB);
    for (const y of [.5,1.1,1.7]) G.box(59.8,y,z-.18,60.2,y+.26,z+.18,[.95,.52,.14],AB);
  }
  G.box(83,0,62,91,.09,71,[.14,.18,.21],AB);
  G.box(84,.09,65,87,1.65,66,iron,AB);
  blockCells(84,65,87,66);
  for (const x of [84.25,85.6]) {
    G.box(x,.93,66,x+1.12,1.47,66.06,blue,lit(.75));
    G.box(x,.55,66,x+1.12,.7,66.15,zinc,AB);
  }
  addLight(85.5,1.45,66.6,5,[.04,.55,1.1],'flood');
}

// A footpath from the roadside terminal to the breach. Keep its centre
// clear of trees, including around the blind turn behind the watchtower.
export const trail=[[109.3,184],[105,183],[96,179],[89,178],[78,180],[69,179],[54,171],
  [49,166],[48,158],[49,148],[48,139],[51,114],[52,102],[53,99],[56,97.6],[60,97.5]];

export function onForestTrack(x:number,z:number) {
  return trail.some(([u,v],i)=>{
    if (!i) return false;
    const [a,b]=trail[i-1], dx=u-a, dz=v-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    return Math.hypot(x-a-dx*t,z-b-dz*t)<2.4;
  });
}

/** Trodden earth along a line of points, fading into the grass on both sides. */
function wornPath(points:number[][],y:number) {
  // Share each pair of verge vertices across the bend. The dirt shader
  // interpolates their signed distances to fade the mud back into the grass.
  let previous:number[][];
  for (let i=0;i<points.length-1;i++) {
    const [x,z]=points[i], [u,v]=points[i+1];
    const d=Math.hypot(u-x,v-z), steps=Math.ceil(d);
    for (let j=i ? 1 : 0;j<=steps;j++) {
      const t=j/steps, phase=i*7+t*d;
      const bend=.42*Math.sin(Math.PI*t)*Math.sin(phase*.53);
      const verge=[-1,1].map(side=>{
        const offset=bend+side*(1.32+.21*Math.cos(phase*.82+side));
        return [x+t*(u-x)+offset*(v-z)/d,y,z+t*(v-z)-offset*(u-x)/d];
      });
      if (previous) {
        for (const [pair,k] of [[previous,1],[previous,0],[verge,0],[previous,1],[verge,0],[verge,1]] as const) {
          G.p.push(...pair[k]);
          G.n.push(0,1,0);
          G.c.push(1,1,1);
          G.a.push(K.DIRT,0,1,2*k-1);
        }
      }
      previous=verge;
    }
  }
}

function woodland() {
  wornPath(trail,.012);
  const turf=[.062,.119,.078];
  // Patchy rather than a uniform scatter. No draws from the simulation RNG.
  for (let i=0;i<185;i++) {
    const x=i<85 ? 46+9*Math.sin(i*12.7) : 113+(i%2?1:-1)*(9+Math.abs(Math.sin(i*3.75))*38);
    const z=i<85 ? 95+(i*19.7)%78 : 155+(i*19.7)%54;
    for (let j=0;j<9;j++) {
      const a=i*4.3+j*2.4, u=x+Math.sin(a)*1.32, v=z+Math.cos(a)*.67;
      const wind=[K.BASIC,0,u*.18+v*.12,-2];
      G.poly([[u-.13,0,v],[u+.13,0,v],[u+.23*Math.sin(a),.33+.18*Math.cos(a),v+.14]],
        j%2 ? turf : [.08,.21,.135],wind,[u,0,v-.6]);
    }
    if (i%3===0) G.quad([x,0,z],[x+.23,0,z],[x+.16,0,z-.12],[x-.03,0,z-.08],
      [0,1,0],[.45,.29,.11],[K.BASIC,0,i*.352,-3]);
  }
}

// Olive for the west barracks, steel blue for the east, teal for the mess. A number on each, read from the south.
const HUTS=[[70,90,22,4.5,[.27,.36,.1],1],[134,90,22,4.5,[.15,.27,.46],2],[76,118,20,4,[.07,.38,.33],3]] as [number,number,number,number,number[],number][];
const HARD:[number,number,number,number,number[]][]=[
  [107,92.5,119.2,150,[.1,.11,.13]], [107,50,131,58,[.1,.11,.13]],      // the road through, and the lane to the vehicle bay
  [95,58,131,77,[.33,.17,.11]], [95,77,131,92.5,[.34,.33,.28]],         // brick round HQ, and the parade square
  [131,50.4,162,78,[.17,.13,.11]],                                      // oil under the vehicles
  [131,78,159,93,[.31,.24,.15]], [119.2,93,159,131,[.25,.16,.11]],      // sand by the east barracks, rust in the supply yard
  [66,54,95,78,[.2,.26,.27]], [68,78,95,92.5,[.31,.24,.15]],            // the generator yard and the west barracks
  [74,106.5,98,120,[.31,.24,.15]], [98,92.5,107,149.6,[.22,.2,.17]]];   // the mess, and the hard shoulder

// A flat rectangle of ground, seen only from above.
const flat=(x0:number,z0:number,x1:number,z1:number,y:number,col:number[],aux:number[])=>
  G.quad([x0,y,z1],[x1,y,z1],[x1,y,z0],[x0,y,z0],[0,1,0],col,aux);

/** The ground inside the fence: a lawn, the paved yards on it, and the ways the guards have worn between them.
    Top layers come first and nothing lies under the paving but the lawn, so hidden ground isn't lit for nothing. */
export function campGround(x0:number,z0:number,x1:number,z1:number) {
  wornPath([[60,97.5],[66,97],[72,96],[86,95.4],[98,96]],.022);
  wornPath([[72,96],[71.4,101],[72,105],[74.5,107]],.022);
  wornPath([[72,105],[86,105.4],[98,105]],.024);
  wornPath([[84,120],[82,128],[78,134],[68,142]],.022);
  wornPath([[140,131],[146,137],[158,142]],.022);
  for (const [a,b,c,d,col] of HARD) {
    flat(a+.35,b+.35,c-.35,d-.35,.03,col,[K.WALK,0,0,0]);
    const kerb=col.map(v=>v*1.45);
    for (const [e,f,g,h] of [[a,b,c,b+.35],[a,d-.35,c,d],[a,b+.35,a+.35,d-.35],[c-.35,b+.35,c,d-.35]]) flat(e,f,g,h,.03,kerb,[K.WALK,0,0,0]);
  }
  // The parade square is marked out in ochre, with the unit's slashes in the middle.
  const ochre=[.72,.42,.08];
  for (const [a,b,c,d] of [[97,79,129,79.3],[97,90.6,129,90.9],[97,79,97.3,90.9],[128.7,79,129,90.9]]) G.box(a,.031,b,c,.034,d,ochre,AB);
  for (const i of [-1,0,1]) { const l=112+i*3; G.quad([l-1.6,.035,87.6],[l+.2,.035,87.6],[l+2.6,.035,82.2],[l+.8,.035,82.2],[0,1,0],ochre,AB); }
  flat(x0,z0,x1,z1,.012,[1,1,1],[K.DIRT,0,0,1]);
}

/** A flat sheet roof with seams, lit panels and its number. */
function hutRoof(x0:number,z0:number,x1:number,z1:number,h:number,col:number[],n:number) {
  const pale=col.map(v=>v*.6+.26);
  G.box(x0-.18,h,z0-.14,x1+.18,h+.25,z1+.15,col,AB);
  for (let u=x0+1;u<x1;u+=2) G.box(u,h+.25,z0,u+.08,h+.33,z1,col.map(v=>v*.45),AB);
  for (const u of [x0-.18,x1-.6]) G.box(u,h+.25,z0-.14,u+.78,h+.34,z1+.15,pale,AB);
  for (let i=0;i<15;i++) if (DIGITS[n][i]==='1') {
    const x=x0+2.2+i%3*1.15, z=z0+2+Math.floor(i/3)*1.15;
    G.box(x,h+.25,z,x+1.15,h+.35,z+1.15,[.78,.75,.64],AB);
  }
  for (let u=x0+9.2,i=0;u+1.6<x1-1;u+=4,i++) G.box(u,h+.25,z0+2,u+1.6,h+.42,z0+4.4,[1,.6,.26],lit(i%2 ? .5 : .16));
  for (let u=x0+9.2;u+1.4<x1-1;u+=6) G.box(u,h+.25,z1-3,u+1.4,h+.95,z1-1.7,[.34,.36,.38],AB);
}

export function checkpointDetails() {
  woodland();
  gantry(50); gantry(150); approach(); guardhouse(); radioApproach();
  // Fence-mounted warning lights and blue service strips on the perimeter.
  for (const z of [50,150]) for (const x of [66,78,90,102,124,136,148,160]) {
    G.box(x-.12,2.65,z-.16,x+.12,3.3,z+.16,iron,AB);
    G.box(x-.1,3.3,z-.12,x+.1,3.55,z+.12,red,lit(1.45));
    G.box(x-1.6,2.11,z+.06,x+1.6,2.23,z+.13,blue,lit(.6));
    addLight(x,2.15,z+1,10,[.02,.58,1.4],'flood');
  }
  // Fleet controls sit on the barricade, clear of the driving lane.
  G.box(120.4,.9,152.3,121.6,2,153,iron,AB);
  G.box(120.55,1.27,153,121.45,1.85,153.06,blue,lit(1.05));
  G.box(120.3,2,152.23,121.7,2.12,153.2,zinc,AB);
  for (const [x,z,width,h,col,n] of HUTS) {
    hutRoof(x,z-10,x+width,z,h,col,n);
    G.box(x+1.5,0,z,x+4.4,3.15,z+.1,iron,AB);
    G.box(x+1.4,3.2,z,x+4.5,3.33,z+.3,blue,lit(1.14));
    addLight(x+3,2.9,z+.85,12,[.035,.85,1.8],'flood');
  }
  // HQ and vehicle park. Keep the lane free all the way to the north gate.
  G.box(118.1,4.66,70,121.9,6.94,70.14,iron,AB);
  unitMark(120,4.97,70.16,1.56);
  G.box(99.9,4.42,76,126.1,4.95,76.1,iron,AB);
  G.box(100,4.65,76.1,126,4.75,76.2,sodium,lit(.72));
  // The colonel's roof is red, with the slashes big enough to read from the air.
  for (const [a,b,c,d,y] of [[98,58,128,70,7],[104,60,122,68,9.5]]) {
    G.box(a+.3,y,b+.3,c-.3,y+.06,d-.3,[.42,.1,.055],AB);
    for (const [e,f,g,k] of [[a,b,c,b+.3],[a,d-.3,c,d],[a,b,a+.3,d],[c-.3,b,c,d]]) G.box(e,y,f,g,y+.45,k,[.4,.33,.24],AB);
  }
  for (const i of [-1,0,1]) { const l=112+i*3.2; G.quad([l-1.6,9.58,66.8],[l+.3,9.58,66.8],[l+2.7,9.58,61.2],[l+.8,9.58,61.2],[0,1,0],[.89,.5,.12],AB); }
  G.box(100,4.65,70.2,126,4.72,75.9,[.4,.12,.06],AB);
  for (let x=101;x<126;x+=2) G.box(x,4.72,70.2,x+.1,4.77,75.9,[.2,.05,.03],AB);
  for (const x of [136.3,141,153,157.7]) G.box(x-.11,4.3,56,x+.11,4.52,72,zinc,AB);
  for (const x of [136.3,147,157.7]) {
    G.box(x-.16,.9,71.5,x+.16,2.1,71.9,rust,AB);
    G.box(x-.44,3.6,71.75,x+.44,3.77,72.2,sodium,lit(1.4));
  }
  G.box(136,3.79,72,158,4.54,72.15,iron,AB);
  for (const x of [137,147,157]) unitMark(x,3.85,72.17,.62);
  for (const x of [141,153]) {
    G.box(x-1.6,4.05,72.15,x+1.6,4.36,72.37,zinc,AB);
    G.box(x-1.5,3.99,72.16,x+1.5,4.1,72.35,[1,.68,.38],lit(.83));
  }
  addLight(147,3.4,73,14,[2.7,.76,.14],'flood');
  for(const x of [138,143,151,156]) G.box(x,.032,57,x+.14,.048,75,[.7,.52,.18],AB);
  for(const x of [107,119]) for(let z=81;z<145;z+=4) {
    G.box(x,.033,z,x+.14,.05,z+2,[.58,.63,.66],AB);
  }
}
