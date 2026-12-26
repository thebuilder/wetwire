import { canInvestigate, lureCandidate, jeepUnavailable, type Program, GRID_RADIUS, MANIFEST_TTL, LOADING_BAY, deckOf, distance, inspectHack, wired } from './wetwire';
export { HLEVEL, deckOf, connectedUplinkFor } from './wetwire';
import { $, R, Rpick, Rr, TAU, U, angDiff, clamp, lerp } from './core';
import { GW, WORLD, barrels, cellOk, openCells, opq, walk } from './world_head';
import { CX0, CX1, CZ0, CZ1, ROADX } from './world_build';
import { LEVEL, PEDS, RN, groundY, nearestPed, pedPos } from './layout';
import { parts, spawnP, tracer, tracers } from './models';
import { setGateCells } from './world_load';
import { SFX_SET, camT, findPath, losWalk, nearestNode, nearestOpen, roadRoute, setShake, sfx, shake } from './engine';
import { fullAmmo, GEAR, SAVE, WEAPONS, resDone, heatTier } from './campaign';
import { CAR_HALF, MS, SKINS, agents, beams, blackouts, cars, corpWaves, decals, dispatchT, driveTo, dyn, flyers, hackJob, heat, heatPeak, lastCombat, lastLoud, militia, missionT, mkCar, mkCarAt, mkPerson, people, pickNext, pickups, rockets, selected, setBlackouts, setCorpWaves, setDispatchT, setHackJob, setHeat, setHeatPeak, setLastCombat, setLastLoud, setObj, setSpotLogT, spotLogT, state, stats, target, time, train, turrets } from './setup';
import { addFire, burnTick, fires, flameShot, hurtBarrel, ignite, panic } from './chaos';
import { SCRIPTS, updateChairman } from './missions';
import { advanceOrders, selAlive } from './commands';
import { hudSquad } from './hud';
import { addNoise } from './tactical';

/* ================================================================ combat helpers */
export const group = (p) => p.fac === 'player' || p.fac === 'follower' ? 'P' : p.fac === 'law' ? 'L' : p.fac === 'corp' ? 'C' : 'N';
export function followerCount() {
  return people.filter(p => !p.dead && p.fac === 'follower').length;
}
export function jackNeed(p) {
  // A contract to kill can't be walked home. Halden and the courier are worth more alive.
  if (p.kind === 'colonel' || p.kind === 'exec' || p.kind === 'chairman' || (p === target && MS.def?.id !== 'halden')) return Infinity;
  if (p.kind === 'cop') return 2;
  if (p.warden) return 10;
  if (p.kind === 'corp' || p.kind === 'militia') return 6;
  return 0;
}
export function jackBlocked(p) {
  const need = jackNeed(p);
  if (!need) return '';
  if (need === Infinity) return 'IMMUNE TO MIND-JACK';
  const n = followerCount();
  return n < need ? 'MIND-JACK // ' + n + '/' + need + ' FOLLOWERS' : '';
}
function hostile(a, b) {
  // Halden's detail is trying to stop the extraction, not kill their VIP.
  if (a.guard === b && b.sci) return false;
  const ga = group(a), gb = group(b);
  if (ga === gb || ga === 'N' || gb === 'N') return false;
  if ((ga === 'L' && gb === 'C') || (ga === 'C' && gb === 'L')) return false;
  if (ga === 'P') return !!b.alerted;
  return !!a.alerted;
}
export function wallDist(x0, z0, dx, dz, max) {
  const b = LEVEL.bounds;
  for (let t = 0.5; t < max; t += 0.3) { const x = x0 + dx * t, z = z0 + dz * t; if (x < b[0] || z < b[1] || x >= b[2] || z >= b[3]) return max; if (opq[Math.floor(z) * GW + Math.floor(x)]) return t; }
  return max;
}
function rayCircle(x0, z0, dx, dz, cx, cz, r) {
  const ox = cx - x0, oz = cz - z0, t = ox * dx + oz * dz; if (t < 0) return -1;
  const px = ox - dx * t, pz = oz - dz * t, d2 = px * px + pz * pz; if (d2 > r * r) return -1;
  return t - Math.sqrt(r * r - d2);
}
export function hasLOS(a, b) { const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d < 0.01) return true; return wallDist(a.x, a.z, dx / d, dz / d, d) >= d - 0.6; }
function trace(shooter, x0, z0, dx, dz, range, pierce) {
  const wall = wallDist(x0, z0, dx, dz, range);
  const hits = [], sg = shooter ? group(shooter) : null;
  let hulk = 1e9;
  for (const p of people) {
    if (p.dead || p === shooter || p.inCar) continue;
    if (sg && group(p) === sg) continue;
    const t = rayCircle(x0, z0, dx, dz, p.x, p.z, 0.42 * p.scale); if (t >= 0 && t < wall) hits.push({ t, p });
  }
  for (const c of cars) {
    if (sg === 'P' && c.driver === 'player') continue;
    if (c.alt > 3 || c.gone) continue;
    if (c.occ && c.occ.includes(shooter)) continue;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    let best = -1;
    for (const o of [-1.4, 0, 1.4]) { const t = rayCircle(x0, z0, dx, dz, c.x + fx * o, c.z + fz * o, 1.05); if (t >= 0 && (best < 0 || t < best)) best = t; }
    // Nobody aims around a wreck, so it covers like a crate does and never stops a shot dead. Only a shot at the hulk itself hits it.
    if (c.wreck && shooter?.ftarget !== c) { if (best >= 0) hulk = Math.min(hulk, best); continue; }
    if (best >= 0 && best < wall) hits.push({ t: best, c });
  }
  for (const tu of turrets) {
    if (tu.dead) continue;
    if (sg === 'C' && !tu.friendly) continue; if (sg === 'P' && tu.friendly) continue;
    const t = rayCircle(x0, z0, dx, dz, tu.x, tu.z, 0.75); if (t >= 0 && t < wall) hits.push({ t, tu });
  }
  for (const b of barrels) { if (b.dead) continue; const t = rayCircle(x0, z0, dx, dz, b.x, b.z, b.r); if (t >= 0 && t < wall) hits.push({ t, b }); }
  // Only deliberately aimed shots intersect small overhead fixtures. Flat
  // ground fire passing under a lamp should still hit the guard behind it.
  const f=shooter?.ftarget;
  if (f?.fixture && !f.dead) {
    const t=rayCircle(x0,z0,dx,dz,f.x,f.z,f.fixture==='Generator' ? 1 : .68);
    if (t>=0 && t<=wall) hits.push({t,f});
  }
  for (const h of hits) h.over = h.t > hulk;
  hits.sort((a, b) => a.t - b.t);
  if (!pierce) return hits.length ? { end: hits[0].t, hits: [hits[0]] } : { end: wall, hits: [] };
  const stop = hits.find((h) => h.c || h.tu || h.b || h.f);
  return stop ? { end: stop.t, hits: hits.filter((h) => h.t <= stop.t) } : { end: wall, hits };
}
function addDecal(x, z, s, col, ty = 0, seed = R(), yaw = R()*TAU) {
  decals.push({x,z,s,col,ty,seed,yaw,y:groundY(x,z)+.03+decals.length*.0004});
  if (decals.length>96) decals.shift();
}
// Cosmetic impacts must not change who hits the next shot.
function scorch(x,z,s) {
  const seed=Math.abs(Math.sin(x*23.63+z*48.18));
  addDecal(x,z,s,[.027,.028,.032],1,seed,seed*TAU);
}
export function addDyn(x, y, z, r, c, life) { dyn.push({ x, y, z, r, c, life, max: life }); if (dyn.length > 40) dyn.shift(); }
export function addHeat(v) { if (WORLD.kind !== 'city') return; setHeat(clamp(heat + v, 0, 100)); setHeatPeak(Math.max(heatPeak, heat)); }
function hearShot(src, r, x, z) {
  if (!r) return;
  const g = group(src);
  if (g === 'P') { setLastLoud(time); stats.shots++; if (r > 8) stats.loud++; if (src.kind === 'agent' && time - (src.noiseT || -9) > 0.35) { src.noiseT = time; addNoise(x, z, r); if (r > 8) addHeat(.5); } }
  for (const p of people) {
    if (p.dead) continue;
    const d = Math.hypot(p.x - x, p.z - z); if (d > r) continue;
    if (p.fac === 'civ') { if (p.stun <= 0) { p.state = 'flee'; p.fx = x; p.fz = z; p.t = Rr(5, 9); } }
    else if (g === 'P' && (p.fac === 'law' || p.fac === 'corp')) {
      if (d>12 && d>r*.6 && !p.alerted && !hasLOS(p,src) && investigate(p,x,z)) continue;
      alertNpc(p, src.x, src.z, 'heard');
    }
  }
  if (WORLD.kind === 'city' && g === 'P' && target && target.model && !target.wreck && Math.hypot(target.x - x, target.z - z) < r + 6) spookVarga();
}
export function alertNpc(p, x, z, why) {
  if (p.dead || p.fac === 'follower') return;
  p.lastKnown = [x, z]; p.seenT = time;
  if (p.searchT) { p.searchT = 0; p.path = null; }
  if (p.alerted) return;
  p.home ??= p.check?.home || [p.x, p.z];
  p.check = p.idleAction = null;
  p.alerted = true; p.sus = 1; p.path = null;
  if (p.kind === 'colonel' && !MS.jeepLocked) { colonelFlee(); return; }
  p.state = 'hunt';
  if (p.kind === 'cop') { p.armed = 1; addHeat(7); if (time - (MS.copSaid || -99) > 6) { MS.copSaid = time; say('OFFICER ALERTED // HEAT RISING', 'warn'); } }
  if (p.kind === 'militia' && !p.raider) {
    p.shoutT = 0.8;
    if (!MS.firstAlert && why !== 'called') { MS.firstAlert = time; say(why === 'uplink' ? 'UPLINK DETECTED' : why === 'body' ? 'A GUARD FOUND A BODY' : why === 'light' ? 'SEARCHLIGHT CONTACT' : why === 'heard' ? 'GUARDS HEARD GUNFIRE' : why === 'car' ? 'A GUARD SPOTTED THE VEHICLE' : 'A GUARD SPOTTED THE SQUAD', 'warn'); }
  }
}
export function hurt(p, dmg, src) {
  if (p.dead) return;
  if (p.kind === 'agent') { dmg *= p.d.armor * (p.hp<p.maxHp/2 && resDone('smart') ? .8 : 1); p.lastHit = time; setLastCombat(time); }
  p.hp -= dmg; p.flash = 0.12;
  if (src && group(src) === 'P' && (p.fac === 'law' || p.fac === 'corp')) { setLastCombat(time); alertNpc(p, src.x, src.z, 'hit'); }
  if (p.hp <= 0) kill(p, src);
  else if (p.fac === 'civ') { p.state = 'flee'; p.fx = src ? src.x : p.x; p.fz = src ? src.z : p.z; p.t = 8; }
}
function dropWeapon(p) {
  let id = p.weapon; if (!id || !WEAPONS[id] || p.sleeper) return;
  if (WEAPONS[id].drop) id = WEAPONS[id].drop;
  const w = WEAPONS[id]; if (!w || w.npc) return;
  // A long fight leaves more guns than anyone needs. The oldest common ones go first.
  if (pickups.length > 28) { const old = pickups.findIndex(it => WEAPONS[it.id] && WEAPONS[it.id].energy == null && SAVE.avail.includes(it.id) && !it.claim); if (old >= 0) pickups.splice(old, 1); }
  const sp = nearestOpen(p.x + Rr(-0.5, 0.5), p.z + Rr(-0.5, 0.5), 5) || [p.x, p.z];
  pickups.push({ id, x: sp[0], z: sp[1], mag: w.energy != null ? 0 : w.mag, res: 0, spin: R() * 6 });
}
/* someone killed up on a watchtower topples over the railing, away from the shooter, onto open ground */
function towerAt(x, z) { return WORLD.towers.find((t) => Math.abs(x - t.x) < t.half + 0.2 && Math.abs(z - t.z) < t.half + 0.2); }
function fallFromTower(p, src) {
  const t = p.tower || p.onTower || towerAt(p.x, p.z);
  p.elev = 0; p.onTower = null; p.climb = null;
  if (!t) { const sp = nearestOpen(p.x, p.z, 4); if (sp) { p.x = sp[0]; p.z = sp[1]; } return; }
  let dx = p.x - (src ? src.x : t.x + 1), dz = p.z - (src ? src.z : t.z); const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  const sp = nearestOpen(t.x + dx * (t.half + 1.6), t.z + dz * (t.half + 1.6), 5) || [t.x + dx * 3.5, t.z + dz * 3.5];
  p.x = sp[0]; p.z = sp[1];
  for (let i = 0; i < 6; i++) spawnP(p.x, 0.3, p.z, Rr(-2, 2), Rr(1, 2.5), Rr(-2, 2), [0.12, 0.11, 0.1], 0.2, 0.6, 6);
}
export function kill(p, src) {
  if (p.flank) endFlank(p);
  // Only rank-and-file security can be brought back. Their first down
  // is the only one that awards a kill or drops equipment.
  if (p.kind==='militia' && p.fac==='corp' && !p.boss && !p.role && !p.guard &&
      !p.elev && !p.inCar && !p.revived && !(p.burnT>0) && !p.escaped)
    p.reviveUntil=time+9;
  p.dead = true; p.hp = 0; p.deadT = 0; p.aim = 0; p.walk = 0; p.umb = 0;
  // fall away from whatever did it: backwards if hit from the front, forwards if from behind
  p.fallDir = src && Math.sin(p.yaw) * (src.x - p.x) + Math.cos(p.yaw) * (src.z - p.z) < 0 ? -1 : 1;
  const startX=p.x, startZ=p.z;
  if (p.elev) fallFromTower(p, src);
  else if (src && src.x != null) { const dx = p.x - src.x, dz = p.z - src.z, dl = Math.hypot(dx, dz) || 1, k = Rr(0.5, 1.1); if (cellOk(p.x + dx / dl * k, p.z + dz / dl * k)) { p.x += dx / dl * k; p.z += dz / dl * k; } }
  p.slideX=startX-p.x; p.slideZ=startZ-p.z;
  if (p.burnT > 0) { p.burnT = 0; p.color = [0.05, 0.045, 0.04]; p.skin = [0.07, 0.05, 0.04]; p.rim = [0, 0, 0]; p.umb = 0; }
  addDecal(p.x, p.z, Rr(0.9, 1.4), [0.22, 0.02, 0.03]);
  for (let i = 0; i < 8; i++) spawnP(p.x, 1.1, p.z, Rr(-2, 2), Rr(1, 3), Rr(-2, 2), [0.5, 0.02, 0.04], 0.14, 0.5, 9);
  const byP = src && group(src) === 'P';
  if (!p.revived && byP && src.kind === 'agent') src.kills = (src.kills || 0) + 1;
  if (p.kind === 'civ' && byP) { stats.civ++; addHeat(p.fac === 'follower' ? 2 : 5); }
  if (p.kind === 'cop' && byP) { stats.cops++; addHeat(12); }
  if (!p.revived && (p.kind === 'corp' || p.kind === 'militia' || p.kind === 'colonel') && byP) stats.hostiles++;
  if (p.armed && !p.revived && p.kind !== 'agent') dropWeapon(p);
  if (p.kind === 'agent') {
    p.captured = src?.fac==='corp' && src.role && distance(src,p)<12 &&
      !SAVE.agents.some(r=>r.captive) && !agents.some(a=>a.captured);
    stats.lost++; say('AGENT ' + p.name + (p.captured?' CAPTURED':' FLATLINED'), 'bad'); selected.delete(p); sfx('alarm', p.x, p.z, 0.5);
    // Halden requires a jack. Leave it recoverable when the operator falls.
    for (const id of p.slots) if (id && (WEAPONS[id].kind !== 'jack' || MS.def.id==='halden')) { const am = p.ammo[id] || { mag: 0, res: 0 }; pickups.push({ id, x: p.x + Rr(-0.6, 0.6), z: p.z + Rr(-0.6, 0.6), mag: am.mag, res: am.res, spin: 0 }); }
    if (p.link) dropLink(p.link);
  }
  if (p === target || (MS.vargaP && p === MS.vargaP)) targetDown();
  if (p.kind === 'courier' && !p.escaped) dropCase(p.x, p.z);
  hearShot(p, 8, p.x, p.z);
}
function dropCase(x, z) {
  if (MS.caseDropped) return;
  MS.caseDropped = true; MS.manifest = 0;
  // Keep the case beside a destroyed van, outside its collision box.
  if (target.wreck && Math.hypot(x-target.x, z-target.z) < 1) {
    x += Math.cos(target.yaw) * 2.4; z -= Math.sin(target.yaw) * 2.4;
  }
  const sp = nearestOpen(x, z, 4) || [x, z];
  pickups.push({ id: 'case', x: sp[0], z: sp[1], mag: 0, res: 0, spin: 0 });
  say('DATA CASE ON THE GROUND // PICK IT UP', 'warn');
}
function targetDown() {
  if (MS.objs[0].st !== 'open' && !(MS.def.id === 'halden' && MS.objs[0].st === 'done')) return;
  if (MS.def.id === 'courier') { dropCase(target.x, target.z); return; }
  if (MS.def.id === 'halden') { setObj('kill', 'fail'); U.uPad.value = 1; say('DR. HALDEN IS DEAD // CONTRACT LOST, GET OUT', 'bad'); return; }
  setObj('kill', 'done');
  // The kill lands: a beat of slow motion, a ring and a low hit.
  MS.killT = performance.now(); MS.killAt = { x: target.x, z: target.z, t: time };
  setShake(Math.max(shake, .5)); sfx('explosion', null, null, .5, .45);
  say(MS.def.killMsg || (MS.def.id === 'varga' ? 'EXEC. VARGA ELIMINATED' : 'COLONEL RUSK ELIMINATED'), '');
  say(MS.def.extractMsg || (MS.def.world === 'city' ? 'EXTRACT AT THE NE PLAZA' : 'GET EVERYONE BACK TO THE VAN'), 'warn');
  if (MS.def.world === 'city') U.uPad.value = 1;
}
export function damageCar(c, dmg, src, type) {
  if (c.wreck) return;
  if (c.armor && !(c.armorOff > 0)) dmg *= c.armor[type || 'bullet'] ?? 1;
  c.hp -= dmg; c.flash = 0.1;
  if (src && group(src) === 'P') setLastCombat(time);
  if (c === target) spookVarga();
  if (c.hp <= 0) destroyCar(c, src);
}
/* the blast throws you out of the car and past its fire, away from walls and any other fire */
function thrownClear(c, a0): [number, number] {
  const r = (c.fuel ? 5 : 2.4) + 1.4, on = cellOk(c.x, c.z);
  let best = 0, bx = c.x, bz = c.z;
  for (let i = 0; i < 8; i++) {
    const a = a0 + i * TAU / 8, ux = Math.cos(a), uz = Math.sin(a);
    let d = 1; while (d < r && (!on || cellOk(c.x + ux * (d + 0.5), c.z + uz * (d + 0.5)))) d += 0.5;
    const x = c.x + ux * d, z = c.z + uz * d;
    if (d > best && !fires.some((f) => Math.hypot(f.x - x, f.z - z) < f.r * (f.x === c.x && f.z === c.z ? 1 : 1.3))) { best = d; bx = x; bz = z; }
  }
  return [bx, bz];
}
function destroyCar(c, src) {
  if (c.wreck) return;
  c.wreck = 1; c.burn = 14; c.smoke = 45; c.speed = 0; c.wp = Rr(-0.07, 0.07); c.wr = Rr(-0.13, 0.13); c.yaw += Rr(-0.35, 0.35);
  for (let i = 0; i < 12; i++) { const a = R() * TAU, s = Rr(3, 8); spawnP(c.x, 1, c.z, Math.cos(a) * s, Rr(3, 7), Math.sin(a) * s, [0.08, 0.08, 0.09], Rr(0.12, 0.22), Rr(0.8, 1.4), 14, 0.2); }
  explode(c.x, c.z, c.fuel ? 9 : 5.5, c.fuel ? 220 : 110, src, true);
  addFire(c.x, c.z, c.fuel ? 5 : 2.4, c.fuel ? 16 : 12, src);
  const a0 = R() * TAU;
  c.occ.forEach((a, i) => { if (a.inCar !== c) return; a.inCar = null; [a.x, a.z] = thrownClear(c, a0 + i * TAU / c.occ.length); hurt(a, a.kind === 'agent' ? 100 : 400, src); a.stun = Rr(1.4, 2.2); a.knock = true; });
  c.occ = [];
  if (c === target && !(MS.def.id === 'courier' && MS.courierOut) && !(MS.vargaP && !MS.vargaP.inCar && !MS.vargaP.dead)) targetDown();
  if (c === target && MS.vargaP && !MS.vargaP.inCar && !MS.vargaP.dead) { MS.vpanic = true; say('THE LIMO IS GONE // VARGA RUNS FOR THE TOWER DOOR', 'bad'); }
  if (src && group(src) === 'P') addHeat(c.driver === 'police' ? 8 : 4);
}
export function explode(x, z, r, dmg, src, big) {
  for (let i = 0; i < (big ? 70 : 45); i++) { const a = R() * TAU, s = Rr(2, 9); spawnP(x, Rr(0.3, 1.5), z, Math.cos(a) * s, Rr(1, 7), Math.sin(a) * s, R() < 0.5 ? [3.2, 1.4, 0.35] : [3.4, 2.6, 1.0], Rr(0.35, 0.8), Rr(0.3, 0.7), 2, 2.5); }
  for (let i = 0; i < 30; i++) { const a = R() * TAU, s = Rr(0.5, 3); spawnP(x, Rr(0.5, 2), z, Math.cos(a) * s, Rr(1, 3), Math.sin(a) * s, [0.12, 0.09, 0.14], Rr(0.8, 1.6), Rr(1.2, 2.4), -0.5, 0.8); }
  for (let i = 0; i < 26; i++) { const a = R() * TAU, s = Rr(6, 16); spawnP(x, 0.8, z, Math.cos(a) * s, Rr(3, 9), Math.sin(a) * s, [4, 3, 1.5], 0.1, Rr(0.3, 0.8), 18, 0.5); }
  // A short white core, then the longer amber fireball.
  addDyn(x,1,z,r*1.35,[4.6,4.1,3.8],.105);
  for (let i=0;i<16;i++) {
    const a=TAU*i/16;
    spawnP(x,.18,z,Math.sin(a)*r*2,.4,Math.cos(a)*r*2,[.39,.25,.16],.56,.38,.65,2.1);
  }
  addDyn(x, 2.5, z, big ? 26 : 20, [6, 3.2, 1.2], 0.9);
  setShake(Math.max(shake, big ? 0.9 : 0.6));
  addDecal(x, z, r * (big ? 1.25 : 1.05), [0.02, 0.02, 0.025], 1);
  sfx('explosion', x, z, big ? 1 : 0.85, big ? 0.85 : 1);
  for (const p of people) { if (p.dead || p.inCar) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < r) hurt(p, dmg * Math.pow(1 - d / r, 0.7), src); }
  for (const c of cars) { if (c.wreck) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < r + 1.5) damageCar(c, dmg * 0.9 * (1 - d / (r + 1.5)), src, 'blast'); }
  for (const b of WORLD.cover.slice()) {
    if (!b.prop) continue;
    const d=Math.hypot(x-clamp(x,b.x0,b.x1),z-clamp(z,b.z0,b.z1));
    if (d>=r || dmg*(1-d/r)<48) continue;
    b.prop.visible=false;
    WORLD.cover.splice(WORLD.cover.indexOf(b),1);
    openCells(b.x0,b.z0,b.x1,b.z1);
    scorch(b.prop.x,b.prop.z,2);
  }
  for (const f of WORLD.fixtures) {
    const d=Math.hypot(f.x-x,f.z-z,f.y*.5);
    if (!f.dead && d<r) damageFixture(f,dmg*(1-d/r));
  }
  for (const b of barrels) { if (b.dead) continue; const d = Math.hypot(b.x - x, b.z - z); if (d < r + b.r) hurtBarrel(b, dmg * (1 - d / (r + b.r)) + 1, src); }
  for (const p of people) { if (p.dead || p.inCar || p.elev) continue; if (Math.hypot(p.x - x, p.z - z) < r * 0.55 && R() < 0.5) ignite(p, src); }
  if (big) addFire(x, z, r * 0.4, Rr(5, 8), src);
  panic(x, z, big ? 32 : 22);
  for (const t of turrets) { if (t.dead) continue; const d = Math.hypot(t.x - x, t.z - z); if (d < r + 0.5) hurtTurret(t, dmg * (1 - d / (r + 0.5)), src); }
  hearShot(src || { x, z, fac: 'civ' }, 50, x, z);
  if (src && group(src) === 'P') { setLastLoud(time); setLastCombat(time); }
}
function damageFixture(f,damage) {
  if (f.dead || damage<=0) return;
  f.hp-=damage;
  if (f.hp>0) return;
  f.dead=true;
  f.ref.dead=true;
  f.ref.off=Infinity;
  f.ref.spotOn=false;
  if (f.node) {
    f.node.dead=true;
    f.node.relayUntil=0;
    if (MS.wireNode===f.node) MS.wireNode=null;
  }
  f.onBreak?.();
  if (f.fixture==='Generator') {
    MS.powerLost=true;
    for (const l of WORLD.lights) l.off=Infinity;
    for (const t of WORLD.towers) { t.spotOn=false; t.off=Infinity; }
    for (const n of WORLD.nodes) if (n.type==='cam' || n.type==='search') {
      n.dead=true;
      n.relayUntil=0;
      if (MS.wireNode===n) MS.wireNode=null;
    }
    addFire(f.x,f.z,1.5,6,null);
  }
  addDyn(f.x,f.y,f.z,5,[.4,1.8,2],.18);
  scorch(f.x,f.z,1.25);
  for (let i=0;i<12;i++) spawnP(f.x,f.y,f.z,Math.sin(i*4)*2,i%4,Math.cos(i*4)*2,[2,1.7,.8],.095,.4+i*.025,10);
}

function hurtTurret(t, dmg, src) {
  if (t.dead) return; t.hp -= dmg; t.flash = 0.1;
  if (t.hp <= 0) { t.dead = true; explode(t.x, t.z, 3, 60, src, false); say('SENTRY DESTROYED', ''); }
}
/* past a weapon's effective range shots keep flying but lose punch, down to 35% at the far end */
const reach = (w, range) => range * (w.kind === 'shot' ? 1.7 : w.kind === 'beam' ? 1.6 : 2.6);
const falloff = (d, range, far) => d <= range ? 1 : Math.max(0.35, 1 - 0.65 * (d - range) / Math.max(1, far - range));
function applyHits(shooter, res, dmg, kind, range, far) {
  for (const h of res.hits) {
    if (h.f) { damageFixture(h.f,dmg); continue; }
    if (h.b) { hurtBarrel(h.b, dmg, shooter); continue; }
    const o = h.p || h.c || h.tu; let dm = range && o ? dmg * falloff(Math.hypot(o.x - shooter.x, o.z - shooter.z), range, far) : dmg;
    if (h.p) {
      if (h.p.plate && kind in h.p.plate) { dm *= h.p.plate[kind]; if (R() < .4) sfx('hit_hard', h.p.x, h.p.z, .8); }
      const covered = h.over || h.p.crouch>.55 && !shooter.elev && coverAt(h.p,shooter);
      hurt(h.p,covered ? dm*.42 : dm,shooter);
    }
    else if (h.c) damageCar(h.c, kind === 'beam' ? dm * 0.8 : dm * 0.55, shooter, kind);
    else if (h.tu) hurtTurret(h.tu, dm * 0.7, shooter);
  }
}
function darkAt(x, z) {
  if (MS.powerLost) return true;
  for (const b of blackouts) if (Math.hypot(b.x - x, b.z - z) < b.r) return true;
  return false;
}
function litAt(x, z) {
  if (darkAt(x, z)) return false;
  for (const L of WORLD.lights) { if (L.off > 0) continue; const dx = L.x - x, dz = L.z - z, rr2 = L.r * 0.55; if (dx * dx + dz * dz < rr2 * rr2) return true; }
  for (const t of WORLD.towers) { if (t.spotOn && Math.hypot(t.spot[0] - x, t.spot[1] - z) < 3.6) return true; }
  return false;
}
function fire(sh, wname, tx, tz, extraSpread?) {
  const w = WEAPONS[wname];
  const yaw = Math.atan2(tx - sh.x, tz - sh.z);
  const sc = sh.scale || 1;
  const baseY = sh.elev || (sh.y != null ? sh.y : groundY(sh.x, sh.z));
  // The gun sits beside the body. Where that puts a corner in the way of a shot the shooter can see, it leaves from the middle instead.
  const ux = Math.sin(yaw), uz = Math.cos(yaw), gap = Math.hypot(tx - sh.x, tz - sh.z) - 0.6;
  const side = wallDist(sh.x + uz * 0.3 * sc, sh.z - ux * 0.3 * sc, ux, uz, gap) < gap && wallDist(sh.x, sh.z, ux, uz, gap) >= gap ? 0 : 0.3 * sc;
  const mx = sh.x + ux * 0.75 * sc + uz * side, mz = sh.z + uz * 0.75 * sc - ux * side, my = baseY + (w.rig === 4 ? 1.6 : w.rig ? 1.1 : 1.3) * sc;
  const per = sh.dose ? sh.dose.per : 0, crash = sh.crash > 0 ? 2.2 : 1;
  const d = sh.d || null;
  let range = w.range * (1 + 0.4 * per) * (d ? d.range : 1) * (sh.elev ? 1.3 : 1);
  let spread = (w.spread || 0) * (1 - 0.6 * per) * crash * (d ? d.aim * d.steady : 1) + (extraSpread || 0);
  if (d && !d.night && !litAt(tx, tz)) { spread *= 1.5; }
  if (sh.run && sh.path && sh.path.length) spread = spread * 3 + 0.1;   // nobody aims at a dead run: stop to shoot, or walk
  const far = reach(w, range);
  sh.yaw = yaw; sh.aim = 1; sh.kickT = time;
  const dropY = sh.elev ? -sh.elev * 0.8 : -0.15;
  if (w.kind === 'bullet' || w.kind === 'shot') {
    const n = w.kind === 'shot' ? w.pellets : 1;
    let ex = mx, ez = mz;
    for (let k = 0; k < n; k++) {
      const a = yaw + Rr(-spread, spread), dx = Math.sin(a), dz = Math.cos(a);
      const res = trace(sh, mx, mz, dx, dz, far, false);
      applyHits(sh, res, w.dmg, w.kind === 'shot' ? 'shot' : 'bullet', range, far);
      ex = mx + dx * res.end; ez = mz + dz * res.end;
      const h0 = res.hits[0], ho = h0 && (h0.p || h0.c || h0.tu || h0.f);
      if (ho && k < 2) sfx(h0.p ? 'hit_body' : 'hit_hard', ho.x, ho.z, 1);
      else if (!ho && !k && res.end < far - 0.05) sfx('hit_hard', ex, ez, 0.7);
      const miss = res.end >= far - 0.05, ey = h0?.f ? h0.f.y : miss ? groundY(ex, ez) + 0.05 : ho && ho.elev ? ho.elev + 1.1 : ho && sh.elev ? groundY(ex, ez) + 1.1 : my + dropY;   // a miss runs out into the ground
      tracer(mx, my, mz, ex, ey, ez, wname === 'turret' ? [3, 0.6, 0.4] : wname === 'rifle' ? [3, 3, 2.4] : [2.6, 1.9, 0.9], w.kind === 'shot' ? 0.04 : 0.05);
      if (!miss && !k && !h0?.p) {
        addDyn(ex,ey,ez,2.8,[1.8,1,.46],.095);
        if (!ho) scorch(ex-dx*.25,ez-dz*.25,.45);
      }
      if (k < 3) for (let i = 0; i < 2; i++) spawnP(ex, ey + .05, ez, Rr(-3, 3), Rr(0, 4), Rr(-3, 3), [3, 2, 0.8], 0.09, 0.18, 10);
    }
    const suppressed = wname==='silenced' || wname==='quietUzi';
    if (sh.kind==='agent' && !suppressed) setShake(Math.max(shake,w.kind==='shot' ? .14 : .045));
    spawnP(mx,my,mz,.23,.62,-.09,[.24,.26,.29],.24,.34,-.3);
    spawnP(mx, my, mz, 0, 0, 0, [4, 2.8, 1.2], suppressed ? 0.12 : w.kind === 'shot' ? 0.6 : 0.35, 0.05);
    spawnP(mx - Math.sin(yaw) * 0.4, my - 0.1, mz - Math.cos(yaw) * 0.4, Math.cos(yaw) * Rr(1.2, 2.2), Rr(1.5, 2.5), -Math.sin(yaw) * Rr(1.2, 2.2), [1.5, 1.1, 0.35], 0.07, 0.55, 9);
    addDyn(mx, my, mz, suppressed ? 2 : 6, [2.2, 1.5, 0.7], 0.06);
    sfx(suppressed ? 'silenced' : wname === 'turret' ? 'minigun' : SFX_SET[wname] ? wname : 'pistol', mx, mz, 1);
  } else if (w.kind === 'beam') {
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const res = trace(sh, mx, mz, dx, dz, far, true);
    applyHits(sh, res, w.dmg, 'beam', range, far);
    const ex = mx + dx * res.end, ez = mz + dz * res.end;
    const col = sh.fac === 'corp' ? [3.6, 0.6, 1.4] : [3.2, 0.7, 1.6];
    tracer(mx, my, mz, ex, my, ez, col, 0.14); tracer(mx, my + 0.08, mz, ex, my + 0.08, ez, col.map((v) => v * 0.5), 0.1);
    for (let t = 0; t < res.end; t += 0.9) spawnP(mx + dx * t, my, mz + dz * t, Rr(-0.3, 0.3), Rr(0, 0.6), Rr(-0.3, 0.3), col.map((v) => v * 0.5), 0.12, Rr(0.15, 0.35));
    addDyn(mx, my, mz, 9, [2.5, 0.6, 1.3], 0.12);
    sfx('beam', mx, mz, 0.9, sh.fac === 'corp' ? 0.8 : 1);
  } else if (w.kind === 'flame') {
    flameShot(sh, w, yaw, range, mx, my, mz);
  } else if (w.kind === 'rocket') {
    const dd = Math.hypot(tx - mx, tz - mz) || 1;
    rockets.push({ x: mx, y: my, z: mz, vx: (tx - mx) / dd * 24, vz: (tz - mz) / dd * 24, life: Math.min(range * 1.6, dd) / 24, owner: sh, emp:wname==='emp' });
    sfx('rocket', mx, mz, 0.9); addDyn(mx, my, mz, 8, [3, 1.5, 0.6], 0.1);
  }
  hearShot(sh, w.noise, sh.x, sh.z);
}
export function agentWeapon(a) { const id = a.slots[a.cur]; return id ? WEAPONS[id] : null; }
function agentDrawn(a) { return !a.dead && !!a.slots[a.cur] && (WEAPONS[a.slots[a.cur]].rig || time - a.lastShot < 5 || !!a.ftarget || (a.fpoint && time < a.fpointT) || a.reloadT > 0 || time - a.lastHit < 3); }
function hasAmmo(a, id) { const w = WEAPONS[id]; if (!w) return false; if (w.energy != null) return true; const am = a.ammo[id]; return !!am && am.mag + am.res > 0; }
export function startReload(a) {
  const id = a.slots[a.cur]; if (!id) return; const w = WEAPONS[id]; const am = a.ammo[id];
  if (!am || w.energy != null || am.mag >= w.mag || a.reloadT > 0) return;
  if (am.res <= 0) {
    if (am.mag <= 0) {
      const other = a.slots[1 - a.cur];
      if (other && hasAmmo(a, other)) { a.cur = 1 - a.cur; say(a.name + ': ' + w.name + ' DRY // SWITCHING', 'warn'); sfx('dry', a.x, a.z); hudSquad(); }
      else if (!a.drySaid || time - a.drySaid > 4) { say(a.name + ': OUT OF AMMO', 'bad'); sfx('dry', a.x, a.z); a.drySaid = time; }
    }
    return;
  }
  a.reloadT = w.reload; sfx(w.rig ? 'reload_heavy' : 'reload', a.x, a.z);
}
function agentFire(a, tx, tz) {
  const id = a.slots[a.cur]; if (!id || a.reloadT > 0) return false;
  const w = WEAPONS[id];
  if (w.energy != null) {
    if (a.cell < w.energy) { if (!a.lowSaid || time - a.lowSaid > 3) { say(a.name + ': POWER CELL LOW', 'warn'); a.lowSaid = time; } return false; }
    a.cell -= w.energy;
  } else {
    const am = a.ammo[id]; if (!am || am.mag <= 0) { startReload(a); return false; }
    am.mag--;
  }
  a.lastShot = time;
  fire(a, id, tx, tz, a.pinnedUntil>time && !(a.crouch>.55) ? .09 : 0);
  const am = a.ammo[id]; if (am && am.mag <= 0) startReload(a);
  return true;
}
function npcFire(p, tx, tz, extra?) {
  const w = WEAPONS[p.weapon];
  if (p.reloadT > 0) return;
  if (p.guard?.sci && !p.guard.dead) {
    // Leave room for the muzzle offset and shot spread when she crosses fire.
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1;
    const gx = p.guard.x - p.x, gz = p.guard.z - p.z;
    const along = (gx * dx + gz * dz) / d;
    const margin = .75 + along * ((w.spread || 0) + (extra || 0));
    if (along > 0 && along < d && Math.abs(gx * dz - gz * dx) / d < margin) return;
  }
  if (w.mag && w.mag < 90) { if (p.mag <= 0) { p.reloadT = (w.reload || 1.5) * 1.3; p.mag = w.mag; return; } p.mag--; }
  fire(p, p.weapon, tx, tz, extra);
}

/* ================================================================ log */
let quietLog = false;
export function setQuietLog(v) { quietLog = v; }
export const sayLog: { t: number, msg: string, cls?: string }[] = [];
export function say(msg, cls) {
  if (quietLog) return;
  sayLog.push({ t: time, msg, cls }); if (sayLog.length > 200) sayLog.shift();
  const el = document.createElement('div'); el.textContent = msg; if (cls) el.className = cls;
  const log = $('#log'); log.prepend(el);
  while (log.children.length > 4) log.removeChild(log.lastChild);
  const hold = cls === 'bad' ? 10000 : cls === 'warn' ? 8000 : 5000;
  setTimeout(() => el.classList.add('old'), hold); setTimeout(() => el.remove(), hold + 800);
}

/* ================================================================ simulation */
export function moveToward(p, tx, tz, spd, dt) {
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return d;
  const st = Math.min(d, spd * dt), mx = dx / d * st, mz = dz / d * st;
  const nx = p.x + mx, nz = p.z + mz;
  if (cellOk(nx, nz)) { p.x = nx; p.z = nz; }
  else if (cellOk(nx, p.z)) p.x = nx;
  else if (cellOk(p.x, nz)) p.z = nz;
  else if (!cellOk(p.x, p.z)) {   // jacked off a sidewalk inside a planter, or shut in by a gate: out the nearest side, since no single step reaches open ground
    const out = nearestOpen(p.x, p.z, 4), ex = out ? out[0] - p.x : 0, ez = out ? out[1] - p.z : 0, e = Math.hypot(ex, ez) || 1;
    p.x += ex / e * Math.min(e, spd * dt); p.z += ez / e * Math.min(e, spd * dt);
  }
  p.yaw += angDiff(p.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 12);
  const hit = pushOutOfCars(p);
  if (hit && p.path && p.path.length && (p.detour !== hit || time - p.detourT > 2)) detourAround(p, hit);
  return d;
}
function detourAround(p, c) {
  const h = CAR_HALF[c.model] || CAR_HALF.sedan, sn = Math.sin(c.yaw), cs = Math.cos(c.yaw);
  const loc = (x, z) => { const dx = x - c.x, dz = z - c.z; return [dx * cs - dz * sn, dx * sn + dz * cs]; };
  const wld = (s, f) => ({ x: c.x + s * cs + f * sn, z: c.z - s * sn + f * cs });
  const [ps, pf] = loc(p.x, p.z), goal = p.path[0], [ts, tf] = loc(goal.x, goal.z);
  const side = Math.abs(ps) > 0.3 ? Math.sign(ps) : (Math.sign(ts) || 1), off = h[0] + 1.0, end = h[1] + 1.0;
  const w1 = wld(side * off, clamp(pf, -end, end)), w2 = wld(side * off, Math.sign(tf - pf || 1) * end);
  const pts = [w1, w2].filter((w) => cellOk(w.x, w.z));
  if (pts.length) { p.path.unshift(...pts); p.detour = c; p.detourT = time; }
}
function pushOutOfCars(p) {
  for (const c of cars) {
    if (c.gone || c.wreck && p.climbOver > time) continue;
    const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz > 16) continue;
    const h = CAR_HALF[c.model] || CAR_HALF.sedan, sn = Math.sin(c.yaw), cs = Math.cos(c.yaw);
    let s = dx * cs - dz * sn, f = dx * sn + dz * cs;
    const hw = h[0] + 0.32, hl = h[1] + 0.32;
    if (Math.abs(s) >= hw || Math.abs(f) >= hl) continue;
    if (hw - Math.abs(s) < hl - Math.abs(f)) s = (Math.sign(s) || 1) * hw; else f = (Math.sign(f) || 1) * hl;
    const nx = c.x + s * cs + f * sn, nz = c.z - s * sn + f * cs;
    if (cellOk(nx, nz)) { p.x = nx; p.z = nz; }
    return c;
  }
  return null;
}
export function followPath(p, spd, dt) {
  if (!p.path || !p.path.length) { p.go = null; return false; }
  const w = p.path[0], d = moveToward(p, w.x, w.z, spd, dt);
  if (d < 0.2) p.path.shift();
  else if (p.kind === 'agent' && d < 1 && p.path.length === 1 && !p.orders?.[0]?.cover && agents.some((o) => o !== p && !o.dead && !o.inCar && Math.hypot(o.x - w.x, o.z - w.z) < PERSONAL)) p.path.shift();   // a squad mate holds the spot and people keep their distance: close enough
  if (p.kind === 'agent' && p.path.length) watchProgress(p, spd, dt);
  return true;
}
/* The walk left to a path's end has to keep shrinking. An agent shoved about by a wreck can stride back and forth at full speed and get nowhere,
   so this measures the way left, not the steps. No progress: a new line, then a way round the cars. Still none: stop and stand, rather than jog until re-ordered. */
function wayLeft(a) { let n = 0, x = a.x, z = a.z; for (const q of a.path) { n += Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z; } return n; }
function watchProgress(a, spd, dt) {
  const end = a.path[a.path.length - 1];
  const g = a.go || (a.go = { x: end.x, z: end.z, px: a.x, pz: a.z, qx: a.x, qz: a.z, best: wayLeft(a), t: 0, n: 0, longer: 0 });
  if (Math.hypot(g.x - end.x, g.z - end.z) > 0.5) { g.x = end.x; g.z = end.z; g.best = wayLeft(a); g.n = 0; g.longer = 0; }
  if ((g.t += dt) < 0.8) return;
  const left = wayLeft(a), want = spd * g.t * 0.25, pinned = Math.hypot(a.x - g.px, a.z - g.pz) < want, boxed = Math.hypot(a.x - g.qx, a.z - g.qz) < want * 2;
  g.t = 0; g.qx = g.px; g.qz = g.pz; g.px = a.x; g.pz = a.z;
  if (left < g.best - want) { g.best = left; g.n = 0; if (!boxed) return; }
  else if (++g.n > 3) { a.orders = []; a.path = null; a.go = null; a.ftarget = null; a.jackTo = null; a.climbTo = null; a.pickTarget = null; return; }
  if (g.n < 2 && !boxed) { if (pinned) a.path = findPath(a.x, a.z, end.x, end.z) || a.path; return; }   // a detour round a car costs a moment, and a shove off the line needs only a new line
  // Fenced in by a pile-up with no gap to leave through: over the wrecks, then.
  let route = withCarsBlocked(a, () => findPath(a.x, a.z, end.x, end.z));
  if (!route) { route = findPath(a.x, a.z, end.x, end.z); if (!route) return; a.climbOver = time + 3; }
  a.path = route; const e = route[route.length - 1]; g.x = e.x; g.z = e.z;
  // a truly longer way round is a new route to measure, but only a couple of times, or walking back along each one would count as progress
  if (g.longer < 2 && wayLeft(a) > g.best + 1) { g.longer++; g.best = wayLeft(a); }
}
// a chase finds its path anew every second: straight on, or round the cars while it's getting nowhere
function chasePath(a, x, z) { return a.go && a.go.n > 1 ? pathRoundCars(a, x, z) : findPath(a.x, a.z, x, z); }
/* findPath knows the grid and not the cars. For one search, wrecks and parked cars go on the grid, and so does slow traffic close by. */
export function withCarsBlocked<T>(a, search: () => T): T {
  const blocked = [];
  for (const c of cars) {
    if (c.gone || !(c.wreck || c.parked || c.sitT>1 || (Math.abs(c.speed) < 5 && Math.hypot(c.x - a.x, c.z - a.z) < 8))) continue;
    const h = CAR_HALF[c.model] || CAR_HALF.sedan, sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), hw = h[0] + 0.85, hl = h[1] + 0.85, rad = Math.ceil(Math.hypot(hw, hl));
    const cx = Math.floor(c.x), cz = Math.floor(c.z);
    for (let iz = Math.max(0, cz - rad); iz <= Math.min(GW - 1, cz + rad); iz++) for (let ix = Math.max(0, cx - rad); ix <= Math.min(GW - 1, cx + rad); ix++) {
      const i = iz * GW + ix, dx = ix + 0.5 - c.x, dz = iz + 0.5 - c.z;
      if (walk[i] === 1 && Math.abs(dx * cs - dz * sn) < hw && Math.abs(dx * sn + dz * cs) < hl) { walk[i] = 0; blocked.push(i); }
    }
  }
  try { return search(); }
  finally { for (const i of blocked) walk[i]=1; }
}
export function pathRoundCars(a, tx, tz) {
  return withCarsBlocked(a, () => findPath(a.x,a.z,tx,tz)) || findPath(a.x, a.z, tx, tz);
}
/* People don't walk through each other. Agents, followers and anyone hunting them keep their distance, and agents ease
   civilians out of the way. It's a soft push rather than a collision, so nobody gets stuck in a doorway. */
export const PERSONAL = 0.78;
export function separatePeople(dt) {
  const moving = people.filter((p) => !p.dead && !p.inCar && !p.elev && !p.climb && (p.kind === 'agent' || p.fac === 'follower' || p.state === 'hunt'));
  const shove = (a, b, ka, kb) => {
    let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d >= PERSONAL) return;
    if (d < 0.01) { const t = (a.id * 2.399) % 6.283; dx = Math.cos(t); dz = Math.sin(t); d = 1; }
    const push = Math.min(PERSONAL - Math.hypot(b.x - a.x, b.z - a.z), dt * 3.2);
    const ux = dx / d, uz = dz / d;
    if (ka && cellOk(a.x - ux * push * ka, a.z - uz * push * ka)) { a.x -= ux * push * ka; a.z -= uz * push * ka; }
    if (kb && cellOk(b.x + ux * push * kb, b.z + uz * push * kb)) { b.x += ux * push * kb; b.z += uz * push * kb; }
  };
  for (let i = 0; i < moving.length; i++) for (let j = i + 1; j < moving.length; j++) shove(moving[i], moving[j], 0.5, 0.5);
  for (const a of agents) {
    if (a.dead || a.inCar || a.elev) continue;
    for (const p of people) if (p.fac === 'civ' && !p.dead && !p.inCar && Math.abs(p.x - a.x) < PERSONAL && Math.abs(p.z - a.z) < PERSONAL) shove(a, p, 0.1, 0.9);
  }
}
/* A driven car nobody has a reason to look at: city traffic, or a vehicle of this side's own, until it hurts someone */
export const passes = (c, fac) => !c.hot && (WORLD.kind === 'city' || c.side === fac);
function findHostile(p, range, peopleOnly?) {
  let best = null, bd = range;
  for (const o of people) {
    if (o.dead || o.inCar || o === p || !hostile(p, o)) continue;
    const d = distance(p,o);
    if (d>=range) continue;
    const solo = p.role==='hunter' && o.kind==='agent' && !agents.some(a=>a!==o && !a.dead && distance(a,o)<6);
    const score = solo ? d*.45 : d;
    if (score < bd && hasLOS(p, o)) { bd = score; best = o; }
  }
  if (group(p) === 'P' && !peopleOnly) for (const t of turrets) { if (t.dead || t.friendly) continue; const d = Math.hypot(t.x - p.x, t.z - p.z); if (d < bd && hasLOS(p, t)) { bd = d; best = t; } }
  if (group(p) !== 'P' && p.alerted) for (const c of cars) { if (c.driver !== 'player' || c.wreck || passes(c, p.fac)) continue; const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd && hasLOS(p, c)) { bd = d; best = c; } }
  return best;
}
function tryPickup(a, it, forced) {
  if (it.id === 'case') { MS.hasCase = true; setObj('kill', 'done'); U.uPad.value = 1; say(a.name + ' HAS THE DATA CASE // EXTRACT AT THE NE PLAZA', 'warn'); sfx('zap', a.x, a.z, 0.6, 1.3); return true; }
  if (it.uses) return false;
  const w = WEAPONS[it.id];
  capture(it.id);
  const si = a.slots.indexOf(it.id);
  if (si >= 0) {
    if (w.energy == null) { const am = a.ammo[it.id] || (a.ammo[it.id] = { mag: 0, res: 0 }); const room = Math.max(0, w.mag * w.mags - am.mag - am.res), n = Math.min(room, it.mag + it.res); am.res += n; if (n) say(a.name + ': ' + w.name + ' AMMO +' + n, ''); else return false; }
    else a.cell = 100;
    sfx('pickup', a.x, a.z); return true;
  }
  const empty = a.slots.indexOf(null), cur = a.slots.reduce((s, id) => s + (id ? WEAPONS[id].w : 0), 0) + (a.gear ? GEAR[a.gear].w : 0);
  if (empty >= 0) {
    if (cur + w.w > a.d.cap + 3) { if (forced) say(a.name + ': ' + w.name + ' TOO HEAVY // NEEDS STRONGER ARMS', 'warn'); return false; }
    if (cur + w.w > a.d.cap && !forced) return false;
    a.slots[empty] = it.id; a.ammo[it.id] = { mag: it.mag, res: it.res }; a.cur = empty;
    say(a.name + ' TOOK THE ' + w.name + (agentLoad(a) > a.d.cap ? ' // OVERLOADED, MOVING SLOWER' : ''), agentLoad(a) > a.d.cap ? 'warn' : ''); sfx('pickup', a.x, a.z); hudSquad(); return true;
  }
  if (!forced) return false;
  const old = a.slots[a.cur], ow = old ? WEAPONS[old].w : 0;
  if (cur - ow + w.w > a.d.cap + 3) { say(a.name + ': ' + w.name + ' TOO HEAVY // NEEDS STRONGER ARMS', 'warn'); return false; }
  if (old) { const am = a.ammo[old] || { mag: 0, res: 0 }; pickups.push({ id: old, x: a.x + 0.7, z: a.z + 0.3, mag: am.mag, res: am.res, spin: 0, cool: 2 }); delete a.ammo[old]; }
  a.slots[a.cur] = it.id; a.ammo[it.id] = { mag: it.mag, res: it.res };
  say(a.name + ' SWAPPED FOR THE ' + w.name + (agentLoad(a) > a.d.cap ? ' // OVERLOADED, MOVING SLOWER' : ''), agentLoad(a) > a.d.cap ? 'warn' : ''); sfx('pickup', a.x, a.z); hudSquad(); return true;
}
/* A crate serves whoever stands by it and is short of something, until it is used up */
export function resupplyTick() {
  for (const it of pickups) if (it.uses) for (const a of agents) if (!a.dead && !a.inCar && it.uses > 0 && distance(a, it) < 3 && resupply(a)) {
    if (--it.uses < 1) { it.prop.visible = false; pickups.splice(pickups.indexOf(it), 1); return; }
  }
}
function resupply(a) {
  let short = a.gear === 'medikit' && a.gearUsed;
  for (const id of a.slots) if (id && fullAmmo(id)) { const w = WEAPONS[id], am = a.ammo[id] || { mag: 0, res: 0 }; if (am.mag + am.res < w.mag * w.mags * .5) short = true; }
  const deck = GEAR[a.gear]?.charges; if (deck && a.charges < Math.ceil(deck / 2)) short = true;
  if (!short) return false;
  for (const id of a.slots) if (id && fullAmmo(id)) a.ammo[id] = fullAmmo(id);
  a.cell = 100; a.gearUsed = false; if (deck) a.charges = deck;
  a.reloadT = 0; say(a.name + ' RESUPPLIED', ''); sfx('crate', a.x, a.z); hudSquad();
  return true;
}
function agentLoad(a) { return a.slots.reduce((s, id) => s + (id ? WEAPONS[id].w : 0), 0) + (a.gear ? GEAR[a.gear].w : 0); }
function capture(id) {
  if (id === 'case' || SAVE.avail.includes(id) || !WEAPONS[id] || WEAPONS[id].npc) return;
  SAVE.avail.push(id); MS.captured.push(id);
  say('TECH CAPTURED: ' + WEAPONS[id].name + ' // NOW IN THE ARMOURY', 'warn');
}
function updateAgent(a, dt) {
  if (a.dead) { a.deadT = Math.min(1, a.deadT + dt * 2.2); return; }
  if (a.inCar) { a.x = a.inCar.x; a.z = a.inCar.z; return; }
  if (a.stun > 0) { a.stun -= dt; if (a.stun <= 0) a.knock = false; a.walk = 0; a.aim = 0; return; }   // flat on the road after a wreck
  advanceOrders(a);
  const d = a.d, crash = a.crash > 0 ? 0.55 : 1;
  const dsum = a.dose.adr + a.dose.per + a.dose.int;
  if (a.crash > 0) { a.crash -= dt; if (a.crash <= 0) a.sync = 0.5; }
  else if (dsum > 0.05) { a.sync -= dsum * 0.018 * d.drain * dt; if (a.sync <= 0) { a.sync = 0; a.crash = 8; a.dose = { adr: 0, per: 0, int: 0 }; say('AGENT ' + a.name + ': NEURAL CRASH', 'bad'); } }
  else a.sync = Math.min(1, a.sync + 0.04 * d.rec * dt);
  if (a.healT > 0) { a.healT -= dt; a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.3 * dt); }
  if (d.regen && time - a.lastHit > 5) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * d.regen * dt);
  a.cell = Math.min(100, a.cell + 5 * (resDone('cells') ? 1.6 : 1) * dt);
  const id = a.slots[a.cur], w = id ? WEAPONS[id] : null;
  if (a.reloadT > 0) { a.reloadT -= dt * (resDone('loaders') ? 1.25 : 1); if (a.reloadT <= 0) { a.reloadT = 0; const am = a.ammo[id]; if (am) { const take = Math.min(w.mag - am.mag, am.res); am.mag += take; am.res -= take; } } }
  const speed = (a.run ? 5.4 : 2.9) * (a.cargo ? .76 : 1) * d.speed * (1 + 0.6 * a.dose.adr) * crash * (agentLoad(a) > d.cap ? 0.65 : 1);
  const rof = (1 + 0.6 * a.dose.adr) * crash;
  // uplink connection
  if (a.jackTo) {
    const u = a.jackTo, dd = Math.hypot(u.x - a.x, u.z - a.z);
    if (dd < (resDone('remote') ? 8 : 1.7)) {
      a.path = null; a.walk = lerp(a.walk, 0, Math.min(1, dt * 8));
      a.linkT += dt * d.hack * (resDone('fastlink') ? 2 : 1); a.yaw += angDiff(a.yaw, Math.atan2(u.x - a.x, u.z - a.z - 0.9)) * Math.min(1, dt * 8);
      if (a.linkT >= 3) { a.jackTo = null; a.link = u; u.agent = a; say('UPLINK CONNECTED // ' + u.label, ''); sfx('hack', null, null, 0.7, 0.8); }
      return;
    } else if (!a.path || !a.path.length) { a.path = findPath(a.x, a.z, u.x, u.z); if (!a.path) a.jackTo = null; }
  }
  if (a.link) { a.walk = lerp(a.walk, 0, Math.min(1, dt * 8)); a.aim = 0; return; }
  // watchtower ladder: walk to its foot, climb, and fight from the platform until ordered down
  if (a.climbTo && !a.climb && (!a.path || !a.path.length)) {
    const t = a.climbTo, lad = t.ladder;
    if (Math.hypot(lad[0] - a.x, lad[1] - a.z) < 0.9) { a.climb = { t, k: 0, dir: 1 }; a.climbTo = null; a.x = lad[0]; a.z = t.z + t.half + 0.25; a.yaw = Math.PI; }
    else { a.path = findPath(a.x, a.z, lad[0], lad[1]); if (!a.path) a.climbTo = null; }
  }
  if (a.climb) {
    const c = a.climb, t = c.t; c.k = clamp(c.k + c.dir * dt / 2.2, 0, 1);
    a.elev = c.k * t.y; a.walk = 0.5; a.phase += dt * 4; a.aim = 0; a.yaw = Math.PI;
    if (c.dir > 0 && c.k >= 1) {
      const n = agents.filter((o) => o !== a && o.onTower === t).length, slot = [[-0.7, 0.3], [0.7, 0.3], [-0.7, -0.6], [0.7, -0.6]][n % 4];
      a.climb = null; a.onTower = t; a.elev = t.y; a.x = t.x + slot[0]; a.z = t.z + slot[1]; a.path = null;
      say(a.name + ': ON THE TOWER // RANGE UP', '');
    } else if (c.dir < 0 && c.k <= 0) {
      a.climb = null; a.elev = 0; a.x = t.ladder[0]; a.z = t.ladder[1];
      if (c.then) { a.path = findPath(a.x, a.z, c.then[0], c.then[1]); a.run = c.then[2]; if (c.then[3]) a.climbTo = c.then[3]; }
    }
    return;
  }
  if (a.onTower) { a.path = null; a.elev = a.onTower.y; }
  let tgt = a.ftarget;
  if (tgt && (tgt.dead || tgt.wreck || (tgt.fac === 'follower' && w && w.kind === 'jack'))) { tgt = a.ftarget = null; }
  const moving = followPath(a, speed, dt);
  if (!moving) a.run = false;
  a.walk = lerp(a.walk, moving ? (a.run ? 1.3 : 1) : 0, Math.min(1, dt * 10));
  if (moving) a.phase += dt * speed * (a.run ? 2.2 : 3.0);
  for (let i = pickups.length - 1; i >= 0 && !a.onTower; i--) {
    const it = pickups[i]; if (it.cool > 0) continue;
    if (Math.hypot(it.x - a.x, it.z - a.z) > (it.id === 'case' ? 1.8 : 1.2)) continue;
    if (tryPickup(a, it, a.pickTarget === it)) { pickups.splice(i, 1); if (a.pickTarget === it) a.pickTarget = null; }
    else if (a.pickTarget === it) a.pickTarget = null;
  }
  a.cd = Math.max(-dt, a.cd - dt * rof);   // the overshoot carries into the next shot, so the rate doesn't follow the frame rate
  a.armed = w?.kind !== 'jack' && agentDrawn(a) && (!a.hold || tgt || a.fpoint && time<a.fpointT || time-a.kickT<.5) ? 1 : 0;
  if (!w) { a.aim = Math.max(0, a.aim - dt * 3); return; }
  const range = (w.range || 8) * (1 + 0.4 * a.dose.per) * d.range;
  if (w.kind === 'jack') {
    a.aim = Math.max(0, a.aim - dt * 3);
    if (tgt && tgt.kind) {
      const dd = Math.hypot(tgt.x - a.x, tgt.z - a.z);
      if (dd > range) { if (!a.path || !a.path.length || a.repath < time) { a.path = chasePath(a, tgt.x, tgt.z); a.repath = time + 1; } a.jackT = 0; }
      else {
        a.path = null; a.yaw += angDiff(a.yaw, Math.atan2(tgt.x - a.x, tgt.z - a.z)) * Math.min(1, dt * 10); a.aim = 0.6;
        const blocked = jackBlocked(tgt), cost = tgt.kind === 'civ' ? w.energy / 2 : w.energy;
        if (blocked) {
          if (!a.needSaid || time - a.needSaid > 4) {
            say(blocked, 'warn');
            a.needSaid = time;
          }
          a.ftarget = null;
        }
        else if (a.jackT === 0 && a.cell < cost) { if (!a.lowSaid || time - a.lowSaid > 3) { say(a.name + ': POWER CELL LOW', 'warn'); a.lowSaid = time; } }
        else {
          if (a.jackT === 0) { a.cell -= cost; sfx('mindjack', a.x, a.z, 0.8); }
          a.jackT += dt * (1 + a.dose.int) * d.hack;
          beams.push([a, tgt]); tgt.stun = Math.max(tgt.stun, 0.2);
          if (a.jackT >= w.chan * (tgt.kind === 'civ' ? 1 : 2.2)) { persuade(tgt); a.jackT = 0; a.ftarget = null; }
        }
      }
    } else a.jackT = 0;
    return;
  }
  a.react -= dt;
  // Under fire from further out than the weapon likes, they shoot back anyway.
  const outranged = time - (a.lastHit ?? -9) < 3 && (w.kind === 'bullet' || w.kind === 'beam'), span = outranged ? reach(w, range) : range;
  if (!tgt && a.fpoint && time < a.fpointT) {
    a.yaw = Math.atan2(a.fpoint[0] - a.x, a.fpoint[1] - a.z); a.aim = 1;
    if (a.cd <= 0) { if (agentFire(a, a.fpoint[0], a.fpoint[1])) a.cd += 1 / w.rof; if (w.kind === 'rocket') a.fpoint = null; }
    return;
  }
  // still walking to a far target: keep going, and fire at anyone in reach on the way. A rocket waits for the target, and a sentry isn't worth stopping the noise for.
  const far = tgt && (Math.hypot(tgt.x - a.x, tgt.z - a.z) > range || !hasLOS(a, tgt));
  if (far && (!a.path || !a.path.length || a.repath < time)) { a.path = chasePath(a, tgt.x, tgt.z); a.repath = time + 1; a.run = true; }
  if (a.hold || id==='emp') a.auto = null;
  if (!a.hold && id!=='emp' && (!tgt || far) && a.react <= 0) { a.auto = w.kind === 'rocket' && far ? null : findHostile(a, range, far) || (outranged ? findHostile(a, span, true) : null); a.react = 0.55 * (1 - 0.8 * a.dose.int) * d.react; }
  if ((!tgt || far) && a.auto && (a.auto.dead || a.auto.wreck)) a.auto = null;
  // Nobody fires a rocket at their own feet, or the squad's, unless told to.
  if (id === 'launcher' && a.auto && (!tgt || far) && agents.some(o => !o.dead && distance(o, a.auto) < w.radius)) a.auto = null;
  const T = far ? a.auto : tgt || a.auto;
  if (T) {
    const dd = Math.hypot(T.x - a.x, T.z - a.z);
    if (dd > (T === tgt ? range : span)) { a.aim = Math.max(0, a.aim - dt * 3); a.auto = null; return; }
    if (tgt && !far && a.path && a.path.length) a.path = null;
    a.yaw = Math.atan2(T.x - a.x, T.z - a.z); a.aim = 1;
    if (a.cd <= 0 && hasLOS(a, T)) { if (agentFire(a, T.x, T.z)) { if(id==='emp') a.ftarget=null; a.cd += (a.run && a.path && a.path.length ? 1.5 : 1) / w.rof; setLastCombat(time); } }
  } else a.aim = Math.max(0, a.aim - dt * 2);
}
function persuade(p) {
  if (p.dead) return;
  p.fac = 'follower'; p.state = 'follow'; p.crouch = 0; p.umb = 0; p.coat = Math.max(p.coat, 1); p.rim = [0.3, 1, 0.85]; p.stun = 0; p.path = null; p.alerted = false;
  if (p.kind === 'civ' && !p.sci) p.hp = p.maxHp = 90;   // they no longer feel much
  p.leader = agents.filter((a) => !a.dead)[0] || null; p.slot = Math.floor(R() * 12);
  stats.jacked++; addHeat(1);
  if (p.kind === 'courier') { dropCase(p.x, p.z); say('THE COURIER DROPPED THE CASE', ''); }
  if (p === target && MS.def.id === 'halden') { setObj('kill', 'done'); U.uPad.value = 1; say('DR. HALDEN IS WITH US // WALK HER TO THE NE PLAZA', 'warn'); for (const g of people) if (g.guard === p && !g.dead) {
    alertNpc(g, p.x, p.z, 'seen');
    g.cd=Math.max(g.cd,1.3);
  } }
  for (let i = 0; i < 14; i++) spawnP(p.x, 1.7, p.z, Rr(-1.5, 1.5), Rr(0.5, 2.5), Rr(-1.5, 1.5), [0.6, 2.4, 2.0], 0.12, 0.5);
  if (p !== target) {
    const n = followerCount();
    const police = n < 2 && MS.def.id !== 'halden';
    if (n < 6) say(n + (police ? '/2 FOLLOWERS TO JACK POLICE' : '/6 FOLLOWERS TO JACK GUARDS'), '');
    else say(n + (n === 6 ? ' FOLLOWERS // CAN JACK GUARDS' : ' FOLLOWERS'), '');
  }
}
/* walk the sidewalk graph: at a segment end turn the corner (or now and then cross the street) */
function pedArrive(p, end) {
  const g = PEDS[p.seg], links = g.links[end].filter(([si]) => PEDS[si].inside), node = RN.nodes[end ? g.nb : g.na];
  if (!links.length) { p.dir = -p.dir; return; }
  // links are sorted nearest first: the nearest is the same pavement round the corner, the rest cross a road
  let pick = links[0];
  if (links.length > 1 && node.deg > 2 && R() < (p.state === 'patrol' ? 0.3 : 0.35)) pick = Rpick(links.slice(1));
  const [si, se] = pick, dest = se ? PEDS[si].p1 : PEDS[si].p0, d = Math.hypot(dest[0] - p.x, dest[1] - p.z);
  const nd = se ? -1 : 1;
  if (d < 2.2) { p.seg = si; p.s = se ? PEDS[si].len : 0; p.dir = nd; return; }
  p.cstate = p.state; p.state = 'cross'; p.nseg = si; p.ns = se ? PEDS[si].len : 0; p.ndir = nd; p.tx = dest[0]; p.tz = dest[1];
}
function updateCivLike(p, dt) {
  if (p.state === 'walk' || p.state === 'patrol') {
    if (WORLD.kind !== 'city' || !PEDS || p.seg == null) { p.walk = 0; return; }
    const g = PEDS[p.seg];
    p.s += p.dir * p.speed * dt;
    if (p.s > g.len) { p.s = g.len; pedArrive(p, 1); } else if (p.s < 0) { p.s = 0; pedArrive(p, 0); }
    if (p.state !== 'cross') {
      const pp = pedPos(p.seg, p.s), lat = p.lat || 0;
      p.x = pp[0] - pp[3] * lat; p.z = pp[1] + pp[2] * lat;
      p.yaw += angDiff(p.yaw, Math.atan2(pp[2] * p.dir, pp[3] * p.dir)) * Math.min(1, dt * 8);
    }
    p.walk = 0.8; p.phase += dt * p.speed * 4.0;
  } else if (p.state === 'cross') {
    const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.25) { p.state = p.cstate || 'walk'; p.seg = p.nseg; p.s = p.ns; p.dir = p.ndir; }
    else { p.x += dx / d * p.speed * dt; p.z += dz / d * p.speed * dt; p.yaw += angDiff(p.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 8); }
    p.walk = 0.8; p.phase += dt * p.speed * 4.0;
  } else if (p.state === 'work') {
    // Staff walk between stations. After a scare they stay down until it has been quiet for a while.
    p.t -= dt;
    p.crouch = lerp(p.crouch || 0, p.scared && p.t > 0 ? 1 : 0, Math.min(1, dt * 6));
    if (p.path?.length) { followPath(p, p.speed, dt); p.walk = .8; p.phase += dt * p.speed * 4; }
    else {
      p.walk = 0;
      if (p.t <= 0) { const [x, z] = Rpick(p.stations); p.scared = false; p.path = findPath(p.x, p.z, x + Rr(-1.5, 1.5), z + Rr(-1.5, 1.5)); p.t = Rr(6, 16); }
    }
  } else if (p.state === 'flee') {
    p.t -= dt; p.crouch = 0;
    let dx = p.x - p.fx, dz = p.z - p.fz; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const a = Math.atan2(dx, dz) + Math.sin(time * 2 + p.id) * 0.5;
    moveToward(p, p.x + Math.sin(a) * 3, p.z + Math.cos(a) * 3, 4.3, dt);
    p.walk = 1.3; p.phase += dt * 4.3 * 2.4;
    if (p.t <= 0) startReturn(p);
  } else if (p.state === 'return') {
    if (!followPath(p, p.speed * 1.3, dt) || time > p.t) { p.seg = p.rseg; p.s = p.rs; p.lat = 0; p.state = p.kind === 'cop' || p.walker ? 'patrol' : 'walk'; }
    p.walk = 0.8; p.phase += dt * p.speed * 4.0;
  }
}
function startReturn(p) {
  if (p.stations) { p.state = 'work'; p.path = null; p.scared = true; p.t = Rr(8, 16); return; }
  if (WORLD.kind !== 'city' || !PEDS) { p.state = 'walk'; return; }
  const [seg, s0] = nearestPed(p.x, p.z, true), lp = pedPos(seg, s0);
  p.path = findPath(p.x, p.z, lp[0], lp[1]) || [{ x: lp[0], z: lp[1] }];
  p.rseg = seg; p.rs = s0; p.state = 'return'; p.t = time + 20;
}
// Check the first two metres toward the threat, in cover-local coordinates.
// A parked hovercar protects its far side, never someone flanked beside it.
export function coverAt(a, from = null) {
  function hit(source,x,z,hw,hl,yaw=0) {
    const sn=Math.sin(yaw), cs=Math.cos(yaw);
    const dx=a.x-x, dz=a.z-z;
    const u=dx*cs-dz*sn, v=dx*sn+dz*cs;
    if (Math.abs(u)>hw+1.65 || Math.abs(v)>hl+1.65) return null;
    // Keep the pointer and the agent in the same local frame, even for rotated cars.
    if (!from) return {source,x,z,hw,hl,sn,cs,u,v};
    const tx=from.x-a.x, tz=from.z-a.z, d=Math.hypot(tx,tz);
    for (let t=.2; t<=Math.min(d,2); t+=.2) {
      if (Math.abs(u+(tx*cs-tz*sn)*t/d)<hw && Math.abs(v+(tx*sn+tz*cs)*t/d)<hl) return {source,x,z,hw,hl,sn,cs,u,v};
    }
    return null;
  }
  for (const b of WORLD.cover) {
    const found=hit(b,(b.x0+b.x1)/2,(b.z0+b.z1)/2,(b.x1-b.x0)/2,(b.z1-b.z0)/2);
    if (found) return found;
  }
  for (const car of cars) {
    if (car.gone || car.alt>1 || Math.abs(car.speed)>.5 || Math.abs(car.x-a.x)>7 || Math.abs(car.z-a.z)>7) continue;
    const half=CAR_HALF[car.model] || CAR_HALF.sedan;
    const found=hit(car,car.x,car.z,half[0],half[1],car.yaw);
    if (found) return found;
  }
  return null;
}

// Investigate a last known position, then rejoin the original patrol leg.
// Never divert an escort, turret crew or objective NPC.
function investigate(p,x,z) {
  if (!canInvestigate(p)) return false;
  if (p.check && !p.check.returning && Math.hypot(p.check.x-x,p.check.z-z)<2) { p.susAt=null; return true; }
  const path=findPath(p.x,p.z,x,z);
  if (!path) return false;
  p.check={home:p.check?.home || [p.x,p.z], x,z, until:time+12, wait:2.6, returning:false};
  p.path=path;
  p.sus=Math.max(p.sus,.22);
  p.susAt=null;
  return true;
}
function checkDisturbance(p,dt) {
  const c=p.check;
  if (!c.returning && (time>c.until || c.wait<=0)) {
    c.returning=true;
    p.path=findPath(p.x,p.z,c.home[0],c.home[1]);
  }
  if (followPath(p,2,dt)) {
    p.walk=.89; p.phase+=dt*7;
  } else if (c.returning) {
    p.check=null; p.walk=0;
  } else {
    c.wait-=dt;
    p.walk=0;
    p.yaw+=Math.sin(c.wait*3)*dt*2;
  }
}
export function lure(n) {
  const guards=people.filter(p=>lureCandidate(p,n)).sort((a,b)=>distance(a,n)-distance(b,n));
  if (!guards.some(p=>investigate(p,n.x,n.z))) return false;
  addNoise(n.x,n.z,12);
  sfx('alarm',n.x,n.z,.45,1.25);
  return true;
}
function perceive(p, dt) {
  let best = 0, who = null;
  for (const a of agents) {
    const c = a.inCar;
    if (a.dead || (c && (passes(c, p.fac) || (c.speed < 1 && !c.hot)))) continue;
    const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz);
    const drawn = c ? 1 : a.armed;   // an engine is as plain as a drawn gun, and heard from any side
    // The campus is public. Her detail reacts to visible weapons or the
    // abduction itself, so quietly turning one escort won't trigger the other.
    if ((p.kind === 'cop' || p.guard?.sci) && !drawn) continue;
    let range = p.kind === 'cop' ? 14 : (p.thermal || c || a.lit ? 15 : 6.5);
    if (p.elev) range += 6;
    else if (a.crouch>.55 && coverAt(a,p)) range*=.5;
    if (d > range) continue;
    if (!c && d > 2.5 && Math.abs(angDiff(p.yaw, Math.atan2(dx, dz))) > 1.0) continue;
    if (!hasLOS(p, a)) continue;
    const rate = (p.kind === 'cop' ? 2.5 : 1.1) * (1 + (range - d) / range * 2) * (drawn ? 1.6 : 1) * (p.wary ? 1.4 : 1);
    if (rate > best) { best = rate; who = a; }
  }
  if (!who && p.kind !== 'cop') for (const q of people) {
    if (!q.dead || q.seen || !(q.kind === 'militia' || q.kind === 'colonel' || q.kind === 'corp')) continue;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
    if (d < 9 && Math.abs(angDiff(p.yaw, Math.atan2(dx, dz))) < 1.0 && hasLOS(p, q)) { q.seen = true; alertNpc(p, q.x, q.z, 'body'); return; }
  }
  if (who) { p.sus = Math.min(1, p.sus + best * dt); p.susAt = [who.x, who.z]; if (p.sus >= 1) alertNpc(p, who.x, who.z, who.inCar ? 'car' : 'seen'); }
  else {
    if (p.susAt && p.sus>.25) investigate(p,p.susAt[0],p.susAt[1]);
    p.sus = Math.max(p.check && !p.check.returning ? .18 : 0, p.sus - .2*dt);
    if (!p.sus) p.susAt=null;
  }
}
export function updatePerson(p, dt) {
  if (p.flash > 0) p.flash -= dt;
  if (p.dead) { p.deadT = Math.min(1, p.deadT + dt * (1.45+.23*(p.id%3))); return; }
  if (p.burnT > 0 && !p.inCar && burnTick(p, dt)) return;
  if (p.kind === 'agent') {
    updateAgent(p,dt);
    const low = !p.elev && !p.climb && !p.inCar && !p.path?.length && !(p.stun>0) && coverAt(p);
    p.crouch = lerp(p.crouch || 0, low ? 1 : 0, Math.min(1,dt*9));
    return;
  }
  if ((p.coverGoal || p.crouch || p.flank) && (p.stun>0 || p.dodgeT>0 || p.inCar || p.fac!=='corp' || !p.alerted)) {
    if (p.flank) endFlank(p);
    p.coverGoal=null;
    p.crouch=0;
  }
  if (p.inCar) { p.x = p.inCar.x; p.z = p.inCar.z; return; }
  if (p.stun > 0) { p.stun -= dt; if (p.stun <= 0) p.knock = false; p.walk = lerp(p.walk, 0, Math.min(1, dt * 8)); return; }
  if (p.dodgeT > 0) { p.dodgeT -= dt; const nx = p.x + p.dodge[0] * 5.5 * dt, nz = p.z + p.dodge[1] * 5.5 * dt; if (cellOk(nx, nz)) { p.x = nx; p.z = nz; } p.walk = 1.3; p.phase += dt * 12; return; }
  if (p.fac === 'follower') return updateFollower(p, dt);
  if (p.kind === 'civ') return updateCivLike(p, dt);
  return updateHostile(p, dt);
}
function updateFollower(p, dt) {
  if (!p.leader || p.leader.dead) p.leader = agents.filter((a) => !a.dead)[0];
  const L = p.leader; if (!L) { p.walk = 0; return; }
  // unarmed followers grab guns lying nearby, as persuaded crowds did in Syndicate
  if (!p.sci && !p.weapon && !p.grabT) {
    const it = pickups.find((q) => q.id !== 'case' && WEAPONS[q.id] && WEAPONS[q.id].kind !== 'jack' && !q.claim && Math.hypot(q.x - p.x, q.z - p.z) < 8);
    if (it) { it.claim = p; p.grab = it; p.path = findPath(p.x, p.z, it.x, it.z); }
    p.grabT = 1;
  }
  if (p.grabT) p.grabT = Math.max(0, p.grabT - dt);
  if (p.grab) {
    const it = p.grab;
    if (!pickups.includes(it)) p.grab = null;
    else if (Math.hypot(it.x - p.x, it.z - p.z) < 1.1) {
      const w = WEAPONS[it.id]; p.weapon = it.id; p.armed = 1; p.mag = w.mag || 99; pickups.splice(pickups.indexOf(it), 1); p.grab = null;
      say('FOLLOWER PICKED UP A ' + w.name, ''); sfx('pickup', p.x, p.z);
    } else { if (!followPath(p, 3.6, dt)) moveToward(p, it.x, it.z, 3.6, dt); p.walk = 1; p.phase += dt * 3.6 * 2.8; return; }
  }
  if (p.weapon && p.armed) {
    p.cd = Math.max(-dt, p.cd - dt); p.react -= dt; if (p.reloadT > 0) p.reloadT -= dt;
    // They hold fire with the squad, until the shooting starts.
    if (p.react <= 0) { p.auto = L.hold && time - lastCombat > 4 ? null : findHostile(p, WEAPONS[p.weapon].range); p.react = 0.6; }
    if (p.auto && !p.auto.dead && !p.auto.wreck) {
      p.yaw = Math.atan2(p.auto.x - p.x, p.auto.z - p.z); p.aim = 1;
      if (p.cd <= 0 && hasLOS(p, p.auto)) { npcFire(p, p.auto.x, p.auto.z); p.cd += 1 / WEAPONS[p.weapon].rof; }
    } else p.aim = Math.max(0, p.aim - dt * 2);
  }
  const lx = L.inCar ? L.inCar.x : L.x, lz = L.inCar ? L.inCar.z : L.z;
  const a = p.slot / 12 * TAU, tx = lx + Math.sin(a) * (1.8 + (p.slot % 3) * 0.8), tz = lz + Math.cos(a) * (1.8 + (p.slot % 3) * 0.8);
  const d = Math.hypot(tx - p.x, tz - p.z);
  if (d > 1.2) {
    if (d > 6 && (!p.path || !p.path.length || p.repath < time)) { p.path = findPath(p.x, p.z, tx, tz); p.repath = time + 1.5; }
    const spd = d > 4 ? 4.6 : 3;
    if (!followPath(p, spd, dt)) moveToward(p, tx, tz, spd, dt);
    p.walk = 1; p.phase += dt * spd * 2.8;
  } else p.walk = lerp(p.walk, 0, Math.min(1, dt * 6));
}
const RUSK_RUN = 4.2, JEEP_REACH = 2.6;
// The alarm gives the squad a guaranteed intervention window, including
// time to connect a deck at the checkpoint. Repeated alerts never reset it.
function colonelFlee() {
  const c = target;
  if (!c || c.dead || c.state === 'flee' || c.inCar || MS.jeepLocked) return;
  c.alerted = true;
  const j = MS.jeep;
  if (!j || j.wreck || j.driver === 'player') { c.state = 'hunt'; return; }
  c.state = 'flee';
  MS.departAt = time + Math.max(14, (Math.hypot(j.x - c.x, j.z - c.z) - JEEP_REACH) / RUSK_RUN);
  c.path = findPath(c.x, c.z, j.x - 1.6, j.z);
  for (const g of people) {
    if (g.guard === c && !g.dead && Math.hypot(g.x - c.x, g.z - c.z) < 18) alertNpc(g, c.x, c.z, 'seen');
  }
}

function lockJeep() {
  const j = MS.jeep;
  MS.jeepLocked = true;
  if (target.inCar === j) {
    const exit = nearestOpen(j.x + Math.cos(j.yaw)*2, j.z - Math.sin(j.yaw)*2, 4) || [j.x,j.z];
    [target.x,target.z] = exit;
    target.inCar = null;
    j.occ = []; j.driver = 'none'; j.parked = true; j.speed = 0;
    j.route = null; j.onArrive = null;
  }
  if (target.alerted) { target.state = 'hunt'; target.path = null; }
  say('Jeep locked', '');
}

// The sentries stay on the veranda while Rusk makes his radio check.
function radioRound(p, dt) {
  // A jam draws him back, even if he was on the way home.
  if (MS.radioJam > 0) p.toRadio = true;
  else if (p.leaveAt != null && missionT >= p.leaveAt) p.toRadio = !p.toRadio;
  const x = p.toRadio ? 85 : p.postX, z = p.toRadio ? 69 : p.postZ;
  if (Math.hypot(x - p.x, z - p.z) < .15) {
    p.leaveAt ??= missionT + (p.toRadio ? 20 : 11);
    p.walk = 0;
    const yaw = p.toRadio ? Math.atan2(88 - p.x, 64 - p.z) : p.postYaw;
    p.yaw += angDiff(p.yaw, yaw) * Math.min(1, dt * 4);
    return;
  }
  p.leaveAt = undefined;
  moveToward(p, x, z, p.speed, dt);
  p.walk = .8; p.phase += dt * p.speed * 4;
}

function updateColonel(p, dt) {
  if (p.state === 'flee') {
    const j = MS.jeep;
    if (!j || j.wreck || j.driver === 'player' || MS.jeepLocked) { p.path = null; p.state = 'hunt'; return updateHostile(p, dt, true); }
    if (Math.hypot(j.x - p.x, j.z - p.z) < JEEP_REACH) {
      if (time < MS.departAt) { p.walk = 0; p.path = null; return; }
      p.inCar = j; j.occ = [p]; j.driver = 'script'; j.parked = false; j.roam = false; j.cruise = 12;
      j.route = [{ pt: [140, 64] }, { pt: [131, 55] }, { pt: [ROADX, 55] }, { pt: [ROADX, 40] }, { pt: [ROADX, -14] }];
      j.onArrive = () => { if (target && !target.dead && target.inCar === j) { setObj('kill', 'fail'); say('THE COLONEL ESCAPED', 'bad'); j.parked = true; j.gone = true; } };
      pickNext(j); sfx('door', j.x, j.z, 0.8);
      return;
    }
    if (!p.path || !p.path.length) p.path = findPath(p.x, p.z, j.x - 1.6, j.z);
    if (followPath(p, RUSK_RUN, dt)) { p.walk = 1.2; p.phase += dt * RUSK_RUN * 2.4; }
    p.aim = 0; return;
  }
  return updateHostile(p, dt, true);
}
function updateCourier(p, dt) {
  if (p.wait > 0) { p.wait -= dt; p.walk = 0; return; }   // grabbing the case out of the van
  const [cx, cz] = WORLD.corpC, tx = cx, tz = cz + 9.5;
  if (!p.path || !p.path.length || p.repath < time) { p.path = findPath(p.x, p.z, tx, tz); p.repath = time + 2; }
  if (followPath(p, 3.9, dt)) { p.walk = 1.2; p.phase += dt * 3.9 * 2.4; }
  if (Math.hypot(p.x - tx, p.z - tz) < 2.2) enterTower(p, 'THE COURIER IS AT THE TOWER DOOR', 'THE COURIER GOT INSIDE WITH THE CASE // DATA LOST');
}
const towerDoor = (): [number, number] => [WORLD.corpC[0], WORLD.corpC[1] + 8.2];
function updateVarga(dt) {
  const V = MS.vargaP, c = target; if (!V || V.dead || !c) return;
  if (MS.vphase === 'roam' && missionT > MS.stopAt && !MS.spooked && !c.wreck && !c.gone && c.stall <= 0) {
    MS.vphase = 'drive'; c.roam = false; c.cruise = 6.5;
    const [dx, dz] = towerDoor(); driveTo(c, dx, dz + 4);
    c.onArrive = (car) => {
      if (MS.vphase !== 'drive' || car.wreck) return;
      MS.vphase = 'out'; car.parked = true; car.speed = 0; MS.waitT = 14;
      for (const p of car.occ.slice()) { if (p.inCar !== car) continue; p.inCar = null; const sp = nearestOpen(car.x + Rr(-1.5, 1.5), car.z - Rr(2.6, 3.4), 4) || [car.x, car.z]; p.x = sp[0]; p.z = sp[1]; }
      car.occ = [];
      V.path = findPath(V.x, V.z, ...towerDoor()); say('VARGA STEPPED OUT AT THE MERIDIAN TOWER', 'warn');
    };
  }
}
function updateExec(p, dt) {
  if (p.inCar) return;
  const c = target, car = c && !c.wreck && !c.gone ? c : null;
  const go = (x, z, spd) => { if (!p.path || !p.path.length || p.repath < time) { p.path = findPath(p.x, p.z, x, z); p.repath = time + 1.5; } if (followPath(p, spd, dt)) { p.walk = spd > 2 ? 1.2 : 1; p.phase += dt * spd * (spd > 2 ? 2.4 : 3.2); return Math.hypot(p.x - x, p.z - z); } p.walk = lerp(p.walk, 0, Math.min(1, dt * 6)); return Math.hypot(p.x - x, p.z - z); };
  const [dx, dz] = towerDoor();
  if (!car) MS.vpanic = true;
  if (MS.vpanic && !car) { if (go(dx, dz, 4) < 1.5) enterTower(p, 'VARGA IS AT THE TOWER DOOR', 'VARGA MADE IT INSIDE THE TOWER'); return; }
  if (MS.vpanic || MS.waitT <= 0) {
    if (go(car.x, car.z, MS.vpanic ? 4 : 1.4) < 2) {
      p.inCar = car; p.path = null; car.occ = [p];
      for (const g of people) if (g.guard === p && !g.dead && !g.alerted) { g.inCar = car; car.occ.push(g); }
      car.parked = false; car.idle = true; car.route = null; car.node = nearestNode(car.x, car.z); car.onArrive = null;
      MS.vphase = 'roam'; MS.stopAt = missionT + 110;
      if (MS.vpanic) { MS.vpanic = false; MS.spooked = false; spookVarga(); } else { car.roam = true; pickNext(car); }
    }
    return;
  }
  if (go(dx, dz, 1.4) < 0.8) { MS.waitT -= dt; p.yaw += angDiff(p.yaw, 0) * Math.min(1, dt * 3); }
}
/* walk through the tower's glass door: the door lights up, they step inside and the building hides them */
export function enterTower(p, atMsg, inMsg) {
  if (p.state === 'entering') return;
  const d = WORLD.door || { x: WORLD.corpC[0], z: WORLD.corpC[1] + 6.5, n: [0, 1] }, tx = -d.n[1], tz = d.n[0], o = clamp((p.x - d.x) * tx + (p.z - d.z) * tz, -1.2, 1.2);
  p.state = 'entering'; p.path = null; p.enterMsg = inMsg; p.enterI = 0;
  p.enterPts = [[d.x + tx * o + d.n[0] * 0.9, d.z + tz * o + d.n[1] * 0.9], [d.x + tx * o * 0.5 - d.n[0] * 3, d.z + tz * o * 0.5 - d.n[1] * 3]];
  addDyn(d.x + d.n[0] * 0.7, 1.8, d.z + d.n[1] * 0.7, 9, [0.8, 2.2, 2.6], 1.6); sfx('door', d.x, d.z, 1);
  say(atMsg, 'bad');
}
export function updateEntering(p, dt) {
  const t = p.enterPts[p.enterI], dx = t[0] - p.x, dz = t[1] - p.z, d = Math.hypot(dx, dz), sp = 2.6;
  if (p.enterI === 1 && R() < dt * 6 && WORLD.door) addDyn(WORLD.door.x + WORLD.door.n[0] * 0.5, 1.6, WORLD.door.z + WORLD.door.n[1] * 0.5, 6, [0.5, 1.6, 1.9], 0.25);
  if (d < 0.2) {
    if (++p.enterI >= p.enterPts.length) { p.escaped = true; p.dead = true; p.x = -999; setObj('kill', 'fail'); say(p.enterMsg, 'bad'); }
    return;
  }
  p.x += dx / d * Math.min(d, sp * dt); p.z += dz / d * Math.min(d, sp * dt);
  p.yaw = Math.atan2(dx, dz); p.walk = 1; p.phase += dt * sp * 3; p.aim = 0;
}
function guardIdle(p) {
  if (p.tower || p.sus || p.guard || p.fac!=='corp') return;
  const cycle=(time+p.id*4.3)%22;
  const partner=people.find(o=>o!==p && o.fac===p.fac && !o.dead && !o.alerted && !o.walk && distance(p,o)<7.5);
  if (partner && time%22<3) {
    p.idleAction='talk';
    p.glance=clamp(angDiff(p.yaw,Math.atan2(partner.x-p.x,partner.z-p.z)),-1,1);
  } else if (cycle<3.6) {
    p.idleAction='smoke';
    if (time-(p.puff ?? -1)>.38) {
      p.puff=time;
      spawnP(p.x+.25*Math.sin(p.yaw),1.68,p.z+.25*Math.cos(p.yaw),.34,.53,-.14,[.27,.28,.32],.12,.84,-.12);
    }
  } else if (cycle<6.4) p.idleAction='check';
  else if (p.sheltered && MS.def.weather!=='clear') p.idleAction='shelter';
}

const COVER_DASH=6, COVER_SPACING=1.4;
// Only take a short, clear dash to the protected side. A long detour
// around a fence or a truck is worse than returning fire from here.
function militiaCover(p, threat, range:number) {
  let nearest=COVER_DASH, best=null;
  for (const b of WORLD.cover) {
    const horizontal=b.x1-b.x0 > b.z1-b.z0;
    const start=horizontal ? b.x0 : b.z0, end=horizontal ? b.x1 : b.z1;
    const low=horizontal ? b.z0 : b.x0, high=horizontal ? b.z1 : b.x1;
    const across=horizontal ? threat.z : threat.x;
    const back=across>high ? low-.55 : high+.55;
    if (Math.abs((horizontal ? p.z : p.x)-back)>nearest) continue;
    for (let u=start+.5;u<=end-.5;u++) {
      const spot=horizontal ? {x:u,z:back} : {x:back,z:u};
      const d=distance(p,spot);
      if (d>=nearest || (!p.holdPost && distance(spot,threat)>=range) || coverAt(spot,threat)?.source!==b) continue;
      // A sentry can shift along the barricade without abandoning the post.
      if (p.holdPost && Math.hypot(spot.x-p.postX,spot.z-p.postZ)>3) continue;
      if (!hasLOS(spot,threat) || !losWalk(p.x,p.z,spot.x,spot.z)) continue;
      if (people.some(q=>q!==p && !q.dead && !q.inCar && !q.elev &&
          (distance(q,spot)<COVER_SPACING || (q.coverGoal && distance(q.coverGoal,spot)<COVER_SPACING)))) continue;
      nearest=d;
      best=spot;
    }
  }
  return best;
}

function takeCover(p, enemy, range:number, dt:number) {
  const threat=enemy || (p.lastKnown && {x:p.lastKnown[0],z:p.lastKnown[1]});
  const gap=threat && distance(p,threat);
  // A fixed sentry can prepare for the approach as soon as the alarm sounds.
  // Hunters still need a shot in range, or they would stop pursuing.
  const canDash=threat && !threat.elev && gap>=4 && (p.holdPost || gap<range+COVER_DASH) && !p.guard;
  const protectedNow=threat && !threat.elev && (enemy || p.holdPost) && coverAt(p,threat);
  if (p.coverGoal && (!canDash || time>p.coverUntil || !coverAt(p.coverGoal,threat))) {
    p.coverGoal=null;
  }
  if (!p.coverGoal && canDash && !protectedNow && time>=(p.coverCheck || 0)) {
    p.coverCheck=time+.7;
    p.coverGoal=withCarsBlocked(p,()=>militiaCover(p,threat,range));
    if (p.coverGoal) {
      p.path=null;
      p.coverUntil=time+1.6;
      p.coverCheck=time+3;
    }
  }
  p.crouch=lerp(p.crouch || 0,protectedNow && !p.coverGoal ? 1 : 0,Math.min(1,dt*9));
  if (!p.coverGoal) return false;
  p.walk=1.2; p.aim=0; p.phase+=dt*4.2*2.4;
  if (moveToward(p,p.coverGoal.x,p.coverGoal.z,4.2,dt)<.16) {
    // Reacquire on arrival, before ordinary pursuit can lead around the barrier.
    p.coverGoal=null;
    p.react=0;
  }
  return true;
}

// Measure the crossfire angle at the agent. Try both ends of their cover
// and use real shot traces so vehicles and buildings can spoil the angle.
function flankRoute(runner, support, enemy) {
  const bearing=Math.atan2(support.z-enemy.z,support.x-enemy.x);
  const range=WEAPONS[runner.weapon].range;
  const current=Math.atan2(runner.z-enemy.z,runner.x-enemy.x);
  if (Math.abs(angDiff(bearing,current))>Math.PI/3 && distance(runner,enemy)<range &&
      !coverAt(enemy,runner) && hasLOS(runner,enemy)) return;
  const radius=Math.min(7,range*.75);
  const options=[];
  for (const turn of [90,-90,70,-70,110,-110]) {
    const angle=bearing+turn*Math.PI/180;
    const x=enemy.x+radius*Math.cos(angle), z=enemy.z+radius*Math.sin(angle);
    const spot={x,z}, travel=distance(runner,spot);
    if (travel<3 || travel>14 || !cellOk(x,z) || coverAt(enemy,spot)) continue;
    if (people.some(q=>!q.dead && !q.inCar && !q.elev && distance(q,spot)<COVER_SPACING)) continue;
    const shot=trace(runner,x,z,(enemy.x-x)/radius,(enemy.z-z)/radius,radius,false);
    if (shot.hits[0]?.p!==enemy) continue;
    options.push({x,z,travel});
  }
  for (const spot of options.sort((a,b)=>a.travel-b.travel)) {
    const path=findPath(runner.x,runner.z,spot.x,spot.z);
    if (!path?.length || wayLeft({x:runner.x,z:runner.z,path})>15) continue;
    // Reject shortcuts through the squad, including along smoothed path segments.
    let prev=runner;
    const tooClose=path.some(point=>{
      const dx=point.x-prev.x, dz=point.z-prev.z;
      const blocked=agents.some(a=>{
        if (a.dead || a.inCar || a.elev) return false;
        const t=clamp(((a.x-prev.x)*dx+(a.z-prev.z)*dz)/(dx*dx+dz*dz || 1),0,1);
        return Math.hypot(prev.x+t*dx-a.x,prev.z+t*dz-a.z)<(a===enemy ? 3 : 1.5);
      });
      prev=point;
      return blocked;
    });
    if (!tooClose) return path;
  }
}

// One push at a time. Only an alerted partner can respond to a guard
// actually firing from cover. Tower crews and escorts keep their jobs.
function orderFlank(support, enemy) {
  if (MS.nextFlank>time || enemy.kind!=='agent' || enemy.inCar || enemy.elev ||
      support.guard || !coverAt(support,enemy) || !hasLOS(support,enemy)) return;
  const nearby=people.filter(q=>q!==support && q.kind==='militia' && q.fac==='corp' &&
    (!q.role || q.role==='hunter') && q.alerted && !q.dead && !q.inCar && !q.elev && !q.holdPost && !q.guard &&
    !(q.stun>0 || q.dodgeT>0 || q.coverUntil>time) && !q.coverGoal &&
    distance(q,support)<20 && distance(q,enemy)<17 && distance(q,enemy)>4);
  for (const runner of nearby.sort((a,b)=>Number(b.role==='hunter')-Number(a.role==='hunter') || distance(a,enemy)-distance(b,enemy))) {
    const path=withCarsBlocked(runner,()=>flankRoute(runner,support,enemy));
    if (!path) continue;
    runner.flank={support,enemy,x:enemy.x,z:enemy.z,until:time+4.2};
    runner.state='hunt';
    runner.path=path;
    MS.nextFlank=time+9;
    return;
  }
}

function endFlank(p) {
  p.flank=null;
  p.path=null;
  p.react=0;
}

function runFlank(p, dt:number) {
  const {support,enemy,until}=p.flank;
  if (time>until || enemy.dead || enemy.inCar || enemy.elev || distance(enemy,p.flank)>4 ||
      support.dead || support.stun>0 || support.fac!=='corp' || !support.alerted || time-support.kickT>2 ||
      !coverAt(support,enemy) || !hasLOS(support,enemy)) {
    endFlank(p);
    return false;
  }
  p.crouch=lerp(p.crouch || 0,0,Math.min(1,dt*9));
  p.aim=0; p.walk=1.2; p.phase+=dt*4.2*2.4;
  followPath(p,4.2,dt);
  if (!p.path?.length) {
    endFlank(p);
    // Take the side shot before considering a move back to cover.
    if (distance(p,enemy)<WEAPONS[p.weapon].range && hasLOS(p,enemy)) {
      p.auto=enemy;
      p.react=.25;
    }
    p.coverCheck=time+2;
  }
  return true;
}

function treatGuard(medic,dt) {
  if (medic.spent || medic.fac!=='corp') return false;
  const q = people.find(o=>o.dead && o.reviveUntil>time && distance(medic,o)<12 && hasLOS(medic,o));
  if (!q) {
    if (medic.patient) { medic.crouch=0; medic.path=null; }
    medic.patient=null;
    return false;
  }
  if (medic.patient!==q) {
    medic.patient=q;
    medic.path=findPath(medic.x,medic.z,q.x,q.z);
    medic.treatment=0;
  }
  medic.aim=0;
  if (distance(medic,q)>1.9) {
    medic.treatment=0;
    if (!followPath(medic,3.8,dt)) return false;
    medic.walk=1; medic.phase+=dt*10;
    return true;
  }
  medic.path=null; medic.walk=0; medic.crouch=1;
  medic.yaw=Math.atan2(q.x-medic.x,q.z-medic.z);
  medic.treatment+=dt;
  if (medic.treatment>=2.4) {
    medic.spent=true; medic.crouch=0;
    Object.assign(q,{dead:false,revived:true,deadT:0,reviveUntil:0,hp:q.maxHp*.45,
      weapon:'pistol',mag:13,cd:.65,path:null,auto:null,coverGoal:null,stun:0});
    alertNpc(q,...squadSpot(),'heard');
  }
  return true;
}

/* Guards hunt the last place anyone saw the squad, never the squad itself. Finding nobody there they look around
   behind a cone the player can read and slip, then go back to work, warier than before. */
const SEARCH_TIME = 16;
function inSearchCone(p, o) {
  const d = distance(p, o);
  return d < 2.5 || (d < searchRange(p, o.lit || o.model) && Math.abs(angDiff(p.yaw, Math.atan2(o.x - p.x, o.z - p.z))) < 1);
}
export const searchRange = (p, lit) => (p.thermal || lit ? 15 : 9) + (p.elev ? 6 : 0);
function startSearch(p) { p.searchT = time + SEARCH_TIME; p.lookT = time + 1.2; p.path = null; }
function searchAround(p, dt) {
  if (time > p.searchT) { standDown(p); return; }
  p.aim = 0;
  if (followPath(p, 2.4, dt)) { p.walk = .9; p.phase += dt * 2.4 * 3; p.lookT = time + 1.6; return; }
  p.walk = lerp(p.walk, 0, Math.min(1, dt * 8)); p.yaw += Math.sin(time * 2.2 + p.id) * dt * 2;
  if (time < p.lookT || p.holdPost || p.elev) return;
  const [x, z] = p.lastKnown, spot = nearestOpen(x + Rr(-10, 10), z + Rr(-10, 10), 3);
  p.path = spot && findPath(p.x, p.z, spot[0], spot[1]); p.lookT = time + 1.6;
}
function standDown(p) {
  Object.assign(p, { alerted: false, wary: true, sus: 0, susAt: null, searchT: 0, seenT: null, lastKnown: null, auto: null, path: null, aim: 0, coverGoal: null, crouch: 0, flank: null });
  for (const q of people) if (q.dead && distance(p, q) < 20) q.seen = true;   // they know about these
  if (p.kind === 'cop') { p.armed = 0; startReturn(p); }
  else if (p.walker) startReturn(p);
  else if (p.elev) p.state = 'post';
  else if (p.goff && !p.guard.dead && p.guard.fac !== 'follower') p.state = 'escort';
  else {
    const home = p.home || [p.x, p.z];
    p.state = p.wp ? 'patrol' : 'post';
    p.path = findPath(p.x, p.z, home[0], home[1]);
    p.check = { home, x: p.x, z: p.z, until: time, wait: 0, returning: true };
  }
}
function updateHostile(p, dt, skipColonel?) {
  if (p.kind === 'colonel' && !skipColonel) return updateColonel(p, dt);
  if (p.state === 'entering') return updateEntering(p, dt);
  if (p.kind === 'chairman') return updateChairman(p, dt);
  if (p.kind === 'courier') return updateCourier(p, dt);
  if (p.kind === 'exec') return updateExec(p, dt);
  if (p.reloadT > 0) p.reloadT -= dt;
  p.idleAction=null;
  if (!p.alerted) {
    p.perc = (p.perc || 0) - dt;
    if (p.perc <= 0) { perceive(p, 0.2 + Math.max(0, -p.perc)); p.perc = 0.2; }
    if (p.alerted) return;
    if (p.kind === 'cop' || p.kind === 'civ' || (p.walker && (p.state === 'patrol' || p.state === 'cross' || p.state === 'return'))) { updateCivLike(p, dt); return; }
    if (p.sus > 0.25 && p.susAt) { p.yaw += angDiff(p.yaw, Math.atan2(p.susAt[0] - p.x, p.susAt[1] - p.z)) * Math.min(1, dt * 4); p.walk = lerp(p.walk, 0, Math.min(1, dt * 6)); return; }
    if (p.check) return checkDisturbance(p,dt);
    if (p.kind === 'colonel') return radioRound(p, dt);
    if (p.state === 'patrol' && p.wp) {
      const w = p.wp[p.wi];
      if (moveToward(p, w[0], w[1], 1.3, dt) < 0.3) p.wi = (p.wi + 1) % p.wp.length;
      p.walk = 0.8; p.phase += dt * 1.3 * 4.0; return;
    }
    if (p.guard && p.state === 'escort') {
      const g = p.guard;
      if (g.inCar && !g.dead && distance(p, g.inCar) > 8) { p.walk = 0; guardIdle(p); return; }   // too late for this ride
      if (g.inCar && !g.dead) { p.inCar = g.inCar; if (!g.inCar.occ.includes(p)) g.inCar.occ.push(p); return; }
      if (g.dead || g.fac === 'follower') { alertNpc(p, g.x, g.z, 'seen'); return; }
      const tx = g.x + p.goff[0], tz = g.z + p.goff[1], d = Math.hypot(tx - p.x, tz - p.z);
      if (d > 0.4) { const spd = d > 3 ? 3.6 : 1.5; if (d > 8 && (!p.path || !p.path.length || p.repath < time)) { p.path = findPath(p.x, p.z, tx, tz); p.repath = time + 1; } if (!followPath(p, spd, dt)) moveToward(p, tx, tz, spd, dt); p.walk = 1; p.phase += dt * spd * 3; }
      else { p.walk = lerp(p.walk, 0, Math.min(1, dt * 6)); p.yaw += angDiff(p.yaw, g.yaw) * Math.min(1, dt * 3); }
      return;
    }
    if (p.kind === 'corp' && !p.alerted) { p.walk = 0; guardIdle(p); return; }
    p.walk = lerp(p.walk, 0, Math.min(1, dt * 6));
    p.yaw = (p.postYaw || 0) + Math.sin(time * 0.4 + p.id) * 0.6;
    guardIdle(p);
    return;
  }
  if (p.shoutT > 0) { p.shoutT -= dt; if (p.shoutT <= 0) for (const o of people) if (!o.dead && !o.alerted && o.fac === p.fac && o !== p && Math.hypot(o.x - p.x, o.z - p.z) < 18) alertNpc(o, p.lastKnown[0], p.lastKnown[1], 'shout'); }
  if (p.state !== 'hunt') { p.state = 'hunt'; p.path = null; }
  const w = WEAPONS[p.weapon] || WEAPONS.pistol;
  p.cd = Math.max(-dt, p.cd - dt); p.react -= dt;
  if (p.role==='medic' && treatGuard(p,dt)) return;
  if (p.flank && runFlank(p,dt)) return;
  const range = w.range * (p.elev ? 1.4 : 1);
  if (p.seenT == null) { p.seenT = time; p.lastKnown ??= MS.contact ? [MS.contact.x, MS.contact.z] : squadSpot(); }
  if (p.react <= 0) {
    p.auto = findHostile(p, range); p.react = p.searchT ? .25 : p.kind === 'corp' ? 0.4 : 0.7;
    if (p.searchT && p.auto && !inSearchCone(p, p.auto)) p.auto = null;
  }
  const T = p.auto && !p.auto.dead && !p.auto.wreck ? p.auto : null;
  if (T) {
    p.lastKnown = [T.x, T.z]; p.seenT = time; p.searchT = 0;
    MS.contact = { x: T.x, z: T.z, t: time };
  } else if (MS.contact?.t > p.seenT && (MS.alarm >= 2 || p.kind === 'corp' || p.kind === 'cop')) {
    p.lastKnown = [MS.contact.x, MS.contact.z]; p.seenT = MS.contact.t;   // radios
    if (p.searchT) { p.searchT = 0; p.path = null; }
  }
  const groundGuard=p.kind==='militia' && (WORLD.kind==='compound' || p.tactical) && !p.elev;
  if (groundGuard && takeCover(p,T,range,dt)) return;
  if (T) {
    p.path = null; p.yaw = Math.atan2(T.x - p.x, T.z - p.z); p.aim = 1; p.walk = lerp(p.walk, 0, Math.min(1, dt * 8));
    if (p.cd <= 0) {
      const dark = !p.thermal && (darkAt(p.x, p.z) || (T.kind === 'agent' && !T.lit));
      const exposed = p.kind==='militia' && MS.alarm===2 && !dark && T.kind==='agent' &&
        Math.abs(T.x-ROADX)<9 && T.z>CZ1-24 && !(T.crouch>.55);
      npcFire(p,T.x,T.z,(dark ? .3 : 0)+(p.kind==='militia' && !exposed ? .05 : 0));
      if (p.role==='heavy' && p.kickT===time && T.kind==='agent' && !coverAt(T,p)) T.pinnedUntil=time+.85;
      if (groundGuard && p.kickT===time) orderFlank(p,T);
      // Earlier security details need time to recharge between beam shots.
      const recharge = p.weapon==='corprifle' && (MS.def?.id==='varga' || MS.def?.id==='halden');
      p.cd += (recharge ? 1.55 : exposed ? .8 : 1) / w.rof * Rr(.9,1.4);
      if (T.kind === 'agent' || T.fac === 'follower' || T.driver === 'player') setLastCombat(time);
    }
    return;
  }
  p.aim = Math.max(0, p.aim - dt * 2);
  // With the getaway cut off, defend HQ or the motor pool. Never chase the squad to the gate.
  if (p.kind === 'colonel') {
    p.refuge ??= p.x > 132 ? [145, 68] : [123, 72];
    if (Math.hypot(p.refuge[0] - p.x, p.refuge[1] - p.z) > 1) {
      if (!p.path?.length) p.path = findPath(p.x, p.z, p.refuge[0], p.refuge[1]);
      if (followPath(p, RUSK_RUN, dt)) { p.walk = 1.2; p.phase += dt * RUSK_RUN * 2.4; return; }
    }
  }
  const relentless = p.kind === 'colonel' || p.raider || p.boss || p === target;
  if (p.searchT) return searchAround(p, dt);
  if (!relentless && (p.elev || p.holdPost) && time - p.seenT > 6) return startSearch(p);
  if (p.elev || p.holdPost || p.kind === 'colonel' || (p.guard?.kind === 'colonel' && !p.guard.dead && p.guard.state !== 'flee')) {
    p.walk = 0;
    if (p.lastKnown) p.yaw += angDiff(p.yaw, Math.atan2(p.lastKnown[0] - p.x, p.lastKnown[1] - p.z)) * Math.min(1, dt * 3);
    return;
  }
  if (p.guard && !p.guard.dead && p.guard.state === 'flee' && !p.guard.inCar) {
    const g = p.guard; if (Math.hypot(g.x - p.x, g.z - p.z) > 2.5) { if (!p.path || !p.path.length || p.repath < time) { p.path = findPath(p.x, p.z, g.x, g.z); p.repath = time + 1; } }
    if (followPath(p, 4.2, dt)) { p.walk = 1.2; p.phase += dt * 4.2 * 2.4; } return;
  }
  if (!p.path || !p.path.length || p.repath < time) {
    const goal = p.raider || p.lastKnown;
    if (goal) p.path = findPath(p.x, p.z, goal[0], goal[1]);
    // The spot itself may be a roof or a wall: as near as the ground allows is there.
    const end = p.path?.[p.path.length - 1];
    if (!relentless && (!end || Math.hypot(end.x - p.x, end.z - p.z) < 1.5)) { p.lastKnown = [p.x, p.z]; return startSearch(p); }
    p.repath = time + Rr(1.5, 2.5);
  }
  if (!relentless && time - p.seenT > 45) return startSearch(p);
  const spd = p.pace || (p.role==='hunter' ? 4.6 : p.role==='heavy' ? 2.45 : p.kind === 'corp' ? 3.9 : 3.3);
  if (followPath(p, spd, dt)) { p.walk = 1; p.phase += dt * spd * 2.8; }
  else if (!relentless) startSearch(p);
  else { p.walk = lerp(p.walk, 0, Math.min(1, dt * 6)); p.yaw += dt * 0.8; }
}
/* A run-over is loud: everyone who can see the car knows it now, and it fools nobody again */
function blowCover(c) {
  c.hot = true; setLastLoud(time); addHeat(3); panic(c.x, c.z, 14);
  for (const o of people) if (!o.dead && !o.alerted && (o.fac === 'corp' || o.fac === 'law') && Math.hypot(o.x - c.x, o.z - c.z) < 20 && hasLOS(o, c)) alertNpc(o, c.x, c.z, 'car');
}
const isNamed = (p) => p === target || p === MS.vargaP || p === MS.courierOut;
/* Under 6 m/s it knocks down, faster it can kill, and a contract's named target always lives through it. The car pays too. */
function runOver(c, p, hx, hz) {
  if (p.hitT > time) return;
  const v = c.speed, src = c.occ[0], named = isNamed(p);
  p.hitT = time + (named ? 3 : 1);
  let dmg = v < 6 ? 8 : 30 + (v - 6) * 12;
  if (v < 6 || named) dmg = Math.max(0, Math.min(dmg, p.hp - 1));
  if (named) dmg = Math.min(dmg, p.maxHp * 0.25);
  sfx('hit_body', p.x, p.z, 1);
  for (let i = 0; i < 4; i++) spawnP(p.x, 0.6, p.z, hx * 6 + Rr(-2, 2), Rr(2, 4), hz * 6 + Rr(-2, 2), [0.5, 0.02, 0.04], 0.16, 0.5, 9);
  hurt(p, dmg, src);
  if (!p.dead && p.kind !== 'agent') {
    const s = (p.x - c.x) * hz - (p.z - c.z) * hx >= 0 ? 1 : -1, nx = p.x + s * hz * 1.6, nz = p.z - s * hx * 1.6;
    if (cellOk(nx, nz)) { p.x = nx; p.z = nz; }
    p.stun = Math.max(p.stun, named ? 0.5 : 1.2); p.knock = true; p.dodgeT = 0; p.path = null;
  }
  if (c.driver !== 'player' || group(p) === 'P') return;
  blowCover(c);
  c.speed *= 0.6;
  damageCar(c, 6 + v * 2, null, 'ram');
}
/* Someone who sees it coming jumps clear, if a wall doesn't stop them or nerve doesn't fail them. A civilian just bolts, maybe down the road. */
function stepAside(c, p, rx, rz, hx, hz, al) {
  if (p.kind === 'agent' || p.dodgeT > 0 || p.stun > 0 || p.dodgeCd > time) return;
  const named = isNamed(p);
  if (p.fac === 'civ' && !named) {
    if ((c.cruise >= 15 || c.hot || c === target) && p.state !== 'flee' && p.state !== 'entering') { const k = Rr(0, 1); p.state = 'flee'; p.fx = c.x + hx * al * k; p.fz = c.z + hz * al * k; p.t = Rr(3, 6); }
    return;
  }
  const own = (passes(c, p.fac) && c.speed < 11) || c.driver === 'script';   // their own truck at a sane speed: they just move out of its way
  if (!named && !own && (!p.alerted || p.fac === 'follower')) return;
  p.dodgeCd = time + 0.7;
  if (!named && !own && R() < 0.2) return;
  const s0 = rx * hz - rz * hx >= 0 ? 1 : -1;
  for (const s of [s0, -s0]) { const dx = s * hz, dz = -s * hx; if (cellOk(p.x + dx * 2, p.z + dz * 2)) { p.dodge = [dx, dz]; p.dodgeT = 0.45; return; } }
}
/* watched getting in by someone already hunting the squad, it fools nobody, whatever it is */
export function boardedInSight(c) { if (people.some((p) => !p.dead && p.alerted && 'CL'.includes(group(p)) && Math.hypot(p.x - c.x, p.z - c.z) < 20 && hasLOS(p, c))) c.hot = true; }
/* The gate stands open for people on foot. Its guards shut it in the face of a car that isn't theirs, and it stays shut while they live. */
function holdGate(gt) {
  if (gt.held) { if (gt.held.every((p) => p.dead)) { gt.held = null; gt.want = true; } else if (!(time - gt.askT < 0.3)) gt.want = false; return; }
  const cx = (gt.x0 + gt.x1) / 2;
  for (const c of cars) {
    if (c.driver !== 'player' || c.wreck || c.speed < 1 || passes(c, 'corp') || Math.hypot(c.x - cx, c.z - gt.z) > 30) continue;
    const seen = people.filter((p) => !p.dead && p.fac === 'corp' && !p.elev && Math.hypot(p.x - cx, p.z - gt.z) < 14 && hasLOS(p, c));
    if (!seen.length) continue;
    gt.held = seen; gt.want = false;
    for (const p of seen) if (!p.alerted) alertNpc(p, c.x, c.z, 'car');
    say('THE SOUTH GATE IS SHUTTING', 'bad'); return;
  }
}
/* Nothing shuts through a body. A car on the line, wrecked or parked, or an agent standing in it: the panel stops short, and backs off what it has reached.
   Guards know their own gate and jump clear as it reaches them. */
const onGateLine = (gt, p) => !p.dead && !p.inCar && !p.elev && Math.abs(p.z - gt.z) <= 1 && p.x >= gt.x0 - 0.2 && p.x < gt.x1 + 0.2;
function gateGoal(gt, goal) {
  if (goal >= gt.open) return goal;
  const edge = gt.x0 + gt.open * (gt.x1 - gt.x0) * 0.92;   // where present.ts draws the panel's leading edge
  let far = -1;
  for (const c of cars) {
    if (c.gone) continue;
    const h = CAR_HALF[c.model] || CAR_HALF.sedan, sn = Math.abs(Math.sin(c.yaw)), cs = Math.abs(Math.cos(c.yaw)), ex = cs * h[0] + sn * h[1];
    if (Math.abs(c.z - gt.z) < cs * h[1] + sn * h[0] + 0.1 && c.x + ex > gt.x0 && c.x - ex < gt.x1) far = Math.max(far, c.x + ex);
  }
  for (const p of people) {
    if (!onGateLine(gt, p)) continue;
    if (p.kind === 'agent') far = Math.max(far, p.x + 0.3);
    else if (p.x + 1 > edge && !(p.dodgeT > 0) && !(p.stun > 0)) { p.dodge = [0, p.z < gt.z ? -1 : 1]; p.dodgeT = 0.45; }
  }
  return far < 0 ? goal : far > edge ? 1 : gt.open;
}
/* A car bound through a gate asks for it in time to find it open, and any car stops short of a gate that isn't, however fast it came */
const CAR_NOSE = 3.4;
function atGates(c, hx, hz) {
  let brake = false;
  for (const gt of WORLD.gates) {
    const side = c.z - gt.z, bound = (c.tz - gt.z) * side < 0 || (c.route && c.route.some((q) => q.pt && (q.pt[1] - gt.z) * side < 0));
    if (bound && gt.lockT <= 0 && (c.driver !== 'player' || passes(c, 'corp')) && Math.hypot((gt.x0 + gt.x1) / 2 - c.x, side) < 8 + c.speed * 1.8) { gt.want = true; gt.askT = time; }
    if (gt.open >= 0.95 || Math.abs(hz) < 0.05) continue;
    const t = -side / hz, x = c.x + hx * t;
    if (t > CAR_NOSE - 0.5 && t < CAR_NOSE + 0.5 + c.speed * c.speed / 40 && x > gt.x0 - 1 && x < gt.x1 + 1) brake = true;
  }
  return brake;
}
// The pilot aims at the next waypoint. The lift pods redirect the vehicle's
// momentum over several ticks, so the nose leads the slide through a bend.
function glide(c, hx, hz, d, dt) {
  const prevX = c.glideX, prevZ = c.glideZ;
  c.glideX = hx;
  c.glideZ = hz;
  if (c.speed < 1 || prevX == null || d < 1.4) return;
  if (hx * prevX + hz * prevZ > .9999995) return;
  for (const gate of WORLD.gates) {
    if (Math.abs(c.z - gate.z) < 7 && c.x > gate.x0 - 1 && c.x < gate.x1 + 1) return;
  }

  // Long hulls carry a little more momentum. Reduce slip at crawling speed
  // and near the end of short segments so we don't orbit a waypoint.
  const tau = (c.model === 'truck' || c.model === 'limo' ? .26 : .21)
    * Math.min(1, c.speed / 8, (d - 1.4) / 4);
  const carry = Math.exp(-dt / tau);
  const x = lerp(hx, prevX, carry), z = lerp(hz, prevZ, carry);
  const magnitude = Math.hypot(x, z);
  if (magnitude < .001) { c.speed = 0; return; }
  const ux = x / magnitude, uz = z / magnitude;
  // The route already clears static obstacles. Fall back to its heading
  // if carrying on sideways would take us into a wall or a gate post.
  const [width, length] = CAR_HALF[c.model];
  const ahead = length + c.speed * dt;
  for (const side of [-width, width]) {
    if (!cellOk(c.x + ux * ahead + uz * side, c.z + uz * ahead - ux * side)) return;
  }
  c.glideX = ux;
  c.glideZ = uz;
  c.speed *= magnitude;
}
// Signed clearance along the four hull axes. A negative value means overlap.
// Check the actual pose, since a drifting car's nose can face across its lane.
function hullGap(c, x, z, yaw, o) {
  const [w,l] = CAR_HALF[c.model] || CAR_HALF.sedan;
  const [ow,ol] = CAR_HALF[o.model] || CAR_HALF.sedan;
  const dx = o.x-x, dz = o.z-z;
  const sn = Math.sin(yaw), cs = Math.cos(yaw);
  const os = Math.sin(o.yaw), oc = Math.cos(o.yaw);
  const along = Math.abs(cs*oc + sn*os), across = Math.abs(sn*oc - cs*os);
  return Math.max(
    Math.abs(dx*cs-dz*sn) - w - ow*along - ol*across,
    Math.abs(dx*sn+dz*cs) - l - ol*along - ow*across,
    Math.abs(dx*oc-dz*os) - ow - w*along - l*across,
    Math.abs(dx*os+dz*oc) - ol - l*along - w*across
  );
}

function parkedObstacle(c, x, z, yaw) {
  for (const o of cars) {
    if (o === c || o.gone || !(o.parked || o.wreck) || o.alt > 3) continue;
    if (Math.abs(o.x-x) > 8 || Math.abs(o.z-z) > 8) continue;
    const gap = hullGap(c,x,z,yaw,o);
    // Let a car escape an existing overlap, e.g. when a wreck spins.
    if (gap < 0 && gap < hullGap(c,c.x,c.z,c.yaw,o)) return o;
  }
  return null;
}

// How far a car is to the side of the lane it's driving in. A pass adds its shift to this.
const offLane = (c) => (c.x-c.tx)*c.lane.z - (c.z-c.tz)*c.lane.x;
const LANE_REACH = 8;
// Where two roads run into one, both front cars see the other ahead. The one nearer its corner goes first.
function goesFirst(c, o) {
  const a = Math.hypot(c.tx-c.x,c.tz-c.z), b = Math.hypot(o.tx-o.x,o.tz-o.z);
  return !o.parked && !o.idle && (a < b || a === b && c.id < o.id);
}

// A hovercraft can slide out of a queue without turning its nose. Use
// the lane axis throughout the pass, even if the last order was a turn.
function passStoppedCar(c, o) {
  const {x,z} = c.lane;
  const [w,l] = CAR_HALF[c.model], [ow,ol] = CAR_HALF[o.model] || CAR_HALF.sedan;
  const angle = o.yaw - Math.atan2(x,z), cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
  const clearance = Math.max(2.7, w + ow*cos + ol*sin + .45);
  const offset = (o.x-c.x)*z - (o.z-c.z)*x;
  const end = (c.tx-o.x)*x + (c.tz-o.z)*z - l - ol*cos - ow*sin;
  // Prefer the nearer side, breaking ties towards the road centre.
  const side = offset > .5 ? -1 : 1;
  for (const dir of [side,-side]) {
    const shift = offset + dir*clearance;
    const edge = shift + dir*w;
    // One pass after another must not carry it off onto the next street.
    if (Math.abs(offLane(c)+shift) > Math.max(LANE_REACH,Math.abs(offLane(c)))) continue;
    if (!cellOk(c.x+edge*z,c.z-edge*x) || !cellOk(o.x+dir*(clearance+w)*z,o.z-dir*(clearance+w)*x)) continue;
    // Leave room to slide out, particularly when there's oncoming traffic.
    const occupied = cars.some(other => {
      if (other === c || other === o || other.gone) return false;
      const rx = other.x-c.x, rz = other.z-c.z;
      const [width,length] = CAR_HALF[other.model] || CAR_HALF.sedan;
      const lateral = (rx*z-rz*x)*dir;
      return lateral > 0 && lateral < Math.abs(shift)+w+width && Math.abs(rx*x+rz*z) < l+length;
    });
    if (occupied) continue;
    c.pass = {end, shift};
    return;
  }
}
export function updateCar(c, dt) {
  if (c.flash > 0) c.flash -= dt;
  if (c.hackCd > 0) c.hackCd -= dt;
  if (c.armorOff > 0) c.armorOff -= dt;
  if (c.stall > 0) c.stall -= dt;
  if (c.wreck) {
    if (c.burn > 0) {
      c.burn -= dt;
      if (R() < dt * 30) spawnP(c.x + Rr(-0.8, 0.8), 1.2, c.z + Rr(-1, 1), Rr(-0.3, 0.3), Rr(1.5, 3), Rr(-0.3, 0.3), R() < 0.6 ? [2.6, 1.1, 0.25] : [0.1, 0.08, 0.12], Rr(0.3, 0.7), Rr(0.4, 1), -0.5, 0.5);
      if (R() < dt * 4) addDyn(c.x, 1.5, c.z, 9, [2, 0.9, 0.3], 0.3);
    } else if (c.smoke > 0) {
      c.smoke -= dt;
      if (R() < dt * 6 * (c.smoke / 45)) spawnP(c.x + Rr(-0.6, 0.6), 1.1, c.z + Rr(-0.8, 0.8), Rr(-0.2, 0.2), Rr(0.8, 1.6), Rr(-0.2, 0.2), [0.07, 0.065, 0.08], Rr(0.5, 0.9), Rr(1.6, 2.8), -0.15, 0.3);
    }
    return;
  }
  if (c.gone) return;
  c.sitT = c.speed < 1 ? (c.sitT || 0) + dt : 0;
  if (c.driver === 'player' && !c.hot && !c.side && c.sitT > 1.5) boardedInSight(c);   // passing traffic is one thing, a car sitting in front of them another. Braking for someone is not sitting. Their own truck is still theirs
  if (c.hot && !c.hotSaid && c.driver === 'player') { c.hotSaid = true; say('COVER BLOWN', 'bad'); }
  if (c.hackT > 0) { c.hackT -= dt; if (R() < dt * 20) spawnP(c.x, 1.2, c.z, Rr(-2, 2), Rr(1, 3), Rr(-2, 2), [0.6, 2.2, 1.9], 0.1, 0.3, 8); if (c.hackT <= 0) destroyCar(c, agents[0]); }
  if (c === target && MS.def.id === 'courier' && !MS.courierOut && !MS.caseDropped && !MS.transfer && (c.stall > 0 || (darkAt(c.x, c.z) && c.speed < 0.5) || c.hp < c.maxHp * 0.45)) {
    MS.stopT = (MS.stopT || 0) + dt;
    if (MS.stopT > 1.6) courierBail(c, 'COURIER ON FOOT');
  }
  if (c.driver==='police' && !c.parked && c.sitT>6 && !(c.stall>0)) policeArrive(c);
  if (c.driver === 'police' && !c.parked && !c.idle) { c.sirenT = (c.sirenT || 0) - dt; if (c.sirenT <= 0) { c.sirenT = 2.7; sfx('siren', c.x, c.z, 0.9); } }
  if (c.driver === 'player' && c.idle) advanceOrders(c);
  if (c.parked || c.idle) { c.speed = Math.max(0, c.speed - dt * 20); if (c.idle && c.route && c.route.length) pickNext(c); return; }
  const piloted = c.driver === 'player' && c.model !== 'vtol';
  let dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz);
  const carefulDrive = piloted && WORLD.kind === 'city' && c.cruise < 15;
  if (d < (piloted && !c.route?.length ? .35 : .8) || (c.pass && dx*c.lane.x + dz*c.lane.z < .8 && Math.abs(offLane(c)) < LANE_REACH)) {
    c.prev = c.node; c.node = c.next; pickNext(c);
    if (c.idle) { if (c.driver === 'police') policeArrive(c); return; }
    dx = c.tx - c.x; dz = c.tz - c.z; d = Math.hypot(dx, dz) || 1;
  }
  let hx = dx / d, hz = dz / d;
  // Slide alongside a stopped vehicle until the rear of our hull is clear.
  // Keep the original route so passing a blocked junction never sends us back.
  if (c.pass) {
    const {x,z} = c.lane;
    if (dx*x + dz*z < c.pass.end) c.pass = null;
    else { hx = x; hz = z; }
  }
  // Aim a few metres down the outgoing lane. Aiming at the far junction
  // would send a turning vehicle diagonally across oncoming traffic.
  if (c.lane && !c.pass && (piloted || c.driver === 'civ')) {
    const ahead = dx*c.lane.x + dz*c.lane.z;
    if (ahead > 6) {
      const ax = dx - c.lane.x*(ahead-6), az = dz - c.lane.z*(ahead-6);
      const len = Math.hypot(ax,az);
      hx = ax/len; hz = az/len;
    }
  }
  const heading = Math.atan2(hx, hz);
  let want = c.stall > 0 ? 0 : c.cruise;
  if (piloted) {
    glide(c, hx, hz, d, dt);
    hx = c.glideX; hz = c.glideZ;
    // Ease down on approach while keeping full braking available for hazards.
    if (!c.route?.length) want = Math.min(want, Math.sqrt(20 * Math.max(0, d - .25)));
  }
  if (c.driver !== 'player' && darkAt(c.x, c.z) && WORLD.kind === 'city') want = 0;
  if (c.driver !== 'player' && WORLD.nodes.some(n => n.redUntil > time && distance(c,n) < 13)) want = 0;
  if (atGates(c, hx, hz)) want = 0;
  const look = 3.4 + c.speed * 0.45;
  // Ordinary clicks follow traffic. Flooring it still lets the squad ram.
  const follow = c.driver === 'civ' || carefulDrive;
  let blocked = null;
  for (const o of cars) {
    if (o === c || o.gone) continue;
    const rx = o.x-c.x, rz = o.z-c.z;
    if (Math.abs(rx)>16 || Math.abs(rz)>16) continue;
    const al = rx*hx + rz*hz, lat = Math.abs(rx*hz - rz*hx);
    const fixed = o.parked || o.wreck;
    if ((follow || fixed) && al > 0) {
      // Brake for the back of the hull, even after a long stop. Project
      // the leading vehicle's length and width as it turns across our lane.
      const [width, length] = CAR_HALF[c.model] || CAR_HALF.sedan;
      const [ow, ol] = CAR_HALF[o.model] || CAR_HALF.sedan;
      const direction = Math.cos(o.yaw-heading);
      const along = Math.abs(direction), across = Math.abs(Math.sin(o.yaw-heading));
      if (lat < width + ow*along + ol*across + .15) {
        const gap = al - length - ol*along - ow*across;
        if ((carefulDrive || fixed) && gap <= 1.1 && o.speed < 1 && c.lane && (!blocked || al < blocked.al)) {
          blocked = {o,al};
        }
        // Two turning drivers may both be waiting for the other to go.
        // Allow a crossing to clear, but never override a queue in our lane.
        const waits = carefulDrive || direction >= .7 ? direction >= .95 || !goesFirst(c,o) : false;
        if (fixed || waits || c.ignoreT <= 0) {
          want = Math.min(want, Math.sqrt(24*Math.max(0, gap-1)));
        }
      }
    } else if (c.driver !== 'player' && c.ignoreT <= 0 && al > 0 && al < look && lat < 1.8) {
      want = Math.min(want, al < 3.2 ? 0 : c.cruise * .35);
    }
    if (c.driver !== 'player' || fixed) continue;
    const d2 = rx*rx + rz*rz;
    if (d2 < 2.6 * 2.6 && d2 > 0.01) {
      const dd = Math.sqrt(d2), push = (2.6 - dd) * 0.5;
      if (!o.wreck) { o.x += rx / dd * push; o.z += rz / dd * push; if (c.cruise >= 15) damageCar(o, 25 * dt * Math.min(1, c.speed / 6), c.occ[0], 'blast'); if (!c.hot && (o.driver === 'police' || o.occ.some((q) => q.fac === 'corp' || q.fac === 'law'))) blowCover(c); }
      c.speed *= Math.pow(0.4, dt);
    }
  }
  if (blocked && c.stopT > .55 && !c.pass?.shift && c.stall <= 0) passStoppedCar(c, blocked.o);
  if (c.pass && c.stall <= 0) {
    const step = clamp(c.pass.shift, -3*dt, 3*dt);
    const x = c.x + c.lane.z*step, z = c.z - c.lane.x*step;
    if (parkedObstacle(c,x,z,c.yaw)) c.pass = null;
    else { c.x = x; c.z = z; c.pass.shift -= step; }
    want = Math.min(want, 5.5);
  }
  for (const p of people) {
    if (p.dead || p.inCar || p.elev) continue;
    const rx = p.x - c.x, rz = p.z - c.z; if (Math.abs(rx) > 12 || Math.abs(rz) > 12) continue;
    const al = rx * hx + rz * hz, lat = Math.abs(rx * hz - rz * hx);
    if (c.driver === 'player' || c.driver === 'script' || (c === target && MS.spooked)) {   // a target in flight stops for nobody
      const careful = c.driver === 'player' && c.cruise < 15 && !p.alerted;   // only a car at full tilt doesn't stop for people, like traffic, and a nudge in passing is nothing
      if (careful && al > 0.3 && al < look && lat < (p.state === 'cross' ? 2.6 : 1.4)) want = c.ignoreT > 0 ? Math.min(want, 5.5) : 0;   // after a long wait it creeps past
      if (c.speed <= (careful ? 8 : 3)) continue;
      if (al > -0.5 && al < 2.6 && lat < 1.15 && (c.driver === 'player' || group(p) === 'P' || (c === target && group(p) !== 'C'))) { runOver(c, p, hx, hz); if (c.wreck) return; }
      else if (al > 0 && al < look && lat < 1.8) stepAside(c, p, rx, rz, hx, hz, al);
    }
    else if (al > 0.3 && al < look && lat < 1.4) want = 0;
  }
  c.speed = c.speed < want ? Math.min(want, c.speed + 6 * dt) : Math.max(want, c.speed - 20 * dt);
  const x = c.x + hx * c.speed * dt, z = c.z + hz * c.speed * dt;
  const yaw = c.yaw + angDiff(c.yaw, heading) * Math.min(1, dt * (piloted ? 11 : 7));
  if (parkedObstacle(c,x,z,yaw)) {
    // No room to turn beside a parked car. Slide clear first, nose where it is.
    if (parkedObstacle(c,x,z,c.yaw)) c.speed = want = 0;
    else { c.x = x; c.z = z; }
  } else {
    c.x = x; c.z = z; c.yaw = yaw;
  }
  if (c.speed < 0.3 && want === 0) c.stopT += dt; else c.stopT = 0;
  if (c.stopT > 2.5) { c.ignoreT = 1.4; c.stopT = 0; }
  if (c.ignoreT > 0) c.ignoreT -= dt;
}
/* the courier leaves the van with the case and runs for the tower door; shared by a stopped van and one that reached the tower */
function courierBail(c, msg) {
  MS.manifest = 0;
  if (MS.courierOut) return;
  const sp = nearestOpen(c.x + Math.cos(c.yaw) * 1.8, c.z - Math.sin(c.yaw) * 1.8, 4) || [c.x, c.z];
  MS.courierOut = mkPerson({ kind: 'courier', fac: 'corp', state: 'run', alerted: true, x: sp[0], z: sp[1], hp: 80, maxHp: 80, weapon: 'pistol', mag: 13, armed: 1, color: [0.12, 0.12, 0.14], skin: Rpick(SKINS), rim: [1, 0.3, 0.55], coat: 1, speed: 3.9, wait: 1.6 });
  c.driver = 'none'; c.parked = true; c.route = null; c.speed = 0; c.onArrive = null;
  say(msg, 'bad'); sfx('door', c.x, c.z, 0.8);
}
export function policeArrive(c) {
  c.parked = true; c.speed = 0;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1, x = c.x + Math.cos(c.yaw) * 1.6 * side, z = c.z - Math.sin(c.yaw) * 1.6 * side;
    const sp = nearestOpen(x, z, 3) || [c.x, c.z];
    mkPerson({ kind: 'cop', fac: 'law', state: 'hunt', alerted: true, x: sp[0], z: sp[1], speed: 1.4, hp: 70, maxHp: 70, color: [0.06, 0.09, 0.22], rim: [0.2, 0.45, 1], coat: 1, armed: 1, weapon: R() < 0.4 ? 'shotgun' : 'pistol', mag: 12, yaw: c.yaw });
  }
  sfx('door', c.x, c.z, 0.7);
}
export function squadCenter(): [number, number] {
  let x = 0, z = 0, n = 0;
  for (const a of agents) { if (a.dead) continue; x += a.inCar ? a.inCar.x : a.x; z += a.inCar ? a.inCar.z : a.z; n++; }
  return n ? [x / n, z / n] : [camT.x, camT.z];
}
/* Where the squad is, for whoever is sent after it: the agent nearest the middle, as the middle of a split squad can be inside a building */
function squadSpot(): [number, number] {
  const [x, z] = squadCenter(), live = agents.filter((a) => !a.dead).map((a) => a.inCar || a);
  if (!live.length) return [x, z];
  const a = live.reduce((p, q) => Math.hypot(q.x - x, q.z - z) < Math.hypot(p.x - x, p.z - z) ? q : p);
  return [a.x, a.z];
}
export function dispatchPolice(at?) {
  if (!RN || !RN.exits.length) return;
  const sc = at || squadCenter();
  const far = RN.exits.filter((i) => Math.hypot(RN.nodes[i].x - sc[0], RN.nodes[i].z - sc[1]) > 55);
  // A blocked approach must not stack new patrols inside stopped hovercars.
  const available=(far.length ? far : RN.exits).filter(i=>{
    const spawn=RN.nodes[i];
    return !cars.some(c=>!c.gone && distance(spawn,c)<6);
  });
  if (!available.length) return;
  const from = Rpick(available), to = nearestNode(sc[0], sc[1]);
  const c = mkCar('police', from, { driver: 'police', roam: false, cruise: 13, hp: 160, maxHp: 160, color: [0.85, 0.87, 0.9], glow: [0.3, 0.5, 1] });
  c.route = roadRoute(from, to); pickNext(c);
  say('HBPD DISPATCH // 2 OFFICERS INBOUND', 'warn');
}
export function spawnCorp(n) {
  if (MS.depotDisabled || MS.depot?.wreck || MS.depot?.driver==='player') n=Math.ceil(n/2);
  const [cx, cz] = WORLD.corpC;
  for (let i = 0; i < n; i++) {
    const sp = nearestOpen(cx + Rr(-3, 3), cz + 9, 4) || [cx, cz + 9];
    mkPerson({ kind: 'corp', fac: 'corp', state: 'hunt', alerted: true, x: sp[0], z: sp[1], hp: MS.def?.id==='varga'?140:180, maxHp: MS.def?.id==='varga'?140:180, color: [0.55, 0.55, 0.6], skin: [0.2, 0.2, 0.22], rim: [1, 0.3, 0.55], coat: 2, armed: 1, weapon: 'corprifle', mag: 99, scale: 1.08 });
  }
  say('MERIDIAN SECURITY DEPLOYED // ' + n + ' OPERATIVES', 'bad');
  sfx('alarm', null, null, 0.5);
}
export function spookVarga() {
  if (MS.spooked || !target || !target.model || target.wreck || WORLD.kind !== 'city') return;
  if (MS.vargaP && !MS.vargaP.inCar && !MS.vargaP.dead) { if (!MS.vpanic) { MS.vpanic = true; say('VARGA IS SPOOKED // RUNNING BACK TO THE LIMO', 'bad'); } return; }
  if (MS.def.id === 'courier') {
    if (MS.caseDropped || MS.courierOut || target.driver !== 'target') return;
    MS.manifest = 0; MS.spooked = true; target.cruise = 12; target.roam = false;
    const [cx, cz] = WORLD.corpC; driveTo(target, cx, cz + 11);
    target.onArrive = (c) => { if (!c.wreck && !MS.courierOut) courierBail(c, 'THE VAN PULLED UP AT THE TOWER // STOP THE COURIER BEFORE THE DOOR'); };
    say('COURIER SPOOKED // RACING FOR THE MERIDIAN TOWER', 'bad'); return;
  }
  MS.spooked = true;
  const sc = squadCenter(); let best = RN.exits[0], bd = -1;
  for (const i of RN.exits) { const n = RN.nodes[i], d = Math.hypot(n.x - sc[0], n.z - sc[1]); if (d > bd) { bd = d; best = i; } }
  const en = RN.nodes[best], inner = RN.nodes[en.adj[0]], ol = Math.hypot(en.x - inner.x, en.z - inner.z) || 1, out = [en.x + (en.x - inner.x) / ol * 40, en.z + (en.z - inner.z) / ol * 40];
  let from = target.node, r = roadRoute(from, best); if (!r.length && from !== best) { from = nearestNode(target.x, target.z); r = roadRoute(from, best); }
  target.roam = false; target.cruise = 11.5; target.route = [from, ...r, { pt: out }];
  target.onArrive = (c) => { if (!c.wreck) { c.gone = true; setObj('kill', 'fail'); say('VARGA LEFT THE SECTOR', 'bad'); } };
  pickNext(target);
  say('VARGA IS SPOOKED // RUNNING FOR THE SECTOR EDGE', 'bad');
}
export function raiseAlarm() {
  if (MS.alarm >= 2) return;
  MS.alarm = 2; sfx('alarm', null, null, 0.8);
  for (const p of people) if (!p.dead && p.fac === 'corp' && !p.alerted) alertNpc(p, ...squadSpot(), 'alarm');
  colonelFlee();
  if (!MS.reinfSent) MS.reinfT = 50;
}
function sendReinforcements() {
  MS.reinfSent = true; MS.reinfT = -1;
  const t = mkCarAt('truck', ROADX - 2.5, -30, 0, { color: [0.22, 0.25, 0.14], glow: [1, 0.6, 0.2], hp: 260, maxHp: 260, driver: 'script', parked: false, cruise: 11 });
  t.route = [{ pt: [ROADX - 2.5, 44] }, { pt: [ROADX - 2.5, 55] }, { pt: [131, 55] }, { pt: [131, 84] }, { pt: [ROADX - 3, 84] }];   // round HQ, not through it
  t.onArrive = (c) => {
    c.parked = true;
    for (let i = 0; i < 4; i++) { const sp = nearestOpen(c.x + (i % 2 ? 2 : -2), c.z - 3 + i, 3) || [c.x, c.z]; militia(sp[0], sp[1], i === 0 ? 'uzi' : i === 1 ? 'shotgun' : 'pistol', { state: 'hunt', alerted: true }); }
    say('MILITIA REINFORCEMENTS HAVE ARRIVED', 'bad'); sfx('door', c.x, c.z, 0.8);
  };
  pickNext(t); say('MILITIA TRUCK ON THE NORTH ROAD', 'bad');
}
function dockTransfer() {
  const c = target;
  if (MS.spooked && !MS.response && !MS.caseDropped) {
    MS.response = true;
    spawnCorp(3);
  }
  if (MS.courierOut || MS.caseDropped || c.wreck || MS.spooked) return;
  if (MS.transfer) {
    if (time - MS.transfer >= 6) {
      MS.delivered = true; MS.manifest = 0;
      dropCase(180, 104);
      say('CRANE 02 // CASE AT THE WEST LEG', '');
    }
  } else if (MS.manifest && MS.manifest <= time) {
    MS.manifest = 0;
    say('MISSED THE VAN', 'warn');
  } else if (MS.manifest && !c.stall && Math.abs(c.x - LOADING_BAY.x) < LOADING_BAY.halfWidth &&
    Math.abs(c.z - LOADING_BAY.z) < LOADING_BAY.halfDepth) {
    MS.transfer = time;
    c.parked = true; c.driver = 'none'; c.speed = 0; c.route = null;
    say('CRANE 02 // TRANSFERRING CASE', '');
  }
}
function updateCameras(dt) {
  for (const c of WORLD.cams) {
    c.spot=0;
    if (c.dead || MS.powerLost || darkAt(c.x,c.z)) { c.watch=0; continue; }
    if (c.off>0) { c.off-=dt; continue; }
    c.yaw=c.base+Math.sin(time*.45+c.ph)*(c.sweep ?? .75);
    const scout=c.hijackedUntil>time;
    const radius=scout ? 24 : 15;
    for (const p of scout ? people : agents) {
      if (p.dead || p.inCar || (scout ? p.fac!=='corp' && p.fac!=='law' : !c.restricted && !p.armed)) continue;
      if (distance(p,c)>radius || Math.abs(angDiff(c.yaw,Math.atan2(p.x-c.x,p.z-c.z)))>.5 || !hasLOS(c,p)) continue;
      if (scout) { p.tagUntil=time+3; p.tagCamera=c; }
      else { c.spot=1; break; }
    }
    if (!c.spot) { c.watch=0; continue; }
    if (WORLD.kind==='compound') {
      c.watch=(c.watch || 0)+dt;
      if (c.watch>1.25) {
        const sentry=people.find(p=>p.kind==='militia' && !p.dead && !p.alerted && distance(c,p)<16);
        if (sentry) alertNpc(sentry,c.x,c.z,'light');
        c.watch=0;
      }
    } else if (LEVEL.police!==false) {
      addHeat(3.5*dt);
      if (time-spotLogT>8) { setSpotLogT(time); say('CCTV // ARMED SQUAD ON CAMERA','warn'); }
    }
  }
}

export function updateDirector(dt) {
  updateCameras(dt);
  if (MS.def?.id === 'courier') dockTransfer();
  for (const b of blackouts) b.t -= dt;
  setBlackouts(blackouts.filter((b) => b.t > 0));
  for (const L of WORLD.lights) if (L.off > 0) L.off -= dt;
  for (const n of WORLD.nodes) if (n.cd > 0) n.cd -= dt;
  for (const it of pickups) { it.spin += dt; if (it.cool > 0) it.cool -= dt; }
  MS.litT = (MS.litT || 0) - dt;
  if (MS.litT <= 0) { MS.litT = 0.25; for (const a of agents) if (!a.dead) a.lit = litAt(a.x, a.z); }
  if (MS.def && SCRIPTS[MS.def.id]) SCRIPTS[MS.def.id].update(dt);
  if (WORLD.kind === 'city') {
    const pol = LEVEL.police !== false;
    if (time - lastLoud > 10) setHeat(Math.max(0, heat - (time - (MS.contact?.t ?? -99) > 10 ? 1.1 : .45) * dt));   // out of sight it cools fast
    const tier = heat < 20 ? 0 : heat < 50 ? 1 : heat < 85 ? 2 : 3;
    if (tier >= 1 && pol) {
      setDispatchT(dispatchT - (dt));
      if (dispatchT <= 0) {
        const inbound=cars.filter(c=>c.driver==='police' && !c.gone && !c.wreck && !c.parked).length;
        const cops=people.filter(p=>!p.dead && p.kind==='cop' && p.fac==='law').length + 2*inbound;
        if (cops < 3 + tier * 2 + heatTier()) dispatchPolice();
        setDispatchT(tier===1 ? 24 : tier===2 ? 17 : 12);
      }
    }
    const raised = tier > (MS.heatTier || 0); MS.heatTier = tier;
    if (raised && tier >= 2 && pol) { for (const p of people) if (p.kind === 'cop' && !p.dead && !p.alerted && p.fac === 'law') { p.alerted = true; p.armed = 1; p.state = 'hunt'; } }
    if (tier >= 2 && pol) spookVarga();
    if (tier >= 2 && pol && corpWaves < 1) { setCorpWaves(1); spawnCorp(3); }
    if (tier >= 3 && pol && corpWaves < 2) { setCorpWaves(2); spawnCorp(4); }
  } else {
    if (MS.radioJam > 0) MS.radioJam -= dt;
    const anyAlert = people.some((p) => !p.dead && p.fac === 'corp' && p.alerted);
    if (anyAlert && MS.alarm < 2) {
      if (MS.alertSince < 0) MS.alertSince = time;
      if (time - MS.alertSince > 2.2 && MS.radioJam <= 0) raiseAlarm();
      MS.alarm = Math.max(MS.alarm, 1);
    } else if (!anyAlert && MS.alarm === 1) { MS.alarm = 0; MS.alertSince = -1; }
    if (MS.reinfT > 0) { MS.reinfT -= dt; if (MS.reinfT <= 0) { if (MS.radioJam > 0) { MS.reinfT = 8; } else sendReinforcements(); } }
    for (const gt of WORLD.gates) {
      if (gt.lockT > 0) gt.lockT -= dt;
      if (gt.name === 'S') holdGate(gt);
      const goal = gateGoal(gt, gt.lockT > 0 ? gt.lockState : gt.want ? 1 : 0);
      const prev = gt.open; gt.open += clamp(goal - gt.open, -dt * 0.6, dt * 0.6);
      if ((prev > 0.5) !== (gt.open > 0.5)) {
        setGateCells(gt);
        if (gt.open <= 0.5) for (const p of people) if (onGateLine(gt, p)) { const s = p.z < gt.z ? -1 : 1; p.z = gt.z + (cellOk(p.x, gt.z + s * 1.1) ? s : -s) * 1.1; p.path = null; }   // whoever failed to jump is on one side or the other, never inside it
      }
      if (gt.name === 'N' && gt.lockT <= 0 && !(time - gt.askT < 0.3) && !cars.some((c) => !c.wreck && !c.gone && Math.abs(c.x - ROADX) < 8 && Math.abs(c.z - gt.z) < 14 && !c.parked)) gt.want = false;
    }
    for (const t of WORLD.towers) {
      if (t.off > 0) t.off -= dt;
      t.spotOn = t.off <= 0 && !darkAt(t.x, t.z);
      if (!t.spotOn) continue;
      const a = t.base + Math.sin(time * 0.33 + t.sweep) * 0.75, r = 15 + 7 * Math.sin(time * 0.21 + t.sweep * 2);
      t.spot[0] = t.x + Math.sin(a) * r; t.spot[1] = t.z + Math.cos(a) * r;
      for (const ag of agents) {
        if (ag.dead || ag.inCar) continue;
        if (Math.hypot(ag.x - t.spot[0], ag.z - t.spot[1]) < 3.4) {
          let near = null, nd = 1e9;
          for (const p of people) { if (p.dead || p.fac !== 'corp' || p.alerted) continue; const d = Math.hypot(p.x - ag.x, p.z - ag.z); if (d < nd) { nd = d; near = p; } }
          if (near) alertNpc(near, ag.x, ag.z, 'light');
        }
      }
    }
  }
  if (MS.def && MS.def.id === 'varga') updateVarga(dt);
  updateHacking(dt);
}
export function updateTurret(t, dt) {
  if (t.dead) return; if (t.flash > 0) t.flash -= dt;
  if (t.friendly > 0) t.friendly -= dt;
  if(t.disabledUntil>time) return;
  t.cd = Math.max(-dt, t.cd - dt);
  let best = null, bd = WEAPONS.turret.range;
  for (const p of people) {
    if (p.dead || p.inCar) continue;
    const g = group(p); const ok = t.friendly > 0 ? (g === 'C' || (g === 'L' && p.alerted)) : g === 'P';
    if (!ok) continue; const d = Math.hypot(p.x - t.x, p.z - t.z); if (d < bd && hasLOS(t, p)) { bd = d; best = p; }
  }
  if (best) {
    t.yaw += angDiff(t.yaw, Math.atan2(best.x - t.x, best.z - t.z)) * Math.min(1, dt * 6);
    if (MS.def?.id==='varga' && t.friendly<=0 && t.tracking!==best) {
      t.tracking=best;
      t.cd=Math.max(t.cd,.7);
    }
    if (t.cd <= 0 && Math.abs(angDiff(t.yaw, Math.atan2(best.x - t.x, best.z - t.z))) < 0.2) {
      const sh = { x: t.x, z: t.z, y: 0.2, fac: t.friendly > 0 ? 'player' : 'corp', scale: 1, kind: 'turret' };
      fire(sh, 'turret', best.x, best.z); t.cd += 1 / WEAPONS.turret.rof;
      if (best.fac === 'player' || best.fac === 'follower') setLastCombat(time);
    }
  } else { t.tracking=null; t.yaw += dt * 0.4; }
}
function empBlast(r) {
  const within = p => distance(p,r)<=WEAPONS.emp.radius;
  const insulated=resDone('insulation');
  for(const t of turrets) if(within(t)) t.disabledUntil=time+12;
  for(const c of WORLD.cams) if(within(c)) c.off=Math.max(c.off,12);
  for(const c of cars) if(within(c) && !(insulated && c.driver==='player')) c.stall=Math.max(c.stall,12);
  if(!insulated) for(const a of agents) if(within(a)) a.cell=0;
  addDyn(r.x,1,r.z,12,[.4,1.8,3],.38);
  for(let i=0;i<36;i++) {
    const angle=i*TAU/36;
    spawnP(r.x,.8,r.z,Math.cos(angle)*16,0,Math.sin(angle)*16,[.3,1,1.5],.15,.5,0);
  }
  sfx('hack',r.x,r.z,.9,.6);
}
export function updateRockets(dt) {
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    const nx = r.x + r.vx * dt, nz = r.z + r.vz * dt;
    r.life -= dt;
    spawnP(r.x, r.y, r.z, Rr(-0.4, 0.4), Rr(0, 0.6), Rr(-0.4, 0.4), [0.25, 0.2, 0.25], Rr(0.3, 0.6), Rr(0.5, 1), -0.3, 0.6);
    spawnP(r.x, r.y, r.z, 0, 0, 0, [3.5, 2, 0.8], 0.3, 0.06);
    const b = LEVEL.bounds;
    let hit = r.life <= 0 || (nx >= b[0] && nz >= b[1] && nx < b[2] && nz < b[3] && opq[Math.floor(nz) * GW + Math.floor(nx)]);
    if (!hit) for (const p of people) { if (p.dead || p.inCar || p === r.owner || group(p) === group(r.owner)) continue; if (Math.hypot(p.x - nx, p.z - nz) < 0.6) { hit = true; break; } }
    if (!hit) for (const c of cars) { if (c.wreck || c.gone) continue; if (Math.hypot(c.x - nx, c.z - nz) < 1.8) { hit = true; break; } }
    r.x = nx; r.z = nz;
    if (hit) { if(r.emp) empBlast(r); else explode(r.x, r.z, WEAPONS.launcher.radius, WEAPONS.launcher.dmg, r.owner, false); rockets.splice(i, 1); }
  }
}
export function updateParticles(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt;
    if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    p.vy -= p.grav * dt; const dr = Math.max(0, 1 - p.drag * dt); p.vx *= dr; p.vy *= dr; p.vz *= dr;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.3; }
  }
  for (let i = tracers.length - 1; i >= 0; i--) { tracers[i].life -= dt; if (tracers[i].life <= 0) tracers.splice(i, 1); }
  for (let i = dyn.length - 1; i >= 0; i--) { dyn[i].life -= dt; if (dyn[i].life <= 0) dyn.splice(i, 1); }
  for (const [x, z, y, big] of WORLD.vents) if (R() < dt * (big ? 6 : 2.2)) spawnP(x + Rr(-0.4, 0.4), y || 0.3, z + Rr(-0.4, 0.4), Rr(-0.2, 0.2) + (big ? 0.8 : 0), Rr(0.8, 1.6) * (big ? 1.6 : 1), Rr(-0.2, 0.2), big ? [0.09, 0.08, 0.1] : [0.07, 0.06, 0.09], Rr(0.8, 1.5) * (big ? 2.4 : 1), Rr(2, 3.5) * (big ? 2 : 1), -0.05, 0.3);
}
export function updateAmbient(dt) {
  const b = LEVEL.bounds;
  for (const f of flyers) { const lo = (f.ax ? b[0] : b[1]) - 70, hi = (f.ax ? b[2] : b[3]) + 70; f.pos += f.speed * dt; if (f.pos > hi) f.pos = lo; if (f.pos < lo) f.pos = hi; }
  if (WORLD.rail) { if (train.wait > 0) train.wait -= dt; else { train.z += train.speed * dt; if (train.z > b[3] + 90) { train.z = -90; train.wait = Rr(4, 10); } } }
}

/* ================================================================ hacking */
export function hackables() {
  const list = WORLD.nodes.filter(n=>!n.dead && !n.ref?.dead);
  for (const c of cars) {
    if (c.wreck || c.gone || c.driver === 'player' || c === MS.van || c === MS.depot) continue;
    if (c === target && (MS.caseDropped || MS.courierOut || MS.transfer)) continue;
    if (c.model === 'vtol') { if (!(c.alt > 3)) list.push({ type: 'vtol', level: 'mil', x: c.x, y: 3, z: c.z, ref: c, cd: c.hackCd || 0, patched: c.patched || 0, label: 'MERIDIAN VTOL' }); continue; }
    if (WORLD.kind === 'city' && c.driver === 'civ' && Math.hypot(c.x - camT.x, c.z - camT.z) > 80) continue;
    const cour = c === target && MS.def && MS.def.id === 'courier';
    const lv = cour ? 'sec' : c === target || c.model === 'jeep' || c.model === 'truck' ? 'mil' : 'sec';
    list.push({ type: cour ? 'stall' : c === target ? 'limo' : c.model === 'police' ? 'police' : c.model === 'jeep' || c.model === 'truck' ? 'stall' : 'car', level: lv, x: c.x, y: 1.4, z: c.z, ref: c, cd: c.hackCd || 0, patched: c.patched || 0,
      label: cour ? 'COURIER VAN' : c === target ? 'VARGA LIMO' : c.model === 'police' ? 'HBPD UNIT ' + (c.id * 37 % 900 + 100) : c.model === 'jeep' ? 'COLONEL JEEP' : c.model === 'truck' ? 'MILITIA TRUCK' : 'VEHICLE ' + (c.id * 37 % 900 + 100) });
  }
  return list;
}
export function dropLink(u) {
  if (u.agent) { u.agent.link = null; u.agent.linkT = 0; }
  if (hackJob && hackJob.u === u) setHackJob(null);
  u.agent = null;
  if (MS.wireSource === u) MS.wireSource = null;
}
// Preview and dispatch must agree when several agents carry decks.
export function uplinkAgent(u) {
  let cand = selAlive().filter((a) => deckOf(a) && !a.inCar);
  if (!cand.length) cand = agents.filter((a) => !a.dead && !a.inCar && deckOf(a));
  cand.sort((a, b) => Number(!!a.link) - Number(!!b.link) || Math.hypot(a.x - u.x, a.z - u.z) - Math.hypot(b.x - u.x, b.z - u.z));
  return cand[0];
}
export function orderJack(u) {
  if (u.agent && !u.agent.dead) { MS.wireSource = u; say(u.label + ' ALREADY CONNECTED', ''); return; }
  if (agents.some(a => !a.dead && a.jackTo === u)) return;
  const a = uplinkAgent(u);
  if (!a) { say('NEED AN AGENT WITH A DECK ON FOOT', 'warn'); return; }
  if (a.link) dropLink(a.link);
  MS.wireSource = u; a.orders = []; a.pickTarget = null; a.jackTo = u; a.linkT = 0; a.path = findPath(a.x, a.z, u.x, u.z); a.ftarget = null; a.fpoint = null;
  say(a.name + ' MOVING TO ' + u.label, ''); sfx('ack', null, null, 1);
}
export function startHack(n, program: Program = 'run', source = null) {
  if (state !== 'play' || !n) return;
  if (hackJob) { say('DECK BUSY', 'warn'); return; }
  const plan = inspectHack(n, program, source);
  if (plan.error) { say(n.label + ' // ' + plan.error, 'warn'); return; }
  setHackJob({ ...plan, t: 0 });
  sfx('hack', null, null, 0.6);
}

function alertSecurity(u) {
  if (WORLD.kind === 'city' && LEVEL.police !== false) {
    addHeat(12);
    dispatchPolice([u.x, u.z]);
  } else {
    for (const p of people) if (!p.dead && p.fac === 'corp' && distance(p, u) < 45) alertNpc(p, u.x, u.z, 'uplink');
  }
  say('SECURITY ALERTED // ' + u.label, 'bad');
}
function updateHacking(dt) {
  for (const u of WORLD.uplinks) {
    if (u.agent && (u.agent.dead || u.agent.link !== u)) dropLink(u);
  }
  if (!hackJob) return;
  const j = hackJob, v = j.n.ref;
  if (j.n.dead || (j.n.type === 'fleet' && jeepUnavailable()) || j.a.dead || j.a.link !== j.u || j.path.slice(1).some(n => !wired(n) || n.ref?.dead) ||
      v?.dead || v?.wreck || v?.gone || v?.driver === 'player' || v?.alt > 3 ||
      (j.n.type === 'crane' || v === target && MS.def.id === 'courier') &&
        (MS.caseDropped || MS.courierOut || MS.transfer || j.n.type === 'crane' && MS.spooked)) {
    setHackJob(null); say('SIGNAL LOST // UPLOAD CANCELLED', 'warn'); return;
  }
  j.t = Math.min(j.dur, j.t + dt);
  if (j.t >= j.dur) {
    setHackJob(null);
    applyHack(j);
    if (j.detection === 'silent') j.a.gearUsed = true;
    if (j.detection === 'alert') alertSecurity(j.u);
  }
}
function applyHack({n, a, cost, program, relaySeconds}) {
  if (n.type==='cam' && program==='signal' && !lure(n)) {
    say('NO GUARD IN REACH','warn');
    return;
  }
  MS.wireNode = null;
  const at=n.ref?.wreck!==undefined ? n.ref : n;
  addDyn(at.x,n.y || 1.4,at.z,6,[.08,1.8,1.25],.55);
  MS.hackPulse={at,start:time};
  a.charges -= cost; stats.hacks++; a.hacks=(a.hacks||0)+1;
  if (relaySeconds) n.relayUntil = time + relaySeconds;
  if (program === 'splice') {
    sfx('zap', null, null, .65, 1.4);
    say(n.label + ' // RANGE EXTENDED 60S', '');
    return;
  }
  if (n.ref && n.ref.wreck !== undefined) { n.ref.patched = (n.ref.patched || 0) + 1; } else n.patched = (n.patched || 0) + 1;
  sfx('zap', null, null, 0.7);
  const setCd = (t) => { if (n.ref && n.ref.wreck !== undefined) n.ref.hackCd = t; else n.cd = t; };
  if (program === 'signal') {
    if (n.type==='cam') { n.lureUntil=time+6; return; }
    n.redUntil = time + 12; setCd(15);
    say(n.label + ' // TRAFFIC HELD 12S', ''); return;
  }
  if (n.type === 'crane') {
    MS.manifestStart = time; MS.manifest = time + MANIFEST_TTL; setCd(MANIFEST_TTL);
    say('CRANE 02 READY', ''); return;
  }
  if (n.type === 'fleet') { lockJeep(); return; }
  if (n.onHack) { n.onHack(n, a); setCd(n.cd0 || 120); return; }
  switch (n.type) {
    case 'grid': blackouts.push({ x: n.x, z: n.z, r: GRID_RADIUS, t: 25 }); for (const L of WORLD.lights) if (!L.dead && L.kind !== 'pad' && Math.hypot(L.x - n.x, L.z - n.z) < GRID_RADIUS) L.off = 25; say(n.label + ' // BLACKOUT 25S, TRAFFIC STOPPED', ''); setCd(30); break;
    case 'board': { const b = n.ref; addDyn(b.x, b.y, b.z, 24, [5, 5, 5], 0.6); for (const p of people) { if (p.dead || p.fac === 'follower' || p.kind === 'agent') continue; if (Math.hypot(p.x - b.x, p.z - b.z) < 18) { p.stun = p.kind === 'corp' ? 3 : 6; p.yaw = Math.atan2(b.x - p.x, b.z - p.z); } } say(n.label + ' // STROBE FLASH, CROWD STUNNED', ''); setCd(20); break; }
    case 'cam': n.ref.hijackedUntil=time+45; n.ref.spot=0; setCd(45); break;
    case 'turret': n.ref.friendly = 30; say(n.label + ' // IFF REWRITTEN 30S', ''); setCd(35); break;
    case 'limo': n.ref.armorOff = 20; n.ref.stall = 8; spookVarga(); say('LIMO ARMOUR CRASHED 20S // ENGINE DOWN 8S', 'warn'); setCd(40); break;
    case 'car': n.ref.hackT = 1.4; n.ref.stall = 5; say('VEHICLE CORE OVERLOADED', ''); addHeat(4); setCd(99); break;
    case 'police': case 'stall': n.ref.stall = 25; say(n.label + ' // ENGINE KILLED 25S', ''); setCd(30); break;
    case 'gate': { const g = n.ref; const shut = g.lockT > 0 ? g.lockState === 0 : g.open < 0.5; g.lockState = shut ? 1 : 0; g.lockT = 45; say(n.label + (g.lockState ? ' // FORCED OPEN 45S' : ' // LOCKED SHUT 45S'), ''); break; }
    case 'search': n.ref.off = 40; say(n.label + ' // OFF 40S', ''); setCd(40); break;
    case 'gen': blackouts.push({ x: (CX0 + CX1) / 2, z: (CZ0 + CZ1) / 2, r: 80, t: 35 }); for (const L of WORLD.lights) if (!L.dead) L.off = 35; for (const t of WORLD.towers) if (!t.dead) t.off = 35; say('GENERATOR TRIPPED // COMPOUND DARK 35S', ''); setCd(40); break;
    case 'vtol': n.ref.stall = 25; say('VTOL FLIGHT SYSTEMS REBOOTING // GROUNDED 25S', ''); setCd(40); break;
    case 'radio': MS.radioJam = 45; say('RADIO JAMMED 45S', ''); setCd(45); break;
  }
}
