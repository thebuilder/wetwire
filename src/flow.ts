import { $, R, Rpick, clamp, lerp } from './core';
import { WORLD } from './world_head';
import { LEVEL, RN, inPlay } from './layout';
import { loadWorld, placeBed } from './world_load';
import { camT, playBed, playMusic, playSet } from './engine';
import { GEAR, RESEARCH, SAVE, WEAPONS, ammoCost, chargeCost, fullAmmo, mkRec, refill, researchUnlocked, store, unlocksOf, HEAT_NAMES, tierOf } from './campaign';
import { MS, agents, clearMission, heat, heatPeak, lastCombat, missionT, mkCar, people, setAgents, setMS, setMissionT, setObj, setState, setTarget, spawnCiv, spawnFlyers, state, stats, target, time } from './setup';
import { squadCenter } from './sim';
import { setHack } from './commands';
import { holdFire, setHoldFire } from './input';
import { extractPos, locatorPos } from './hud';
import { DEBRIEF, planDef, setDEBRIEF, setPlanDef, showTerminal, tStatus } from './pages';
import { setPause } from './tactical';
import { endTutorial } from './tutorial';

/* ================================================================ mission flow */
export function updateMission(dt) {
  setMissionT(missionT + (dt));
  const alive = agents.filter((a) => !a.dead);
  if (!alive.length) { endMission('dead'); return; }
  const k = MS.objs[0];
  if (k.st !== 'open') {
    let at;
    if (WORLD.kind === 'city') { const [px, pz] = WORLD.padC; at = !MS.padHot && alive.every((a) => !a.inCar && Math.abs(a.x - px) < 5.5 && Math.abs(a.z - pz) < 5.5);
      if (at && MS.def.id === 'halden' && k.st === 'done' && !(target && !target.dead && target.fac === 'follower' && Math.abs(target.x - px) < 6.5 && Math.abs(target.z - pz) < 6.5)) at = false; }
    else { const v = MS.van, [ex, ez] = extractPos(); at = alive.every((a) => a.inCar === v || (!a.inCar && Math.hypot(a.x - ex, a.z - ez) < 6.5)); }   // a wrecked van is no ride home, the squad walks back up the road
    if (at) { setObj('out', k.st === 'done' ? 'done' : 'fail'); endMission(k.st === 'done' ? 'win' : 'fail'); return; }
  }
  // locator: the target (then the extraction point) pulses on the scanner, faster as the squad closes in
  const lp = locatorPos();
  if (lp) {
    MS.pingT = (MS.pingT == null ? 0.6 : MS.pingT) - dt;
    if (MS.pingT <= 0) { const sc = squadCenter(), d = Math.hypot(lp.p[0] - sc[0], lp.p[1] - sc[1]); MS.pingT = clamp(1.1 + d / 32, 1.1, 4.5); MS.pingAt = time; }
  }
  const combat = time - lastCombat < 8;
  if (!playSet('sneak', combat ? 2 : MS.alarm > 0 || heat > 15 ? 1 : 0)) playMusic(combat ? 'danger' : 'infiltration', combat ? 0.4 : 2.5);
  playBed(placeBed());   // again here for sound switched on mid-mission
}
// a test that runs mission after mission reads MS.end and starts the next run itself
let fastEnd = false;
export function setFastEnd(v: boolean) { fastEnd = v; if (v) clearTimeout(MS?.endTimer); }
export function endMission(res) {
  if (state !== 'play') return;
  endTutorial(res === 'win');
  setPause(false); $('#tip').hidden = true;
  setState(res === 'win' ? 'won' : 'lost');
  setHack(false); setHoldFire(false);
  $('#missionMenu').close();
  playMusic(res === 'win' ? 'complete' : 'failed', 0.3);
 
  const L = settle(res);
  // A reload at the retry prompt must not commit casualties or keep pickups.
  const retry = res==='fail' || res==='dead' ? MS.checkpoint : null;
  store(retry ? retry.company : SAVE);
  MS.end = { res, ...L };
  if (!fastEnd) MS.endTimer = window.setTimeout(() => showEnd(res, L, retry), res === 'win' ? 1400 : res === 'abort' ? 400 : 2200);
}
export const fmt = (n) => Math.round(n).toLocaleString('en-US');
/* Everyone alive goes out full again, billed in the ledger. What the money doesn't cover stays empty, and the squad screen can still refill it. */
function restock(add, rows, funds) {
  let bill = 0; const short = new Set();
  for (const r of SAVE.agents) if (r.alive) {
    for (const id of r.slots) if (id) { const k = ammoCost(r, id); if (!k) continue; if (bill + k <= funds) { bill += k; refill(r, id); } else short.add(WEAPONS[id].name); }
    const k = chargeCost(r); if (k) { if (bill + k <= funds) { bill += k; r.charges = GEAR[r.gear].charges; } else short.add(GEAR[r.gear].name); }
  }
  if (bill) add('Restock // ammo and charges', -bill);
  if (short.size) rows.push(['No funds to restock // ' + [...short].join(', '), 0]);
}
function settle(res) {
  const def = MS.def, rows = [];
  let total = 0;
  const add = (t, v) => { rows.push([t, v]); total += v; };
  if (res === 'win') {
    const repeat = !!SAVE.done[def.id];
    add(repeat ? 'Contract fee (repeat)' : 'Contract fee', Math.round(def.reward * (repeat ? 0.25 : 1)));
    // Bonuses are for the first time through.
    const bonus = (t, v, earned = true) => repeat ? 0 : earned ? add(t, v) : rows.push([t.includes(' //') ? t.replace(' //', ' missed //') : t + ' missed', 0, v]);
    const ops = SAVE.ops ??= {};
    const award = (key, text) => {
      if (!ops[key]) { ops[key] = true; MS.asset = text; }
    };
    if (def.id === 'courier' && !stats.civ && !stats.cops && heatPeak < 20) award('dock', '2 dock riflemen will join you on a later job.');
    if (def.id === 'halden') {
      const clean = target.hp === target.maxHp && !stats.hostiles && !stats.civ && !stats.cops;
      if (clean) award('pass', 'Halden’s pass opens the archive service door.');
      bonus('Bloodless extraction', 2000, clean);
    }
    if (def.id==='deadair') {
      const freed = SAVE.agents.find(r=>r.captive);
      if (freed) {
        freed.alive=true; freed.captive=false;
        freed.slots=['pistol',null]; freed.ammo={pistol:fullAmmo('pistol')};
        freed.gear=null; freed.charges=0;
        rows.push([freed.name+' released',0]);
      }
    }
    if (def.id === 'deadair' && !MS.lockdown) award('tap', 'TAP 7 bypasses airfield security.');
    if (def.id === 'archive') {
      for (const item of MS.cases.slice(1)) bonus('Side vault', 2000, !!item.carrier && !item.carrier.dead);
      if (MS.cases[2].carrier && !MS.cases[2].carrier.dead) award('manifest', 'Pod codes halve thaw time.');
    }
    if (def.id === 'cryo') for (const name of MS.rescued) {
      if (ops[name]) continue;
      const rec: any = mkRec(name,name==='MOTH'?'f':'m'), gun = people.find(p=>p.sleeper && p.name===name)?.weapon;
      rec.deploy=false;
      if (gun) { rec.slots=[gun,null]; rec.loot=[gun]; rec.ammo={[gun]:fullAmmo(gun)}; }
      SAVE.agents.push(rec);
      ops[name]=true;
      rows.push([name+' joins the squad',0]);
    }
    if (def.id === 'courier') bonus('False manifest // silent handoff', 1800, !!MS.delivered && stats.shots === 0 && !stats.civ);
    if (WORLD.kind === 'compound') bonus('Silent bonus // no alarm', 2500, MS.alarm < 2);
    if (WORLD.kind === 'city' && LEVEL.police !== false) bonus('Low profile bonus // stayed CALM', 3000, heatPeak < 20 && !stats.cops);
    if (WORLD.kind === 'city' && LEVEL.police === false && LEVEL.civs !== 0) bonus('Clean job // no civilian casualties', 2500, !stats.civ);
    if (def.id === 'severance') bonus('Silent bonus // all feeds hacked', 4000, MS.feeds.every((f) => f.silent));
    if (['archive', 'cryo'].includes(def.id)) bonus('Silent bonus // no lockdown', 4000, !MS.lockdown);
  }
  if (stats.civ > 0) add('Civilian casualties x' + stats.civ + ' // cleanup', -150 * stats.civ);
  const was = SAVE.heat || 0, loud = Math.max(heatPeak, MS.alarm >= 2 ? 50 : 0);
  SAVE.heat = Math.round(clamp(was - (res === 'abort' ? 0 : 10) + stats.civ * 3 + stats.cops * 5 + [0, 10, 20, 30][tierOf(loud)], 0, 100));
  if (stats.cops > 0) add('Officers down x' + stats.cops + ' // settlements', -400 * stats.cops);
  const lost = [];
  const labs: string[] = [];
  const bought: Record<string, number> = {};   // paid-for weapons the squad came with, whoever carries them home
  for (const { rec: r } of agents) for (const id of r.slots) if (id && !r.loot?.includes(id)) bought[id] = (bought[id] || 0) + 1;
  for (const a of agents) {
    const r = a.rec;
    if (a.dead) {
      r.alive=false; r.deploy=false;
      if (a.captured && !SAVE.agents.some(o=>o.captive)) {
        r.captive=true;
        rows.push([r.name+' held // Dead Air',0]);
      } else {
        r.fell='KIA '+def.code;
        lost.push(r.name);
      }
      continue;
    }
    if (a.hp<=50 && r.look) r.look.scar=true;
    if (res==='win' && !SAVE.done[def.id]) {
      const traits = r.traits ??= [];
      const earned = [a.hp<=50 && 'Survivor', !stats.shots && a.hacks && 'Ghost',
        a.kills>=3 && 'Steady hands'].find(t=>t && !traits.includes(t));
      if(earned && traits.length<2) {
        traits.push(earned);
        const aliases = {Survivor:['REVENANT','ASH','NINE'],Ghost:['STATIC','FADE','NULL'],'Steady hands':['SIGHT','HAWK','PIN']};
        r.callsign ??= aliases[earned].find(n=>!SAVE.agents.some(o=>o.callsign===n || o.name===n));
        rows.push([r.name+' // '+earned,0]);
      }
    }
    // What came off a body has no papers. It works, but nobody buys it back.
    r.loot = a.slots.filter(id => id && !(bought[id]-- > 0));
    // A captured laser goes to the lab, which puts it in the armoury. Whoever carried it gets back what they set out with.
    const left = r.slots;
    r.slots = a.slots.map((id, i) => {
      if (!r.loot.includes(id) || WEAPONS[id].kind !== 'beam') return id;
      labs.push(id);
      return left[i] !== id && (left[i] === 'pistol' || bought[left[i]]-- > 0) ? left[i] : null;
    });
    if (!r.slots.some(Boolean)) r.slots[0] = 'pistol';
    r.loot = r.loot.filter(id => !labs.includes(id));
    const am: any = {}; for (const id of r.slots) if (id && a.ammo[id]) { const w = WEAPONS[id], mx = w.mag * (w.mags || 1); am[id] = { mag: Math.min(a.ammo[id].mag, w.mag), res: Math.max(0, Math.min(a.ammo[id].res, mx - Math.min(a.ammo[id].mag, w.mag))) }; } r.ammo = am;
    r.charges = a.charges; r.kills += a.kills || 0; r.missions++;
    if (r.gear === 'medikit' && a.gearUsed) r.gear = null;
  }
  // The squad brings the fallen home, with any paid kit that nobody else is carrying. With nobody left to do it, the kit stays out there.
  const home = agents.some(a=>!a.dead);
  for (const a of agents) if (a.dead && !a.rec.captive) {
    const r = a.rec;
    r.slots = r.slots.map(id => home && id && !r.loot?.includes(id) && bought[id]-- > 0 ? id : null);
    r.loot = [];
    if (!home || (r.gear==='medikit' && a.gearUsed)) r.gear = null;
  }
  for (const r of SAVE.agents) if (r.alive) for (const id of r.slots) if (id && WEAPONS[id].ammo === 0) refill(r, id);   // free to reload, so nobody has to ask
  const hadResearch = researchUnlocked();
  if (res === 'win') SAVE.done[def.id] = true;
  if (res === 'win') for (const id of unlocksOf(def)) if (!SAVE.avail.includes(id)) { SAVE.avail.push(id); MS.captured.push(id); }
  restock(add, rows, Math.max(0, SAVE.cash + total));
  const R0 = SAVE.res || (SAVE.res = { done: {}, active: null, left: 0 });
  if (R0.active && res !== 'abort') {
    R0.left--;
    if (R0.left <= 0) { const x = RESEARCH.find((y) => y.id === R0.active); R0.done[x.id] = true; R0.active = null; if (x.unlock && !SAVE.avail.includes(x.unlock)) SAVE.avail.push(x.unlock); rows.push(['Research complete // ' + x.name, 0]); MS.researched = x.name; }
  }
  SAVE.cash = Math.max(0, SAVE.cash + total);
  return { rows, total, lost, heat: [was, SAVE.heat], captured: MS.captured.slice(), unlockedResearch: !hadResearch && researchUnlocked() };
}
function showEnd(res, L, retry) {
  $('#hud').hidden = true;
  const t = Math.floor(missionT);
  const rows = [['Time', Math.floor(t / 60) + 'm ' + (t % 60) + 's'], ['Agents lost', agents.filter(a=>a.dead).length + ' / ' + agents.length], ['Hostiles down', stats.hostiles], ['Civilian casualties', stats.civ]];
  if (WORLD.kind === 'city') rows.push(['Officers down', stats.cops], ['Peak heat', Math.round(heatPeak)]);
  else rows.push(['Alarm raised', MS.alarm >= 2 ? 'YES' : 'NO'], ['Reinforcements', MS.reinfSent ? 'YES' : 'NO']);
  if (L.heat[0] || L.heat[1]) rows.push(['Company heat', L.heat[0] + ' > ' + L.heat[1] + ' ' + HEAT_NAMES[tierOf(L.heat[1])]]);
  rows.push(['Minds jacked', stats.jacked], ['Network hacks', stats.hacks], ['Shots fired', stats.shots]);
  const bits = [];
  if (L.unlockedResearch) bits.push('*Research unlocked.* Projects take one mission.');
  if (res === 'win' && MS.def.win) bits.push(MS.def.win);
  else if (res === 'win') bits.push({ compound: 'Rusk is dead and the north road is quiet.', courier: 'The case is ours. Meridian\'s limo specs show a military-grade exploit in their armour systems.', halden: 'Dr. Halden is in a Kessel lab. Her optics work is already on the bench.', varga: 'Varga is gone. Meridian will need a new executive.' }[MS.def.id]);
  if (res === 'fail' && MS.def.fail) bits.push(MS.def.fail);
  else if (res === 'fail') bits.push(MS.def.id === 'halden' ? 'Dr. Halden did not make it. No fee.' : MS.def.id === 'courier' ? 'The data reached Meridian. No fee, but the squad came home.' : 'The target got away. No fee, but the squad came home.');
  if (res === 'abort') bits.push('Recalled before the job was done.');
  if (res === 'dead') bits.push(agents.some(a=>a.captured)?'No one made it back. Tap the relay in Dead Air to free the captive.':'Every agent flatlined. Their weapons stayed in the field.');
  if (MS.asset) bits.push('*' + MS.asset + '*');
  if (L.lost.length && res !== 'dead') bits.push('Lost: ' + L.lost.join(', ') + '. Kessel can rebuild them.');
  if (MS.researched) bits.push('*Research complete: ' + MS.researched + '.*');
  if (L.captured.length) bits.push('*Captured tech, now in the armoury: ' + L.captured.map((id) => WEAPONS[id].name).join(', ') + '.*');
  setDEBRIEF({ res, retry,
    title: { win: MS.def.id==='severance' ? 'Campaign complete' : 'Contract complete', fail: MS.def.fail ? 'Contract failed' : 'Target escaped', dead: agents.some(a=>a.captured)?'Squad lost':'Squad flatlined', abort: 'Contract aborted' }[res], sub: 'Contract ' + MS.def.code + ' // ' + MS.def.region,
    rows, ledger: L.rows.length ? L.rows : [['No fee', 0]], total: L.total, text: bits.join(' ') });
  if (res === 'win' && planDef === MS.def) setPlanDef(null);
  setupAttract();
  tStatus(retry ? 'ENTER TO RESTART' : res === 'win' ? 'TEAM RECOVERED // FEE PAID' : 'TEAM RECOVERED', res === 'win' ? '' : 'warn');
  showTerminal('debrief');
}

/* ================================================================ attract mode (behind the menus) */
export function setupAttract() {
  setMS({ def: null, objs: [{ id: 'kill', st: 'open' }], captured: [], ledger: [], alarm: 0 });
  clearMission(); setAgents([]); setTarget(null);
  loadWorld('downtown', 'smog');
  for (let i = 0; i < 130; i++) spawnCiv();
  const carNodes = RN.nodes.map((n, i) => i).filter((i) => RN.nodes[i].adj.length && inPlay(RN.nodes[i].x, RN.nodes[i].z, -20));
  for (let i = 0; i < 20; i++) { const c = mkCar(R() < 0.18 ? 'van' : 'sedan', Rpick(carNodes)); c.x = lerp(c.x, c.tx, R()); c.z = lerp(c.z, c.tz, R()); }
  spawnFlyers(16);
  camT.set(LEVEL.bounds[2] * 0.45, 0, LEVEL.bounds[3] * 0.55);
  setState('menu');
}
