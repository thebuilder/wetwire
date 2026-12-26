import { fieldCompany } from './support';
import { agentStats, heatTier } from './campaign';
import { $, R, REDUCED, Rpick, Rr, SEED, clamp, lerp, portraitPhone, setSEED } from './core';
import { GW, NEONS, WORLD, openCells, setBarrels, walk } from './world_head';
import { CONT_COLS } from './city_fns';
import { CX0, CX1, CZ0, CZ1, ROADX, ruskPost } from './world_build';
import { LEVEL, LEVELS, PEDS, RN, edgeOf, inPlay, nearestPed, pedPos, randomPed } from './layout';
import { outfits } from './agentmodel';
import { parts, tracers } from './models';
import { loadWorld, placeBed, setGateCells } from './world_load';
import { wireAudio, camT, camYaw, camYawTo, findPath, nearestNode, nearestOpen, nearestRoad, playBed, playMusic, playSet, roadRoute, routeLen, setCamYaw, setCamYawTo } from './engine';
import { SAVE, setSAVE, store, WEAPONS, derive, lookOf, practice } from './campaign';
import { say, sayLog } from './sim';
import { fires, setFires, setScreamT } from './chaos';
import { SCRIPTS } from './missions';
import { buildSquadRows } from './hud';
import { setPause } from './tactical';
import { startTutorial } from './tutorial';

/* ================================================================ mission state */
export const SKINS = [[0.85, 0.66, 0.52], [0.72, 0.52, 0.38], [0.55, 0.38, 0.27], [0.38, 0.26, 0.19], [0.9, 0.76, 0.64]];
const JACKETS = [[0.25, 0.07, 0.07], [0.17, 0.17, 0.19], [0.3, 0.21, 0.11], [0.07, 0.13, 0.2], [0.36, 0.3, 0.05], [0.05, 0.21, 0.21], [0.38, 0.38, 0.4], [0.2, 0.05, 0.2], [0.12, 0.1, 0.09]];
const CAR_COLS = [[0.7, 0.7, 0.72], [0.14, 0.14, 0.16], [0.5, 0.08, 0.08], [0.1, 0.22, 0.4], [0.75, 0.6, 0.2], [0.2, 0.35, 0.3], [0.45, 0.45, 0.5]];
export let MS = null;
export function setMS(v: typeof MS) { return MS = v; }
export let people = [], agents = [], cars = [], rockets = [], dyn = [], decals = [], turrets = [], flyers = [], pickups = [], train = { z: -80, speed: 20, wait: 0 };
export function setAgents(v: typeof agents) { return agents = v; }
export let blackouts = [], beams = [], stats: any = {}, heat = 0, heatPeak = 0, lastLoud = -99, lastCombat = -99, dispatchT = 0, corpWaves = 0;
export function setBlackouts(v: typeof blackouts) { return blackouts = v; }
export function setBeams(v: typeof beams) { return beams = v; }
export function setHeat(v: typeof heat) { return heat = v; }
export function setHeatPeak(v: typeof heatPeak) { return heatPeak = v; }
export function setLastLoud(v: typeof lastLoud) { return lastLoud = v; }
export function setLastCombat(v: typeof lastCombat) { return lastCombat = v; }
export function setDispatchT(v: typeof dispatchT) { return dispatchT = v; }
export function setCorpWaves(v: typeof corpWaves) { return corpWaves = v; }
export let time = 0, missionT = 0, state = 'boot', target = null, hackOn = false, hackT = 0, timeScale = 1, fireMode = false, nextId = 1, selected = new Set<any>();
export function setTime(v: typeof time) { return time = v; }
export function setMissionT(v: typeof missionT) { return missionT = v; }
export function setState(v: typeof state) { return state = v; }
export function setTarget(v: typeof target) { return target = v; }
export function setHackOn(v: typeof hackOn) { return hackOn = v; }
// Keep the clock linear so reversing mid-transition retraces the same path.
let wirePhase = 0;
export function advanceWireView(dt: number) {
  wirePhase = REDUCED ? Number(hackOn) : clamp(wirePhase + (hackOn ? dt : -dt) / .48, 0, 1);
  hackT = wirePhase * wirePhase * (3 - 2 * wirePhase);
}
export function setTimeScale(v: typeof timeScale) { return timeScale = v; }
export function setFireMode(v: typeof fireMode) { return fireMode = v; }
export function setSelected(v: typeof selected) { return selected = v; }
export let spotLogT = -99, lastKeyT = 0, lastKey = '', hackJob = null;
export function setSpotLogT(v: typeof spotLogT) { return spotLogT = v; }
export function setLastKeyT(v: typeof lastKeyT) { return lastKeyT = v; }
export function setLastKey(v: typeof lastKey) { return lastKey = v; }
export function setHackJob(v: typeof hackJob) { return hackJob = v; }

export function mkPerson(o) {
  const p = Object.assign({ id: nextId++, x: 0, z: 0, yaw: 0, elev: 0, hp: 100, maxHp: 100, dead: false, deadT: 0, phase: R() * 6, walk: 0, aim: 0, flash: 0,
    color: [0.3, 0.3, 0.3], skin: Rpick(SKINS), rim: [0, 0, 0], umb: 0, armed: 0, coat: 0, scale: 1, state: 'walk', speed: 1.4, path: null,
    cd: 0, t: 0, kind: 'civ', fac: 'civ', stun: 0, inCar: null, jackT: 0, react: 0, dir: 1, bi: 0, bj: 0, s: 0, alerted: false, sus: 0, mag: 0, reloadT: 0 }, o);
  people.push(p); return p;
}
/* pedestrians walk sidewalk segments of the level's street graph (PEDS); seg + s (metres along it) + dir */
export function spawnCiv(seg?, s?) {
  if (seg == null) [seg, s] = randomPed();
  const pp = pedPos(seg, s), lat = Rr(-0.7, 0.7), nx = -pp[3], nz = pp[2];
  const c = mkPerson({ kind: 'civ', fac: 'civ', seg, s, lat, dir: R() < 0.5 ? 1 : -1, x: pp[0] + nx * lat, z: pp[1] + nz * lat, speed: Rr(1.1, 1.7), color: Rpick(JACKETS), umb: R() < 0.38 ? 1 : 0, hp: 40, maxHp: 40, scale: Rr(0.93, 1.05) });
  if (c.umb) c.rim = Rpick(NEONS);
  return c;
}
/* cars drive node to node over the road graph (RN); route items are node ids or { pt: [x, z] } */
export function mkCar(model, ni, o?) {
  const n = RN?.nodes[ni] ?? { x: 0, z: 0 };
  const c = Object.assign({ id: nextId++, model, x: n.x, z: n.z, yaw: 0, speed: 0, cruise: Rr(7, 9.5), hp: 120, maxHp: 120, wreck: 0, burn: 0,
    node: ni, prev: null, next: null, tx: n.x, tz: n.z, route: null, driver: 'civ', roam: true, occ: [], color: Rpick(CAR_COLS), glow: Rpick(NEONS),
    stopT: 0, ignoreT: 0, parked: false, idle: false, hackT: 0, stall: 0, armor: null }, o);
  if (!c.parked) pickNext(c);
  if (c.next != null && !c.parked) c.yaw = Math.atan2(c.tx - c.x, c.tz - c.z);
  cars.push(c); return c;
}
export function mkCarAt(model, x, z, yaw, o) {
  const c = mkCar(model, 0, Object.assign({ parked: true, idle: true, roam: false, driver: 'none' }, o));
  c.x = x; c.z = z; c.tx = x; c.tz = z; c.yaw = yaw; c.node = nearestNode(x, z);
  return c;
}
const laneOf = (a, b) => { const e = RN && edgeOf(a, b); return e ? e.w / 4 : 2.5; };
export function pickNext(c) {
  c.lane = null;
  c.pass = null;
  let nxt;
  if (c.loop && !c.route?.length && c.roam) c.route = c.loop.slice();
  if (c.route && c.route.length) nxt = c.route.shift();
  else {
    if (!c.roam || !RN) { c.idle = true; if (c.onArrive) { const f = c.onArrive; c.onArrive = null; f(c); } return; }
    // civilian traffic that reaches the edge of the world re-enters somewhere else
    if (c.driver === 'civ' && RN.exits.includes(c.node) && c.prev != null && RN.exits.length > 1 && Math.hypot(c.x - camT.x, c.z - camT.z) > 110) {
      const ex = Rpick(RN.exits.filter((i) => i !== c.node)), n = RN.nodes[ex];
      c.x = n.x; c.z = n.z; c.node = ex; c.prev = null;
    }
    const adj = c.driver === 'civ' && RN.through[c.node].length ? RN.through[c.node] : RN.nodes[c.node].adj;
    const opts = adj.filter((n) => n !== c.prev);
    nxt = opts.length ? Rpick(opts) : (c.prev != null ? c.prev : adj[0]);
  }
  c.idle = false;
  if (nxt.pt) { c.next = c.node; c.tx = nxt.pt[0]; c.tz = nxt.pt[1]; c.lane = nxt.lane; return; }
  c.next = nxt;
  if (c.driver === 'civ' || c.driver === 'player') c.lane = laneDirection(c.node,nxt);
  const pt = lanePoint(c.node,nxt);
  c.tx = pt.x; c.tz = pt.z;
}
function laneDirection(node, nxt) {
  const to = RN.nodes[nxt], from = RN.nodes[node] || to;
  const dx = to.x-from.x, dz = to.z-from.z, len = Math.hypot(dx,dz) || 1;
  return {x:dx/len, z:dz/len};
}
export function lanePoint(node, nxt) {
  const np = RN.nodes[nxt], {x:hx,z:hz} = laneDirection(node,nxt), ln = laneOf(node,nxt);
  return {x:np.x - hz * ln, z:np.z + hx * ln};
}
export const CAR_HALF = { sedan: [1.0, 2.2], police: [1.0, 2.2], van: [1.05, 2.4], limo: [1.0, 3.2], jeep: [1.0, 2.1], truck: [1.25, 3.45], spinner: [1.0, 2.2] };
/* A path is for a point. A car takes a gate square on, down its centre line from well back, or its body meets the panel and the posts */
function throughGates(c, path) {
  for (const g of WORLD.gates) {
    const cx = (g.x0 + g.x1) / 2;
    let px = c.x, pz = c.z, hit = false;
    for (const p of path) { if ((pz - g.z) * (p.z - g.z) < 0 && Math.abs(px + (p.x - px) * (g.z - pz) / (p.z - pz) - cx) < 8) hit = true; px = p.x; pz = p.z; }
    if (!hit) continue;
    const s = Math.sign(c.z - g.z), l = path[path.length - 1], nearD = Math.min(5.5, Math.abs(c.z - g.z) - 1), farD = Math.abs(l.z - g.z);
    const near = { x: cx, z: g.z + s * nearD }, far = farD > 9 ? { x: cx, z: g.z - s * 9 } : l;
    const a = findPath(c.x, c.z, near.x, near.z), b = far === l ? [] : findPath(far.x, far.z, l.x, l.z);
    if (a && b) return [...a, near, far, ...b];
  }
  return path;
}
export function driveTo(c, x, z) {
  if (WORLD.kind !== 'city' || !RN?.nodes.length) {
    const pass = c.side === 'corp' && !c.hot ? WORLD.gates.filter((g) => g.open <= 0.5 && !(g.lockT > 0)) : [];   // its own gates open for it
    for (const g of pass) openCells(g.x0, g.z - 0.5, g.x1, g.z + 0.5);
    const free = walk.slice();
    if (WORLD.kind === 'compound') {   // a car has a body, so it keeps 2 m off anything solid. And past the fence it has the road, not the woods
      const b = LEVEL.bounds;
      for (let iz = b[1] + 2; iz < b[3] - 2; iz++) for (let ix = b[0] + 2; ix < b[2] - 2; ix++) {
        if (!free[iz * GW + ix]) { for (let dz = -2; dz <= 2; dz++) walk.fill(0, (iz + dz) * GW + ix - 2, (iz + dz) * GW + ix + 3); }
        else if ((ix < CX0 || ix >= CX1 || iz < CZ0 || iz >= CZ1) && Math.abs(ix + 0.5 - ROADX) > 5) walk[iz * GW + ix] = 0;
      }
      x = z < CZ0 || z > CZ1 ? clamp(x, ROADX - 4, ROADX + 4) : clamp(x, CX0 + 2, CX1 - 2);
      for (const g of WORLD.gates) {   // parked short of a gate that isn't open, not with its nose through the panel
        const s = Math.sign(c.z - g.z) || 1, back = (CAR_HALF[c.model] || CAR_HALF.sedan)[1] + 0.6, d = (z - g.z) * s;
        if (g.open < 0.95 && d < back && d > -1.5 && x > g.x0 - 1 && x < g.x1 + 1) z = g.z + s * back;
      }
    }
    let path = findPath(c.x, c.z, x, z);
    if (path) path = throughGates(c, path);
    walk.set(free);
    for (const g of pass) setGateCells(g);
    if (!path) return [c.x, c.z];
    c.route = path.map((p) => ({ pt: [p.x, p.z] })); c.idle = false; c.parked = false; pickNext(c);
    const l = path[path.length - 1]; return [l.x, l.z];
  }
  // A new order can arrive anywhere along a road, including mid-turn.
  const from = nearestRoad(c.x, c.z), to = nearestRoad(x, z);
  if (!from || !to) return [c.x, c.z];
  let route = [], forward = to.t >= from.t;
  if (from.e !== to.e) {
    let best = Infinity;
    for (const start of [from.e.a, from.e.b]) for (const end of [to.e.a, to.e.b]) {
      const via = roadRoute(start, end);
      if (start !== end && !via.length) continue;
      const approach = (start === from.e.a ? from.t : 1-from.t) * from.e.len;
      const finish = (end === to.e.a ? to.t : 1-to.t) * to.e.len;
      // Prefer continuing ahead when two routes are nearly tied. A deliberate
      // click behind us on this road still takes the direct path.
      const behind = (RN.nodes[start].x-c.x)*Math.sin(c.yaw) + (RN.nodes[start].z-c.z)*Math.cos(c.yaw) < -1;
      const cost = approach + routeLen(start, via) + finish + (behind && c.speed > 1 ? 6 : 0);
      if (cost >= best) continue;
      best = cost;
      forward = end === to.e.a;
      // Already inside the junction? Don't double back to its centre.
      route = approach < from.e.w/2 ? via : [start, ...via];
      c.node = approach < from.e.w/2 ? start : start === from.e.a ? from.e.b : from.e.a;
    }
    if (best === Infinity) return [c.x, c.z];
  } else {
    c.node = forward ? from.e.a : from.e.b;
  }
  const start = forward ? to.e.a : to.e.b, end = forward ? to.e.b : to.e.a;
  const lane = lanePoint(start, end), node = RN.nodes[end];
  let approach = laneDirection(start, end);
  const pt = [to.x + lane.x - node.x, to.z + lane.z - node.z];
  // A click on a junction ends in the approach lane, without an extra
  // sideways waypoint across the intersection.
  if (route.length && Math.hypot(to.x-RN.nodes[start].x,to.z-RN.nodes[start].z) < 1) {
    const prev = route.length > 1 ? route[route.length-2] : c.node;
    const last = route.pop(), stop = lanePoint(prev, last);
    approach = laneDirection(prev, last);
    pt[0] = stop.x; pt[1] = stop.z;
  }
  c.route = [...route, { pt, lane:approach }]; c.idle = false; c.parked = false; pickNext(c);
  return pt;
}

/* ---------------------------------------------------------------- mission setup */
export function clearMission() {
  if (hackOn) wireAudio(false);
  nextId = 1; people = []; cars = []; rockets = []; dyn = []; decals = []; turrets = []; flyers = []; pickups = []; parts.length = 0; tracers.length = 0;
  blackouts = []; beams = []; hackJob = null; setFires([]); setBarrels([]); setScreamT(-9); sayLog.length = 0;
  stats = { civ: 0, cops: 0, hostiles: 0, jacked: 0, hacks: 0, lost: 0, shots: 0, loud: 0 };
  heat = 0; heatPeak = 0; lastLoud = -99; lastCombat = -99; dispatchT = 6; corpWaves = 0;
  time = 0; missionT = 0; hackOn = false; wirePhase = hackT = 0; timeScale = 1; fireMode = false; selected = new Set<any>(); spotLogT = -99; target = null;
  train = { z: -80, speed: 20, wait: 0 };
}
const coats = [[.04,.218,.204],[.356,.095,.052],[.115,.222,.381],[.238,.096,.285]];
const trims = [[.36,.91,.76],[1,.59,.21],[.48,.746,1],[.84,.56,.98]];
export function makeAgent(r, i, x, z, yaw) {
    const d = agentStats(r);
    const sp = nearestOpen(x, z, 5) || [x, z];
    const look = lookOf(r);
    const starter = outfits.indexOf(r.name);
    const outfit = starter >= 0 ? starter : ({ crop:0, slick:0, bob:1, bald:2, mohawk:3 })[look.hair];
    const fieldLook = { outfit, hair:look.hair, scar:look.scar, mods:r.mods };
    return mkPerson({ kind: 'agent', fieldLook, fac: 'player', idx: i, rec: r, name: r.name, x: sp[0], z: sp[1], hp: 200, maxHp: 200,
      color: coats[outfit], skin: SKINS[[0, 2, 3][look.skin]], rim: trims[outfit], coat: 2, armed: 0, scale: r.sex === 'f' ? 1.06 : 1.12,
      slots: r.slots.slice(), cur: r.slots[0] ? 0 : 1, ammo: JSON.parse(JSON.stringify(r.ammo)), cell: 100, gear: r.gear, gearUsed: false, charges: r.charges || 0, d,
      dose: { adr: 0, per: 0, int: 0 }, sync: 1, crash: 0, lastHit: -99, lastShot: -99, ftarget: null, fpoint: null, fpointT: 0, yaw, link: null, linkT: 0, healT: 0, kills: 0 });
}
function spawnAgents(x, z, yaw) {
  const recs = SAVE.agents.filter((r) => r.alive && r.deploy).slice(0, MS.def.max);
  agents = recs.map((r, i) => {
    if (WORLD.kind === 'compound') {
      // Fan out across the road, keeping the deck carrier beside the junction.
      const offset = [0, 1, -1, 2][i];
      return makeAgent(r, i, x - 1 + offset * 2.8, z, yaw);
    }
    return makeAgent(r, i, x - 1 + (i % 2) * 1.6, z + Math.floor(i / 2) * 1.6, yaw);
  });
  selected = new Set(agents);
}
export function militia(x, z, weapon, o) {
  const w = WEAPONS[weapon];
  return mkPerson(Object.assign({ kind: 'militia', fac: 'corp', state: 'post', x, z, postX: x, postZ: z, yaw: 0, postYaw: 0, hp: 60, maxHp: 60, weapon, mag: w.mag || 99,
    color: [0.15, 0.17, 0.09], skin: Rpick(SKINS), rim: [0.6, 0.3, 0.08], coat: 0, armed: 1, speed: 1.4, scale: Rr(0.98, 1.06) }, o));
}
function setupCompound() {
  const vx = WORLD.van[0], vz = WORLD.van[1];
  spawnAgents(ROADX - 3, vz - 8, Math.PI);
  MS.van = mkCarAt('van', vx, vz, Math.PI, { color: [0.12, 0.13, 0.15], glow: [0.3, 1, 0.85], hp: 200, maxHp: 200 });
  MS.jeep = mkCarAt('jeep', 147, 64, Math.PI, { color: [0.24, 0.27, 0.15], glow: [1, 0.6, 0.2], hp: 160, maxHp: 160, side: 'corp', armor: { bullet: 0.4, shot: 0.4 } });
  mkCarAt('truck', 140, 112, 0, { color: [0.22, 0.25, 0.14], glow: [1, 0.6, 0.2], hp: 260, maxHp: 260, side: 'corp' });
  const wr = mkCarAt('sedan', ROADX + 6, 178, 0.3, { color: [0.3, 0.2, 0.15] }); wr.wreck = 1;
  const tw = WORLD.towers;
  militia(110, 148.5, 'pistol', { yaw: 0, postYaw: 0 });   // any further back the gate sign crosses him at first sight
  militia(116.5, 146, 'shotgun', { yaw: 0, postYaw: 0 });
  militia(tw[2].x, tw[2].z, 'rifle', { elev: tw[2].y, yaw: tw[2].base, postYaw: tw[2].base, tower: tw[2] });
  militia(tw[3].x, tw[3].z, 'uzi', { elev: tw[3].y, yaw: tw[3].base, postYaw: tw[3].base, tower: tw[3] });
  // The rifle sentry watches the gate from behind the guardhouse barrier.
  militia(122.5, 117.35, 'rifle', { holdPost: true, yaw: -.2, postYaw: -.2 });
  militia(119.5, 131, 'uzi', { state: 'patrol', wp: [[119.5, 131], [119.5, 96.5], [108, 96.5], [108, 131]], wi: 1 });
  militia(72, 96, 'shotgun', { state: 'patrol', wp: [[72, 96], [98, 96], [98, 105], [72, 105]], wi: 1 });
  militia(141, 66, 'pistol', { sheltered:true, yaw: Math.PI * 0.2, postYaw: Math.PI * 0.2 });
  militia(113, 54, 'pistol', { yaw: Math.PI, postYaw: Math.PI });
  const col = mkPerson({ kind: 'colonel', fac: 'corp', state: 'post', x: ruskPost[0], z: ruskPost[1], postX: ruskPost[0], postZ: ruskPost[1], yaw: 0, postYaw: 0, hp: 120, maxHp: 120, weapon: 'pistol', mag: 13,
    color: [.58,.47,.29], skin: SKINS[1], rim: [1, 0.2, 0.15], coat: 2, armed: 1, speed: 1.4, scale: 1.08 });
  target = col;
  militia(109, 74.2, 'shotgun', { yaw: 0.2, postYaw: 0.2, guard: col, hp: 80, maxHp: 80 });
  militia(117, 74.2, 'shotgun', { yaw: -0.2, postYaw: -0.2, guard: col, hp: 80, maxHp: 80 });
  MS.objs = [{ id: 'kill', text: 'Eliminate Colonel Rusk', st: 'open' }, { id: 'out', text: 'Return to the van', st: 'open' }];
  MS.alarm = 0; MS.radioJam = 0; MS.reinfT = -1; MS.reinfSent = false; MS.firstAlert = 0; MS.alertSince = -1;
  // Keep the van in the playable area above the portrait squad controls.
  if (portraitPhone.matches) camT.set(ROADX - 4, 0, vz - 12);
  else camT.set(ROADX - 12, 0, vz - 28);
  setCamYaw(setCamYawTo(Math.PI / 4));
}
function setupCity(def) {
  const L = LEVEL, SP = L.spots, start = SP.start;
  spawnAgents(start[0], start[1], Math.PI);
  setSEED(99 + Math.floor(R() * 1000));
  const HIVIS = [[0.6, 0.3, 0.04], [0.5, 0.45, 0.04], [0.2, 0.2, 0.22], [0.12, 0.2, 0.3]], LAB = [[0.78, 0.8, 0.84], [0.2, 0.22, 0.28], [0.3, 0.3, 0.32], [0.7, 0.72, 0.75]];
  const near = PEDS.map((g, i) => i).filter((i) => PEDS[i].inside && Math.hypot((PEDS[i].p0[0] + PEDS[i].p1[0]) / 2 - start[0], (PEDS[i].p0[1] + PEDS[i].p1[1]) / 2 - start[1]) < 50);
  for (let i = 0; i < (L.civs ?? 120); i++) {
    const seg = i < 30 && near.length ? Rpick(near) : null;
    const c = seg != null ? spawnCiv(seg, R() * PEDS[seg].len) : spawnCiv();
    if (L.style === 'docks') { c.color = Rpick(HIVIS); c.umb = 0; c.rim = [0, 0, 0]; } else if (L.style === 'campus') { c.color = Rpick(LAB); c.umb = 0; c.rim = [0, 0, 0]; }
  }
  for (let i = 0; i < (L.police === false ? 0 : 4 + heatTier()); i++) {
    const c = spawnCiv(); Object.assign(c, { kind: 'cop', fac: 'law', state: 'patrol', speed: 1.3, hp: 70, maxHp: 70, color: [0.06, 0.09, 0.22], rim: [0.2, 0.45, 1], umb: 0, coat: 1, armed: 0, weapon: 'pistol', mag: 13, scale: 1 });
  }
  const carNodes = RN.nodes.map((n, i) => i).filter((i) => RN.through[i].length && inPlay(RN.nodes[i].x, RN.nodes[i].z, -20));
  const count = L.traffic ?? 16;
  for (let i = 0, tries = 0; carNodes.length && i < count && tries < count*4; tries++) {
    const c = mkCar(L.style === 'docks' && R() < 0.4 ? 'truck' : R() < 0.18 ? 'van' : 'sedan', Rpick(carNodes));
    if (c.model === 'truck') { c.color = Rpick(CONT_COLS); c.cruise = 6; }
    // Sample one distance along the lane, with room for both hulls. Separate
    // x/z draws used to put trucks off diagonal roads and inside other cars.
    const edge = edgeOf(c.node,c.next), length = edge.len;
    const margin = CAR_HALF[c.model][1]+3;
    if (length < 2*margin) { cars.pop(); continue; }
    const dx = (RN.nodes[c.next].x-c.x)/length, dz = (RN.nodes[c.next].z-c.z)/length;
    const start = R(), stride = Rr(.3,.45);
    let placed = false;
    for (let j=0; j<12; j++) {
      const back = lerp(margin, length-margin, (start+j*stride)%1);
      const x = c.tx-dx*back, z = c.tz-dz*back;
      if (cars.some(o => o!==c && Math.hypot(x-o.x,z-o.z) < CAR_HALF[c.model][1]+CAR_HALF[o.model][1]+1)) continue;
      c.x=x; c.z=z; c.yaw=Math.atan2(dx,dz); placed=true; break;
    }
    if (placed) i++;
    else cars.pop();
  }
  for (const [x, z] of WORLD.turretSpots) turrets.push({ x, z, yaw: 0, hp: 160, maxHp: 160, dead: false, friendly: 0, cd: 0, flash: 0, kind: 'turret', alerted: true, fac: 'corp' });
  turrets.forEach((t, i) => WORLD.nodes.push({ type: 'turret', level: 'mil', x: t.x, y: 1.5, z: t.z, ref: t, label: 'SENTRY-' + (i + 1) }));
  spawnFlyers(18);
  if (def.id === 'varga') {
    target = mkCar('limo', nearestNode(...(SP.limo as [number, number])), { cruise: 6.5, hp: 520, maxHp: 520, driver: 'target', color: [0.06, 0.06, 0.07], glow: [1, 0.25, 0.5], armor: { bullet: 0.2, shot: 0.15, beam: 0.6, blast: 1 } });
    const V = MS.vargaP = mkPerson({ kind: 'exec', fac: 'corp', state: 'ride', inCar: target, x: target.x, z: target.z, hp: 90, maxHp: 90, color: [0.5, 0.08, 0.24], skin: SKINS[4], rim: [1, 0.3, 0.55], coat: 2, scale: 1.02 });
    target.occ = [V];
    for (const off of [[-1.5, -1.0], [1.5, -1.0]]) target.occ.push(mkPerson({ kind: 'corp', fac: 'corp', state: 'escort', guard: V, goff: off, inCar: target, x: target.x, z: target.z, hp: 150, maxHp: 150, weapon: 'corprifle', mag: 99,
      color: [0.55, 0.55, 0.6], skin: [0.2, 0.2, 0.22], rim: [1, 0.3, 0.55], coat: 2, armed: 1, scale: 1.08 }));
    MS.depot = mkCarAt('truck',182,111,Math.PI,{hp:130,maxHp:130,driver:'corp',color:[.24,.25,.27],glow:[1,.22,.33]});
    WORLD.nodes.push({type:'control',level:'sec',x:182,z:111,y:2.4,label:'SECURITY DEPOT',action:'SABOTAGE',fx:'HALVE BACKUP',
      onHack(){ MS.depotDisabled=true; say('SECURITY DEPOT OFFLINE',''); }});
    MS.vphase = 'roam'; MS.stopAt = 55;
    MS.objs = [{ id: 'kill', text: 'Eliminate Exec. Varga', st: 'open' }, { id: 'out', text: 'Reach the NE plaza', st: 'open' }];
  } else if (def.id === 'courier') {
    // A repeatable circuit, with normal traffic and pedestrian delays.
    const corners = L.circuit.map(([x,z]) => nearestNode(x,z));
    const loop = corners.flatMap((id,i) => roadRoute(id, corners[(i+1) % corners.length]));
    target = mkCar('van', corners[0], { loop, cruise: 7.5, hp: 300, maxHp: 300, driver: 'target', color: [0.1, 0.1, 0.12], glow: [1, 0.3, 0.55], armor: { bullet: 0.45, shot: 0.35, beam: 0.8, blast: 1 } });
    MS.objs = [{ id: 'kill', text: 'Recover the data case', st: 'open' }, { id: 'out', text: 'Reach the NE plaza', st: 'open' }];
  } else if (def.id === 'halden') {
    const [seg, s0] = nearestPed(SP.halden[0], SP.halden[1], true), lp = pedPos(seg, s0);
    target = mkPerson({ kind: 'civ', fac: 'civ', sci: true, seg, s: s0, lat: 0, dir: 1, x: lp[0], z: lp[1], speed: 1.15, hp: 85, maxHp: 85, color: [0.78, 0.8, 0.84], skin: SKINS[0], rim: [1, 0.62, 0.18], coat: 2, scale: 1.0 });
    for (const off of [[-1.4, -1.2], [1.4, -1.2]]) mkPerson({ kind: 'corp', fac: 'corp', state: 'escort', guard: target, goff: off, x: lp[0] + off[0], z: lp[1] + off[1], hp: 120, maxHp: 120, weapon: 'uzi', mag: 50,
      color: [0.1, 0.1, 0.12], skin: Rpick(SKINS), rim: [1, 0.3, 0.55], coat: 1, armed: 1, speed: 1.4, scale: 1.08 });
    MS.objs = [{ id: 'kill', text: 'Persuade Dr. Halden', st: 'open' }, { id: 'out', text: 'Walk her to the NE plaza', st: 'open' }];
  }
  if (SCRIPTS[def.id]) SCRIPTS[def.id].setup(def, L);
  MS.spooked = false;
  camT.set(start[0] + 4, 0, start[1] + 2); setCamYaw(setCamYawTo(Math.PI / 4));
}
/* flying cars cruise high straight lanes the level names (downtown only) */
export function spawnFlyers(n) {
  const lanes = LEVEL && LEVEL.flyLanes; if (!lanes) return;
  const b = LEVEL.bounds;
  for (let i = 0; i < n; i++) { const [ax, l] = Rpick(lanes); flyers.push({ ax, lane: l + (R() < 0.5 ? -3 : 3), pos: ax ? Rr(b[0] - 60, b[2] + 60) : Rr(b[1] - 60, b[3] + 60), y: Rr(24, 42), speed: Rr(9, 16) * (R() < 0.5 ? -1 : 1), color: Rpick(CAR_COLS), glow: Rpick(NEONS), ph: R() * 6 }); }
}
// A replay always starts from the same company, before pickups or settlement.
export function restartMission(checkpoint) {
  setSAVE(structuredClone(checkpoint.company));
  store();
  startMission(checkpoint.def, checkpoint.guided);
}
export function startMission(def, guided = false) {
  setPause(false);
  clearTimeout(MS?.endTimer);   // the last mission's debrief, if it was still on its way
  const checkpoint = { def, guided, company: structuredClone(SAVE) };
  MS = { def, checkpoint, objs: [], captured: [], ledger: [] };
  clearMission();
  loadWorld(def.level, def.weather);
  for (const n of WORLD.nodes) { n.cd = 0; n.patched = 0; }
  if (def.world === 'compound') setupCompound(); else setupCity(def);
  fieldCompany();
  $('#hud').classList.remove('wired');
  $('#bHack').classList.remove('on');
  $('#wirePanel').hidden = true;
  $('#tip').hidden = true;
  $('#cTitle').textContent = practice === def.id ? 'Practice // ' + def.title : 'Contract ' + def.code;
  $('#mName').textContent = def.world === 'city' ? (LEVELS[def.level].police === false ? 'Alert' : 'Heat') : 'Compound';
  $('#log').innerHTML = '';
  buildSquadRows(); renderObjs();
  state = 'play';
  $('#termS').hidden = true;
  $('#hud').hidden = false;
  startTutorial(guided);
  if (!playSet('sneak', 0)) playMusic('infiltration', 2);
  playBed(placeBed());
  if (!MS.tutorial) say('SQUAD DEPLOYED // ' + def.region.toUpperCase(), '');
  if (def.id !== 'courier' && def.id !== 'compound') say(MS.support || def.targetMsg || { varga: 'TARGET: PINK UNDERGLOW LIMO // ARMOURED', halden: 'TARGET: DR. HALDEN // WHITE COAT, TWO GUARDS' }[def.id], 'warn');
}
export function renderObjs() {
  $('#objs').innerHTML = MS.objs.map((o) => '<li class="' + (o.st === 'done' ? 'done' : o.st === 'fail' ? 'hot' : '') + '"><span class="m">' + (o.st === 'done' ? '[x]' : o.st === 'fail' ? '[!]' : '[ ]') + '</span><span>' + o.text + (o.st === 'fail' ? ' // FAILED' : '') + '</span>' + (o.st === 'fail' && o.id === 'kill' ? '<button id="bRetry">Restart</button>' : '<span class="num lbl" id="od-' + o.id + '"></span>') + '</li>').join('');
}
export function setObj(id, st) { const o = MS.objs.find((x) => x.id === id); if (o && o.st !== st) { o.st = st; renderObjs(); } }
