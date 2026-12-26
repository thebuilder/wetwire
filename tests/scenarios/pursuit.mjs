// Guards lose the squad and go back to work, and a handful of soft locks and exploits stay closed.
export default async ({ ev, page, expect, shot }) => {
  const start = id => ev(id => {
    const w = window.__wetwire;
    w.setFastEnd(true); w.startMission(w.MISSIONS.find(m => m.id === id)); w.endArrival?.();
  }, id);

  await start('archive');
  const hunt = await ev(() => {
    const w = window.__wetwire, g = w.people.find(p => p.fac === 'corp' && !p.holdPost && p.z > 56 && p.z < 66 && p.x < 60), home = [g.x, g.z];
    for (const p of w.people) if (p !== g && p.fac === 'corp') p.dead = p.seen = true;
    for (const a of w.agents) { a.hold = true; a.hp = a.maxHp = 1e6; }   // the relief team comes for them meanwhile
    // seen once in the hall, then the whole squad is back at the south wall
    const heard = [56, 90];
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

  // a split squad's middle can be inside a building, and a tower guard can't walk home
  await start('compound');
  const alarm = await ev(() => {
    const w = window.__wetwire, on = p => p.fac === 'corp' && !p.dead && p.kind === 'militia';
    w.agents.forEach((a, i) => { a.hold = true; a.hp = a.maxHp = 1e6; [a.x, a.z] = i < 2 ? [48, 60] : [48, 169]; });
    const roof = w.WORLD.towers.length ? w.people.filter(p => on(p) && p.elev) : [];
    let spot = null;
    for (let x = 60; x < 150 && !spot; x++) for (let z = 40; z < 100 && !spot; z++) {
      let solid = true;
      for (let i = -3; i <= 3 && solid; i++) for (let j = -3; j <= 3 && solid; j++) solid = !w.walk[(z + j) * w.GW + x + i];
      if (solid) spot = [x + .5, z + .5];
    }
    for (const p of w.people) if (on(p)) w.alertNpc(p, ...spot, 'alarm');
    for (let i = 0; i < 30 * 100; i++) w.step(1 / 30);
    const left = w.people.filter(p => on(p) && p.alerted && !p.searchT && w.time - p.seenT > 46);
    return { spot, stuck: left.length, roof: roof.length, jog: roof.filter(p => !p.dead && !p.alerted && p.walk > .3).length };
  });
  expect(alarm.spot && !alarm.stuck && !alarm.jog, 'nobody freezes on a spot they cannot reach ' + JSON.stringify(alarm));

  await start('deadair');
  const quiet = await ev(() => {
    const w = window.__wetwire, a = w.agents[0];
    for (const p of w.people) if (p.fac === 'corp') p.dead = p.seen = true;
    for (const c of w.WORLD.cams) c.off = 999;
    const shoot = id => { a.slots[0] = id; a.cur = 0; a.ammo[id] = { mag: 5, res: 0 }; a.reloadT = 0; a.fpoint = [a.x + 5, a.z]; a.fpointT = w.time + 1; for (let i = 0; i < 20; i++) w.step(1 / 30); return !!w.MS.lockdown; };
    return [shoot('silenced'), w.stats.shots, shoot('pistol')];
  });
  expect(!quiet[0] && quiet[1] > 0 && quiet[2], 'a silenced shot is not an alarm, a loud one is ' + quiet);

  await start('cryo');
  expect(await ev(() => {
    const w = window.__wetwire;
    for (const p of w.people) if (p.fac === 'corp') p.dead = p.seen = true;
    for (const c of w.WORLD.cams) c.off = 999;
    for (const a of w.agents) { a.hold = true; a.x = 59; a.z = 21; }
    for (let i = 0; i < 30 * 5; i++) w.step(1 / 30);
    return w.MS.rescued.length === 1 && !w.MS.lockdown;
  }), 'the team sent after the first rescue does not spoil a silent job');

  await start('warrens');
  await ev(() => { for (const s of window.__wetwire.MS.stashes) s.onBreak(); });
  expect(await ev(() => window.__wetwire.jackBlocked(window.__wetwire.target)) === 'IMMUNE TO MIND-JACK', 'a contract to kill cannot be jacked into a soft lock');
  await start('halden');
  const freed = await ev(() => {
    const w = window.__wetwire, T = w.target, a = w.agents[0];
    let cell = null;
    for (let z = 170; z < 195 && !cell; z++) for (let x = 100; x < 140 && !cell; x++) if (!w.walk[z * w.GW + x] && w.walk[z * w.GW + x - 1] && w.walk[z * w.GW + x - 2]) cell = [x + .4, z + .4];
    Object.assign(T, { x: cell[0], z: cell[1], fac: 'follower', state: 'follow', leader: a, slot: 1, path: null });
    for (const p of w.people) if (p.fac === 'corp') p.dead = p.seen = true;
    a.x = cell[0] - 6; a.z = cell[1];
    for (let i = 0; i < 30 * 5; i++) w.step(1 / 30);
    return Math.hypot(T.x - a.x, T.z - a.z);
  });
  expect(freed < 4, 'a follower jacked inside a planter gets out ' + freed);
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
    w.agents[0].slots[1] = 'uzi';
    w.agents[2].slots[1] = 'laser';
    w.agents[1].slots[1] = 'pistol';
    w.endMission('win');
    return w.SAVE.agents[0].loot?.includes('uzi') && !w.SAVE.agents[2].slots.includes('laser') && w.SAVE.agents[2].slots[0] === 'pistol';
  }), 'a looted weapon is marked as loot, and a laser goes to the lab');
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
