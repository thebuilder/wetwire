// A failed attempt can be discarded. Continuing instead commits its casualties.
export default async ({ev, page, expect, shot}) => {
  const waitDebrief=()=>page.waitForFunction(()=>window.__wetwire.termUI.page==='debrief' &&
    window.__wetwire.term.screenText().join('').includes('RESTART MISSION'));
  const before=await ev(()=>{
    const w=window.__wetwire;
    w.openFile(0);
    w.SAVE.res={active:'loaders',left:1,done:{}};
    const copy=JSON.stringify(w.SAVE);
    w.startMission(w.MISSIONS.find(m=>m.id==='severance'));
    w.agents[1].dead=true;
    w.agents[0].charges=0;
    w.SAVE.avail.push('laser');
    w.stats.civ=2;
    w.endMission('fail');
    return copy;
  });
  await waitDebrief();
  expect(await ev(raw=>{
    const saved=JSON.parse(localStorage.getItem('wetwire.save.v2'));
    const start=JSON.parse(raw);
    delete saved.when; delete start.when;
    return JSON.stringify(saved)===JSON.stringify(start);
  },before),'reloading before accepting losses keeps the deployment save');
  await page.waitForTimeout(600);
  await shot('retry');
  expect(await ev(()=>window.__wetwire.term.click('retry')),'restart from debrief');
  const retry=await ev(raw=>{
    const w=window.__wetwire;
    const strip=s=>{delete s.when; return JSON.stringify(s);};
    const same=s=>strip(s)===strip(JSON.parse(raw));
    const r={state:w.state,id:w.MS.def.id,live:w.agents.filter(a=>!a.dead).length,
      fresh:same(structuredClone(w.SAVE)),saved:same(JSON.parse(localStorage.getItem('wetwire.save.v2')))};
    w.agents.forEach(a=>a.dead=true);
    w.endMission('dead');
    return r;
  },before);
  expect(retry.state==='play' && retry.id==='severance' && retry.live===4 && retry.fresh && retry.saved,
    'rollback includes roster, gear, loot, research, fines and local save '+JSON.stringify(retry));
  await waitDebrief();
  await page.keyboard.press('Enter');
  expect(await ev(()=>window.__wetwire.state==='play' && window.__wetwire.agents.length===4),'enter retries a wipe');
  await ev(()=>{
    const w=window.__wetwire;
    w.agents[0].captured=true;
    w.agents[0].dead=w.agents[1].dead=true;
    w.endMission('fail');
  });
  await waitDebrief();
  expect(await ev(()=>window.__wetwire.term.click('continue')),'choose to accept losses');
  const rescued=await ev(()=>{
    const w=window.__wetwire;
    w.openFile(0);
    const [held,lost]=w.SAVE.agents;
    if(!held.captive || held.alive || lost.alive || !lost.fell) return false;
    w.setFastEnd(true);
    w.startMission(w.MISSIONS.find(m=>m.id==='deadair'));
    w.agents[0].hp=40;
    w.endMission('win');
    w.openFile(0);
    const [back,dead,veteran]=w.SAVE.agents;
    return back.alive && !back.captive && !dead.alive && veteran.look.scar && veteran.callsign;
  });
  expect(!!rescued,'only the captive returns, veterans keep scars and callsigns');
};
