import { findPath, nearestOpen } from './engine';
import { U } from './core';
import { MISSIONS, SAVE } from './campaign';
import { WORLD, blockCells, openCells } from './world_head';
import { setGateCells } from './world_load';
import { spans } from './sites';
import { SCRIPTS } from './missions';
import { MS, agents, blackouts, people, militia, mkCarAt, renderObjs, setObj, setTarget, time, stats } from './setup';
import { alertNpc, explode, hurt, lure, say } from './sim';
import { column, deploy, guard, stock } from './siege';

const city={world:'city',spot:'target',max:4};
MISSIONS.splice(MISSIONS.findIndex(m=>m.id==='warrens'),0,
  {...city,id:'deadair',code:'0418',title:'Dead Air',region:'Meridian // signal station',level:'relay',weather:'rain',
    max:2,need:'varga',optional:true,reward:9500,spotLabel:'RELAY',targetMsg:'TAP THE RELAY // EXIT WEST',
    brief:'Optional. Hold the *relay* for 6s. Slip out unseen to plant a backdoor for *Okonkwo*.',
    intel:['*Service Box* controls both cameras','An alarm brings a lockdown','Exit west of the terminal'],
    threat:'Two cameras and a patrol',win:'Signal intercepted.',fail:'Relay lost.'});
MISSIONS.splice(MISSIONS.findIndex(m=>m.id==='airfield'),0,
  {...city,id:'bridge',code:'0420',title:'Bridge Out',region:'Harrow Bay // south quay',level:'bridge',weather:'storm',
    need:'warrens',reward:18000,spotLabel:'WINCH',targetMsg:'START THE WINCH // HOLD THE QUAY',
    brief:'Start the *winch*. Keep troops away until all eight containers are aboard.',
    intel:['Wetwire raises bridges for *18s*','Drop crane loads on troops crossing','A *Warden* shrugs off bullets. Use rockets, lasers or a crane load','*Supplies* on the quay refill guns and decks','Five seconds at the winch stops the ship'],
    threat:'Six assault waves and a Warden',win:'The freighter cleared the bay.',fail:'Meridian seized the winch.'});
MISSIONS.push(
  {...city,id:'archive',code:'0422',title:'Hard Copy',region:'Meridian // records vault',level:'archive',weather:'clear',
    need:'airfield',reward:22000,spotLabel:'ARCHIVE',targetMsg:'RECOVER THE CENTRE CASE // EXIT SOUTH',
    brief:'Carry the *centre case* out. Side vaults hold extra data worth *2,000 CR* each.',
    intel:['The *delivery van* opens the west door','One case per agent. Carriers move slower','The east case contains pod codes'],
    threat:'Security teams and cameras',win:'The records point to a purge at our cryobank.',fail:'Archive lost.'},
  {...city,id:'cryo',code:'0423',title:'Cold Storage',region:'Kessel // cryobank',level:'cryo',weather:'clear',
    need:'archive',reward:26000,spotLabel:'PODS',targetMsg:'POD PURGE // RESCUE AT LEAST ONE AGENT',
    brief:'Stop the purge. Reach *one or more* pods before they go dark. Get your squad out.',
    intel:['Pod codes halve the thaw time','Wetwire can delay the purge','A second rescue draws hunters to the exit'],
    threat:'Thermal hunters and a counter-hacker',win:'The survivors traced Meridian’s signal. The grid is our last target.',fail:'The last pod went dark.'});

function begin(text,x,z,marker,out='Reach the pickup pad') {
  setTarget({x,z,marker});
  MS.objs=[{id:'kill',text,st:'open'},{id:'out',text:out,st:'open'}];
}
function objective(text) {
  if (MS.objs[0].text===text) return;
  MS.objs[0].text=text;
  renderObjs();
}
function finish(success=true) {
  setObj('kill',success?'done':'fail');
  U.uPad.value=1;
}
const near=(p,x,z,r)=>!p.dead && Math.hypot(p.x-x,p.z-z)<=r;
const operator=(x,z,r=2.8)=>agents.find(a=>!a.inCar&&!a.link&&near(a,x,z,r));
function control(x,z,label,action,fx,onHack,duration='') {
  const node={dead:false,type:'control',level:MS.def.id==='bridge'?'civil':'sec',x,y:1.6,z,label,action,fx,duration,onHack};
  WORLD.nodes.push(node);
  return node;
}
function spotted(dt) {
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
// Eight containers, six waves. Each wave leans on another crossing, so raising one bridge only moves the crowd.
const CARGO=8, LOAD=12.5;
const WAVES=[
  {at:0,  name:'WEST AND EAST',teams:{0:'grunt 4',2:'grunt 4'}},
  {at:16, name:'CENTRE',teams:{0:'grunt 3',1:'trooper 6'}},
  {at:32, name:'EAST',teams:{0:'trooper 3',2:'breacher 4, trooper 4'}},
  {at:50, name:'WEST',teams:{0:'heavy 1, trooper 7',1:'breacher 4',2:'grunt 4'}},
  {at:66, name:'ALL BRIDGES',teams:{0:'trooper 6',1:'rifle 3, trooper 3',2:'breacher 5'}},
  {at:84, name:'WARDEN AT THE CENTRE',teams:{0:'trooper 6',1:'warden 1, trooper 4',2:'trooper 6, rifle 1'}},
];
SCRIPTS.bridge={
  setup(){
    begin('Start the winch',54,64,'WINCH','Board the ship');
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
    if(SAVE.ops?.dock) for(const x of [36,72]) militia(x,56,'rifle',{fac:'follower',state:'post',holdPost:true,yaw:Math.PI,postYaw:Math.PI,rim:[.2,1,.74]});
  },
  update(dt){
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
    if(MS.objs[0].st!=='open' || (!MS.running && !operator(54,64))) return;
    MS.running=true;
    // An agent at the winch contests it: the ship waits, and it takes them twice as long.
    const breached=people.some(p=>p.fac==='corp' && near(p,54,63,4)), held=breached && operator(54,64,4);
    MS.capture=breached?MS.capture+dt*(held?.5:1):Math.max(0,MS.capture-dt*2);
    if(MS.capture>=5) {finish(false); return;}
    if(!breached) MS.load+=dt;
    if(MS.wave<WAVES.length && MS.load>=WAVES[MS.wave].at) {
      const {name,teams}=WAVES[MS.wave++];
      say('WAVE '+MS.wave+'/'+WAVES.length+' // '+name,MS.wave===WAVES.length?'bad':'warn');
      for(const [i,team] of Object.entries(teams)) column(spans[+i],12,[54,63],team,{raider:true});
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


const kindOf=(gun,o:any={})=>o.role || (gun==='corprifle'?'rifle':gun==='shotgun'?'breacher':gun==='pistol'?'grunt':'trooper');
const post_=(x,z,gun,o:any={})=>guard(x,z,kindOf(gun,o),{gun,...(o.role?{}:{hp:60}),...o});
const send_=(x,z,tx,tz,gun='uzi',o:any={})=>deploy(x,z,[tx,tz],kindOf(gun,o),{gun,...(o.role?{}:{hp:60}),...o});
function openDock() {
  const door=WORLD.gates[0];
  door.open=1;
  setGateCells(door);
}
function security(cryo=false) {
  if(!SAVE.ops?.pass || cryo) control(23,79,'WEST DOOR','OPEN','SERVICE ENTRANCE',openDock);
  if(SAVE.ops?.pass && !cryo) openDock();
  if(cryo) {
    for(const x of [36,60]) post_(x,49,'corprifle',{thermal:true,hp:145,maxHp:145,holdPost:true});
  }
  const posts=[[48,64],[84,63],[39,31],[60,37],[16,20],[80,21]];
  posts.forEach(([x,z],i)=>post_(x,z,i%3===0?'corprifle':'uzi',{role:i===3?'medic':undefined,thermal:cryo,hp:cryo?95:85}));
  // The centre vault has a standing team behind its barricade.
  if(!cryo) for(const [x,gun,role] of [[46,'uzi','heavy'],[50,'corprifle']]) post_(+x,32.4,gun as string,{role,hp:100,holdPost:true});
}
function alarm(dt) {
  if(!MS.lockdown && spotted(dt)) {
    MS.lockdown=true; MS.teams=0; MS.teamAt=time;
    say('SECURITY INBOUND','bad');
    for(const x of [18,79]) send_(x,82,48,59,MS.cases?'corprifle':'uzi',MS.cases?{hp:100}:{});
  }
  // A team through a side door every 15s until the job is done, so clearing the hall room by room costs time and blood.
  if(!MS.lockdown || MS.objs[0].st!=='open' || MS.teams>=5 || time<MS.teamAt) return;
  const door=sideDoors.filter(d=>agents.every(a=>a.dead || Math.hypot(a.x-d[0],a.z-d[1])>18)), known=MS.contact || {x:48,z:59};
  if(!door.length) return;
  const [x,z]=door[MS.teams%door.length], from=nearestOpen(x,z,4) || [x,z];
  MS.teams++; MS.teamAt=time+15;
  send_(from[0],from[1],known.x,known.z,'uzi');
  send_(from[0],from[1]+1.4,known.x,known.z,MS.cases?'corprifle':'uzi',MS.cases?{hp:100}:{});
}
const sideDoors=[[7,72],[90,72],[7,46],[90,46]];
SCRIPTS.archive={
  setup(){
    begin('Take the centre case',48,25,'CASE','Carry it to the exit');
    security();
    MS.delivery=mkCarAt('van',23,96,Math.PI,{hp:270,maxHp:270,color:[.52,.46,.39]});
    MS.cases=[0,1,2].map(i=>({prop:WORLD.props['case'+i],carrier:null}));
  },
  update(dt){
    if(MS.delivery.driver==='player' && near(MS.delivery,23,79,10) && !MS.delivery.wreck) openDock();
    alarm(dt);
    for(const [i,item] of MS.cases.entries()) {
      const box=item.prop;
      if(item.carrier?.dead) {
        item.carrier=null; box.y=.2; box.visible=true;
        if(!i) {
          setTarget({x:box.x,z:box.z,marker:'CASE'});
          setObj('kill','open'); U.uPad.value=0;
          objective('Recover the dropped case');
        }
      }
      if(!item.carrier) {
        const a=agents.find(p=>!p.inCar && (!p.cargo || i===0) && near(p,box.x,box.z,2.6));
        if(!a) continue;
        if(a.cargo) {
          a.cargo.prop.y=.2;
          a.cargo.carrier=null;
        }
        a.cargo=item; item.carrier=a;
        if(i===0) finish();
        else say(i===2?'POD CODES // +2,000 CR':'EXTRA CASE // +2,000 CR','');
      }
      const a=item.carrier;
      box.x=a.x-.5*Math.sin(a.yaw); box.z=a.z-.5*Math.cos(a.yaw); box.y=1.1;
      box.visible=!a.inCar;
    }
  },
};

const sleepers=['KITE','MOTH','ECHO'];
SCRIPTS.cryo={
  setup(){
    begin('Reach a pod',48,26,'MOTH','Return to the exit');
    security(true);
    MS.purge=60;
    MS.pods=[16,48,80].map((x,i)=>({x,name:sleepers[i],progress:0,awake:false}));
    MS.rescued=[];
    MS.clock=control(48,24,'PURGE CLOCK','DELAY','MORE TIME',()=>{ MS.purge+=25; },'+25s');
    MS.operator=post_(41,30,'corprifle',{role:'operator',thermal:true,hp:130});
    MS.jam=0;
  },
  update(dt){
    if(MS.purge<=0) return;
    MS.purge-=dt;
    alarm(dt);
    counterHack(dt);
    const duration=SAVE.ops?.manifest?2:4;
    let active;
    for(const [i,p] of MS.pods.entries()) {
      if(p.awake) continue;
      p.progress=operator(p.x,26,3)?p.progress+dt:0;
      if(p.progress>0) active=p;
      if(p.progress<duration) continue;
      p.awake=true;
      WORLD.props['pod'+i].visible=false;
      openCells(p.x-1,23,p.x+1,25);
      MS.rescued.push(p.name);
      const pursuit=MS.rescued.length===2;
      say(p.name+(pursuit?' SAFE // HUNTERS AT EXIT':' // EVACUATED'),pursuit?'warn':'');
      if(MS.rescued.length===1) {
        blackouts.push({x:48,z:52,r:80,t:14});
        for (const l of WORLD.lights) if(l.kind!=='pad') l.off=14;
        for(const x of [16,80]) send_(x,86,48,44,'corprifle',{role:'hunter'});
        finish();
      } else if(pursuit) {
        // The second thaw brings a team in from the service doors to cut off the return.
        for(const x of [8,88]) send_(x,82,48,85,'corprifle',{role:'hunter'});
      }
    }
    const n=MS.rescued.length, remaining=MS.pods.filter(p=>!p.awake);
    if(MS.purge<=0 || !remaining.length) {
      for(const light of WORLD.lights) light.off=999;
      if(!n) finish(false);
      MS.purge=0;
      MS.clock.dead=true;
      MS.objs[1].text='Return to the exit';
      MS.objs[0].text='Rescued '+n+'/3';
      renderObjs();
      return;
    }
    const name=active&&!active.awake ? active.name+' · '+Math.ceil(duration-active.progress)+'s' :
      n?'Rescued '+n+'/3':'Reach a pod';
    const countdown=name+' · '+Math.ceil(MS.purge)+'s';
    if(n) {
      const text='Exit or thaw · '+Math.ceil(MS.purge)+'s';
      if(MS.objs[1].text!==text) {MS.objs[1].text=text; renderObjs();}
    }
    objective(n?'Rescued '+n+'/3':countdown);
  },
};


function counterHack(dt:number) {
  const link=WORLD.uplinks.find(u=>u.agent);
  const op=MS.operator;
  if(!link || op.dead || op.stun>0 || op.fac!=='corp' || !MS.lockdown) { MS.jam=0; return; }
  MS.jam+=dt;
  if(MS.jam<8) return;
  MS.jam=0;
  alertNpc(op,link.x,link.z,'seen');
  say('COUNTER-HACK // UPLINK LOCATED','warn');
}

MISSIONS.push({...city,id:'severance',code:'0424',title:'Severance',region:'Meridian // switching station',
  level:'switchyard',weather:'storm',need:'cryo',reward:30000,spotLabel:'CORE',targetMsg:'CUT BOTH FEEDS // REACH THE CORE',
  brief:'Shoot or hack both *power feeds*. Shut down the north core before Meridian restores power. Extract south.',
  intel:['Hacking a feed prevents its reinforcements','Trip the siren to draw guards away','Blast through low barricades'],
  threat:'Meridian response team',win:'Meridian is offline. Kessel is free.',fail:'Meridian restored power.'});

function device(name,x,y,z,bulb,action,onBreak) {
  const node=control(x,z,name.toUpperCase(),action,name==='Siren'?'DRAW GUARDS':'CUT BACKUP',()=>onBreak(true));
  node.y=y;
  const f={fixture:name,x,y,z,bulb,node,ref:node,hp:32,maxHp:32,dead:false,offline:false,silent:false,onBreak};
  WORLD.fixtures.push(f);
  return f;
}

SCRIPTS.severance={
  setup(){
    begin('Cut both feeds',17,56,'WEST FEED','Exit south');
    MS.jam=0;
    MS.shutdown=0;
    MS.feeds=[17,79].map(x=>{
      const west=x<48;
      const cut=(hacked=false)=>{
        if (feed.offline) return;
        feed.offline=true;
        feed.silent=hacked;
        feed.dead=feed.node.dead=true;
        MS.deadline ??= time+(SAVE.ops?.KITE?100:75);
        blackouts.push({x,z:57,r:28,t:999});
        for (const l of WORLD.lights) if(Math.abs(l.x-x)<18) l.off=999;
        for (const c of WORLD.cams) if(Math.abs(c.x-x)<18) c.off=999;
      };
      const feed=device(west?'West feed':'East feed',x,1.9,56,WORLD.feedBulbs[x],'TRIP',cut);
      return feed;
    });
    device('Siren',48,3,50,WORLD.sirenBulb,'SOUND',()=>lure({x:48,z:50}));
    for (const x of [17,79]) {
      post_(x,62,'uzi',{hp:100});
      post_(x+2,43,'corprifle',{hp:100});
    }
    post_(41,49,'uzi',{role:'heavy'});
    post_(56,44,'pistol',{role:'medic'});
    for (const x of [35,61]) post_(x,20.4,'corprifle',{hp:130,holdPost:true});
    post_(32,23,'corprifle',{role:'hunter'});
    MS.operator=post_(55,25,'corprifle',{role:'operator'});
    if (SAVE.ops?.ECHO) for(const c of WORLD.cams) c.off=999;
    const support=[SAVE.ops?.ECHO && 'Cameras off',SAVE.ops?.KITE && '+25s',SAVE.ops?.MOTH && 'Fast shutdown'].filter(Boolean);
    if(support.length) MS.support=support.join(' · ');
  },
  update(dt){
    if(MS.objs[0].st!=='open') return;
    if(!MS.lockdown && spotted(dt)) { MS.lockdown=true; say('LOCKDOWN // GRID ON ALERT','bad'); }
    counterHack(dt);
    if(!MS.deadline) return;
    const left=Math.ceil(MS.deadline-time);
    if(left<=0) { objective('Power restored'); finish(false); return; }
    const next=MS.feeds.find(f=>!f.offline);
    if(next) {
      if(MS.pending!==next) {
        MS.pending=next;
        setTarget({x:next.x,z:56,marker:next.fixture.toUpperCase()});
      }
      objective('Cut '+next.fixture.toLowerCase()+' · '+left+'s');
      return;
    }
    if(!MS.response) {
      MS.response=true;
      setTarget({x:48,z:22,marker:'CORE'});
      // A quiet trip also cuts that court's distress signal.
      for(const feed of MS.feeds) if(!feed.silent)
        for(const dx of [0,3]) send_(feed.x<48?8+dx:88-dx,92,48,42,dx?'uzi':'corprifle',{role:'hunter'});
    }
    const seconds=SAVE.ops?.MOTH?3:6;
    MS.shutdown=operator(48,22,3)?MS.shutdown+dt:0;
    objective(MS.shutdown?'Disconnecting · '+Math.ceil(seconds-MS.shutdown)+'s':'Reach core · '+left+'s');
    if(MS.shutdown>=seconds) {
      blackouts.push({x:48,z:50,r:110,t:999});
      // Security exits the side halls as the core goes dark. They cover
      // the return corridor, leaving both outside routes open.
      for (const x of [36,60]) send_(x,68,48,57,'corprifle',{role:'hunter'});
      objective('Meridian offline');
      finish();
    }
  },
};
