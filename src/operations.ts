import { findPath, nearestOpen, sfx } from './engine';
import { U } from './core';
import { MISSIONS, SAVE } from './campaign';
import { WORLD, blockCells, openCells } from './world_head';
import { setGateCells } from './world_load';
import { SWITCH, spans } from './sites';
import { SCRIPTS } from './missions';
import { MS, agents, blackouts, people, militia, mkCarAt, renderObjs, setObj, setTarget, time, stats } from './setup';
import { alertNpc, explode, hurt, lure, say } from './sim';
import { column, deploy, guard, staff, stock } from './siege';

const city={world:'city',spot:'target',max:4};
MISSIONS.splice(MISSIONS.findIndex(m=>m.id==='warrens'),0,
  {...city,id:'deadair',code:'0418',title:'Dead Air',region:'Meridian // signal station',level:'relay',weather:'rain',
    max:2,need:'varga',optional:true,reward:9500,spotLabel:'RELAY',targetMsg:'TAP THE RELAY // EXIT WEST',
    brief:'Optional. Hold the *relay* for 6s. Slip out unseen to plant a backdoor for *Okonkwo*.',
    intel:['*Service Box* controls both cameras','An alarm brings a lockdown','Exit west of the terminal'],
    threat:'Two cameras and a patrol',win:'Signal intercepted.',fail:'Relay lost.'});
MISSIONS.splice(MISSIONS.findIndex(m=>m.id==='airfield'),0,
  {...city,id:'bridge',code:'0420',title:'Bridge Out',region:'Harrow Bay // south quay',level:'bridge',weather:'storm',
    need:'warrens',reward:18000,spotLabel:'WINCH',targetMsg:'RESTORE POWER // THEN HOLD THE QUAY',
    brief:'Restore *power* in the substation yard. Start the *winch* on the quay and keep troops away until all eight containers are aboard.',
    intel:['Wetwire raises bridges for *18s*','Drop crane loads on troops crossing','A *Warden* shrugs off bullets. Use rockets, lasers or a crane load','Late teams come through the *yard gate* behind you','*Supplies* refill guns and decks','Five seconds at the winch stops the ship'],
    threat:'Yard guards, six assault waves and a Warden',win:'The freighter cleared the bay.',fail:'Meridian seized the winch.'});
MISSIONS.push(
  {...city,id:'archive',code:'0422',title:'Hard Copy',region:'Meridian // records vault',level:'archive',weather:'clear',
    need:'airfield',reward:22000,spotLabel:'ARCHIVE',targetMsg:'RECOVER THE CENTRE CASE // EXIT SOUTH',
    brief:'Carry the *centre case* out through the stacks. Side vaults hold extra data worth *2,000 CR* each.',
    intel:['The stacks run on *rails*. Close an aisle on whoever is in it','Lifting the centre case trips the vault. Teams arrive in *28s*','The *delivery van* opens the west door','The east case contains pod codes'],
    threat:'Vault guards, then four response teams',win:'The records point to a purge at our cryobank.',fail:'Archive lost.'},
  {...city,id:'cryo',code:'0423',title:'Cold Storage',region:'Kessel // cryobank',level:'cryo',weather:'clear',
    need:'archive',reward:26000,spotLabel:'PODS',targetMsg:'POD PURGE // RESCUE AT LEAST ONE AGENT',
    brief:'Reach *one or more* pods before they go dark. Every ward is further from the exit.',
    intel:['The purge takes the nearest pod first','Thawed operatives *fight beside you*. They must reach the pad alive','Every thaw brings a larger team','Wetwire can delay the purge'],
    threat:'Thermal hunters, a counter-hacker and a Warden',win:'The survivors traced Meridian’s signal. The grid is our last target.',fail:'The last pod went dark.'},
  {...city,id:'severance',code:'0424',title:'Severance',region:'Meridian // switching station',level:'switchyard',weather:'storm',
    need:'cryo',reward:30000,spotLabel:'CORE',targetMsg:'CUT THREE FEEDS // SEVER THE CORE',
    brief:'Shoot or hack the three *power feeds*. Start the shutdown at the *core* and hold it until Meridian goes dark.',
    intel:['The first cut starts the clock','A *hacked* feed halves the teams from that side','Rewrite the sentries inside the ring before the assault','*Wardens* shrug off bullets'],
    threat:'Everything Meridian has left',win:'Every wired soldier in the bay dropped where they stood. Nobody owns Harrow Bay tonight.',fail:'Meridian restored power.'});

export function begin(text,x,z,marker,out='Reach the pickup pad') {
  setTarget({x,z,marker});
  MS.objs=[{id:'kill',text,st:'open'},{id:'out',text:out,st:'open'}];
}
export function objective(text) {
  if (MS.objs[0].text===text) return;
  MS.objs[0].text=text;
  renderObjs();
}
export function finish(success=true) {
  setObj('kill',success?'done':'fail');
  U.uPad.value=1;
}
export const near=(p,x,z,r)=>!p.dead && Math.hypot(p.x-x,p.z-z)<=r;
export const operator=(x,z,r=2.8)=>agents.find(a=>!a.inCar&&!a.link&&near(a,x,z,r));
export function control(x,z,label,action,fx,onHack,duration='') {
  const node={dead:false,type:'control',level:MS.def.id==='bridge'?'civil':'sec',x,y:1.6,z,label,action,fx,duration,onHack};
  WORLD.nodes.push(node);
  return node;
}
export function spotted(dt) {
  for (const c of WORLD.cams) {
    c.exposure=c.spot?(c.exposure||0)+dt:0;
    if(c.exposure>.8) return true;
  }
  // Whoever saw the squad needs a moment to call it in, as at the compound. A team sent by the script saw nothing yet.
  MS.spotT=people.some(p=>p.fac==='corp' && p.alerted && !p.sent && !p.dead)?(MS.spotT||0)+dt:0;
  return MS.spotT>2.2;
}
SCRIPTS.deadair={
  setup(){
    begin('Tap the relay',148,168,'RELAY','Exit west');
    MS.splice=0;
    for (const n of WORLD.nodes) if(n.type==='cam') n.level='civil';
    guard(144,153,'trooper',{state:'patrol',wp:[[144,153],[144,159],[142,153],[115,150]],wi:1});
    guard(102,150,'breacher',{yaw:Math.PI,postYaw:Math.PI});
  },
  update(dt){
    if (!MS.lockdown && (spotted(dt)||stats.loud>0)) {
      MS.lockdown=true;
      say('LOCKDOWN // BACKDOOR LOST','bad');
      deploy(157,181,[148,168],'trooper');
      deploy(132,150,[145,166],'breacher');
      deploy(65,150,[40,164],'trooper');
    }
    if (MS.objs[0].st!=='open') return;
    MS.splice=operator(148,168)?MS.splice+dt:0;
    objective(MS.splice?'Tapping · '+Math.max(0,Math.ceil(6-MS.splice))+'s':'Tap the relay');
    if(MS.splice>=6) finish();
  },
};

function lift(x,up) {
  if(up) {
    for(const p of people) if (!p.dead && Math.abs(p.x-x)<4 && p.z>=36 && p.z<46) {
      p.z=p.z<41?35.5:46.5;
      p.stun=.6;
    }
    blockCells(x-4,36,x+4,46,true);
  }
  else openCells(x-4,36,x+4,46);
  // Recalculate approaches after changing the nav grid.
  for(const p of people) if (p.path?.length) {
    if(p.raider) { p.path=null; alertNpc(p,54,63,'called'); }
    else if(up) { const dest=p.path.at(-1); p.path=findPath(p.x,p.z,dest.x,dest.z); }
  }
}
// Eight containers, six waves. Each wave leans on another crossing, so raising one bridge only moves the crowd,
// and the yard gate the squad came through is no crossing at all.
const CARGO=8, LOAD=12.5;
const WAVES=[
  {at:0,  name:'WEST AND EAST',teams:{0:'grunt 4',2:'grunt 4'}},
  {at:16, name:'CENTRE',teams:{0:'grunt 3',1:'trooper 6'}},
  {at:32, name:'EAST',teams:{0:'trooper 3',2:'breacher 4, trooper 4'}},
  {at:50, name:'WEST AND THE YARD',teams:{0:'heavy 1, trooper 7',1:'breacher 4',yard:'trooper 5'}},
  {at:66, name:'ALL BRIDGES',teams:{0:'trooper 6',1:'rifle 3, trooper 3',2:'breacher 5'}},
  {at:84, name:'WARDEN AT THE CENTRE',teams:{0:'trooper 6',1:'warden 1, trooper 4',2:'trooper 3',yard:'trooper 4, rifle 1'}},
];
function power() {
  if(MS.power) return;
  MS.power=true;
  for(const l of WORLD.lights) if(l.x<108) l.off=0;
  openCells(109,68,111,76);
  setTarget({x:54,z:64,marker:'WINCH'});
  say('POWER ON // TEAM AT THE YARD GATE','bad'); sfx('zap',SWITCH[0],SWITCH[1],.9,.6);
  column(98,72,[118,72],'trooper 4, breacher 1');
}
SCRIPTS.bridge={
  setup(){
    begin('Restore power',SWITCH[0],SWITCH[1]+1.6,'SWITCH','Board the ship');
    // Dead cranes and a dark quay until the yard feeds them.
    for(const l of WORLD.lights) if(l.x<108) l.off=1e9;
    control(SWITCH[0],SWITCH[1]+.5,'MAIN SWITCH','POWER ON','LIGHTS THE QUAY',()=>power());
    guard(176,70,'trooper'); guard(166,70,'rifle'); guard(180,60,'trooper',{state:'patrol',wp:[[180,60],[164,60],[176,82]],wi:1});
    guard(150,64,'heavy'); guard(140,64,'trooper'); guard(134,72,'breacher'); guard(144,78,'trooper',{state:'patrol',wp:[[144,78],[126,68],[152,84]],wi:1}); guard(118,72,'rifle');
    MS.load=0; MS.wave=0; MS.capture=0;
    MS.lanes=spans.map((x,i)=>{
      const lane={x,raised:0,dropped:false};
      const name=['WEST','CENTRE','EAST'][i];
      control(x+5,46,name+' BRIDGE','RAISE','BLOCK CROSSING',()=>{
        lane.raised=18; lift(x,true);
      },'18s');
      control(x,48,name+' CRANE','DROP','CRUSH AT LANDING',()=>{lane.dropped=true;});
      return lane;
    });
    stock();
    staff(12,[[30,54],[70,54],[90,62],[38,72],[98,54],[128,66],[152,76],[170,76],[186,72]],[[.6,.3,.04],[.5,.45,.04],[.2,.2,.22],[.12,.2,.3]]);
    if(SAVE.ops?.dock) for(const x of [36,72]) militia(x,56,'rifle',{fac:'follower',state:'post',holdPost:true,yaw:Math.PI,postYaw:Math.PI,rim:[.2,1,.74]});
  },
  update(dt){
    const gate=WORLD.props.yardgate;
    if(MS.power && gate.z<76) gate.z=Math.min(76,gate.z+dt*4);
    for(const lane of MS.lanes) {
      const x=lane.x, deck=WORLD.props['span'+x], box=WORLD.props['drop'+x];
      if(lane.raised>0 && (lane.raised-=dt)<=0) lift(x,false);
      deck.pitch=Math.max(-1.12,Math.min(0,(deck.pitch||0)+(lane.raised>0?-dt:dt)*2));
      if(lane.dropped && box.visible && (box.y-=dt*12)<=.15) {
        box.visible=false;
        explode(x,48,7,180,agents[0],true);
        for(const p of people) if(!p.dead && p.fac==='corp' && near(p,x,48,3.6)) hurt(p,999,agents[0]);
      }
    }
    if(!MS.power) {
      MS.splice=operator(SWITCH[0],SWITCH[1]+1.6)?(MS.splice||0)+dt:0;
      objective(MS.splice?'Powering up · '+Math.ceil(6-MS.splice)+'s':'Restore power');
      if(MS.splice && !MS.yardTeam) { MS.yardTeam=true; say('TEAM IN THE YARD','bad'); column(122,86,[146,64],'trooper 4'); }
      if(MS.splice>=6) power();
      return;
    }
    if(MS.objs[0].st!=='open') return;
    if(!MS.running && !operator(54,64)) { objective('Start the winch'); return; }
    MS.running=true;
    // An agent at the winch contests it: the ship waits, and it takes them twice as long.
    const breached=people.some(p=>p.fac==='corp' && near(p,54,63,4)), held=breached && operator(54,64,4);
    MS.capture=breached?MS.capture+dt*(held?.5:1):Math.max(0,MS.capture-dt*2);
    if(MS.capture>=5) {finish(false); return;}
    if(!breached) MS.load+=dt;
    if(MS.wave<WAVES.length && MS.load>=WAVES[MS.wave].at) {
      const {name,teams}=WAVES[MS.wave++];
      say('WAVE '+MS.wave+'/'+WAVES.length+' // '+name,MS.wave===WAVES.length?'bad':'warn');
      for(const [i,team] of Object.entries(teams)) column(i==='yard'?130:spans[+i],i==='yard'?80:12,[54,63],team,{raider:[54,63]});
    }
    const loaded=Math.floor(MS.load/LOAD);
    for(let i=0;i<CARGO;i++) {
      const cargo=WORLD.props['load'+i], progress=MS.load/LOAD-i;
      cargo.visible=progress>.78;
      cargo.y=4.7+(i>3?2.36:0)+Math.max(0,1-progress)*38;
    }
    objective(breached?'Clear winch · '+Math.ceil((5-MS.capture)*(held?2:1))+'s':'Defend winch · '+loaded+'/'+CARGO);
    if(loaded>=CARGO) finish();
  },
};

