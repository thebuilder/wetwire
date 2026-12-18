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
  const before = await ev(() => window.__wetwire.SAVE.cash);
  await click('recruit');
  await click('candidate-2');
  expect(await ev(() => window.__wetwire.termUI.candidate.charges === 3), 'deck recruit comes with three charges');
  await page.waitForTimeout(500);
  await shot('recruit');
  await click('look+hair');
  await page.keyboard.press('Escape'); await frame();
  expect(await ev(cash => {
    const w=window.__wetwire;
    return !w.termUI.candidate && w.SAVE.cash===cash && w.SAVE.agents.length===4;
  },before), 'cancel leaves money and squad untouched');
  await click('recruit'); await click('look+hair');
  const hair = await ev(() => window.__wetwire.termUI.candidate.look.hair);
  await click('hire');
  expect(await ev(({before,hair}) => {
    const s=window.__wetwire.SAVE;
    return s.cash===before-3000 && s.agents.length===5 && !s.agents[4].deploy && s.agents[4].look.hair===hair;
  },{before,hair}), 'confirm hires the previewed reserve for 3000');
};
