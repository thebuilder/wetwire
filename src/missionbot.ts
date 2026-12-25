// Mission harness: plays a contract to the end through the game's own step(), so a contract can be proven to finish, to
// fail and to survive vandalism. A dev tool like the combat simulator, reached through __wetwire.bot and tests/play.mjs.
// A run stays inside one synchronous call: yielding lets the frame loop step the simulation and eat random numbers.
// Nothing here draws from R, and the player's save is put back after every run.
import { $, rngState, seed, setRngState } from './core';
import { WORLD } from './world_head';
import { camT, findPath, setShake, shake } from './engine';
import { CAP, GEAR, MISSIONS, MOD_COST, MOD_NEED, MOD_ORDER, SAVE, WEAPONS, freshSave, fullAmmo, recWeight, resDone, setSAVE, store, unlocksOf } from './campaign';
import { MS, agents, beams, cars, hackJob, heat, heatPeak, missionT, people, pickups, setBeams, setSelected, startMission, state, stats, target, time, turrets } from './setup';
import { connectedUplinkFor, explode, hackables, jackBlocked, orderJack, sayLog, squadCenter, startHack } from './sim';
import { drawScanner, fires } from './chaos';
import { endMission, fmt, setFastEnd } from './flow';
import { cmdMove, freeAgent, setHoldFire, toggleCar } from './commands';
import { extractPos, hudTick } from './hud';
import { type AgentSpec, SQUADS, weaponValue } from './combatsim';
import { hasLOS } from './sim';
import { noiseTick, setPause } from './tactical';

type XZ = [number, number];
export type PhaseKind = 'move' | 'link' | 'unlink' | 'hack' | 'attack' | 'jack' | 'pickup' | 'enter' | 'drive' | 'ram' | 'clear' | 'wait' | 'extract' | 'vandal' | 'call' | 'holster' | 'push' | 'hold';
export interface Phase {
  do: PhaseKind;
  name?: string;
  timeout?: number; // simulated seconds before the phase counts as stuck, which fails the run
  who?: number[]; // agent indices, default every live agent
  until?: () => boolean; // ends the phase early, whatever else it is doing
  at?: XZ | (() => XZ); // move, drive, clear
  within?: number; // move, drive: how close counts as there
  walk?: boolean; // move, drive: no running
  uplink?: string; // link: part of the label, default the nearest
  node?: string | ((n: any) => boolean); // hack: part of the label, or a test
  target?: () => any; // attack, jack: default the contract's target
  use?: string; // attack: whoever carries this fires it, whatever suits the range
  id?: string; // pickup
  car?: () => any; // enter: default the nearest free one
  leave?: boolean; // enter: get out instead
  r?: number; // clear: radius, default 30
  t?: number; // wait, vandal: seconds
  fn?: () => void; // call
  spots?: XZ[]; // hold: one each
}
export type BotSquad = string | AgentSpec[];
export interface BotPlan {
  name?: string;
  phases: Phase[];
  squad?: BotSquad; // 'ledger', 'fresh', a combat.SQUADS id or a list, default 'ledger'
  need?: string[]; // what its ledger squad must hold, replaces the contract's NEEDS line
  limit?: number; // the whole run, default 900 simulated seconds
  expect?: string[]; // results that pass, default by plan name
  stay?: boolean; // keep going after the objective fails, instead of heading for the extract
  immortal?: boolean; // agents can't die, so the run ends the way the contract does and not by a squad wipe
  worse?: Measure[]; // ignore: must score worse than the win plan on one of these. Without it, ignore must lose
}
export type Measure = 'wins' | 'lost' | 'followers' | 'time' | 'asset' | 'rescued';
export interface RunOpts { heat?: number; hired?: Record<string, number>; seed?: number; film?: boolean; squad?: BotSquad; limit?: number; save?: any }   // save: a campaign to play on, changed by the run
export interface Frame { t: number; label: string; url: string }
export interface RunRecord {
  id: string; plan: string; seed: number; squad: string; result: string; pass: boolean; t: number;
  objectives: { t: number; id: string; st: string }[]; firstAlert: number | null; peakHeat: number; agentsLost: number; stats: any;
  longestGap: { s: number; from: number }; longestHostileIdle: { s: number; kind?: string; id?: number; at?: XZ; state?: string };
  stuckPhase: { phase: string; do: string; index: number; after: number; t: number } | null;
  finalPositions: { squad: any[]; target: any; hostiles: number } | null;
  say: [number, string][]; hash: number; warn: string[]; error: string | null;
  phases: { name: string; do: string; t0: number; t1: number | null }[];
  events: { t: number; type: string; [k: string]: any }[];
  frames: number; framesSkipped: number; ms: { total: number; sim: number; bot: number; film: number; perSimS: number; botPerSimS: number };
  stoppedAt?: string; worse?: Measure[]; followersLost: number; hurt: number;   // hurt: health lost, in agents
}

let simStep: (dt: number) => void = () => {}, render: () => void = () => {};
export function setBotHooks(step: (dt: number) => void, renderFrame: () => void) { simStep = step; render = renderFrame; }

/* ---------------------------------------------------------------- helpers the phases share */
const dist = (a: any, x: number, z: number) => Math.hypot(a.x - x, a.z - z);
const pos = (at: Phase['at']): XZ => typeof at === 'function' ? at() : at!;
const team = (ph: Phase) => agents.filter((a) => !a.dead && (!ph.who || ph.who.includes(a.idx)));
const order = (list: any[], x: number, z: number, run: boolean) => { setSelected(new Set(list)); cmdMove(x, z, run); };
const decked = () => agents.some((a) => !a.dead && GEAR[a.gear]?.charges);
const pathless = (a: any) => !a.path || !a.path.length;
const gone = (e: any) => !e || e.dead || e.wreck || e.gone;
/* whoever the contract is after right now: the courier or Varga on foot, otherwise the target itself */
export function mainTarget() {
  if (MS.courierOut && !MS.courierOut.dead) return MS.courierOut;
  if (MS.vargaP && !MS.vargaP.inCar && !MS.vargaP.dead) return MS.vargaP;
  return target;
}
const liveFoes = (): any[] => [...people.filter((p) => !p.dead && !p.inCar && p.kind !== 'agent' && (p.fac === 'corp' || (p.fac === 'law' && p.alerted))), ...turrets.filter((t) => !t.dead && !t.friendly)];
function nearest(a: any, list: any[]) { let best = null, bd = 1e9; for (const f of list) { const d = dist(a, f.x, f.z); if (d < bd) { bd = d; best = f; } } return best; }
let jacker: any = null;
function pickWeapon(a: any, foe: any) {
  if (a === jacker || (a.swapT || 0) > time) return;
  const d = dist(a, foe.x, foe.z), tube = a.slots.indexOf('launcher'), am = a.ammo.launcher;
  // Swapping throws a reload away, so an empty tube is filled before they arrive and stays in hand until somebody is close.
  if (tube >= 0 && am?.mag === 0 && am.res > 0 && d > (a.cur === tube ? 6 : 16)) { if (a.cur !== tube) { a.cur = tube; a.reloadT = 0; } return; }
  const rocket = foe.model ? a.slots.indexOf('launcher') : -1;
  const best = rocket >= 0 && weaponValue(a, 'launcher', d) > 0 ? rocket : weaponValue(a, a.slots[1], d) > weaponValue(a, a.slots[0], d) ? 1 : 0;
  const safe = a.slots[best]==='launcher' && !foe.model && a.slots[1-best] ? 1-best : best;
  if (safe !== a.cur && a.slots[safe]) { a.cur = safe; a.reloadT = 0; a.swapT = time + 1; }
}
function undying() {
  for (const a of agents) {
    a.hp = a.maxHp = 1e5; a.cell = 100;
    for (const id of a.slots) { const full = id && fullAmmo(id), am = a.ammo[id]; if (full && am) am.res = Math.max(am.res, full.res); }
  }
}
const assault = (a: any, T: any) => { if (a.inCar || a.link || a.jackTo) return; a.ftarget = T; a.fpoint = null; pickWeapon(a, T); };
let watcher: (() => void) | null = null;
/* how full the emptiest gun is, 1 for anything that recharges. A pistol only counts when it is all there is */
const spare = (a: any) => Math.min(1, ...a.slots.filter((id: string) => id && a.ammo[id] && (id !== 'pistol' || !a.slots.some((q: string) => q && q !== 'pistol'))).map((id: string) => (a.ammo[id].mag + a.ammo[id].res) / (WEAPONS[id].mag * WEAPONS[id].mags)));
/* picks the gun for who is there: armour and packs get the heavy one, and nobody fires a rocket at the squad's feet */
function engage(a: any, r: number) {
  if (a.gear === 'medikit' && !a.gearUsed && a.hp < a.maxHp * .45) { a.gearUsed = true; a.healT = 2; }
  const foes = liveFoes().filter((f) => (f.alerted || f.kind === 'turret') && dist(a, f.x, f.z) < r && hasLOS(a, f));
  if (!foes.length || a.inCar || a.link || a.jackTo) { a.ftarget = null; return false; }
  const ready = (id: string) => !!id && a.slots.includes(id) && (WEAPONS[id].energy != null ? a.cell >= WEAPONS[id].energy : a.ammo[id]?.mag + a.ammo[id]?.res > 0);
  // With a crowd behind them, whoever has the mind-jack turns the nearest guard instead of shooting.
  const mark = a.slots.includes('jack') && a.cell >= 30 && nearest(a, foes.filter((f) => f.kind !== 'turret' && !jackBlocked(f) && dist(a, f.x, f.z) < 11));
  if (mark && (a.jackT > 0 || a.hp > a.maxHp * .35)) { a.cur = a.slots.indexOf('jack'); a.swapT = time + 1; a.ftarget = mark; jacker = a; return true; }
  if (a === jacker) { a.cur = Math.max(0, a.slots.findIndex((id: string) => id && id !== 'jack')); jacker = null; }
  const boss = foes.find((f) => f.warden), pack = foes.find((f) => dist(a, f.x, f.z) > 7 && foes.filter((q) => dist(q, f.x, f.z) < 3.5).length > 2);
  const clear = (f: any) => agents.every((q) => q.dead || dist(q, f.x, f.z) > 6);
  let T = nearest(a, foes), use = '';
  if (boss && ready('laser')) { T = boss; use = 'laser'; } else if (boss && ready('launcher') && clear(boss)) { T = boss; use = 'launcher'; }
  else if (pack && ready('launcher') && clear(pack)) { T = pack; use = 'launcher'; }
  if (a.slots[a.cur] === 'launcher' && a.reloadT > 0 && dist(a, T.x, T.z) > 6) { a.ftarget = null; return true; }
  if (use) { const i = a.slots.indexOf(use); if (i !== a.cur) { a.cur = i; a.reloadT = 0; a.swapT = time + 1; } } else pickWeapon(a, T);
  // A named target far off would send them running, so only what is in reach.
  a.ftarget = ready(a.slots[a.cur]) && dist(a, T.x, T.z) < WEAPONS[a.slots[a.cur]].range * a.d.range ? T : null;
  return !!a.ftarget;
}
const nodeOf = (ph: Phase) => { const m = ph.node; return hackables().find((n) => typeof m === 'function' ? m(n) : n.label.includes(m)); };
function uplinkFor(ph: Phase) {
  if (ph.uplink) return WORLD.uplinks.find((u) => u.label.includes(ph.uplink));
  const [x, z] = squadCenter();
  return nearest({ x, z }, WORLD.uplinks);
}
function sendDeck(ph: Phase, u: any, st: any) {
  if (agents.some((a) => a.jackTo === u) || time < (st.next || 0)) return;
  setSelected(new Set(team(ph))); orderJack(u); st.next = time + 2;
}

/* ---------------------------------------------------------------- phases: each runs once a think, true means finished */
const PHASES: Record<PhaseKind, (ph: Phase, st: any, elapsed: number) => boolean> = {
  move(ph, st) {
    const [x, z] = pos(ph.at), T = team(ph);
    if (T.every((a) => dist(a, x, z) <= (ph.within ?? 5))) return true;
    if (time >= (st.next || 0) && T.some(pathless)) { order(T, x, z, !ph.walk); st.next = time + 2; }
    return false;
  },
  unlink(ph) {
    for (const a of team(ph)) if (a.link || a.jackTo) freeAgent(a);
    return true;
  },
  link(ph, st) {
    if (!decked()) return true; // the plan goes on without whoever could hack
    const u = uplinkFor(ph); if (!u) return false;
    if (u.agent && !u.agent.dead && u.agent.link === u) return true;
    sendDeck(ph, u, st);
    return false;
  },
  /* links the nearest uplink that reaches the node if none does yet, as a player would */
  hack(ph, st) {
    st.n0 = st.n0 ?? stats.hacks;
    if (stats.hacks > st.n0) return true;
    if (hackJob) return false;
    if (!decked()) return true;
    const n = nodeOf(ph); if (!n) return false;
    if (connectedUplinkFor(n)) { if (!(n.cd > 0) && time >= (st.next || 0)) { startHack(n); st.next = time + 1; } return false; }
    const [x, z] = squadCenter(), u = nearest({ x, z }, WORLD.uplinks.filter((q) => dist(q, n.x, n.z) <= q.r));
    if (u) sendDeck(ph, u, st);
    return false;
  },
  attack(ph) {
    const T = ph.target ? ph.target() : mainTarget();
    if (T?.marker) return false;
    if (gone(T)) return true;
    for (const a of team(ph)) {
      const i = ph.use && a.ammo[ph.use]?.mag + a.ammo[ph.use]?.res > 0 ? a.slots.indexOf(ph.use) : -1;
      if (i >= 0) { a.cur = i; a.swapT = time + 1; }
      assault(a, T.inCar && T.inCar.armor ? T.inCar : T);
    }
    return false;
  },
  jack(ph, st) {
    const T = st.T = st.T || (ph.target ? ph.target() : mainTarget()), a = team(ph).find((q) => q.slots.includes('jack'));
    if (gone(T) || T.fac === 'follower') return true;
    // If the operator falls, recover the dropped jack with a surviving agent.
    if (!a) {
      if (pickups.some(p=>p.id==='jack')) PHASES.pickup({do:'pickup',id:'jack'},st.recover ??= {},0);
      return false;
    }
    jacker = a; a.cur = a.slots.indexOf('jack'); a.ftarget = T; a.fpoint = null;
    const rest = team(ph).filter((q) => q !== a && pathless(q) && dist(q, a.x, a.z) > 8); // cover whoever is out there with no gun in hand
    if (rest.length && time >= (st.next || 0)) { order(rest, a.x, a.z, true); st.next = time + 2; }
    return false;
  },
  pickup(ph, st) {
    if (st.it && !pickups.includes(st.it)) return true;
    const it = st.it = st.it || pickups.find((p) => p.id === ph.id); if (!it) return false;
    const a = nearest(it, team(ph).filter((q) => !q.inCar)); if (!a) return false;
    if (a.pickTarget !== it && time >= (st.next || 0)) { freeAgent(a); a.ftarget = null; a.fpoint = null; a.path = findPath(a.x, a.z, it.x, it.z); a.run = true; a.pickTarget = it; st.next = time + 2; }
    return false;
  },
  enter(ph, st) {
    const T = team(ph);
    if (ph.leave) { const inside = T.filter((a) => a.inCar); if (!inside.length) return true; setSelected(new Set(inside)); toggleCar(); return false; }
    if (T.length && T.every((a) => a.inCar)) return true;
    if (T.some((a) => a.inCar)) return false;
    const c = ph.car ? ph.car() : nearest(T[0], cars.filter((q) => !q.wreck && !q.gone && q !== target && q.driver !== 'script' && q.driver !== 'target' && !(q.occ && q.occ.length)));
    if (!c) return false;
    const [sx, sz] = squadCenter();
    if (T.every((a) => dist(a, c.x, c.z) < 8) && dist(c, sx, sz) < 8) { setSelected(new Set(T)); toggleCar(); return false; }
    if (time >= (st.next || 0) && T.some(pathless)) { order(T, c.x, c.z, true); st.next = time + 2; }
    return false;
  },
  drive(ph, st) {
    const [x, z] = pos(ph.at), T = team(ph), c = T.find((a) => a.inCar)?.inCar; if (!c) return false;
    if (dist(c, x, z) <= (ph.within ?? 10)) return true;
    if (!st.sent) { order(T, x, z, !ph.walk); st.sent = time; return false; }
    return c.idle && time - st.sent > 1; // the road ends short of the point, this is as near as it goes
  },
  /* drives at the target again and again, the squad staying inside, until it is dead, away or the car is gone */
  ram(ph, st) {
    const T = ph.target ? ph.target() : mainTarget(), inside = team(ph).filter((a) => a.inCar);
    if (gone(T) || T.inCar?.gone || !inside.length) return true;
    if (time >= (st.next || 0)) { const q = T.inCar || T; order(inside, q.x, q.z, true); st.next = time + 1; }
    return false;
  },
  clear(ph, st) {
    const [x, z] = st.c = st.c || (ph.at ? pos(ph.at) : squadCenter()), foes = liveFoes().filter((f) => dist(f, x, z) <= (ph.r ?? 30));
    if (!foes.length) return true;
    for (const a of team(ph)) assault(a, nearest(a, foes));
    return false;
  },
  wait(ph, _st, elapsed) { return ph.t != null && elapsed >= ph.t; },
  extract(ph, st) {
    const [x, z] = extractPos(), T = team(ph), inside = T.filter((a) => a.inCar && a.inCar !== MS.van), c = inside[0]?.inCar;
    if (c) {
      if (dist(c, x, z) < 14 || (st.drove && c.idle)) { setSelected(new Set(inside)); toggleCar(); st.drove = false; }
      else if (!st.drove) { order(inside, x, z, true); st.drove = true; }
      return false;
    }
    if (MS.cases && !MS.cases[0].carrier && MS.objs[0].st==='open') {
      const box=MS.cases[0].prop;
      if (time >= (st.next || 0)) { order(T,box.x,box.z,true); st.next=time+3; }
      return false;
    }
    if (time >= (st.next || 0) && T.some((a) => pathless(a) && dist(a, x, z) > 3)) { order(T, x, z, true); st.next = time + 3; }
    return false;
  },
  /* walks up in good order: everyone stops to shoot whatever has seen them, and restocks once it is quiet */
  push(ph, st) {
    const T = team(ph), [x, z] = pos(ph.at), [cx, cz] = squadCenter();
    let busy = false;
    for (const a of T) if (engage(a, 15 * a.d.range)) busy = true;
    if (busy) { st.next = 0; return false; }
    if (T.every((a) => dist(a, x, z) <= (ph.within ?? 5))) return true;
    if (time < (st.next || 0)) return false;
    st.next = time + 1.5;
    const low = T.find((a) => spare(a) < .35), crate = low && nearest({ x: cx, z: cz }, pickups.filter((p) => p.uses && dist(p, cx, cz) < 34));
    if (crate) order(T.filter((a) => spare(a) < .6), crate.x, crate.z, true); else order(T, x, z, !ph.walk);
    return false;
  },
  /* stands at a spot each, shoots what comes and fetches ammunition when a gun runs low */
  hold(ph) {
    const T = team(ph);
    for (const [i, a] of T.entries()) {
      if (a.inCar || a.link || a.jackTo) continue;
      const crate = spare(a) < .2 && nearest(a, pickups.filter((p) => p.uses && dist(p, a.x, a.z) < 40));
      if (crate) { if (pathless(a) && dist(a, crate.x, crate.z) > .9) order([a], crate.x, crate.z, true); a.ftarget = null; continue; }
      const [x, z] = ph.spots![i % ph.spots!.length];
      if (engage(a, 20) && dist(a, x, z) < 6) continue;
      if (pathless(a) && dist(a, x, z) > 1.6) order([a], x, z, dist(a, x, z) > 6);
    }
    return !T.length;
  },
  /* everyone dies, VIPs first. Shots pass through followers (sim.ts trace) and hardly scratch armoured cars, and a fleeing
     crowd can outrun the squad, so followers and anything chased for too long get a blast instead */
  vandal(ph, st, elapsed) {
    st.since = st.since || new Map();
    undying();
    const left = [...people.filter((p) => !p.dead && p.kind !== 'agent' && !(p.inCar && p.inCar.gone)), ...turrets.filter((t) => !t.dead)];
    const vip = mainTarget(), alive = !gone(vip) && !vip.inCar?.gone && (vip.model || left.includes(vip));
    if ((!left.length && !alive) || elapsed >= (ph.t ?? 240)) { run.vandalLeft = left.length; for (const a of agents) a.ftarget = null; return true; }
    const first = alive ? [vip] : left;
    for (const a of team(ph)) {
      const p = nearest(a, first), T = p.inCar || p;
      const s = st.since.get(T.id) ?? elapsed; st.since.set(T.id, s);
      if (p.fac === 'follower' || elapsed - s > 10) explode(T.x, T.z, 2.5, 600, a, false); else assault(a, T);
    }
    return false;
  },
  call(ph) { ph.fn!(); return true; },
  // Failure scenarios also suppress explicit attacks and put the weapon away.
  holster() { run.holstered = true; return true; },
};
const DEFAULT_TIMEOUT: Record<PhaseKind, number> = { move: 120, link: 60, unlink: 1, hack: 60, attack: 180, jack: 60, pickup: 90, enter: 60, drive: 120, ram: 120, clear: 180, wait: 120, extract: 300, vandal: 900, call: 1, holster: 1, push: 150, hold: 180 };

/* ---------------------------------------------------------------- ledger squads */
/* What each contract needs. A WEAPONS or GEAR id is one carrier, so two uzis are listed twice, and a mod and version covers the
   whole squad ('arms1'). What was bought stays bought, so a line only names what its plans use. */
export const NEEDS: Record<string, string[]> = {
  compound: ['deck'],
  courier: ['deck', 'rifle', 'uzi', 'uzi'],
  halden: ['jack'],
  varga: ['deck', 'launcher', 'arms1'],
  warrens: ['chest1', 'uzi', 'uzi', 'uzi', 'uzi', 'medikit', 'medikit', 'medikit'],
  deadair: ['deck'], bridge: ['deck', 'uzi', 'uzi', 'uzi', 'uzi', 'medikit', 'medikit', 'medikit'], archive: ['deck', 'eyes1', 'heart1'], cryo: ['deck'], severance: ['deck'],
  airfield: ['deck', 'laser', 'eyes1', 'heart1', 'medikit', 'medikit', 'medikit'],
};
export interface LedgerRow { id: string; bought: string[]; spent: number; low: number; fee: number; cash: number }
export interface Ledger { save: any; rows: LedgerRow[] }
const needOf = (id: string, plan: string | BotPlan): string[] => (typeof plan === 'string' ? BOTPLANS[id]?.[plan]?.need : plan.need) ?? NEEDS[id] ?? [];
function pay(row: LedgerRow, what: string, cost: number) {
  if (cost > SAVE.cash) throw new Error(row.id + ': ' + what + ' costs ' + fmt(cost) + ', ' + fmt(SAVE.cash) + ' in hand, ' + fmt(cost - SAVE.cash) + ' short');
  SAVE.cash -= cost; row.spent += cost; row.bought.push(what);
}
function buyMod(row: LedgerRow, k: string, v: number) {
  for (const r of SAVE.agents) for (let nv = r.mods[k] + 1; nv <= v; nv++) {
    if (MOD_NEED[nv] && !resDone(MOD_NEED[nv])) throw new Error(row.id + ': ' + k + ' V' + nv + ' is locked until ' + MOD_NEED[nv] + ' is done');
    pay(row, r.name + ' ' + k + ' V' + nv, MOD_COST[nv]); r.mods[k] = nv;
  }
}
/* Goes to whoever has room by the shop's own weight rule, into a free slot or over the free pistol: first whoever has no gear, then the lightest */
function buyItem(row: LedgerRow, id: string) {
  const w = WEAPONS[id], g = GEAR[id], it = w || g;
  if (!it || it.npc) throw new Error(row.id + ': no such item as ' + id);
  if (w ? !SAVE.avail.includes(id) : g.need && !resDone(g.need)) throw new Error(row.id + ': ' + it.name + ' is not in the armoury yet');
  const fits = (r: any, out: number) => recWeight(r) - out + it.w <= CAP[r.mods.arms];
  const worn = id === 'deck2' ? 'deck' : null, slotFor = (r: any) => {
    if (r.slots.includes(id)) return -1;
    const free = r.slots.indexOf(null), pistol = r.slots.indexOf('pistol');
    return free >= 0 && fits(r, 0) ? free : pistol >= 0 && fits(r, WEAPONS.pistol.w) ? pistol : -1;
  };
  const can = SAVE.agents.filter((r: any) => w ? slotFor(r) >= 0 : (r.gear || null) === worn && fits(r, worn ? GEAR[worn].w : 0));
  const r = can.sort((a: any, b: any) => (+!!a.gear - +!!b.gear) || (recWeight(a) - recWeight(b)))[0];
  if (!r) throw new Error(row.id + ': nobody can carry ' + it.name + ', too heavy or no slot');
  pay(row, r.name + ' ' + it.name, it.cost);
  if (w) {
    const slot = slotFor(r); delete r.ammo[r.slots[slot]];
    r.slots[slot] = id; const a = fullAmmo(id); if (a) r.ammo[id] = a;
    if (w.kind === 'jack' && slot === 0 && r.slots[1]) r.slots.reverse(); // a jack in hand can't shoot back
  } else {
    if (worn) { SAVE.cash += Math.floor(GEAR[worn].cost * 0.5); row.spent -= Math.floor(GEAR[worn].cost * 0.5); }
    r.gear = id; r.charges = g.charges || 0;
  }
}
function buyNeeds(row: LedgerRow, need: string[]) {
  const mod = (t: string) => MOD_ORDER.includes(t.slice(0, -1)), held = (id: string) => SAVE.agents.filter((r: any) => r.slots.includes(id) || r.gear === id || (id === 'deck' && r.gear === 'deck2')).length;
  for (const t of need.filter(mod)) buyMod(row, t.slice(0, -1), +t.slice(-1));
  const want: Record<string, number> = {};
  for (const id of need.filter((t) => !mod(t))) { want[id] = (want[id] || 0) + 1; if (held(id) < want[id]) buyItem(row, id); }
}
/** The squad the campaign can afford for a contract: from a fresh save, each contract before it in order buys its win plan's needs and banks its fee,
    then this one buys for the plan named. Throws if anything can't be had. Skips bonuses, fines, refills and research. Touches nothing outside its own save. */
export function squadFor(id: string, plan: string | BotPlan = 'win'): Ledger {
  const to = MISSIONS.findIndex((m) => m.id === id);
  if (to < 0) throw new Error('no contract ' + id);
  const keep = SAVE, save = setSAVE(freshSave()), rows: LedgerRow[] = [];
  try {
    for (const def of MISSIONS.slice(0, to + 1)) {
      if (def.optional && def.id !== id) continue;
      const row: LedgerRow = { id: def.id, bought: [], spent: 0, low: 0, fee: 0, cash: 0 }, here = def.id === id;
      rows.push(row);
      buyNeeds(row, needOf(def.id, here ? plan : 'win'));
      row.low = SAVE.cash;
      if (!here) {
        SAVE.done[def.id] = true;
        for (const u of unlocksOf(def)) if (!SAVE.avail.includes(u)) SAVE.avail.push(u);
        row.fee = def.reward;
        SAVE.cash += row.fee;
      }
      row.cash = SAVE.cash;
    }
  } finally { setSAVE(keep); }
  return { save, rows };
}

/* ---------------------------------------------------------------- plans */
/* Plans by contract, moving to the contract's file as each is ported. Each is written against the code as it stands: a map or
   script change can break one, and should. A lose plan is immortal, so that it proves the contract's own fail and not a squad wipe. */
const killed = () => MS.objs[0].st === 'done', jackOf = () => agents.find((a) => !a.dead && a.slots.includes('jack'));
const vanStopped = () => !!MS.courierOut || !!MS.caseDropped, spooked = () => !!MS.spooked, limo = () => target;
function fireDiscipline(hold:boolean):Phase {
  return {do:'call',name:hold?'hold fire':'return fire',fn:()=>setHoldFire(agents,hold)};
}
const labCoat = () => nearest(jackOf() || agents[0], people.filter((p) => !p.dead && p.kind === 'civ' && p.fac === 'civ' && !p.sci && !p.inCar));
const guardOf = () => nearest(jackOf() || agents[0], people.filter((p) => !p.dead && p.guard === target && p.fac === 'corp'));
const toCase: Phase[] = [{ do: 'attack', name: 'courier', until: () => !!MS.caseDropped, timeout: 60 }, { do: 'pickup', name: 'the case', id: 'case', until: () => MS.hasCase, timeout: 30 }, { do: 'extract', name: 'pad' }];
const tapRelay:Phase[]=[{do:'move',at:[148,168],within:2.6},{do:'wait',until:killed,timeout:10}];
const switchOn:Phase[]=[{do:'push',at:[176,72]},{do:'push',at:[150,66]},{do:'move',name:'switch',at:[146,62],within:1.6,until:()=>MS.power,timeout:60},{do:'wait',name:'power',until:()=>MS.power,timeout:12}];
const burn=(i:number):Phase=>({do:'attack',name:'burn '+(i+1),target:()=>MS.stashes[i],timeout:120});
const winch:Phase={do:'move',at:[54,64],within:3,who:[1,2,3]};
const defend:Phase={do:'wait',until:killed,timeout:160};
// A load is worth its charges when a pack is on the landing, and on the Warden.
const dropLoads:Phase[]=[{do:'call',name:'crane watch',fn:()=>{ watcher=()=>{ if (hackJob || !killed || MS.objs[0].st!=='open') return; for (const [i,x] of [22,54,86].entries()) { const c=people.filter((p)=>!p.dead && p.fac==='corp' && Math.abs(p.x-x)<4 && p.z>41 && p.z<51), n=WORLD.nodes.find((q)=>q.label===['WEST','CENTRE','EAST'][i]+' CRANE'); if (!MS.lanes[i].dropped && (c.length>=4 || c.some((p)=>p.warden)) && agents.some((a)=>a.link && a.charges>0)) { startHack(n); return; } } }; }}];
const getCase:Phase[]=[{do:'move',at:[56,19],within:3},{do:'wait',until:killed,timeout:6}];
const hunted=(r:number)=>{ const [x,z]=squadCenter(); return people.some((p)=>!p.dead && p.fac==='corp' && p.alerted && !p.searchT && dist(p,x,z)<r); };
const pod=(x:number,z:number,name:string):Phase[]=>[{do:'push',at:[x,z+6]},{do:'move',at:[x,z+3],within:3},{do:'wait',until:()=>MS.rescued.includes(name) || MS.pods.some((p)=>p.name===name && p.dark),timeout:12},
  {do:'hold',name:'cover '+name,spots:[[x-2,z+6],[x+2,z+6],[x-4,z+9],[x+4,z+9]],until:()=>{ const t=missionT-run.t0; return t>14 && !hunted(55) || t>45; },timeout:80}];
// Somebody fell: the third pod makes up the number.
const spare3:Phase[]=[{do:'push',at:[122,46]} as Phase,...pod(144,46,'ECHO'),{do:'push',at:[122,46]} as Phase].map((p)=>({...p,until:()=>MS.rescued.length>1 && !(p.do==='hold' && hunted(55)) || !!p.until?.()}));
// Staff first: seven followers, who arm themselves from whatever the guards drop.
const crowd=(n=7):Phase[]=>Array.from({length:n},(_,i):Phase=>({do:'jack',name:'staff '+(i+1),target:labCoat,until:()=>missionT>70,timeout:80}));
const thaw:Phase[]=[{do:'move',at:[59,21],within:3},{do:'wait',until:()=>MS.rescued.length>0,timeout:10},{do:'move',at:[99,77],within:3},{do:'wait',until:killed,timeout:10}];
const vandalRun=(steps:Phase[]):BotPlan=>({immortal:true,phases:[{do:'vandal'},...steps,{do:'extract'}]});

const cutFeed=(i:number):Phase=>({do:'attack',target:()=>MS.feeds[i],timeout:60});
const cutLoud=(i:number,at:XZ):Phase[]=>[{do:'push',at},cutFeed(i)];
const shutDown:Phase[]=[{do:'move',at:[75,83],within:3},{do:'wait',until:killed,timeout:160}];
export const BOTPLANS: Record<string, Record<string, BotPlan>> = {
  compound: {
    win: { phases: [
      { do: 'move', name: 'treeline', at: [49, 169] },
      { do: 'move', name: 'west pole', at: [52, 100] },
      { do: 'move', name: 'fence gap', at: [65, 97] },
      { do: 'move', name: 'behind barracks', at: [66, 73] },
      { do: 'move', name: 'radio mast', at: [78, 73] },
      { do: 'attack', name: 'rusk', timeout: 55 },
      { do: 'move', name: 'back to the gap', at: [65, 96] },
      { do: 'move', name: 'out', at: [51, 100] },
      { do: 'move', name: 'woods', at: [48, 163] },
      { do: 'extract', name: 'van' },
    ] },
    assault: { phases: [
      { do: 'move', name: 'south gate', at: [113, 150], timeout: 60 },
      { do: 'clear', name: 'gate guards', r: 22, timeout: 60 },
      { do: 'move', name: 'yard', at: [113, 100], timeout: 60 },
      { do: 'attack', name: 'rusk', timeout: 120 },
      { do: 'extract', name: 'van' },
    ] },
    lose: { immortal: true, phases: [
      { do: 'attack', name: 'get seen', until: () => target.state === 'flee', timeout: 60 }, // the gate guards die too quickly to raise the alarm
      { do: 'holster' },
      { do: 'wait', name: 'he runs', timeout: 120 },
      { do: 'extract', name: 'van' },
    ] },
    ignore: { expect: ['fail', 'dead'], phases: [{ do: 'attack', name: 'rush rusk', timeout: 180 }, { do: 'extract', name: 'walk home' }] },
    truck: { expect: ['fail', 'dead'], limit: 300, phases: [
      { do: 'move', name: 'south gate', at: [113, 150], timeout: 60 }, // no alarm, so what stops it is the vehicle rules
      { do: 'clear', name: 'gate guards', r: 22, timeout: 60 },
      { do: 'enter', name: 'the militia truck', car: () => cars.find((c) => c.model === 'truck' && c.driver !== 'script'), timeout: 120 },
      { do: 'ram', name: 'drive at rusk', timeout: 120 },
      { do: 'extract', name: 'walk home' },
    ] },
  },
  courier: {
    win: { phases: [
      { do: 'move', name: 'south crane', at: [179,141], timeout: 60 },
      { do: 'link', name: 'quay jack', uplink: 'QUAY RD' },
      { do: 'wait', name: 'van leaves foundry', until: () => target.z > 125 && target.x > 128 && target.x < 165, timeout: 110 },
      { do: 'hack', name: 'false manifest', node: 'CRANE 02' },
      { do: 'unlink', name: 'disconnect' },
      { do: 'move', name: 'receiving bay', at: [180,104] },
      { do: 'wait', name: 'handoff', until: () => MS.caseDropped, timeout: 40 },
      { do: 'pickup', name: 'collect', id: 'case', until: () => MS.hasCase },
      { do: 'extract', name: 'pad' },
    ] },
    lose: { immortal: true, phases: [
      { do: 'attack', name: 'scare the van', until: () => spooked() || vanStopped(), timeout: 120 },
      { do: 'wait', name: 'he walks in', timeout: 240 },
      { do: 'extract', name: 'pad' },
    ] },
    ignore: { worse: ['wins', 'lost'], phases: [
      { do: 'move', name: 'corner by the door', at: [100, 134], timeout: 60 },
      { do: 'wait', name: 'van comes by', t: 90, until: () => dist(target, ...squadCenter()) < 22 },
      { do: 'attack', name: 'stop the van', until: vanStopped, timeout: 120 },
      ...toCase,
    ] },
  },
  halden: {
    win: { phases: [
      // A guard needs six followers. Bring one spare in case of casualties.
      ...[1, 2, 3, 4, 5, 6, 7].map((n): Phase => ({ do: 'jack', name: 'lab coat ' + n, target: labCoat, timeout: 60 })),
      { do: 'jack', name: 'first guard', target: guardOf, timeout: 60 },
      { do: 'jack', name: 'second guard', target: guardOf, timeout: 60 },
      { do: 'jack', name: 'halden', timeout: 60 },
      { do: 'extract', name: 'pad' },
    ] },
    lose: { immortal: true, phases: [{ do: 'attack', name: 'shoot her', timeout: 120 }, { do: 'extract', name: 'pad' }] },
    ignore: { worse: ['lost', 'followers', 'asset'], phases: [
      { do: 'clear', name: 'guards at range', at: () => [target.x, target.z], r: 12, timeout: 90 },
      { do: 'jack', name: 'halden', timeout: 60 },
      { do: 'extract', name: 'pad' },
    ] },
    /* jack her, then blast her: shots pass through a follower, a blast doesn't */
    softlock: { immortal: true, limit: 300, phases: [
      { do: 'jack', name: 'halden', timeout: 60 },
      { do: 'wait', name: 'with us', t: 1 },
      { do: 'call', name: 'blast her', fn: () => explode(target.x, target.z, 2.5, 600, agents[0], false) },
      { do: 'extract', name: 'pad', timeout: 120 },
    ] },
  },
  varga: {
    win: { phases: [
      { do: 'holster' },
      { do: 'move', name: 'meridian row', at: [146, 125], walk: true, timeout: 120 }, // the sidewalk: on the road the limo never gets past the squad
      { do: 'wait', name: 'she steps out', until: () => MS.vphase === 'out', timeout: 200 },
      { do: 'wait', name: 'at the door', until: () => MS.waitT < 13.8 || MS.vpanic, timeout: 20 },
      { do: 'call', name: 'draw', fn: () => { run.holstered = false; for (const a of agents) a.cur = 0; } },
      { do: 'attack', name: 'varga', who: [1, 3], use: 'launcher', until: killed, timeout: 90 }, // the rest would have to walk under the sentries
      { do: 'extract', name: 'pad' },
    ] },
    lose: { immortal: true, phases: [
      { do: 'attack', name: 'scare the limo', who: [0], target: limo, until: spooked, timeout: 180 },
      { do: 'holster' },
      { do: 'move', name: 'off the road', at: [40, 143], timeout: 60 }, // any car stops dead for anyone in its lane
      { do: 'wait', name: 'she leaves', timeout: 120 },
      { do: 'extract', name: 'pad' },
    ] },
    ignore: { expect: ['fail', 'dead'], need: [], phases: [{ do: 'attack', name: 'bullets at the limo', target: limo, until: killed, timeout: 240 }, { do: 'extract', name: 'pad' }] },
  },
  deadair: {
    win:{phases:[fireDiscipline(true),{do:'hack',node:'CCTV-10'},{do:'hack',node:'CCTV-11'},{do:'unlink'},...tapRelay,{do:'move',at:[145,195]},{do:'move',at:[44,195]},{do:'extract'}]},
    ignore:{phases:[...tapRelay,{do:'extract'}],worse:['lost','wins','asset']},
    lose:{phases:[{do:'holster'},...tapRelay,{do:'wait',t:90}]},
    vandal:vandalRun(tapRelay),
  },
  bridge:{
    win:{phases:[...switchOn,{do:'push',at:[122,72.6],within:2.5},{do:'push',at:[112,72]},{do:'push',at:[72,72]},winch,{do:'link',uplink:'QUAY CONTROL'},...dropLoads,{do:'hold',spots:[[50,62],[58,62],[46,62],[62,62]],until:killed},{do:'unlink'},{do:'extract'}],limit:500},
    crowd:{need:['deck','jack','uzi','uzi','uzi'],expect:['win'],phases:[...switchOn,{do:'push',at:[122,72.6],within:2.5},...crowd(),{do:'push',at:[72,72]},winch,{do:'hold',spots:[[50,62],[58,62],[46,62],[62,62]],until:killed},{do:'extract'}],limit:500},
    ignore:{phases:[...switchOn,winch,{do:'move',at:[8,76]},defend,{do:'extract'}],expect:['fail','dead']},
    lose:{immortal:true,phases:[...switchOn,{do:'holster'},winch,{do:'move',at:[8,76]},defend,{do:'extract'}]},
    vandal:vandalRun([...switchOn,winch,defend]),
  },
  archive:{
    win:{phases:[{do:'push',at:[56,92]},{do:'push',at:[56,49]},{do:'push',at:[56,24]},...getCase,
      {do:'hold',name:'hold the vault side',spots:[[53,48],[59,48],[50,46],[62,46]],until:()=>MS.wave>3 && !hunted(40),timeout:150},{do:'push',at:[56,92]},{do:'push',at:[56,119],within:6},{do:'extract'}]},
    /* the hall as a weapon: one agent on the stack controls, closing the aisle on whoever is in it */
    stacks:{phases:[{do:'push',at:[56,92]},{do:'push',at:[56,49]},{do:'push',at:[56,24]},...getCase,{do:'link',uplink:'STACK CONTROL'},{do:'call',name:'stack watch',fn:()=>{ watcher=()=>{
        if (hackJob || !agents.some((a)=>a.link && a.charges>0)) return;
        const bay=MS.bays.find((q)=>{ const n=people.filter((p)=>!p.dead && p.fac==='corp' && Math.abs(p.x-q.x)<3 && p.z>58 && p.z<84); return q.want && (n.length>=4 || n.some((p)=>p.warden)); });
        if (bay) startHack(bay.node); }; }},
      {do:'hold',name:'hold the vault side',spots:[[53,48],[59,48],[50,46],[62,46]],until:()=>MS.wave>3 && !hunted(40),timeout:170},{do:'unlink'},{do:'push',at:[56,92]},{do:'push',at:[56,119],within:6},{do:'extract'}]},
    crowd:{need:['deck','jack','eyes1','heart1'],expect:['win'],phases:[...crowd(),{do:'push',at:[56,92]},{do:'push',at:[56,49]},{do:'push',at:[56,24]},...getCase,
      {do:'hold',name:'hold the vault side',spots:[[53,48],[59,48],[50,46],[62,46]],until:()=>MS.wave>3 && !hunted(40),timeout:150},{do:'push',at:[56,92]},{do:'push',at:[56,119],within:6},{do:'extract'}]},
    ignore:{phases:[...getCase,{do:'extract'}],worse:['lost','wins','asset']},
    lose:{phases:[{do:'holster'},{do:'move',at:[56,57]},{do:'wait',t:120}]},
    vandal:vandalRun(getCase),
  },
  severance:{
    /* the quiet way in: the west feed from the street, the other two from the core bus, and only half the teams come */
    win:{phases:[{do:'hack',node:'WEST FEED'},{do:'unlink'},{do:'push',at:[62,82]},{do:'hack',node:'NORTH FEED'},{do:'hack',node:'EAST FEED'},{do:'unlink'},{do:'move',at:[75,82.5],within:1.4,who:[0]},{do:'wait',until:()=>MS.running,timeout:8},
      {do:'hold',spots:[[74,84],[66,66],[84,66],[84,84]],until:killed,timeout:150},{do:'extract'}]},
    /* all three feeds shot, so every team comes at full strength: this one takes heavy weapons */
    loud:{phases:[...cutLoud(0,[28,82]),...cutLoud(1,[70,32]),...cutLoud(2,[122,82]),{do:'push',at:[84,84]},{do:'move',at:[75,82.5],within:1.4,who:[0]},{do:'wait',until:()=>MS.running,timeout:8},
      {do:'hold',spots:[[74,84],[66,66],[84,66],[84,84]],until:killed,timeout:150},{do:'extract'}]},
    crowd:{need:['deck','jack'],expect:['win'],phases:[...crowd(),...cutLoud(0,[28,82]),...cutLoud(1,[70,32]),...cutLoud(2,[122,82]),{do:'push',at:[84,84]},{do:'move',at:[75,82.5],within:1.4,who:[0]},{do:'wait',until:()=>MS.running,timeout:8},
      {do:'hold',spots:[[74,84],[66,66],[84,66],[84,84]],until:killed,timeout:150},{do:'extract'}]},
    ignore:{phases:[cutFeed(0),cutFeed(1),cutFeed(2),...shutDown,{do:'extract'}],worse:['lost','time','wins']},
    lose:{immortal:true,phases:[{do:'hack',node:'WEST FEED'},{do:'unlink'},{do:'wait',timeout:150},{do:'extract'}]},
    vandal:vandalRun([cutFeed(0),cutFeed(1),cutFeed(2),...shutDown]),
  },
  cryo:{
    win:{phases:[{do:'push',at:[44,46]},...pod(59,18,'KITE'),{do:'push',at:[84,72]},...pod(99,74,'MOTH'),...spare3,{do:'push',at:[84,72]},{do:'push',at:[44,46]},...spare3,{do:'push',at:[44,46]},{do:'push',at:[24,46]},{do:'extract'}]},
    deep:{phases:[{do:'push',at:[44,46]},...pod(59,18,'KITE'),{do:'push',at:[84,72]},...pod(99,74,'MOTH'),{do:'push',at:[122,46]},...pod(144,46,'ECHO'),
      {do:'push',at:[122,46]},{do:'push',at:[84,72]},{do:'push',at:[44,46]},{do:'push',at:[24,46]},{do:'extract'}],limit:600},
    ignore:{phases:[...thaw,{do:'extract'}],worse:['lost','wins','rescued']},
    lose:{immortal:true,phases:[{do:'wait',timeout:220},{do:'extract'}]},
    vandal:vandalRun([...pod(99,74,'MOTH'),...pod(144,46,'ECHO')]),
  },
  warrens: {
    win: { phases: [
      {do:'push',at:[38,118]}, burn(0), {do:'push',at:[44,111.5],within:2.5}, {do:'push',at:[110,140]}, {do:'push',at:[192,126]}, burn(1),
      {do:'hold',name:'meet the crew',spots:[[192,122],[194,126],[193,117],[195,130]],until:()=>!hunted(85) || time>MS.boltAt-45,timeout:60}, {do:'push',at:[179.5,126],within:2.5},
      {do:'push',at:[110,140]}, {do:'push',at:[85,140]},
      {do:'link',uplink:'PIRATE TAP'},
      {do:'move',at:[85,116],who:[1,2,3]},
      {do:'hack',node:'DEN FLOODLIGHTS'},
      {do:'unlink'},
      {do:'move',at:[98,116]},
      { do: 'attack', name: 'wire', timeout: 120 },
      { do:'push', at:[150,92], within:8 }, { do:'push', at:[171,75], within:5 }, { do:'extract', name:'lot' },
    ] },
    lose: { immortal: true, limit: 300, phases: [
      { do: 'attack', name: 'wake the den', target: () => nearest(agents[0], people.filter((p) => !p.dead && p.fac === 'corp' && p.kind === 'militia')), until: () => people.some((p) => !p.dead && p.fac === 'corp' && p.alerted), timeout: 120 },
      burn(0), burn(1),
      {do:'holster'},
      { do: 'move', name: 'stand off', at: [30, 200.5], timeout: 120 },
      { do: 'wait', name: 'wire leaves', timeout: 120 },
      { do: 'extract', name: 'lot' },
    ] },
    ignore: { worse: ['lost', 'time'], phases: [
      burn(0), burn(1),
      { do: 'attack', name: 'straight at wire', timeout: 180 },
      { do: 'extract', name: 'lot' },
    ] },
    vandal: vandalRun([burn(0), burn(1), { do: 'attack', name: 'wire', timeout: 180 }]),
  },
  airfield: {
    win: { phases: [
      fireDiscipline(true),
      { do:'move',at:[76,150]}, {do:'wait',until:()=>!MS.inside}, fireDiscipline(false),
      { do:'attack', name:'okonkwo', until:killed, timeout:180 },
      { do:'push', at:[60,152] }, { do:'push', at:[44,164], within:8 }, { do:'push', at:[23,173], within:5 },
      { do:'hold', name:'hold the pad', spots:[[23,171],[26,175],[20,175],[25,170]], until:()=>!MS.padHot && !hunted(30), timeout:120 }, { do:'extract', name:'pad' },
    ] },
    lose: { immortal: true, phases: [{ do: 'wait', name: 'wheels up', timeout: 300 }, { do: 'extract', name: 'pad' }] },
    ignore: { expect: ['fail', 'dead'], phases: [
      { do: 'move', name: 'apron rd', at: [80, 150], walk: true, timeout: 90 },
      { do: 'attack', name: 'fire', until: killed, timeout: 120 },
      { do: 'extract', name: 'pad' },
    ] },
  },
};
// The contract suite rejects both unexpected failures and stale exceptions.
export const GAPS: Record<string, string> = {};
/* Needs no authoring, works on any contract: agents can't die, so a weak squad can't reach a terminal state having tested nothing */
export const VANDAL: BotPlan = { name: 'vandal', stay: true, phases: [
  { do: 'vandal', name: 'kill everyone' },
  { do: 'pickup', name: 'the case', id: 'case', until: () => MS.objs[0].st !== 'open' || !pickups.some((p) => p.id === 'case') },
  { do: 'extract', name: 'stand on the extract' },
] };
const EXPECT: Record<string, string[]> = { win: ['win'], lose: ['fail', 'dead'], softlock: ['fail'] };
const TERMINAL = ['win', 'fail', 'dead'];
function planOf(id: string, plan: string | BotPlan): BotPlan {
  if (typeof plan !== 'string') return plan;
  const p = BOTPLANS[id]?.[plan] || (plan === 'vandal' ? VANDAL : null);
  if (!p) throw new Error('no plan ' + plan + ' for ' + id);
  return { name: plan, ...p };
}
function applySquad(spec?: BotSquad) {
  if (spec === 'fresh' || spec === 'ledger') return;
  const list = typeof spec === 'string' ? SQUADS.find((s) => s.id === spec)?.agents : spec;
  if (typeof spec === 'string' && !list) throw new Error('no squad ' + spec);
  if (!list) return;
  SAVE.agents.forEach((rec: any, i: number) => {
    const s = (list as AgentSpec[])[i];
    rec.alive = rec.deploy = !!s; if (!s) return;
    rec.mods = { ...s.mods }; rec.slots = [s.w1, s.w2]; rec.gear = s.gear; rec.charges = s.gear ? GEAR[s.gear].charges || 0 : 0;
    rec.ammo = {}; for (const id of rec.slots) { const a = id && fullAmmo(id); if (a) rec.ammo[id] = a; }
  });
}

/* ---------------------------------------------------------------- state hash: any divergence in a run moves it */
const FNV = 0x811c9dc5;
const mix = (h: number, v: number) => Math.imul(h ^ (v | 0), 16777619);
const mixStr = (h: number, s: string) => { for (let i = 0; i < s.length; i++) h = mix(h, s.charCodeAt(i)); return h; };
function foldState(h: number) {
  for (const p of people) { h = mix(h, p.id); h = mix(h, p.x * 1000); h = mix(h, p.z * 1000); h = mix(h, p.hp * 100); h = mix(h, p.dead ? 1 : 0); h = mixStr(h, p.state || ''); }
  for (const c of cars) { h = mix(h, c.id); h = mix(h, c.x * 1000); h = mix(h, c.z * 1000); h = mix(h, c.hp * 100); h = mix(h, c.wreck ? 1 : 0); }
  for (const t of turrets) { h = mix(h, t.hp * 100); h = mix(h, t.dead ? 1 : 0); }
  h = mix(h, fires.length); h = mix(h, heat * 100); h = mix(h, time * 1000); h = mix(h, missionT * 1000);
  for (const v of Object.values(stats)) h = mix(h, v as number);
  for (const o of MS.objs) h = mixStr(h, o.st);
  return mix(h, rngState());
}

/* ---------------------------------------------------------------- the run */
const DT = 1 / 30, THINK = 0.25, TICKS_HUD = 15, TICKS_HASH = 30, FILM_EVERY = 10, FILM_GAP = 2, FILM_MAX = 400, AFTER_PLAN = 30;
let run: any = null, keepSave: any = null, frames: Frame[] = [];

function note(type: string, extra: any = {}) { run.events.push({ t: +missionT.toFixed(2), type, ...extra }); touch(); }
function touch() { const g = missionT - run.lastEv; if (g > run.longestGap.s) run.longestGap = { s: +g.toFixed(1), from: +run.lastEv.toFixed(1) }; run.lastEv = missionT; }

/* a frame of the run as the player sees it, without the DOM HUD. Everything that could reach the simulation is put back */
function capture(label: string) {
  const t0 = performance.now(), k = rngState(), cx = camT.x, cz = camT.z;
  render(); drawScanner();
  const gl = $('#gl') as HTMLCanvasElement, ov = $('#ov') as HTMLCanvasElement, scan = $('#scan') as HTMLCanvasElement, W = gl.width, H = gl.height;
  const cv = run.cv = run.cv || document.createElement('canvas');
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext('2d');
  g.drawImage(gl, 0, 0); g.drawImage(ov, 0, 0);
  g.drawImage(scan, 10, H - 194, 184, 184);
  const line = run.rec.id + ' ' + run.rec.plan + ' ' + Math.round(missionT) + 's ' + label + ' // ' + MS.objs.map((o: any) => o.id + ':' + o.st).join(' ') + ' // ' + (run.ph ? run.phName(run.pi) : 'end');
  g.font = '16px monospace'; g.fillStyle = '#000'; g.fillRect(0, 0, g.measureText(line).width + 12, 22); g.fillStyle = '#8fd'; g.textBaseline = 'middle'; g.fillText(line, 6, 11);
  frames.push({ t: +missionT.toFixed(1), label, url: cv.toDataURL('image/png') });
  setRngState(k); camT.x = cx; camT.z = cz;
  run.filmMs += performance.now() - t0;
}
function filmEvent(label: string, always = false) {
  if (!run.film) return;
  if (frames.length >= FILM_MAX || (!always && missionT - run.lastFilm < FILM_GAP)) { run.skipped++; return; }
  run.lastFilm = missionT; run.want = run.want ? run.want + '+' + label : label;
}
function watch() {
  const r = run;
  const sig = MS.objs.map((o: any) => o.id + ':' + o.st).join(' ');
  if (sig !== r.objSig) {
    for (const o of MS.objs) if (r.objSt[o.id] !== o.st) { if (r.objSt[o.id] !== undefined) { note('obj', { id: o.id, st: o.st }); filmEvent(o.id + '-' + o.st, true); } r.objSt[o.id] = o.st; r.rec.objectives.push({ t: +missionT.toFixed(1), id: o.id, st: o.st }); }
    r.objSig = sig;
  }
  for (const p of people) {
    if (p.dead) {
      if (r.seenDead.has(p.id)) continue;
      r.seenDead.add(p.id);
      if (p.fac === 'follower') r.rec.followersLost++;
      const vip = p === target || p === MS.vargaP || p === MS.courierOut;
      note(p.escaped ? 'escaped' : 'death', { kind: p.kind, id: p.id, ...(vip ? { vip: true } : {}) });
      filmEvent('death-' + p.kind, vip || p.kind === 'agent');
    } else if (p.alerted && (p.fac === 'corp' || p.fac === 'law') && !r.seenAlert.has(p.id)) {
      r.seenAlert.add(p.id);
      if (r.rec.firstAlert === null) r.rec.firstAlert = +missionT.toFixed(1);
      note('alert', { kind: p.kind, id: p.id });
      filmEvent('alert');
    }
  }
  if (stats.hacks > r.hacks) { r.hacks = stats.hacks; note('hack'); filmEvent('hack', true); }
  // followPath finds a pinned agent a new way, so this stays quiet unless that stops working: it warns, and stands in for a new order
  for (const a of agents) {
    const q = r.jog.get(a.id) || { x: a.x, z: a.z, s: 0 };
    if (a.dead || a.inCar || a.climb || a.link || !a.path?.length || Math.hypot(a.x - q.x, a.z - q.z) > 0.3) { q.x = a.x; q.z = a.z; q.s = 0; } else q.s += THINK;
    if (q.s >= 3) { a.path = null; q.s = 0; r.rec.warn.push(a.name + ' walked on the spot at ' + a.x.toFixed(1) + ',' + a.z.toFixed(1)); }
    r.jog.set(a.id, q);
  }
  // what the player reads in the log also counts as something happening
  const said = sayLog[sayLog.length - 1];
  if (said !== r.lastSay) { r.lastSay = said; touch(); }
  // an alerted, armed hostile that neither moves nor aims has lost the plot
  for (const p of people) {
    if (p.dead || p.inCar || !p.alerted || !p.armed || p.stun > 0 || (p.fac !== 'corp' && p.fac !== 'law')) continue;
    const q = r.idle.get(p.id) || { x: p.x, z: p.z, s: 0 };
    if (Math.hypot(p.x - q.x, p.z - q.z) > 0.05 || p.aim > 0.5) q.s = 0; else q.s += THINK;
    q.x = p.x; q.z = p.z; r.idle.set(p.id, q);
    if (q.s > r.rec.longestHostileIdle.s) r.rec.longestHostileIdle = { s: q.s, kind: p.kind, id: p.id, at: [+p.x.toFixed(1), +p.z.toFixed(1)], state: p.state };
  }
}
function fightBack() {
  const foes = liveFoes().filter((f) => f.alerted);
  for (const a of agents) {
    if (a.dead || a.inCar) continue;
    if (a.gear === 'medikit' && !a.gearUsed && a.hp < a.maxHp * 0.45) { a.gearUsed = true; a.healT = 2; }
    const f = nearest(a, foes); if (f && dist(a, f.x, f.z) < 30) pickWeapon(a, f);
  }
}
function think() {
  const r = run, [sx, sz] = squadCenter();
  camT.set(sx, 0, sz);
  if (r.plan.immortal) undying();
  if (r.holstered) for (const a of agents) a.cur = a.slots.length; // an empty hand
  watch();
  if (r.pi >= r.phases.length) {
    if (missionT - r.planEnd > AFTER_PLAN) stuck({ name: 'end of plan', do: 'wait' } as Phase, r.pi, AFTER_PLAN);
    return;
  }
  if (!r.stay && MS.objs[0].st === 'fail' && r.ph.do !== 'extract') { const i = r.phases.findIndex((p: Phase) => p.do === 'extract'); enterPhase(i); }
  const ph: Phase = r.ph, elapsed = missionT - r.t0;
  if ((ph.until && ph.until()) || PHASES[ph.do](ph, r.st, elapsed)) { enterPhase(r.pi + 1); return; }
  if (elapsed > (ph.timeout ?? (ph.t != null ? ph.t + 1 : DEFAULT_TIMEOUT[ph.do]))) stuck(ph, r.pi, elapsed);
  watcher?.();
  if (!r.holstered) fightBack();
}
function stuck(ph: Phase, i: number, after: number) {
  run.rec.stuckPhase = { phase: ph.name || ph.do, do: ph.do, index: i, after: +after.toFixed(1), t: +missionT.toFixed(1) };
  run.halted = true;
}
function enterPhase(i: number) {
  const r = run, now = +missionT.toFixed(1);
  if (r.rec.phases.length) r.rec.phases[r.rec.phases.length - 1].t1 = now;
  if (jacker) { jacker.cur = Math.max(0, jacker.slots.findIndex((id: string) => id && id !== 'jack')); jacker = null; }
  for (const a of agents) a.ftarget = null;
  r.pi = i; r.ph = r.phases[i]; r.st = {}; r.t0 = missionT;
  if (!r.ph) { r.planEnd = missionT; return; }
  r.rec.phases.push({ name: r.phName(i), do: r.ph.do, t0: now, t1: null });
  if (r.stopAt && (r.ph.name === r.stopAt || r.ph.do === r.stopAt)) { r.stoppedAt = r.stopAt; r.halted = true; }
}
function begin(id: string, planArg: string | BotPlan, opts: RunOpts, stopAt?: string) {
  release();
  const plan = planOf(id, planArg), def = MISSIONS.find((m) => m.id === id);
  if (!def) throw new Error('no contract ' + id);
  const spec = opts.squad ?? plan.squad ?? 'ledger', sd = opts.seed ?? 1;
  const phases = plan.stay || plan.phases.some((p) => p.do === 'extract') ? plan.phases : [...plan.phases, { do: 'extract' } as Phase];
  let ledger: Ledger | null = null, short: any = null;
  if (spec === 'ledger' && !opts.save) try { ledger = squadFor(id, plan); } catch (e) { short = e; }
  keepSave = SAVE; setSAVE(opts.save ?? (ledger ? ledger.save : freshSave())); applySquad(spec);
  if (opts.heat) SAVE.heat = opts.heat;
  if (opts.hired) SAVE.hired = { ...opts.hired };
  setFastEnd(true); setPause(false); frames = []; jacker = watcher = null;
  seed(sd);
  const name = plan.name || 'custom';
  run = {
    plan, phases, stay: !!plan.stay, limit: opts.limit ?? plan.limit ?? 900, film: !!opts.film, stopAt, halted: false, cv: null,
    phName: (i: number) => { const p = phases[i]; return p ? p.name || p.do : 'end of plan'; },
    pi: -1, ph: null, st: {}, t0: 0, planEnd: 0, tick: 0, nextThink: 0, nextFilm: 0, want: '', lastFilm: -99, skipped: 0, filmMs: 0, simMs: 0, botMs: 0,
    hash: FNV, objSig: '', objSt: {}, seenDead: new Set<number>(), seenAlert: new Set<number>(), hacks: 0, lastSay: null, hurt: 0, hp: new Map(), idle: new Map(), jog: new Map(), lastEv: 0, longestGap: { s: 0, from: 0 }, events: [], vandalLeft: null, error: null,
    rec: { id, plan: name, seed: sd, squad: typeof spec === 'string' ? spec : 'custom', result: '', pass: false, t: 0, objectives: [], firstAlert: null, peakHeat: 0, agentsLost: 0, stats: null, longestGap: { s: 0, from: 0 }, longestHostileIdle: { s: 0 }, stuckPhase: null, finalPositions: null, say: [], hash: 0, warn: [], error: null, phases: [], events: [], frames: 0, framesSkipped: 0, ms: null, worse: plan.worse, followersLost: 0 } as RunRecord,
  };
  // a contract whose setup throws fails its run like one that throws later
  try { if (short) throw short; startMission(def); enterPhase(0); } catch (e: any) { run.error = String(e && e.stack || e); run.halted = true; }
}
function advance() {
  const r = run;
  try {
    while (state === 'play' && !r.halted) {
      if (missionT >= r.limit) { stuck(r.ph || ({ name: 'end of plan', do: 'wait' } as Phase), r.pi, missionT - r.t0); break; }
      const a = performance.now();
      if (time >= r.nextThink) { r.nextThink = time + THINK; think(); if (r.halted) break; }
      for (const a of agents) { const hp = Math.max(0, a.hp) / a.maxHp, was = r.hp.get(a) ?? 1; if (hp < was) r.hurt += was - hp; r.hp.set(a, hp); }
      if (r.tick % TICKS_HUD === 0) { hudTick(); drawScanner(); }
      if (r.tick % TICKS_HASH === 0) r.hash = foldState(r.hash);
      const b = performance.now();
      r.botMs += b - a;
      if (beams.length) setBeams([]);
      simStep(DT); noiseTick(DT); if (shake > 0) setShake(Math.max(0, shake - DT * 2.5));
      r.simMs += performance.now() - b;
      r.tick++;
      if (r.film) {
        if (missionT >= r.nextFilm) { capture(r.nextFilm === 0 ? 'start' : 'tick'); r.nextFilm += FILM_EVERY; }
        if (r.want && frames.length < FILM_MAX) { const w = r.want; r.want = ''; capture(w); }
      }
    }
  } catch (e: any) { r.error = String(e && e.stack || e); r.halted = true; }
}
function finish(): RunRecord {
  const r = run, rec: RunRecord = r.rec, ended = state !== 'play', live = agents.filter((a) => !a.dead);
  try { if (MS.objs) watch(); if (r.film && !r.error) capture('end'); } catch (e: any) { r.error = r.error || String(e && e.stack || e); }
  touch();
  rec.t = +missionT.toFixed(1);
  rec.result = r.error ? 'error' : ended ? MS.end.res : 'timeout';
  if (!ended && !r.error) rec.finalPositions = finalPositions();
  if (!ended) { try { endMission('abort'); } catch (e: any) { r.error = r.error || String(e && e.stack || e); rec.result = 'error'; } }
  const expect = r.plan.expect || EXPECT[rec.plan] || TERMINAL;
  rec.pass = !r.error && rec.result !== 'timeout' && expect.includes(rec.result);
  rec.error = r.error; rec.hurt = +r.hurt.toFixed(2); rec.peakHeat = Math.round(heatPeak); rec.agentsLost = agents.length - live.length; rec.stats = { ...stats, asset: MS.asset, rescued: MS.rescued?.length, charges: agents.reduce((n, a) => n + (a.charges || 0), 0), cash: SAVE.cash };
  rec.longestGap = r.longestGap; rec.events = r.events;
  rec.say = sayLog.slice(-30).map((m) => [+m.t.toFixed(1), m.msg]);
  if (r.vandalLeft !== null) (rec as any).vandalLeft = r.vandalLeft;
  if (rec.plan === 'win' && rec.result === 'win' && rec.t < 90) rec.warn.push('rush: won in ' + Math.round(rec.t) + ' s');
  let h = r.hash;
  try { h = foldState(h); } catch (e) { /* the world was the thing that broke, already recorded */ }
  h = mixStr(h, rec.result); if (MS.end) { h = mix(h, MS.end.total); h = mix(h, SAVE.cash); }
  for (const m of sayLog) h = mixStr(h, m.msg);
  rec.hash = h >>> 0;
  rec.frames = frames.length; rec.framesSkipped = r.skipped;
  const sim = Math.max(1, missionT), total = r.simMs + r.botMs;
  rec.ms = { total: Math.round(total), sim: Math.round(r.simMs), bot: Math.round(r.botMs), film: Math.round(r.filmMs), perSimS: +(total / sim).toFixed(2), botPerSimS: +(r.botMs / sim).toFixed(2) };
  release();
  return rec;
}
function finalPositions() {
  const t = mainTarget(), at = (e: any) => [+e.x.toFixed(1), +e.z.toFixed(1)];
  return { squad: agents.map((a) => ({ name: a.name, at: at(a), hp: Math.round(a.hp), dead: a.dead, inCar: !!a.inCar, path: a.path ? a.path.length : 0, link: a.link ? a.link.label : null })),
    target: t ? { at: at(t), dead: !!t.dead, wreck: !!t.wreck, fac: t.fac, inCar: !!t.inCar } : null, hostiles: liveFoes().filter((f) => f.alerted).length };
}
/* puts the player's save back. Called after every run, and by whoever used runTo when they are finished with it */
export function release() {
  if (!keepSave) return;
  if (state === 'play') endMission('abort');
  setSAVE(keepSave); store(); keepSave = null; run = null; setFastEnd(false);
}
/** Plays a contract to the end on one seed and returns its record. A plan is a name from BOTPLANS, 'vandal' or a plan object. */
export function runPlan(id: string, plan: string | BotPlan = 'win', opts: RunOpts = {}): RunRecord {
  begin(id, plan, opts);
  advance();
  return finish();
}
/** Plays up to the start of a phase, by name or kind, then leaves the mission paused there for a test to look around. Ends with release(). */
export function runTo(id: string, phase: string, plan: string | BotPlan = 'win', opts: RunOpts = {}) {
  begin(id, plan, opts, phase);
  advance();
  const r = run, reached = r.stoppedAt === phase;
  if (!reached || r.error || state !== 'play') { const rec = finish(); return { reached: false, record: rec }; }
  const [sx, sz] = squadCenter();
  camT.set(sx, 0, sz);
  setPause(true);
  return { reached: true, phase, t: +missionT.toFixed(1), objectives: r.rec.objectives, hash: foldState(r.hash) >>> 0 };
}
export const botApi = { run: runPlan, runTo, release, squadFor, BOTPLANS, GAPS, NEEDS, VANDAL, mainTarget,
  planNames: (id: string) => [...Object.keys(BOTPLANS[id] || {}).filter((k) => k !== 'vandal'), 'vandal'],
  frameCount: () => frames.length, takeFrames: (from: number, n: number) => frames.slice(from, from + n) };
