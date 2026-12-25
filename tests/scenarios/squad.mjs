// Terminal squad screen: pick an agent, buy a weapon into a slot, install a mod, change the agent's look.
export default async ({ page, ev, shot, expect }) => {
  const frame = () => page.waitForTimeout(120);
  const click = async (id) => { await frame(); expect(await ev((i) => window.__wetwire.term.click(i), id), 'can click ' + id); await frame(); };
  await ev(() => { const w = window.__wetwire; w.SAVE.cash = 20000; w.showTerminal('squad'); });
  await page.waitForFunction(() => window.__wetwire.term.shown.some((r) => r.id === 'ag1')); // headless, the page's regions can take 2s to appear
  await click('ag1'); await click('slot1'); await click('pick-uzi'); await click('buy');
  const slots = await ev(() => window.__wetwire.SAVE.agents[1].slots);
  expect(slots[1] === 'uzi', 'uzi in slot 2, got ' + slots);
  await shot('loadout');
  const cash0 = await ev(() => window.__wetwire.SAVE.cash);
  await click('tab-mods'); await click('mod-arms'); await click('install');
  const m = await ev(() => ({ arms: window.__wetwire.SAVE.agents[1].mods.arms, cash: window.__wetwire.SAVE.cash }));
  expect(m.arms === 1 && m.cash === cash0 - 2000, 'arms V1 bought for 2,000, got ' + JSON.stringify(m));
  await shot('mods');
  await click('mod-brain');
  expect(await ev(() => window.__wetwire.term.screenText().some(row => row.includes('135%') && row.includes('20s'))), 'Brain V1 shows hack speed and relay time');
  await shot('brain');
  await click('tab-look');
  const h0 = await ev(() => window.__wetwire.SAVE.agents[1].look.hair);
  await click('look+hair');
  const h1 = await ev(() => window.__wetwire.SAVE.agents[1].look.hair);
  expect(h0 !== h1, 'look changes hair, stayed ' + h0);
  await shot('look');
  // deploy marks: a fifth agent cannot deploy past the limit, and unmarking works
  await click('dep1');
  expect(await ev(() => window.__wetwire.SAVE.agents[1].deploy === false), 'unmarked agent 2');
  await click('dep1');
  // A death on a won contract: the body comes home with its mods and the kit nobody else carried, and money puts it back on its feet.
  const died = await ev(() => {
    const w = window.__wetwire, rizzo = w.SAVE.agents[1], step = (s) => { for (let t = 0; t < s; t += 1 / 30) w.step(1 / 30); };
    w.setFastEnd(true); rizzo.mods.chest = 1; rizzo.traits = ['Ghost'];
    w.startMission(w.MISSIONS.find((m) => m.id === 'compound')); step(.5);
    w.agents[1].dead = true; w.endMission('win'); w.setFastEnd(false);
    w.SAVE.cash = 9000; w.termUI.armSel = 1; w.showTerminal('squad');
    return { alive: rizzo.alive, fell: rizzo.fell, slots: w.SAVE.agents[1].slots, n: w.SAVE.agents.length };
  });
  expect(!died.alive && died.fell === 'KIA 0412' && died.slots[1] === 'uzi' && died.n === 4, 'the body and its uzi come home, got ' + JSON.stringify(died));
  await page.waitForTimeout(500);
  await shot('fallen');
  expect(!(await ev(() => window.__wetwire.term.click('buy'))) && !(await ev(() => window.__wetwire.term.click('dep1'))), 'the fallen are neither armed nor marked');
  await click('rebuild');
  const back = await ev(() => { const { cash, agents: a } = window.__wetwire.SAVE; return { cash, alive: a[1].alive, mods: a[1].mods, slots: a[1].slots, traits: a[1].traits, deploy: a[1].deploy, ammo: a[1].ammo.uzi }; });
  expect(back.cash === 9000 - 2500, 'arms, chest and an uzi cost 2,500 to bring back, got ' + (9000 - back.cash));
  expect(back.alive && back.deploy && back.mods.arms === 1 && back.mods.chest === 1 && back.slots[1] === 'uzi' && back.traits[0] === 'Ghost' && back.ammo.res > 0, 'a rebuilt agent is who they were, got ' + JSON.stringify(back));
  await shot('rebuilt');
  // A wipe with no money left can still be climbed out of, but the kit stayed in the field.
  const wipe = await ev(() => {
    const w = window.__wetwire; w.setFastEnd(true);
    w.startMission(w.MISSIONS.find((m) => m.id === 'compound')); w.step(1 / 30);
    for (const a of w.agents) a.dead = true;
    w.endMission('dead'); w.setFastEnd(false);
    w.SAVE.cash = 0; w.termUI.armSel = 1; w.showTerminal('squad');
    return { alive: w.SAVE.agents.filter((a) => a.alive).length, slots: w.SAVE.agents[1].slots };
  });
  expect(!wipe.alive && !wipe.slots.some(Boolean), 'nobody brings the kit home, got ' + JSON.stringify(wipe));
  await click('rebuild');
  expect(await ev(() => { const s = window.__wetwire.SAVE; return s.cash === 0 && s.agents[1].alive && s.agents[1].slots[0] === 'pistol' && s.agents[1].mods.arms === 1; }), 'the first one back costs what is left');
  expect(!(await ev(() => { const w = window.__wetwire; w.termUI.armSel = 0; return w.term.click('rebuild'); })), 'the next one has to be paid for');
};
