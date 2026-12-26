// What a place sounds like under the music, and the squad's own handling sounds.
export default async ({ page, ev, expect }) => {
  await ev(() => window.__wetwire.setSound(true));
  await page.waitForFunction(() => window.__wetwire.AU.loaded);
  const bed = () => ev(() => window.__wetwire.bedNow()?.name ?? null);
  expect(await bed() === null, 'the menus have no background');
  for (const [id, want] of [['compound', 'rain'], ['varga', 'city'], ['archive', 'vault']]) {
    await ev((id) => { const w = window.__wetwire; w.startMission(w.MISSIONS.find((m) => m.id === id)); }, id);
    expect(await bed() === want, `${id} sounds like ${want}, got ${await bed()}`);
  }
  await page.waitForFunction(() => window.__wetwire.bedNow().gain > 0.5, null, { timeout: 15000 });
  const heard = await ev(() => {
    const w = window.__wetwire, a = w.agents[0], id = a.slots[a.cur] || 'pistol', heard = [];
    w.setPause(true);
    w.AU.act = new Proxy({}, { set: (o, k, v) => { if (v > (o[k] || 0)) heard.push(k); o[k] = v; return true; } });
    w.camT.set(a.x, 0, a.z);
    a.slots[a.cur] = id;
    const run = (name, before) => { heard.length = 0; before(); for (let i = 0; i < 12; i++) w.step(1 / 30); return heard.includes(name) ? null : name; };
    const missed = [
      run('reload', () => { a.ammo[id] = { mag: 0, res: 20 }; dispatchEvent(new KeyboardEvent('keydown', { key: 'r' })); }),
      run('pickup', () => { a.reloadT = 0; w.pickups.push({ id, x: a.x, z: a.z, mag: 5, res: 5, spin: 0, cool: 0 }); }),
      run('crate', () => { a.ammo[id] = { mag: 1, res: 0 }; w.pickups.push({ id: 'supplies', x: a.x, z: a.z, uses: 9, prop: {}, mag: 0, res: 0, spin: 0 }); }),
      run('dry', () => { a.slots = [id, null]; a.cur = 0; a.ammo[id] = { mag: 0, res: 0 }; dispatchEvent(new KeyboardEvent('keydown', { key: 'r' })); }),
    ];
    return missed.filter(Boolean);
  });
  expect(!heard.length, 'handling sounds play, missed ' + heard.join(' '));
  await ev(() => window.__wetwire.showTerminal('contracts'));
  expect(await bed() === null, 'the background stops in the menus');
};
