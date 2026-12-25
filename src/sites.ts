import { Geo, K } from './core';
import { AB, DARK, G, WORLD, blockCells } from './world_head';
import { addLight } from './city_fns';
import { defineLevel, LEVELS, FEATURES, FILLERS, ZONES } from './layout';

export const steel = [.17,.21,.26], ice = [.26,.82,1], amber = [1,.54,.12], red = [1,.12,.27];
export const glow = [K.LAMP,1.3,0,0];

export function camera(x,z,yaw,sweep=.75) {
  G.box(x-.08,0,z-.08,x+.08,3.8,z+.08,steel,AB);
  G.box(x-.22,3.5,z-.22,x+.22,3.8,z+.22,red,glow);
  WORLD.cams.push({x,y:3.6,z,yaw,base:yaw,sweep,ph:x,off:0,spot:0,restricted:true});
}
export function panel(x,z,color=amber,low=false) {
  const y=low?-.65:0;   // a low desk can be fired across
  G.box(x-.8,.1,z-.44,x+.8,1.8+y,z+.44,steel,AB);
  G.box(x-.68,.9+y,z+.44,x+.68,1.62+y,z+.48,DARK,AB);
  for (let i=0;i<3;i++) G.box(x-.56,1+i*.2+y,z+.49,x+.47-i*.19,1.08+i*.2+y,z+.5,color,glow);
  addLight(x,1.8+y,z+.8,5,color,'lamp');
  blockCells(x-.8,z-.44,x+.8,z+.44,low);
}
export function pad(x,z) {
  WORLD.padC=[x,z];
  G.box(x-5,.15,z-5,x+5,.22,z+5,steel,[K.PAD,0,0,0]);
  for (const i of [-5,5]) for (const j of [-5,5]) G.box(x+i-.2,.22,z+j-.2,x+i+.2,.35,z+j+.2,ice,glow);
}
export function bench(x,z) {
  const id='barricade'+WORLD.cover.length;
  const g=prop(id,x,0,z);
  WORLD.cover.push({x0:x-3,z0:z-1,x1:x+3,z1:z+1,top:1.15,prop:WORLD.props[id]});
  blockCells(x-3,z-1,x+3,z+1,true);
  for (let i=-3;i<3;i+=2) {
    g.box(i,.12,-1,i+1.94,1.15,1,steel,AB);
    g.box(i+.2,.32,1,i+1.74,.94,1.02,DARK,AB);
    g.box(i+.4,.84,1.02,i+.78,.9,1.04,amber,glow);
  }
}

// Local-space props share the world's scene lifetime. Scripts can move the actual
// cargo, shutters and bridge spans without rebuilding the static city.
export function prop(id,x,y,z) {
  const geo=new Geo();
  (WORLD.props ??= {})[id]={geo,x,y,z,visible:true};
  return geo;
}
export function supplies(x,z) {
  const crates=WORLD.crates ??= [], id='crate'+crates.length, g=prop(id,x,.16,z);
  g.box(-.8,0,-.5,.8,.86,.5,[.1,.3,.27],AB);
  for (const a of [-.62,.42]) g.box(a,.02,-.53,a+.2,.9,.53,steel,AB);
  g.box(-.86,.86,-.56,.86,.98,.56,[.14,.4,.35],AB);
  g.box(-.3,.36,.51,.3,.58,.54,ice,glow);
  g.box(-.12,.98,-.4,.12,1,.4,ice,glow); g.box(-.4,.98,-.12,.4,1,.12,ice,glow);
  crates.push({x,z,prop:WORLD.props[id]});
}
FEATURES.supplies=(f)=>{ for(const [x,z] of f.at) supplies(x,z); };
export function freight(id,x,y,z) {
  const g=prop(id,x,y,z);
  g.box(-2.6,0,-1.2,2.6,2.3,1.2,[.49,.18,.08],AB);
  for (let i=-2.5;i<2.6;i+=.5) g.box(i,0,-1.23,i+.08,2.34,1.24,steel,AB);
  g.box(-2.36,1.7,1.24,-1.2,1.92,1.26,amber,glow);
}

FEATURES.relay = () => {
  WORLD.turretSpots.length=0;
  WORLD.cams.length=0;
  WORLD.nodes=WORLD.nodes.filter(n=>n.type!=='ctower');
  panel(148,167);
  camera(141,181,.55,.95);
  camera(149,175,-2.62,1.15);
  bench(144,189);
};
defineLevel('relay',{...LEVELS.airfield,name:'Meridian signal station',civs:0,traffic:0,
  zones:LEVELS.airfield.zones.map(z=>({...z})),features:[...LEVELS.airfield.features,{type:'relay'}],
  spots:{start:[112,195],target:[148,168]},uplinks:[{x:136,z:195,label:'SERVICE BOX',r:42}]});

FILLERS.empty=()=>{};
export const site={ownFloor:true,kind:'city',fill:'empty',police:false,civs:0,traffic:0,roads:[],style:'campus'};
export const spans=[22,54,86];
// The power yard east of the quay, behind a wall with one gate in it.
export const yardWalls=[[109,46,111,68],[109,76,111,102],[157,46,159,59],[157,69,159,102],[196,46,198,102],[111,99,196,101]], SWITCH=[146,60];
ZONES.quay=()=>{
  G.box(0,0,0,108,.14,102,[.12,.13,.16],AB);
  G.box(0,.15,36,108,.17,46,[.04,.12,.18],[K.WATER,0,0,0]);
  G.box(0,.15,82,108,.17,102,[.04,.12,.18],[K.WATER,0,0,0]);
  blockCells(0,82,108,102,true);
  let edge=0;
  for (const x of spans) {
    blockCells(edge,36,x-4,46,true); edge=x+4;
    const g=prop('span'+x,x,.18,36);
    g.box(-4,-.17,0,4,.02,10,steel,AB);
    for(const s of [-1,1]) {
      g.box(3.7*s-.12,.02,0,3.7*s+.12,.04,10,amber,AB);
      for(let i=0;i<10;i+=2) g.box(3.7*s-.13,.04,i,3.7*s+.13,.09,i+.42,amber,glow);
    }
    bench(x-5,52); bench(x+5,52);
    panel(x+5,46);
  }
  blockCells(edge,36,108,46,true);
  for(const x of [10,38,70,98]) for(const z of [16,30,61]) {
    freight('stack'+x+'-'+z,x,.18,z);
    blockCells(x-3,z-1.3,x+3,z+1.3);
  }
  for(const x of [22,54,86]) {
    freight('drop'+x,x,8,48);
    for (let i=-2;i<=2;i+=4) WORLD.props['drop'+x].geo.box(i,2.3,0,i+.06,6.45,.06,DARK,AB);
  }
  for(let i=0;i<8;i++) freight('load'+i,44+i%4*7,-5,87);
  supplies(30,66); supplies(78,66);
  panel(54,63,amber,true); bench(48,60); bench(60,60);
  pad(54,75);
};
defineLevel('bridge',{...site,name:'South quay',style:'docks',seed:420,bounds:[0,0,200,102],walls:yardWalls,
  zones:[{type:'quay',rect:[0,0,108,102]},{type:'poweryard',rect:[108,0,200,102]}],spots:{start:[188,88],target:[54,64]},extract:[54,75],
  features:[{type:'ship',rect:[4,83,104,101],loading:true},...spans.map(x=>({type:'crane',x,z:65,ax:'z',dir:-1,back:9}))],
  uplinks:[{x:46,z:66,label:'QUAY CONTROL',r:52},{x:172,z:80,label:'YARD BOX',r:40}]});
