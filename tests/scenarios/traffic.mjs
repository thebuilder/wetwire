// The city keeps moving: pedestrians and cars do not jam, police arrive, player cars route.
export default async ({ ev, log, expect }) => {
  const r = await ev(() => {
    const w = window.__wetwire, st = (s) => { for (let i = 0; i < s * 30; i++) w.step(1 / 30); };
    w.SAVE.agents.forEach((a) => a.deploy = a.alive); w.fullSquad = structuredClone(w.SAVE.agents); w.startMission(w.MISSIONS.find((m) => m.id === 'varga')); w.agents.forEach((a) => { a.hp = a.maxHp = 1e5; }); st(5);
    const civ = w.people.filter((p) => p.kind === 'civ' && !p.dead), c0 = civ.map((p) => [p.x, p.z]);
    const cars = w.cars.filter((c) => c.driver === 'civ' && !c.wreck), k0 = cars.map((c) => [c.x, c.z]);
    st(10);
    const civStuck = civ.filter((p, i) => !p.dead && Math.hypot(p.x - c0[i][0], p.z - c0[i][1]) < 1).length / civ.length;
    const carStuck = cars.filter((c, i) => Math.hypot(c.x - k0[i][0], c.z - k0[i][1]) < 2).length / cars.length;
    w.dispatchPolice([100, 100]); const pc = w.cars[w.cars.length - 1]; st(40);
    const car = w.cars.find((c) => c.model === 'sedan' && !c.wreck); car.driver = 'player'; car.roam = false; car.hp = car.maxHp = 1e5;   // the road can lead through a firefight
    const pt = w.driveTo(car, 180, 180); st(80);   // a click-speed car brakes for people, the slowest of 325 seeds took 64 s
    return { civStuck, carStuck, civ: civ.length, cars: cars.length, policeParked: pc.parked, drove: Math.hypot(car.x - pt[0], car.z - pt[1]) };
  });
  log(JSON.stringify(r));
  expect(r.civ > 10 && r.cars > 3, 'city is populated');
  expect(r.civStuck < 0.35, 'pedestrians keep walking');
  expect(r.carStuck < 0.5, 'traffic keeps moving');
  expect(r.policeParked, 'police car arrives and parks');
  expect(r.drove < 6, 'player car reaches its destination');

  // Three drives that never ended: boxed in by a parked police car, a merge where both sides waited, a pass that slid onto the next street.
  const freed = await ev(() => [31, 107, 269].map((seed) => {
    const w = window.__wetwire, st = (s) => { for (let i = 0; i < s * 30; i++) w.step(1 / 30); };
    w.seed(seed); w.fullSquad = structuredClone(w.SAVE.agents); w.startMission(w.MISSIONS.find((m) => m.id === 'varga')); w.agents.forEach((a) => { a.hp = a.maxHp = 1e5; });
    st(15); w.dispatchPolice([100, 100]); st(40);
    const car = w.cars.find((c) => c.model === 'sedan' && !c.wreck); car.driver = 'player'; car.roam = false;
    const pt = w.driveTo(car, 180, 180); st(80);
    return Math.hypot(car.x - pt[0], car.z - pt[1]);
  }));
  log('freed ' + freed.map((d) => d.toFixed(1)).join(' '));
  expect(freed.every((d) => d < 6), 'a car works its way out of a jam');

  const dock = await ev(() => {
    const w=window.__wetwire, mission=w.MISSIONS.find(m=>m.id==='courier');
    let pierTrips=0, spawnClips=0;
    for (const seed of [1,2,3,4]) {
      w.SAVE.agents=structuredClone(w.fullSquad); // a squad left standing about can get killed
      w.seed(seed); w.startMission(mission);
      const civ=w.cars.filter(c=>c.driver==='civ');
      const half=c=>c.model==='truck'?3.45:c.model==='van'?2.4:2.2;
      for (const c of civ) for (const other of civ) {
        if (other.id>c.id && Math.hypot(c.x-other.x,c.z-other.z)<half(c)+half(other)) spawnClips++;
      }
      for (let i=0; i<30*45; i++) {
        w.step(1/30);
        if (civ.some(c=>Math.abs(c.x-150)<5 && c.z>192)) pierTrips++;
      }
    }

    // The squad can still drive down Pier 4. Redirect a moving truck
    // farther along the same road, even with an unrelated previous node.
    const truck=w.mkCarAt('truck',147.5,194,0,{driver:'player',speed:6,cruise:10});
    w.people.forEach(p=>{ if(p.kind==='civ') p.dead=true; });
    w.driveTo(truck,150,203);
    for (let i=0;i<9;i++) w.step(1/30);
    truck.node=truck.next=0;
    const goal=w.driveTo(truck,150,211);
    let reverse=false;
    for (let i=0;i<120;i++) {
      const z=truck.z;
      w.step(1/30);
      if (truck.z<z-.001) reverse=true;
    }
    // A long wait must not make a civilian drive through a queued truck.
    const tail=w.mkCarAt('sedan',147.5,198,0,{driver:'civ',speed:9,cruise:9});
    Object.assign(tail,{parked:false,idle:false,tx:147.5,tz:216});
    for (let i=0;i<180;i++) w.step(1/30);
    const gap=truck.z-tail.z;
    // Two stationary hulls in the lane, with a clear passing lane.
    tail.parked=true;
    const car=w.mkCarAt('sedan',147.5,191,0,{driver:'player',cruise:12});
    const dest=w.driveTo(car,150,216);
    let clipped=false;
    for (let i=0;i<360;i++) {
      w.step(1/30);
      for (const o of [tail,truck]) {
        if (Math.abs(car.x-o.x)<2 && Math.abs(car.z-o.z)<(o===truck?5.65:4.4)) clipped=true;
      }
    }
    return {pierTrips,spawnClips,reverse,error:Math.hypot(truck.x-goal[0],truck.z-goal[1]),gap,clipped,
      passed:Math.hypot(car.x-dest[0],car.z-dest[1])};
  });
  log('pier',JSON.stringify(dock));
  expect(!dock.pierTrips && !dock.spawnClips,'no through traffic on Pier 4 or overlapping spawns');
  expect(!dock.reverse && dock.error<.5,'same-road retarget drives directly to the new destination');
  expect(dock.gap>5.65,'queued vehicles maintain hull clearance');
  expect(!dock.clipped && dock.passed<4,'squad passes a stopped queue without cutting through it');

  const parked = await ev(() => {
    const w=window.__wetwire;
    w.SAVE.agents=structuredClone(w.fullSquad); w.seed(1);
    w.startMission(w.MISSIONS.find(m=>m.id==='courier'));
    for (const c of w.cars) if (c!==w.target) c.gone=true;
    const van=w.mkCarAt('van',147.5,204,Math.PI,{});
    for (const a of w.agents) { a.x=149; a.z=204; w.selected.add(a); }
    w.toggleCar();
    van.speed=12;
    w.toggleCar();
    const stopped=van.parked && van.speed===0 && van.driver==='none';
    for (const p of w.people) if (!p.inCar) { p.x=160; p.z=214; }
    const car=w.mkCarAt('sedan',147.5,192,0,{driver:'civ',speed:9,cruise:9});
    Object.assign(car,{parked:false,idle:false,tx:147.5,tz:216,lane:{x:0,z:1}});
    const sides=[-1,1].map(s=>w.mkCarAt('van',147.5+2.7*s,198,0,{}));
    let clipped=false;
    const step=seconds=>{
      for (let i=0;i<30*seconds;i++) {
        w.step(1/30);
        if (Math.abs(car.x-van.x)<2.05 && Math.abs(car.z-van.z)<4.6) clipped=true;
      }
    };
    step(7); // Longer than the crossing-traffic timeout.
    const queued=car.z<199.4 && car.speed===0;
    for (const c of sides) c.gone=true;
    step(9);
    return {stopped,queued,clipped,passed:car.z>210,still:van.x===147.5 && van.z===204};
  });
  log('parked',JSON.stringify(parked));
  expect(parked.stopped && parked.queued && parked.still && !parked.clipped,'traffic waits behind an abandoned, opposite-facing van');
  expect(parked.passed,'traffic passes the abandoned van once a lane opens');

  const patrol = await ev(() => {
    const w=window.__wetwire;
    w.startMission(w.MISSIONS.find(m=>m.id==='varga'));
    for (const c of w.cars) if (c!==w.target) c.gone=true;
    const a=w.agents[0];
    w.selected.clear(); w.selected.add(a);
    const car=w.mkCarAt('police',a.x+3,a.z,0,{driver:'police',speed:9});
    car.parked=false;
    w.toggleCar();
    const protectedCar=!a.inCar;
    car.stall=25;
    w.toggleCar();
    const braking=!a.inCar;
    car.speed=0;
    const officers=()=>w.people.filter(p=>p.kind==='cop').length;
    const before=officers(), heat=w.heat;
    w.toggleCar();
    const stole=a.inCar===car && !car.stall;
    w.toggleCar(); w.toggleCar();
    return {protectedCar,braking,stole,officers:officers()-before,heat:w.heat-heat};
  });
  expect(patrol.protectedCar && patrol.braking && patrol.stole && patrol.officers===2 && patrol.heat===6,
    'a disabled patrol car can be stolen once stopped, officers and heat trigger once: '+JSON.stringify(patrol));
};
