import { $, Rr, clamp } from './core';
import { WORLD, barrels, cellOk } from './world_head';
import { groundY } from './layout';
import { spawnP } from './models';
import { wireAudio, DPR, PPU, S, findPath, groundAt, nearestNode, nearestOpen, sfx, toScreen } from './engine';
import { CAR_HALF, MS, agents, cars, driveTo, hackOn, people, pickups, selected, setHackOn, spawnCiv, state, target, time, turrets } from './setup';
import { addHeat, agentWeapon, boardedInSight, deckOf, dropLink, jackBlocked, pathRoundCars, policeArrive, say, startReload } from './sim';
import { planCover } from './cover';
import { hover, setHover } from './input';
import { hudSquad } from './hud';

/* ================================================================ commands */
export function selAlive() { return [...selected].filter((a) => !a.dead); }
export function fieldTeam() {
  const team = selAlive();
  return team.length > 1 ? team.filter(a => !a.link && !a.jackTo) : team;
}
export function freeAgent(a) { a.orders = []; if (a.link) dropLink(a.link); a.jackTo = null; a.pickTarget = null; }
/* a watchtower drawn under the cursor: test the cursor ray at platform, mid and leg height */
export function towerUnder(px, py) {
  for (const t of WORLD.towers) for (const y of [t.y + 1.2, t.y * 0.66, t.y * 0.33]) { const g = groundAt(px, py, y); if (Math.abs(g[0] - t.x) < t.half + 0.3 && Math.abs(g[1] - t.z) < t.half + 0.3) return t; }
  return null;
}
export type Order = {
  kind: 'move' | 'pickup' | 'attack' | 'fire' | 'drive';
  // A shared destination identifies one squad order. The individual
  // coordinates include each agent's formation offset.
  point: { x:number, z:number };
  x: number;
  z: number;
  run?: boolean;
  cover?: boolean;
  tower?: any;
  target?: any;
  preview?: { x:number, z:number }[];
};

const MAX_ORDERS = 8;
function startOrder(unit, o: Order) {
  if (o.kind === 'drive') {
    const [x,z] = driveTo(unit, o.x, o.z);
    o.point = {x,z};
    unit.cruise = o.run ? 17 : unit.model === 'police' ? 14 : unit.model === 'truck' ? 10 : 12;
    return;
  }
  unit.go = null;
  unit.path = unit.climbTo = unit.auto = unit.ftarget = unit.fpoint = null;
  unit.pickTarget = null;
  unit.jackT = 0;
  unit.run = !!o.run;
  if (o.kind === 'attack') {
    unit.ftarget = o.target;
    return;
  }
  if (o.kind === 'fire') {
    unit.fpoint = [o.x,o.z];
    unit.fpointT = time + .9;
    return;
  }
  if (o.kind === 'pickup') unit.pickTarget = o.target;
  if (unit.onTower && unit.onTower === o.tower) return;
  const [x,z] = o.tower?.ladder ?? [o.x,o.z];
  if (unit.onTower || unit.climb) {
    const t = unit.onTower || unit.climb.t, k = unit.climb?.k ?? 1;
    unit.climb = {t, k, dir:-1, then:[x,z,unit.run,o.tower]};
    unit.onTower = null;
    return;
  }
  unit.climbTo = o.tower;
  unit.path = pathRoundCars(unit,x,z);
  if (!unit.path) unit.orders = [];
}

function issue(unit, order: Order, append: boolean) {
  const last = append && unit.orders?.at(-1);
  if (last) {
    if (last.kind === order.kind && last.target === order.target &&
        Math.hypot(last.point.x-order.point.x, last.point.z-order.point.z) < .6) {
      // The second click of a double-click upgrades that leg to a run.
      if (order.run && !last.run) {
        last.run = true;
        if (unit.orders.length === 1) {
          if (order.kind === 'drive') unit.cruise = 17;
          else unit.run = true;
        }
      }
      return;
    }
    if (unit.orders.length >= MAX_ORDERS) return;
    if (order.kind === 'move' || order.kind === 'pickup') {
      order.preview = findPath(last.x,last.z,order.x,order.z);
      if (!order.preview) return;
    }
    unit.orders.push(order);
    return;
  }
  if (!unit.model) freeAgent(unit);
  unit.orders = [order];
  startOrder(unit, order);
  if (unit.orders.length && (order.kind === 'move' || order.kind === 'drive')) {
    // One confirmation for the whole formation, at the accepted destination.
    MS.movePulse = { point:order.point, at:performance.now() };
  }
}

// Only the first order drives the simulation. Resolve the next route on
// arrival so a newly opened gate, moving target or destroyed car is respected.
export function advanceOrders(unit) {
  const orders: Order[] = unit.orders;
  if (!orders?.length) return;
  const active = orders[0];
  if (active.kind === 'drive') {
    if (!unit.idle) return;
  } else if (active.kind === 'attack') {
    const t = unit.ftarget;
    if (t && !t.dead && !t.wreck && !t.gone) return;
    unit.ftarget = unit.path = null;
  } else if (active.kind === 'fire') {
    if (unit.fpoint && time < unit.fpointT) return;
  } else if (unit.path?.length || unit.climb || unit.climbTo) return;
  orders.shift();
  while (orders.length) {
    const next = orders[0], t = next.target;
    if (next.kind === 'attack' && (t.dead || t.wreck || t.gone) ||
        next.kind === 'pickup' && !pickups.includes(t)) { orders.shift(); continue; }
    startOrder(unit, next);
    break;
  }
}

export function undoOrder() {
  const units = new Set(selAlive().map(a => a.inCar || a));
  for (const unit of units) {
    if (!unit.orders?.pop() || unit.orders.length) continue;
    if (unit.model) {
      unit.route = []; unit.idle = true; unit.pass = null;
    } else {
      unit.path = unit.go = unit.climbTo = unit.pickTarget = unit.ftarget = unit.fpoint = null;
      if (unit.climb) unit.climb.then = null;
      unit.run = false;
    }
  }
}

export function cmdPickup(a, item, append: boolean) {
  issue(a, {kind:'pickup', point:item, x:item.x, z:item.z, target:item}, append);
  sfx('ack', null, null, 1);
}

export function moveStarts(team, append:boolean) {
  return team.map(a => append && a.orders?.length ? a.orders.at(-1) : a);
}

export function assignSlots(starts: Order['point'][], candidates: Pick<Order,'x'|'z'|'cover'>[]) {
  // Leave unmatched agents in place when even the ground behind the line is boxed in.
  const positions = candidates.slice();
  while (positions.length<starts.length) positions.push(null);
  // Minimize crossing from the previous waypoint, including on a queued approach.
  let slots = positions.slice(0,starts.length), bestCost = Infinity;
  function assign(rest, order, cost:number) {
    if (cost>=bestCost) return;
    if (order.length===starts.length) { slots=order; bestCost=cost; return; }
    const start = starts[order.length];
    rest.forEach((p,i)=>assign(rest.filter((_,k)=>k!==i),[...order,p],
      p ? cost+(start.x-p.x)**2+(start.z-p.z)**2 : cost));
  }
  if (starts.length>1 && starts.length<=4) assign(positions,[],0);
  return slots;
}

export function cmdMove(x, z, run, append = false, pointer?: number[]) {
  const sel = fieldTeam(); if (!sel.length) return;
  const car = sel.find((a) => a.inCar)?.inCar;
  const point = {x,z};
  if (car) {
    issue(car, {kind:'drive', point, x, z, run}, append);
    sfx('ack', null, null, 1, run ? 1.25 : 1);
    return;
  }
  // a click on a cleared watchtower sends the squad up its ladder (it takes two)
  const tw = WORLD.towers.find((t) => Math.abs(x - t.x) < t.half + 0.6 && Math.abs(z - t.z) < t.half + 0.6);
  const twFree = tw && !people.some((p) => p.tower === tw && !p.dead);
  if (tw && !twFree) say('THE TOWER IS STILL MANNED', 'warn');
  let up = 0;
  const starts = moveStarts(sel,append);
  const line = tw ? null : planCover(x,z,starts,sel,pointer);
  const positions: Pick<Order,'x'|'z'|'cover'>[] = line ? line.slots : sel.length===1 ? [point] :
    [[-1.2,-1.2],[1.2,-1.2],[-1.2,1.2],[1.2,1.2]].map(([dx,dz])=>({x:x+dx,z:z+dz}));
  if (line) Object.assign(point,line.point);
  const slots = assignSlots(starts,positions);
  sel.forEach((a,i)=>{
    const slot = slots[i];
    if (!slot) return;
    const t = cellOk(slot.x,slot.z) ? slot : point;
    const climb = twFree && up < 2 && a.onTower !== tw ? tw : null; if (climb || a.onTower === tw) up++;
    issue(a, {kind:'move', point, x:t.x, z:t.z, run, cover:!!slot.cover, tower:climb || (a.onTower === tw ? tw : null)}, append);
  });
  sfx('ack', null, null, 1, run ? 1.25 : 1);
}
export function pickEntity(px, py, rad) {
  let best = null, bd = rad * DPR; const s = [0, 0, 0];
  for (const p of people) {
    if (p.dead || p.inCar) continue;
    toScreen(p.x, (p.elev || groundY(p.x, p.z)) + 1, p.z, s); const d = Math.hypot(s[0] - px, s[1] - py); if (d < bd) { bd = d; best = p; }
  }
  for (const c of cars) { if (c.wreck || c.gone) continue; toScreen(c.x, 0.8, c.z, s); const d = Math.hypot(s[0] - px, s[1] - py) - 6 * DPR; if (d < bd) { bd = d; best = c; } }
  for (const t of turrets) { if (t.dead) continue; toScreen(t.x, 1.2, t.z, s); const d = Math.hypot(s[0] - px, s[1] - py); if (d < bd) { bd = d; best = t; } }
  for (const f of WORLD.fixtures) {
    if (f.dead || MS.powerLost) continue;
    toScreen(f.x,f.y,f.z,s);
    const d=Math.hypot(s[0]-px,s[1]-py);
    if (d<Math.min(bd,12*DPR)) { bd=d; best=f; }
  }
  for (const b of barrels) { if (b.dead) continue; toScreen(b.x, b.big ? 3.5 : 0.6, b.z, s); const d = Math.hypot(s[0] - px, s[1] - py) - (b.big ? 10 : 2) * DPR; if (d < bd) { bd = d; best = b; } }
  return best;
}
/* The agent whose figure is under the cursor, measured to the line from feet to head so head and boots count, and a click just beside the squad stays a move.
   Close up the figure outgrows the margin, so it grows with the zoom. */
export function pickAgent(px: number, py: number, rad: number) {
  let best = null, bd = Math.max(rad * DPR, 0.4 * S * PPU); const f = [0, 0, 0], h = [0, 0, 0];
  for (const a of agents) {
    if (a.dead || a.inCar) continue;
    const y = a.elev || groundY(a.x, a.z); toScreen(a.x, y, a.z, f); toScreen(a.x, y + 1.8 * a.scale, a.z, h);
    const dx = h[0] - f[0], dy = h[1] - f[1], k = clamp(((px - f[0]) * dx + (py - f[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(f[0] + dx * k - px, f[1] + dy * k - py);
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}
export function pickPickup(px, py, rad) {
  let best = null, bd = rad * DPR; const s = [0, 0, 0];
  for (const it of pickups) { toScreen(it.x, groundY(it.x, it.z) + 0.3, it.z, s); const d = Math.hypot(s[0] - px, s[1] - py); if (d < bd) { bd = d; best = it; } }
  return best;
}
export const isJack = (a) => { const w = agentWeapon(a); return !!w && w.kind === 'jack'; };
/* where a fire order under the cursor really points: snap to whoever is under it (height aware, so a guard
   up a tower counts), then raised platforms, then the ground */
export let aimLock = null;
export function setAimLock(v: typeof aimLock) { return aimLock = v; }
export function aimAt(px, py) {
  const e = pickEntity(px, py, 16);
  if (e && e.kind !== 'agent' && e.fac !== 'follower') { aimLock = e; return [e.x, e.z]; }
  aimLock = null;
  for (const t of WORLD.towers) { const g = groundAt(px, py, t.y + 1); if (Math.abs(g[0] - t.x) < t.half && Math.abs(g[1] - t.z) < t.half) return g; }
  return groundAt(px, py);
}
// Only a Mind-jack can target a neutral person without explicit Fire.
export function tapTarget(px: number, py: number) {
  const e = pickEntity(px, py, Math.max(15, .5 * S * PPU / DPR));
  if (!e || e.friendly > 0) return false;
  const enemy = e.fac === 'corp' || (e.fac === 'law' && e.alerted);
  const vehicle = e.model && (e.driver === 'target' || e.driver === 'corp' ||
    (e.driver === 'police' && !e.parked) || e.occ?.some(p => p.fac === 'corp'));
  const team = fieldTeam().filter(a => !a.inCar && !a.link && !a.jackTo);
  const jack = (e.fac === 'civ' || e.fac === 'law') && team.some(isJack);
  if (!enemy && !vehicle && !jack) return false;
  if (!team.some(a => !isJack(a) || e.kind && e.kind !== 'turret')) return false;
  cmdAttack(px, py, false, e);
  return true;
}
export function cmdAttack(px, py, append = false, e = pickEntity(px, py, 22)) {
  const sel = selAlive().filter((a) => !a.inCar && !a.link && !a.jackTo); if (!sel.length) return;
  if (e && e.kind !== 'agent' && !(e.fac === 'follower' && sel.every(isJack))) {
    // A mixed selection gives a persuasion order to the jack carrier only.
    const jack = e.kind && e.kind !== 'turret' && e.fac !== 'follower' && sel.find(isJack);
    const blocked = jack && !append && jackBlocked(e);
    if (blocked) { say(blocked, 'warn'); return; }
    for (const a of jack ? [jack] : sel) {
      if (!jack && isJack(a)) continue;
      issue(a, {kind:'attack', point:e, target:e, x:e.x, z:e.z}, append);
    }
  } else {
    const [x,z] = aimAt(px, py), point = {x,z};
    for (const a of sel) if (!isJack(a)) issue(a, {kind:'fire', point, x, z}, append);
  }
}
export function setHoldFire(team, hold:boolean) {
  for (const a of team) {
    a.hold = hold;
    a.auto = null;
    a.react = 0;
  }
}
export function toggleDiscipline() {
  const team = selAlive();
  if (!team.length) return;
  const hold = team.some(a=>!a.hold);
  setHoldFire(team,hold);
  sfx('ui', null, null, .35, hold ? .85 : 1.2);
  hudSquad();
}
export function setSlot(i) {
  const sel = selAlive(); if (!sel.length) return;
  let any = false;
  for (const a of sel) { if (!a.slots[i] || a.cur === i) continue; a.cur = i; a.ftarget = null; a.fpoint = null; a.jackT = 0; a.reloadT = 0; any = true; }
  if (any) sfx('ui', null, null, 0.4, 1.3);
  hudSquad();
}
export function cmdReload() { for (const a of selAlive()) startReload(a); hudSquad(); }
export function cmdMedikit() {
  let used = false;
  for (const a of selAlive()) {
    if (a.gear !== 'medikit' || a.gearUsed || a.hp >= a.maxHp) continue;
    a.gearUsed = true; a.healT = 2; used = true; say(a.name + ' USED A MEDIKIT', '');
    for (let i = 0; i < 10; i++) spawnP(a.x, 1.2, a.z, Rr(-1, 1), Rr(0.5, 2), Rr(-1, 1), [0.5, 2.2, 1.8], 0.1, 0.6);
  }
  if (used) sfx('ui', null, null, 0.6, 0.8);
  else say('NO MEDIKIT TO USE // OR ALREADY HEALTHY', 'warn');
  hudSquad();
}
// The prompt and F use the same selected agents, vehicles and distance.
export function vehicleAction(sel = selAlive()) {
  const passenger = sel.find(a => a.inCar);
  if (passenger) return { car: passenger.inCar, exit: true, riders: [] };
  const free = sel.filter(a => !a.link && !a.jackTo);
  if (!free.length) return null;
  let car = null, nearest = 9;
  for (const c of cars) {
    if (c.wreck || c.gone || c.hackT > 0 || c === target || c.model === 'vtol' || c.occ?.length) continue;
    // Hovercraft can still slide sideways to pass with no forward speed.
    if (c.speed !== 0 || c.pass?.shift) continue;
    const patrol = c.driver === 'police' && (c.parked || c.stall > 0);
    if (c.driver !== 'none' && c.driver !== 'civ' && !patrol) continue;
    for (const a of free) {
      const d = Math.hypot(c.x-a.x,c.z-a.z);
      if (d < nearest) { nearest = d; car = c; }
    }
  }
  if (!car) return null;
  // Keep the interaction range unchanged. Measure nearby squadmates from
  // the hull so the far end of a formation can reach the same vehicle.
  const [width, length] = CAR_HALF[car.model] || CAR_HALF.sedan;
  const cs = Math.cos(car.yaw), sn = Math.sin(car.yaw);
  const riders = free.filter(a => {
    const dx = a.x - car.x, dz = a.z - car.z;
    const side = Math.max(0, Math.abs(dx * cs - dz * sn) - width);
    const end = Math.max(0, Math.abs(dx * sn + dz * cs) - length);
    return Math.hypot(side, end) < 10;
  });
  return { car, exit:false, riders };
}

export function toggleCar() {
  const action = vehicleAction();
  if (!action) return;
  const { car:best, riders } = action;
  if (action.exit) {
    const c = best;
    const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
    c.occ.forEach((a, i) => {
      const side = i % 2 ? 1.8 : -1.8;
      const row = c.occ.length <= 2 ? 0 : i < 2 ? 1 : -1;
      const sp = nearestOpen(c.x + cs * side + sn * row, c.z - sn * side + cs * row, 4) || [c.x, c.z];
      a.inCar = null; a.x = sp[0]; a.z = sp[1]; a.path = null;
    });
    c.orders = []; c.occ = []; c.driver = 'none'; c.parked = true; c.route = null;
    c.speed = 0; c.idle = true; c.pass = c.lane = null;
    say('SQUAD ON FOOT', ''); sfx('door', c.x, c.z, 0.7); hudSquad(); return;
  }
  if (best.driver === 'civ' && WORLD.kind === 'city') { const sp = nearestOpen(best.x + 2, best.z, 4) || [best.x, best.z]; const v = spawnCiv(); v.x = sp[0]; v.z = sp[1]; v.state = 'flee'; v.fx = best.x; v.fz = best.z; v.t = 8; }
  if (best.driver === 'police') {
    if (!best.parked) policeArrive(best);
    addHeat(6);
  }
  // Taking the controls ends an engine stall immediately.
  best.stall = 0;
  best.node = nearestNode(best.x, best.z); best.next = null; best.driver = 'player'; best.occ = riders; best.parked = false; best.route = []; best.idle = true;
  best.cruise = best.model === 'police' ? 14 : 12; best.speed = 0; best.roam = false;
  best.stopT = best.ignoreT = 0; best.pass = best.lane = null;
  for (const a of riders) { freeAgent(a); a.inCar = best; a.path = null; a.ftarget = null; }
  boardedInSight(best);
  sfx('door', best.x, best.z, 0.8); hudSquad();
}
export function setHack(on) {
  $('#gl').style.cursor=on ? 'default' : '';
  if (on === hackOn) return;
  wireAudio(on); setHackOn(on); $('#wirePanel').hidden = !on; $('#hud').classList.toggle('wired', on); $('#bHack').classList.toggle('on', on); setHover(null);
  MS.wirePreview = MS.followLink = MS.pendingDevice = null;
  MS.wireOpening = on;
  if (on) { MS.wireNode = null; MS.program = 'run'; MS.morePrograms = false; }
  $('#wireCard').hidden = true;
  if (on && state === 'play' && !agents.some((a) => !a.dead && deckOf(a))) say('NO DECK IN THE SQUAD // VIEW ONLY', 'warn');
  sfx('zap', null, null, 0.6, on ? 1 : 0.7);
}
