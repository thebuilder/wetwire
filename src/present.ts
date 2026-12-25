import { STRIKE_R, STRIKE_RANGE, strikeAim, strikeReach } from './support';
import { drawWire } from './wireview';
import * as THREE from 'three';
import { CFG, Cr, LIGHT_TILE, REDUCED, TAU, U, angDiff, clamp, ctx, lerp } from './core';
import { syncFixture } from './world_load';
import { WORLD, barrels } from './world_head';
import { groundY, LEVEL } from './layout';
import { builds, crowdCut } from './crowd';
import { CARM, PART_MAX, TR_MAX, barrelMesh, decalMesh, itemMesh, partCol, partGeo, partPos, partSize, parts, crowdMesh, crowdMeshes, squadMesh, squadMeshes, shadowMesh, tankMesh, trCol, trGeo, trPos, tracers, trainCars, turretMesh } from './models';
import { DPR, SH, SW, VN_MAX, _v, snapCam, toScreen, vnCol, vnGeo, vnPos, vnShape, vnSize, groundAt } from './engine';
import { SAVE, WEAPONS } from './campaign';
import { CAR_HALF, MS, agents, beams, blackouts, cars, decals, dyn, flyers, hackJob, hackOn, hackT, people, pickups, selected, state, target, time, train, turrets } from './setup';
import { connectedUplinkFor, group, squadCenter, wallDist } from './sim';
import { fires } from './chaos';
import { aimLock } from './commands';
import { holdFire, hover, mouse, ptr, fieldPointer } from './input';
import { extractPos, placeVehiclePrompt, targetPos } from './hud';
import { drawCones, paused } from './tactical';
import { drawIntel, drawOrders, orderColor } from './fieldorders';

/* ================================================================ per-frame upload */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _e = new THREE.Euler(0, 0, 0, 'YXZ');
function setInst(mesh, i, x, y, z, yaw, sc) { _q.setFromAxisAngle(_y, yaw); _s.set(sc, sc, sc); _p.set(x, y, z); _m.compose(_p, _q, _s); mesh.setMatrixAt(i, _m); }
function setInstR(mesh, i, x, y, z, yaw, pitch, roll) { _e.set(pitch, yaw, roll, 'YXZ'); _q.setFromEuler(_e); _s.set(1, 1, 1); _p.set(x, y, z); _m.compose(_p, _q, _s); mesh.setMatrixAt(i, _m); }
const headings = new WeakMap<object,number>();
export function uploadPeople() {
  for (const mesh of crowdMeshes.values()) mesh.count = 0;
  for (const mesh of squadMeshes) if (mesh) mesh.count = 0;
  for (const p of people) {
    if (p.inCar) continue;
    const cut = p.fieldLook ? null : crowdCut(p, LEVEL?.style);
    const mesh = cut ? crowdMesh(cut) : squadMesh(p.idx, p.fieldLook);
    if (mesh.count >= mesh.instanceMatrix.count) continue;
    const n = mesh.count++, ac = mesh.geometry.attributes;
    // A little hysteresis keeps headings near a boundary from alternating
    // between adjacent sprite angles. Never feed this back into simulation.
    const facing = Math.PI / 16;
    let yaw = headings.get(p);
    if (yaw == null || Math.abs(yaw-p.yaw) > facing*.68) {
      yaw = Math.round(p.yaw/facing)*facing;
      headings.set(p,yaw);
    }
    const slide=p.dead ? Math.max(0,1-p.deadT*1.45)**2 : 0;
    setInst(mesh,n,p.x+(p.slideX||0)*slide,p.elev || groundY(p.x,p.z),p.z+(p.slideZ||0)*slide,yaw,p.scale);
    ac.iColor.setXYZ(n, p.color[0], p.color[1], p.color[2]);
    ac.iSkin.setXYZ(n, p.skin[0], p.skin[1], p.skin[2]);
    ac.iAnim.setXYZW(n, p.phase, p.walk, p.aim, p.dead ? p.deadT : p.knock ? Math.min(1, p.stun * 2.5) : 0);
    ac.iMove.setXYZW(n, p.kickT != null ? Math.exp(-(time - p.kickT) * 16) : 0, p.flash > 0 ? Math.min(1, p.flash / 0.12) : 0, p.fallDir || 1, (p.id * 0.618) % 1);
    let rim = p.rim;
    if (p.kind === 'cop' && p.fac === 'law' && p.alerted) rim = Math.floor(time * 4 + p.id) % 2 ? [1, 0.15, 0.2] : [0.2, 0.4, 1];
    if (p.stun > 0 && !p.dead && !p.knock) rim = [1, 1, 1];
    if (p.burnT > 0 && !p.dead) { const f = 0.7 + 0.3 * Math.sin(time * 31 + p.id); rim = [2.4 * f, 0.9 * f, 0.15 * f]; }
    ac.iRim.setXYZ(n, rim[0], rim[1], rim[2]);
    const gun = p.slots ? p.slots[p.cur] : p.weapon;
    const style = cut ? builds[cut] : 5 + p.fieldLook.outfit;
    // Negative poses blend into cover, positive poses are guard gestures.
    const pose=p.dead || REDUCED ? 0 : p.idleAction==='talk' ? 3+p.glance*.4 :
      p.idleAction==='smoke' ? 4 : p.idleAction==='check' ? 5 : p.idleAction==='shelter' ? 6 : 0;
    ac.iMisc.setXYZW(n,p.umb,p.armed ? WEAPONS[gun]?.rig || 1 : 0,style,pose-(p.crouch||0));
  }
  for (const mesh of [...crowdMeshes.values(), ...squadMeshes]) {
    if (!mesh) continue;
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) continue;
    mesh.instanceMatrix.updateRange.count = mesh.count * 16;
    mesh.instanceMatrix.needsUpdate = true;
    for (const k of ['iColor', 'iSkin', 'iAnim', 'iRim', 'iMisc', 'iMove']) {
      const attr = mesh.geometry.attributes[k] as THREE.InstancedBufferAttribute;
      attr.updateRange.count = mesh.count * attr.itemSize;
      attr.needsUpdate = true;
    }
  }
}
function uploadTinted(mesh, list, fn) {
  const ac = mesh.geometry.attributes; let n = 0;
  for (const it of list) { if (n >= mesh.instanceMatrix.count) break; fn(it, n, ac); n++; }
  mesh.count = n; mesh.instanceMatrix.needsUpdate = true; ac.iColor.needsUpdate = true; ac.iAnim.needsUpdate = true;
}
const CAR_TYPES = ['sedan', 'van', 'police', 'limo', 'spinner', 'jeep', 'truck', 'vtol'];
// Render-only suspension. Use simulation time so a tactical pause also
// freezes the lean, and sample the shortest turn across the yaw wrap.
const suspension = new WeakMap<object, { t:number, yaw:number, speed:number, pitch:number, roll:number, lift:number }>();
function hoverPose(c) {
  const speed = clamp(c.speed/12,0,1);
  const lift = c.stall > 0 ? -.1 : .28 + speed*.17;
  let pose = suspension.get(c);
  if (!pose) {
    pose = { t:time, yaw:c.yaw, speed:c.speed, pitch:0, roll:0, lift };
    suspension.set(c,pose);
  }
  const dt = time - pose.t;
  if (dt > 0) {
    const k = 1 - Math.exp(-dt*6);
    const turn = angDiff(pose.yaw,c.yaw)/dt;
    const acceleration = (c.speed-pose.speed)/dt;
    pose.roll = lerp(pose.roll, -clamp(turn*.07,-.15,.15)*speed, k);
    pose.pitch = lerp(pose.pitch, -clamp(acceleration*.006,-.065,.055), k);
    pose.lift = lerp(pose.lift, lift, k);
    pose.t = time; pose.yaw = c.yaw; pose.speed = c.speed;
  }
  return pose;
}
export function uploadCars() {
  const by: any = {}; for (const t of CAR_TYPES) by[t] = [];
  shadowMesh.visible = hackT < .5;
  const shadows = [...flyers];
  for (const c of cars) if (!c.gone) {
    by[c.model].push(c);
    if (c.model !== 'vtol' && !c.wreck) shadows.push(c);
  }
  for (const t of CAR_TYPES) {
    if (t === 'spinner') continue;
    uploadTinted(CARM[t], by[t], (c, i, ac) => {
      if (c.wreck && c.wp == null) { c.wp = Cr(-0.07, 0.07); c.wr = Cr(-0.13, 0.13); }
      if (c.wreck || t === 'vtol') {
        const y = c.wreck ? -.3 : .08 + Math.sin(time*3+c.id)*.03;
        setInstR(CARM[t],i,c.x,y+(c.alt || 0),c.z,c.yaw,c.wreck ? c.wp : 0,c.wreck ? c.wr : 0);
      } else {
        const pose = hoverPose(c);
        const bob = REDUCED || c.stall > 0 ? 0 : .065*Math.sin(time*2.3+c.id);
        setInstR(CARM[t],i,c.x,pose.lift+bob,c.z,c.yaw,REDUCED ? 0 : pose.pitch,REDUCED ? 0 : pose.roll);
      }
      const f = c.flash > 0 ? 2.5 : 1; ac.iColor.setXYZ(i, c.color[0] * f, c.color[1] * f, c.color[2] * f);
      const g = c.hackT > 0 ? [0.4, 2, 1.7] : c.stall > 0 && !c.wreck ? [0.15, 0.15, 0.15] : c.glow;
      const courier = c === target && MS?.def?.id === 'courier' && !MS.courierOut && !MS.caseDropped;
      const power = t === 'vtol' ? 1 : .56;
      ac.iAnim.setXYZW(i,g[0]*power,g[1]*power,g[2]*power,c.wreck ? 1 + clamp(c.burn/14,0,1) : courier ? -1 : 0);
    });
  }
  uploadTinted(CARM.spinner, flyers, (f, i, ac) => {
    const x = f.ax ? f.pos : f.lane, z = f.ax ? f.lane : f.pos, yaw = f.ax ? (f.speed > 0 ? Math.PI / 2 : -Math.PI / 2) : (f.speed > 0 ? 0 : Math.PI);
    setInst(CARM.spinner, i, x, f.y + Math.sin(time + f.ph) * 0.3, z, yaw, 1);
    ac.iColor.setXYZ(i, f.color[0], f.color[1], f.color[2]); ac.iAnim.setXYZW(i, f.glow[0], f.glow[1], f.glow[2], 0);
  });
  uploadTinted(shadowMesh, shadows, (f, i, ac) => {
    if (f.model) {
      const [w,l] = CAR_HALF[f.model];
      _q.setFromAxisAngle(_y,f.yaw);
      _p.set(f.x,groundY(f.x,f.z)+.045,f.z);
      _s.set(w*2.85,1,l*2.22);
      shadowMesh.setMatrixAt(i,_m.compose(_p,_q,_s));
      const power = f.stall > 0 ? 0 : 1;
      ac.iColor.setXYZ(i,f.glow[0]*power,f.glow[1]*power,f.glow[2]*power);
      ac.iAnim.setXYZW(i,2,0,0,0);
      return;
    }
    const x = f.ax ? f.pos : f.lane, z = f.ax ? f.lane : f.pos;
    setInst(shadowMesh, i, x, groundY(x, z) + 0.02, z, f.ax ? Math.PI / 2 : 0, 3.4 - f.y * 0.03);
    ac.iColor.setXYZ(i, 0, 0, 0); ac.iAnim.setXYZW(i, 1, f.ph, 0, 0);
  });
  const drum = (b, i, ac, mesh) => {
    setInst(mesh, i, b.x, groundY(b.x, b.z), b.z, 0, 1);
    const f = b.flash > 0 ? 2.2 : 1; ac.iColor.setXYZ(i, b.col[0] * f, b.col[1] * f, b.col[2] * f);
    const blink = b.fuse > 0 ? (Math.floor(time * 10) % 2 ? 1 : 0.2) : 0.35; ac.iAnim.setXYZW(i, 1.8 * blink, 0.35 * blink, 0.05, 0);
  };
  uploadTinted(barrelMesh, barrels.filter((b) => !b.dead && !b.big), (b, i, ac) => drum(b, i, ac, barrelMesh));
  uploadTinted(tankMesh, barrels.filter((b) => !b.dead && b.big), (b, i, ac) => drum(b, i, ac, tankMesh));
  uploadTinted(turretMesh, turrets, (t, i, ac) => {
    setInst(turretMesh, i, t.x, 0.15, t.z, t.yaw, 1);
    const f = t.flash > 0 ? 2 : 1; ac.iColor.setXYZ(i, 0.35 * f, 0.36 * f, 0.4 * f);
    const pulse = 0.75 + 0.25 * Math.sin(time * 6 + t.x), g = t.friendly > 0 ? [0.3 * pulse * 2, 1 * pulse * 2, 0.85 * pulse * 2] : [2.2 * pulse, 0.15, 0.25]; ac.iAnim.setXYZW(i, g[0], g[1], g[2], t.dead ? 1 : 0);
  });
  uploadTinted(decalMesh, decals, (d, i, ac) => { setInst(decalMesh, i, d.x, d.y, d.z, d.yaw, d.s); ac.iColor.setXYZ(i, d.col[0], d.col[1], d.col[2]); ac.iAnim.setXYZW(i, d.ty || 0, d.seed || 0, 0, 0); });
  uploadTinted(itemMesh, pickups.filter((q) => !q.uses), (it, i, ac) => {
    setInst(itemMesh, i, it.x, groundY(it.x, it.z) + 0.35 + Math.sin(time * 2.5 + it.spin) * 0.06, it.z, it.spin * 0.8, it.id === 'launcher' || it.id === 'minigun' ? 1.8 : 1.4);
    ac.iColor.setXYZ(i, 0.3, 0.31, 0.34);
    const g = SAVE.avail.includes(it.id) ? [0.3, 1, 0.85] : [1, 0.62, 0.18]; ac.iAnim.setXYZW(i, g[0], g[1], g[2], 0);
  });
  if (WORLD.hoist) {
    const { rig, cable, cargo } = WORLD.hoist;
    const t = MS.transfer ? time - MS.transfer : -1;
    const ease = (v:number) => .5 - .5*Math.cos(Math.PI*clamp(v,0,1));
    const idle = 198+9*Math.cos(time*.24);
    const approach = MS.manifestStart ? ease((time-MS.manifestStart)/3) : 0;
    const dock = lerp(idle,187,approach);
    const x = t >= 0 ? lerp(lerp(dock,target.x,ease(t)),180,ease((t-2)/2)) :
      MS.manifest > time ? dock : lerp(idle,dock,1-ease((time-(MS.manifestStart || 0)-30)/3));
    const y = t >= 0 ? 9 - 5.6*ease(t) + 5.6*ease(t-1) - 8*ease((t-4)/2) + 8*ease(t-6) : 9+1.4*Math.sin(time*.6);
    rig.position.set(x,24,104); cable.position.set(x,23.5,104); cable.scale.y = 23.05-y;
    cargo.position.set(x,y,104);
  }
  trainCars.forEach((m, i) => { m.position.set(WORLD.rail, 9.0, train.z - i * 11.2); m.updateMatrixWorld(); });
  for (const p of Object.values<any>(WORLD.props || {})) {
    p.mesh.visible=p.visible;
    p.mesh.position.set(p.x,p.y,p.z);
    p.mesh.rotation.x=p.pitch || 0;
    p.mesh.updateMatrixWorld();
  }
  for (const gt of WORLD.gates) if (gt.mesh) { gt.mesh.position.set(gt.x0 + gt.open * (gt.x1 - gt.x0) * 0.92, 0, gt.z); gt.mesh.updateMatrixWorld(); }
}
export function uploadFX() {
  const n = Math.min(parts.length, PART_MAX);
  for (let i = 0; i < n; i++) {
    const p = parts[i], f = p.life / p.max;
    partPos[i * 3] = p.x; partPos[i * 3 + 1] = p.y; partPos[i * 3 + 2] = p.z;
    partCol[i * 3] = p.c[0] * f; partCol[i * 3 + 1] = p.c[1] * f; partCol[i * 3 + 2] = p.c[2] * f;
    partSize[i] = p.size * (0.5 + 0.5 * f);
  }
  partGeo.setDrawRange(0, n);
  partGeo.attributes.position.needsUpdate = true; partGeo.attributes.aCol.needsUpdate = true; partGeo.attributes.aSize.needsUpdate = true;
  let m = 0;
  const line = (x0, y0, z0, x1, y1, z1, c) => { if (m >= TR_MAX) return; trPos.set([x0, y0, z0, x1, y1, z1], m * 6); trCol.set([c[0], c[1], c[2], c[0], c[1], c[2]], m * 6); m++; };
  for (const t of tracers) { const f = t.life / t.max; line(t.x0, t.y0, t.z0, t.x1, t.y1, t.z1, [t.c[0] * f, t.c[1] * f, t.c[2] * f]); }
  for (const t of WORLD.towers) {
    if (!t.spotOn) continue;
    const [lx, ly, lz] = t.lamp, bc = [0.16, 0.17, 0.2];
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; line(lx, ly, lz, t.spot[0] + Math.cos(a) * 2.6, 0.1, t.spot[1] + Math.sin(a) * 2.6, bc); }
    line(lx, ly, lz, t.spot[0], 0.1, t.spot[1], [0.3, 0.32, 0.36]);
  }
  trGeo.setDrawRange(0, m * 2); trGeo.attributes.position.needsUpdate = true; trGeo.attributes.aCol.needsUpdate = true;
}
// A lamp contributes to every tile its radius touches, even across a camera pan.
// Reuse the buckets and grow the texture only when the busiest tile needs more space.
const lightTiles: number[][] = [];
export function uploadLights() {
  const { x, y:z, z:right, w:bottom } = U.uBounds.value;
  const cols = Math.ceil((right-x)/LIGHT_TILE), rows = Math.ceil((bottom-z)/LIGHT_TILE);
  const size = cols*rows;
  for (let i=0; i<size; i++) (lightTiles[i] ??= []).length = 0;
  let peak = 0;
  function light(px:number, py:number, pz:number, r:number, red:number, green:number, blue:number, beam=0) {
    const x0 = clamp(Math.floor((px-x-r)/LIGHT_TILE),0,cols-1);
    const x1 = clamp(Math.floor((px-x+r)/LIGHT_TILE),0,cols-1);
    const z0 = clamp(Math.floor((pz-z-r)/LIGHT_TILE),0,rows-1);
    const z1 = clamp(Math.floor((pz-z+r)/LIGHT_TILE),0,rows-1);
    for (let j=z0; j<=z1; j++) for (let i=x0; i<=x1; i++) {
      const tile = lightTiles[j*cols+i];
      tile.push(px,py,pz,r,red,green,blue,beam);
      peak = Math.max(peak,tile.length);
    }
  }

  for (const a of agents) if (!a.dead && !a.inCar) light(a.x,(a.elev || 0)+2.6,a.z+.4,4,.5,.52,.56);
  for (const t of turrets) if (!t.dead) {
    const k = .7 + .3*Math.sin(time*6+t.x);
    if (t.friendly > 0) light(t.x,2.2,t.z,5,.3*k,1.1*k,.95*k);
    else light(t.x,2.2,t.z,5.5,1.8*k,.15*k,.2*k);
  }
  for (const f of fires) {
    const k = clamp(f.life/2.5,0,1)*(.8+.2*Math.sin(time*19+f.x));
    light(f.x,1.4,f.z,4+f.r*2.5,2.6*k,1.1*k,.3*k);
  }
  for (const p of people) if (p.burnT>0 && !p.dead) light(p.x,1.4,p.z,5,2.2,.9,.25);
  for (const d of dyn) {
    const f = d.life/d.max;
    light(d.x,d.y,d.z,d.r,d.c[0]*f,d.c[1]*f,d.c[2]*f);
  }
  for (const it of pickups) {
    const nw = it.id==='case' || !it.uses && !SAVE.avail.includes(it.id), k = .55+.25*Math.sin(time*4+it.spin);
    light(it.x,.9,it.z,3.2,(nw?1.4:.3)*k,(nw ? .85 : 1.1)*k,(nw ? .25 : .95)*k);
  }
  for (const t of WORLD.towers) if (t.spotOn) {
    light(t.spot[0],2.4,t.spot[1],7.5,2.2,2.3,2.5);
    light(t.lamp[0],t.lamp[1],t.lamp[2],5,1.2,1.25,1.35);
  }
  for (const f of WORLD.fixtures) {
    const offline=f.dead || MS.powerLost || f.ref.off>0 ||
      (f.fixture==='Camera' && blackouts.some(b=>Math.hypot(f.x-b.x,f.z-b.z)<b.r));
    syncFixture(f,!!offline);
  }
  for (const L of WORLD.lights) if (!(L.off>0)) {
    const k = L.kind==='neon' && Math.sin(time*23+L.x)>.995 ? .3 : 1;
    light(L.x,L.y,L.z,L.r,L.c[0]*k,L.c[1]*k,L.c[2]*k);
  }
  for (const c of cars) {
    if (c.gone) continue;
    if (c.wreck) {
      if (c.burn>0) {
        const f = clamp(c.burn/6,0,1)*(.75+.25*Math.sin(time*17+c.id));
        light(c.x,1.6,c.z,10,2.2*f,.95*f,.25*f);
      }
      continue;
    }
    if ((c.parked && c.driver!=='player') || c.stall>0) continue;
    // The spare light channel encodes heading. Zero keeps a radial light.
    const sn=Math.sin(c.yaw), cs=Math.cos(c.yaw);
    light(c.x+sn*1.8,1.05,c.z+cs*1.8,16,2.6,2.35,1.95,Math.atan2(sn,cs)+4);
    if (c.model==='police') {
      const b = Math.floor(time*5)%2;
      light(c.x,2,c.z,9,b?1.6:.2,.2,b ? .3 : 1.8);
    }
  }
  if (WORLD.kind==='city') for (const t of trainCars) light(t.position.x,8.5,t.position.z,10,.3,1,.85);

  let tex = U.uLights.value;
  if (!tex || tex.image.width*4 < peak+4 || tex.image.height < size) {
    const width = THREE.MathUtils.ceilPowerOfTwo(1+peak/4);
    tex?.dispose();
    tex = new THREE.DataTexture(new Float32Array(width*size*4),width,size,THREE.RGBAFormat,THREE.FloatType);
    U.uLights.value = tex;
  }
  const {data,width} = tex.image;
  for (let i=0; i<size; i++) {
    const row = i*width*4;
    data[row] = lightTiles[i].length/8;
    data.set(lightTiles[i],row+4);
  }
  tex.needsUpdate = true;
  for (let i = 0; i < 4; i++) { const b = blackouts[i]; if (b) U.uBlack.value[i].set(b.x, b.z, b.r, clamp(b.t, 0, 1)); else U.uBlack.value[i].set(0, 0, 0, 0); }
}
export function uploadCut(LW: number, LH: number, PPU: number) {
  let n = 0;
  if (CFG.cut) for (const a of agents) {
    if (a.dead || a.inCar || n >= 4) continue;
    _v.set(a.x, 1.0, a.z).project(snapCam);
    _p.set(a.x, 1.0, a.z).applyMatrix4(snapCam.matrixWorldInverse);
    U.uCut.value[n].set((_v.x * 0.5 + 0.5) * LW, (_v.y * 0.5 + 0.5) * LH, -_p.z, 4.2 * PPU * 0.55 + 10);
    n++;
  }
  const inside = MS?.def?.id === 'airfield' && target && !target.dead && !target.inCar;   // walking out under the terminal roof
  if (CFG.cut && (inside || MS?.def?.id === 'courier' && !MS.hasCase)) {
    const [x,z] = targetPos();
    _v.set(x,1.3,z).project(snapCam);
    _p.set(x,1.3,z).applyMatrix4(snapCam.matrixWorldInverse);
    U.uCut.value[n++].set((_v.x*.5+.5)*LW, (_v.y*.5+.5)*LH, -_p.z, 3.4*PPU+10);
  }
  for (; n < U.uCut.value.length; n++) U.uCut.value[n].set(0, 0, 0, 0);
}
const LVC = { civil: [0.53, 0.98, 0.87], sec: [1, 0.77, 0.42], mil: [1, 0.36, 0.51] };
export let hackList = [];
export function setHackList(v: typeof hackList) { return hackList = v; }
export function uploadVec() {
  let n = 0;
  const put = (x, y, z, c, s, sh) => { if (n >= VN_MAX) return; vnPos[n * 3] = x; vnPos[n * 3 + 1] = y; vnPos[n * 3 + 2] = z; vnCol[n * 3] = c[0]; vnCol[n * 3 + 1] = c[1]; vnCol[n * 3 + 2] = c[2]; vnSize[n] = s; vnShape[n] = sh; n++; };
  for (const u of WORLD.uplinks) {
    const hv = hover && hover.uplink === u;
    put(u.x, 1.2, u.z, u.agent ? [1, 1, 1] : [0.53, 0.98, 0.87], hv ? 24 : u.agent ? 18 : 14, 1);
  }
  for (const nd of hackList) {
    const hv = hover && !hover.uplink && hover.label === nd.label;
    const inR = !!connectedUplinkFor(nd);
    let c = (nd.cd || 0) > 0 ? [0.3, 0.4, 0.4] : LVC[nd.level];
    if (!inR) c = c.map((v) => v * 0.4);
    put(nd.x, nd.y, nd.z, c, hv ? 22 : nd.type === 'car' ? 10 : 13, 0);
  }
  for (const p of people) {
    if (p.dead || p.inCar) continue;
    const g = group(p); const c = p.kind === 'agent' ? [0.6, 1, 0.92] : g === 'P' ? [0.4, 0.9, 0.8] : g === 'L' ? [0.4, 0.6, 1] : g === 'C' ? [1, 0.36, 0.51] : [0.2, 0.45, 0.4];
    put(p.x, (p.elev || 0) + 1, p.z, c, p.kind === 'agent' ? 9 : g === 'N' ? 4 : 7, p.kind === 'agent' ? 1 : 2);
  }
  vnGeo.setDrawRange(0, n);
  for (const k of ['position', 'aCol', 'aSize', 'aShape']) vnGeo.attributes[k].needsUpdate = true;
}

/* ================================================================ overlay (2D vector UI) */
function bracket(x, y, w, h, l, col) {
  ctx.strokeStyle = col; ctx.beginPath();
  const L = l * DPR, x0 = Math.round(x - w / 2) + 0.5, y0 = Math.round(y - h / 2) + 0.5, x1 = Math.round(x + w / 2) + 0.5, y1 = Math.round(y + h / 2) + 0.5;
  ctx.moveTo(x0, y0 + L); ctx.lineTo(x0, y0); ctx.lineTo(x0 + L, y0); ctx.moveTo(x1 - L, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + L);
  ctx.moveTo(x1, y1 - L); ctx.lineTo(x1, y1); ctx.lineTo(x1 - L, y1); ctx.moveTo(x0 + L, y1); ctx.lineTo(x0, y1); ctx.lineTo(x0, y1 - L); ctx.stroke();
}
export function label(t, x, y, col, align?) { ctx.fillStyle = col; ctx.textAlign = align || 'center'; ctx.fillText(t, Math.round(x), Math.round(y)); }
export function groundRing(x, z, r, col, dash, y?) {
  const s = [0, 0, 0]; ctx.strokeStyle = col; if (dash) ctx.setLineDash(dash); ctx.beginPath();
  for (let k = 0; k <= 32; k++) { const a = k / 32 * TAU; toScreen(x + Math.cos(a) * r, y || 0.1, z + Math.sin(a) * r, s); if (k) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); }
  ctx.stroke(); if (dash) ctx.setLineDash([]);
}
// Edge arrows stay clear of the HUD. Panels move rarely, so measure them twice a second.
let panels: DOMRect[] = [], panelsAt = 0;
function underPanel(x: number, y: number) {
  const now = performance.now(), m = 22;
  if (now - panelsAt > 500) {
    panelsAt = now;
    panels = [...document.querySelectorAll('#squadP, #contractP, #scanW, #actions, #missionControls, #log')].map(e => e.getBoundingClientRect()).filter(r => r.width && r.height);
  }
  return panels.some(r => x / DPR > r.left - m && x / DPR < r.right + m && y / DPR > r.top - m && y / DPR < r.bottom + m);
}
export function drawOverlay() {
  ctx.clearRect(0, 0, SW, SH);
  if (!MS || !MS.def || MS.arrival) return;
  placeVehiclePrompt();
  ctx.lineWidth = Math.max(1, Math.round(DPR)); ctx.font = (16 * DPR) + 'px VT323, monospace'; ctx.textBaseline = 'middle';
  const PH = 'rgba(134,250,221,', SG = 'rgba(255,91,130,', AM = 'rgba(255,196,107,';
  const s0 = [0, 0, 0], s1 = [0, 0, 0];
  const camsVisible = hackT > 0.05 || WORLD.cams.some(c => c.restricted || c.spot || c.hijackedUntil>time);
  if (camsVisible) for (const c of WORLD.cams) {
    const scout=c.hijackedUntil>time;
    if (c.dead || c.off>0 || MS.powerLost || blackouts.some(b=>Math.hypot(c.x-b.x,c.z-b.z)<b.r)) continue;
    if (!c.restricted && !c.spot && !scout && hackT<.05) continue;
    const col=scout ? PH+'.47)' : c.spot ? SG+'0.75)' : c.restricted ? AM+'.42)' : PH+(.45*hackT)+')';
    ctx.strokeStyle = col; ctx.beginPath();
    toScreen(c.x, 0.2, c.z, s0); ctx.moveTo(s0[0], s0[1]);
    for (let k=-10;k<=10;k++) {
      const a=c.yaw+k*.05, dx=Math.sin(a), dz=Math.cos(a);
      const r=wallDist(c.x,c.z,dx,dz,scout ? 24 : 15);
      toScreen(c.x+dx*r,.2,c.z+dz*r,s1);
      ctx.lineTo(s1[0],s1[1]);
    }
    if (scout) { ctx.fillStyle=PH+'.048)'; ctx.fill(); }
    ctx.closePath(); ctx.stroke();
  }
  for (const t of WORLD.towers) if (t.spotOn) groundRing(t.spot[0], t.spot[1], 3.4, AM + '0.35)', [3 * DPR, 3 * DPR]);
  const pulse=MS.hackPulse;
  if (pulse && time-pulse.start<.85 && !REDUCED) {
    const f=(time-pulse.start)/.85;
    groundRing(pulse.at.x,pulse.at.z,1+f*4,PH+(.85*(1-f))+')',[5*DPR,3*DPR]);
  }
  const kill = MS.killAt;
  if (kill && time - kill.t < .8) for (const k of [0, .12]) {
    const f = (time - kill.t) / .8 - k;
    if (f > 0) groundRing(kill.x, kill.z, 1 + f * 9, SG + (.9 * (1 - f)).toFixed(2) + ')', null);
  }
  if (state === 'play') drawCones(PH, SG, AM);
  if (hackOn) drawWire(hackList,hover);
  else if (state === 'play') drawOrders();
  if (hackJob) {
    const j = hackJob; toScreen(j.n.ref && j.n.ref.wreck !== undefined ? j.n.ref.x : j.n.x, j.n.y, j.n.ref && j.n.ref.wreck !== undefined ? j.n.ref.z : j.n.z, s0);
    ctx.strokeStyle = PH + '0.95)'; ctx.lineWidth = 2 * DPR; ctx.beginPath(); ctx.arc(s0[0], s0[1], 14 * DPR, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(j.t / j.dur, 0, 1)); ctx.stroke(); ctx.lineWidth = Math.max(1, Math.round(DPR));
    if (!hackOn) {
    toScreen(j.a.x, 2.3, j.a.z, s1);
    ctx.strokeStyle = PH + '0.5)'; ctx.setLineDash([2 * DPR, 4 * DPR]); ctx.beginPath(); ctx.moveTo(s1[0], s1[1]); ctx.lineTo(s0[0], s0[1]); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  for (const [a, t] of beams) {
    toScreen(a.x, 1.4, a.z, s0); toScreen(t.x, 1.6, t.z, s1);
    ctx.strokeStyle = SG + '0.95)'; ctx.beginPath(); ctx.moveTo(s0[0], s0[1]);
    for (let k = 1; k < 8; k++) { const f = k / 8; ctx.lineTo(lerp(s0[0], s1[0], f) + Cr(-4, 4) * DPR, lerp(s0[1], s1[1], f) + Cr(-4, 4) * DPR); }
    ctx.lineTo(s1[0], s1[1]); ctx.stroke();
    bracket(s1[0], s1[1], 18 * DPR, 18 * DPR, 4, SG + '0.95)');
  }
  for (const p of people) {
    if (p.dead || p.inCar) continue;
    const gy = p.elev || groundY(p.x, p.z);
    if (p.sleeper) { toScreen(p.x, gy + 2.5, p.z, s0); label(p.name, s0[0], s0[1] - 6 * DPR, PH + '.9)'); if (p.hp < p.maxHp) { const w = 16 * DPR; ctx.fillStyle = PH + '.25)'; ctx.fillRect(s0[0] - w / 2, s0[1] - 4 * DPR, w, 2 * DPR); ctx.fillStyle = PH + '.9)'; ctx.fillRect(s0[0] - w / 2, s0[1] - 4 * DPR, w * p.hp / p.maxHp, 2 * DPR); } }
    if (p.fac === 'follower') { toScreen(p.x, gy + 2.2, p.z, s0); ctx.strokeStyle = PH + '0.8)'; ctx.beginPath(); ctx.moveTo(s0[0] - 3 * DPR, s0[1] - 2 * DPR); ctx.lineTo(s0[0], s0[1] + 1 * DPR); ctx.lineTo(s0[0] + 3 * DPR, s0[1] - 2 * DPR); ctx.stroke(); continue; }
    if (p.fac !== 'corp' && p.fac !== 'law') continue;
    toScreen(p.x, gy + 2.3, p.z, s0);
    if (p.tagUntil>time && !p.tagCamera.dead && !MS.powerLost) {
      toScreen(p.x,gy+1,p.z,s1);
      bracket(s1[0],s1[1],19*DPR,28*DPR,4,PH+'.9)');
    }
    if (p.searchT) {
      ctx.font = (24 * DPR) + 'px VT323, monospace'; label('?', s0[0], s0[1] - 4 * DPR, AM + (.65 + .35 * Math.sin(time * 6)) + ')'); ctx.font = (16 * DPR) + 'px VT323, monospace';
    } else if (p.alerted) {
      ctx.font = (24 * DPR) + 'px VT323, monospace'; label('!', s0[0], s0[1] - 4 * DPR, SG + '0.95)'); ctx.font = (16 * DPR) + 'px VT323, monospace';
    } else if (p.sus > 0.04) {
      ctx.font = (24 * DPR) + 'px VT323, monospace'; label('?', s0[0], s0[1] - 4 * DPR, AM + (0.4 + 0.6 * p.sus) + ')'); ctx.font = (16 * DPR) + 'px VT323, monospace';
      const w = 12 * DPR; ctx.fillStyle = AM + '0.25)'; ctx.fillRect(s0[0] - w / 2, s0[1] + 5 * DPR, w, 2 * DPR); ctx.fillStyle = AM + '0.95)'; ctx.fillRect(s0[0] - w / 2, s0[1] + 5 * DPR, w * p.sus, 2 * DPR);
    }
    if (p.hp < p.maxHp && p !== target) { const w = 16 * DPR; ctx.fillStyle = SG + '0.25)'; ctx.fillRect(s0[0] - w / 2, s0[1] + 9 * DPR, w, 2 * DPR); ctx.fillStyle = SG + '0.9)'; ctx.fillRect(s0[0] - w / 2, s0[1] + 9 * DPR, w * p.hp / p.maxHp, 2 * DPR); }
  }
  // Where guns pile up, only the one that matters most gets its name: new tech and supplies first.
  const named = [], rank = (it) => it.id === 'case' || it.uses ? 0 : SAVE.avail.includes(it.id) ? 2 : 1;
  for (const it of pickups.slice().sort((a, b) => rank(a) - rank(b))) {
    toScreen(it.x, groundY(it.x, it.z) + (it.uses ? 1.4 : 0.3), it.z, s0);
    if (s0[0] < 0 || s0[1] < 0 || s0[0] > SW || s0[1] > SH) continue;
    if (named.some(([x, y]) => Math.abs(x - s0[0]) < 92 * DPR && Math.abs(y - s0[1]) < 17 * DPR)) continue;
    named.push([s0[0], s0[1]]);
    const nw = it.id === 'case' || !it.uses && !SAVE.avail.includes(it.id), col = (nw ? AM : PH) + '0.85)';
    label(it.id === 'case' ? 'DATA CASE' : it.uses ? 'SUPPLIES' : WEAPONS[it.id].name + (nw ? ' // NEW' : ''), s0[0], s0[1] - 12 * DPR, col);
  }
  for (const a of agents) {
    if (a.dead) continue;
    const ax = a.inCar ? a.inCar.x : a.x, az = a.inCar ? a.inCar.z : a.z, gy = a.elev || groundY(ax, az);
    toScreen(ax, gy, az, s0); toScreen(ax, gy + (2.1-.46*(a.crouch||0)) * a.scale, az, s1);
    const h = Math.abs(s0[1] - s1[1]), cx = s0[0], cy = (s0[1] + s1[1]) / 2;
    const sel = selected.has(a);
    // amber: standing in light where someone could still notice
    const seen = a.lit && !a.inCar && people.some(p => !p.dead && !p.inCar && p.fac === 'corp' && (!p.alerted || p.searchT) && Math.hypot(p.x - ax, p.z - az) < 24);
    if (sel) bracket(cx, cy, h * 0.75 + 6 * DPR, h + 6 * DPR, 4, (seen ? AM : PH) + '0.95)');
    const segs = 10, sw = 2 * DPR, gap = 1 * DPR, tot = segs * sw + (segs - 1) * gap, fill = Math.ceil(a.hp / a.maxHp * segs);
    for (let i = 0; i < segs; i++) { ctx.fillStyle = i < fill ? (a.hp / a.maxHp < 0.3 ? SG + '0.95)' : PH + (sel ? '0.95)' : '0.55)')) : 'rgba(134,250,221,0.12)'; ctx.fillRect(Math.round(cx - tot / 2 + i * (sw + gap)), Math.round(s1[1] - 7 * DPR), sw, 3 * DPR); }
    if (a.reloadT > 0) { const w = WEAPONS[a.slots[a.cur]]; ctx.fillStyle = AM + '0.9)'; ctx.fillRect(Math.round(cx - tot / 2), Math.round(s1[1] - 3 * DPR), tot * (1 - a.reloadT / w.reload), 1 * DPR); }
    const ordered = !hackOn && !!(a.inCar ?? a).orders?.length;
    if (sel || (paused && ordered)) label(String(a.idx + 1), cx, s1[1] - 15 * DPR, ordered ? orderColor(a) : PH + '0.95)');
    if (a.link && !hackOn) label('UPLINK', cx, s0[1] + 9 * DPR, PH + '0.9)');
    else if (a.jackTo && a.linkT > 0) label('CONNECTING ' + Math.round(a.linkT / 3 * 100) + '%', cx, s0[1] + 9 * DPR, PH + '0.9)');
    if (a.ftarget && !a.ftarget.dead && !a.ftarget.wreck) {
      const t = a.ftarget; toScreen(t.x,t.fixture ? t.y : 1,t.z,s0);
      ctx.save(); ctx.translate(s0[0], s0[1]); ctx.rotate(time * 2); ctx.strokeStyle = SG + '0.9)'; ctx.strokeRect(-6 * DPR, -6 * DPR, 12 * DPR, 12 * DPR); ctx.restore();
    }
  }
  const edge = (x, y, col, txt) => {
    const mm = 40 * DPR, cx = SW / 2, cy = SH / 2;
    if (x > mm && x < SW - mm && y > mm && y < SH - mm) return false;
    const half = ctx.measureText(txt).width / 2;
    const dx = x - cx, dy = y - cy, k = Math.min((SW / 2 - mm) / Math.abs(dx || 1), (SH / 2 - mm) / Math.abs(dy || 1));
    let ex = cx + dx * k, ey = cy + dy * k; const a = Math.atan2(dy, dx);
    // the label sits behind the arrow, clear of it at any angle
    const back = Math.min((half + 13 * DPR) / Math.max(.01, Math.abs(Math.cos(a))), 18 * DPR / Math.max(.01, Math.abs(Math.sin(a))));
    const lx = Math.cos(a) * back, ly = Math.sin(a) * back;
    for (let i = 0; i < 30 && (underPanel(ex, ey) || underPanel(ex - lx, ey - ly)); i++) { ex += (cx - ex) * .05; ey += (cy - ey) * .05; }
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(a); ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(-8 * DPR, -6 * DPR); ctx.lineTo(4 * DPR, 0); ctx.lineTo(-8 * DPR, 6 * DPR); ctx.stroke(); ctx.restore();
    label(txt, ex - lx, ey - ly, col);
    return true;
  };
  // One arrow for everyone out of sight in the same direction.
  const away: { x: number; y: number; a: number; n: string; hit: boolean }[] = [];
  if (state === 'play' && !hackOn) for (const a of agents) {
    if (a.dead) continue;
    const at = a.inCar || a, hit = time - (a.lastHit ?? -9) < 1.2;
    toScreen(at.x, 1, at.z, s0);
    if (s0[0] > 0 && s0[0] < SW && s0[1] > 0 && s0[1] < SH) continue;
    const dir = Math.atan2(s0[1] - SH / 2, s0[0] - SW / 2), g = away.find(q => Math.abs(angDiff(q.a, dir)) < .22);
    if (g) { g.n += a.idx + 1; g.hit ||= hit; } else away.push({ x: s0[0], y: s0[1], a: dir, n: String(a.idx + 1), hit });
  }
  for (const g of away) edge(g.x, g.y, (g.hit && Math.floor(time * 6) % 2 ? SG : PH) + '0.95)', g.n);
  const sc = squadCenter(), k = MS.objs[0];
  const tp = targetPos();
  if (!hackOn && MS.manifest && !MS.caseDropped) {
    toScreen(180, .35, 104, s0);
    groundRing(180,104,1.3,AM+'0.95)',null);
    label('CASE DROP',s0[0],s0[1]-22*DPR,AM+'0.95)');
  }
  if(!hackOn && MS.pods && MS.purge>0) for(const pod of MS.pods) {
    if(pod.awake || pod.dark || (pod===MS.next && k.st==='open')) continue;
    toScreen(pod.x,4.3,pod.z,s0);
    label(pod.name,s0[0],s0[1],AM+'.92)');
  }
  if(!hackOn && MS.cases) for(const {prop,carrier} of MS.cases.slice(1)) {
    if(carrier) continue;
    toScreen(prop.x,1,prop.z,s0);
    bracket(s0[0],s0[1],16*DPR,14*DPR,4,AM+'.75)');
  }
  if (k.st === 'open' && tp && !(target.gone)) {
    const ty = MS.pods ? 4.2 : target.inCar ? 1 : (target.elev || 0) + 1;
    toScreen(tp[0], ty, tp[1], s0); const d = Math.round(Math.hypot(tp[0] - sc[0], tp[1] - sc[1]));
    const nm = target?.marker || (MS.def.id === 'courier' ? (pickups.some((p) => p.id === 'case') ? 'DATA CASE' : MS.courierOut ? 'COURIER' : 'COURIER VAN') : MS.def.id === 'halden' ? 'HALDEN' : MS.def.spotLabel ? (target && target.inCar && target.inCar.model === 'vtol' ? MS.def.spotLabel + ' // IN VTOL' : MS.def.spotLabel) : WORLD.kind === 'city' ? 'VARGA' : 'RUSK');
    if (target.marker && !hackOn) {
      if(!edge(s0[0],s0[1],AM+'.95)',nm+' '+d+'M')) {
        bracket(s0[0],s0[1],22*DPR,22*DPR,5,AM+'.85)');
        label(nm,s0[0],s0[1]-19*DPR,AM+'.95)');
      }
    }
    const isCase = nm === 'DATA CASE';
    if (!target.marker && !edge(s0[0], s0[1], (isCase ? AM : SG) + '0.95)', (isCase ? 'CASE ' : MS.def.id==='compound' ? 'RUSK ' : 'TGT ') + d + 'M') && !isCase) {
      const big = (!!target.model && !MS.courierOut && !MS.caseDropped && !(MS.vargaP && !MS.vargaP.inCar)) || target.inCar;
      bracket(s0[0], s0[1], (big ? 46 : 26) * DPR, (big ? 30 : 34) * DPR, 6, SG + '0.95)');
      if (!(hackOn && nm === 'COURIER VAN')) {
        const name = MS.def.id === 'compound' || MS.def.id === 'courier' ? nm : 'TGT // ' + nm + (target.armorOff > 0 ? ' // ARMOUR DOWN ' + Math.ceil(target.armorOff) + 'S' : '') + '  ' + d + 'M';
        label(name, s0[0], s0[1] - 24 * DPR, SG + '0.95)');
      }
      const entity = MS.courierOut || target;
      if (entity.hp < entity.maxHp) {
        const w = 40 * DPR, hp = entity.hp / entity.maxHp;
        ctx.fillStyle = SG + '0.25)'; ctx.fillRect(s0[0] - w / 2, s0[1] + 20 * DPR, w, 2 * DPR);
        ctx.fillStyle = SG + '0.95)'; ctx.fillRect(s0[0] - w / 2, s0[1] + 20 * DPR, w * hp, 2 * DPR);
      }
    }
  } else if (k.st !== 'open' && state === 'play') {
    const [px, pz] = extractPos(); toScreen(px, 0.3, pz, s0);
    const d = Math.round(Math.hypot(px - sc[0], pz - sc[1]));
    if (!edge(s0[0], s0[1], PH + '0.95)', 'EXTRACT ' + d + 'M')) {
      if (WORLD.kind === 'city') {
        ctx.strokeStyle = PH + '0.9)'; ctx.beginPath();
        for (const [dx, dz] of [[-5, -5], [5, -5], [5, 5], [-5, 5]]) { toScreen(px + dx, 0.3, pz + dz, s1); ctx.lineTo(s1[0], s1[1]); }
        ctx.closePath(); ctx.stroke();
      } else groundRing(px, pz, 6.5, PH + '0.8)', [6 * DPR, 4 * DPR]);
      label(WORLD.kind === 'city' ? 'EXTRACT' : 'EXTRACT // VAN', s0[0], s0[1] - 30 * DPR, PH + '0.95)');
    }
  }
  for (const s of MS.strikes || []) groundRing(s.x, s.z, STRIKE_R, SG + (.6 + .4 * Math.sin(time * 14)) + ')', [6 * DPR, 4 * DPR]);
  if (strikeAim && !hackOn) {
    for (const a of agents) if (!a.dead) groundRing(a.x, a.z, STRIKE_RANGE, PH + '.22)', [3 * DPR, 6 * DPR]);
    if (fieldPointer) { const [x, z] = groundAt(mouse[0], mouse[1]), ok = strikeReach(x, z); groundRing(x, z, STRIKE_R, ok ? AM + '.95)' : SG + '.4)', null); if (ok) groundRing(x, z, .6, AM + '.95)', null); }
  } else if (state === 'play' && !hackOn && !ptr && fieldPointer) drawIntel(mouse);
  if (holdFire) {
    const mx = Math.round(mouse[0]) + 0.5, my = Math.round(mouse[1]) + 0.5, r = 9 * DPR;
    ctx.strokeStyle = SG + '0.95)'; ctx.beginPath();
    ctx.moveTo(mx - r * 1.8, my); ctx.lineTo(mx - r * 0.6, my); ctx.moveTo(mx + r * 0.6, my); ctx.lineTo(mx + r * 1.8, my);
    ctx.moveTo(mx, my - r * 1.8); ctx.lineTo(mx, my - r * 0.6); ctx.moveTo(mx, my + r * 0.6); ctx.lineTo(mx, my + r * 1.8); ctx.stroke();
    ctx.strokeRect(mx - r, my - r, r * 2, r * 2);
    if (aimLock && !aimLock.dead && !aimLock.wreck) { const s1 = [0, 0, 0]; toScreen(aimLock.x, (aimLock.elev || groundY(aimLock.x, aimLock.z)) + 1, aimLock.z, s1); bracket(s1[0], s1[1], 22 * DPR, 30 * DPR, 6, SG + '0.95)'); }
  }
  if (ptr && ptr.drag && !ptr.touch && ptr.b === 0 && !hackOn) {
    ctx.strokeStyle = PH + '0.9)'; ctx.setLineDash([4 * DPR, 3 * DPR]);
    ctx.strokeRect(Math.min(ptr.x0, ptr.x) + 0.5, Math.min(ptr.y0, ptr.y) + 0.5, Math.abs(ptr.x - ptr.x0), Math.abs(ptr.y - ptr.y0)); ctx.setLineDash([]);
  }
}
