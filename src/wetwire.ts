// Fixed devices can be spliced into the active circuit. Routes are recalculated
// from the carrier, so losing a relay also severs everything downstream.
import { WORLD } from './world_head';
import { GEAR, resDone } from './campaign';
import { MS, agents, hackJob, lanePoint, people, selected, target, time } from './setup';

export const HLEVEL = {
  civil: { dur: 1.2, trace: 9, cost: 1 },
  sec: { dur: 2.6, trace: 17, cost: 1 },
  mil: { dur: 4.5, trace: 18, cost: 2 },
};
export const RELAY_RANGE = 42;
export const TRACE = { lock:50, alert:75, burn:100 } as const;
export const RELAY_TTL = 60;
export const GRID_RADIUS = 26;
export const MANIFEST_TTL = 30;
export const deckOf = (a) => a && GEAR[a.gear]?.charges ? GEAR[a.gear] : null;
export const mobile = (n) => n?.ref?.wreck !== undefined;
export const device = (n) => mobile(n) ? n.ref : n;
export const online = (u) => !!u?.agent && !u.agent.dead && u.agent.link === u;
export const wired = (n) => n?.relayUntil > time && !n.dead && !n.ref?.dead;
export const distance = (a,b) => Math.hypot(a.x - b.x, a.z - b.z);
export type Program = 'run' | 'splice' | 'signal';

export function deckAgent() {
  const live = agents.filter(a => !a.dead && deckOf(a));
  return hackJob?.a || live.find(a => MS.wireSource && (a.link === MS.wireSource || a.jackTo === MS.wireSource)) ||
    live.find(a => a.link || a.jackTo) || live.find(a => selected.has(a)) || live[0];
}

export function routeTo(node, source = null, preview = null) {
  const dest = device(node);
  const roots = source ? [source] : WORLD.uplinks.filter(online);
  const queue = roots.map(u => [u]);
  const seen = new Set();
  for (const path of queue) {
    const at = path[path.length - 1], range = path.length === 1 ? at.r : RELAY_RANGE;
    if (distance(at, dest) <= range) return path;
    for (const relay of WORLD.nodes) {
      if ((!wired(relay) && relay !== preview) || seen.has(relay) || relay.ref?.dead || distance(at, relay) > range) continue;
      seen.add(relay);
      queue.push([...path, relay]);
    }
  }
  return null;
}
// Compare the active network with the proposed one without spending a charge.
// Include any downstream relays that the new hop reconnects.
export function rangePreview(plan, devices) {
  if (!plan?.relaySeconds || plan.error || !plan.u) return [];
  return devices.filter(n => n !== plan.n && !n.ref?.dead && !routeTo(n,plan.u) && routeTo(n,plan.u,plan.n));
}
export function deviceName(n) {
  if (n.type === 'grid' && MS.def.id === 'courier' && distance(n,{x:187,z:134}) < 1) return 'QUAY GRID';
  if (n.type === 'junction') return 'SOUTH RELAY';
  return n.label;
}
export function connectedUplinkFor(n) { return routeTo(n)?.[0]; }

export function jeepUnavailable() {
  const j = MS.jeep;
  return MS.jeepLocked || !j || j.wreck || j.driver === 'player' || j.gone || target.dead || j.z < 50;
}

export function canInvestigate(p) {
  return !p.dead && !p.alerted && !p.boss && !p.guard && !p.tower && !p.inCar && !p.walker &&
    !(p.stun>0) && p.fac==='corp' && (p.kind==='militia' || p.kind==='corp');
}
export function lureCandidate(p,n) {
  return canInvestigate(p) && distance(n,p)<24 && distance(n,p)>2;
}

export function programs(n): Program[] {
  if (n?.action || n?.type === 'fleet') return ['run'];
  if (n?.type === 'junction') return ['splice'];
  return !n || mobile(n) || n.type === 'crane' ? ['run'] : (n.type === 'grid' || n.type==='cam') ? ['run','signal','splice'] : ['run','splice'];
}
export function programName(n, p: Program) {
  if (n?.action) return n.action;
  if (p === 'splice') return 'EXTEND RANGE';
  if (p === 'signal') return n.type==='cam' ? 'LURE GUARD' : 'HOLD TRAFFIC';
  return ({ fleet: 'LOCK JEEP', grid: 'CUT POWER', crane: 'DIVERT CASE', cam: 'HIJACK', gen: 'BLACKOUT', radio: 'JAM RADIO',
    stall: n.ref === target ? 'STOP VAN' : 'STALL', police: 'STALL', search: 'LIGHTS OFF', board: 'STROBE',
    turret: 'REWRITE', car: 'OVERLOAD', gate: 'OVERRIDE', ctower: 'GROUND STOP', vtol: 'GROUND', limo: 'DISABLE' })[n.type] || 'BREACH';
}
// Keep the effect window separate from the time it takes to upload.
export function effectPreview(n, p: Program, catchesVan = false): [string, string] {
  if (n.action) return [n.fx, n.duration || ''];
  if (n.type === 'fleet') return ['RUSK STAYS ON FOOT', ''];
  if (p === 'splice') return ['EXTEND '+RELAY_RANGE+'M', RELAY_TTL+'s'];
  if (p === 'signal' && n.type==='cam') return ['DRAW GUARD HERE',''];
  if (p === 'signal') return catchesVan ? ['STAYS IN VAN', 'RED LIGHT 12s'] : ['RED LIGHT', '12s'];
  if (n.type === 'grid') return catchesVan ? ['COURIER RUNS', 'TRAFFIC STOPS 25s'] : ['TRAFFIC STOPS', '25s'];
  if (n.type === 'crane') return ['AUTO UNLOAD', MANIFEST_TTL+'s WINDOW'];
  if (n.type === 'stall' && n.ref === target) return ['COURIER RUNS WITH CASE', ''];
  if (n.type === 'police' && !n.ref?.parked) return ['STOP TO STEAL', '25s'];
  if (n.fx) return [n.fx, ''];
  const effects: Record<string,[string,string]> = {
    board: ['STUN CROWD', ''], cam: ['TAG PATROLS', '45s'], turret: ['REWRITE IFF', '30s'],
    car: ['OVERLOAD CORE', ''], police: ['ENGINE OFF', '25s'], stall: ['ENGINE OFF', '25s'],
    gate: [n.ref && (n.ref.lockT > 0 ? n.ref.lockState === 1 : n.ref.open > 0.5) ? 'LOCK SHUT' : 'FORCE OPEN', '45s'],
    search: ['LIGHT OFF', '40s'], gen: ['COMPOUND DARK', '35s'],
    radio: [target && !target.dead && !target.alerted ? 'RUSK CHECKS MAST' : 'BLOCK BACKUP', '45s'],
    vtol: ['GROUNDED', '25s'], limo: ['ARMOUR DOWN', '20s']
  };
  return effects[n.type] || ['', ''];
}
export function inspectHack(n, program: Program = 'run', source = null) {
  const path = routeTo(n, source), u = path?.[0], a = u?.agent;
  const stats = hackEstimate(n, program, a, u);
  const error = !deckOf(a) ? WORLD.uplinks.some(online) ? 'OUT OF RANGE' : 'LINK REQUIRED' :
    !online(u) ? 'LINK OFFLINE' : stats.error;
  return { n, program, path, u, a, ...stats, error };
}

// A preview can use the runner's deck before a link exists. Only inspectHack
// checks the live route and provides a plan that can be executed.
export function hackEstimate(n, program: Program, a, u) {
  const deck = deckOf(a);
  const L = program === 'splice' ? { dur: 2, trace: 13, cost: 1 } :
    program === 'signal' ? { dur: .8, trace: 7, cost: 1 } : n.type === 'crane' ? { dur: 4, trace: 18, cost: 2 } : HLEVEL[n.level];
  const patched = device(n).patched || 0;
  const dur = L.dur * (1 + .4 * patched) / (a?.d.hack || 1);
  const rate = L.trace * (deck?.trace || 1) * (a?.d.traceMul || 1) * (resDone('firmware') ? .8 : 1) * (1 + .5 * patched);
  const lure = n.type==='cam' && program==='signal';
  const cd = lure ? (n.lureUntil || 0)-time : mobile(n) ? n.ref.hackCd : n.cd;
  const modes = programs(n);
  const error = !modes.includes(program) ? 'INVALID PROGRAM' :
    !deck ? 'NO DECK' :
    n.type === 'fleet' && jeepUnavailable() ? MS.jeepLocked ? 'JEEP LOCKED' : 'JEEP UNAVAILABLE' :
    n.dead || n.ref?.dead || n.ref?.wreck || n.ref?.gone || n.ref?.driver === 'player' || n.ref?.alt > 3 ? 'DEVICE OFFLINE' :
    (n.type === 'crane' || n.ref === target && MS.def.id === 'courier') && (MS.caseDropped || MS.courierOut || MS.transfer || MS.spooked && n.type === 'crane') ? 'HANDOFF CLOSED' :
    program === 'splice' && wired(n) ? 'RELAY LIVE' :
    program === 'splice' && u?.trace >= TRACE.lock ? 'NEED TRACE BELOW '+TRACE.lock+'%' :
    program !== 'splice' && cd > 0 ? 'COOLDOWN ' + Math.ceil(cd) + 'S' :
    lure && !people.some(p=>lureCandidate(p,n)) ? 'NO GUARD NEARBY' :
    a.charges < L.cost ? 'NEED ' + L.cost + ' CHARGE' + (L.cost === 1 ? '' : 'S') : '';
  // Both relay types check the trace lock at upload start. A live relay keeps its timer.
  const relaySeconds = program === 'splice' ? RELAY_TTL :
    modes.includes('splice') && !wired(n) && u?.trace < TRACE.lock ? a?.d.relaySeconds || 0 : 0;
  return { dur, rate, cost: L.cost, peak: (u?.trace || 0) + rate * dur, relaySeconds, error };
}

// Use the same lane offsets as pickNext. Show the next lap when the van has
// already passed a device. Cross traffic can still shift these estimates.
function roadAhead() {
  const v = target, path = [{x:v.x, z:v.z}, {x:v.tx,z:v.tz}];
  let from = v.next;
  for (const i of [...(v.route || []), ...(v.roam ? v.loop : [])]) {
    if (i.pt) path.push({x:i.pt[0],z:i.pt[1]});
    else { path.push(lanePoint(from,i)); from=i; }
  }
  return path;
}
export function forecast(seconds: number) {
  const path = roadAhead();
  let left = seconds * target.cruise;
  for (let i=1;i<path.length;i++) {
    const a=path[i-1], b=path[i], d=distance(a,b);
    if (d > left) {
      path[i] = {x:a.x+(b.x-a.x)*left/d,z:a.z+(b.z-a.z)*left/d};
      path.length = i+1;
      break;
    }
    left -= d;
  }
  return path;
}

// First intersection of the remaining road and the effect radius once the upload finishes.
export function intercept(j) {
  const {n,program}=j;
  if (program==='splice' || MS.def.id!=='courier' || MS.courierOut || MS.transfer || MS.caseDropped || target.wreck) return null;
  const wait = Math.max(0,j.dur-(j.t||0)), speed = target.cruise;
  if (device(n)===target) {
    const road = forecast(wait+speed/40);
    return {stop:road[road.length-1], eta:wait, open:true};
  }
  const crane=n.type==='crane', signal=program==='signal';
  if (!crane && n.type!=='grid') return null;
  const radius = crane ? 4 : signal ? 13 : GRID_RADIUS;
  const ttl = crane ? MANIFEST_TTL : signal ? 12 : 25;
  const path = roadAhead();
  let travelled = 0;
  for (let i=1;i<path.length;i++) {
    const a=path[i-1], b=path[i], d=distance(a,b);
    if (d<.01) continue;
    const dx=(b.x-a.x)/d, dz=(b.z-a.z)/d;
    const along=(n.x-a.x)*dx+(n.z-a.z)*dz;
    const across=(n.x-a.x)*dz-(n.z-a.z)*dx;
    if (Math.abs(across)<=radius) {
      const span=Math.sqrt(radius*radius-across*across);
      const entry=Math.max(0,along-span,wait*speed-travelled);
      if (entry<=Math.min(d,along+span)) {
        const eta=(travelled+entry)/speed, brake=entry+speed*speed/40;
        return {stop:{x:a.x+dx*brake,z:a.z+dz*brake},eta,open:eta<=wait+ttl};
      }
    }
    travelled+=d;
  }
  return null;
}
