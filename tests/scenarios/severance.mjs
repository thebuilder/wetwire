// Check combat effects in the live simulation, including state shared with Wetwire.
export default async ({ev,expect,log})=>{
  const result=await ev(()=>{
    const w=window.__wetwire;
    w.setFastEnd(true);
    const start=()=>{
      w.seed(9);
      w.startMission(w.MISSIONS.find(m=>m.id==='severance'));
    };
    const step=t=>{for(let i=0;i<30*t;i++) w.step(1/30);};
    const at=(p,x,z)=>Object.assign(p,{x,z,path:null});
    const role=name=>w.people.find(p=>p.role===name);
    const r={};
    start();
    r.roles=['heavy','hunter','operator','medic'].every(k=>role(k));
    const b=w.WORLD.cover.find(o=>o.prop);
    const {x,z}=b.prop;
    w.explode(x,z,3,150,w.agents[0],false);
    r.cover=!w.WORLD.cover.includes(b) && !b.prop.visible && !!w.walk[z*w.GW+x];
    start(); // Trigger the decoy before gunfire alerts the guard detail.
    const siren=w.WORLD.fixtures.find(f=>f.fixture==='Siren');
    siren.node.onHack();
    r.siren=w.people.some(p=>p.check?.x===75 && p.check.z===108);
    start();
    const u=w.WORLD.uplinks[0], a=w.agents[0];
    at(a,u.x+1,u.z);
    w.orderJack(u); step(3.2);
    w.MS.lockdown=true;
    step(8.1);
    r.jam=w.MS.operator.lastKnown?.[0]===u.x && w.MS.operator.lastKnown?.[1]===u.z;
    w.MS.operator.lastKnown=null;
    w.MS.operator.dead=true;
    step(8.1);
    r.after=w.MS.operator.lastKnown;
    start();
    const m=role('medic'), down=w.people.find(p=>p.fac==='corp' && !p.role);
    at(down,75,112); at(m,76,112);
    w.explode(75,112,.6,500,w.agents[0],false);
    m.alerted=true; m.lastKnown=[75,112];
    r.down=down.dead;
    step(3.5);
    r.revive=!!(down.revived && !down.dead && m.spent && down.hp<down.maxHp);
    start();
    const heavy=role('heavy'), exposed=w.agents[0];
    at(heavy,75,124); at(exposed,75,131);
    heavy.alerted=true; heavy.lastKnown=[75,131];
    w.agents.forEach(a=>a.hold=true);
    step(.25);
    r.pinned=exposed.pinnedUntil>w.time;
    start();
    const hunter=role('hunter');
    const [pair,partner,lone]=w.agents;
    at(hunter,75,115); at(pair,70,115); at(partner,69,115); at(lone,83,115);
    hunter.alerted=true; hunter.lastKnown=[70,115];
    step(.1);
    r.hunted=hunter.auto===lone;
    w.SAVE.ops={KITE:true,MOTH:true,ECHO:true};
    start();
    const [west,north,east]=w.MS.feeds, corps=()=>w.people.filter(p=>p.fac==='corp' && !p.dead);
    west.node.onHack();
    r.support=w.MS.deadline===135 && w.WORLD.cams.every(c=>c.off>0);
    w.explode(east.x,east.z,2,100,w.agents[0],false);
    step(.1);
    r.mixed=west.silent && !east.silent && east.offline && !north.offline;
    north.onBreak();
    corps().forEach(p=>p.dead=true);
    at(w.agents[0],75,82);
    step(3.3);
    // The west feed was hacked, so its eight troopers come as four.
    const sent=corps().filter(p=>p.sent);
    r.halved=w.MS.running && sent.filter(p=>p.x<40).length===4 && sent.filter(p=>p.z<40).length===8;
    // An empty core is lost in five seconds, and a held one goes dark with everyone on the wire.
    corps().forEach(p=>p.dead=true);
    const intruder=sent[0]; intruder.dead=false; intruder.stun=99; at(intruder,75,83.5); at(w.agents[0],75,130);
    w.agents.forEach(a=>{a.hold=true; a.slots=[null,null];});
    step(4); r.contested=w.MS.capture>3 && w.MS.objs[0].st==='open'; intruder.dead=true; step(2);
    w.MS.sever=91.9; w.MS.wave=6; step(.5);
    r.core=w.MS.objs[0].st==='done' && !corps().length;
    return r;
  });
  log(JSON.stringify(result));
  for (const k of ['roles','cover','siren','down','revive','pinned','hunted','support','mixed','halved','contested','core'])
    expect(result[k],k+' '+JSON.stringify(result));
  expect(result.jam && !result.after,'live operator locates the active uplink during lockdown');
};
