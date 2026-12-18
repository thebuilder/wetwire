// Plan while paused, then play through each agent's actual commands.
export default async ({ev, page, expect, shot, log}) => {
  const start = () => ev(async () => {
    const w=window.__wetwire;
    w.SAVE.agents.forEach(a=>a.deploy=a.alive);
    w.SAVE.tipsOn=false;
    w.seed(1);
    w.startMission(w.MISSIONS.find(m=>m.id==='courier'));
    w.setFastEnd(true);
    w.setPause(true);
    w.camT.set(150,0,196);
    w.renderFrame();
    w.hudTick();
  });
  const click = async (x,z,queue=false,button='left') => {
    const pt=await ev(([x,z])=>{
      const w=window.__wetwire, out=[];
      w.toScreen(x,0,z,out);
      return out;
    },[x,z]);
    if (queue) await page.keyboard.down('Shift');
    await page.mouse.click(pt[0],pt[1],{button});
    if (queue) await page.keyboard.up('Shift');
  };
  const counts=()=>ev(()=>window.__wetwire.agents.map(a=>a.orders?.length||0).join());
  await start();
  const feedback=await ev(()=>{
    const w=window.__wetwire, ctx=document.querySelector('#ov').getContext('2d');
    const stroke=ctx.strokeText;
    let labels=0;
    ctx.strokeText=function(...args){labels++;stroke.apply(this,args);};
    const draw=()=>{ labels=0; w.renderFrame(); return {labels,pulse:!!w.MS.movePulse}; };
    try {
      w.setPause(false);
      w.cmdMove(148,210,false);
      const live=draw();
      if (live.pulse) w.MS.movePulse.at-=700;
      const expired=draw();
      w.setPause(true);
      const planning=draw();
      w.setPause(false);
      w.cmdMove(152,210,false,true);
      return {live,expired,planning,queued:draw()};
    } finally {ctx.strokeText=stroke;}
  });
  expect(feedback.live.pulse && !feedback.live.labels && !feedback.expired.pulse && !feedback.expired.labels,
    'live moves give a temporary confirmation '+JSON.stringify(feedback));
  expect(feedback.planning.labels && feedback.queued.labels && !feedback.queued.pulse,'planning and queues keep their markers');
  await start();
  await page.keyboard.press('1');
  for(let i=0;i<10;i++) await click(148,202+i%4);
  expect(await counts()==='1,0,0,0','normal clicks replace even with simulation time frozen');
  await click(148,210,true);
  await click(152,210,true);
  await page.keyboard.press('Backspace');
  expect(await counts()==='2,0,0,0','undo only removes the last waypoint');
  await page.keyboard.press('2');
  await click(155,189);
  await page.keyboard.press('3');
  await click(144,189);
  await page.keyboard.press('4');
  await click(153,209);
  await page.keyboard.press('0');
  await page.mouse.move(650,485);
  await page.waitForTimeout(300);
  expect(await counts()==='2,1,1,1','each agent keeps an independent plan');
  await shot('split');
  const moved=await ev(()=>{
    const w=window.__wetwire, a=w.agents[0];
    const goals=a.orders.map(o=>[o.x,o.z]);
    const visits=[];
    for(let i=0;i<450;i++){
      w.step(1/30);
      const next=goals[visits.length];
      if(next && Math.hypot(a.x-next[0],a.z-next[1])<.6)visits.push(i);
    }
    return {visits,left:a.orders.length};
  });
  log('route',JSON.stringify(moved));
  expect(moved.visits.length===2 && !moved.left,'both waypoints reached in order and markers retired');

  await start();
  const group=await ev(()=>{
    const w=window.__wetwire;
    w.cmdMove(150,203,false);
    w.cmdMove(150,210,true,true);
    w.cmdMove(150,210,true,true);
    return w.agents.every(a=>a.orders.length===2 && !a.run && a.orders[1].run);
  });
  expect(group,'duplicate stops collapse and the run applies only to its own leg');
  await shot('group');
  await page.keyboard.press('1');
  await click(150,214,true,'right');
  expect(await ev(()=>window.__wetwire.agents[0].orders[2]?.kind==='fire'),'shift-right queues fire after movement');
  await click(148,205);
  expect(await counts()==='1,2,2,2','individual replanning leaves the other routes intact');
  await page.keyboard.press('Backspace');
  expect(await ev(()=>!window.__wetwire.agents[0].path),'undoing the last move stops that agent');

  await start();
  const drive=await ev(()=>{
    const w=window.__wetwire;
    const c=w.mkCarAt('truck',147.5,194,0,{color:[.2,.25,.29],glow:[.2,.9,1]});
    w.toggleCar();
    w.cmdMove(150,202,false); w.cmdMove(150,211,false,true);
    const queued=c.orders.length;
    for(let i=0;i<300;i++) w.step(1/30);
    return {queued,left:c.orders.length,z:c.z};
  });
  expect(drive.queued===2 && !drive.left && Math.abs(drive.z-211)<.5,'passengers share one driving queue');

  await start();
  const point=await ev(()=>{
    const w=window.__wetwire, t=w.turrets[0], out=[];
    w.camT.set(t.x,0,t.z);
    const ctx=document.querySelector('#ov').getContext('2d');
    const fill=ctx.fillText;
    window.readout=[];
    const labels=['Hostile','Friendly 9s','160 HP','15 m range','Civilian','Walking','Fleeing','40 HP'];
    ctx.fillText=function(text,...args){if(labels.includes(text))window.readout.push(text);fill.call(this,text,...args)};
    w.renderFrame();w.toScreen(t.x,1.2,t.z,out);
    return out;
  });
  await page.mouse.move(point[0],point[1]);
  await page.waitForFunction(()=>window.readout.includes('Hostile'),null,{timeout:3500});
  expect(await ev(()=>window.readout.includes('160 HP') && window.readout.includes('15 m range')),'hover shows live sentry health and range');
  await shot('sentry');
  await page.keyboard.down('Shift');
  await page.mouse.click(point[0],point[1],{button:'right'});
  await page.keyboard.up('Shift');
  expect(await ev(()=>{
    const w=window.__wetwire,t=w.turrets[0];
    t.friendly=9;
    return w.agents.every(a=>a.ftarget===t);
  }),'hover does not intercept attack clicks');
  await page.mouse.move(point[0]+1,point[1]);
  await page.waitForFunction(()=>window.readout.includes('Friendly 9s'),null,{timeout:3500});
  await page.mouse.move(310,200);
  expect(await ev(()=>{window.readout=[];window.__wetwire.renderFrame();return !window.readout.length}),'hover clears on exit');
  const person=await ev(()=>{
    const w=window.__wetwire, c=w.people.find(p=>p.kind==='civ'), out=[];
    w.camT.set(c.x,0,c.z); w.renderFrame(); w.toScreen(c.x,1,c.z,out);
    return out;
  });
  await page.mouse.move(person[0],person[1]);
  await page.waitForFunction(()=>['Civilian','Walking','40 HP'].every(t=>window.readout.includes(t)),null,{timeout:3500});
  await shot('civilian');
  expect(await ev(()=>{
    const w=window.__wetwire;
    w.people.find(p=>p.kind==='civ').state='flee'; w.renderFrame();
    return window.readout.includes('Fleeing');
  }),'civilian hover updates when they flee');
};
