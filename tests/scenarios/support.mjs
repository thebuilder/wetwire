// Lasting heat and hired help: heat follows the company, brings more guards and can be paid down; hires are spent on deploying, and a restart gives them back.
export default async ({ ev, page, shot, expect, log }) => {
  const heat = await ev(() => {
    const w = window.__wetwire; w.setFastEnd(true);
    const guards = (heat) => { w.SAVE = w.bot.squadFor('archive').save; w.SAVE.heat = heat; w.seed(4); w.startMission(w.MISSIONS.find((m) => m.id === 'archive')); return w.people.filter((p) => p.fac === 'corp').length; };
    const calm = guards(0), hot = guards(60);
    // two civilians and a loud job
    w.stats.civ = 2; w.stats.cops = 0; w.setHeatPeak(90);
    w.endMission('fail'); const after = w.SAVE.heat;
    guards(60); w.endMission('fail'); const quiet = w.SAVE.heat;
    guards(60); w.endMission('abort'); const recalled = w.SAVE.heat;
    return { calm, hot, after, quiet, recalled };
  });
  log('guards ' + heat.calm + ' calm, ' + heat.hot + ' at 60. Heat 60 goes to ' + heat.after + ' loud, ' + heat.quiet + ' quiet, ' + heat.recalled + ' recalled');
  expect(heat.hot === heat.calm + 4, 'lockdown posts four more guards');
  expect(heat.after === 86, 'a loud job with two dead civilians takes 60 to 86, got ' + heat.after);
  expect(heat.quiet === 50 && heat.recalled === 60, 'a quiet job cools by 10 and a recall by nothing');

  await ev(() => { const w = window.__wetwire; w.SAVE = w.bot.squadFor('archive').save; w.SAVE.done.varga = true; w.SAVE.heat = 62; w.SAVE.cash = 40000; w.openPage('contracts'); w.showTerminal('contracts'); });
  await page.waitForTimeout(400);
  const page1 = await ev(async () => {
    const w = window.__wetwire, wait = () => new Promise((r) => setTimeout(r, 250)), out = [];
    for (const id of ['cool', 'hire-team', 'hire-mortar', 'hire-insider', 'hire-insider']) { w.term.click(id); await wait(); out.push(w.SAVE.cash); }
    return { out, heat: w.SAVE.heat, hired: Object.keys(w.SAVE.hired).join(' '), text: [].concat(w.term.screenText()).join(' ') };
  });
  log('account ' + page1.out.join(' '));
  await shot('contracts');
  expect(page1.heat === 49 && page1.out.join(' ') === '38050 32050 23050 18050 23050', 'lying low and hiring cost what they say, and a second click refunds');
  expect(page1.hired === 'team mortar' && page1.text.includes('MORTAR HIRED'), 'the page shows who is hired');

  const field = await ev(() => {
    const w = window.__wetwire; w.seed(2); w.startMission(w.MISSIONS.find((m) => m.id === 'bridge')); w.endArrival?.();
    for (let i = 0; i < 30; i++) w.step(1 / 30); w.hudTick();
    const a = w.agents[0], far = w.callStrike(a.x, a.z - 40);
    return { team: w.people.filter((p) => p.hired && p.fac === 'follower').length, left: Object.keys(w.SAVE.hired).length, far, strikes: w.MS.hired.mortar, button: !document.querySelector('#bStrike').hidden };
  });
  expect(field.team === 2 && field.left === 0 && field.button, 'the hires are in the field and spent');
  expect(!field.far && field.strikes === 2, 'a strike out of reach is refused');
  // Aimed with the key, called with a click.
  await page.evaluate(() => window.__wetwire.setPause(true)); await page.waitForTimeout(400);
  await page.keyboard.press('t'); await page.mouse.move(420, 300); await page.waitForTimeout(300);
  await shot('aim');
  await page.mouse.click(420, 300); await page.waitForTimeout(100);
  const hit = await ev(() => {
    const w = window.__wetwire; w.setPause(false); const s = w.MS.strikes[0]; if (!s) return null;
    const left = w.MS.hired.mortar, foes = [0, 1, 2].map((i) => w.militia(s.x + i, s.z, 'uzi', {}));
    for (let i = 0; i < 90; i++) w.step(1 / 30); const early = foes.filter((p) => p.dead).length;
    for (let i = 0; i < 120; i++) w.step(1 / 30);
    return { left, early, dead: foes.filter((p) => p.dead).length, over: !w.MS.strikes.length };
  });
  expect(hit, 'T and a click call the strike');
  expect(hit.left === 1 && hit.early === 0 && hit.dead === 3 && hit.over, 'the shells take their time, then clear the spot: ' + JSON.stringify(hit));
  const back = await ev(() => { const w = window.__wetwire; w.restartMission(w.MS.checkpoint); return w.MS.hired.mortar === 2 && w.people.filter((p) => p.hired).length === 2; });
  expect(back, 'a restart brings the hires back');
  const blind = await ev(() => { const w = window.__wetwire; w.SAVE.hired = { insider: 1 }; w.startMission(w.MISSIONS.find((m) => m.id === 'severance')); return w.WORLD.cams.every((c) => c.off > 1e6) && w.turrets.every((t) => t.disabledUntil > 1e6) && w.WORLD.cams.length > 0; });
  expect(blind, 'an insider shuts down cameras and sentries');
};
