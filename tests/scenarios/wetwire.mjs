export default async function wetwire({page,ev,shot,expect}) {
  const fresh = await ev(()=>window.__wetwire.SAVE);
  const start = () => ev(save => {
    const w=window.__wetwire;
    w.SAVE=save; w.setFastEnd(true); w.seed(1);
    w.SAVE.agents.forEach(a=>a.deploy=a.alive);
    w.SAVE.tipsOn=false;
    w.startMission(w.MISSIONS.find(m=>m.id==='courier'));
    w.setPause(true); w.hudTick();
  },fresh);
  const advance = seconds => ev(t=>{
    const w=window.__wetwire;
    for(let i=0;i<Math.round(30*t);i++) w.step(1/30);
    w.hudTick();
    const a=w.agents.find(a=>a.link);
    return {link:a?.link.label, charges:a?.charges, van:[w.target.x,w.target.z], out:!!w.MS.courierOut,
      hacks:w.stats.hacks, speed:w.target.speed, delivered:w.MS.delivered, heat:w.heat};
  },seconds);
  const click = selector => page.click(selector);
  const predictedStop = () => ev(()=>{
    const w=window.__wetwire;
    const hit=w.intercept(w.inspectHack(w.MS.wireNode,w.MS.program));
    return hit.path.at(-1);
  });
  const stoppedNear = (p,state) => Math.hypot(p.x-state.van[0],p.z-state.van[1])<2;
  const capture = async name=>{await page.waitForTimeout(800); await shot(name)};
  const controlPositions = () => ev(() => ['#bPause','#bHack'].map(s=>{
    const r=document.querySelector(s).getBoundingClientRect();
    return [r.x,r.y,r.width,r.height].join(',');
  }).join('|'));
  const link = async (film=false) => {
    const before = await controlPositions();
    await page.keyboard.press('h');
    await page.waitForSelector('#wireLink');
    expect(await controlPositions() === before,'Wetwire keeps pause and mode controls in place');
    if (film) {
      expect((await page.innerText('#bHack')).includes('EXIT WETWIRE'),'mode control names the return action');
      expect(await ev(()=>{
        const key=s=>getComputedStyle(document.querySelector(s+' kbd'));
        return key('#bPause').color===key('#bHack').color && key('#bPause').backgroundColor===key('#bHack').backgroundColor;
      }),'keyboard shortcuts share a style');
      await capture('connect');
      expect(await page.isVisible('#wirePins [data-name="CRANE 02"].connected'),'Quay preview shows crane');
      const crane = page.locator('#wirePins [data-name="CRANE 02"]');
      const labelOpacity = () => crane.locator('span').evaluate(s=>getComputedStyle(s).opacity);
      expect(await labelOpacity()==='0','idle device labels are quiet');
      await crane.hover();
      await page.waitForSelector('#wireTip',{timeout:3000});
      expect(await labelOpacity()==='0' && await page.innerText('#wireTipEffect')==='Unload case within' &&
        await page.innerText('#wireTipValue')==='30s',
        'hover leads with the effect');
      expect(await page.innerText('#wireTipCost')==='2 charges' && await page.innerText('#wireTipRisk')==='Alerts security',
        'pre-link hover shows the deck cost and security risk');
      await page.mouse.move(350,200);
      await page.waitForSelector('#wireTip',{state:'hidden',timeout:3000});
      const grid = page.locator('#wirePins [data-name="QUAY GRID"]');
      await grid.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await page.waitForSelector('[data-name="QUAY GRID"][aria-describedby="wireTip"]',{timeout:3000});
      expect(await page.innerText('#wireTipCost')==='1 charge','keyboard focus previews a hack before linking');
      await capture('approach');
      expect(!await page.isVisible('#wireStop'),'no stop promised when the van arrives after power returns');
      await click('#wirePins [data-name="PAYPHONE 111"]');
      await page.waitForSelector('#wirePins .source[data-name="PAYPHONE 111"]',{timeout:3000});
      expect(!(await page.isVisible('#wirePins [data-name="CRANE 02"].connected')),'pier phone cannot reach crane');
      expect(await page.isVisible('#wirePins [data-name="SOUTH RELAY"].connected'),'pier phone reaches the relay');
      expect(await ev(()=>window.__wetwire.agents.every(a=>!a.jackTo && !a.link)),'preview never moves the squad');
      await click('#wirePins [data-name="QUAY RD"]');
      await page.waitForSelector('#wirePins .source[data-name="QUAY RD"]',{timeout:3000});
    }
    const preview=await page.getAttribute('#wireLink','aria-label');
    await click('#wireLink');
    if (film) {
      const runner=await ev(()=>window.__wetwire.agents.find(a=>a.jackTo)?.name);
      expect(runner && preview.includes(runner) && preview.includes('Quay Rd'),'network button previews the actual runner and destination');
      expect(await controlPositions() === before,'pending order keeps both controls anchored');
      await advance(6);
      await capture('run');
    }
    expect((await advance(film?12:18)).link==='QUAY RD','carrier links from pier');
    await advance(12);
  };
  await start();
  await capture('pier');
  const motion = await ev(async () => {
    const w=window.__wetwire, origin=w.camT.clone(), scale=w.pixelsPerMetre();
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const scan=document.querySelector('#scan'), ctx=scan.getContext('2d');
    let map;
    const draw=ctx.drawImage;
    ctx.drawImage=function(...args) { map=this.getTransform(); draw.apply(this,args); };
    const zoom=()=>Math.hypot(map.a,map.b);
    await frame();
    const local=zoom();
    w.setHack(true);
    await frame();
    const first=w.camT.distanceTo(origin), firstScale=w.pixelsPerMetre();
    const opening=zoom();
    for(let i=0;i<90 && getComputedStyle(document.querySelector('#wireWorld')).opacity!=='1';i++) await frame();
    const distance=w.camT.distanceTo(origin), overview=w.pixelsPerMetre();
    const wide=zoom();
    w.setHack(false);
    await frame();
    const back=w.camT.distanceTo(origin);
    const closing=zoom();
    for(let i=0;i<90 && !w.camT.equals(origin);i++) await frame();
    ctx.drawImage=draw;
    return {first,distance,back,firstScale,scale,overview,restored:w.camT.equals(origin) && w.pixelsPerMetre()===scale,
      scanner:opening>wide && closing<local && zoom()===local};
  });
  expect(motion.first < motion.distance && motion.back > 0 && motion.firstScale > motion.overview,
    'pan and zoom ease into and out of the network');
  expect(motion.restored,'exiting the preview restores the camera exactly');
  expect(motion.scanner,'scanner eases in both directions and returns to squad zoom');
  await link(true);
  await ev(()=>window.__wetwire.cmdMove(170,143,true));
  // Traffic can delay the van. Check the in-range card on its approach
  // to Quay Grid, once it is within the blackout radius.
  let linked=await advance(5);
  for (let i=0; i<10 && Math.hypot(linked.van[0]-187,linked.van[1]-134)>26; i++) linked=await advance(.5);
  await capture('choices');
  expect(!await page.isVisible('#wireStop'),'no stop marker on the idle network');
  await page.hover('[data-name="QUAY GRID"]');
  await page.waitForSelector('#wireTip',{timeout:3000});
  await capture('hover');
  expect(await page.isVisible('#wireStop'),'hover previews the stop before selecting a hack');
  await page.mouse.move(350,200);
  await page.waitForSelector('#wireStop',{state:'hidden',timeout:3000});
  await page.hover('[data-name="QUAY GRID"]');
  await page.waitForSelector('#wireStop',{timeout:3000});
  expect(await page.innerText('#deckLeft')==='3' && await page.getAttribute('#wireTipCost','data-cells')==='1',
    'grid hover shows a one-cell cost alongside three available charges');
  expect(await page.innerText('#wireTipEffect')==='Stop traffic for','grid preview uses sentence case');
  expect(await ev(()=>{
    const box = s=>document.querySelector(s).getBoundingClientRect();
    const pin=box('[data-name="QUAY GRID"]'), tip=box('#wireTip');
    return tip.height<=pin.height && (tip.left===pin.right || tip.right===pin.left);
  }),'the readout sits flush with the grid icon');
  expect(await page.innerText('#wireTipValue')==='25s' && await page.innerText('#wireTipCost')==='1 charge' &&
    !await page.isVisible('#wireTipRisk'),'routine grid hover only shows duration and cost');
  expect(await ev(()=>!window.__wetwire.hackJob && !window.__wetwire.MS.wireNode),'hover only previews');
  await click('#wirePins [data-name="QUAY GRID"]');
  await capture('grid');
  expect(!await page.isVisible('#wireTip'),'click replaces hover with the action');
  const action = await page.locator('#wireExecute').boundingBox();
  await page.hover('[data-name="CRANE 02"]');
  await page.waitForSelector('#wireTip',{timeout:3000});
  await capture('compare');
  expect(await page.innerText('#wireStop')==='CASE DROP','crane preview replaces the grid stop with a case drop');
  const afterHover = await page.locator('#wireExecute').boundingBox();
  expect(action.x===afterHover.x && action.y===afterHover.y,'comparing another node keeps the action still');
  await page.mouse.move(350,200);
  await page.waitForSelector('#wireStop:text("STOP HERE")');
  expect(await ev(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    const node=box('[data-name="QUAY GRID"]'), card=box('#wireCard');
    return Math.hypot(node.x-card.x,node.y-card.y)<350 && card.bottom<box('#actions').top;
  }),'action is beside the grid, clear of the command bar');
  expect((await page.textContent('#wireEffect')).includes('COURIER RUNS'),'blackout warns that the courier flees');
  expect(await page.innerText('#wireDuration')==='TRAFFIC STOPS 25s' && await page.innerText('#wireTime')==='1.2s',
    'stop duration is separate from upload time');
  expect(await page.innerText('#wireCost')==='1 charge' && !await page.isVisible('#wireRisk'),
    'one charge and no redundant in-range message');
  expect(linked.link==='QUAY RD','carrier holds link through group move');
  const gridStop=await predictedStop();
  await click('#wireExecute');
  const held=await advance(5.5);
  expect(stoppedNear(gridStop,held),'blackout stops the van at the end of the preview route');
  await capture('blackout');
  expect(!await page.isVisible('#wireStop'),'stop preview clears when the courier leaves the van');
  expect(held.hacks===1 && held.charges===linked.charges-1 && held.out,'grid cut stops the courier');
  await click('#wireDrop');
  expect(!(await advance(1)).link && !(await page.isVisible('#wirePanel')),'return to squad');

  fresh.agents[0].gear='deck2'; fresh.agents[0].charges=5;
  await start();
  fresh.agents[0].gear='deck'; fresh.agents[0].charges=3;
  await page.keyboard.press('h');
  await click('#wirePins [data-name="CRANE 02"]');
  expect((await page.textContent('#wireLink')).includes('CRANE 02'),'selecting a device first finds its uplink');
  await click('#wireLink');
  await advance(30);
  await page.waitForSelector('#wireRack:not([hidden])',{timeout:3000});
  expect((await page.textContent('#wireExecute')).includes('DIVERT CASE'),'connection opens the chosen device');
  expect(await ev(()=>!window.__wetwire.hackJob && !window.__wetwire.stats.hacks),'selecting a device does not spend a charge');
  await capture('crane');
  expect(await page.getAttribute('#wireCost','data-cells')==='2','crane shows two cost cells');
  expect(await page.innerText('#wireCost')==='2 charges' && await page.innerText('#wireDuration')==='30s WINDOW',
    'crane shows the cost and handoff window');
  expect((await page.textContent('#wireExtra')).includes('VAN ~'),'arrival preview');
  const craneStop=await predictedStop();
  await click('#wireExecute');
  const quiet=await advance(4.1);
  expect(quiet.charges===3 && !quiet.heat,'MK2 silently diverts the case for two charges');
  expect(await page.innerText('#deckLeft')==='3' && await page.innerText('#deckUnit')==='charges' &&
    await page.locator('#deckPips i.on').count()===3,'deck count follows the actual charge spend');
  expect(stoppedNear(craneStop,await advance(10)),'crane stops the van at the predicted end of the lane');
  await capture('handoff');
  await click('#wireDrop');
  expect((await advance(8)).delivered,'crane delivers case');
  await capture('case');
  const pos = await ev(()=>{
    const w=window.__wetwire, [x,z]=w.targetPos(), out=[];
    w.toScreen(x,.45,z,out);
    return out;
  });
  await page.mouse.click(pos[0],pos[1]);
  await advance(35);
  expect(await ev(()=>window.__wetwire.MS.hasCase),'click to collect the case');
  const bonus=await ev(()=>{
    const w=window.__wetwire;
    w.cmdMove(...w.WORLD.padC,true);
    for(let i=0;i<1800 && w.state==='play';i++) w.step(1/30);
    return w.MS.end?.rows.some(([name,amount])=>name.includes('silent handoff') && amount===1800);
  });
  expect(bonus,'extract for the silent handoff bonus');

  await start(); await link(); await advance(5);
  await click('[data-wire="van"]');
  await click('#wireExecute');
  expect((await advance(5)).out,'targeted stall forces the courier out');

  await start(); await link(); await advance(5);
  await click('[data-wire="grid"]');
  await click('#wireMore');
  await click('[data-program="signal"]');
  expect((await page.textContent('#wireEffect')).includes('STAYS IN VAN'),'red light previews a quiet stop');
  await click('#wireExecute');
  const waiting=await advance(5);
  expect(waiting.speed<.5 && !waiting.out,'red light holds van without a bailout');
  expect((await advance(10)).speed>0,'traffic resumes');

  await start(); await link();
  await click('[data-wire="crane"]');
  await click('#wireExecute');
  await advance(1);
  await click('#wireExecute');
  const abort=await advance(4);
  expect(!abort.link && !abort.hacks && !abort.heat,'abort closes the link without detection');
  await start();
  await page.keyboard.press('h');
  await click('#wirePins [data-name="PAYPHONE 111"]');
  await click('#wireLink');
  expect((await advance(15)).link==='PAYPHONE 111','pier phone works');
  const gridRoute=()=>ev(()=>{
    const w=window.__wetwire;
    const grid=w.WORLD.nodes.find(n=>n.type==='grid' && Math.hypot(n.x-187,n.z-134)<1);
    return w.inspectHack(grid).path?.length || 0;
  });
  expect((await gridRoute())===0,'pier phone cannot reach quay grid directly');
  await page.hover('[data-wire="junction"]');
  await page.waitForSelector('[data-wire="junction"][aria-describedby="wireTip"]',{timeout:3000});
  expect(await page.innerText('#wireTipEffect')==='Extend range 42m for' && await page.innerText('#wireTipValue')==='60s',
    'relay preview distinguishes distance and duration');
  await click('[data-wire="junction"]');
  expect((await page.textContent('#wireExecute')).includes('EXTEND RANGE'),'relay action names the benefit');
  expect((await page.textContent('#wireEffect')).includes('QUAY GRID'),'preview names the newly reachable grid');
  await capture('extend');
  await click('#wireExecute');
  await advance(2.1);
  expect((await gridRoute())===2,'splice adds a hop');
  await page.waitForSelector('#wirePins [data-name="QUAY GRID"].connected',{timeout:3000});
  await capture('relayed');
  await advance(61);
  expect((await gridRoute())===0,'relay expires');
  await page.waitForSelector('#wirePins [data-name="QUAY GRID"].connected',{state:'hidden',timeout:3000});

  // A van on the north approach is outside Quay Rd but inside the grid's relay radius.
  fresh.agents[0].mods.brain=1;
  await start(); await link();
  fresh.agents[0].mods.brain=0;
  const approach = () => ev(()=>{
    const w=window.__wetwire;
    return w.inspectHack({type:'stall',level:'sec',ref:{x:187,z:96,wreck:false}}).path?.length || 0;
  });
  expect(await approach()===0,'north approach starts out of range');
  expect(await ev(()=>{
    const w=window.__wetwire, grid=w.WORLD.nodes.find(n=>n.type==='grid' && Math.hypot(n.x-187,n.z-134)<1);
    return w.inspectHack(grid).relaySeconds===20 && w.inspectHack(grid,'splice').relaySeconds===60;
  }),'Brain relay leaves manual range extension intact');
  await click('#wirePins [data-name="QUAY GRID"]');
  await click('#wireExecute');
  const chained=await advance(1.2);
  expect(chained.hacks===1 && chained.charges===2 && await approach()===2,'Brain extends the grid for the normal upload cost');
  await advance(20);
  expect(await approach()===0,'Brain relay expires');

  await start(); await link();
  await page.hover('[data-wire="crane"]');
  await page.waitForSelector('#wireTipRisk.danger',{timeout:3000});
  expect(await page.innerText('#wireTipRisk')==='Alerts security','hover warns before detection');
  await click('[data-wire="crane"]');
  await shot('alert');
  expect(await page.textContent('#wireRisk')==='Alerts security','security warning before commit');
  await click('#wireExecute');
  expect(!(await advance(3)).heat,'no response during upload');
  const detected=await advance(1.1);
  expect(detected.heat>0 && detected.link && detected.hacks===1 && await ev(()=>window.__wetwire.cars.some(c=>c.driver==='police')),'security responds on completion without severing the link');

  fresh.agents[0].gear='deck2'; fresh.agents[0].charges=5;
  await start(); await link();
  await click('[data-wire="crane"]');
  expect(await page.textContent('#wireRisk')==='Silent','MK2 shows silent upload');
  await click('#wireExecute');
  await advance(1);
  await click('#wireExecute');
  expect(await ev(()=>{
    const w=window.__wetwire, a=w.agents[0];
    return !a.gearUsed && a.charges===5 && !a.link;
  }),'aborting preserves the silent upload');
  const repeat = await ev(()=>{
    const w=window.__wetwire, a=w.agents[0], u=w.WORLD.uplinks.find(u=>u.label==='QUAY RD');
    const step=t=>{for(let i=0;i<t*30;i++) w.step(1/30);};
    w.orderJack(u); step(4);
    const node=level=>({type:'control',level,x:u.x,z:u.z,onHack(){}});
    w.startHack(node('civil')); step(1.3);
    w.startHack(node('mil')); step(4.6);
    const first=a.charges===2 && !w.heat && a.gearUsed;
    document.querySelector('#wireDrop').click();
    if (a.link) throw new Error('unlink failed');
    w.orderJack(u); step(4);
    const next=node('mil'), risk=w.inspectHack(next).detection;
    w.startHack(next); step(4.6);
    return {first,risk,heat:w.heat,hacks:w.stats.hacks};
  });
  expect(repeat.first && repeat.risk==='alert' && repeat.heat>0 && repeat.hacks===3,
    'only the first risky hack is masked, even across reconnects '+JSON.stringify(repeat));
  fresh.res={done:{ghostDeck:true},active:null,left:0};
  await start(); await link();
  expect(await ev(()=>{
    const w=window.__wetwire, a=w.agents[0], u=a.link;
    if (a.gearUsed) return false;
    for(let i=0;i<2;i++){
      const n={type:'control',level:'mil',x:u.x,z:u.z,onHack(){}};
      if(w.inspectHack(n).detection!=='silent') return false;
      w.startHack(n);
      for(let j=0;j<140;j++) w.step(1/30);
    }
    return w.stats.hacks===2 && a.charges===1 && !w.heat;
  }),'a new mission resets masking and Ghost Deck hides both MK2 uploads');

  await ev(()=>localStorage.setItem('wetwire.save.v2',JSON.stringify({agents:[],cash:789})));
  await page.goto(page.url()+'?practice=courier');
  await page.waitForFunction(()=>window.__wetwire?.state==='play');
  expect(await ev(()=>window.__wetwire.agents.length===4 && window.__wetwire.MS.def.id==='courier'),'practice squad');
  await page.setViewportSize({width:844,height:390});
  await ev(()=>window.__wetwire.setPause(true));
  const compact = await controlPositions();
  await click('#bHack');
  expect(await controlPositions() === compact,'compact mode keeps both controls anchored');
  await click('#bHack');
  expect(!(await page.isVisible('#wirePanel')),'exit button returns to the field');
  await click('#bHack'); await click('#wireLink'); await advance(32);
  await click('[data-wire="grid"]');
  await capture('small');
  await ev(()=>{
    const w=window.__wetwire, a=w.agents.find(a=>a.link);
    a.gear='deck2'; a.charges=0; w.hudTick();
  });
  expect(await page.isVisible('#deckStock.empty') && await page.innerText('#deckLeft')==='0' &&
    await page.locator('#deckPips i').count()===5 && await page.isDisabled('#wireExecute'),'empty upgraded deck');
  await ev(()=>{
    const w=window.__wetwire, a=w.agents.find(a=>a.link);
    a.charges=5; w.hudTick();
  });
  expect(await ev(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    return box('#deckStock').right <= box('#contractP').right && document.querySelectorAll('#deckPips i.on').length===5;
  }),'five cells fit the compact HUD');
  await ev(()=>{
    const w=window.__wetwire, a=w.agents.find(a=>a.link);
    a.gear='deck'; a.charges=3; w.hudTick();
  });
  expect(await ev(()=>document.querySelector('#wireEffect').offsetHeight<=24),
    'compact outcome and duration fit a single row');
  expect(await controlPositions() === compact,'compact hack preview preserves both controls');
  await click('#wireExecute');
  expect((await advance(2)).hacks===1,'compact controls work');
  await ev(()=>{const w=window.__wetwire;w.setFastEnd(true);w.endMission('abort')});
  expect(await ev(()=>JSON.parse(localStorage.getItem('wetwire.save.v2')).cash===789),'practice preserves campaign');
}
