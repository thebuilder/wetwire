// Mouse orders with real clicks: the contract panel lets them through, a click beside the squad moves it, a click on a figure selects one. And the restock after a contract.
export default async ({ ev, page, shot, expect, log }) => {
  const start = () => ev(async () => {
    const w = window.__wetwire; w.setFastEnd(true);
    w.SAVE = JSON.parse(JSON.stringify(w.SAVE)); w.SAVE.agents.forEach((a) => a.deploy = a.alive);
    w.seed(1); w.startMission(w.MISSIONS.find((m) => m.id === 'compound')); w.setPause(true);
    // the camera is only there once a frame has drawn, which takes a while on software GL
    while (!Number.isFinite(w.aimAt(640, 360)[0])) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 300));
  });
  // where each figure stands on screen, in CSS pixels
  const figures = () => ev(() => {
    const w = window.__wetwire, s = [0, 0, 0], at = (x, y, z) => { w.toScreen(x, y, z, s); return [s[0], s[1]]; };
    return w.agents.map((a) => { const y = w.groundY(a.x, a.z); return { foot: at(a.x, y, a.z), waist: at(a.x, y + 0.9, a.z), head: at(a.x, y + 1.8, a.z) }; });
  });
  const squad = () => ev(() => { const w = window.__wetwire; return { sel: w.selected.size, paths: w.agents.filter((a) => a.path && a.path.length).length }; });
  const reset = () => ev(() => { const w = window.__wetwire; w.selected.clear(); w.agents.forEach((a) => { w.selected.add(a); a.path = null; }); });
  const click = async ([x, y]) => { await page.mouse.click(x, y); await page.waitForTimeout(30); };

  await start(); await reset();
  // Measure screen scale across the pixel-size change at wide zoom.
  const manual = await ev(async () => {
    const w = window.__wetwire, canvas = document.querySelector('#gl');
    const scale = () => w.pixelsPerMetre() * w.pixelScale();
    const start = scale(), origin = w.camT.clone();
    const project = () => {
      const out = [];
      w.toScreen(origin.x+5, 0, origin.z-1, out);
      return out;
    };
    const [x,y] = project(), r = canvas.getBoundingClientRect();
    let drift = 0;
    const frame = async () => {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const [px,py] = project();
      drift = Math.max(drift, Math.hypot(px-x, py-y));
    };
    const wheel = deltaY => canvas.dispatchEvent(new WheelEvent('wheel', {
      deltaY, cancelable:true, clientX:r.left+x*r.width/canvas.width, clientY:r.top+y*r.height/canvas.height,
    }));
    const settle = async target => {
      for (let i=0; i<60 && Math.abs(scale()-target)>.001; i++) await frame();
      return scale();
    };
    wheel(100);
    await frame();
    const first = scale(), wide = await settle(start*.8);
    wheel(-10);
    const fine = await settle(start*.82);
    wheel(-90);
    const restored = await settle(start);
    return {start,first,wide,fine,restored,drift,centered:w.camT.distanceTo(origin)<1e-6,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches};
  });
  expect(manual.reduced ? manual.first===manual.wide : manual.wide<manual.first && manual.first<manual.start,
    'wheel zoom eases while paused and respects reduced motion');
  expect(manual.drift<1, 'wheel zoom keeps the world point under the cursor throughout the animation, drift '+manual.drift);
  expect(Math.abs(manual.wide/manual.start-.8)<.001 && Math.abs(manual.fine/manual.start-.82)<.001 &&
    manual.restored===manual.start && manual.centered, 'reversing at the same point restores the original camera and scale');

  // the panel has no buttons, so a click on it is an order to the ground beneath
  const box = await ev(() => { const r = document.querySelector('#contractP').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
  const inPanel = [Math.round((box[0] + box[2]) / 2), Math.round((box[1] + box[3]) / 2)];
  const under = await ev(([x, y]) => document.elementFromPoint(x, y).id, inPanel);
  expect(under !== 'contractP' && !(await ev(([x, y]) => !!document.elementFromPoint(x, y).closest('#contractP'), inPanel)), 'the panel lets the cursor through, got ' + under);
  await click(inPanel);
  let q = await squad();
  log('click on the contract panel at ' + inPanel + ': ' + JSON.stringify(q));
  expect(q.sel === 4 && q.paths === 4, 'a click on the contract panel moves all four, got ' + JSON.stringify(q));

  // beside the squad, past the figure but inside the old 20 px grab: a move for all four
  await reset();
  const f = await figures(), left = f.reduce((m, a) => a.waist[0] < m.waist[0] ? a : m), beside = [Math.round(left.waist[0] - 14), Math.round(left.waist[1])];
  await click(beside);
  q = await squad();
  log('click 14 px beside the squad: ' + JSON.stringify(q));
  expect(q.sel === 4 && q.paths === 4, 'a click beside the squad moves all four, got ' + JSON.stringify(q));
  await page.mouse.move(640, 360); await page.waitForTimeout(600);   // past the double click

  // a click anywhere on a figure selects that one, head, waist or boots, at the default zoom and the widest
  for (const zoom of [null, 4]) {
    if (zoom != null) { await ev((z) => { const w = window.__wetwire; w.CFG.zoom = z; w.resize(); }, zoom); await page.waitForTimeout(300); }
    const parts = ['head', 'waist', 'foot'];
    for (const part of parts) {
      await reset();
      const fig = await figures(), pt = fig[1][part];
      await click([Math.round(pt[0]), Math.round(pt[1])]);
      q = await squad();
      expect(q.sel === 1 && q.paths === 0, 'zoom ' + zoom + ', a click on the ' + part + ' selects one, got ' + JSON.stringify(q) + ' at ' + pt);
      expect(await ev(() => { const w = window.__wetwire; return w.selected.has(w.agents[1]); }), 'zoom ' + zoom + ', the one clicked, ' + part);
      await page.mouse.move(640, 360); await page.waitForTimeout(350);
    }
  }
  await ev(() => { const w = window.__wetwire; w.CFG.zoom = 2; w.resize(); w.setPause(false); });

  // a heavy weapon can't be put away: on show while it's selected, gone when the other slot is
  for (const id of ['minigun', 'flamer', 'launcher']) {
    await start();
    const held = await ev((id) => {
      const w = window.__wetwire, a = w.agents[0], step = () => { for (let i = 0; i < 6; i++) w.step(1 / 30); return a.armed; };
      a.slots = [id, 'pistol']; a.cur = 0; a.ammo[id] = { mag: 1, res: 0 };
      const big = step(); a.cur = 1; const small = step(); a.cur = 0; step();
      for (const o of w.agents) if (o !== a) o.x += 6;
      a.yaw = 1.2;
      return { big, small };
    }, id);
    log(id + ' carried ' + JSON.stringify(held));
    expect(held.big === 1 && held.small === 0, 'the ' + id + ' stays out and the pistol goes away, got ' + JSON.stringify(held));
    await page.waitForTimeout(500); await shot(id + '-carried');
    await ev(() => { window.__wetwire.agents[0].aim = 1; });
    await page.waitForTimeout(500); await shot(id + '-aim');
    await ev(() => window.__wetwire.setPause(false));
  }

  // everything is full for the next contract, however the last one ended. The pistol is free, a paid gun shows on the bill.
  const r = await ev(() => {
    const w = window.__wetwire, out = {};
    for (const end of ['win', 'fail', 'abort']) {
      w.SAVE = JSON.parse(JSON.stringify(w.SAVE));
      w.seed(1); w.startMission(w.MISSIONS.find((m) => m.id === 'compound'));
      const a = w.agents[0]; a.slots = ['pistol', 'uzi']; a.ammo = { pistol: { mag: 4, res: 0 }, uzi: { mag: 7, res: 20 } };
      w.agents[1].ammo.pistol = { mag: 2, res: 9 };
      const dead = w.agents[3]; dead.dead = true;
      w.endMission(end);
      const rec = w.SAVE.agents.find((x) => x.name === a.name);
      out[end] = { pistol: rec.ammo.pistol, uzi: rec.ammo.uzi, other: w.SAVE.agents.find((x) => x.name === w.agents[1].name).ammo.pistol, bill: w.MS.end.rows.find((x) => x[0].startsWith('Restock')) };
      w.SAVE.agents.forEach((x) => { x.alive = true; x.deploy = true; });
      a.slots = ['pistol', null];
    }
    // and the next contract deploys with it
    const rec = w.SAVE.agents[0]; rec.slots = ['pistol', 'uzi']; rec.ammo = { pistol: { mag: 1, res: 0 }, uzi: { mag: 7, res: 20 } };
    w.seed(1); w.startMission(w.MISSIONS.find((m) => m.id === 'compound')); w.endMission('win');
    w.seed(1); w.startMission(w.MISSIONS.find((m) => m.id === 'courier'));
    out.next = w.agents.map((a) => a.ammo.pistol);
    out.nextUzi = w.agents[0].ammo.uzi;
    w.endMission('abort');
    // no money: the gun stays as it was left, the deck too, and the ledger says so
    rec.gear = 'deck'; rec.ammo.uzi = { mag: 7, res: 20 }; w.SAVE.cash = 0;
    w.seed(1); w.startMission(w.MISSIONS.find((m) => m.id === 'compound')); w.agents[0].charges = 1; w.endMission('abort');
    out.broke = { uzi: rec.ammo.uzi, charges: rec.charges, cash: w.SAVE.cash, rows: w.MS.end.rows };
    // the real debrief, with enough for the gun and not for the deck
    rec.ammo.uzi = { mag: 7, res: 20 }; w.SAVE.cash = 320; w.setFastEnd(false);
    w.seed(1); w.startMission(w.MISSIONS.find((m) => m.id === 'compound')); w.endMission('abort');
    return out;
  });
  await page.waitForTimeout(800);
  const debrief = await ev(() => window.__wetwire.term.screenText().join('\n'));
  await ev(() => { const w = window.__wetwire; w.term.click('continue'); });
  log('after a job: ' + JSON.stringify(r.win));
  const { next, nextUzi, broke, ...ends } = r;
  log('next contract deploys with ' + next.map((a) => a.mag + '/' + a.res).join(' ') + ', uzi ' + nextUzi.mag + '/' + nextUzi.res);
  expect(next.length === 4 && next.every((a) => a.mag === 13 && a.res === 52), 'all four deploy with full pistols, got ' + JSON.stringify(next));
  expect(nextUzi.mag === 50 && nextUzi.res === 200, 'the uzi deploys full, got ' + JSON.stringify(nextUzi));
  for (const [end, x] of Object.entries(ends)) {
    expect(x.pistol.mag === 13 && x.pistol.res === 52 && x.other.mag === 13 && x.other.res === 52, end + ': pistols are full, got ' + JSON.stringify(x));
    expect(x.uzi.mag === 50 && x.uzi.res === 200, end + ': a paid gun is full, got ' + JSON.stringify(x));
    expect(x.bill && x.bill[1] === -268, end + ': 223 uzi rounds on the bill, got ' + JSON.stringify(x.bill));
  }
  log('broke: ' + JSON.stringify(broke));
  expect(broke.uzi.mag === 7 && broke.uzi.res === 20 && broke.charges === 1 && broke.cash === 0, 'no money buys nothing, got ' + JSON.stringify(broke));
  expect(broke.rows.some((x) => x[0] === 'No funds to restock // UZI, DECK'), 'the ledger names what is short, got ' + JSON.stringify(broke.rows));
  expect(/RESTOCK \/\/ AMMO AND CHARGES/.test(debrief) && /NO FUNDS TO RESTOCK/.test(debrief), 'the debrief shows the bill and the shortage, got ' + debrief);
};
