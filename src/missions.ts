import { column, fixture, stock } from './siege';
import { $, U, R, Rpick, Rr, angDiff, lerp } from './core';
import { WORLD } from './world_head';
import { pedPos, randomPed } from './layout';
import { spawnP } from './models';
import { findPath, nearestOpen, sfx } from './engine';
import { MISSIONS, SAVE, WEAPONS, store } from './campaign';
import { MS, SKINS, agents, lastCombat, militia, mkCarAt, mkPerson, people, renderObjs, setObj, setTarget, spawnCiv, target, time } from './setup';
import { alertNpc, enterTower, explode, followPath, say, spawnCorp, squadCenter, updateEntering } from './sim';
import { fmt } from './flow';
import { addFire } from './chaos';

/* ================================================================ mission scripts
   A contract can register SCRIPTS[id] = { setup(def, L), update(dt) } to add its own cast and timeline on top of
   the shared city setup (civilians, traffic, turrets). New contracts go here. */
export const SCRIPTS: any = {};
MISSIONS.push(
  { id: 'warrens', code: '0419', title: 'The Warrens', region: 'Harrow Bay // the Warrens', world: 'city', level: 'warrens', weather: 'rain', reward: 16000, max: 4, need: 'varga', unlock: 'flamer',
    spot: 'boss', spotLabel: 'WIRE', targetMsg: 'BURN BOTH STASHES // THAT BRINGS WIRE OUT', killMsg: 'WIRE ODUYA IS DEAD', extractMsg: 'GET TO THE PICKUP LOT',
    brief: 'Burn *both stashes* to bring *Wire Oduya* out of his bunker. Kill him before he goes back in. Reach the pickup lot.',
    intel: ['The stashes are at the *west* and *east* ends', 'Shoot the *pink lamp*, or hack it', 'Wire keeps *supplies* beside his stashes', 'Watch for *flamers* in the lanes', '*Pirate Tap* triggers a flash at the west breach', 'Stray shots ignite *fuel drums*', 'No police. Heat has no effect', 'Gunfire draws *more crews*', 'Kill Wire to unlock the *flamer*'],
    threat: 'Gangs with Uzis, shotguns and flamers',
    win: 'Wire is dead and the Warrens have gone quiet. His flamers are on our shelves.', fail: 'Wire slipped away into the Warrens. No fee.' },
  { id: 'airfield', code: '0421', title: 'Chairman Okonkwo', region: 'Meridian airfield', world: 'city', level: 'airfield', weather: 'clear', reward: 20000, max: 4, need: 'bridge',
    spot: 'target', spotLabel: 'OKONKWO', targetMsg: 'TARGET: CHAIRMAN OKONKWO // TERMINAL, THEN THE VTOL PAD', killMsg: 'CHAIRMAN OKONKWO IS DEAD', extractMsg: 'GET TO THE PICKUP PAD WEST OF THE TERMINAL',
    brief: 'Kill *Chairman Okonkwo* before takeoff. Extract west of the terminal.',
    intel: ['Out at *0:45*, boards at *2:00*. Alarms rush him', 'Hack the *control tower* to delay takeoff *60s*', 'Use *rockets*, fire or a military hack against the armoured VTOL', 'Chain reaction at the *east fuel farm*', 'Turrets cover the *pad*. Cameras face the terminal entrance'],
    threat: 'Meridian laser teams, four turrets and cameras',
    win: 'Okonkwo is dead on his own runway. Meridian is leaderless.', fail: 'The VTOL cleared the city. Okonkwo is out of reach.' },
);
const GANG = [[0.3, 0.08, 0.06], [0.22, 0.2, 0.08], [0.12, 0.12, 0.14], [0.35, 0.22, 0.05]];
function ganger(x, z, weapon, o) { return militia(x, z, weapon, Object.assign({ color: Rpick(GANG), rim: [1, 0.55, 0.15], coat: 1, hp: 60, maxHp: 60 }, o)); }

/* ---------------------------------------------------------------- the Warrens */
const CREWS = [4, 4, 5, 7, 9];
/* one street's worth of gangers, arriving together */
function crew(n: number, from?: number[]) {
  const [cx, cz] = squadCenter();
  let at = from || [0, 0], k = 0;
  if (!from) do { const [seg, s] = randomPed(); at = pedPos(seg, s); k++; } while (k < 40 && (Math.hypot(at[0] - cx, at[1] - cz) < 42 || Math.hypot(at[0] - cx, at[1] - cz) > 80));
  for (let i = 0; i < n; i++) {
    const [x, z] = nearestOpen(at[0] + (i % 3 - 1) * 2, at[1] + Math.floor(i / 3) * 2, 5) || at;
    alertNpc(ganger(x, z, i % 5 === 0 && n > 4 ? 'flamer' : Rpick(['uzi', 'shotgun']), {}), cx, cz, 'heard');
  }
}
SCRIPTS.warrens = {
  setup(def, L) {
    for (const p of people) if (p.kind === 'civ') { p.color = Rpick([[0.22, 0.16, 0.1], [0.14, 0.15, 0.16], [0.25, 0.08, 0.06], [0.1, 0.16, 0.14], [0.2, 0.2, 0.12]]); }
    const D = WORLD.den;
    WORLD.nodes.push({type:'control',level:'civil',x:99,z:116,y:1.2,label:'DEN FLOODLIGHTS',action:'FLASH',fx:'BLIND DEN GUARDS',duration:'10s',
      onHack(){
        for(const p of people) if(!p.dead && p.fac==='corp' && Math.hypot(p.x-110,p.z-118)<19) p.stun=10;
        for(const l of WORLD.lights) if(Math.hypot(l.x-110,l.z-118)<19) l.off=10;
        say('DEN BLINDED // 10S','');
      }});

    stock(4);
    MS.stashes = WORLD.stashes.map(({ x, z, bulb }, far) => {
      const stash = fixture('Stash', x, 2.9, z, bulb, 'OVERLOAD', 'BURN IT', () => {
        if (stash.offline) return;
        stash.offline = true; stash.dead = stash.node.dead = true;
        explode(x, z, 6, 90, null, true); for (const [dx, dz] of [[-2, 0], [2, 0], [0, 2]]) addFire(x + dx, z + dz, 1.8, 45, null);
        const n = MS.stashes.filter((q) => q.offline).length;
        if (n < 2) { const next = MS.stashes.find((q) => !q.offline); setTarget({ x: next.x, z: next.z, marker: 'STASH' }); say('STASH BURNING // THE OTHER ONE IS ACROSS THE DISTRICT', 'warn'); }
        MS.objs[0].text = n < 2 ? 'Burn the stashes 1/2' : 'Kill Jax "Wire" Oduya'; renderObjs();
        if (n < 2) return;
        if (MS.gangCalled) MS.crewAt = Math.min(MS.crewAt, time + 12);
        setTarget(ganger(D.boss[0], D.boss[1], 'uzi', { boss: true, holdPost: true, hp: 220, maxHp: 220, mag: 50, color: [0.45, 0.08, 0.3], coat: 2, scale: 1.12, yaw: 0, postYaw: 0 }));
        MS.boltAt = time + 85;
        say('WIRE IS OUT OF THE BUNKER', 'bad');
      });
      for (const [i, w] of ['uzi', 'shotgun', 'uzi'].slice(far).entries()) { const [gx, gz] = nearestOpen(x + [-4, 4, 0][i], z + [2, -3, 6][i], 4) || [x, z]; ganger(gx, gz, w, { tactical: true, yaw: Rr(-1, 1), postYaw: Rr(-1, 1) }); }
      return stash;
    });
    setTarget({ x: MS.stashes[0].x, z: MS.stashes[0].z, marker: 'STASH' });
    D.posts.map(([x, z]) => nearestOpen(x, z, 4) || [x, z]).forEach(([x, z], i) => ganger(x, z, i < 2 ? 'flamer' : i % 2 ? 'shotgun' : 'uzi', { tactical:i>=2, yaw: Rr(-1, 1), postYaw: Rr(-1, 1) }));
    for (let i = 0; i < 12; i++) {
      const g = spawnCiv(); const w = Rpick(['uzi', 'shotgun', 'pistol', 'uzi']);
      Object.assign(g, { kind: 'militia', fac: 'corp', state: 'patrol', walker: true, weapon: w, mag: WEAPONS[w].mag, armed: 1, color: Rpick(GANG), rim: [1, 0.55, 0.15], coat: 1, umb: 0, hp: 60, maxHp: 60, speed: 1.2, skin: Rpick(SKINS) });
      if (Math.hypot(g.x - L.spots.start[0], g.z - L.spots.start[1]) < 40) { const [sg, s0] = randomPed(); g.seg = sg; g.s = s0; const pp = pedPos(sg, s0); g.x = pp[0]; g.z = pp[1]; }
    }
    MS.objs = [{ id: 'kill', text: 'Burn the stashes 0/2', st: 'open' }, { id: 'out', text: 'Reach the pickup lot', st: 'open' }];
  },
  update(dt) {
    // With Wire dead, what is left of the crews gets between the squad and the lot.
    if (MS.objs[0].st === 'done' && MS.gangT > 0 && !MS.cutOff) { MS.cutOff = true; crew(5, [146, 64]); crew(5, [173, 95]); say('CREWS AT THE LOT', 'bad'); }
    if (MS.gangCalled) {
      // A bigger crew off another street every time, until the squad is out or the district has nobody left to send.
      if (MS.objs[0].st === 'open' && MS.crews < CREWS.length && time >= MS.crewAt && people.filter((p) => !p.dead && p.fac === 'corp').length < 34) {
        crew(CREWS[MS.crews++]); MS.crewAt = time + 38;
        if (MS.crews > 1) say('CREW ' + MS.crews + ' COMING', 'warn');
      }
      if (target.boss && !target.dead && MS.objs[0].st === 'open' && time >= MS.boltAt) {
        if (!MS.bolting) {
          MS.bolting=true;
          target.path = findPath(target.x,target.z,112,113.5);
          say('WIRE IS MAKING FOR THE BUNKER','warn');
        }
        if (target.path?.length) followPath(target,2.4,dt);
        if (time >= MS.boltAt+12) {
          setObj('kill','fail'); U.uPad.value=1;
          people.splice(people.indexOf(target),1);
          target.dead=true;
        }
      }
      return;
    }
    if (people.some((p) => !p.dead && p.fac === 'corp' && p.alerted)) {
      MS.gangT = (MS.gangT || 0) + dt;
      if (MS.gangT > 8) {
        MS.gangCalled = true; MS.crews=0; MS.crewAt=time;
        say('THE WARRENS ARE AWAKE // MORE CREWS COMING', 'bad');
      }
    }
  },
};

/* ---------------------------------------------------------------- Meridian airfield */
const CUT_OFF = [
  { at: 0, from: [41, 120], to: [30, 160], team: 'trooper 9, rifle 3' },
  { at: 10, from: [48, 205], to: [32, 176], team: 'trooper 6, breacher 4' },
  { at: 18, from: [41, 120], to: [30, 160], team: 'heavy 2, trooper 7' },
];
const WALK_AT = 120, BOARD_WAIT = 16, RUSH_WAIT = 6;
SCRIPTS.airfield = {
  setup(def, L) {
    if (SAVE.ops?.tap) {
      const tap=WORLD.uplinks.find(u=>u.label==='SERVICE BOX');
      tap.label='TAP 7'; tap.r=95;
      for(const c of WORLD.cams) c.off=120;
    }
    WORLD.nodes.find((n) => n.type === 'ctower').onHack = () => { if (MS.groundStop > 0) return; MS.groundStop = 60; say('CONTROL TOWER // GROUND STOP ISSUED, VTOL HELD 60S', ''); };
    for (const p of people) if (p.kind === 'civ') { p.color = Rpick([[0.6, 0.3, 0.04], [0.5, 0.45, 0.04], [0.2, 0.2, 0.22]]); p.umb = 0; p.rim = [0, 0, 0]; }
    const [px, pz] = WORLD.pad;
    MS.vtol = mkCarAt('vtol', px, pz, Math.PI / 2, { color: [0.12, 0.12, 0.14], glow: [1, 0.3, 0.55], hp: 520, maxHp: 520, armor: { bullet: 0.12, shot: 0.1, beam: 0.45, blast: 1 } });
    const d = WORLD.door, sx = d.x + d.n[0] * 2.2, sz = d.z + d.n[1] * 2.2;
    setTarget(mkPerson({ kind: 'chairman', fac: 'corp', state: 'wait', x: sx, z: sz, yaw: Math.PI, hp: 90, maxHp: 90, color: [0.85, 0.85, 0.88], skin: SKINS[3], rim: [1, 0.3, 0.55], coat: 2, scale: 1.04 }));
    for (const off of [[-1.5, 1.0], [1.5, 1.0]]) mkPerson({ kind: 'corp', fac: 'corp', state: 'escort', guard: target, goff: off, x: sx + off[0], z: sz + off[1], hp: 150, maxHp: 150, weapon: 'corprifle', mag: 99, color: [0.55, 0.55, 0.6], skin: [0.2, 0.2, 0.22], rim: [1, 0.3, 0.55], coat: 2, armed: 1, scale: 1.08 });
    // The party is inside until the flight call or a security alert.
    MS.inside=people.splice(people.indexOf(target),3);
    setTarget({x:sx,z:sz,marker:'TERMINAL'});
    for (const [dx, dz] of [[-24, -14], [24, -14], [-26, 16], [26, 16], [0, -22]]) mkPerson({ kind: 'corp', fac: 'corp', state: 'post', x: px + dx, z: pz + dz, postX: px + dx, postZ: pz + dz, yaw: Math.atan2(-dx, -dz), postYaw: Math.atan2(-dx, -dz), hp: 150, maxHp: 150, weapon: 'corprifle', mag: 99, color: [0.55, 0.55, 0.6], skin: [0.2, 0.2, 0.22], rim: [1, 0.3, 0.55], coat: 2, armed: 1, scale: 1.08 });
    const fuel = mkCarAt('truck', px + 8.5, pz + 5, 0, { color: [0.75, 0.6, 0.1], glow: [1, 0.6, 0.2], hp: 200, maxHp: 200 });
    fuel.fuel = true;
    MS.cphase = 'wait'; MS.ct = 0; MS.groundStop = 0; MS.rush = false;
    MS.objs = [{ id: 'kill', text: 'Kill Chairman Okonkwo', st: 'open' }, { id: 'out', text: 'Reach the pickup pad', st: 'open' }];
  },
  update(dt) {
    const v = MS.vtol;
    if (MS.groundStop > 0) MS.groundStop -= dt;
    // With the chairman dead and the alarm up, the hangar empties across the way out, and nothing lands on a pad with guards around it.
    if (MS.objs[0].st === 'done' && MS.resp) {
      const [ex, ez] = WORLD.padC;
      if (!MS.cutOff) { MS.cutOff = time; MS.cuts = 0; MS.resp2 = 0; say('HANGAR TEAM CUTTING OFF THE PICKUP', 'bad'); }
      if (MS.cuts < CUT_OFF.length && time >= MS.cutOff + CUT_OFF[MS.cuts].at) { const c = CUT_OFF[MS.cuts++]; column(c.from[0], c.from[1], c.to, c.team); }
      const hot = people.some((p) => !p.dead && p.fac === 'corp' && Math.hypot(p.x - ex, p.z - ez) < 20);
      if (hot !== !!MS.padHot) { MS.padHot = hot; U.uPad.value = hot ? 0 : 1; MS.objs[1].text = hot ? 'Clear the pickup pad' : 'Reach the pickup pad'; renderObjs(); }
    }
    const held = MS.groundStop > 0 || (v && v.stall > 0);
    if (!held) MS.ct += dt;
    // security: cameras call it in, then the terminal empties its guards
    for (const c of WORLD.cams) if (c.spot && time - (MS.camT || -9) > 4) { MS.camT = time; for (const q of people) if (!q.dead && q.fac === 'corp' && q.kind === 'corp' && Math.hypot(q.x - c.x, q.z - c.z) < 45) alertNpc(q, ...squadCenter(), 'seen'); }
    const alerted = people.some((q) => !q.dead && q.fac === 'corp' && q.alerted);
    if (alerted && !MS.resp) MS.resp = time + 6;
    if (MS.resp && time > MS.resp && !MS.resp1) { MS.resp1 = true; spawnCorp(MS.cutOff ? 2 : 4); MS.resp2 = MS.cutOff ? 0 : time + 40; MS.resps = 0; }
    // Meridian keeps sending while the squad is on the field, a bigger team each time.
    if (MS.resp2 && time > MS.resp2) { MS.resp2 = ++MS.resps < 4 ? time + 32 : 0; spawnCorp(2 + MS.resps); }
    if (MS.inside) {
      const text='Okonkwo exits · '+Math.max(0,Math.ceil(45-time))+'s';
      if(MS.objs[0].text!==text) { MS.objs[0].text=text; renderObjs(); }
      if (!alerted && time < 45 && !agents.some(a=>!a.dead && a.armed && Math.hypot(a.x-target.x,a.z-target.z)<18)) return;
      people.push(...MS.inside);
      setTarget(MS.inside[0]);
      MS.inside=null;
      say('OKONKWO AT THE TERMINAL','warn');
    }
    const p=target;
    if (!p || p.dead || MS.objs[0].st !== 'open') return;
    // the chairman bolts if shooting starts nearby or armed agents get close
    if (!MS.rush && (alerted || (time - lastCombat < 1.5 && Math.hypot(p.x - squadCenter()[0], p.z - squadCenter()[1]) < 50) || agents.some((a) => !a.dead && a.armed && Math.hypot(a.x - p.x, a.z - p.z) < 16))) {
      MS.rush = true; if (MS.cphase === 'wait') MS.cphase = 'walk'; say('THE CHAIRMAN IS RUNNING FOR HIS VTOL', 'bad');
    }
    if (MS.cphase === 'wait' && MS.ct >= WALK_AT) { MS.cphase = 'walk'; say('THE CHAIRMAN IS WALKING TO THE VTOL', 'warn'); }
    if (MS.cphase === 'boarded' && v && !v.wreck) {
      MS.boardT += held ? 0 : dt;
      const wait = MS.rush ? RUSH_WAIT : BOARD_WAIT;
      if (MS.boardT > wait - 4 && !MS.spool) { MS.spool = true; say('VTOL ENGINES SPOOLING UP', 'bad'); sfx('rocket', v.x, v.z, 0.6, 0.5); }
      if (MS.boardT > wait && !held) {
        v.alt = (v.alt || 0) + dt * (1.5 + (v.alt || 0) * 0.35);
        if (R() < dt * 30) spawnP(v.x + Rr(-6, 6), 0.3, v.z + Rr(-6, 6), Rr(-4, 4), Rr(0, 1), Rr(-4, 4), [0.12, 0.12, 0.14], Rr(0.5, 1), Rr(0.6, 1.2), 0, 1);
        if (v.alt > 9 && MS.objs[0].st === 'open') { setObj('kill', 'fail'); say('THE VTOL CLEARED THE APRON // OKONKWO GOT AWAY', 'bad'); }
      }
    }
    if (v && v.alt > 45) v.gone = true;
    // countdown in the objective line
    const left = MS.cphase === 'wait' ? WALK_AT - MS.ct : 0;
    const txt = 'Kill Chairman Okonkwo' + (MS.cphase === 'wait' ? ' // VTOL ' + Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0') + (held ? ' HELD' : '') : MS.cphase === 'walk' ? ' // BOARDING' : v && v.alt > 0 ? ' // LIFTING OFF' : ' // ON BOARD' + (held ? ', HELD' : ''));
    if (MS.objs[0].text !== txt) { MS.objs[0].text = txt; renderObjs(); }
  },
};
export function updateChairman(p, dt) {
  if (p.inCar) return;
  if (p.state === 'entering') return updateEntering(p, dt);
  const v = MS.vtol;
  const go = (x, z, spd) => { if (!p.path || !p.path.length || p.repath < time) { p.path = findPath(p.x, p.z, x, z); p.repath = time + 1.2; } if (followPath(p, spd, dt)) { p.walk = spd > 2 ? 1.2 : 1; p.phase += dt * spd * (spd > 2 ? 2.4 : 3.2); } else p.walk = lerp(p.walk, 0, Math.min(1, dt * 6)); return Math.hypot(p.x - x, p.z - z); };
  if (!v || v.wreck) { const d = WORLD.door; if (go(d.x + d.n[0] * 1.2, d.z + d.n[1] * 1.2, 3.8) < 1.6) enterTower(p, 'THE CHAIRMAN IS AT THE TERMINAL DOOR', 'THE CHAIRMAN WENT TO GROUND IN THE TERMINAL'); return; }
  if (MS.cphase === 'wait') { p.walk = lerp(p.walk, 0, Math.min(1, dt * 6)); p.yaw += angDiff(p.yaw, Math.PI + Math.sin(time * 0.3) * 0.4) * Math.min(1, dt * 2); return; }
  if (MS.cphase === 'walk' && go(v.x, v.z + 3.2, MS.rush ? 3.8 : 1.3) < 1.8) {
    p.inCar = v; p.path = null; v.occ = [p]; MS.cphase = 'boarded'; MS.boardT = 0;
    for (const g of people) if (g.guard === p && !g.dead && !g.alerted) { g.inCar = v; v.occ.push(g); }
    say('THE CHAIRMAN IS ABOARD THE VTOL', 'bad'); sfx('door', v.x, v.z, 0.9);
  }
}

export const intelCost = (m) => Math.round(m.reward * 0.07 / 100) * 100;
export const hasIntel = (m) => !!(m.id === 'compound' || m.id === 'courier' || SAVE.done[m.id] || SAVE.intel?.[m.id]);
