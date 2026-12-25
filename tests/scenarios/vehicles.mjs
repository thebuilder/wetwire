// Vehicles have consequences: guards see a driven car, a run-over is loud and costs the car, people jump clear, a named target
// outlives it, and agents on the way to a far target shoot back. The rush itself is the truck plan in tests/play.mjs.
export default async ({ ev, log, expect }) => {
  await ev(() => {
    const w = window.__wetwire;
    window.__v = {
      w,
      st: (s) => { for (let i = 0; i < s * 30; i++) w.step(1 / 30); },
      start: (id, seed) => { w.seed(seed || 1); w.SAVE.agents.forEach((a) => a.deploy = a.alive); w.startMission(w.MISSIONS.find((m) => m.id === id)); w.setFastEnd(true); },
      board: (c) => { for (const a of w.agents) { a.x = c.x + 2; a.z = c.z; a.path = null; } w.selected.clear(); w.agents.forEach((a) => w.selected.add(a)); w.toggleCar(); },
      alerted: () => w.people.filter((p) => !p.dead && p.alerted && p.fac !== 'civ'),
      militiaTruck: () => w.cars.find((c) => c.model === 'truck'),
    };
  });

  // Measure the actual path and body heading through a right-angle bend.
  const turns = await ev(() => {
    const { w, start, board } = window.__v;
    return [30, 60].map(hz => {
      start('compound');
      const c = w.MS.van;
      board(c);
      w.people.filter(p => p.fac === 'corp').forEach(p => p.dead = true);
      Object.assign(c, { x:113, z:137, yaw:Math.PI, tx:113, tz:112, idle:false,
        cruise:12, route:[{ pt:[133,112] }] });
      let slide = 0, slip = 0, approach = Infinity;
      for (let i=0; i<8*hz; i++) {
        const x=c.x, z=c.z;
        w.step(1/hz);
        if (c.tx !== 133) continue;
        slide = Math.max(slide, 112-c.z);
        const lateral = (c.x-x)*Math.cos(c.yaw) - (c.z-z)*Math.sin(c.yaw);
        slip = Math.max(slip, Math.abs(lateral)*hz);
        if (c.x > 130 && c.x < 131) approach = c.speed;
      }
      return { hz, slide, slip, approach, error:Math.hypot(133-c.x,112-c.z), stopped:c.idle && c.speed === 0 };
    });
  });
  log('hover turn ' + JSON.stringify(turns));
  for (const t of turns) {
    expect(t.slide > .4 && t.slide < 3 && t.slip > 1, 'the hull leads a controlled slide: ' + JSON.stringify(t));
    expect(t.approach < 9 && t.stopped && t.error < .4, 'glide eases to a stop on the order: ' + JSON.stringify(t));
  }
  expect(Math.abs(turns[0].slide-turns[1].slide) < .45, 'similar slide at 30 and 60 Hz');

  // Their own truck, driven at a sane speed and hitting nobody, opens the north gate and leaves with nobody the wiser
  const out = await ev(() => {
    const { w, start, board, alerted, militiaTruck } = window.__v;
    start('compound'); const c = militiaTruck(); board(c);
    w.cmdMove(113, 5, false);
    const N = w.WORLD.gates.find((g) => g.name === 'N'); let gate = 0;
    for (let i = 0; i < 40 * 30 && c.z > 8; i++) { w.step(1 / 30); gate = Math.max(gate, N.open); }
    return { z: c.z, hp: c.hp, hot: !!c.hot, alerted: alerted().length, down: w.people.filter((p) => p.dead).length, gate, t: +w.missionT.toFixed(1) };
  });
  log('own truck ' + JSON.stringify(out));
  expect(out.z < 12 && out.gate > 0.9, 'the truck drove out of the north gate: ' + JSON.stringify(out));
  expect(!out.hot && out.alerted === 0 && out.down === 0 && out.hp === 260, 'nobody noticed and nobody was hurt: ' + JSON.stringify(out));

  // A gate is taken square on and open, at a click or flat out, and a jeep in a hurry doesn't drive through it either
  const gates = await ev(() => {
    const { w, start, board, militiaTruck } = window.__v, out = {};
    for (const fast of [false, true]) {
      start('compound'); const c = militiaTruck(); board(c); w.cmdMove(113, 5, fast);
      const N = w.WORLD.gates.find((g) => g.name === 'N'); let at = null;
      for (let i = 0; i < 40 * 30 && c.z > 44; i++) { w.step(1 / 30); if (at === null && c.z < 53.4) at = { open: N.open, x: c.x, yaw: Math.abs(Math.sin(c.yaw)) }; }
      out[fast ? 'floor' : 'click'] = at;
    }
    start('compound'); const T = w.target, j = w.MS.jeep, N = w.WORLD.gates.find((g) => g.name === 'N');
    w.agents.forEach((a) => { a.hp = a.maxHp = 1e4; }); w.people.filter((p) => p.fac === 'corp').forEach((p) => { p.alerted = true; });
    w.explode(T.x + 3, T.z + 3, 1, 0, w.agents[0], false);
    for (let i = 0; i < 40 * 30 && !(T.inCar === j && j.z < 53.4); i++) w.step(1 / 30);
    out.jeep = { open: N.open, x: j.x, yaw: Math.abs(Math.sin(j.yaw)), ok: T.inCar === j };
    return out;
  });
  log('gates ' + JSON.stringify(gates));
  for (const k of ['click', 'floor', 'jeep']) { const g = gates[k]; expect(g && g.open >= 0.9 && Math.abs(g.x - 113) + 3.4 * g.yaw + 1.25 < 4.8, k + ' nose reaches the panel with it open, the whole body between the posts: ' + JSON.stringify(g)); }

  // The van is nobody's: the gate guards shut the gate in its face and shoot it. With them dead the gate opens again. Off the road is woods.
  const van = await ev(() => {
    const { w, st, start, board, alerted } = window.__v;
    start('compound'); const c = w.MS.van, S = w.WORLD.gates.find((g) => g.name === 'S'); board(c);
    w.cmdMove(143, 68, true);
    let minZ = c.z, t = 0; while (t < 4) { st(0.25); t += 0.25; minZ = Math.min(minZ, c.z); }
    const shut = S.open, seen = alerted().length, hp = c.hp, say = w.sayLog.map((q) => q.msg).filter((m) => /SOUTH GATE/.test(m)).length;
    for (const p of S.held || []) { p.dead = true; p.hp = 0; }
    st(3);
    return { minZ, shut, seen, hp, max: c.maxHp, say, reopened: S.open };
  });
  log('van ' + JSON.stringify(van));
  expect(van.shut < 0.05 && van.minZ > 150 + 3.4 && van.say === 1, 'guards shut the south gate on the van and it stops short: ' + JSON.stringify(van));
  expect(van.seen > 0, 'gate guards see the van in range and sight: ' + JSON.stringify(van));
  expect(van.hp < van.max, 'alerted guards shoot a car they can see: ' + JSON.stringify(van));
  expect(van.reopened > 0.9, 'with its guards dead the gate opens again: ' + JSON.stringify(van));
  const woods = await ev(() => {
    const { w, start, board } = window.__v;
    start('compound'); const c = w.MS.van; board(c); w.cmdMove(30, 100, true);
    let far = 0; for (let i = 0; i < 8 * 30; i++) { w.step(1 / 30); far = Math.max(far, Math.abs(c.x - 113)); }
    return { far };
  });
  expect(woods.far < 6, 'a car stays on the road outside the fence: ' + JSON.stringify(woods));

  // A run-over at speed: witnesses alert, the cover is gone for good, and it costs the car hp and speed. A closed gate stays closed.
  const hit = await ev(() => {
    const { w, st, start, board, alerted, militiaTruck } = window.__v;
    start('compound'); const c = militiaTruck(); board(c);
    const g = w.people.find((p) => p.kind === 'militia' && !p.elev && p.state === 'post' && Math.abs(p.x - 141) < 2);
    w.cmdMove(106, 98, true);
    const l = Math.hypot(c.tx - c.x, c.tz - c.z), ux = (c.tx - c.x) / l, uz = (c.tz - c.z) / l, far = Math.min(26, l - 2);
    g.x = c.x + ux * far; g.z = c.z + uz * far; g.postX = g.x; g.postZ = g.z; // an unsuspecting guard down the yard
    const w0 = w.people.find((p) => p.kind === 'militia' && p !== g && !p.elev); w0.x = g.x + 3; w0.z = g.z + 8; w0.state = 'post'; w0.postX = w0.x; w0.postZ = w0.z; // a witness
    let speed = 0, i = 0; for (; i < 150 && !g.dead && !c.hot; i++) { speed = c.speed; w.step(1 / 30); }
    const r = { dead: g.dead, hp: c.hp, hot: !!c.hot, speed, after: c.speed, witness: w0.alerted };
    return r;
  });
  log('run over ' + JSON.stringify(hit));
  expect(hit.hot, 'a run-over blows the disguise: ' + JSON.stringify(hit));
  expect(hit.dead, 'at speed it kills: ' + JSON.stringify(hit));
  expect(hit.witness, 'a witness in sight within 20 m alerts at once');
  expect(hit.hp < 260 && hit.after < hit.speed, 'the car pays in hp and speed: ' + JSON.stringify(hit));

  // Once hot it is nobody's truck: the gate stays shut. Blown up, it throws the squad out hurt.
  const hot = await ev(() => {
    const { w, start, board, militiaTruck } = window.__v;
    start('compound'); const c = militiaTruck(); board(c); c.hot = true;
    for (const p of w.people) if (p.fac === 'corp') { p.dead = true; p.hp = 0; }   // nobody to open it for, Rusk's jeep included
    w.cmdMove(113, 5, false);
    const N = w.WORLD.gates.find((g) => g.name === 'N'); let gate = 0;
    for (let i = 0; i < 25 * 30; i++) { w.step(1 / 30); gate = Math.max(gate, N.open); }
    const hp0 = w.agents[0].hp;
    w.damageCar(c, 1e4, null);
    return { gate, wreck: !!c.wreck, out: w.agents.every((a) => !a.inCar), hurt: hp0 - w.agents[0].hp };
  });
  log('hot truck ' + JSON.stringify(hot));
  expect(hot.gate < 0.1, 'the north gate does not open for a hot truck: ' + JSON.stringify(hot));
  expect(hot.wreck && hot.out && hot.hurt >= 90, 'a wreck throws the squad out, badly hurt: ' + JSON.stringify(hot));

  // Thrown past the fire, and a wreck you just stand beside doesn't finish you
  const thrown = await ev(() => {
    const { w, start, board, st } = window.__v;
    start('compound'); const c = w.cars.find((q) => q.model === 'truck'); board(c);
    for (const p of w.people) if (p.fac === 'corp') { p.dead = true; p.hp = 0; }
    w.damageCar(c, 1e4, null);
    const near = Math.min(...w.agents.map((a) => Math.hypot(a.x - c.x, a.z - c.z))), flat = w.agents.every((a) => a.stun > 0);
    st(10);
    return { near, flat, alive: w.agents.filter((a) => !a.dead).length, hp: Math.min(...w.agents.map((a) => a.hp)) };
  });
  log('thrown ' + JSON.stringify(thrown));
  expect(thrown.near > 3 && thrown.flat, 'thrown clear of the wreck and knocked flat: ' + JSON.stringify(thrown));
  expect(thrown.alive === 4 && thrown.hp >= 70, 'standing beside the wreck for 10 s kills nobody: ' + JSON.stringify(thrown));

  // An alerted guard jumps clear of a truck he sees coming, nearly always
  const clear = await ev(() => {
    const { w, start, board, militiaTruck } = window.__v;
    start('compound'); const c = militiaTruck(), g = w.people.find((p) => p.kind === 'militia' && !p.elev); board(c); c.hot = true;
    let down = 0;
    for (let n = 0; n < 12; n++) {
      Object.assign(c, { x: 140, z: 112, yaw: 0, speed: 16, cruise: 17, tx: 140, tz: 60, next: 0, idle: false, parked: false, route: [], hp: 1e4 });
      Object.assign(g, { x: 140 + (n % 3 - 1) * 0.5, z: 100, alerted: true, state: 'hunt', hp: 1e4, maxHp: 1e4, dodgeCd: 0, dodgeT: 0, hitT: 0, stun: 0 });
      const before = g.hp; for (let i = 0; i < 40; i++) w.step(1 / 30); if (g.hp < before) down++;
    }
    return { down };
  });
  log('alerted ' + JSON.stringify(clear));
  expect(clear.down <= 4, 'a guard who saw it coming mostly gets out of the way, hit ' + clear.down + ' of 12');

  // Slow is a knock down, not a kill
  const soft = await ev(() => {
    const { w, st, start, board } = window.__v;
    start('warrens'); const c = w.cars.find((q) => q.driver === 'civ' && !q.wreck); c.driver = 'player'; c.roam = false; c.occ = []; c.speed = 4; c.route = []; c.parked = false; c.idle = false;
    c.tx = c.x + 40; c.tz = c.z; c.yaw = Math.PI / 2; c.cruise = 17; c.next = 0; c.node = 0; // floored, and only just moving
    const p = w.people.find((q) => q.kind === 'civ' && !q.dead); p.x = c.x + 2; p.z = c.z; p.state = 'stand';
    w.step(1 / 30); w.step(1 / 30);
    const slow = { dead: p.dead, stun: p.stun, hp: p.hp, knock: !!p.knock, hot: !!c.hot };
    return slow;
  });
  log('slow ' + JSON.stringify(soft));
  expect(!soft.dead && soft.knock && soft.stun > 0, 'under 6 m/s a car knocks down, it does not kill: ' + JSON.stringify(soft));

  const named = await ev(() => {
    const { w, st, start, board, militiaTruck } = window.__v, out = {};
    for (const id of ['compound', 'warrens', 'airfield', 'halden']) {
      start(id);
      for (const s of w.MS.stashes || []) s.onBreak(); // Wire stays in his bunker until both burn.
      if (id === 'airfield') st(46); // The chairman starts inside the terminal.
      const c = id === 'compound' ? militiaTruck() : w.cars.find((q) => q.driver === 'civ' && !q.wreck); const T = w.target;
      c.driver = 'player'; c.roam = false; c.occ = [w.agents[0]]; c.parked = false; c.idle = false; c.route = []; c.hp = c.maxHp = 1e5; // a wreck's blast could finish him, and that is allowed
      let hits = 0;
      for (let i = 0; i < 5; i++) { T.hitT = 0; T.dodgeT = 0; c.yaw = 0; c.x = T.x; c.z = T.z - 1; c.tx = T.x; c.tz = T.z + 30; c.next = 0; c.speed = 16; c.cruise = 16; const hp = T.hp; w.step(1 / 30); if (T.hp < hp) hits++; }
      out[id] = { hits, present: w.people.includes(T), dead: T.dead, hp: T.hp, obj: w.MS.objs[0].st };
      w.endMission('abort');
    }
    return out;
  });
  log('named ' + JSON.stringify(named));
  for (const [id, r] of Object.entries(named)) expect(r.present && !r.dead && r.obj === 'open' && r.hp > 0, id + ': a car alone does not finish a named target: ' + JSON.stringify(r));

  // Another level: on the road nobody minds a car, and pavements are safe. Over someone, the cops in sight alert and heat rises.
  const city = await ev(() => {
    const { w, st, start, board } = window.__v;
    start('varga', 2);
    const c = w.cars.find((q) => q.driver === 'civ' && !q.wreck && q.model !== 'limo'); board(c); c.cruise = 12;
    const civ0 = w.stats.civ, heat0 = w.heat, pts = [[40, 140], [180, 40], [40, 40], [180, 180]];
    for (const [x, z] of pts) { w.driveTo(c, x, z); st(20); }
    const drive = { civ: w.stats.civ - civ0, heat: w.heat - heat0, hot: !!c.hot, cops: w.people.filter((p) => p.kind === 'cop' && p.alerted && !p.dead).length, wreck: !!c.wreck, moved: Math.hypot(c.x - 40, c.z - 140) };
    // now run someone down in front of an officer
    const heat1 = w.heat, cop = w.people.find((p) => p.kind === 'cop' && !p.dead && !p.alerted) || w.people.find((p) => p.kind === 'cop');
    const v = w.people.find((p) => p.kind === 'civ' && !p.dead && p !== w.target);
    const dx = Math.sin(c.yaw), dz = Math.cos(c.yaw);
    v.x = c.x + dx * 1.5; v.z = c.z + dz * 1.5; v.state = 'stand'; cop.x = c.x - dz * 3; cop.z = c.z + dx * 3; cop.state = 'stand';
    c.idle = false; c.parked = false; c.route = []; c.tx = c.x + dx * 40; c.tz = c.z + dz * 40; c.next = 0; c.speed = 16; c.cruise = 16; v.hitT = 0;
    for (let i = 0; i < 6 && !c.hot; i++) w.step(1 / 30);
    return { drive, hit: { hot: !!c.hot, dead: v.dead, cop: cop.alerted, heat: w.heat - heat1 } };
  });
  log('city ' + JSON.stringify(city));
  expect(city.drive.civ === 0, 'driving down the road kills nobody: ' + JSON.stringify(city.drive));
  expect(!city.drive.hot && city.drive.cops === 0, 'traffic draws no one: ' + JSON.stringify(city.drive));
  expect(city.hit.hot && city.hit.cop && city.hit.heat > 0, 'a run-over in front of an officer alerts him and heat rises: ' + JSON.stringify(city.hit));

  // A plain car is no hiding place from people already hunting the squad: boarded in their sight, or stopped in it. Rolling past they let it be, and their own truck is theirs.
  const hide = await ev(() => {
    const { w, st, start, board, militiaTruck } = window.__v, out = {};
    const ring = (c, n, r) => w.people.filter((p) => !p.dead && (p.fac === 'corp' || p.fac === 'law') && !p.inCar && p !== w.target && !p.elev).slice(0, n).map((p, i) => { const a = i * 6.28 / n; p.x = c.x + Math.cos(a) * r; p.z = c.z + Math.sin(a) * r; p.path = null; p.alerted = true; p.state = 'hunt'; return p; });
    for (const id of ['varga', 'warrens']) {
      start(id); let c = w.cars.find((q) => q.driver === 'civ' && !q.wreck && q !== w.target && !q.gone);
      c.parked = true; c.speed = 0; c.roam = false; ring(c, 5, 8); for (const a of w.agents) { a.x = c.x + 2; a.z = c.z; a.path = null; a.hp = a.maxHp = 1e4; }
      w.selected.clear(); w.agents.forEach((a) => w.selected.add(a)); w.toggleCar();
      const hp = c.hp; let t = 0; for (; t < 10 * 30 && !c.wreck; t++) w.step(1 / 30);
      out[id] = { hot: !!c.hot, wreck: !!c.wreck, t: +(t / 30).toFixed(1), hp };
      start(id); c = w.cars.find((q) => q.driver === 'civ' && !q.wreck && q !== w.target && !q.gone); board(c);
      const n = w.RN.nodes.filter((q) => Math.hypot(q.x - c.x, q.z - c.z) > 80)[0]; w.cmdMove(n.x, n.z, false);
      for (let i = 0; i < 30 * 30 && c.speed < 6; i++) w.step(1 / 30);
      const dx = Math.sin(c.yaw), dz = Math.cos(c.yaw); ring({ x: c.x - dx * 9, z: c.z - dz * 9 }, 3, 1.5); const hot0 = !!c.hot; st(0.3);
      const passing = !c.hot && !hot0, moving = c.speed; c.route = []; c.idle = true; st(3);
      out[id + 'Stop'] = { passing, moving, hot: !!c.hot, wreck: !!c.wreck };
    }
    start('compound'); const T = militiaTruck(); board(T); const hot0 = !!T.hot; ring(T, 3, 8); st(3);
    out.own = { hot0, hot: !!T.hot, hp: T.hp };
    return out;
  });
  log('no hiding ' + JSON.stringify(hide));
  for (const id of ['varga', 'warrens']) {
    expect(hide[id].hot && hide[id].wreck && hide[id].t < 6, id + ': boarded in front of alerted guards, the car is shot to bits: ' + JSON.stringify(hide[id]));
    expect(hide[id + 'Stop'].passing && (hide[id + 'Stop'].hot || hide[id + 'Stop'].wreck), id + ': rolling past it passes, stopped in their sight it does not: ' + JSON.stringify(hide[id + 'Stop']));
  }
  expect(!hide.own.hot0 && !hide.own.hot && hide.own.hp === 260, 'their own truck, boarded unseen, is still theirs: ' + JSON.stringify(hide.own));

  // Nothing shuts through a body, and nobody is left inside a shut gate
  const jam = await ev(() => {
    const { w, st, start, board, militiaTruck } = window.__v, out = {};
    const N = () => w.WORLD.gates.find((g) => g.name === 'N'), S = () => w.WORLD.gates.find((g) => g.name === 'S');
    const free = (a, x, z) => { const x0 = a.x, z0 = a.z; w.selected.clear(); w.selected.add(a); w.cmdMove(x, z, false); st(5); return +Math.hypot(a.x - x0, a.z - z0).toFixed(1); };
    const tough = () => w.agents.forEach((a) => { a.hp = a.maxHp = 1e4; });
    start('compound'); let c = militiaTruck(); board(c); w.cmdMove(113, 50, false); st(14);
    out.click = { z: c.z, open: N().open, speed: c.speed };
    start('compound'); c = militiaTruck(); board(c); tough(); w.cmdMove(113, 5, false); for (let i = 0; i < 40 * 30 && c.z > 50.2; i++) w.step(1 / 30);
    w.toggleCar(); const zc = c.z; st(6); out.parked = { z: zc, open: N().open, moved: w.agents.map((a) => free(a, 113, 62)) };
    w.selected.clear(); w.agents.forEach((a) => w.selected.add(a)); w.agents.forEach((a) => { a.x = c.x + 2; a.z = c.z; a.path = null; }); w.toggleCar(); w.cmdMove(113, 5, false); for (let i = 0; i < 20 * 30 && c.z > 20; i++) w.step(1 / 30); st(3);
    out.left = { z: c.z, open: N().open };
    start('compound'); c = militiaTruck(); board(c); tough(); w.cmdMove(113, 5, false); for (let i = 0; i < 40 * 30 && c.z > 50.5; i++) w.step(1 / 30);
    w.damageCar(c, 9999, null, 'blast'); st(6); out.wreck = { open: N().open, wreck: !!c.wreck, moved: w.agents.map((a) => free(a, 113, 62)) };
    start('compound'); const a = w.agents[0]; tough(); a.x = 113; a.z = 150; a.path = null; S().want = false; st(4);
    const held = S().open; const walked = free(a, 113, 165); st(3); out.foot = { held, walked, open: S().open };
    start('compound'); const g = w.people.find((p) => p.kind === 'militia' && !p.elev); g.x = 113; g.z = 150; g.path = null; g.state = 'post'; S().want = false; st(4);
    out.guard = { open: S().open, z: g.z, cell: w.walk[Math.floor(g.z) * w.GW + Math.floor(g.x)] };
    return out;
  });
  log('gate jam ' + JSON.stringify(jam));
  expect(jam.click.open < 0.01 && jam.click.z - 50 > 3.46 && jam.click.speed < 0.1, 'a click on a shut gate parks short of it: ' + JSON.stringify(jam.click));
  expect(jam.parked.open > 0.99 && jam.parked.moved.every((d) => d > 2), 'a car parked in the gate holds it open and the squad walks off: ' + JSON.stringify(jam.parked));
  expect(jam.left.z < 40 && jam.left.open < 0.1, 'driven off, it shuts behind: ' + JSON.stringify(jam.left));
  expect(jam.wreck.wreck && jam.wreck.open > 0.99 && jam.wreck.moved.every((d) => d > 2), 'a wreck jams it the same way: ' + JSON.stringify(jam.wreck));
  expect(jam.foot.held > 0.99 && jam.foot.walked > 3 && jam.foot.open < 0.1, 'an agent in the gate holds it, walks off, it shuts: ' + JSON.stringify(jam.foot));
  expect(jam.guard.open < 0.1 && jam.guard.cell === 1, 'a guard jumps clear of his gate, which shuts: ' + JSON.stringify(jam.guard));

  // An attack order on a far target: agents keep walking and fire at whatever is in reach on the way
  const fight = await ev(() => {
    const { w, st, start } = window.__v;
    start('compound');
    const a = w.agents[0], foe = w.people.find((p) => p.kind === 'militia' && !p.elev);
    foe.x = a.x + 6; foe.z = a.z - 6; foe.state = 'post'; foe.alerted = true; foe.hp = foe.maxHp = 1e4; foe.weapon = 'pistol'; foe.reloadT = 1e4;
    const z0 = a.z; w.selected.clear(); w.selected.add(a); a.ftarget = w.target;
    const shots0 = w.stats.shots; st(2.5);
    return { shots: w.stats.shots - shots0, walked: z0 - a.z, ftarget: a.ftarget === w.target, far: Math.hypot(a.x - w.target.x, a.z - w.target.z) };
  });
  log('return fire ' + JSON.stringify(fight));
  expect(fight.shots > 0, 'an agent on an attack order fires at a hostile in reach: ' + JSON.stringify(fight));
  expect(fight.ftarget && fight.walked > 5, 'and keeps walking to the target: ' + JSON.stringify(fight));
};
