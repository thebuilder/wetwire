export default async function compound({page,ev,shot,expect}) {
  await page.goto(page.url()+'?practice=compound');
  await page.waitForFunction(()=>window.__wetwire?.MS?.def?.id==='compound',null,{timeout:8000});
  const start = () => ev(()=>{
    const w=window.__wetwire;
    w.seed(1); w.setFastEnd(true); w.SAVE.tipsOn=false;
    w.SAVE.agents.forEach(a=>a.deploy=true);
    w.startMission(w.MISSIONS[0]); w.setPause(true); w.hudTick();
  });
  const alert = () => ev(()=>{
    const w=window.__wetwire;
    // Isolate Rusk's departure from squad survival in a sustained alarm.
    w.agents.forEach(a=>a.hp=a.maxHp=10000);
    w.people.filter(p=>p.fac==='corp').forEach(p=>p.alerted=true);
  });
  const advance = seconds=>ev(t=>{
    const w=window.__wetwire;
    for(let i=0;i<Math.round(30*t);i++) w.step(1/30);
    w.hudTick();
    return {flee:w.target.state==='flee', riding:w.target.inCar===w.MS.jeep, locked:!!w.MS.jeepLocked,
      objective:w.MS.objs[0].st, charges:w.agents[0].charges, link:w.agents[0].link?.label, z:w.MS.jeep.z,agent:[w.agents[0].x,w.agents[0].z,w.agents[0].hp,w.agents[0].jackTo?.label]};
  },seconds);
  const capture = async id=>{await page.waitForTimeout(500);await shot(id)};
  const click = q=>page.click(q,{timeout:5000});
  await start();
  await capture('arrival');
  await alert();
  expect((await advance(4)).flee,'alarm starts escape');
  expect((await page.textContent('#od-kill')).endsWith('s') && !(await page.innerText('#tierName')).includes('TRUCK'),'a single countdown during the escape');
  await capture('alarm');
  await page.keyboard.press('h');
  await click('[data-wire="fleet"]');
  await capture('network');
  await click('#wireLink');
  const ready=await advance(6);
  expect(ready.link && !ready.riding && ready.charges===3,'enough time to connect from arrival '+JSON.stringify(ready));
  await page.waitForSelector('#wireExecute:not([disabled])',{timeout:3000});
  expect(await page.innerText('#wireExecute')==='LOCK JEEP','fleet terminal is ready');
  await capture('lock');
  await click('#wireExecute');
  const blocked=await advance(24);
  expect(blocked.locked && !blocked.riding && blocked.charges===2 && blocked.objective==='open','interception keeps Rusk on foot '+JSON.stringify(blocked));
  expect((await page.innerText('#objs')).includes('Eliminate Colonel Rusk') && (await page.textContent('#od-kill')).endsWith('M'),'lock restores the normal objective');
  await start(); await alert();
  expect(!(await advance(15)).riding,'jeep waits the full warning window');
  expect((await advance(3)).riding,'Rusk drives off');
  expect((await page.innerText('#objs')).includes('Rusk escaping') && (await page.textContent('#od-kill')).endsWith('M'),'distance returns after departure');
  expect((await advance(30)).objective==='fail','ignoring escape still fails the objective');
  await start();
  await page.keyboard.press('h');
  await click('[data-wire="fleet"]');
  await click('#wireLink');
  await advance(6);
  await page.waitForSelector('#wireExecute:not([disabled])',{timeout:3000});
  await alert();
  expect((await advance(17)).riding,'jeep is moving before interception');
  await click('#wireExecute');
  const late=await advance(2);
  expect(late.locked && !late.riding && late.charges===2 && late.objective==='open','a late lock forces Rusk out');
  expect((await advance(25)).objective!=='fail','the abandoned jeep cannot complete the escape');
  await start();
  await page.keyboard.press('h');
  await click('[data-wire="fleet"]');
  await click('#wireLink');
  await advance(6);
  await page.waitForSelector('#wireExecute:not([disabled])',{timeout:3000});
  await click('#wireExecute');
  expect((await advance(2)).locked,'preemptive lock before raising the alarm');
  await alert();
  const early=await advance(32);
  expect(!early.flee && !early.riding && early.objective!=='fail','Rusk cannot start a second escape');
  expect(await ev(()=>window.__wetwire.target.z<80),'a stranded Rusk holds the HQ instead of charging the gate');
  await start();
  await ev(()=>window.__wetwire.camT.set(113,0,116));
  await capture('checkpoint');
  const patrols=()=>ev(()=>window.__wetwire.people.filter(p=>p.kind==='militia' && p.wp).map(p=>p.wi));
  const departure=await patrols();
  await advance(35);
  const midway=await patrols();
  expect(midway.length===2 && midway.every((wp,i)=>wp!==departure[i]),'both patrols round the first corner');
  const atMast=()=>ev(()=>{
    const w=window.__wetwire, r=w.target;
    return Math.hypot(r.x-85,r.z-69)<1 && w.people.filter(p=>p.guard===r).every(p=>p.x>105);
  });
  expect(await atMast(),'Rusk visits the radio alone');
  await ev(()=>window.__wetwire.camT.set(84,0,71));
  await capture('mast');
  await advance(39);
  const returning=await patrols();
  expect(returning.every((wp,i)=>wp!==midway[i]),'both patrols clear the barracks and containers');
  expect(await ev(()=>window.__wetwire.target.x>112),'Rusk returns to HQ');
  await ev(()=>{window.__wetwire.MS.radioJam=45;});
  await advance(23);
  expect(await atMast(),'jamming draws Rusk back before his next round');
  await start();
  await ev(()=>window.__wetwire.camT.set(126,0,69));
  await capture('motorpool');
  await ev(()=>{const w=window.__wetwire;w.CFG.zoom=4;w.resize();w.camT.set(110,0,188); w.cmdMove(111,168,true);});
  await advance(0.7);
  await capture('squad');
  const ambush=await ev(()=>{
    const w=window.__wetwire, r=w.bot.run('compound','win',{seed:1});
    return {result:r.result,losses:r.agentsLost,hacks:r.stats.hacks,alarm:w.MS.alarm,
      bonus:w.MS.end.rows.some(([,amount])=>amount===2500)};
  });
  expect(ambush.result==='win' && !ambush.losses && !ambush.hacks && ambush.alarm<2 && ambush.bonus,
    'the west route earns the silent bonus with starting pistols alone '+JSON.stringify(ambush));
  const assault=await ev(()=>{
    const w=window.__wetwire, r=w.bot.run('compound','assault',{seed:1});
    return {result:r.result,alarm:w.MS.alarm};
  });
  expect(assault.result==='win' && assault.alarm===2,'a loud gate assault can still succeed');
}
