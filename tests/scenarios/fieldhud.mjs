// Fixed roster, contextual boarding and mission options through real HUD inputs.
export default async ({ page, ev, expect, shot }) => {
  await page.goto(page.url() + '?practice=courier');
  await page.waitForFunction(() => window.__wetwire?.state === 'play');
  const press = key => page.keyboard.press(key);
  const click = id => page.click(id, { timeout: 5000 });
  const roster = () => ev(() => [...document.querySelectorAll('#squad .agent')].map(b => b.offsetHeight).join());
  const initial = await roster();
  await press('1');
  expect(initial === await roster(), 'selecting one agent leaves all rows in place');
  expect(await ev(() => [...document.querySelectorAll('#actions button')].filter(el=>el.offsetWidth).map(b=>b.id).join() === 'bHack'), 'only Wetwire in the desktop action strip');
  await ev(()=>{
    const w=window.__wetwire;
    w.setFastEnd(true);
    for(const c of w.cars) if(c!==w.target) c.gone=true;
    w.hudTick();
  });
  expect(!await page.isVisible('#bCar'), 'no vehicle prompt when no eligible vehicle is nearby');
  const nearbyCar = (speed, shift=0) => page.evaluate(([speed,shift])=>{
    const w=window.__wetwire, a=w.agents[0], car=w.cars.find(c=>c.driver==='civ');
    car.gone=false; car.x=a.x+3; car.z=a.z;
    car.speed=speed; car.pass=shift ? {shift} : null;
    w.hudTick();
  },[speed,shift]);
  for (const [speed,shift] of [[9,0],[.2,0],[0,1]]) {
    await nearbyCar(speed,shift);
    expect(!await page.isVisible('#bCar'), 'no prompt while driving, braking or sliding');
    await press('f');
    expect(await ev(()=>!window.__wetwire.agents[0].inCar), 'F cannot steal a moving car');
  }
  await nearbyCar(0);
  expect((await page.innerText('#bCar')).includes('STEAL'), 'a full stop allows theft');
  await click('#bCar');
  expect(await ev(()=>!!window.__wetwire.agents[0].inCar) && (await page.innerText('#bCar')).includes('EXIT'), 'button boards and changes to exit');
  await press('f');
  expect(await ev(()=>!window.__wetwire.agents[0].inCar), 'F disembarks');
  expect((await page.innerText('#bCar')).includes('ENTER'), 'an abandoned car can be entered again');
  await press('f');
  expect(await ev(()=>window.__wetwire.agents[0].inCar?.driver==='player'), 'F reclaims the parked car');
  await press('f');
  await press('h');
  await press('Escape');
  expect(await page.isVisible('#missionMenu'), 'Escape opens options from Wetwire');
  await press('h');
  await press('Escape');
  expect(!await page.isVisible('#missionMenu') && await page.isVisible('#hud.wired #bHack'), 'menu blocks orders and returns to Wetwire');
  expect(await page.isVisible('#bPause'), 'tactical pause survives menu');
  await press('h');
  await press('Space');
  await page.waitForFunction(()=>window.__wetwire.missionT>0);
  await press('Escape');
  const time=await ev(()=>window.__wetwire.missionT);
  expect(await page.isVisible('#controlGuide .keyGuide') && !await page.isVisible('#controlGuide .touchGuide'), 'Escape shows keyboard and mouse controls on desktop');
  expect(await ev(()=>document.activeElement.id === 'closeMenu' && getComputedStyle(document.activeElement).outlineStyle === 'none'), 'Resume has keyboard focus without a browser ring');
  await page.locator('#volume').fill('40');
  expect(await page.innerText('#soundLevel') === '40%', 'volume readout matches slider');
  await shot('menu');
  expect(await ev(()=>window.__wetwire.AU.on && window.__wetwire.AU.volume===.4), 'slider sets sound volume');
  await click('#bSnd');
  expect(await ev(()=>!window.__wetwire.AU.on), 'mute from options');
  const abort = await page.locator('#bAbort').boundingBox();
  await click('#bAbort');
  const confirm = await page.locator('#confirmAction').boundingBox();
  expect(confirm.y + confirm.height <= abort.y, 'a repeated tap cannot confirm abort');
  await press('Escape');
  expect(await page.isVisible('#bRestart') && await ev(()=>window.__wetwire.missionT)===time, 'cancel leaves mission frozen in menu');
  await ev(()=>{const w=window.__wetwire;w.SAVE.avail.push('laser');w.MS.captured.push('laser');w.agents[0].hp=1});
  await click('#bRestart');await click('#confirmAction');
  expect(await ev(()=>{const w=window.__wetwire;return w.MS.def.id==='courier' && w.agents[0].hp===w.agents[0].maxHp && !w.SAVE.avail.includes('laser')}), 'restart resets health and discards unbanked loot');
  await shot('play');
  await ev(()=>{const w=window.__wetwire;w.setPause(true);w.agents[2].dead=true;w.hudTick()});
  await page.waitForTimeout(1050);
  expect(initial===await roster() && await page.isVisible('.agent.dead .ecg') && !await page.isVisible('.agent.dead .hp i'),
    'last heartbeat replaces the health cells without resizing the squad');
  await shot('flatline');
  await press('Escape');await click('#bAbort');await click('#confirmAction');
  expect(await ev(()=>window.__wetwire.MS.end.res==='abort'), 'only a confirmed abort ends the contract');
};
