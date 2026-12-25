import { U } from './core';
import { addDyn } from './sim';
import { setShake } from './engine';
import { SAVE, heatTier, mkRec } from './campaign';
import { WORLD, blockCells, openCells } from './world_head';
import { setGateCells } from './world_load';
import { findPath, sfx } from './engine';
import { AISLE, BAYS, FEEDS, GATES, PODS, SHELF } from './meridian';
import { SCRIPTS } from './missions';
import { MS, agents, blackouts, makeAgent, militia, mkCarAt, people, renderObjs, setObj, setTarget, time } from './setup';
import { alertNpc, hurt, kill, lure, say } from './sim';
import { column, fixture, guard, staff, stock } from './siege';
import { begin, control, finish, near, objective, operator, spotted } from './operations';

const CLERKS = [[.34, .3, .25], [.2, .22, .3], [.42, .4, .38], [.16, .17, .2]], COATS = [[.76, .78, .82], [.62, .72, .76], [.3, .34, .4]], LINESMEN = [[.55, .3, .05], [.5, .45, .05], [.2, .22, .26]];
const live = () => agents.filter((a) => !a.dead);
const middle = () => { const L = live(); return L.length ? [L.reduce((n, a) => n + a.x, 0) / L.length, L.reduce((n, a) => n + a.z, 0) / L.length] : [0, 0]; };
/* Once security knows, small teams keep arriving through the side doors furthest from the squad, so clearing the place room by room
   costs time and blood. The big fights belong to each contract. */
function alarm(dt: number, doors: number[][], team = 'trooper 3', most = 4) {
  if (!MS.lockdown && spotted(dt)) { MS.lockdown = true; MS.teams = 0; MS.teamAt = time + 3; say('LOCKDOWN // TEAMS INBOUND', 'bad'); }
  if (!MS.lockdown || !(MS.teams < most) || MS.objs[0].st !== 'open' || time < MS.teamAt) return;
  const [x, z] = middle(), far = doors.map((d) => [d, Math.hypot(d[0] - x, d[1] - z)] as const).sort((a, b) => b[1] - a[1]);
  const [door] = far[MS.teams % 2]; MS.teams++; MS.teamAt = time + 16;
  column(door[0], door[1], MS.contact ? [MS.contact.x, MS.contact.z] : [x, z], team);
}
/* Meridian's counter-hacker finds whoever is on the wire once the alarm is up */
function counterHack(dt: number) {
  const link = WORLD.uplinks.find((u) => u.agent), op = MS.operator;
  if (!link || op.dead || op.stun > 0 || op.fac !== 'corp' || !MS.lockdown) { MS.jam = 0; return; }
  MS.jam = (MS.jam || 0) + dt;
  if (MS.jam < 8) return;
  MS.jam = 0;
  alertNpc(op, link.x, link.z, 'seen');
  say('COUNTER-HACK // UPLINK LOCATED', 'warn');
}
/** Sends each wave whose time has come. `wave` counts up in MS, so a restart starts over. */
interface Wave { at: number; name: string; teams: [string, string][] }
function waves(list: Wave[], clock: number, gates: Record<string, number[]>, to: number[], opts: any = {}, half = (_gate: string) => false) {
  MS.wave ??= 0;
  if (MS.wave >= list.length || clock < list[MS.wave].at) return;
  const { name, teams } = list[MS.wave++];
  say('WAVE ' + MS.wave + '/' + list.length + ' // ' + name, MS.wave === list.length ? 'bad' : 'warn');
  for (const [gate, team] of teams) {
    const [x, z] = gates[gate];
    column(x, z, to, half(gate) ? team.split(', ').map((q) => { const [kind, n] = q.split(' '); return kind + ' ' + Math.ceil(+n / 2); }).join(', ') : team, opts);
  }
}

/* ---------------------------------------------------------------- Hard Copy */
const RESPONSE: Wave[] = [
  { at: 0, name: 'LOADING DOCK', teams: [['W', 'trooper 5'], ['E', 'trooper 5']] },
  { at: 14, name: 'BREACHERS', teams: [['C', 'breacher 6, trooper 3']] },
  { at: 30, name: 'RIFLES', teams: [['W', 'rifle 4, trooper 4'], ['E', 'heavy 1, trooper 5']] },
  { at: 48, name: 'WARDEN AT THE DOCK', teams: [['C', 'warden 1, trooper 8']] },
];
const DOCK = { W: [12, 126], C: [80, 118], E: [103, 126] }, SIDE = [[7, 92], [105, 92], [7, 48], [105, 48]];
const VAULT_DELAY = 16, OVERRIDE = 10;
const inAisle = (p, bay) => !p.dead && Math.abs(p.x - bay.x) < 3.4 && p.z > AISLE[0] - .4 && p.z < AISLE[1] + .4;
function repath() {
  for (const p of people) if (p.path?.length && !p.dead) { const end = p.path.at(-1); p.path = findPath(p.x, p.z, end.x, end.z); p.repath = 0; }
}
function shift(bay) {
  bay.want = !bay.want;
  bay.node.fx = bay.want ? 'CRUSH THE AISLE' : 'OPEN THE AISLE';
  if (bay.want) { openCells(bay.x - 3, AISLE[0], bay.x + 3, AISLE[1]); repath(); }
  sfx('door', bay.x, 70, 1, .7);
}
function openDock() { const door = WORLD.gates[0]; door.open = 1; setGateCells(door); }
SCRIPTS.archive = {
  setup() {
    begin('Take the centre case', 56, 18, 'CASE', 'Carry it to the exit');
    MS.bays = BAYS.map((x, i) => {
      const bay: any = { x, want: i === 1, k: i === 1 ? 1 : 0, name: ['WEST', 'CENTRE', 'EAST'][i] };
      bay.node = control(x + 14.8, 53, bay.name + ' STACKS', 'SHIFT', bay.want ? 'CRUSH THE AISLE' : 'OPEN THE AISLE', () => shift(bay));
      blockCells(x - 17, AISLE[0], x + 17, AISLE[1]);
      if (bay.want) openCells(x - 3, AISLE[0], x + 3, AISLE[1]);
      return bay;
    });
    if (SAVE.ops?.pass) openDock(); else control(20, 99, 'WEST DOOR', 'OPEN', 'SERVICE ENTRANCE', openDock);
    guard(92, 95, 'trooper'); guard(56, 84, 'rifle'); guard(55, 60, 'trooper'); guard(28, 49, 'trooper'); guard(84, 47, 'rifle');
    guard(12, 92, 'trooper', { state: 'patrol', wp: [[12, 92], [102, 92]], wi: 1 });
    guard(100, 50, 'breacher', { state: 'patrol', wp: [[100, 50], [10, 50]], wi: 1 });
    guard(53, 28.5, 'heavy', { holdPost: true }); guard(59, 28.5, 'rifle', { holdPost: true }); guard(50, 36, 'medic');
    guard(20, 27, 'trooper'); guard(92, 27, 'breacher');
    stock();
    staff(12, [[30, 92], [56, 94], [84, 92], [38, 50], [74, 50], [92, 106], [48, 112]], CLERKS);
    MS.delivery = mkCarAt('van', 20, 120, Math.PI, { hp: 270, maxHp: 270, color: [.52, .46, .39] });
    MS.cases = [0, 1, 2].map((i) => ({ prop: WORLD.props['case' + i], carrier: null }));
  },
  update(dt) {
    if (MS.delivery.driver === 'player' && near(MS.delivery, 20, 100, 11) && !MS.delivery.wreck) openDock();
    for (const [b, bay] of MS.bays.entries()) {
      // The aisle waits for the squad, and for nobody else.
      const shut = !bay.want && bay.k > 0;
      if (shut && bay.k === 1) {
        if (live().some((a) => inAisle(a, bay))) continue;
        blockCells(bay.x - 3, AISLE[0], bay.x + 3, AISLE[1]); repath();
      }
      const was = bay.k; bay.k = Math.max(0, Math.min(1, bay.k + (bay.want ? dt : -dt) / 1.1));
      for (const [i, open] of SHELF.open.entries()) WORLD.props['shelf' + b + i].x = bay.x + SHELF.shut[i] + (open - SHELF.shut[i]) * bay.k;
      if (!shut || bay.k > .25 || was <= .25) continue;
      const caught = people.filter((p) => p.kind !== 'agent' && inAisle(p, bay));
      setShake(.5); addDyn(bay.x, 1, 70, 16, [2.2, 1.2, .5], .3); sfx('hit_hard', bay.x, 70, 1, .6);
      for (const p of caught) { hurt(p, 9999, agents[0]); sfx('hit_body', p.x, p.z, .8); }
      if (caught.length) say(caught.length + ' CRUSHED IN THE ' + bay.name + ' AISLE', '');
    }
    alarm(dt, SIDE);
    // Shut every aisle and the vault overrides one.
    MS.sealed = MS.lockdown && MS.bays.every((b) => !b.want) ? (MS.sealed || 0) + dt : 0;
    if (MS.sealed > OVERRIDE) {
      const [x] = middle(), bay = MS.bays.slice().sort((a, b) => Math.abs(b.x - x) - Math.abs(a.x - x))[0];
      MS.sealed = 0; shift(bay); say('OVERRIDE // ' + bay.name + ' AISLE OPEN', 'warn');
    }
    if (MS.pulled != null) {
      const t = time - MS.pulled;
      if (t < 0) { const text = 'Reach the exit · teams in ' + Math.ceil(-t) + 's'; if (MS.objs[1].text !== text) { MS.objs[1].text = text; renderObjs(); } }
      else { if (MS.objs[1].text !== 'Reach the exit') { MS.lockdown = true; MS.objs[1].text = 'Reach the exit'; renderObjs(); } waves(RESPONSE, t, DOCK, middle()); }
    }
    for (const [i, item] of MS.cases.entries()) {
      const box = item.prop;
      if (item.carrier?.dead) {
        item.carrier = null; box.y = .2; box.visible = true;
        if (!i) { setTarget({ x: box.x, z: box.z, marker: 'CASE' }); setObj('kill', 'open'); U.uPad.value = 0; objective('Recover the dropped case'); }
      }
      if (!item.carrier) {
        const a = agents.find((p) => !p.inCar && (!p.cargo || i === 0) && near(p, box.x, box.z, 2.6));
        if (!a) continue;
        if (a.cargo) { a.cargo.prop.y = .2; a.cargo.carrier = null; }
        a.cargo = item; item.carrier = a;
        if (i === 0) {
          finish();
          if (MS.pulled == null) { MS.pulled = time + (MS.lockdown ? 4 : VAULT_DELAY); for (const bay of MS.bays) if (bay.want) shift(bay); say('VAULT TAMPERED // STACKS CLOSED', 'bad'); sfx('alarm', 56, 18, .7); }
        } else say(i === 2 ? 'POD CODES // +2,000 CR' : 'EXTRA CASE // +2,000 CR', '');
      }
      const a = item.carrier;
      box.x = a.x - .5 * Math.sin(a.yaw); box.z = a.z - .5 * Math.cos(a.yaw); box.y = 1.1; box.visible = !a.inCar;
    }
  },
};

/* ---------------------------------------------------------------- Cold Storage */
const CREW = 2, PURGE = [75, 125, 180], THAW: Wave['teams'][] = [
  [['N', 'trooper 8, breacher 3'], ['S', 'trooper 5, rifle 1']],
  [['N', 'warden 1, trooper 8, rifle 3'], ['S', 'hunter 2, breacher 5']],
  [['N', 'warden 1, trooper 8'], ['S', 'breacher 4, trooper 8, hunter 2']],
];
const HALL = { N: [32, 24], S: [32, 70] };
const SLEEPERS = { KITE: ['uzi', 'm'], MOTH: ['shotgun', 'f'], ECHO: ['minigun', 'm'] };
/* A thawed operative walks out armed, in their own clothes, and follows the squad */
function wake(i: number) {
  const [name, x, z] = PODS[i], [gun, sex] = SLEEPERS[name], look = makeAgent(mkRec(name, sex), 4 + i, x, z + 3, 0);
  people.splice(people.indexOf(look), 1);
  return militia(look.x, look.z, gun, { sleeper: true, name, idx: 4 + i, fieldLook: look.fieldLook, color: look.color, skin: look.skin, rim: look.rim, scale: look.scale, coat: 2,
    fac: 'follower', state: 'follow', slot: i * 4 + 1, hp: 380, maxHp: 380 });
}
SCRIPTS.cryo = {
  setup() {
    begin('Reach the pods', PODS[0][1], PODS[0][2] + 2, 'KITE', 'Return to the exit');
    MS.pods = PODS.map(([name, x, z], i) => ({ name, x, z, left: PURGE[i], progress: 0, awake: false, dark: false }));
    MS.next = MS.pods[0]; MS.purge = PURGE[2]; MS.rescued = [];
    MS.clock = control(74, 38, 'PURGE CLOCK', 'DELAY', 'MORE TIME', () => { for (const p of MS.pods) p.left += 25; }, '+25s');
    guard(43, 58, 'trooper', { thermal: true }); guard(52, 36, 'rifle', { thermal: true }); guard(73, 26, 'trooper', { thermal: true });
    guard(68, 56, 'trooper', { state: 'patrol', wp: [[68, 56], [48, 72]], wi: 1 });
    guard(84, 16, 'breacher', { thermal: true }); guard(92, 62, 'rifle', { thermal: true }); guard(106, 64, 'trooper', { thermal: true }); guard(98, 38, 'heavy', { thermal: true });
    guard(110, 24, 'trooper', { state: 'patrol', wp: [[110, 24], [86, 28], [112, 38]], wi: 1 });
    MS.operator = guard(130, 40, 'operator', { thermal: true });
    staff(12, [[30, 34], [52, 60], [66, 62], [70, 14], [90, 34], [108, 56], [104, 28], [126, 34]], COATS);
    guard(125, 52, 'rifle', { thermal: true }); guard(136, 30, 'trooper', { thermal: true }); guard(152, 58, 'heavy', { thermal: true }); guard(136, 60, 'medic', { thermal: true });
    stock();
  },
  update(dt) {
    alarm(dt, [[32, 24], [32, 70], [46, 84], [112, 84]], 'trooper 2', 4);
    counterHack(dt);
    // Who fell on the way out does not count.
    const lost = MS.rescued.filter((name) => people.some((p) => p.sleeper && p.name === name && p.dead));
    for (const name of lost) { MS.rescued.splice(MS.rescued.indexOf(name), 1); say(name + ' FLATLINED', 'bad'); }
    const pods = MS.pods.filter((p) => !p.awake && !p.dark), duration = SAVE.ops?.manifest ? 2 : 4;
    let active;
    for (const p of pods) {
      const i = MS.pods.indexOf(p);
      p.left -= dt;
      p.progress = operator(p.x, p.z + 2, 3.2) ? p.progress + dt : 0;
      if (p.progress > 0) active = p;
      if (p.progress >= duration) {
        p.awake = true;
        WORLD.props['pod' + i].visible = false; openCells(p.x - 1, p.z - 1, p.x + 1, p.z + 1);
        wake(i); MS.rescued.push(p.name);
        const n = MS.pods.filter((q) => q.awake).length;
        say(p.name + ' IS UP // TEAM AT THE ENTRANCE', 'warn'); sfx('zap', p.x, p.z, .7, .7);
        if (n === 1) { blackouts.push({ x: 82, z: 46, r: 120, t: 14 }); for (const l of WORLD.lights) if (l.kind !== 'pad') l.off = 14; }
        for (const [gate, team] of THAW[n - 1]) column(HALL[gate][0], HALL[gate][1], [p.x, p.z + 4], team);
        if (MS.objs[0].st === 'open' && MS.rescued.length >= CREW) {
          finish();
          // The way out goes past whoever they left at the door.
          if (!MS.door) { MS.door = true; column(HALL.N[0], HALL.N[1], [32, 46], 'heavy 1, trooper ' + (4 - heatTier()) + ', rifle 2', {}, true); say('THEY HOLD THE RECEPTION', 'bad'); }
        }
      } else if (p.left <= 0 && !p.progress) {
        p.dark = true; say(p.name + ' WENT DARK', 'bad');
        for (const l of WORLD.lights) if (Math.hypot(l.x - p.x, l.z - p.z) < 14) l.off = 999;
      }
    }
    const left = pods.filter((p) => !p.awake && !p.dark), n = MS.rescued.length;
    MS.purge = left.length ? Math.max(...left.map((p) => p.left)) : 0;
    MS.clock.dead = !left.length;
    if (n < CREW) {
      if (n + left.length < CREW) { if (MS.objs[0].st !== 'fail') finish(false); return; }
      if (MS.objs[0].st === 'done') { setObj('kill', 'open'); U.uPad.value = 0; }
    }
    const next = left[0];
    if (next && next !== MS.next) MS.next = next;
    if (next && MS.objs[0].st === 'open' && MS.marked !== next) { MS.marked = next; setTarget({ x: next.x, z: next.z + 2, marker: next.name }); }
    const clock = next ? active ? active.name + ' · ' + Math.ceil(duration - active.progress) + 's' : next.name + ' · ' + Math.ceil(next.left) + 's' : '';
    objective(n >= CREW ? 'Rescued ' + n + '/3' : (n ? 'Rescued ' + n + '/' + CREW + ' · ' : 'Reach ') + clock);
    const out = n >= CREW && clock ? 'Exit, or thaw ' + clock : 'Return to the exit';
    if (MS.objs[1].text !== out) { MS.objs[1].text = out; renderObjs(); }
  },
};

/* ---------------------------------------------------------------- Severance */
const LAST: Wave[] = [
  { at: 0, name: 'WEST AND NORTH', teams: [['W', 'trooper 8'], ['N', 'grunt 8']] },
  { at: 13, name: 'EAST', teams: [['E', 'breacher 8, trooper 6'], ['W', 'grunt 8']] },
  { at: 27, name: 'RIFLES FROM THE NORTH', teams: [['N', 'rifle 8, trooper 6'], ['E', 'heavy 2, trooper 4']] },
  { at: 42, name: 'WARDEN FROM THE WEST', teams: [['W', 'warden 1, trooper 8'], ['E', 'hunter 6']] },
  { at: 58, name: 'HEAVIES FROM THE EAST', teams: [['E', 'heavy 3, trooper 6'], ['N', 'rifle 6']] },
  { at: 76, name: 'EVERYONE', teams: [['E', 'warden 1, breacher 8'], ['N', 'warden 1, trooper 10'], ['W', 'trooper 10']] },
];
const CORE = [75, 82];
SCRIPTS.severance = {
  setup() {
    begin('Cut the feeds', FEEDS[0][1], FEEDS[0][2], 'WEST FEED', 'Walk out');
    MS.sever = 0; MS.capture = 0;
    MS.feeds = FEEDS.map(([name, x, z], i) => {
      const feed = fixture(name, x, 1.9, z, WORLD.feedBulbs[i], 'TRIP', 'HALVE ITS TEAMS', (hacked = false) => {
        if (feed.offline) return;
        feed.offline = true; feed.silent = hacked; feed.dead = feed.node.dead = true;
        MS.deadline ??= time + (SAVE.ops?.KITE ? 135 : 105);
        blackouts.push({ x, z, r: 34, t: 999 });
        for (const l of WORLD.lights) if (Math.hypot(l.x - x, l.z - z) < 28) l.off = 999;
        for (const c of WORLD.cams) if (Math.hypot(c.x - x, c.z - z) < 28) c.off = 999;
      });
      return feed;
    });
    fixture('Siren', 75, 3, 108, WORLD.sirenBulb, 'SOUND', 'DRAW GUARDS', () => lure({ x: 75, z: 108 }));
    guard(30, 86, 'trooper'); guard(18, 62, 'rifle'); guard(34, 70, 'breacher', { state: 'patrol', wp: [[34, 70], [32, 100], [30, 50]], wi: 1 });
    guard(120, 86, 'trooper'); guard(132, 62, 'rifle'); guard(116, 70, 'trooper', { state: 'patrol', wp: [[116, 70], [118, 100], [120, 50]], wi: 1 });
    guard(68, 34, 'trooper'); guard(84, 34, 'breacher'); guard(90, 40, 'hunter'); guard(60, 40, 'trooper', { state: 'patrol', wp: [[60, 40], [94, 40]], wi: 1 });
    guard(68, 84, 'heavy', { holdPost: true }); guard(83, 84, 'rifle', { holdPost: true }); guard(75, 92, 'trooper'); guard(80, 60, 'medic');
    MS.operator = guard(68, 62, 'operator');
    staff(12, [[17, 79], [31, 79], [62, 112], [88, 112], [68, 29], [82, 29], [119, 79], [133, 79], [56, 72]], LINESMEN);
    stock();
    if (SAVE.ops?.ECHO) for (const c of WORLD.cams) c.off = 999;
    const support = [SAVE.ops?.ECHO && 'Cameras off', SAVE.ops?.KITE && '+30s', SAVE.ops?.MOTH && 'Fast shutdown'].filter(Boolean);
    if (support.length) MS.support = support.join(' · ');
  },
  update(dt) {
    if (MS.objs[0].st !== 'open') return;
    if (!MS.running) alarm(dt, [[7, 40], [143, 40], [7, 110], [143, 110]], 'trooper 2, breacher 1', 3);
    counterHack(dt);
    if (!MS.deadline) return;
    const next = MS.feeds.filter((f) => !f.offline).sort((a, b) => { const [x, z] = middle(); return Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z); })[0];
    if (next || !MS.running) {
      const left = Math.ceil(MS.deadline - time);
      if (left <= 0) { objective('Power restored'); finish(false); return; }
      if (next) {
        if (MS.pending !== next) { MS.pending = next; setTarget({ x: next.x, z: next.z, marker: next.fixture.toUpperCase() }); }
        objective('Cut ' + next.fixture.toLowerCase() + ' · ' + left + 's');
        return;
      }
      if (MS.pending !== CORE) { MS.pending = CORE; setTarget({ x: CORE[0], z: CORE[1], marker: 'CORE' }); }
      MS.start = operator(CORE[0], CORE[1], 3) ? (MS.start || 0) + dt : 0;
      objective(MS.start ? 'Breaking in · ' + Math.ceil(3 - MS.start) + 's' : 'Reach core · ' + left + 's');
      if (MS.start < 3) return;
      MS.running = true; MS.lockdown = true; MS.wave = 0;
      say('SEVERANCE RUNNING // HOLD THE CORE', 'bad'); sfx('alarm', 75, 74, .8);
    }
    // Same rule as the winch: they need five clear seconds at the console, and an agent beside it doubles that.
    const breached = people.some((p) => p.fac === 'corp' && near(p, CORE[0], CORE[1], 4)), held = breached && operator(CORE[0], CORE[1], 4.5);
    MS.capture = breached ? MS.capture + dt * (held ? .5 : 1) : Math.max(0, MS.capture - dt * 2);
    if (MS.capture >= 5) { objective('Power restored'); finish(false); return; }
    if (!breached) MS.sever += dt;
    const total = SAVE.ops?.MOTH ? 92 : 108, k = MS.sever / total;
    waves(LAST, MS.sever, GATES, CORE, { raider: CORE }, (g) => MS.feeds['WNE'.indexOf(g)]?.silent);
    objective(breached ? 'Clear the core · ' + Math.ceil((5 - MS.capture) * (held ? 2 : 1)) + 's' : 'Severing · ' + Math.floor(k * 100) + '%');
    if (k < 1) return;
    // The wire goes, and everyone on it goes with it.
    blackouts.push({ x: 75, z: 75, r: 160, t: 999 });
    for (const l of WORLD.lights) if (l.kind !== 'pad') l.off = 999;
    addDyn(75, 4, 75, 90, [3, 4, 6], .9); setShake(1); sfx('explosion', null, null, .7, .4);
    for (const p of people) {
      if (p.dead) continue;
      if (p.fac === 'corp') kill(p, null);
      else if (p.fac === 'follower' && p.kind === 'civ') Object.assign(p, { fac: 'civ', weapon: null, armed: 0, rim: [0, 0, 0], state: 'flee', fx: 75, fz: 74, t: 6 });
    }
    objective('Meridian offline');
    finish();
  },
};
