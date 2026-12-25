import { Geo, K } from './core';
import { AB, DARK, G, WORLD, blockCells } from './world_head';
import { addLight, solid, lampPost } from './city_fns';
import { defineLevel, LEVELS, FEATURES, FILLERS, ZONES } from './layout';

const steel = [.17,.21,.26], ice = [.26,.82,1], amber = [1,.54,.12], red = [1,.12,.27];
const glow = [K.LAMP,1.3,0,0];

function camera(x,z,yaw,sweep=.75) {
  G.box(x-.08,0,z-.08,x+.08,3.8,z+.08,steel,AB);
  G.box(x-.22,3.5,z-.22,x+.22,3.8,z+.22,red,glow);
  WORLD.cams.push({x,y:3.6,z,yaw,base:yaw,sweep,ph:x,off:0,spot:0,restricted:true});
}
function panel(x,z,color=amber,low=false) {
  const y=low?-.65:0;   // a low desk can be fired across
  G.box(x-.8,.1,z-.44,x+.8,1.8+y,z+.44,steel,AB);
  G.box(x-.68,.9+y,z+.44,x+.68,1.62+y,z+.48,DARK,AB);
  for (let i=0;i<3;i++) G.box(x-.56,1+i*.2+y,z+.49,x+.47-i*.19,1.08+i*.2+y,z+.5,color,glow);
  addLight(x,1.8+y,z+.8,5,color,'lamp');
  blockCells(x-.8,z-.44,x+.8,z+.44,low);
}
function pad(x,z) {
  WORLD.padC=[x,z];
  G.box(x-5,.15,z-5,x+5,.22,z+5,steel,[K.PAD,0,0,0]);
  for (const i of [-5,5]) for (const j of [-5,5]) G.box(x+i-.2,.22,z+j-.2,x+i+.2,.35,z+j+.2,ice,glow);
}
function bench(x,z) {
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
function prop(id,x,y,z) {
  const geo=new Geo();
  (WORLD.props ??= {})[id]={geo,x,y,z,visible:true};
  return geo;
}
function supplies(x,z) {
  const crates=WORLD.crates ??= [], id='crate'+crates.length, g=prop(id,x,.16,z);
  g.box(-.8,0,-.5,.8,.86,.5,[.1,.3,.27],AB);
  for (const a of [-.62,.42]) g.box(a,.02,-.53,a+.2,.9,.53,steel,AB);
  g.box(-.86,.86,-.56,.86,.98,.56,[.14,.4,.35],AB);
  g.box(-.3,.36,.51,.3,.58,.54,ice,glow);
  g.box(-.12,.98,-.4,.12,1,.4,ice,glow); g.box(-.4,.98,-.12,.4,1,.12,ice,glow);
  crates.push({x,z,prop:WORLD.props[id]});
}
function freight(id,x,y,z) {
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
const site={kind:'city',fill:'empty',police:false,civs:0,traffic:0,roads:[],style:'campus'};
export const spans=[22,54,86];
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
defineLevel('bridge',{...site,name:'South quay',style:'docks',seed:420,bounds:[0,0,108,102],
  zones:[{type:'quay',rect:[0,0,108,102]}],spots:{start:[54,71],target:[54,64]},extract:[54,75],
  features:[{type:'ship',rect:[4,83,104,101],loading:true},...spans.map(x=>({type:'crane',x,z:65,ax:'z',dir:-1,back:9}))],
  uplinks:[{x:46,z:66,label:'QUAY CONTROL',r:52}]});

const labs = [[1,1,95,3],[1,1,3,109],[93,1,95,109],[1,108,95,110],
  [3,78,18,80],[28,78,46,80],[51,78,81,80],[87,78,93,80],
  [32,48,34,72],[62,48,64,72],[3,40,17,42],[23,40,44,42],[52,40,73,42],[79,40,93,42],
  [31,9,33,33],[63,9,65,33]];
// The bank has a shared cold aisle. Two service walls break the sight line
// through the hall without separating the three pods into isolated rooms.
const bank=[...labs.slice(0,8),[3,40,17,42],[25,40,39,42],[57,40,71,42],[79,40,93,42],
  [27,52,29,69],[67,52,69,69],[36,25,38,33],[58,25,60,33]];
function coolingPlant(x,z) {
  const aluminium=[.28,.37,.45];
  for(const s of [-1,1]) {
    const a=x+s*1.6;
    G.prism(a,z,.15,3.8,2.7,2.7,2.7,2.7,12,aluminium,AB);
    G.prism(a,z,3.8,4.2,2.7,2.7,1.8,1.8,12,steel,AB);
    for(const y of [.5,2.7,3.4]) G.prism(a,z,y,y+.16,2.85,2.85,2.85,2.85,12,DARK,AB);
    G.prism(a,z,3,3.13,2.8,2.8,2.8,2.8,12,ice,glow);
    G.box(a-.18,3.9,z-.18,a+.18,4.85,z+.18,steel,AB);
  }
  G.box(x-1.8,4.6,z-.18,x+1.8,4.9,z+.18,steel,AB);
  blockCells(x-3,z-1.5,x+3,z+1.5);
  addLight(x,2,z+2,9,[.16,.52,1.6],'lamp');
}
function laboratory(cryo:boolean) {
  const c=cryo?ice:amber;
  for(let x=0;x<96;x+=4) for(let z=0;z<112;z+=4)
    G.box(x,0,z,x+3.96,.14,z+3.96,cryo?[.12,.17,.22]:[.16,.14,.15],AB);
  for(const [x,z,r,b] of cryo?bank:labs) {
    solid(x,0,z,r,2.85,b,steel,AB); blockCells(x,z,r,b);
    G.box(x,2.85,z,r,2.95,b,DARK,AB);
    G.box(x,2.92,b-.09,r,2.98,b,c,glow);
    for(let i=x+1;i<r;i+=4) G.box(i,.14,b,i+.16,2.8,b+.12,DARK,AB);
  }
  for(const x of [16,48,80]) {
    if(cryo) {
      for (const z of [11,60]) coolingPlant(x,z);
      for(const s of [-1,1]) {
        bench(x+s*7,34);
        const a=x+s*5;
        G.box(a-.28,.15,5,a+.28,.17,34,steel,AB);
        G.box(a-.04,.17,5,a+.04,.19,34,[.16,.54,.67],glow);
        for(let z=6;z<33;z+=2) G.box(a-.29,.17,z,a+.29,.21,z+.12,DARK,AB);
      }
      G.prism(x,24,.15,.19,8,8,8,8,16,[.06,.21,.27],AB);
      G.prism(x,24,.19,.2,6,6,6,6,16,steel,AB);
      for(const z of [50,70]) bench(x,z);
      continue;
    }
    for(const z of [14,34,52,68]) {
      bench(x,z);
      addLight(x,3,z,10,c,'lamp');
    }
    for(const side of [-10,10]) for(let z=16;z<=60;z+=4) {
      if(z>30&&z<48) continue;
      const a=x+side;
      solid(a-1,.14,z-1.5,a+1,2.4,z+1.5,[.08,.09,.13],AB);
      G.box(a-.95,2.4,z-1.45,a+.95,2.48,z+1.45,steel,AB);
      for(let j=0;j<7;j++) G.box(a-.74,2.48,z-1+j*.31,a+.74,2.5,z-.91+j*.31,[.06,.07,.08],AB);
      for(let j=0;j<5;j++) {
        G.box(a+1,.3+j*.38,z-1.3,a+1.04,.54+j*.38,z+1.3,steel,AB);
        G.box(a+1.04,.35+j*.38,z+.94,a+1.06,.43+j*.38,z+1.2,j===1?ice:c,glow);
      }
      blockCells(a-1,z-1.5,a+1,z+1.5);
      for(let j=0;j<5;j++) G.box(a-.8,.55+j*.36,z+1.5,a+.8,.66+j*.36,z+1.55,j===3?c:steel,j===3?glow:AB);
    }
  }
  WORLD.gates.push({x0:18,x1:28,z:79,open:0});
  camera(44,76,.24); camera(74,49,.16);
  if(!cryo) panel(48,23,c);
  if(cryo) {
    for(const [i,x] of [16,48,80].entries()) {
      const g=prop('pod'+i,x,.2,24);
      g.prism(0,0,0,.52,3.1,3.1,2.65,2.65,10,steel,AB);
      g.prism(0,0,.52,3.65,2.21,2.21,2.21,2.21,10,[.05,.27,.39],AB);
      g.prism(0,0,3.65,4.15,2.85,2.85,2.3,2.3,10,steel,AB);
      for(const s of [-1,1]) {
        g.box(s*1.14-.13,.45,-.18,s*1.14+.13,3.8,.18,steel,AB);
        g.box(s*.84-.05,.45,.82,s*.84+.05,3.8,.93,ice,glow);
        g.box(s*.18-.13,.66,.85,s*.18+.13,1.68,1.09,DARK,AB);
      }
      g.box(-.38,1.68,.74,.38,2.68,1.16,DARK,AB);
      g.prism(0,.92,2.68,3.22,.55,.55,.49,.5,8,steel,AB);
      g.prism(0,0,3.46,3.58,2.34,2.34,2.34,2.34,10,ice,glow);
      blockCells(x-1,23,x+1,25);
      addLight(x,2,26,8,ice,'lamp');
    }
  } else {
    for(const [i,x] of [48,16,80].entries()) {
      const g=prop('case'+i,x,.2,25);
      g.box(-.54,0,-.34,.54,.62,.34,DARK,AB);
      g.box(-.56,.36,-.36,.56,.47,.36,amber,glow);
      g.box(-.2,.62,-.06,.2,.77,.06,steel,AB);
    }
  }
  // A refrigerated intake hall and an amber-striped loading dock have different
  // sight lines, even though both installations use Meridian's rack modules.
  if(cryo) {
    for(const x of [30,66]) {
      for(const z of [88,99]) {
        G.prism(x,z,.15,3.8,4,4,4,4,12,steel,AB);
        G.prism(x,z,3.8,4.2,4,4,3.4,3.4,12,DARK,AB);
        G.prism(x,z,3.05,3.2,4.07,4.07,4.07,4.07,12,ice,glow);
        blockCells(x-2,z-2,x+2,z+2);
        addLight(x+3,2,z,8,ice,'lamp');
      }
      G.box(x-.28,3.6,88,x+.28,3.9,99,steel,AB);
    }
    for(const x of [40,56]) for(let z=82;z<107;z+=3)
      G.box(x,.15,z,x+.14,.18,z+1,ice,glow);
  } else {
    for(const x of [19,27]) G.box(x,.15,80,x+.16,.17,107,amber,AB);
    for(const x of [12,74,84]) for(const z of [89,101]) {
      freight('rack'+x+'-'+z,x,.17,z);
      blockCells(x-3,z-1.3,x+3,z+1.3);
    }
    for(let x=34;x<=64;x+=3) G.box(x,.15,83,x+1,.18,83.5,amber,AB);
    addLight(23,3,87,15,amber,'lamp');
  }
  for(const x of [23,48,84]) {
    const color=x===23?red:c;
    for(const s of [-1,1]) {
      const p=x+s*(x===23?5:3);
      G.box(p-.16,.16,80,p+.16,2.7,80.14,color,glow);
    }
    addLight(x,2.5,81,8,color,'lamp');
  }
  pad(48,99);
}
for (const id of ['archive','cryo']) {
  ZONES[id]=()=>laboratory(id==='cryo');
  defineLevel(id,{...site,name:id==='cryo'?'Kessel cryobank':'Meridian vault',seed:id==='cryo'?423:422,bounds:[0,0,96,112],
    zones:[{type:id,rect:[0,0,96,112]}],walls:id==='cryo'?bank:labs,extract:[48,99],
    spots:{start:[48,98],target:[48,25]},uplinks:[{x:39,z:85,label:'RECEPTION',r:54},{x:41,z:45,label:'LAB BUS',r:42}]});
}

// Meridian switching station. The two transformer courts feed the north bus.
const stationWalls=[[1,1,95,3],[1,1,3,111],[93,1,95,111],[1,109,95,111],
  [4,36,23,39],[73,36,92,39],[30,42,33,65],[63,42,66,65],
  [18,76,37,79],[59,76,78,79],[36,29,44,32],[52,29,60,32]];
ZONES.switchyard=()=>{
  G.box(0,0,0,96,.14,112,[.095,.12,.17],AB);
  for(let x=4;x<94;x+=4) G.box(x,.143,3,x+.06,.15,109,steel,AB);
  for(const [x,z,r,b] of stationWalls) {
    solid(x,0,z,r,2.4,b,steel,AB);
    blockCells(x,z,r,b);
    G.box(x,2.41,z,r,2.54,b,DARK,AB);
    G.box(x,2.55,z,r,2.58,z+.16,amber,glow);
  }
  for(const x of [17,79]) {
    const color=x<48?amber:ice;
    const s=x<48?1:-1;
    // Ceramic insulators, stacked windings and two surface conduits.
    for(const z of [22,49]) {
      for(const a of [-3,3]) {
        const cx=x+a;
        G.prism(cx,z,.15,4,3.8,3.8,3.8,3.8,12,DARK,AB);
        for(let i=0;i<7;i++) G.prism(cx,z,.6+i*.5,.83+i*.5,4.2,4.2,4.2,4.2,12,[.47,.245,.14],AB);
        G.prism(cx,z,3.96,5,1.6,1.6,1.1,1.1,10,steel,AB);
        blockCells(cx-2,z-2,cx+2,z+2);
      }
    }
    for(const dx of [-.6,.6]) {
      const a=x+s*9+dx;
      G.box(a,.15,15,a+.28,.19,57,color,AB);
      G.box(Math.min(a,48),.15,15+dx,Math.max(a,48),.2,15+dx+.28,color,AB);
      G.box(Math.min(x,a),.15,57+dx,Math.max(x,a),.2,57+dx+.28,color,AB);
    }
    G.box(x-1.6,.15,55,x+1.6,2.3,57,steel,AB);
    blockCells(x-1,55,x+1,57,true);
    const bulb=G.bulb(x-1.3,1.6,54.95,x+1.3,2.12,57.05,color,glow);
    addLight(x,2,58,11,color,'lamp');
    WORLD.feedBulbs ??= {};
    WORLD.feedBulbs[x]=bulb;
    camera(x+6*s,66,0);
    lampPost(x-6*s,70,color);
    bench(x,72);
    bench(x+6*s,44);
    bench(x+19*s,22);
  }
  for(const x of [40,56]) {
    lampPost(x,82);
    lampPost(x,34,ice);
    bench(x,61);
  }
  // Emergency siren and inverter core.
  G.box(47.7,.1,49.7,48.3,3,50.3,steel,AB);
  WORLD.sirenBulb=G.bulb(47.5,2.7,49.5,48.5,3.4,50.5,red,glow);
  G.prism(48,13,.1,5,8,8,6,6,12,steel,AB);
  for(const y of [1,2.5,4]) G.prism(48,13,y,y+.28,8,8,7.8,7.8,12,ice,glow);
  blockCells(44,9,52,17);
  panel(48,20,ice);
  panel(48,85,amber);
  pad(48,99);
};
defineLevel('switchyard',{...site,name:'Meridian grid',seed:424,bounds:[0,0,96,112],
  zones:[{type:'switchyard',rect:[0,0,96,112]}],walls:stationWalls,extract:[48,99],
  spots:{start:[48,98],target:[48,22]},uplinks:[{x:48,z:85,label:'SWITCHYARD',r:48}]});
