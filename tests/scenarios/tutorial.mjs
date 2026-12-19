export default async ({page, ev, shot, expect}) => {
  await page.goto(page.url()+'?practice=compound');
  const guided = async selector => {
    await page.waitForSelector(selector+'[data-guide]', {timeout:5000});
    const position = await ev(selector=>{
      const el=document.querySelector(selector);
      const control=(el.closest('#squadP, #contractP, #touchZoom, #bMenu, #wirePanel, #wireCard') || el).getBoundingClientRect();
      const hint=document.querySelector('#lesson').getBoundingClientRect();
      const path=document.querySelector('#lessonPath');
      const length=path.getTotalLength();
      if (!length) throw new Error('Empty tutorial connector for '+selector);
      const from=path.getPointAtLength(0), to=path.getPointAtLength(length);
      const panels=Array.from(document.querySelectorAll('#squadP, #contractP, #touchZoom, #bMenu, #scanW, #bPause, #bHack, #wirePanel, #wireCard'))
        .map(p=>p.getBoundingClientRect()).filter(r=>r.width && r.height);
      const crosses=panels.some(r=>Math.min(from.x,to.x)<r.right && Math.max(from.x,to.x)>r.left &&
        Math.min(from.y,to.y)<r.bottom && Math.max(from.y,to.y)>r.top);
      const gap=(p,r)=>Math.hypot(Math.max(r.left-p.x,p.x-r.right,0),Math.max(r.top-p.y,p.y-r.bottom,0));
      const visible=hint.width>0 && hint.left>=0 && hint.right<=innerWidth && hint.top>=0 && hint.bottom<=innerHeight;
      const clear=control.right<=hint.left || control.left>=hint.right || control.bottom<=hint.top || control.top>=hint.bottom;
      return {visible,clear,crosses,length,start:gap(from,hint),end:gap(to,control),tx:to.x,ty:to.y};
    },selector);
    expect(position.visible && position.clear && !position.crosses && position.length<=60 &&
      position.start<=1 && position.end>=5 && position.end<=7 && await page.isVisible('#lessonLead'),
      'nearby hint connects to '+selector+' '+JSON.stringify(position));
    return position;
  };
  const click = selector => page.click(selector, {timeout:5000});
  const key = value => page.keyboard.press(value);
  const advance = t => ev(t=>{
    const w=window.__wetwire;
    for(let i=0;i<t*30;i++) w.step(1/30);
    w.hudTick();
  },t);
  const isPaused = () => page.locator('#bPause').evaluate(b=>b.classList.contains('on'));
  const start = () => ev(()=>{
    const w=window.__wetwire;
    w.startMission(w.MISSIONS[0],true);
  });
  await guided('#squad');
  await shot('opening');
  expect(!await isPaused() && await ev(()=>window.__wetwire.missionT>0),'tutorial starts live');
  await key('1');
  await page.waitForFunction(()=>document.querySelector('#lesson').textContent.includes('everyone'));
  await key('0');
  await click('#bPause');
  await page.mouse.click(640,360);
  await guided('#bPause');
  expect((await page.innerText('#lesson')).includes('Shift-click'),'first order teaches queuing');
  await key('Space');
  await guided('#bHack');
  await shot('wetwire');
  await key('h');
  await guided('#wireLink');
  await page.waitForTimeout(600);
  await shot('connect');
  await click('#wireLink');
  await advance(6);
  const pin = await guided('[data-wire=fleet]');
  await shot('device');
  await ev(()=>{window.__wetwire.camT.x+=10;});
  await page.waitForTimeout(300);
  const shifted = await guided('[data-wire=fleet]');
  expect(pin.tx!==shifted.tx || pin.ty!==shifted.ty,'the connector tracks a moving device');
  await click('[data-wire=fleet]');
  await guided('#wireExecute');
  await click('#wireExecute');
  await advance(2);
  await guided('#wireDrop');
  await click('#wireDrop');
  expect(await ev(()=>window.__wetwire.MS.jeepLocked),'the real network can lock the jeep');
  await start();
  await guided('#squad');
  await page.mouse.click(640,360);
  await guided('#bHack');
  expect(!await isPaused(), 'first live order advances the lesson without interruption');
  await ev(()=>window.__wetwire.cmdMove(113,148,true));
  await page.waitForFunction(()=>window.__wetwire.MS.tutorial.contact,null,{timeout:18000});
  await guided('#tierName');
  expect(await isPaused(),'first contact pauses');
  await shot('contact');
  await key('Escape');
  await click('#closeMenu');
  expect(await isPaused(),'closing the menu preserves tactical pause');
  await ev(()=>window.__wetwire.cmdMove(113,190,true));
  await guided('#bPause');
  await click('#skipLesson');
  expect(!await isPaused() && !await page.isVisible('#lesson') && !await page.isVisible('#lessonLead'),'skip releases a tutorial pause');
  await start();
  expect(!await isPaused() && !await page.isVisible('#lesson'),'skip survives a restart');
  await ev(()=>{window.__wetwire.SAVE.tips={};});
  await start();
  await guided('#squad');
  await key('Space');
  await key('h');
  await guided('#wireLink');
  await click('#skipLesson');
  expect(await isPaused(),'skip preserves a manual pause');
  await ev(()=>{const w=window.__wetwire;w.SAVE.tips={};w.SAVE.tipsOn=false;});
  await start();
  expect(!await isPaused() && !await page.isVisible('#lesson'),'field tips setting disables tutorial');
  await ev(()=>{
    const w=window.__wetwire;
    w.SAVE.tipsOn=true;w.SAVE.done.compound=true;
  });
  await start();
  expect(!await isPaused() && !await page.isVisible('#lesson'),'completed contracts start without the tutorial');
  await ev(()=>{window.__wetwire.SAVE.tips.replayCompound=true;});
  await start();
  await guided('#squad');
  await ev(()=>{window.__wetwire.MS.objs[0].st='done';});
  await guided('#scanW');
  await ev(()=>{const w=window.__wetwire;w.setFastEnd(true);w.endMission('win');});
  expect(await ev(()=>window.__wetwire.SAVE.tips.compound && !window.__wetwire.SAVE.tips.replayCompound &&
    document.querySelector('#lesson').hidden && !document.querySelector('[data-guide]')),'win closes and retires the walkthrough');
};
