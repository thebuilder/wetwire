import { clamp } from './core';
import { groundAt } from './engine';
import { agents } from './setup';
import { coverAt, PERSONAL, withCarsBlocked } from './sim';
import { cellOk, GW } from './world_head';

type Point = { x:number, z:number };
type Slot = Point & { cover?: boolean };

// A click on the obstacle itself projects past it in the isometric view.
// Use the squad's approach side there. A click beside it chooses that side.
function coverEdge(x:number, z:number, team:Point[], pointer?:number[]) {
  const hit = coverAt({x,z});
  if (!hit || !team.length) return null;
  const {source,hw,hl,sn,cs} = hit;
  let {u,v} = hit;
  if (pointer) {
    const top = source.top ?? 1.2;
    for (const height of [top,top/2]) {
      const [px,pz] = groundAt(pointer[0],pointer[1],height);
      const dx = px-hit.x, dz = pz-hit.z;
      const a = dx*cs-dz*sn, b = dx*sn+dz*cs;
      if (Math.abs(a)<=hw+.05 && Math.abs(b)<=hl+.05) {
        u=clamp(a,-hw,hw);
        v=clamp(b,-hl,hl);
        break;
      }
    }
  }
  const direct = Math.abs(u)<=hw && Math.abs(v)<=hl;
  if (!direct && !cellOk(x,z)) return null;
  let side = Math.abs(u)-hw > Math.abs(v)-hl;
  // Don't pack a whole team against the narrow end of a log or a car.
  const short = 2*(side ? hl : hw) < (team.length-1)*(PERSONAL+.05)+.4;
  if (short) side = hl>hw;
  let across = side ? u : v;
  // When wrapping around a narrow end, respect the clicked flank.
  // Only a click on the obstacle or dead centre needs the approach side.
  if (direct || (short && Math.abs(across)<.25)) {
    across = team.reduce((sum,p)=>{
      const dx = p.x-hit.x, dz = p.z-hit.z;
      return sum + (side ? dx*cs-dz*sn : dx*sn+dz*cs);
    },0);
  }
  const sign = across<0 ? -1 : 1;
  const point = (along:number, distance:number) => {
    const dx = side ? sign*distance : along, dz = side ? along : sign*distance;
    return {x:hit.x+dx*cs+dz*sn, z:hit.z-dx*sn+dz*cs};
  };
  return {source,side,sign,point,along:side ? v : u,extent:side ? hl : hw,edge:side ? hw : hl};
}

// Preview and movement orders share the same slots, including any secondary cover.
export function planCover(x:number, z:number, starts:Point[], team:Point[], pointer?:number[]) {
  const edge = coverEdge(x,z,starts,pointer);
  if (!edge) return null;
  const limit = edge.extent-.2;
  const others = agents.filter(a=>!a.dead && !a.inCar && !a.elev && !team.includes(a));
  // Use the route planner's clearance so it won't snap a slot inside a parked car to another cell.
  return withCarsBlocked(team[0],()=>{
    const slots:Slot[] = [];
    const free = (p:Point) => cellOk(p.x,p.z) &&
      !slots.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<PERSONAL+.05) &&
      !others.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<PERSONAL+.05);
    const add = (along:number,depth:number) => {
      const p = edge.point(along,edge.edge+depth);
      if (!free(p)) return false;
      slots.push({...p,cover:true});
      return true;
    };
    const gap = Math.min(1.45,2*limit/Math.max(1,team.length-1));
    const half = gap*(team.length-1)/2;
    const center = clamp(edge.along,half-limit,limit-half);
    const depths = edge.source.model ? [1.1,1.3,1.45,.9] : [.55,.95,1.25,1.45];
    for (let i=0;i<team.length;i++) {
      const along = center-half+i*gap;
      depths.some(depth=>add(along,depth));
    }
    // Fill gaps around blocked cells or a teammate already holding part of the edge.
    for (const depth of depths) {
      for (let offset=.2;slots.length<team.length && offset<=2*limit+.2;offset+=.2) {
        add(Math.max(-limit,center-offset),depth);
        if (slots.length<team.length) add(Math.min(limit,center+offset),depth);
      }
    }
    // Keep the order marker on the requested edge even if the group splits.
    const face = edge.point(center,edge.edge);
    const anchor = edge.point(center,edge.edge+1);
    const point = slots.length ? {
      x:slots.reduce((sum,p)=>sum+p.x,0)/slots.length,
      z:slots.reduce((sum,p)=>sum+p.z,0)/slots.length,
    } : anchor;
    if (slots.length<team.length) {
      const start = [anchor,...slots,edge.point(center,edge.edge+1.5),edge.point(center,edge.edge+2.5)]
        .find(p=>cellOk(p.x,p.z));
      if (start) fillNearby(slots,team.length,edge.source,start,face,anchor,free);
    }
    // A completely surrounded wreck has no usable face. Let normal pathfinding approach the pile.
    return slots.length ? {edge,slots,point} : null;
  });
}

// Search only the sheltered side of the line. Walking the same grid as the
// agents rules out cover across fences or at the end of a long detour.
const SEARCH_STEPS = 9;
function fillNearby(slots:Slot[], count:number, source:object, start:Point, face:Point, anchor:Point, free:(p:Point)=>boolean) {
  const nx = anchor.x-face.x, nz = anchor.z-face.z;
  const queue = [{x:Math.floor(start.x)+.5,z:Math.floor(start.z)+.5,steps:0}];
  const seen = new Set<number>();
  const behind:Point[] = [];
  for (const {x,z,steps} of queue) {
    const key = Math.floor(z)*GW+Math.floor(x);
    const depth = (x-face.x)*nx+(z-face.z)*nz;
    if (seen.has(key) || depth<0 || !cellOk(x,z)) continue;
    seen.add(key);
    const p = {x,z};
    if (free(p)) {
      // The second obstacle must protect against fire from the same direction.
      const hit = coverAt(p,{x:x-3*nx,z:z-3*nz});
      if (hit && hit.source!==source) {
        slots.push({...p,cover:true});
        if (slots.length===count) return;
      } else if (depth>=2) behind.push(p);
    }
    if (steps<SEARCH_STEPS) {
      for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        queue.push({x:x+dx,z:z+dz,steps:steps+1});
      }
    }
  }

  // Leave the approach clear for agents heading to the front row.
  const clearance = (p:Point) => slots.every(q=>Math.hypot(p.x-q.x,p.z-q.z)>=1.6);
  for (const p of behind) {
    if (clearance(p)) slots.push(p);
    if (slots.length===count) return;
  }
  for (const p of behind) {
    if (free(p)) slots.push(p);
    if (slots.length===count) return;
  }
}
