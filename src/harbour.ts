import { K } from './core';
import { AB, G, WORLD, blockCells } from './world_head';
import { addLight, solid } from './city_fns';

const steel = [.085,.12,.19], frame = [.32,.34,.45], glass = [.014,.043,.09];
const rose = [1,.009,.19], ice = [.008,.72,1], purple = [.34,.042,1], amber = [1,.26,.025];
const glow = (intensity=1.6) => [K.LAMP,intensity,0,0];
type Point = [number,number,number];

// Prismatic struts and tension stays. Both ends are specified in crane coordinates.
function strut(p:Point,q:Point,r:number,c:number[]) {
  const x = q[0]-p[0], z=q[2]-p[2], d=Math.hypot(x,z);
  const mid = p.map((v,i)=>(v+q[i])*.5);
  const end = ([x0,y,z0]:Point,side:number,top:number) => [x0-z/d*r*side,y+top*r,z0+x/d*r*side];
  const a=end(p,-1,-1), b=end(p,1,-1), e=end(p,1,1), f=end(p,-1,1);
  const A=end(q,-1,-1), B=end(q,1,-1), E=end(q,1,1), F=end(q,-1,1);
  for (const face of [[a,b,B,A],[b,e,E,B],[e,f,F,E],[f,a,A,F]]) G.poly(face,c,AB,mid);
}

export function quayCrane(x:number,z:number,ax:string,dir:number,back:number) {
  // Distance along the boom is measured from the seaward rail, positive over water.
  const pt = (u:number,y:number,v:number):Point => ax==='x' ? [x+dir*u,y,z+v] : [x+v,y,z+dir*u];
  function box(u:number,y:number,v:number,U:number,Y:number,V:number,col:number[],aux=AB) {
    const a=pt(u,y,v), b=pt(U,Y,V);
    G.box(Math.min(a[0],b[0]),y,Math.min(a[2],b[2]),Math.max(a[0],b[0]),Y,Math.max(a[2],b[2]),col,aux,true);
  }
  const main=ax==='x' && z===104;
  const enamel=[.63,.19,.04], accent=main ? ice : rose;
  const tail=-back-3, tip=26, rail=24;
  for (const u of [-back,0]) {
    for (const v of [-3,3]) {
      const [px,,pz]=pt(u,0,v);
      blockCells(px-.4,pz-.4,px+.4,pz+.4);
      box(u-.55,0,v-.58,u+.55,.85,v+.58,steel);
      box(u-.36,.85,v-.36,u+.36,12,v+.36,enamel);
      box(u-.38,.88,v-.38,u+.38,1.1,v+.38,amber,glow(1.3));
      box(u-.38,3,v-.38,u+.38,3.23,v+.38,accent,glow());
      strut(pt(u,11.8,v),pt(u,rail,v*.36),.37,enamel);
      strut(pt(u,8,v),pt(u,11,0),.16,steel);
    }
    box(u-.48,10.6,-3.45,u+.48,11.4,3.45,steel);
    box(u-.48,11.4,-3.45,u+.48,11.56,3.45,accent,glow(.65));
    box(u-.48,rail-1,-1.7,u+.48,rail,1.7,enamel);
  }
  for(const s of [-1,1]) {
    const v=s*1.12;
    box(-back,10.6,3*s-.24,0,11.26,3*s+.24,steel);
    box(tail,rail,v-.16,tip,rail+.35,v+.16,enamel);
    box(tail,rail+1.43,v-.14,tip,rail+1.69,v+.14,enamel);
    for(let i=0;i<16;i++) {
      const step=(tip-tail)/16;
      strut(pt(tail+i*step,rail+.24+1.28*(i%2),v),pt(tail+(i+1)*step,rail+.24+1.28*(1-i%2),v),.104,frame);
    }
    // A-frame pylon, backstay and two forestays.
    const head=pt(-2,rail+9,v);
    for (const u of [-5,.5]) strut(pt(u,rail+1.55,v),head,.22,enamel);
    for (const u of [tail+.4,12,tip-.6]) strut(head,pt(u,rail+1.61,v),.066,frame);
    box(-2.18,rail+9,v-.17,-1.82,rail+9.32,v+.17,rose,glow(3));
    box(1,rail+.06,v-.18,tip,rail+.19,v+.18,accent,glow(1.24));
  }
  for(const u of [tail,0,tip-.3]) box(u,rail,-1.25,u+.3,rail+.37,1.25,steel);
  box(tip-.3,rail+1.49,-1.27,tip,rail+1.82,1.27,rose,glow(2));
  // Glazed cab hung from the waterside beam, with sill, roof and individual panes.
  box(1,rail-.45,-1.5,4.7,rail,1.5,steel);
  box(1.32,rail-2.95,-1.12,4.4,rail-.45,1.12,steel);
  for(const v of [-1.14,1.14]) for(let i=0;i<3;i++)
    box(1.55+i*.92,rail-2.25,v-.04,2.29+i*.92,rail-.76,v+.04,[.27,.52,.67],glow(.072));
  for (const v of [-.9,.08]) box(4.4,rail-2.25,v,4.43,rail-.76,v+.82,[.27,.52,.67],glow(.072));
  box(1.2,rail-2.94,-1.24,4.52,rail-2.43,1.24,enamel);
  // Narrow wraparound maintenance catwalk, with stanchions and a handrail.
  box(1,rail-3,-1.62,4.9,rail-2.95,1.62,steel);
  for(const s of [-1,1]) {
    const v=s*1.52;
    for(const u of [1.1,2.92,4.78]) box(u,rail-3,v-.05,u+.09,rail-2.1,v+.05,frame);
    box(1.1,rail-2.1,v-.05,4.87,rail-2,v+.05,frame);
  }
  const [lx,ly,lz]=pt(2,rail-3,0);
  addLight(lx,ly,lz,25,[.08,1.3,2.9],'flood');
  if (main) WORLD.nodes.push({type:'crane', level:'sec', label:'CRANE 02', x:187,z,y:3});
  else {
    // Retracted spreader hangs clear of the tallest stacks on the ship.
    const at=ax==='x'?19:17;
    box(at-3,rail-.52,-1.26,at+3,rail,1.26,steel);
    for (const u of [at-2.5,at+2.5]) for(const v of [-.8,.8])
      box(u-.05,15,v-.05,u+.05,rail-.45,v+.05,frame);
    box(at-3,14.4,-1,at+3,15,1,enamel);
    for(const u of [at-3,at+2.6]) box(u,14,-1.14,u+.4,14.9,1.14,steel);
  }
}

// Flat lettering on the wall. Only the passenger pier and the Nami shop
// carry a name or number, with no freestanding sign boxes.
const letters = {
  '0':[14,17,17,17,17,17,14], '4':[2,6,10,18,31,2,2],
  A:[14,17,17,31,17,17,17], I:[14,4,4,4,4,4,14],
  M:[17,27,21,21,17,17,17], N:[17,25,25,21,19,19,17],
};
function lettering(text:'04'|'NAMI',x:number,y:number,z:number,size:number,color:number[],mat:number[]) {
  for (let i=0;i<text.length;i++) letters[text[i]].forEach((bits,row)=>{
    for(let k=0;k<5;k++) if(bits & (16>>k)) {
      let end=k+1;
      while(end<5 && (bits & (16>>end))) end++;
      const l=x+(7*i+k)*size, r=l+(end-k)*size, h=y+(6-row)*size;
      G.quad([l,h,z],[r,h,z],[r,h+size,z],[l,h+size,z],[0,0,1],color,mat);
      k=end-1;
    }
  });
}

function condenser(x:number,y:number,z:number) {
  G.box(x-1.6,y,z-.88,x+1.6,y+.94,z+.88,frame,AB);
  for (const s of [-1,1]) {
    const cx=x+.76*s;
    G.prism(cx,z,y+.94,y+1.03,1.3,1.3,1.3,1.3,10,glass,AB);
    for(let i=-2;i<=2;i++) G.box(cx-.6,y+1.03,z+i*.2,cx+.6,y+1.08,z+i*.2+.05,steel,AB);
  }
  for(let i=0;i<4;i++) G.box(x-1.27,y+.16+i*.18,z+.88,x+1.27,y+.22+i*.18,z+.92,steel,AB);
}

// A small passenger pier backs onto the customs arcade. The middle of the
// block is open to foot traffic from the ferry exit to the cargo gate.
function frontage(x:number,z:number,X:number,Z:number,h:number,tint:number[]) {
  const mx=(x+X)/2;
  solid(x,0,z,X,h,Z,steel,AB);
  blockCells(x,z,X,Z);
  G.box(x-.2,h,z-.2,X+.2,h+.32,Z+.2,frame,AB);
  G.box(x+.2,h+.32,z+.2,X-.2,h+.37,Z-.2,steel,AB);
  // Recessed ticket windows with a return around the corner.
  for(let a=x+.55;a<X-1.2;a+=1.38) {
    const door=Math.abs(a+.59-mx)<1.36;
    G.box(a,door?.17:1,Z,a+1.2,3.2,Z+.08,glass,AB);
    G.box(a+.06,door?.6:1.04,Z+.08,a+1.14,3,Z+.10,tint,glow(door ? .026 : .135));
    G.box(a,2.4,Z+.10,a+1.2,2.53,Z+.18,steel,AB);
  }
  for(let a=z+1;a<Z-1.75;a+=1.8) {
    G.box(X,1,a,X+.08,3.1,a+1.6,glass,AB);
    G.box(X+.08,1.08,a+.06,X+.12,2.75,a+1.54,tint,glow(.065));
  }
  G.box(x-.32,3.33,Z,X+.4,3.68,Z+1.35,glass,AB,true);
  G.box(x-.32,3.42,Z+1.35,X+.4,3.57,Z+1.4,tint,glow(.94));
  G.box(X,3.33,z+.3,X+.7,3.68,Z+.3,glass,AB,true);
  G.box(X+.7,3.38,z+.3,X+.74,3.57,Z+.3,tint,glow(.74));
  for (let a=x+1;a<X;a+=3) {
    G.box(a-.1,.15,Z+.03,a+.1,3.35,Z+.28,frame,AB);
    G.box(a-.2,3.2,Z+.9,a+.2,3.33,Z+1.2,[1,.59,.22],glow());
  }
  // Louvered service vents break up the fascia above the arcade.
  if (X-x>10) {
    G.box(X-4.9,4.4,Z,X-.8,5.92,Z+.08,glass,AB);
    for(let i=0;i<5;i++) G.box(X-4.9,4.52+i*.3,Z+.08,X-.8,4.6+i*.3,Z+.24,frame,AB);
  }
  if(h>8) {
    G.box(x,7.1,Z,X,7.25,Z+.52,frame,AB);
    for(let a=x+.65;a<X-1.18;a+=1.6)
      G.box(a,7.55,Z,a+1.17,h-.55,Z+.06,ice,glow(.082));
  }
  condenser(x+2.6,h+.37,z+2);
  if(X-x>13) condenser(X-3.1,h+.37,z+2);
  addLight(mx,3.2,Z+2,16,tint.map(v=>v*3.1),'sign');
  addLight(X+1,2.6,(Z+z)/2,11,tint.map(v=>v*2),'sign');
}

export function pierBlock(x:number,z:number,X:number,Z:number) {
  if (x===133 && z===166 && X===157 && Z===177) {
    frontage(134,167,155,176,7.1,rose);
    lettering('04',135.2,4.18,176.03,.29,[.88,.8,.67],AB);
    for (const x of [140,141]) G.box(x,3.7,176,x+.44,7.1,176.06,[.58,.075,.14],AB);
    return true;
  }
  if (x===133 && z===142 && X===157 && Z===166) {
    frontage(134,143,148,160,9.7,ice);
    frontage(151,144,156,158,6.25,purple);
    lettering('NAMI',135.4,4.62,160.03,.19,[.27,.85,1],glow(.65));
    return true;
  }
  if (x===157 && z===142 && X===178 && Z===161) {
    frontage(160,143,175,158,7.4,purple);
    // A row of recessed inspection windows overlooking the landing.
    for(let x=161;x<169;x+=1.75) {
      G.box(x,4.18,158,x+1.6,6.3,158.08,glass,AB);
      G.box(x+.07,4.28,158.08,x+1.53,5.86,158.1,[.65,.56,1],glow(.19));
    }
    return true;
  }
  // Raster seams along the bend used to produce a pile of unrelated props.
  if (x>=157 && z>=161 && X<=196 && Z<=195) return true;
  return false;
}

export function quayLights() {
  // Recessed guides follow the quay edge and the passenger landing.
  for (let z=36;z<=163;z+=3) {
    G.box(195.68,.17,z,195.96,.28,z+2.2,ice,glow(.71));
    if(z%12===0) addLight(195.8,1.3,z+1,9,[.025,1.05,2.15],'sign');
  }
  for(const x of [142.25,157.75]) for(let z=196;z<=212;z+=3)
    G.box(x-.12,.17,z,x+.12,.29,z+2.25,ice,glow(.82));
  for(const x of [145.3,154.7]) for(let z=195;z<=211;z+=2.5)
    G.box(x-.09,.03,z,x+.09,.07,z+1.45,rose,glow(.88));
  for (const x of [143,157]) addLight(x,1.5,202,12,[.01,2.65,5.4],'sign');
  // Narrow loading lights leave the view under the cranes open.
  for (const [i,z] of [66,104,146].entries()) {
    const color=i===1 ? ice : rose;
    G.box(178.44,6.7,z-2.95,179.16,7,z+2.95,steel,AB);
    for(const dir of [-1,1]) G.box(178.67,7,z+dir*2.7-.1,178.93,10.6,z+dir*2.7+.1,frame,AB);
    G.box(178.69,6.58,z-2.37,179.1,6.73,z+2.37,color,glow(.8));
    addLight(181,4.4,z,14,color.map(v=>v*2.7),'sign');
  }
  for(let x=118;x<=172;x+=13) {
    addLight(x,5.8,124,14,[2.8,.015,.69],'sign');
    for(let z=61;z<=115;z+=26) addLight(x,5,z,16,[.07,.83,2.9],'sign');
  }
  // Shared canopy over the two departure kiosks.
  G.box(159,5.2,7.5,167,5.54,11.9,steel,AB,true);
  G.box(159,5.28,11.9,167,5.45,12,ice,glow());
  addLight(163,4.6,11.4,17,[.08,3.65,5.6],'sign');
}
