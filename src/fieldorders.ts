import { clamp, ctx, glCanvas, REDUCED } from './core';
import { camYaw, groundAt, DPR, PPU, S, SH, SW, toScreen } from './engine';
import { groundY } from './layout';
import { WEAPONS } from './campaign';
import { agents, MS, selected, target } from './setup';
import { carRoofHeight } from './models';
import { planCover } from './cover';
import { keys } from './input';
import { drawCoverGhosts } from './coverghost';
import { followerCount, jackNeed } from './sim';
import { assignSlots, fieldTeam, isJack, moveStarts, pickAgent, pickEntity, pickPickup, vehicleAction, towerUnder, type Order } from './commands';
import { paused } from './tactical';

const ink = '#031015', mint = '#85fadd', hostile = '#ff8399';
const colors = [mint, '#ffd181', '#98caff', '#dfb1ff'];
export const orderColor = a => colors[a.idx] ?? mint;

type Point = { x:number, z:number };
function screen(p: Point, height = .08): [number,number] {
  const pos = [];
  toScreen(p.x, groundY(p.x,p.z)+height, p.z, pos);
  return [Math.round(pos[0]/DPR),Math.round(pos[1]/DPR)];
}

type Leg = { agent:any, unit:any, order:Order, previous?:Order };

function route({unit, order, previous}: Leg, color: string, start = previous?.point ?? unit) {
  const attack = order.kind === 'attack' || order.kind === 'fire';
  const path = previous ? order.preview : unit.path;
  const points = [screen(start), ...(path?.slice(0,-1).map(p=>screen(p)) ?? []),
    screen(order.point, attack ? 1 : .08)];
  // Space the stipple from the destination so it stays still as the
  // agent walks. Continue the spacing around bends in the route.
  const spacing = previous ? 10 : 7;
  let offset = 12;
  ctx.fillStyle = attack ? hostile : color;
  for (let i=points.length-1; i>0; i--) {
    const [x,y] = points[i], [u,v] = points[i-1];
    const length = Math.hypot(u-x,v-y);
    for (; offset<length; offset+=spacing) {
      if (i===1 && length-offset<12) break;
      const t = offset/length;
      ctx.fillRect(Math.round(x+(u-x)*t)-1,Math.round(y+(v-y)*t)-1,2,2);
    }
    offset -= length;
  }
}

const MOVE_PULSE_MS = 520;
function drawMovePulse(point: Point, age: number) {
  const [x,y] = screen(point);
  const t = age / MOVE_PULSE_MS;
  const r = REDUCED ? 12 : 9 + Math.round(13 * (1-t)**3);
  ctx.save();
  ctx.scale(DPR,DPR);
  ctx.translate(x,y);
  ctx.globalAlpha = Math.min(1, (1-t)*2.5);
  ctx.beginPath();
  for (const sign of [-1,1]) {
    ctx.moveTo(sign*(r-6),-4);
    ctx.lineTo(sign*r,0);
    ctx.lineTo(sign*(r-6),4);
    ctx.moveTo(-5,sign*(r/2-3));
    ctx.lineTo(0,sign*r/2);
    ctx.lineTo(5,sign*(r/2-3));
  }
  ctx.lineWidth = 4;
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = mint;
  ctx.stroke();
  ctx.fillStyle = '#edfffa';
  ctx.fillRect(-2,-1,4,2);
  ctx.restore();
}

export function drawOrders() {
  // A group click has a single destination. Keep the assigned numbers
  // together, even though agents walk to different spots in formation.
  const stops = new Map<Point,Leg[]>();
  for (const agent of agents) {
    if (agent.dead || (!paused && !selected.has(agent))) continue;
    const unit = agent.inCar ?? agent;
    if (!paused && unit.orders?.length === 1 && ['move','drive'].includes(unit.orders[0].kind)) continue;
    unit.orders?.forEach((order:Order,i:number) => {
      if (!stops.has(order.point)) stops.set(order.point,[]);
      stops.get(order.point).push({agent,unit,order,previous:unit.orders[i-1]});
    });
  }
  const pulse = MS.movePulse;
  if (pulse) {
    const age = performance.now() - pulse.at;
    if (paused || age >= MOVE_PULSE_MS || stops.has(pulse.point)) MS.movePulse = null;
    else drawMovePulse(pulse.point, age);
  }
  if (!stops.size) return;
  ctx.save();
  ctx.scale(DPR,DPR);
  ctx.lineJoin = 'round';
  for (const legs of stops.values()) {
    // Merge direct routes for a tight formation. Split them when
    // approaching from different sides or walking around cover.
    const first = legs[0];
    if (legs.length > 1 && legs.every(l => !l.previous && !(l.unit.path?.length > 1) &&
      Math.hypot(l.unit.x-first.unit.x, l.unit.z-first.unit.z) < 4)) {
      ctx.globalAlpha = legs.some(l=>selected.has(l.agent)) ? .64 : .3;
      route(first, mint, {
        x:legs.reduce((s,l)=>s+l.unit.x,0)/legs.length,
        z:legs.reduce((s,l)=>s+l.unit.z,0)/legs.length,
      });
      continue;
    }
    const seen = new Set();
    for (const leg of legs) {
      const start = leg.previous?.point ?? leg.unit;
      if (seen.has(start)) continue;
      seen.add(start);
      ctx.globalAlpha = selected.has(leg.agent) ? .64 : .3;
      route(leg, legs.length>1 && leg.previous ? mint : orderColor(leg.agent));
    }
  }
  ctx.font = '16px VT323, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [point,legs] of stops) {
    const {kind} = legs[0].order;
    const attack = kind === 'attack' || kind === 'fire';
    const [x,y] = screen(point,attack ? 1 : .08);
    const active = legs.some(l=>!l.previous);
    const color = attack ? hostile : legs.length>1 ? mint : orderColor(legs[0].agent);
    ctx.globalAlpha = legs.some(l=>selected.has(l.agent)) ? 1 : .68;
    if (!attack && kind!=='pickup') {
      ctx.beginPath();
      ctx.moveTo(x-7,y); ctx.lineTo(x,y-4); ctx.lineTo(x+7,y); ctx.lineTo(x,y+4); ctx.closePath();
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (active) {
        ctx.fillStyle = color;
        ctx.fillRect(x-2,y-1,4,2);
      }
    }
    const top = y - (attack || kind==='pickup' ? 21 : 12);
    legs.forEach(({agent},i) => {
      const cx = x + (i-(legs.length-1)/2)*10;
      const id = String(agent.idx+1);
      ctx.strokeStyle = '#031015cc';
      ctx.lineWidth = 2.5;
      ctx.strokeText(id,cx,top);
      ctx.fillStyle = orderColor(agent);
      ctx.fillText(id,cx,top);
    });
  }
  ctx.restore();
}

function details(e) {
  if (!e || e.dead || e.wreck || e.gone || e.fac==='follower') return;
  if (e.fixture) return {name:e.fixture,info:'Shoot',status:e.dim ? 'Offline' : 'Online',color:mint};
  if (e.kind==='turret') return {
    name:'Sentry', info:WEAPONS.turret.range+' m range',
    status:e.friendly>0 ? 'Friendly '+Math.ceil(e.friendly)+'s' : 'Hostile',
    color:e.friendly>0 ? mint : hostile,
  };
  const objective = MS.courierOut ?? MS.vargaP ?? target;
  const marked = e===objective || e===objective?.inCar;
  if (e.model) {
    if (!marked && e.driver!=='police' && e.side!=='corp') return;
    const name = marked && MS.def.id==='courier' ? 'Courier van' : e.model==='police' ? 'Patrol car' : e.model[0].toUpperCase()+e.model.slice(1);
    const status = e.stall>0 ? 'Stalled' : e.speed>.5 ? 'Moving' : 'Stopped';
    return {name, status, color:marked ? '#ffd181' : hostile, info:e.armorOff>0 ? 'Armour down' : e.armor ? 'Armoured' : 'Vehicle'};
  }
  if (!marked && e.kind==='civ' && e.fac==='civ') {
    const status = e.burnT>0 ? 'On fire' : e.stun>0 ? 'Stunned' : e.dodgeT>0 ? 'Dodging'
      : e.state==='flee' ? 'Fleeing' : e.state==='cross' ? 'Crossing'
      : e.state==='walk' || e.state==='return' ? 'Walking' : 'Idle';
    const danger = e.burnT>0 || e.stun>0 || e.dodgeT>0 || e.state==='flee';
    return {name:'Civilian', status, color:danger ? '#ffd181' : mint, info:'Unarmed'};
  }
  if (!marked && e.fac!=='corp' && e.fac!=='law') return;
  const name = marked ? ({compound:'Rusk',courier:'Courier',varga:'Varga',halden:'Dr. Halden',warrens:'Wire',airfield:'Okonkwo'})[MS.def.id]
    : e.role ? e.role[0].toUpperCase()+e.role.slice(1) : e.kind==='cop' ? 'Police' : e.kind==='militia' ? 'Militia' : e.guard ? 'Escort' : 'Guard';
  const status = e.stun>0 ? 'Stunned' : e.state==='flee' || e.state==='run' ? 'Fleeing' : e.searchT ? 'Searching' : e.alerted ? 'Alert' : e.check && !e.check.returning ? 'Searching' : e.sus>.04 ? 'Suspicious' : 'Unaware';
  const weapon = WEAPONS[e.weapon]?.name;
  return {name:name || 'Target', status, color:e.alerted ? hostile : e.sus>.04 ? '#ffd181' : mint,
    info:weapon ? weapon[0]+weapon.slice(1).toLowerCase() : 'Unarmed'};
}

// Small two-tone cursors retain their centre hotspot at every zoom level.
function cursor(path:string,color:string) {
  const shape='<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" fill="none" stroke-linejoin="round"><path stroke="#031015" stroke-width="4" d="'+path+'"/><path stroke="'+color+'" stroke-width="2" d="'+path+'"/></svg>';
  return 'url("data:image/svg+xml,'+encodeURIComponent(shape)+'") 13 13, crosshair';
}
const cursors = {
  move:cursor('M6 13l7-4 7 4-7 4z',mint),
  attack:cursor('M3 13h6m8 0h6M13 3v6m0 8v6M7 10V7h3m6 0h3v3m0 6v3h-3M7 16v3h3',hostile),
  enter:cursor('M3 13h13m-5-5 5 5-5 5M14 5h7v16h-7','#ffcf81'),
  pickup:cursor('M13 17V5m-5 5 5-5 5 5M6 15v5h14v-5',mint),
};

// A short lip on the barrier, or on the pavement alongside a stopped vehicle.
function drawCoverPreview(mouse: number[]) {
  const [x,z] = groundAt(mouse[0],mouse[1]);
  const team = fieldTeam();
  if (!team.length || team.some(a=>a.inCar)) return;
  const append = keys.has('shift');
  const starts = moveStarts(team,append);
  const plan = planCover(x,z,starts,team,mouse);
  if (!plan?.slots.length || pickAgent(mouse[0],mouse[1],9)) return;
  const cover = plan.edge;
  const {side,sign,source} = cover;
  // Boarding has a fixed click radius even when the hover target shrinks at low zoom.
  if (!append && source.model && vehicleAction(team)?.car===source && pickEntity(mouse[0],mouse[1],14)===source) return;
  let {extent,edge} = cover, height = source.top;
  const angle = camYaw-(source.yaw ?? 0);
  if (source.model) {
    // When the car hides the pavement, follow its far roofline instead.
    if (sign*(side ? Math.sin(angle) : Math.cos(angle)) < 0) {
      height = carRoofHeight(source.model) + (source.alt || 0) + (source.wreck ? -.3 : source.stall>0 ? -.1 : .28);
      extent *= side ? .65 : .7;
      edge *= side ? .7 : .65;
    } else {
      edge += .55;
      height = .06;
    }
  }
  const span = Math.min(extent,2.5);
  const mid = clamp(cover.along,span-extent,extent-span);
  const point = (along:number, inset:number) => screen(cover.point(mid+along,edge-inset),height);
  ctx.save();
  ctx.scale(DPR,DPR);
  ctx.beginPath();
  ctx.moveTo(...point(-span,.38));
  ctx.lineTo(...point(-span,0));
  ctx.lineTo(...point(span,0));
  ctx.lineTo(...point(span,.38));
  ctx.fillStyle = mint+'32';
  ctx.fill();
  ctx.strokeStyle = ink+'99';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = mint+'c0';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  const yaw = (source.yaw ?? 0) + (side ? Math.PI/2 : 0) + (sign>0 ? Math.PI : 0);
  drawCoverGhosts(team,assignSlots(starts,plan.slots),yaw);
}

let lastCursor = "";
export function drawIntel(mouse: number[]) {
  const e = pickEntity(mouse[0],mouse[1],Math.max(11,.5*S*PPU/DPR));
  const icon = e?.kind==='agent' ? 'pointer' :
    pickPickup(mouse[0],mouse[1],14) ? cursors.pickup :
    e?.model && !keys.has('shift') && vehicleAction()?.car===e ? cursors.enter :
    e && e.fac!=='follower' ? cursors.attack :
    towerUnder(mouse[0],mouse[1]) ? cursors.enter : cursors.move;
  if (lastCursor!==icon || !glCanvas.style.cursor) { glCanvas.style.cursor=icon; lastCursor=icon; }
  const card = details(e);
  if (!card) {
    // A boarding click takes priority over a move beside a parked car.
    if (icon===cursors.move || (e?.model && icon!==cursors.enter)) drawCoverPreview(mouse);
    return;
  }
  if (e.kind && e.kind !== 'turret' && fieldTeam().some(isJack)) {
    const need = jackNeed(e), n = followerCount();
    card.info = need === Infinity ? 'Immune' : n < need ? n + '/' + need + ' followers' : '+1 follower';
    card.status = n >= need ? 'Jack' : 'Locked';
    card.color = n >= need ? mint : '#ffd181';
  }
  const [x,y] = screen(e,e.fixture ? e.y : (e.elev || 0)+1);
  const hp = Math.ceil(e.hp)+' HP';
  ctx.save();
  ctx.scale(DPR,DPR);
  ctx.textBaseline = 'middle';
  ctx.font = '18px VT323, monospace';
  const width = Math.ceil(Math.max(ctx.measureText(card.name+card.status).width,ctx.measureText(card.info+hp).width))+34;
  const gap = Math.max(e.model ? 48 : 24,Math.abs(mouse[0]/DPR-x)+14);
  const left = clamp(x+gap+width < SW/DPR-6 ? x+gap : x-gap-width,6,SW/DPR-width-6);
  const top = clamp(y-23,6,SH/DPR-52);
  ctx.fillStyle = '#031015f5';
  ctx.fillRect(left,top,width,46);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#eefaf6';
  ctx.fillText(card.name,left+9,top+13);
  ctx.fillStyle = '#a4bfbe';
  ctx.fillText(card.info,left+9,top+33);
  ctx.textAlign = 'right';
  ctx.fillStyle = card.color;
  ctx.fillText(card.status,left+width-9,top+13);
  ctx.fillStyle = e.hp < e.maxHp*.35 ? hostile : '#eefaf6';
  ctx.fillText(hp,left+width-9,top+33);
  ctx.restore();
}
