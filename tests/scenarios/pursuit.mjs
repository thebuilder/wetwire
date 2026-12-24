// Guards lose the squad and go back to work, and a handful of soft locks and exploits stay closed.
export default async ({ ev, page, expect, shot }) => {
  const start = id => ev(id => {
    const w = window.__wetwire;
    w.setFastEnd(true); w.startMission(w.MISSIONS.find(m => m.id === id)); w.endArrival?.();
  }, id);

  await start('archive');
  const hunt = await ev(() => {
    const w = window.__wetwire, g = w.people.find(p => p.fac === 'corp' && !p.holdPost && p.z > 60 && p.x < 60), home = [g.x, g.z];
    for (const p of w.people) if (p !== g && p.fac === 'corp') p.dead = p.seen = true;
    for (const a of w.agents) a.hold = true;
    // seen once in the hall, then the whole squad is back at the south wall
    const heard = [48, 58];
    w.alertNpc(g, ...heard, 'heard');
    let searched = false, nearest = 1e9, calm = 0, cone = 0;
    for (let i = 0; i < 30 * 60 && !calm; i++) {
      w.step(1 / 30);
      if (g.searchT) { searched = true; cone++; }
      for (const a of w.agents) nearest = Math.min(nearest, Math.hypot(a.x - g.x, a.z - g.z));
      if (!g.alerted) calm = i / 30;
    }
    for (let i = 0; i < 30 * 30; i++) w.step(1 / 30);
    return { searched, calm, cone, nearest, back: Math.hypot(g.x - home[0], g.z - home[1]), wary: g.wary, lockdown: !!w.MS.lockdown };
  });
  expect(hunt.searched && hunt.calm > 10 && hunt.calm < 45, 'a guard who finds nobody searches, then stands down ' + JSON.stringify(hunt));
  expect(hunt.back < 2 && hunt.wary, 'and walks back to the post, warier');
  expect(hunt.nearest > 12, 'without knowing where the squad really is');

  await start('deadair');
  const quiet = await ev(() => {
    const w = window.__wetwire, a = w.agents[0];
    for (const p of w.people) if (p.fac === 'corp') p.dead = p.seen = true;
    for (const c of w.WORLD.cams) c.off = 999;
    const shoot = id => { a.slots[0] = id; a.cur = 0; a.ammo[id] = { mag: 5, res: 0 }; a.reloadT = 0; a.fpoint = [a.x + 5, a.z]; a.fpointT = w.time + 1; for (let i = 0; i < 20; i++) w.step(1 / 30); return !!w.MS.lockdown; };
    return [shoot('silenced'), w.stats.shots, shoot('pistol')];
  });
  expect(!quiet[0] && quiet[1] > 0 && quiet[2], 'a silenced shot is not an alarm, a loud one is ' + quiet);

  await start('warrens');
  expect(await ev(() => window.__wetwire.jackBlocked(window.__wetwire.target)) === 'IMMUNE TO MIND-JACK', 'a contract to kill cannot be jacked into a soft lock');
  await start('halden');
  expect(await ev(() => window.__wetwire.jackBlocked(window.__wetwire.target)) === '', 'Halden still can');

  await start('airfield');
  expect(await ev(() => {
    const w = window.__wetwire, v = w.MS.vtol;
    v.stall = 5;
    for (let i = 0; i < 30 * 6; i++) w.step(1 / 30);
    return !(v.stall > 0);
  }), 'a grounded VTOL reboots');

  // loot is worth using, not selling
  expect(await ev(() => {
    const w = window.__wetwire;
    w.openFile(0); w.SAVE.res = { done: {}, active: null, left: 0 };
    w.startMission(w.MISSIONS[0]);
    w.agents[0].slots[1] = 'laser';
    w.agents[1].slots[1] = 'pistol';
    w.endMission('win');
    return w.SAVE.agents[0].loot?.includes('laser') && !w.SAVE.agents[2].loot?.length;
  }), 'a looted weapon is marked as loot');
  await ev(() => { const w = window.__wetwire; w.showTerminal('squad'); w.termUI.sqSel = 0; w.termUI.sqTab = 'gear'; w.termUI.slotSel = 1; });
  await page.waitForFunction(() => window.__wetwire.term.where('sell'));
  const cash = await ev(() => { const w = window.__wetwire; const c = w.SAVE.cash; w.term.click('sell'); return [c, w.SAVE.cash]; });
  expect(cash[0] === cash[1], 'and has no resale value ' + cash);

  // restarting before the debrief arrives must not end the new attempt
  await ev(() => {
    const w = window.__wetwire;
    w.setFastEnd(false);
    w.startMission(w.MISSIONS.find(m => m.id === 'severance'));
    w.endMission('fail');
    w.startMission(w.MISSIONS.find(m => m.id === 'severance'));
  });
  await page.waitForTimeout(3000);
  expect(await ev(() => window.__wetwire.state === 'play' && !!window.__wetwire.MS.def), 'a restart cancels the old debrief');
  await ev(() => { const w = window.__wetwire; for (const a of w.agents) a.z -= 14; w.setObj('kill', 'fail'); });
  await shot('retry');
  await page.click('#bRetry');
  expect(await ev(() => window.__wetwire.state === 'play' && window.__wetwire.MS.objs[0].st === 'open'), 'a lost objective restarts from the HUD');
  await ev(() => window.__wetwire.setFastEnd(true));
};
