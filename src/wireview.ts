import { $, ctx, REDUCED, TAU, clamp } from './core';
import { DPR, SW, SH, toScreen } from './engine';
import { WORLD } from './world_head';
import { MS, hackT, target, time } from './setup';
import { deckAgent, device, deviceName, rangePreview, intercept, forecast, GRID_RADIUS, RELAY_RANGE } from './wetwire';
import { drawNetwork } from './wiregraph';
import { plan } from './wirepanel';

const mint = '#89ffe3', gold = '#ffc66a', pink = '#ff7899', ink = '#040e11';
const point = (n, y = n.y ?? 1.2) => toScreen(n.x, y, n.z, []);
function line(points, color, width, dash: number[] = [], offset = 0) {
  ctx.strokeStyle = color; ctx.lineWidth = width * DPR;
  ctx.setLineDash(dash.map(d=>d*DPR)); ctx.lineDashOffset = offset * DPR;
  ctx.beginPath();
  for (const [x,y] of points) ctx.lineTo(x,y);
  ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
}
function tag(t:string, pos, color, dx:number, dy:number) {
  const x = pos[0], y = pos[1];
  if (x<0 || y<0 || x>SW || y>SH) return;
  const w = ctx.measureText(t).width + 14*DPR;
  const cx = clamp(x+dx*DPR, w/2+5, SW-w/2-5), cy = clamp(y+dy*DPR,14*DPR,SH-15*DPR);
  line([pos,[cx,cy]],color,1.3);
  ctx.fillStyle = ink; ctx.fillRect(cx-w/2,cy-11*DPR,w,22*DPR);
  ctx.fillStyle = color; ctx.fillText(t,cx,cy);
}
function range(n,r,color) {
  const loop = [];
  for (let i=0;i<=64;i++) {
    const t=i/64*TAU;
    loop.push(point({x:n.x+Math.cos(t)*r,z:n.z+Math.sin(t)*r},.2));
  }
  line(loop,color,1.5,[6,6]);
  ctx.fillStyle = color + '12'; ctx.fill();
}
function stopMark(p, name = '') {
  const [x,y] = point(p,.35), dx=18*DPR, dy=10*DPR;
  const points=[[x-dx,y],[x,y-dy],[x+dx,y],[x,y+dy],[x-dx,y]];
  line(points,ink,6); line(points,gold,2.5);
  if (name) tag(name,[x,y+dy],gold,-38,SH/DPR<500 ? 58 : 78);
}
export function drawWire(nodes,hover) {
  const j = plan(), n = j?.n, at = n && device(n);
  const t = REDUCED ? 0 : time;
  ctx.save();
  // Let the street resolve into the network before its labels appear.
  const reveal = clamp(1 - (1 - hackT) / .45, 0, 1);
  const world = $('#wireWorld');
  world.style.opacity = reveal === 1 ? '' : String(reveal);
  world.style.visibility = reveal ? '' : 'hidden';
  ctx.globalAlpha = reveal;
  ctx.font = 18*DPR+'px VT323, monospace'; ctx.textAlign='center'; ctx.textBaseline='middle';
  const carrier = MS.followLink && deckAgent();
  if (carrier?.jackTo && carrier.path?.length) {
    line([carrier,...carrier.path].map(p=>point(p,.3)),mint,2,[5,6],-t*24);
  }
  for (const relay of WORLD.nodes) {
    if (relay.redUntil > time) {
      tag('HOLD '+Math.ceil(relay.redUntil-time)+'S',point(relay),pink,48,35);
    }
  }
  const van = MS.def.id === 'courier' && !MS.courierOut && !MS.caseDropped && !target.wreck && !MS.transfer;
  if (van) {
    const path = forecast(7);
    line(path.map(v=>point(v,.2)),ink,4);
    line(path.map(v=>point(v,.2)),pink,2,[7,6],-t*28);
  }
  if (MS.manifest && !MS.caseDropped) stopMark({x:180,z:104},'CASE DROP');
  if (j) {
    const dest = point(at,n.y);
    const splice = j.program === 'splice';
    if (splice || n.type === 'grid') range(n,splice ? RELAY_RANGE : j.program === 'signal' ? 13 : GRID_RADIUS,mint);
    const [x,y]=dest;
    ctx.strokeStyle=gold; ctx.lineWidth=2*DPR;
    ctx.beginPath(); ctx.arc(x,y,16*DPR,0,TAU); ctx.stroke();
    if (j.relaySeconds) {
      for (const added of rangePreview(j,nodes)) {
        const pos = point(device(added),added.y);
        line([dest,pos],gold,1.35,[5,6],-t*13);
        ctx.strokeStyle=gold; ctx.lineWidth=2*DPR;
        ctx.beginPath(); ctx.arc(pos[0],pos[1],12*DPR,0,TAU); ctx.stroke();
        if (splice && added.ref!==target && !added.ref?.model) tag('+ '+deviceName(added),pos,gold,-68,-37);
      }
    }

    const hit = van && intercept(j);
    if (hit?.open && !j.error && n.type !== 'crane') stopMark(hit.stop);
    if (n.type === 'crane' && !MS.manifest) stopMark({x:180,z:104},'CASE DROP');
  }
  drawNetwork(nodes,hover,j);
  ctx.restore();
}
