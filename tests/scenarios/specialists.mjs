// Run field upgrades through the normal simulation and save loader.
export default async ({ ev, expect }) => {
  const result = await ev(() => {
    const w = window.__wetwire;
    const step = ticks => { for (let i = 0; i < ticks; i++) w.step(1 / 30); };
    const previous = structuredClone(w.SAVE);
    delete previous.ops;
    previous.done = { compound: true, courier: true, varga: true, warrens: true };
    localStorage.setItem('wetwire.save.v2', JSON.stringify(previous));
    w.openFile(0);
    const legacy = w.SAVE.ops.legacyVarga && w.SAVE.ops.legacyAirfield;
    w.SAVE.res = { done: { remote: true, firmware: true, insulation: true }, active: null, left: 0 };
    const rec = w.SAVE.agents[1];
    rec.slots[0] = 'emp';
    rec.ammo.emp = { mag: 1, res: 3 };
    w.startMission(w.MISSIONS.find(m => m.id === 'compound'));
    const [hacker, gunner] = w.agents, u = w.WORLD.uplinks[0];
    Object.assign(hacker, { x: u.x + 5, z: u.z, path: null });
    w.orderJack(u);
    step(100);
    const link = hacker.link === u && Math.hypot(hacker.x - u.x, hacker.z - u.z) > 4;
    const upload = w.inspectHack({type:'grid',level:'civil',x:u.x,z:u.z}).dur;
    step(30);
    const van = w.MS.van;
    Object.assign(gunner, { x: van.x + 4, z: van.z, path: null, fpoint: [van.x, van.z], fpointT: w.time + 1 });
    step(20);
    const stall = van.stall, cell = gunner.cell;
    // A military upload gives nearby guards the uplink position, even out of sight.
    const guard = w.people.find(p=>p.fac==='corp' && p.kind==='militia');
    Object.assign(guard,{x:u.x+30,z:u.z,alerted:false,lastKnown:null,stun:10,path:null});
    w.startHack({type:'control',level:'mil',x:u.x,z:u.z,onHack(){}});
    step(120);
    const located = guard.alerted && guard.lastKnown[0]===u.x && guard.lastKnown[1]===u.z;
    return { legacy, link, upload, stall, cell, located };
  });
  const detail = JSON.stringify(result);
  expect(result.legacy, 'old files retain unlocked contracts ' + detail);
  expect(result.link && result.upload === 1, 'remote link and firmware upload speed ' + detail);
  expect(result.located, 'military upload reveals the uplink to guards '+detail);
  expect(result.stall > 11 && result.cell === 100, 'EMP disables the van and spares the insulated agent ' + detail);
};
