import { $, clamp, ctx, portraitPhone, REDUCED } from './core';
import { DPR, SW, SH, toScreen } from './engine';
import { WORLD } from './world_head';
import { MS, hackJob, target, time } from './setup';
import { device, deviceName, mobile, routeTo, wired } from './wetwire';
import { describePin, networkSource, pinPreview, selectWire } from './wirepanel';

// The pins live in the same CSS coordinate system as the game canvas, even
// when the phone is rotated. Their centers follow the underlying world points.
const icons = {
  uplink:'M5 4 2 7v7l3 3m14-13 3 3v7l-3 3M8 7l-2 2v3l2 2m8-7 2 2v3l-2 2M12 10v10m-4 0h8',
  cam:'M3 5h12v12H3zM15 10l6-4v12l-6-4zM6 8h4',
  fleet:'M3 17V9h18v8H3zm2-8 2-5h10l2 5M6 17v3m12-3v3M5 13h4m6 0h4',
  junction:'M9 3h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4m-6 4v-4h12v4',
  grid:'M13 2 5 14h6l-1 8 9-13h-7z',
  crane:'M3 21h9M6 21V5h4v16M3 8h18L9 3m9 5v6l2 2v2l-2 2h-2l-2-2v-2',
  van:'M2 17V6h12v11m0-8h4l4 5v3h-2m-5 0H9m-5 0H2m3-2h3v4H5zm11 0h3v4h-3z',
  device:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 19v3m6-3v3'
};
const pins = new Map<object,HTMLButtonElement>();
let focus = null;
let described: HTMLButtonElement | null = null;
const pos = n => toScreen(device(n).x,n.y ?? 1.2,device(n).z,[]);
const mint = '#85ffe1', amber = '#ffcb79', pink = '#ff809e';
function makePin(key, icon:string, select:()=>void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+(icons[icon] || icons.device)+'"/></svg><span></span>';
  b.onclick = () => { focus = null; select(); };
  b.onpointerenter = e => { if (e.pointerType !== 'touch') focus = key; };
  b.onfocus = () => { if (b.matches(':focus-visible')) focus = key; };
  b.onpointerleave = b.onblur = () => { if (focus === key) focus = null; };
  $('#wirePins').append(b);
  pins.set(key,b);
  return b;
}

function branch(a,b,color:string,active:boolean,bright:boolean,arc=false) {
  ctx.beginPath();
  ctx.moveTo(a[0],a[1]);
  // A small bend separates routes to nearly collinear devices at the quay.
  if (arc) {
    const dx=b[0]-a[0], dy=b[1]-a[1];
    const bend=Math.min(1,370*DPR/Math.max(1,Math.hypot(dx,dy)));
    ctx.quadraticCurveTo(a[0]+dx*.5+dy*.28*bend,a[1]+dy*.5-dx*.28*bend,b[0],b[1]);
  } else ctx.lineTo(b[0],b[1]);
  ctx.lineWidth = (bright ? 6 : 5)*DPR; ctx.strokeStyle = '#001711'; ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = (bright ? 2.7 : 1.8)*DPR;
  if (!active) ctx.setLineDash([7*DPR,5*DPR]);
  ctx.stroke(); ctx.setLineDash([]);
  if (active && arc) {
    ctx.strokeStyle = '#faffff'; ctx.lineWidth = 3*DPR;
    ctx.setLineDash([5*DPR,64*DPR]);
    ctx.lineDashOffset = REDUCED ? 0 : -performance.now()*.038*DPR;
    ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset=0;
  }
}

// Draw just the focused circuit. Other devices keep their small world
// markers until hovered, so traffic never fills the map with labels.
export function drawNetwork(nodes, hover, plan, drawForecast) {
  const source = networkSource(), active = source?.agent, preview = MS.wirePreview;
  const courier = MS.def.id === 'courier', w = SW/DPR, h = SH/DPR;
  const seen = new Set<object>();
  const chosen = plan?.n || MS.pendingDevice;
  const selectedKey = chosen && device(chosen);
  const card = $('#wireCard');
  const cw = card.offsetWidth, ch = card.offsetHeight;
  const compact = h <= 500;
  const top = 108;
  const objectiveLeft = $('#contractP').getBoundingClientRect().left;
  // The objective and menu share the entire top edge on portrait phones.
  const portrait = portraitPhone.matches;
  const positions = new Map<object,number[]>();
  const items = [], offscreen = [];
  function add(n, icon, name, selected, path = null) {
    const key = device(n), p = pos(n);
    const x = p[0]/DPR, y = p[1]/DPR;
    const hub = icon === 'uplink';
    const important = selected || n === source || path && (icon==='fleet' || icon==='crane' || icon==='van' || icon==='junction' || n.action || name==='QUAY GRID');
    if (!important && (x<42 || y<42 || x>w-42 || y>h-85 || (portrait || x>objectiveLeft-28) && y<top)) {
      // No room for a pin, but its wire still shows which way to pan.
      if (path) offscreen.push({key,path,p});
      return;
    }
    // Give the moving target its own callout above the road. Other pins
    // stay on the device unless two touch targets would overlap.
    let px = clamp(x,60,w-60), py = clamp(y,52,h-103);
    if (icon==='van') { px=clamp(x-65,60,w-65); py=clamp(y-68,52,h-103); }
    if (portrait || px>objectiveLeft-28) py = Math.max(py,top);
    if (!compact && w>1050 && px<225) py=Math.min(py,h-225);
    if (icon==='junction' && source && Math.abs(px-pos(source)[0]/DPR)<84) px = Math.max(50,px-32);
    const edge = x<0 || y<0 || x>w || y>h;
    for (const prior of items) {
      const dx=px-prior.location[0]/DPR, dy=py-prior.location[1]/DPR;
      if (Math.abs(dx)<48 && Math.abs(dy)<56) {
        const shift = prior.location[1]/DPR - 73;
        py = shift>(portrait ? top : 50) ? shift : prior.location[1]/DPR + 73;
      }
    }
    const pin = pins.get(key) || makePin(key,icon,()=>selectWire(hub ? {uplink:n} : n));
    seen.add(key);
    const bright = selected || focus===key || (hover && (hover.uplink || device(hover))===key);
    const color = icon==='van' ? pink : selected || bright ? amber : mint;
    const label = name + (wired(n) ? ' '+Math.ceil(n.relayUntil-time)+'S' : '');
    if (pin.lastElementChild.textContent!==label) pin.lastElementChild.textContent=label;
    if (pin.dataset.wire!==icon) pin.dataset.wire=icon;
    const named = (hub && !active) || wired(n) || bright || !icons[icon];
    const classes = ['wirePin', named ? 'named' : '', selected ? 'selected' : '', n===source ? 'source' : '', path || n===source ? 'connected' : '', edge ? 'edge' : ''].join(' ');
    if (pin.className!==classes) pin.className=classes;
    if (pin.dataset.name!==name) pin.dataset.name=name;
    const location = [px*DPR,py*DPR];
    positions.set(key,location);
    items.push({key,pin,location,p,edge,path,color,bright,selected,icon,n});
  }
  for (const u of WORLD.uplinks) {
    if (u===source || hover?.uplink===u || !source || courier && !active && (u.label==='PAYPHONE 111' || u.label==='QUAY RD'))
      add(u,'uplink',u.label,u===preview);
  }
  for (const n of nodes) {
    const at = device(n);
    const van = at===target && courier, selected = at===selectedKey;
    const hot = hover && device(hover)===at;
    if (!selected && !hot && !van && (!source || mobile(n))) continue;
    const path = source && routeTo(n,source);
    if (!selected && !hot && !van && !path) continue;
    if (n.type==='crane' && !selected && (MS.spooked || MS.caseDropped || MS.courierOut)) continue;
    const icon = van ? 'van' : n.type;
    add(n,icon,deviceName(n),selected,path);
  }
  for (const [k,pin] of pins) if (!seen.has(k)) {
    if (focus===k) focus = null;
    pin.remove(); pins.delete(k);
  }
  // Use the actual pin (including displaced pins and keyboard focus).
  // Comparing devices must never replace a selected or uploading program.
  const peek = !hackJob && focus && items.find(item=>item.key===focus && !item.selected);
  const estimate = peek && describePin(peek.n,peek.icon==='uplink');
  const onRoute = (key, via) => focus===via || plan?.path?.includes(key);
  for (const {key,path,p} of offscreen) {
    const via = path[path.length-1], highlight = onRoute(key,via);
    branch(positions.get(via) || pos(via),p,highlight ? amber : mint,!!active,highlight,true);
  }
  // Draw each hop from its real parent, including paths via live relays.
  for (const item of items) {
    const {path,location,bright,color,edge,p} = item;
    if (path) {
      const via = path[path.length-1];
      const highlight = bright || onRoute(item.key,via);
      branch(positions.get(via) || pos(via),location,highlight ? amber : color,!!active,highlight,true);
    }
    if (Math.hypot(location[0]-p[0],location[1]-p[1])>5*DPR)
      branch(location,p,color,false,false);
  }
  for (const item of items) {
    const {pin,location:[x,y],bright,color,icon,edge,p} = item;
    pin.style.transform = 'translate('+Math.round(x/DPR)+'px,'+Math.round(y/DPR)+'px)';
    pin.style.setProperty('--pin',color);
    if (edge) pin.style.setProperty('--angle',Math.atan2(p[1]-y,p[0]-x)+'rad');
    const side = icon==='junction' && x/DPR>145 ? 'left' :
      icon==='grid' && x/DPR<w-135 && !edge ? 'right' :
      icon==='uplink' && active ? 'below' : 'above';
    if (pin.dataset.side!==side) pin.dataset.side = side;
    pin.style.zIndex = bright ? '3' : icon==='uplink' ? '2' : '1';
  }
  const stop = courier && drawForecast(estimate || plan || (MS.pendingDevice && pinPreview(MS.pendingDevice).estimate));
  const tip = $('#wireTip');
  if (described !== (peek?.pin || null)) {
    described?.removeAttribute('aria-describedby');
    described = peek?.pin || null;
    described?.setAttribute('aria-describedby',tip.id);
  }
  tip.hidden = !peek;
  const marker = $('#wireStop');
  marker.hidden = !stop;
  const anchor = !card.hidden && (preview || plan?.n);
  if (!anchor && !peek && !stop) return;
  // Lay out the action first. Hovering another node must never move a button.
  const obstacles = [[objectiveLeft-8,0,w,top-34]];
  if (!compact && w>1050) obstacles.push([0,h-205,205,h]);
  if (anchor) {
    const at = device(anchor);
    const pin = plan && mobile(anchor) && MS.wireAnchor ? pos(MS.wireAnchor) : positions.get(at) || pos(anchor);
    const x = pin[0]/DPR, y = pin[1]/DPR;
    const places = [[x-26,y+32],[x-cw/2,y+32],[x-cw+26,y+32],[x-cw/2,y-ch-55],
      [x+34,y-ch-16],[x-cw-34,y-ch-16],[x-cw/2,y+76],
      [x+30,y+12],[x-cw-70,y-ch/2],[x-24,y-ch-55],[x-cw+26,y-ch-55]];
    const labels = items.filter(item=>item.icon!=='van' || !mobile(anchor)).map(({location:[sx,sy],pin})=>{
      const px=sx/DPR, py=sy/DPR, side=pin.dataset.side;
      return [px-(side==='left'?130:46),py-(side==='above'?50:23),px+(side==='right'?120:46),py+(side==='below'?50:23)];
    });
    const [cx,cy] = placePanel(card,places,labels.concat(obstacles),w,h,cw,ch);
    obstacles.push([cx-6,cy-6,cx+cw+6,cy+ch+6]);
    const origin=positions.get(at) || pin;
    const to=[clamp(origin[0]/DPR,cx+10,cx+cw-10)*DPR,clamp(origin[1]/DPR,cy,cy+ch)*DPR];
    branch(origin,to,amber,true,false);
  }
  if (stop) obstacles.push([stop.x-21,stop.y-13,stop.x+21,stop.y+13]);
  if (peek) {
    const tw=tip.offsetWidth, th=tip.offsetHeight;
    const x=Math.round(peek.location[0]/DPR), y=Math.round(peek.location[1]/DPR);
    const r=peek.pin.offsetWidth/2;
    const choices = [[x+r,y-th/2],[x-r-tw,y-th/2],[x-tw/2,y-r-th],[x-tw/2,y+r],
      [x+r,y-r-th],[x-r-tw,y-r-th],[x+r,y+r],[x-r-tw,y+r]];
    const avoid = items.map(({location:[sx,sy],pin})=>{
      const px=Math.round(sx/DPR), py=Math.round(sy/DPR), pad=pin===peek.pin ? r : r+5;
      return [px-pad,py-pad,px+pad,py+pad];
    });
    const [left,up] = placePanel(tip,choices,avoid.concat(obstacles),w,h,tw,th);
    tip.classList.toggle('left',left+tw<=x);
    obstacles.push([left,up,left+tw,up+th]);
  }
  if (stop) {
    if (marker.textContent!==stop.label) marker.textContent=stop.label;
    const {x,y}=stop, mw=marker.offsetWidth, mh=marker.offsetHeight;
    for (const {location:[px,py],icon,p} of items) {
      obstacles.push([px/DPR-30,py/DPR-44,px/DPR+30,py/DPR+24]);
      if (icon==='van') obstacles.push([p[0]/DPR-35,p[1]/DPR-25,p[0]/DPR+35,p[1]/DPR+25]);
    }
    const places=[[x-mw/2,y-42-mh],[x-mw/2,y+42],
      [x+34,y-mh-19],[x-mw-34,y-mh-19],[x+34,y+19],[x-mw-34,y+19]];
    const [left,up]=placePanel(marker,places,obstacles,w,h,mw,mh);
    const dx=clamp(x,left,left+mw)-x, dy=up+mh/2-y;
    const edge=1/(Math.abs(dx)/18+Math.abs(dy)/10);
    if (edge<1) branch([(x+dx*edge)*DPR,(y+dy*edge)*DPR],[(x+dx)*DPR,(y+dy)*DPR],amber,true,false);
  }
}

function placePanel(panel,places,obstacles,w,h,cw,ch) {
  let best=Infinity, cx=0, cy=0;
  for (const [left,up] of places) {
    const tx=clamp(left,8,w-cw-8), ty=clamp(up,8,h-65-ch);
    let cost=Math.abs(tx-left)+Math.abs(ty-up);
    for(const [x0,y0,x1,y1] of obstacles)
      cost+=Math.max(0,Math.min(x1,tx+cw)-Math.max(x0,tx))*Math.max(0,Math.min(y1,ty+ch)-Math.max(y0,ty));
    if (cost<best) { best=cost; cx=tx; cy=ty; }
    if (!cost) break;
  }
  panel.style.transform='translate('+Math.round(cx)+'px,'+Math.round(cy)+'px)';
  return [cx,cy];
}
