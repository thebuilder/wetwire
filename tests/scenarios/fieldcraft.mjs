// Exercise the real order, weapon and Wetwire paths. Freeze only the render loop's clock.
export default async ({page,ev,expect,shot,log})=>{
  await ev(()=>{
    const w=window.__wetwire;
    w.SAVE.tipsOn=false;
    w.SAVE.agents.forEach(a=>a.deploy=true);
    window.testField={
      start(){
        w.seed(9); w.startMission(w.MISSIONS[0]); w.setPause(true); w.hudTick();
      },
      ticks(n){ for(let i=0;i<n;i++) w.step(1/30); },
      point(o,y){
        const p=[]; w.toScreen(o.x,y,o.z,p);
        return p.slice(0,2);
      }
    };
    window.testField.start();
  });
  const point=await ev(()=>{
    const w=window.__wetwire;
    w.camT.set(107,0,166); w.renderFrame();
    return window.testField.point(w.WORLD.fixtures.find(f=>f.x===107 && f.z===166),6.1);
  });
  await page.keyboard.press('v');
  expect(await ev(()=>window.__wetwire.agents.every(a=>a.hold)),'hold applies to the current selection');
  await page.mouse.move(...point);
  await page.waitForTimeout(300);
  await shot('light');
  await page.mouse.click(...point,{button:'right'});
  const lamp=await ev(()=>{
    const w=window.__wetwire, f=w.WORLD.fixtures.find(f=>f.x===107 && f.z===166);
    const aimed=w.agents[0].ftarget===f;
    window.testField.ticks(150);
    return {aimed,dead:f.dead,dark:f.ref.off>100,shots:w.stats.shots,at:w.agents.map(a=>[a.x,a.z])};
  });
  expect(lamp.aimed && lamp.dead && lamp.dark,'explicit fire still shoots out a lamp '+JSON.stringify(lamp));
  await page.click('#ws1');
  expect(await ev(()=>window.__wetwire.agents.every(a=>!a.hold)),'active weapon restores return fire');
  const cover=await ev(()=>{
    const w=window.__wetwire, {start,ticks}=window.testField;
    function attack(flank) {
      start();
      const a=w.agents[0], guard=w.people.find(p=>p.kind==='militia');
      Object.assign(a,{x:104.5,z:153.6,hold:true,lit:true});
      for (const p of w.people) if (p.fac==='corp') p.stun=12;
      ticks(12);
      Object.assign(guard,{x:flank?108.5:104.5,z:flank?153.6:149.6,stun:0,alerted:true,react:1,auto:a,cd:0});
      const before=a.hp;
      for(let i=0;i<36 && a.hp===before;i++) {
        w.seed(18); a.lit=true; ticks(1);
      }
      const result={duck:a.crouch,loss:before-a.hp};
      w.camT.set(105,0,154); w.renderFrame();
      return result;
    }
    return [attack(true),attack(false)];
  });
  log('cover',JSON.stringify(cover));
  expect(cover[1].duck>.8 && cover[1].loss>0 && cover[1].loss<cover[0].loss*.5,'cover protects only from the front '+JSON.stringify(cover));
  await shot('cover');

  const defenders=await ev(()=>{
    const w=window.__wetwire,{start,ticks}=window.testField;
    start();
    // Two guards caught in the open on the gate side of the guardhouse.
    const [p,q]=w.people.filter(o=>o.kind==='militia');
    for (const o of w.people) if (o.fac==='corp') o.stun=12;
    for (const a of w.agents) a.hold=true;
    const a=w.agents[0];
    Object.assign(a,{x:104.5,z:140});
    for (const g of [p,q]) Object.assign(g,{x:104.5,z:g===p?130:131,stun:0,alerted:true,
      lastKnown:[a.x,a.z],cd:0,react:0});
    ticks(4);
    const running=p.z>130 && q.z>131 && [p,q].every(g=>g.walk>1 && !g.kickT);
    ticks(44);
    const defending=[p,q].map(g=>({x:g.x,z:g.z,duck:g.crouch,fired:!!g.kickT}));
    w.camT.set(104,0,135); w.renderFrame();
    return {running,defending};
  });
  const [left,right]=defenders.defending;
  expect(defenders.running && Math.abs(left.x-right.x)>1.3 &&
    defenders.defending.every(g=>g.z>133 && g.z<134 && g.duck>.9 && g.fired),
    'militia dash to separate positions and return fire from cover '+JSON.stringify(defenders));
  await shot('defenders');

  const flank=await ev(()=>{
    const w=window.__wetwire,{ticks}=window.testField;
    const [p,q]=w.people.filter(o=>o.kind==='militia');
    const a=w.agents[0];
    const hit=()=>{
      const hp=p.hp;
      Object.assign(a,{ftarget:p,hold:false,cd:0});
      for(let i=0;i<30 && p.hp===hp;i++) {w.seed(18);ticks(1);}
      a.hold=true;
      return hp-p.hp;
    };
    const front=hit();
    // Cross to the open end of the same barrier, clear of the second guard.
    Object.assign(a,{x:p.x+(p.x<q.x?-4:4),z:p.z});
    ticks(12);
    return {front,side:hit(),duck:p.crouch};
  });
  log('militia cover',JSON.stringify(flank));
  expect(flank.front>0 && flank.front<flank.side*.5 && flank.duck<.1,
    'an exposed flank bypasses militia cover '+JSON.stringify(flank));
  const crossfire=await ev(()=>{
    const w=window.__wetwire,{start,ticks}=window.testField;
    function gate() {
      start();
      for (const o of w.people) if (o.fac==='corp') o.stun=12;
      for (const a of w.agents) a.hold=true;
      // Opposite sandbags. The shotgun guard has to come through the gate.
      const [p,q]=w.people.filter(o=>o.kind==='militia');
      const a=w.agents[0];
      Object.assign(a,{x:104.5,z:153.55});
      for (const g of [p,q]) Object.assign(g,{x:g===p?104.5:105.5,z:145.45,
        stun:0,alerted:true,lastKnown:[a.x,a.z],cd:0,react:0});
      return {p,q,a};
    }
    const {p,q,a}=gate();
    ticks(36);
    const covering=q.flank?.support===p && !q.kickT && p.crouch>.9 && p.mag<=w.WEAPONS.pistol.mag-2;
    const throughGate=q.x>108 && q.z>148 && q.z<151;
    ticks(44);
    const sideShot=!q.flank && q.kickT>2 && q.x>a.x+4 && Math.abs(q.z-a.z)<1 &&
      a.crouch>.9 && p.kickT>2 && p.x===104.5 && p.z===145.45;

    const other=gate();
    other.p.cd=.5;
    ticks(6);
    const waiting=!other.q.flank;
    ticks(17);
    const started=!!other.q.flank;
    other.p.stun=4;
    ticks(1);
    return {covering,throughGate,sideShot,waiting,started,cancelled:!other.q.flank};
  });
  expect(Object.values(crossfire).every(Boolean),
    'one guard covers a flanking partner until interrupted '+JSON.stringify(crossfire));

  const fire=await ev(()=>{
    const w=window.__wetwire,{start,ticks}=window.testField;
    start();
    const p=w.people.find(p=>p.kind==='militia' && !p.tower);
    Object.assign(p,{x:w.agents[0].x+3,z:w.agents[0].z,alerted:true,stun:8,hp:1});
    for(const a of w.agents) a.hold=true;
    ticks(36);
    const quiet=!p.dead && w.stats.shots===0;
    for(const a of w.agents) a.hold=false;
    for(let i=0;i<60 && !p.dead;i++) ticks(1);
    ticks(4);
    const falling=p.deadT>0 && p.deadT<1;
    ticks(30);
    return {quiet,falling,down:p.deadT===1,shots:w.stats.shots};
  });
  expect(fire.quiet && fire.shots && fire.falling && fire.down,'hold fire, retaliation and collapse '+JSON.stringify(fire));
  await ev(()=>{
    const w=window.__wetwire, {start,ticks}=window.testField;
    start();
    w.orderJack(w.WORLD.uplinks[0]); ticks(198);
    const n=w.hackables().find(n=>n.label==='GATE CCTV');
    w.camT.set(106,0,146);
    w.hudTick();
  });
  const click=q=>page.click(q,{timeout:5000});
  const gate='[data-name="GATE CCTV"]';
  await page.keyboard.press('h');
  await click(gate);
  expect(await page.innerText('#wireExecute')==='HIJACK','scouting is the default camera action');
  await click('#wireExecute');
  const feed=await ev(()=>{
    const w=window.__wetwire,{ticks}=window.testField;
    const n=w.hackables().find(n=>n.label==='GATE CCTV');
    ticks(45);
    let count=0;
    for(let i=0;i<180;i++) {
      ticks(1); count=w.people.filter(p=>p.tagUntil>w.time).length;
      if (count) break;
    }
    w.renderFrame();
    return {count,seconds:n.ref.hijackedUntil-w.time,spent:w.stats.hacks};
  });
  expect(feed.count && feed.seconds>30 && feed.spent===1,'linked camera scouts beyond the squad '+JSON.stringify(feed));
  await click(gate);
  await click('#wireMore');
  await click('[data-program=signal]');
  expect(await page.innerText('#wireExecute')==='LURE GUARD','lure available while scouting');
  await shot('lure');
  await click('#wireExecute');
  await page.keyboard.press('h');
  await page.waitForTimeout(650);
  await shot('scout');
  const lure=await ev(()=>{
    const w=window.__wetwire, {ticks}=window.testField;
    const n=w.hackables().find(n=>n.label==='GATE CCTV');
    ticks(42);
    const guard=w.people.find(p=>p.check);
    if (!guard) return {};
    const gap=()=>Math.hypot(n.x-guard.x,n.z-guard.z);
    const before=gap(); ticks(99);
    const near=gap(), alarm=w.MS.alarm;
    ticks(480);
    return {before,near,alarm,back:!guard.check && gap()>before-1};
  });
  expect(lure.near<lure.before-3 && !lure.alarm && lure.back,'guard checks the sound and returns '+JSON.stringify(lure));
  const unavailable=await ev(()=>{
    const w=window.__wetwire, {ticks}=window.testField;
    const n=w.hackables().find(n=>n.label==='GATE CCTV');
    for (const p of w.people) if (p.fac==='corp') p.stun=8;
    const spent=w.stats.hacks;
    w.startHack(n,'signal'); ticks(45);
    return !w.hackJob && spent===w.stats.hacks;
  });
  expect(unavailable,'no charge spent if there is no guard to lure');
  const targets=await ev(()=>{
    const w=window.__wetwire, {start,ticks,point}=window.testField;
    return ['Camera','Generator','Searchlight'].map(name=>{
      start();
      const f=w.WORLD.fixtures.find(f=>f.fixture===name);
      w.people.filter(p=>p.fac==='corp').forEach(p=>p.stun=20);
      w.agents.forEach((a,i)=>Object.assign(a,{x:f.x+(name==='Generator'?7:0),z:f.z+(name==='Generator'?0:7)+i*.75,hold:true}));
      w.camT.set(f.x,0,f.z); w.renderFrame();
      w.cmdAttack(...point(f,f.y));
      const aimed=w.agents[0].ftarget===f;
      ticks(120);
      return {name,aimed,dead:f.dead,offline:!w.hackables().includes(f.node),
        blackout:name!=='Generator' || (w.MS.powerLost && w.WORLD.lights.every(l=>l.off>100) && !w.hackables().some(n=>n.type==="cam" || n.type==="search"))};
    });
  });
  expect(targets.every(f=>f.aimed && f.dead && f.offline && f.blackout),'fixtures are destructible '+JSON.stringify(targets));
  const recovery=await ev(()=>{
    const w=window.__wetwire,{start,ticks}=window.testField;
    start();
    // Isolate the blackout from relay placement and keep the clock deterministic.
    const u=w.WORLD.uplinks[0];
    u.r=300; w.orderJack(u); ticks(198);
    w.startHack(w.hackables().find(n=>n.type==='gen')); ticks(105); w.renderFrame();
    const f=w.WORLD.fixtures.find(f=>f.x===107 && f.z===166);
    const dark=f.dim && w.stats.hacks===1;
    w.explode(f.x,f.z,4,50,w.agents[0],true);
    ticks(1100); w.renderFrame();
    return {dark,broken:f.dead && f.dim,recovered:w.WORLD.fixtures.every(l=>l.dead || !l.dim)};
  });
  expect(recovery.dark && recovery.broken && recovery.recovered,'blackout recovery respects blast damage '+JSON.stringify(recovery));
  const reset=await ev(()=>{
    const w=window.__wetwire,{start,ticks}=window.testField;
    start();
    const seen=new Set();
    for(let i=0;i<720;i++) {
      ticks(1);
      for(const p of w.people) if (p.idleAction) seen.add(p.idleAction);
    }
    return {actions:[...seen],clean:w.WORLD.fixtures.every(f=>!f.dead) && !w.MS.powerLost,alarm:w.MS.alarm};
  });
  expect(reset.actions.length===4 && reset.clean && !reset.alarm,'idle routines, clean restart '+JSON.stringify(reset));
};
