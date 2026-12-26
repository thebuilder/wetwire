// What a place sounds like under the music, and the squad's own handling sounds.
export default async ({ page, ev, expect }) => {
  // every start of a loop of music, with where in the song it begins
  await page.evaluate(() => {
    const real = AudioBufferSourceNode.prototype.start;
    window.starts = [];
    AudioBufferSourceNode.prototype.start = function (at = 0, from = 0) { if (this.buffer?.duration > 60) window.starts.push({ s: this, origin: at - from, song: this.buffer }); return real.call(this, at, from); };
  });
  await ev(() => window.__wetwire.setSound(true));
  await page.waitForFunction(() => window.__wetwire.AU.loaded);
  const copies = () => ev(() => { const a = window.__wetwire.AU; return window.starts.filter((x) => x.song === a.buf.infiltration).map((x) => x.origin); });
  await ev(() => { const w = window.__wetwire; window.starts.length = 0; w.startMission(w.MISSIONS[0]); w.endArrival?.(); });
  await page.waitForFunction(() => window.__wetwire.missionT > 0.5);
  expect((await copies()).length === 1, 'a contract starts its song once, got ' + await copies());
  // sound still loading at the start: the song plays alone first, and the layers join where it is
  await ev(() => { const w = window.__wetwire; w.setPause(true); w.playMusic('theme', 0.05); window.starts.length = 0; w.playMusic('infiltration', 0.05); });
  await page.waitForTimeout(700);
  await ev(() => window.__wetwire.playSet('sneak', 0));
  const [alone, layered] = await copies();
  expect(Math.abs(alone - layered) < 0.01, 'the layers join the song in step, off by ' + (layered - alone));
  await ev(() => window.__wetwire.showTerminal('contracts'));
  const bed = () => ev(() => window.__wetwire.bedNow()?.name ?? null);
  expect(await bed() === null, 'the menus have no background');
  for (const [id, want] of [['compound', 'rain'], ['varga', 'city'], ['archive', 'vault']]) {
    await ev((id) => { const w = window.__wetwire; w.startMission(w.MISSIONS.find((m) => m.id === id)); }, id);
    expect(await bed() === want, `${id} sounds like ${want}, got ${await bed()}`);
  }
  await page.waitForFunction(() => window.__wetwire.bedNow().gain > 0.4, null, { timeout: 15000 });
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
