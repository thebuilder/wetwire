// Exercise the actual terminal actions, mission settlement and save-file boundary.
export default async ({ page, ev, shot, expect }) => {
  const wait = () => page.waitForTimeout(200);
  const click = async id => {
    expect(await ev(key => window.__wetwire.term.click(key), id), 'can click ' + id);
    await wait();
  };
  const visible = id => ev(id => window.__wetwire.term.shown.some(r => r.id === id), id);
  const finish = async result => {
    await ev(result => {
      const w = window.__wetwire;
      w.startMission(w.MISSIONS[0]);
      w.endMission(result);
      w.showTerminal('research');
    }, result);
    await wait();
  };
  await ev(() => {
    const w=window.__wetwire;
    w.setFastEnd(true);
    w.SAVE.cash=40000;
    w.showTerminal('research');
  });
  await page.waitForFunction(() => window.__wetwire.term.shown.some(r => r.id === 'res-firmware'));
  expect(!await visible('res-deck2') && !await visible('res-cells'), 'only the roots are initially available');
  await page.waitForTimeout(600); await shot('start');
  await click('page-squad'); await click('slot2'); await click('pick-deck2');
  await click('research-firmware');
  expect(await ev(() => window.__wetwire.SAVE.cash===40000 && window.__wetwire.termUI.page==='research'), 'locked gear opens its prerequisite without spending credits');
  await click('fund');
  await click('res-loaders');
  expect(!await visible('fund'), 'only one project can be active');
  await finish('abort');
  expect(await ev(() => window.__wetwire.SAVE.res.left===1) && !await visible('res-deck2'), 'aborting does not finish research');
  await finish('fail');
  expect(await visible('res-deck2') && await visible('res-fastlink') && !await visible('res-cells'), 'firmware opens only its own branch without winning a contract');
  await click('res-deck2'); await click('fund'); await finish('win');
  await click('res-loaders'); await click('fund'); await finish('win');
  await click('res-mods2'); await click('fund'); await finish('win');
  await click('res-minigun'); await click('fund');
  expect(await ev(() => window.__wetwire.SAVE.res.left===1 && !window.__wetwire.SAVE.avail.includes('minigun')), 'minigun takes one mission');
  await page.waitForTimeout(600); await shot('tree');
  await finish('win');
  expect(await ev(() => window.__wetwire.SAVE.avail.includes('minigun')), 'weapon becomes available on completion');
  await click('page-squad'); await click('slot2'); await click('pick-deck2');
  const cash = await ev(() => window.__wetwire.SAVE.cash);
  await click('buy');
  expect(await ev(cash => {
    const s = window.__wetwire.SAVE;
    return s.cash===cash-3250 && s.agents[0].gear==='deck2' && s.agents[0].charges===5;
  },cash), 'researched deck replaces base deck with trade-in and five charges');
  await click('tab-mods'); await click('mod-arms'); await click('install'); await click('install');
  expect(!await visible('install') && await ev(cash => {
    const s = window.__wetwire.SAVE;
    return s.agents[0].mods.arms===2 && s.cash===cash-3250-2000-4000;
  },cash), 'V1 and V2 cost 6,000 together, V3 still locked');
  await click('page-research'); await click('res-mods3'); await click('fund');
  await finish('win');
  await click('page-squad'); await click('tab-mods'); await click('mod-arms');
  const beforeV3 = await ev(() => window.__wetwire.SAVE.cash);
  await click('install');
  expect(await ev(before => {
    const s = window.__wetwire.SAVE;
    return s.agents[0].mods.arms===3 && s.cash===before-7500;
  },beforeV3), 'one mission unlocks V3 and installation costs 7,500');
  expect(await ev(() => {
    const w = window.__wetwire;
    w.openFile(0);
    if (!w.SAVE.res.done.deck2 || !w.SAVE.res.done.mods3) return false;
    const pending = {...w.SAVE, cash:1234, res:{done:{mods2:true},active:'mods3',left:2}};
    localStorage.setItem('wetwire.save.v2.3', JSON.stringify(pending));
    w.openFile(2);
    if (w.SAVE.cash!==1234 || w.SAVE.res.left!==1 || w.SAVE.res.active!=='mods3') return false;
    const old = {...w.SAVE,done:{compound:true,halden:true}};
    delete old.researchTree;
    delete old.res;
    localStorage.setItem('wetwire.save.v2.2', JSON.stringify(old));
    w.openFile(1);
    const done = w.SAVE.res.done;
    return done.deck2 && done.mods2 && done.mods3 && !done.firmware;
  }), 'new progression persists and legacy saves keep existing unlocks');
};
