// Map size is per level: a level's bounds set it and the grids grow to the largest level. A big street grid with normal filler
// loads, a squad walks and drives across it, the scanner, contract map and camera reach all of it, and the old maps come out the same
// in the bigger buffer. tests/walkgrid holds the old maps' grids.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OLD = ['compound', 'downtown', 'docks', 'campus', 'warrens', 'airfield'];

// Streets spaced like downtown's, alleys in every third block, the monorail, flyers and traffic, downtown's filler. n by m metres.
export function gridLevel(n, m = n, o = {}) {
  const xs = [], zs = [], roads = [];
  for (let x = 62; x < n - 20; x += 67) xs.push(x);
  for (let z = 36; z < m - 20; z += 47) zs.push(z);
  for (const x of xs) roads.push({ pts: [[x, -60], [x, m + 60]], w: 10 });
  for (const z of zs) roads.push({ pts: [[-60, z], [n + 60, z]], w: 10 });
  xs.forEach((x, i) => { if (i + 1 < xs.length && i % 3 === 0) roads.push({ pts: [[x + 30, zs[0]], [x + 30, zs[zs.length - 1]]], w: 4, kind: 'alley' }); });
  return { kind: 'city', name: 'Test grid', style: 'downtown', fill: 'downtown', seed: 41017, bounds: [0, 0, n, m], lotMax: 20, core: [n / 2, m / 2], roads, zones: [],
    features: xs.length > 1 ? [{ type: 'monorail', x: xs[1] }] : [], spots: { start: [xs[0], zs[0]] }, flyLanes: [[true, zs[0]], [false, xs[xs.length - 1]]], traffic: 22, civs: 150, ...o };
}
export const gridDef = (id) => ({ id, code: '0000', title: id, region: id, world: 'city', level: id, weather: 'clear', reward: 0, max: 4 });

export default async ({ page, ev, shot, log, expect }) => {
  const small = await ev(() => {
    const w = window.__wetwire, out = { GW: w.GW, counts: {} };
    for (const id of ['compound', 'downtown', 'docks', 'campus', 'warrens', 'airfield']) { w.loadWorld(id, 'clear'); out.counts[id] = [w.G.p.length, w.WORLD.lights.length, w.WORLD.solids.length, w.WORLD.gen.length]; }
    return out;
  });
  expect(small.GW === 226, 'the old six size the buffer, ' + small.GW);

  const big = await ev(([def, md]) => {
    const w = window.__wetwire; let flew = 0, rail = 0;
    const st = (s, stop) => { for (let i = 0; i < s * 30; i++) { w.step(1 / 30); flew = Math.max(flew, ...w.flyers.map((f) => f.pos)); rail = Math.max(rail, w.train.z); if (stop && stop()) break; } };
    w.defineLevel('big', def);
    w.seed(1); w.SAVE.agents.forEach((a) => a.deploy = a.alive);
    w.startMission(md); w.setFastEnd(true); w.MS.objs = [{ id: 'kill', text: 'x', st: 'open' }, { id: 'out', text: 'x', st: 'open' }];
    const [n, m] = [def.bounds[2], def.bounds[3]], g = w.GW, xs = def.roads.filter((r) => r.pts[0][1] === -60).map((r) => r.pts[0][0]), zs = def.roads.filter((r) => r.pts[0][0] === -60).map((r) => r.pts[0][1]);
    const fx = xs[xs.length - 1], fz = zs[zs.length - 1];
    const grid = { GW: g, cells: w.walk.length, inside: w.walk[fz * g + fx], past: w.walk[(g - 1) * g + g - 1] };
    // walk from the near corner to the far one
    const a0 = w.agents[0]; w.selected.clear(); w.agents.forEach((a) => w.selected.add(a));
    const from = [a0.x, a0.z]; w.cmdMove(fx, fz, false);
    const dist = () => Math.max(...w.agents.map((a) => Math.hypot(a.x - fx, a.z - fz)));
    let t0 = w.missionT; st(500, () => dist() < 5);
    const walked = { from, left: +dist().toFixed(1), s: +(w.missionT - t0).toFixed(1), state: w.state };
    // drive back
    const car = w.mkCarAt('sedan', fx + 4, fz + 4, 0, { color: [0.2, 0.2, 0.2], glow: [1, 1, 1] });
    for (const a of w.agents) { a.x = car.x + 2; a.z = car.z; a.path = null; } w.toggleCar();
    const inCar = w.agents.every((a) => a.inCar === car); t0 = w.missionT;
    w.cmdMove(xs[0], zs[0], false);
    st(300, () => Math.hypot(car.x - xs[0], car.z - zs[0]) < 7);
    const drove = { inCar, left: +Math.hypot(car.x - xs[0], car.z - zs[0]).toFixed(1), s: +(w.missionT - t0).toFixed(1), wreck: !!car.wreck, state: w.state };
    // the scanner's map is the whole level
    w.SCAN.img = null; w.drawScanner();
    const si = w.SCAN.img, px = (x, z) => [...si.getContext('2d').getImageData(x, z, 1, 1).data].slice(0, 3).join();
    const scan = { w: si.width, h: si.height, nw: px(xs[0], zs[0]), se: px(fx, fz), road: '28,64,62' };
    // and so is the contract map: the dashed bounds and a road in each corner of the sheet
    const b = w.briefBitmap(md, 640, 640), bg = b.getContext('2d'), ink = (x0, y0, x1, y1) => { const d = bg.getImageData(x0, y0, x1 - x0, y1 - y0).data; let c = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) c++; return c; };
    const brief = { nw: ink(0, 0, 60, 60), ne: ink(580, 0, 640, 60), sw: ink(0, 580, 60, 640), se: ink(580, 580, 640, 640), png: b.toDataURL('image/png') };
    return { n, m, grid, walked, drove, scan, brief, flew: Math.round(flew), rail: Math.round(rail), verts: w.G.p.length / 3 };
  }, [gridLevel(452), gridDef('big')]);
  writeFileSync(join(root, 'tests', 'shots', 'mapsize-brief.png'), Buffer.from(big.brief.png.split(',')[1], 'base64')); delete big.brief.png;
  log(JSON.stringify(big));
  expect(big.grid.GW === 452 && big.grid.cells === 452 * 452, 'the buffer grew to the level');
  expect(big.grid.inside === 1, 'a far street is open');
  expect(big.walked.left < 6, 'the squad walked across: ' + JSON.stringify(big.walked));
  expect(big.drove.inCar && big.drove.left < 8 && !big.drove.wreck, 'the squad drove across: ' + JSON.stringify(big.drove));
  expect(big.scan.w === 452 && big.scan.h === 452 && big.scan.nw === big.scan.road && big.scan.se === big.scan.road, 'the scanner holds the whole level: ' + JSON.stringify(big.scan));
  for (const k of ['nw', 'ne', 'sw', 'se']) expect(big.brief[k] > 0, 'the contract map reaches the ' + k + ' corner');
  expect(big.flew > 452 && big.flew <= 452 + 70.5, 'flyers cross the whole level and wrap past it, ' + big.flew);
  expect(big.rail > 452 && big.rail <= 452 + 90.5, 'the train runs the whole line, ' + big.rail);

  // The camera reaches all four corners, and stops just past them. The frame loop does the clamping.
  const corners = [[-99, -99, 'nw', -6, -6], [999, -99, 'ne', 458, -6], [-99, 999, 'sw', -6, 458], [999, 999, 'se', 458, 458]];
  for (const [x, z, name, ex, ez] of corners) {
    await ev(([x, z]) => { window.__wetwire.camT.set(x, 0, z); }, [x, z]);
    await page.waitForFunction(([ex, ez]) => { const c = window.__wetwire.camT; return Math.abs(c.x - ex) < 0.01 && Math.abs(c.z - ez) < 0.01; }, [ex, ez], { timeout: 60000 });
    await shot('corner-' + name);
  }
  // The scanner at the far corner, with the squad there.
  await ev(() => { const w = window.__wetwire, c = w.agents[0].inCar, b = w.LEVEL.bounds; c.x = b[2] - 55; c.z = b[3] - 28; c.path = null; c.route = null; w.camT.set(c.x, 0, c.z); });
  await page.waitForTimeout(400);
  await shot('scanner-far');

  // A level need not be square: the raster, scanner and ground follow each axis.
  const wide = await ev(([def, md]) => {
    const w = window.__wetwire, g = w.GW;
    w.defineLevel('wide', def); w.startMission(md); w.MS.objs = [{ id: 'kill', text: 'x', st: 'open' }, { id: 'out', text: 'x', st: 'open' }]; w.SCAN.img = null; w.drawScanner();
    const [n, m] = [def.bounds[2], def.bounds[3]], i = w.SCAN.img, verts = w.G.p.length / 3;
    const path = w.findPath(62, 36, 62 + 67 * 3, 36 + 47 * 2);
    return { GW: w.GW, kept: g === w.GW, scan: [i.width, i.height], past: w.walk[(m + 5) * g + 20], open: w.walk[(m - 2) * g + 62], path: !!path, verts, ground: w.groundY(n + 40, m + 40) };
  }, [gridLevel(320, 180), gridDef('wide')]);
  log(JSON.stringify(wide));
  expect(wide.kept && wide.scan[0] === 320 && wide.scan[1] === 180, 'a wide level sizes its scanner: ' + JSON.stringify(wide));
  expect(wide.past === 0 && wide.open === 1 && wide.path, 'a wide level is walkable to its own edge and no further: ' + JSON.stringify(wide));

  // The old maps don't move in the bigger buffer: same grids, same geometry, nothing walkable past their bounds.
  const again = await ev((ids) => {
    const w = window.__wetwire, out = {};
    for (const id of ids) {
      w.loadWorld(id, 'clear');
      const rows = [], g = w.GW; let leak = 0;
      for (let z = 0; z < 226; z++) { let s = ''; for (let x = 0; x < 226; x++) { const i = z * g + x; s += '#o?.'[w.walk[i] * 2 + (w.opq[i] ? 0 : 1)]; } rows.push(s); }
      for (let z = 0; z < g; z++) for (let x = z < 226 ? 226 : 0; x < g; x++) if (w.walk[z * g + x]) leak++;
      out[id] = { rows, leak, counts: [w.G.p.length, w.WORLD.lights.length, w.WORLD.solids.length, w.WORLD.gen.length] };
    }
    return out;
  }, OLD);
  for (const id of OLD) {
    const stored = readFileSync(join(root, 'tests', 'walkgrid', id + '.txt'), 'utf8').trim().split('\n'), r = again[id];
    let diff = 0; stored.forEach((row, z) => { if (row !== r.rows[z]) diff++; });
    expect(diff === 0, id + ' grid unchanged in the bigger buffer, ' + diff + ' rows differ');
    expect(r.leak === 0, id + ' has nothing walkable past its bounds, ' + r.leak);
    expect(r.counts.join() === small.counts[id].join(), id + ' geometry unchanged: ' + r.counts + ' against ' + small.counts[id]);
  }
};
