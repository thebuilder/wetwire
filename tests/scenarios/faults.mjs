// Faults found by playing, kept fixed: Halden's soft-lock with her guards alive, agents jogging on the spot, edge scrolling, the deck pips.
export default async ({ ev, page, shot, expect, log }) => {
  // Six followers are a shared threshold, not a cost per escort.
  const quiet = await ev(() => {
    const w=window.__wetwire;
    const hold = {do:'call', fn:()=>{ for (const a of w.agents) a.hold=true; }};
    const route = w.bot.BOTPLANS.halden.win.phases.filter(p=>p.name!=='lab coat 7');
    return w.bot.run('halden', {name:'six followers', phases:[hold,...route]}, {seed:1});
  });
  expect(quiet.result==='win' && quiet.stats.asset && quiet.stats.jacked===9 && !quiet.stats.shots && quiet.firstAlert==null,
    'six civilians, both escorts and Halden earn her pass without a shot');
  const halden = await ev(() => {
    const w = window.__wetwire, bot = w.bot, plan = { name: 'jack her', expect: ['win', 'fail'], phases: [{ do: 'jack', name: 'halden', timeout: 60 }, { do: 'extract', name: 'pad', timeout: 150 }] };
    return [1, 2, 3, 4, 5].map((seed) => { const r = bot.run('halden', plan, { seed }); return { seed, result: r.result, t: Math.round(r.t), lost: r.objectives.some((o) => o.id === 'kill' && o.st === 'fail'), stuck: r.stuckPhase }; });
  });
  log('jacked with her guards alive: ' + halden.map((r) => r.result + ' ' + r.t + ' s').join(', '));
  for (const r of halden) {
    expect(r.result !== 'timeout', 'seed ' + r.seed + ' ends, got ' + JSON.stringify(r));
    expect(r.result !== 'fail' || r.lost, 'seed ' + r.seed + ' fails on her death, got ' + JSON.stringify(r));
  }

  // Random move orders on Varga, nobody dies, four runs. An agent with a live path and the walk on who stays within 1 m for 4 s is jogging on the spot,
  // and anyone with a live path after 60 s is lost, however far he strides back and forth. The bot isn't involved, it hides this.
  for (const [seed, rng] of [[7, 12345], [3, 999], [11, 424242], [21, 777]]) {
    const scan = await ev(([seed, rng]) => {
      const w = window.__wetwire, A = () => w.agents;
      w.setFastEnd(true); w.seed(seed); w.SAVE = w.bot.squadFor('varga').save; w.startMission(w.MISSIONS.find((m) => m.id === 'varga')); w.setPause(true);
      const [x0, z0, x1, z1] = w.LEVEL.bounds; let s = rng, orders = 0; const jog = [], lost = [], behind = [];
      const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
      for (let k = 0; k < 40 && w.state === 'play'; k++) {
        let x, z, tries = 0;
        do { x = x0 + 6 + rnd() * (x1 - x0 - 12); z = z0 + 6 + rnd() * (z1 - z0 - 12); } while (++tries < 200 && !w.walk[Math.floor(x) + Math.floor(z) * w.GW]);
        w.cmdMove(x, z, true); orders++;
        const hist = A().map(() => []), flagged = new Set();
        for (let i = 0; i < 1800 && w.state === 'play' && A().some((a) => a.path && a.path.length); i++) {
          A().forEach((a) => { a.hp = a.maxHp = 1e5; });
          w.step(1 / 30);
          if (i % 30) continue;
          A().forEach((a, j) => {
            const h = hist[j]; h.push({ x: a.x, z: a.z, on: a.walk > 0.3 && !!(a.path && a.path.length) && !a.inCar }); if (h.length > 5) h.shift();
            if (h.length === 5 && h.every((q) => q.on) && !flagged.has(j) && Math.hypot(h[0].x - h[4].x, h[0].z - h[4].z) < 1) { flagged.add(j); jog.push(a.name + ' at ' + a.x.toFixed(1) + ',' + a.z.toFixed(1) + ' order ' + k); }
          });
        }
        for (const a of A()) {
          if (a.path && a.path.length) lost.push(a.name + ' at ' + a.x.toFixed(1) + ',' + a.z.toFixed(1) + ' order ' + k);
          else if (Math.hypot(a.x - x, a.z - z) > 6) behind.push(a.name + ' at ' + a.x.toFixed(1) + ',' + a.z.toFixed(1) + ' order ' + k + ' to ' + x.toFixed(0) + ',' + z.toFixed(0));
        }
      }
      const st = w.state; w.endMission('abort'); w.setFastEnd(false);
      return { orders, st, jog, lost, behind };
    }, [seed, rng]);
    log('Varga seed ' + seed + '/' + rng + ', ' + scan.orders + ' orders: ' + scan.jog.length + ' jogging, ' + scan.lost.length + ' still walking at 60 s, ' + scan.behind.length + ' stopped short');
    expect(scan.orders === 40 && scan.st === 'play', 'all 40 orders ran, got ' + scan.orders + ' ' + scan.st);
    expect(!scan.jog.length, 'nobody jogs on the spot: ' + scan.jog.join('; '));
    expect(!scan.lost.length, 'nobody is still walking 60 s after an order: ' + scan.lost.join('; '));
    expect(!scan.behind.length, 'nobody stops short of an order: ' + scan.behind.join('; '));
  }

  // An order into a pile of wrecks ends beside it, and a path that truly can't be walked ends too.
  const stuck = await ev(() => {
    const w = window.__wetwire;
    w.setFastEnd(true); w.seed(7); w.SAVE = w.bot.squadFor('compound').save; w.startMission(w.MISSIONS.find((m) => m.id === 'compound')); w.setPause(true);
    w.people.filter((p) => p.fac === 'corp').forEach((p) => { p.dead = true; });
    const A = w.agents, a = A[0], x = a.x, z = a.z - 14;
    for (const [dx, dz] of [[0, 0], [2.2, 0.5], [-2.2, -0.5], [0.5, 4], [-1.5, 4.5], [1, -4.5]]) { const c = w.mkCarAt('sedan', x + dx, z + dz, 0.2, {}); c.wreck = 1; }
    w.cmdMove(x, z, true);
    let i = 0; for (; i < 450 && A.some((q) => q.path && q.path.length); i++) w.step(1 / 30);
    const pile = { t: +(i / 30).toFixed(1), near: A.map((q) => +Math.hypot(q.x - x, q.z - z).toFixed(1)) };
    const cells = []; const cx = Math.floor(a.x), cz = Math.floor(a.z);
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (Math.max(Math.abs(u), Math.abs(v)) === 3) { const c = (cz + v) * w.GW + cx + u; if (w.walk[c] === 1) { w.walk[c] = 0; cells.push(c); } }
    A.forEach((q) => { if (q !== a) { q.path = null; q.x += 8; q.z += 8; } });
    a.path = [{ x: a.x + 10, z: a.z + 10 }]; a.run = true;
    let j = 0; for (; j < 300 && a.path && a.path.length; j++) w.step(1 / 30);
    for (let k = 0; k < 15; k++) w.step(1 / 30);
    const wall = { t: +(j / 30).toFixed(1), walk: +a.walk.toFixed(2), path: !!(a.path && a.path.length) };
    for (const c of cells) w.walk[c] = 1;
    // Fenced in by wrecks nose to tail, an ordered agent climbs out
    const ox = a.x, oz = a.z, ring = [];
    for (let k = 0; k < 10; k++) { const t = k / 10 * Math.PI * 2, c = w.mkCarAt('sedan', ox + Math.sin(t) * 5.5, oz + Math.cos(t) * 5.5, t + Math.PI / 2, {}); c.wreck = 1; ring.push(c); }
    A.forEach((q) => { if (q !== a) q.dead = true; }); w.cmdMove(ox, oz + 16, true);
    let m = 0; for (; m < 600 && a.path && a.path.length; m++) w.step(1 / 30);
    const fence = { t: +(m / 30).toFixed(1), out: +Math.hypot(a.x - ox, a.z - oz).toFixed(1), left: +Math.hypot(a.x - ox, a.z - oz - 16).toFixed(1) };
    w.endMission('abort'); w.setFastEnd(false);
    return { pile, wall, fence };
  });
  expect(stuck.fence.out > 8 && stuck.fence.left < 4, 'an agent fenced in by wrecks climbs out: ' + JSON.stringify(stuck.fence));
  log('wreck pile ' + JSON.stringify(stuck.pile) + ', walled in ' + JSON.stringify(stuck.wall));
  expect(stuck.pile.t < 14 && stuck.pile.near.every((d) => d < 9), 'the squad ends beside the pile: ' + JSON.stringify(stuck.pile));
  expect(!stuck.wall.path && stuck.wall.t < 5 && stuck.wall.walk < 0.3, 'a walled in agent stops and stands: ' + JSON.stringify(stuck.wall));

  // Real cursor, so the frame loop reads it. Paused, the sim stands still and the camera still pans.
  await ev(() => { const w = window.__wetwire; w.SAVE.agents.forEach((a) => a.deploy = a.alive); w.seed(1); w.startMission(w.MISSIONS.find((m) => m.id === 'compound')); w.setPause(true); });
  const cam = () => ev(() => [window.__wetwire.camT.x, window.__wetwire.camT.z]);
  const moved = async (x, y) => { await page.mouse.move(640, 360); const a = await cam(); await page.mouse.move(x, y); await page.waitForTimeout(1000); await page.mouse.move(640, 360); const c = await cam(); return [c[0] - a[0], c[1] - a[1]]; };
  const yaw = await ev(() => window.__wetwire.camYawV), right = [Math.cos(yaw), -Math.sin(yaw)], up = [-Math.sin(yaw), -Math.cos(yaw)];
  const along = (d, v) => d[0] * v[0] + d[1] * v[1];
  const e = { centre: await moved(640, 360), right: await moved(1279, 400), left: await moved(0, 400), top: await moved(640, 0), bottom: await moved(640, 719), panel: await moved(1000, 40) };
  log('edge scroll, metres: ' + Object.entries(e).map(([k, d]) => k + ' ' + d.map((n) => n.toFixed(1))).join(' // '));
  expect(Math.hypot(...e.centre) === 0 && Math.hypot(...e.panel) === 0, 'the cursor away from the edges leaves the camera alone');
  expect(along(e.right, right) > 1 && along(e.left, right) < -1 && along(e.top, up) > 1 && along(e.bottom, up) < -1, 'each edge scrolls its own way');
  await page.mouse.move(1279, 400); await page.mouse.down(); await page.waitForTimeout(50); const a0 = await cam(); await page.waitForTimeout(400); const a1 = await cam(); await page.mouse.up({}); await page.mouse.move(640, 360);
  expect(Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) === 0, 'a held button stops the scroll');
  await page.mouse.move(1279, 400); await ev(() => document.documentElement.dispatchEvent(new MouseEvent('mouseleave'))); await page.waitForTimeout(50); const l0 = await cam(); await page.waitForTimeout(300); const l1 = await cam();
  expect(Math.hypot(l1[0] - l0[0], l1[1] - l0[1]) === 0, 'a cursor gone from the window stops the scroll');
  await page.mouse.move(640, 360);

  // At first sight the lit gate sign must not cross a guard, and the lamp must be there: both guards read at t=0 only with both.
  const gate = await ev(async () => {
    const w = window.__wetwire, a = [0, 0, 0], at = (x, y, z) => { w.toScreen(x, y, z, a); return [a[0], a[1]]; };
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const signA = at(110.5, 3.4, 150), signB = at(115.5, 3.4, 150), under = (x) => signA[1] + (signB[1] - signA[1]) * (x - signA[0]) / (signB[0] - signA[0]);
    const g = w.people.filter((p) => p.kind === 'militia' && (p.postX === 110 || p.postX === 116.5)).map((p) => { const h = at(p.x, 1.8, p.z); return { x: h[0], head: h[1], under: h[0] < signB[0] && h[0] > signA[0], sign: under(h[0]) }; });
    return { g, lamp: w.WORLD.lights.some((l) => l.x === 113 && Math.abs(l.z - 148) < 0.1), cam: [w.camT.x, w.camT.z] };
  });
  log('gate at first sight ' + JSON.stringify(gate));
  expect(gate.lamp, 'the gate sign lights the guards');
  expect(gate.g.length === 2 && gate.g.every((q) => !q.under || q.head > q.sign), 'the gate sign crosses no guard: ' + JSON.stringify(gate.g));

  // Deck charges remain visible in both views.
  await ev(() => window.__wetwire.hudTick());
  const deck = await ev(() => { const on = [...document.querySelectorAll('#deckPips i.on')], r = on[0] && on[0].getBoundingClientRect(); return { on: on.length, w: r && r.width, h: r && r.height, panel: document.getElementById('contractP').getBoundingClientRect().bottom }; });
  log('deck pips ' + JSON.stringify(deck));
  expect(deck.on === 3 && deck.w === 10 && deck.h === 10, 'three lit pips of 10 by 10, got ' + JSON.stringify(deck));
  await shot('deck');
  await ev(() => { window.__wetwire.setHack(true); window.__wetwire.hudTick(); });
  expect(await ev(() => document.querySelector('#deckStock').offsetHeight>0 && !document.querySelector('#traceM')), 'network view shows only deck charges');
  await ev(() => { const w = window.__wetwire; w.setHack(false); w.endMission('abort'); });
};
