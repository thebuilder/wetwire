// The contract maps, drawn as vectors into a bitmap with each colour's brightness in the
// channel the CRT reads for its hue: red for phosphor, green for alert, blue for accent.
import { trail } from './kessel';
import { SEED, setSEED, TAU, clamp } from './core';
import { CX0, CX1, CZ0, CZ1, ROADX, compoundTrees, compoundVan, ruskPost } from './world_build';
import { LEVEL, LEVELS, buildRoadNet, setLEVEL } from './layout';
import { hasIntel } from './missions';

const cache = new Map<string, HTMLCanvasElement>();
function cached(key: string, w: number, h: number, draw: (c: HTMLCanvasElement) => void) {
  const k = key + '|' + w + 'x' + h; let c = cache.get(k);
  if (!c) { if (cache.size > 32) cache.clear(); c = document.createElement('canvas'); c.width = w; c.height = h; draw(c); cache.set(k, c); }
  return c;
}
export const briefBitmap = (def, w: number, h: number) => cached('brief:' + def.id + ':' + hasIntel(def), w, h, (c) => drawBriefMap(c, def));

// Only the first half second redraws vectors. Settled maps use the cached bitmap.
const plot = document.createElement('canvas');
export function plotBrief(def, map: HTMLCanvasElement, elapsed: number) {
  if (elapsed >= 500) return map;
  if (plot.width !== map.width || plot.height !== map.height) {
    plot.width = map.width; plot.height = map.height;
  }
  drawBriefMap(plot, def, elapsed);
  return plot;
}

// Reuse the level's seeded placements without advancing the generator during a briefing.
const woods: [number, number, number][] = [];
function drawWoods(g: CanvasRenderingContext2D, bounds: number[], X: (x: number) => number, Z: (z: number) => number, k: number) {
  if (!woods.length) {
    const seed = SEED;
    try { compoundTrees(bounds, (x,z,s) => woods.push([x,z,s])); }
    finally { setSEED(seed); }
  }
  // Stepped pine crowns are kept dimmer than structures.
  const scale = g.getTransform().a, w = g.canvas.width / scale, h = g.canvas.height / scale;
  for (const [x,z,size] of woods) {
    const px = Math.floor(X(x)), py = Math.floor(Z(z));
    if (px < 6 || py < 8 || px >= w - 6 || py >= h - 8) continue;
    const r = Math.max(2, Math.round(Math.min(4, k*1.6) * size));
    g.fillStyle = slate(27 + Math.round(19*size));
    for (let i=0; i<=r; i++) {
      g.fillRect(px-i, py-r-1+i, i*2+1, 1);
      if (i>0) g.fillRect(px-i, py-1+i, i*2+1, 1);
    }
    g.fillRect(px,py+r,1,2);
  }
}

// The terminal mixes its three phosphors additively. A little warm ink
// neutralises the mint cast on the cartography without changing other pages.
const slate = (value: number) => 'rgb(' + Math.round(.67*value) + ',' + Math.round(.29*value) + ',0)';
const exitInk = '#be0000', radioInk = '#680000', red = '#00ff00', gold = '#0000ff';
type Pin = { x: number; y: number; kind: 'start' | 'van' | 'exit' | 'target' | 'uplink'; label: string };

// Draw in screen pixels so the same symbols survive a small terminal and large sites.
function drawPins(g: CanvasRenderingContext2D, w: number, h: number, pins: Pin[], ms: number) {
  const small = h < 190 || w < 220;
  const font = small ? 14 : Math.min(20, Math.round(14 + w / 95));
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  // At overview scale a van, a radio and an agent can share a few pixels.
  // Leave the start fixed and use a short stem to the true site of its neighbour.
  const start = pins[0], separation = small ? 15 : 19;
  for (const p of pins.slice(1)) {
    const dx = p.x-start.x, dy = p.y-start.y, d = Math.hypot(dx,dy);
    if (!d || d >= separation) continue;
    g.beginPath(); g.moveTo(p.x,p.y);
    p.x = Math.round(start.x + dx*separation/d) + .5;
    p.y = Math.round(start.y + dy*separation/d) + .5;
    g.lineTo(p.x,p.y); g.strokeStyle = slate(131); g.stroke();
  }
  const boxes = pins.map(({ x, y, kind }) => {
    const r = kind === 'uplink' ? 5 : 8;
    return { x: x-r, y: y-r, w: r*2, h: r*2 };
  });
  for (const { x, y, kind, label } of pins) {
    const delay = kind === 'target' ? 390 : kind === 'uplink' ? 415 : 335;
    g.globalAlpha = clamp((ms-delay)/85,0,1);
    const color = kind === 'start' || kind === 'van' ? gold : kind === 'target' ? red : kind === 'exit' ? exitInk : radioInk;
    g.save();
    g.translate(x, y);
    const scale = small ? .76 : 1;
    g.scale(scale, scale);
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = 1.5;
    g.beginPath();
    if (kind === 'van') {
      // Cargo body, sloping cab and twin hover skids.
      g.fillRect(-10,-6,13,10);
      g.beginPath(); g.moveTo(3,-5); g.lineTo(6,-5); g.lineTo(10,0);
      g.lineTo(10,4); g.lineTo(3,4); g.fill();
      g.fillRect(-9,5,6,1.5); g.fillRect(3,5,6,1.5);
      g.fillStyle = '#000';
      g.fillRect(2,-5,1,8); g.fillRect(4,-3,2,3); g.fillRect(6,-1,2,1);
      g.fillRect(-8,-4,8,2);
    } else if (kind === 'start') {
      g.moveTo(0,-9); g.lineTo(8,7); g.lineTo(0,4); g.lineTo(-8,7); g.closePath();
      g.strokeStyle = '#000'; g.lineWidth = 3; g.stroke(); g.fill();
    } else if (kind === 'exit') {
      g.moveTo(1,-3); g.lineTo(1,-6); g.lineTo(-6,-6); g.lineTo(-6,6); g.lineTo(1,6); g.lineTo(1,3);
      g.moveTo(-3,0); g.lineTo(8,0); g.moveTo(4,-4); g.lineTo(8,0); g.lineTo(4,4);
      g.stroke();
    } else if (kind === 'target') {
      g.arc(0,0,7,0,TAU);
      for (let i=0; i<4; i++) { g.moveTo(4,0); g.lineTo(11,0); g.rotate(TAU/4); }
      g.stroke(); g.fillRect(-1.5,-1.5,3,3);
    } else {
      for (const a of [0,Math.PI]) { g.moveTo(Math.cos(a-.75)*5, Math.sin(a-.75)*5); g.arc(0,0,5,a-.75,a+.75); }
      g.moveTo(0,0); g.lineTo(0,5); g.moveTo(-2,5); g.lineTo(2,5); g.stroke();
      g.fillRect(-1.5,-1.5,3,3);
    }
    g.restore();
    if (!label) continue;
    const size = kind === 'uplink' ? Math.min(14, font) : font;
    g.font = size + 'px VT323, monospace';
    const bw = Math.ceil(g.measureText(label).width) + 8, bh = size + 1;
    const gap = kind === 'van' ? (small ? 11 : 15) : kind === 'uplink' ? 7 : small ? 9 : 13;
    const left = [x-gap-bw,y-bh/2], right = [x+gap,y-bh/2];
    const sides = kind === 'start' || kind === 'uplink' ? [left,right] : [right,left];
    sides.push([x-bw/2,y+gap], [x-bw/2,y-gap-bh]);
    // Keep the west breach and the footpath visible even if the label won't fit.
    if (kind === 'uplink' && start.kind === 'van') sides.length = 1;
    const pos = sides.find(([l,t]) => l >= 0 && t >= 0 && l+bw <= w && t+bh <= h &&
      boxes.every(b => l+bw <= b.x || t+bh <= b.y || l >= b.x+b.w || t >= b.y+b.h));
    if (!pos && kind === 'uplink') continue;
    const [l,t] = pos || (x > w/2 ? left : right);
    const ax = Math.round(Math.max(0,Math.min(w-bw,l))), ay = Math.round(Math.max(0,Math.min(h-bh,t)));
    boxes.push({x:ax, y:ay, w:bw, h:bh});
    g.fillStyle = '#000'; g.fillRect(ax,ay,bw,bh);
    g.fillStyle = color; g.fillText(label,ax+4,ay+bh/2);
  }
}

function drawBriefMap(cv: HTMLCanvasElement, def, ms = 500) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.width / dpr, h = cv.height / dpr;
  const g = cv.getContext('2d')!;
  g.setTransform(dpr,0,0,dpr,0,0);
  g.clearRect(0,0,w,h);
  const phase = (from: number, duration: number) => clamp((ms-from)/duration, 0, 1);
  // A dash that grows to the full length traces the actual edges of each shape.
  function trace(length: number, progress: number) {
    if (!progress || !length) { g.setLineDash([]); return; }
    if (progress < 1) g.setLineDash([length * progress, length]);
    g.stroke();
    g.setLineDash([]);
  }
  const comp = def.world === 'compound', intel = hasIntel(def), L = LEVELS[def.level];
  const [x0,z0,x1,z1] = comp ? [44,34,182,206] : L.bounds;
  const k = Math.min((w-26)/(x1-x0), (h-26)/(z1-z0));
  const X = (x: number) => Math.round(w/2 + (x-(x0+x1)/2)*k) + .5;
  const Z = (z: number) => Math.round(h/2 + (z-(z0+z1)/2)*k) + .5;
  // Registration marks and a faint survey grid, independent of world size.
  const pitch = Math.max(16, Math.round(10*k));
  g.globalAlpha = phase(0,90);
  g.fillStyle = slate(28);
  for (let x = Math.round(w/2)%pitch; x < w; x+=pitch) {
    for (let y = Math.round(h/2)%pitch; y < h; y+=pitch) {
      g.fillRect(x-1,y,3,1); g.fillRect(x,y-1,1,3);
    }
  }
  g.fillStyle = slate(88);
  for (const x of [0,w-1]) for (const y of [0,h-1]) {
    g.fillRect(x,y,x ? -9 : 9,1); g.fillRect(x,y,1,y ? -9 : 9);
  }
  function line(a,b,c,d,stroke,progress = 1) {
    g.beginPath(); g.moveTo(X(a),Z(b)); g.lineTo(X(c),Z(d));
    g.strokeStyle = stroke;
    trace(Math.hypot(X(c)-X(a), Z(d)-Z(b)), progress);
  }
  function rect(a,b,c,d,stroke,fill,progress = 1) {
    const x = X(a), y = Z(b), width = X(c)-x, height = Z(d)-y;
    if (fill) {
      const alpha = g.globalAlpha;
      g.globalAlpha *= progress;
      g.fillStyle = fill; g.fillRect(x,y,width,height);
      g.globalAlpha = alpha;
    }
    if (stroke) {
      g.beginPath(); g.rect(x,y,width,height); g.strokeStyle = stroke;
      trace(2*(width+height), progress);
    }
  }
  const pins: Pin[] = [];
  function pin(kind: Pin['kind'], spot: readonly number[], label = '') {
    pins.push({kind, x:X(spot[0]), y:Z(spot[1]), label});
  }
  if (comp) {
    g.globalAlpha = phase(70,200);
    drawWoods(g,L.bounds,X,Z,k);
    g.beginPath();
    for (const [x,z] of trail) g.lineTo(X(x),Z(z));
    g.strokeStyle = slate(60); g.lineWidth = Math.max(2,2.4*k); g.stroke();
    g.lineWidth = 1;
    g.globalAlpha = 1;
    rect(CX0,CZ0,CX1,CZ1,null,slate(5));
    // The approach draws north from the van. Trace both fence runs from the south gate.
    for (const [a,b] of [[z0,CZ0],[76,z1]]) {
      const road = phase(0,160);
      rect(ROADX-4,a,ROADX+4,b,null,slate(18),road);
      for (const x of [ROADX-4,ROADX+4]) line(x,b,x,a,slate(48),road);
      g.setLineDash([4,5]);
      line(ROADX,b,ROADX,b-(b-a)*road,slate(73));
    }
    const fence = slate(150);
    line(108,CZ1,CX0,CZ1,fence,phase(30,65));
    line(118,CZ1,CX1,CZ1,fence,phase(30,65));
    line(CX0,CZ1,CX0,100,fence,phase(95,65));
    line(CX0,95,CX0,CZ0,fence,phase(160,65));
    line(CX1,CZ1,CX1,CZ0,fence,phase(95,130));
    line(CX0,CZ0,108,CZ0,fence,phase(225,65));
    line(CX1,CZ0,118,CZ0,fence,phase(225,65));

    // Fence posts stop on either side of the west breach.
    g.globalAlpha = phase(220,110);
    for (let x=110; x<117; x+=1.4) line(x,155,x,156.5,slate(119));
    for (const z of [CZ0,CZ1]) {
      for (let x=CX0+8; x<CX1; x+=8) if (x<108 || x>118) line(x,z-1,x,z+1,slate(99));
      for (const x of [108,118]) rect(x-.5,z-1.6,x+.5,z+1.6,null,slate(174));
    }
    for (const x of [CX0,CX1]) for (let z=CZ0+8; z<CZ1; z+=8) {
      if (x===CX0 && z>95 && z<100) continue;
      line(x-1,z,x+1,z,slate(99));
    }
    for (const z of [95,100]) line(CX0-1.5,z,CX0+1.5,z,slate(168));
    for (const x of [66,160]) for (const z of [56,144]) {
      rect(x-2,z-2,x+2,z+2,slate(105),slate(26));
      line(x-2,z-2,x+2,z+2,slate(105)); line(x+2,z-2,x-2,z+2,slate(105));
    }
    for (const [a,b,c,d] of [[98,58,128,70],[70,80,92,90],[134,80,156,90],[76,108,96,118],[70,58,77,64],[136,56,158,72],[109,112,117,120]]) {
      const outline = phase(105 + (120-b)*1.5,130);
      g.globalAlpha = 1;
      rect(a,b,c,d,slate(104),slate(21),outline);
      g.globalAlpha = outline*outline;
      g.save(); g.beginPath(); g.rect(X(a),Z(b),X(c)-X(a),Z(d)-Z(b)); g.clip();
      for (let x = X(a); x < X(c)+Z(d)-Z(b); x+=5) {
        g.beginPath(); g.moveTo(x,Z(b)); g.lineTo(x-Z(d)+Z(b),Z(d)); g.strokeStyle=slate(40); g.stroke();
      }
      g.restore();
      line(a,b,c,b,slate(133),outline);
    }
    g.globalAlpha = phase(225,110);
    for (const [x,z] of [[124,100],[124,103],[134,124],[140,124],[84,136],[102,152],[119,152]]) {
      rect(x,z,x+5,z+1.6,null,slate(48));
    }
    const [mx,mz] = L.landmarks.mast;
    line(mx-2,mz+2,mx,mz-2,slate(137));
    line(mx,mz-2,mx+2,mz+2,slate(137));
    line(mx+2,mz+2,mx-2,mz+2,slate(137));
    pin('van', compoundVan, 'START / EXTRACT');
    if (intel) {
      pin('target', ruskPost, 'RUSK');
      for (const spot of [[107,181.9],[54,100.9],[80,67.9],[134,76.9]]) pin('uplink', spot);
    }
  } else {
    const net = briefNet(L);
    g.globalAlpha = phase(0,120);
    for (const [a,b,c,d] of L.voids || []) rect(a,b,c,d,null,slate(18));
    for (const r of L.roads) {
      g.beginPath();
      let length = 0;
      r.pts.forEach(([x,z],i) => {
        if (!i) { g.moveTo(X(x),Z(z)); return; }
        const [px,pz] = r.pts[i-1];
        length += Math.hypot(X(x)-X(px),Z(z)-Z(pz));
        g.lineTo(X(x),Z(z));
      });
      if (r.kind === 'path') { g.strokeStyle = slate(52); g.lineWidth = 1; g.setLineDash([2,3]); }
      else { g.strokeStyle = r.kind === 'alley' ? slate(27) : slate(30); g.lineWidth = Math.max(2, r.w*k); }
      trace(length,phase(0,200));
    }
    g.lineWidth = 1;
    g.globalAlpha = phase(115,120);
    for (const n of net.nodes) if (n.cul) { g.beginPath(); g.arc(X(n.x), Z(n.z), n.r*k, 0, TAU); g.fillStyle = slate(30); g.fill(); }
    const landmarks = {
      tower: def.id === 'courier' ? 'FREIGHT OFFICE' : def.id === 'halden' ? 'MERIDIAN HQ' : 'TOWER',
      market:'MARKET', factory:'FOUNDRY', terminal:'YARD', park:'PARK', field:'FIELD', parking:'PARKING',
      den:'DEN', apron:'VTOL', terminal_air:'TERMINAL', ctower:'CONTROL', hangar:'HANGAR', fuelfarm:'FUEL', poweryard:'POWER YARD', stash:'STASH'
    };
    let exit = L.extract;
    for (const zn of L.zones) {
      const [a,b,c,d] = zn.rect;
      if (zn.type === 'plaza') exit = [(a+c)/2,(b+d)/2+2];
      rect(a,b,c,d,slate(91),zn.type === 'tower' ? slate(36) : null,phase(115,195));
      const name = landmarks[zn.type];
      g.font = '14px VT323, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (ms >= 310 && name && (c-a)*k > g.measureText(name).width+4 && (d-b)*k >= 18) {
        g.fillStyle = slate(133); g.fillText(name,X((a+c)/2),Z((b+d)/2));
      }
    }
    for (const [a,b,c,d] of L.walls || []) rect(a,b,c,d,slate(88),slate(48),phase(135,180));
    if (def.id === 'bridge') {
      rect(0,36,108,46,null,slate(7)); rect(108,0,200,46,null,slate(7));
      for (const x of [22,54,86]) rect(x-4,36,x+4,46,slate(113),slate(51),phase(135,180));
    }
    const start = L.spots.start;
    const shared = exit && Math.hypot(start[0]-exit[0],start[1]-exit[1]) < 5;
    pin('start', start, shared ? 'START / EXTRACT' : 'START');
    if (exit && !shared) pin('exit', exit, 'EXTRACT');
    if (intel) {
      const spot = def.spot || {varga:'limo', courier:'van', halden:'halden'}[def.id];
      if (spot) pin('target', L.spots[spot], def.spotLabel || spot.toUpperCase());
      for (const u of net.uplinks) pin('uplink', u);
    }
  }
  if (ms <= 335) return;
  // Label one radio, away from the start and extraction cluster.
  const start = pins[0];
  const dist = (p: Pin) => Math.hypot(p.x-start.x, p.y-start.y);
  const radios = pins.filter(p => p.kind === 'uplink').sort((a,b) => dist(a)-dist(b));
  const radio = radios.find(p => dist(p) > 30) || radios[0];
  if (radio) radio.label = 'UPLINK';
  g.globalAlpha = phase(335,100);
  drawPins(g,w,h,pins,ms);
}
/* road net and payphones for a level without building it, for the briefing map */
const BRIEF: any = {};
function briefNet(L) {
  if (BRIEF[L.id]) return BRIEF[L.id];
  const keep = LEVEL; setLEVEL(L); const net = buildRoadNet(L.roads); setLEVEL(keep);
  for (const n of net.nodes) if (n.deg === 1 && n.adj.length && inPlayB(L, n.x, n.z, 4)) n.cul = 1;
  const cand = net.nodes.filter((n) => n.deg >= 3 && inPlayB(L, n.x, n.z, 8));
  return (BRIEF[L.id] = { nodes: net.nodes, uplinks: cand.filter((n, i) => i % 2 === 0).map((n) => [n.x, n.z]).concat((L.uplinks || []).map(u => [u.x,u.z])) });
}
const inPlayB = (L, x, z, m) => x >= L.bounds[0] + m && z >= L.bounds[1] + m && x <= L.bounds[2] - m && z <= L.bounds[3] - m;
