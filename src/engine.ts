import * as THREE from 'three';
import { $, BLUR_FS, BRIGHT_FS, CFG, COMP_FS, COPY_FS, FINAL_FS, PAL, QUAD_VS, REDUCED, Cr, TAU, U, ZOOMS, clamp, glCanvas, hex3, ov, renderer } from './core';
import { GW, cellOk, walk } from './world_head';
import { AIR, RN, edgeOf } from './layout';
import { HK, vecScene } from './world_load';

export const VN_MAX = 600;
export const vnGeo = new THREE.BufferGeometry();
export const vnPos = new Float32Array(VN_MAX * 3), vnCol = new Float32Array(VN_MAX * 3), vnSize = new Float32Array(VN_MAX), vnShape = new Float32Array(VN_MAX);
vnGeo.setAttribute('position', new THREE.BufferAttribute(vnPos, 3).setUsage(THREE.DynamicDrawUsage));
vnGeo.setAttribute('aCol', new THREE.BufferAttribute(vnCol, 3).setUsage(THREE.DynamicDrawUsage));
vnGeo.setAttribute('aSize', new THREE.BufferAttribute(vnSize, 1).setUsage(THREE.DynamicDrawUsage));
vnGeo.setAttribute('aShape', new THREE.BufferAttribute(vnShape, 1).setUsage(THREE.DynamicDrawUsage));
const vnMat = new THREE.ShaderMaterial({ uniforms: { uHack: HK, uDpr: { value: 1 } },
  vertexShader: 'attribute vec3 aCol; attribute float aSize; attribute float aShape; uniform float uDpr; varying vec3 vC; varying float vS; void main(){ vC = aCol; vS = aShape; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize = aSize*uDpr; }',
  fragmentShader: 'uniform float uHack; varying vec3 vC; varying float vS; void main(){ vec2 q = abs(gl_PointCoord - 0.5); float a = 0.; if (vS < 0.5) { float d = q.x + q.y; a = max(step(0.36, d)*step(d, 0.5), step(d, 0.12)); } else { float d = max(q.x, q.y); a = vS < 1.5 ? step(0.38, d)*step(d, 0.5) : step(d, 0.5); } if (a < 0.5) discard; gl_FragColor = vec4(vC, uHack); }',
  transparent: true, depthWrite: false, depthTest: false });
const vnPoints = new THREE.Points(vnGeo, vnMat); vnPoints.renderOrder = 10; vnPoints.frustumCulled = false; vecScene.add(vnPoints);

/* ================================================================ render targets and passes */
const quadScene = new THREE.Scene(), quadCam = new THREE.Camera();
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; quadScene.add(quad);
export const qm = (fs, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: QUAD_VS, fragmentShader: fs, depthTest: false, depthWrite: false });
export const M_BR = qm(BRIGHT_FS, { tC: { value: null }, uTh: { value: 1.0 } });
export const M_BLUR = qm(BLUR_FS, { tI: { value: null }, uDir: { value: new THREE.Vector2() } });
export const M_COPY = qm(COPY_FS, { tI: { value: null } });
const palVec = Array.from({ length: 48 }, (_, i) => { const c = hex3(PAL[Math.min(i, PAL.length - 1)]); return new THREE.Vector3(c[0], c[1], c[2]); });
export const M_COMP = qm(COMP_FS, {
  tC: { value: null }, tN: { value: null }, tD: { value: null }, uRes: { value: new THREE.Vector2() }, uFr: { value: new THREE.Vector4() },
  uNear: { value: 1 }, uFar: { value: 600 }, uVI: { value: new THREE.Matrix4() }, uTime: U.uTime, uOut: { value: 1 }, uRefl: { value: 0.85 },
  uSnap: { value: new THREE.Vector2() }, uDith: { value: 0.55 }, uQ: { value: 1 }, uLevels: { value: 6 }, uHack: { value: 0 }, uExp: { value: 1 }, uPal: { value: palVec }, uPalN: { value: PAL.length },
  uWireTime: U.uWireTime, uCompound: U.uCompound, uDock: U.uDock, uFine: U.uFine, uFog: U.uFog, uUpV: { value: new THREE.Vector3() },
});
export const M_FIN = qm(FINAL_FS, { tP: { value: null }, tB1: { value: null }, tB2: { value: null }, uLow: { value: new THREE.Vector2() }, uS: { value: 3 }, uOff: { value: new THREE.Vector2() },
  uM: { value: 2 }, uScreen: { value: new THREE.Vector2() }, uBloom: { value: 0.85 }, uCrt: { value: 0.5 }, uFlash: { value: 0 }, uOpacity: { value: 1 }, uHack: { value: 0 } });
M_FIN.transparent = true;
export function pass(mat, rt) { quad.material = mat; renderer.setRenderTarget(rt); renderer.render(quadScene, quadCam); }

export const MG = 2;
export let SW = 0, SH = 0, DPR = 1, S = 3, PPU = 10, VIEW = 10;

export function mkRT(w, h, filter, type?) { return new THREE.WebGLRenderTarget(w, h, { minFilter: filter, magFilter: filter, type: type || THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false }); }
export function mkSceneRT(w, h) {
  const mrt = new THREE.WebGLMultipleRenderTargets(w, h, 2);
  for (const t of mrt.texture) { t.minFilter = t.magFilter = THREE.NearestFilter; t.type = THREE.HalfFloatType; t.generateMipmaps = false; }
  const depth = new THREE.DepthTexture(w, h); depth.type = THREE.UnsignedIntType;
  depth.minFilter = depth.magFilter = THREE.NearestFilter;
  return Object.assign(mrt, {depthTexture: depth});
}
let fieldPPU = 10, zoomVelocity = 0, pixelPreset = 10;
export let manualView = 10;
let pinchPending = false;
function zoomTarget() {
  const i = Math.floor(CFG.zoom);
  const a = ZOOMS[i], b = ZOOMS[i+1] ?? a;
  return a + (b-a)*(CFG.zoom-i);
}
export function setZoomStop(stop: number, direct = false) {
  const last = ZOOMS.length - 1;
  CFG.zoom = clamp(stop, 0, last);
  pinchPending = direct;
  $('#lZoom').value = CFG.zoom;
  $('#bZout').disabled = CFG.zoom === 0;
  $('#bZin').disabled = CFG.zoom === last;
}
// Convert finger spacing back to the same fractional stops used by the wheel.
// Coalesce both fingers' updates before resizing any render targets.
export function pinchView(view: number) {
  const last = ZOOMS.length - 1;
  const next = clamp(view, ZOOMS[0], ZOOMS[last]);
  const i = ZOOMS.findIndex(stop => stop >= next);
  setZoomStop(i === 0 ? 0 : i - (ZOOMS[i] - next) / (ZOOMS[i] - ZOOMS[i-1]), true);
  return next;
}
export function advanceZoom(dt: number, overview: number, pivot: [number, number] | null, focus = camT) {
  if (outgoing) {
    fade = Math.min(1, fade + dt / .16);
    if (fade === 1) {
      disposeGrid(outgoing);
      outgoing = null;
    }
  }
  const goal = zoomTarget();
  if (pinchPending) {
    pinchPending = false;
    zoomVelocity = 0;
    manualView = goal;
    applyZoom();
    return;
  }
  if (manualView === goal) return;
  const before = S * viewPPU(overview);
  // Critically damped zoom in real time. Keep momentum across wheel events,
  // but release it immediately if the player changes direction.
  const delta = manualView - goal, rate = 30;
  const velocity = delta * zoomVelocity > 0 ? 0 : zoomVelocity;
  const decay = Math.exp(-rate * dt);
  const travel = (velocity + rate * delta) * dt;
  manualView = goal + (delta + travel) * decay;
  zoomVelocity = (velocity - rate * travel) * decay;
  if (REDUCED || Math.abs(manualView-goal) < .005 || (manualView-goal)*delta <= 0) {
    manualView = goal;
    zoomVelocity = 0;
  }
  applyZoom();
  if (pivot) {
    // Compensate only for this frame's manual zoom, leaving pans and
    // Wetwire's automatic transition independent of the pointer.
    const change = 1 / before - 1 / (S * viewPPU(overview));
    const dx = pivot[0] * SW * change, dy = pivot[1] * SH * change / Math.sin(PITCH);
    const cos = Math.cos(camYaw), sin = Math.sin(camYaw);
    focus.x += cos * dx + sin * dy;
    focus.z += cos * dy - sin * dx;
  }
}
export function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(DPR);
  renderer.setSize(glCanvas.clientWidth, glCanvas.clientHeight, false);
  SW = glCanvas.width; SH = glCanvas.height;
  ov.width = SW; ov.height = SH;
  manualView = zoomTarget();
  zoomVelocity = 0;
  applyZoom(false);
  PPU = fieldPPU;
  U.uPPU.value = PPU;
  vnMat.uniforms.uDpr.value = DPR;
}
export type PixelGrid = ReturnType<typeof makeGrid>;
let grid: PixelGrid, outgoing: PixelGrid | null = null, fade = 1;

function disposeGrid(g: PixelGrid) {
  for (const target of [g.scene, g.pix, g.b1, g.b2, g.b3, g.b4]) target.dispose();
}

function applyZoom(animate = !REDUCED) {
  // Zoom sets how many metres fit on screen. Pixel size is then chosen to keep at least 10 pixels a metre: zooming out
  // uses smaller pixels rather than fewer per character, so people stay readable. The lab's pixel size overrides it.
  const base = CFG.scale || Math.max(2, Math.round(Math.min(SW, SH) / 330));
  // Fit 34 metres at the default zoom on narrow screens. Keep the entire
  // manual range available on either side of that starting view.
  VIEW = manualView * Math.min(1, SW / (34 * base * 10));
  // A small dead band keeps trackpad jitter from repeatedly rebuilding
  // the render buffers at a boundary between pixel sizes.
  for (const preset of ZOOMS) {
    if (Math.abs(preset - VIEW) + .2 < Math.abs(pixelPreset - VIEW)) pixelPreset = preset;
  }
  S = CFG.scale || Math.min(base, Math.max(1, Math.floor(base * pixelPreset / 10)));
  fieldPPU = base * VIEW / S;
  if (!$('#lab').hidden) labSync();
  if (!animate) {
    if (outgoing) disposeGrid(outgoing);
    outgoing = null;
    fade = 1;
    if (grid && grid.scale === S && grid.width === SW && grid.height === SH) return;
    if (grid) disposeGrid(grid);
  } else {
    if (grid.scale === S) return;
    if (outgoing?.scale === S) {
      // Reverse a partly completed blend without reallocating either grid.
      [grid, outgoing] = [outgoing, grid];
      fade = 1 - fade;
      return;
    }
    // A fast scroll can cross another boundary. Retain the more visible
    // of the two layers so we never need a third set of render targets.
    if (outgoing && fade < .5) disposeGrid(grid);
    else {
      if (outgoing) disposeGrid(outgoing);
      outgoing = grid;
    }
    fade = 0;
  }
  grid = makeGrid(S);
}

function makeGrid(scale: number) {
  // Reflections need extra scenery above the viewport. Align both bloom reductions.
  const w = Math.ceil((SW / scale + MG * 2) / 4) * 4;
  const h = Math.ceil((SH / scale * 1.12 + MG * 2) / 4) * 4;
  const bloom = (div: number) => mkRT(Math.max(2,w/div), Math.max(2,h/div), THREE.LinearFilter, THREE.HalfFloatType);
  return {
    scale, width: SW, height: SH,
    scene: mkSceneRT(w,h), pix: mkRT(w,h,THREE.NearestFilter),
    b1: bloom(2), b2: bloom(2), b3: bloom(4), b4: bloom(4),
  };
}

/* ================================================================ cameras */
export const vecCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
export const snapCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
export const camT = new THREE.Vector3(41, 0, 182);
export let camYaw = Math.PI / 4, camYawTo = Math.PI / 4;
export function setCamYaw(v: typeof camYaw) { return camYaw = v; }
export function setCamYawTo(v: typeof camYawTo) { return camYawTo = v; }
export const PITCH = Math.PI / 6, CAMD = 230;
export const OFF = new THREE.Vector2();
export const _v = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3();
export let shake = 0;
export function setShake(v: typeof shake) { return shake = v; }
// Fit the pier-to-quay circuit at default zoom without changing the saved zoom.
function networkPPU() {
  return Math.min(fieldPPU, Math.min(SW / 116, SH / 60) * manualView / (10 * S));
}
export function overviewPan(t: number) {
  // Interpolate projected positions so the quay doesn't overshoot during zoom.
  const end = networkPPU() * t;
  return end / (fieldPPU * (1 - t) + end);
}
function viewPPU(overview: number) {
  return fieldPPU * (1 - overview) + networkPPU() * overview;
}
export function computeCams(overview = 0) {
  PPU = viewPPU(overview);
  U.uPPU.value = PPU;
  const sx = shake > 0 && !REDUCED ? Cr(-1, 1) * shake * 0.6 : 0, sz = shake > 0 && !REDUCED ? Cr(-1, 1) * shake * 0.6 : 0;
  _v.set(Math.sin(camYaw) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(camYaw) * Math.cos(PITCH)).multiplyScalar(CAMD);
  const tx = camT.x + sx, tz = camT.z + sz;
  vecCam.position.set(tx + _v.x, _v.y, tz + _v.z); vecCam.up.set(0, 1, 0); vecCam.lookAt(tx, 0, tz);
  const hw = SW / S / 2 / PPU, hh = SH / S / 2 / PPU;
  vecCam.left = -hw; vecCam.right = hw; vecCam.bottom = -hh; vecCam.top = hh; vecCam.near = 1; vecCam.far = 600;
  vecCam.updateProjectionMatrix(); vecCam.updateMatrixWorld();
  _r.set(1, 0, 0).applyQuaternion(vecCam.quaternion); _u.set(0, 1, 0).applyQuaternion(vecCam.quaternion);
  _f.set(0, 0, -1).applyQuaternion(vecCam.quaternion);
  U.uViewDir.value.copy(_f);
}
// Both passes see the same scene, camera shake and animation time. Snap
// each grid independently and draw the screen-space overlays only once.
export function drawGrids(draw: (layer: PixelGrid, opacity: number) => void) {
  if (outgoing) {
    snapGrid(outgoing);
    draw(outgoing, 1);
  }
  snapGrid(grid);
  draw(grid, fade * fade * (3 - 2 * fade));
}
function snapGrid(layer: PixelGrid) {
  const scale = layer.scale, ppu = PPU * S / scale;
  U.uPPU.value = ppu;
  const tr = vecCam.position.dot(_r), tu = vecCam.position.dot(_u);
  const dr = Math.round(tr * ppu) / ppu - tr, du = Math.round(tu * ppu) / ppu - tu;
  U.uCamR.value.copy(_r); U.uCamU.value.copy(_u);
  U.uSnap.value.set(((Math.round(tr * ppu) % 4) + 4) % 4, ((Math.round(tu * ppu) % 4) + 4) % 4);
  snapCam.quaternion.copy(vecCam.quaternion);
  snapCam.position.copy(vecCam.position).addScaledVector(_r, dr).addScaledVector(_u, du);
  snapCam.left = -(SW / scale / 2 + MG) / ppu; snapCam.right = snapCam.left + layer.pix.width / ppu;
  snapCam.bottom = -(SH / scale / 2 + MG) / ppu; snapCam.top = snapCam.bottom + layer.pix.height / ppu;
  snapCam.near = 1; snapCam.far = 600; snapCam.updateProjectionMatrix(); snapCam.updateMatrixWorld();
  OFF.set(-dr * ppu, -du * ppu);
}
export function toScreen(x, y, z, out) {
  _v.set(x, y, z).project(vecCam);
  out[0] = (_v.x * 0.5 + 0.5) * SW; out[1] = (1 - (_v.y * 0.5 + 0.5)) * SH; out[2] = _v.z;
  return out;
}
export function groundAt(px, py, y?) {
  const nx = px / SW * 2 - 1, ny = 1 - py / SH * 2;
  const o = new THREE.Vector3(nx, ny, -1).unproject(vecCam);
  const t = ((y || 0) - o.y) / _f.y;
  return [o.x + _f.x * t, o.z + _f.z * t];
}

/* ================================================================ pathfinding */
let gS = new Float32Array(0), came = new Int32Array(0), stampO = new Uint32Array(0), stampC = new Uint32Array(0);
let stamp = 0;
let hI = new Int32Array(0), hF = new Float32Array(0), hn = 0;
function sizeRouting() {
  const n = GW * GW; if (gS.length === n) return;
  gS = new Float32Array(n); came = new Int32Array(n); stampO = new Uint32Array(n); stampC = new Uint32Array(n);
  hI = new Int32Array(n * 4); hF = new Float32Array(n * 4); stamp = 0;
}
function hpush(i, f) { let k = hn++; while (k > 0) { const p = (k - 1) >> 1; if (hF[p] <= f) break; hI[k] = hI[p]; hF[k] = hF[p]; k = p; } hI[k] = i; hF[k] = f; }
function hpop() { const top = hI[0]; const li = hI[--hn], lf = hF[hn]; let k = 0; for (;;) { let c = k * 2 + 1; if (c >= hn) break; if (c + 1 < hn && hF[c + 1] < hF[c]) c++; if (hF[c] >= lf) break; hI[k] = hI[c]; hF[k] = hF[c]; k = c; } hI[k] = li; hF[k] = lf; return top; }
export function nearestOpen(x, z, rad) {
  if (cellOk(x, z)) return [x, z];
  for (let r = 1; r <= rad; r++) for (let a = 0; a < 16; a++) { const xx = x + Math.cos(a / 16 * TAU) * r, zz = z + Math.sin(a / 16 * TAU) * r; if (cellOk(xx, zz)) return [Math.floor(xx) + 0.5, Math.floor(zz) + 0.5]; }
  return null;
}
export function losWalk(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.35);
  for (let i = 1; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; if (!cellOk(x + 0.22, z + 0.22) || !cellOk(x - 0.22, z - 0.22) || !cellOk(x + 0.22, z - 0.22) || !cellOk(x - 0.22, z + 0.22)) return false; }
  return true;
}
export function findPath(sx, sz, tx, tz) {
  const s0 = nearestOpen(sx, sz, 4), t0 = nearestOpen(tx, tz, 8);
  if (!s0 || !t0) return null;
  if (losWalk(sx, sz, t0[0], t0[1])) return [{ x: t0[0], z: t0[1] }];
  sizeRouting();
  const si = Math.floor(s0[1]) * GW + Math.floor(s0[0]), ti = Math.floor(t0[1]) * GW + Math.floor(t0[0]);
  const tcx = ti % GW, tcz = (ti / GW) | 0;
  stamp++; hn = 0; gS[si] = 0; stampO[si] = stamp; came[si] = -1; hpush(si, 0);
  let found = false;
  while (hn > 0) {
    const c = hpop(); if (stampC[c] === stamp) continue; stampC[c] = stamp;
    if (c === ti) { found = true; break; }
    const cx = c % GW, cz = (c / GW) | 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= GW || nz >= GW) continue;
      const ni = nz * GW + nx; if (!walk[ni] || stampC[ni] === stamp) continue;
      if (dx && dz && (!walk[cz * GW + nx] || !walk[nz * GW + cx])) continue;
      const g = gS[c] + (dx && dz ? 1.4142 : 1);
      if (stampO[ni] !== stamp || g < gS[ni]) {
        stampO[ni] = stamp; gS[ni] = g; came[ni] = c;
        const ax = Math.abs(nx - tcx), az = Math.abs(nz - tcz);
        hpush(ni, g + (ax + az) + (1.4142 - 2) * Math.min(ax, az));
      }
    }
  }
  if (!found) return null;
  const pts = []; let c = ti;
  while (c !== -1) { pts.push({ x: (c % GW) + 0.5, z: ((c / GW) | 0) + 0.5 }); c = came[c]; }
  pts.reverse(); pts[pts.length - 1] = { x: t0[0], z: t0[1] };
  const out = []; let ax = sx, az = sz, i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !losWalk(ax, az, pts[j].x, pts[j].z)) j--;
    out.push(pts[j]); ax = pts[j].x; az = pts[j].z; i = j;
  }
  if (!out.length) out.push(pts[pts.length - 1]);
  return out;
}
/* shortest drive over the road graph (node ids); returns the nodes after "from", ending with "to" */
export function roadRoute(from, to) {
  if (!RN || from === to || from == null || to == null) return [];
  const n = RN.nodes.length, dist = new Float64Array(n).fill(1e9), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  dist[from] = 0;
  for (;;) {
    let u = -1, bd = 1e9; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; }
    if (u < 0 || u === to) break; done[u] = 1;
    for (const v of RN.nodes[u].adj) { const e = edgeOf(u, v), d = bd + e.len; if (d < dist[v]) { dist[v] = d; prev[v] = u; } }
  }
  const out = []; let c = to;
  while (c >= 0 && c !== from) { out.push(c); c = prev[c]; }
  return c === from ? out.reverse() : [];
}
export function routeLen(from, r) { let l = 0, a = from; for (const b of r) { l += Math.hypot(RN.nodes[b].x - RN.nodes[a].x, RN.nodes[b].z - RN.nodes[a].z); a = b; } return l; }
export function nearestNode(x, z) {
  if (!RN) return 0;
  let best = 0, bd = 1e9;
  RN.nodes.forEach((n, i) => { if (!n.adj.length) return; const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; best = i; } });
  return best;
}
/* nearest point on a drivable edge */
export function nearestRoad(x, z) {
  let best = null, bd = 1e9;
  for (const e of RN.edges) {
    if (e.kind === 'alley' || e.kind === 'path' || AIR[e.kind]) continue;
    const A = RN.nodes[e.a], Bn = RN.nodes[e.b], dx = Bn.x - A.x, dz = Bn.z - A.z, t = clamp(((x - A.x) * dx + (z - A.z) * dz) / (e.len * e.len), 0, 1);
    const px = A.x + dx * t, pz = A.z + dz * t, d = Math.hypot(px - x, pz - z);
    if (d < bd) { bd = d; best = { e, t, x: px, z: pz }; }
  }
  return best;
}

/* ================================================================ audio */
export const AU = { volume: 0.9, ctx: null, master: null, music: null, tactical: null, sfx: null, buf: {}, on: false, cur: null, src: null, gain: null, pending: null, at: 0, loaded: false, act: {}, set: null };
// one loop split into layers that always play in sync: only their volumes follow the mission. mix[level][layer]
export const MUSIC_SETS = {
  // level 2 is its own faster song, cut to on a beat: a tempo change can't be a layer
  sneak: { layers: ['infiltration', 'sneak-alert'], ls: 38.4, le: 76.8, beat: 0.6, g: 1.35, mix: [[1, 0], [1, 1], [0, 0]], combat: { song: 'danger', ls: 25.6, le: 51.2, bar: 1.6, g: 1 } },
};
export const SONGS = {
  theme: { g: 1.2, ls: 7, le: 164 }, infiltration: { g: 1.35, ls: 38.4, le: 76.8 },
  danger: { g: 1.0, ls: 25.6, le: 51.2 }, complete: { g: 1.15 }, failed: { g: 1.8 },
};
const SFXN = ['ack', 'ui'];
// ElevenLabs effects in audio/generated: name: [takes, gain, most at once (6)]. One take is picked per play, name_1.ogg up to name_<takes>.ogg
export const SFX_SET = {
  pistol: [2, 1], silenced: [2, 0.39], uzi: [2, 0.87], shotgun: [3, 1.3], rifle: [3, 1], minigun: [4, 0.68], beam: [5, 0.79], rocket: [3, 1], explosion: [3, 1],
  hit_hard: [5, 1.2], hit_body: [4, 0.32], scream: [9, 0.27], door: [4, 0.6], ignite: [3, 1], flame: [3, 0.8], alarm: [4, 0.75], siren: [2, 0.55], mindjack: [2, 0.5], hack: [2, 0.6], zap: [2, 0.8],
  reload: [4, 0.85, 2], reload_heavy: [4, 0.6, 2], dry: [4, 1, 1], pickup: [4, 1, 2], crate: [3, 1, 1],
};
// what a place sounds like under the music: loops in audio/generated, one at a time, and the gain they settle at
export const BEDS = { rain: 0.28, city: 0.5, vault: 0.42 };
const SFX_FILES = Object.entries(SFX_SET).flatMap(([n, v]) => Array.from({ length: v[0] }, (_, i) => n + '_' + (i + 1)));
export function audioInit() {
  if (AU.ctx) { if (AU.ctx.state === 'suspended') AU.ctx.resume(); return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  AU.ctx = new C();
  AU.master = AU.ctx.createGain(); AU.master.gain.value = AU.on ? AU.volume : 0; AU.master.connect(AU.ctx.destination);
  AU.music = AU.ctx.createGain(); AU.music.gain.value = 0.5;
  wireFilter = AU.ctx.createBiquadFilter(); wireFilter.type = 'lowpass'; wireFilter.frequency.value = 20000;
  planFilter = AU.ctx.createBiquadFilter(); planFilter.type = 'lowpass'; planFilter.frequency.value = 20000;
  AU.music.connect(planFilter); planFilter.connect(wireFilter); wireFilter.connect(AU.master);
  AU.sfx = AU.ctx.createGain(); AU.sfx.gain.value = 0.75;
  const lim = AU.ctx.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = 0.002; lim.release.value = 0.12;   // a firefight stacks shots
  AU.sfx.connect(lim); lim.connect(AU.master);
  const names = [...new Set(Object.keys(SONGS).concat('tactical', SFXN, SFX_FILES, Object.keys(BEDS), Object.values(MUSIC_SETS).flatMap((m) => [...m.layers, m.combat.song])))];
  Promise.all(names.map((n) => fetch('audio/' + n + '.ogg').then((r) => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); })
    .then((ab) => AU.ctx.decodeAudioData(ab)).then((b) => {
      AU.buf[n] = b;
      if (AU.pending === n) { AU.cur = null; playMusic(n); }
    }).catch(() => {})))
    .then(() => { AU.loaded = true; if (planning) tacticalAudio(true); });   // sound switched on during a pause
}
let bed: { name: string; s: AudioBufferSourceNode; lfo: OscillatorNode; g: GainNode } | null = null;
// Goes through the pause and Wetwire filters like the music, but keeps its own level. It sets the scene, then sinks back,
// and swells slowly, because an even noise turns into a drone.
export function playBed(name: keyof typeof BEDS | null) {
  if (!AU.ctx || (bed?.name ?? null) === name || (name && !AU.buf[name])) return;
  const t = AU.ctx.currentTime;
  if (bed) { bed.g.gain.cancelScheduledValues(t); bed.g.gain.setTargetAtTime(0, t, 0.4); bed.s.stop(t + 2.5); bed.lfo.stop(t + 2.5); bed = null; }
  if (!name) return;
  const s = AU.ctx.createBufferSource(), g = AU.ctx.createGain(), swell = AU.ctx.createGain(), lfo = AU.ctx.createOscillator(), depth = AU.ctx.createGain();
  s.buffer = AU.buf[name]; s.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(BEDS[name] * 1.6, t, 0.8); g.gain.setTargetAtTime(BEDS[name], t + 5, 3);
  lfo.frequency.value = 1 / 17; depth.gain.value = 0.4; lfo.connect(depth); depth.connect(swell.gain);
  s.connect(swell); swell.connect(g); g.connect(planFilter); s.start(t); lfo.start(t);
  bed = { name, s, lfo, g };
}
export const bedNow = () => bed && { name: bed.name, gain: bed.g.gain.value };
export function setSound(on) {
  AU.on = on;
  if (on) audioInit();
  if (AU.master) AU.master.gain.setTargetAtTime(on ? AU.volume : 0, AU.ctx.currentTime, 0.05);
}
export function playMusic(name, fade?) {
  if (!AU.ctx || AU.cur === name) return;
  fade = fade == null ? 1.2 : fade;
  const t = AU.ctx.currentTime;
  fadeSong(t, fade); stopSet(t, fade);
  AU.cur = name;
  const b = AU.buf[name]; if (!b) { AU.pending = name; return; }
  AU.pending = null;
  const s = AU.ctx.createBufferSource(); s.buffer = b;
  const sg = SONGS[name];
  if (sg.ls != null) { s.loop = true; s.loopStart = sg.ls; s.loopEnd = sg.le; }
  const g = AU.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(sg.g, t + Math.max(0.05, fade * 0.6));
  s.connect(g); g.connect(AU.music); s.start(t);
  AU.src = s; AU.gain = g; AU.at = t;
}
function fadeSong(t, fade) {
  if (!AU.src) return;
  const g = AU.gain, s = AU.src; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade); s.stop(t + fade + 0.05); AU.src = null;
}
function stopSet(t, fade) {
  if (!AU.set) return;
  for (const l of AU.set.combat ? [...AU.set.parts, AU.set.combat] : AU.set.parts) { l.g.gain.cancelScheduledValues(t); l.g.gain.setValueAtTime(l.g.gain.value, t); l.g.gain.linearRampToValueAtTime(0, t + fade); l.s.stop(t + fade + 0.05); }
  AU.set = null;
}
function ramp(p, now, at, to, dur) { p.cancelScheduledValues(now); p.setValueAtTime(p.value, at); p.linearRampToValueAtTime(to, at + dur); }
// false until its layers are loaded, so the caller can keep something else playing
export function playSet(name, level) {
  if (!AU.ctx) return false;
  const M = MUSIC_SETS[name], now = AU.ctx.currentTime;
  if (!AU.set || AU.set.name !== name) {
    if (!M.layers.every((n) => AU.buf[n]) || !AU.buf[M.combat.song]) return false;
    // The base song may already play alone, from before the layers had loaded: carry on from its place, or two copies overlap.
    const on = AU.src && AU.cur === M.layers[0], t0 = on ? AU.at : now + 0.5, pos = on ? now - t0 : 0, len = M.le - M.ls;
    fadeSong(now, on ? 2 : 0.8); stopSet(now, 0.8); AU.cur = null; AU.pending = null;
    const parts = M.layers.map((n) => {
      const s = AU.ctx.createBufferSource(), g = AU.ctx.createGain();
      s.buffer = AU.buf[n]; s.loop = true; s.loopStart = M.ls; s.loopEnd = M.le; g.gain.value = 0;
      s.connect(g); g.connect(AU.music); s.start(Math.max(now, t0), pos < M.le ? pos : M.ls + (pos - M.ls) % len);
      return { s, g };
    });
    AU.set = { name, t0, level: -1, parts, combat: null };
  }
  const S = AU.set;
  if (S.level === level) return true;
  // a layer comes in on the next beat and leaves on the next bar, slowly
  const n = Math.ceil((Math.max(now, S.t0) - S.t0) / M.beat), beat = S.t0 + n * M.beat, bar = S.t0 + Math.ceil(n / 4) * 4 * M.beat;
  if (level === 2) {
    // the sneak layers keep running silently, so coming back lands on their grid
    if (!S.combat) {
      const s = AU.ctx.createBufferSource(), g = AU.ctx.createGain(), at = S.level < 0 ? now : beat;
      s.buffer = AU.buf[M.combat.song]; s.loop = true; s.loopStart = M.combat.ls; s.loopEnd = M.combat.le; g.gain.setValueAtTime(M.combat.g, at);
      s.connect(g); g.connect(AU.music); s.start(at);
      S.combat = { s, g, t0: at };
    }
    for (const l of S.parts) ramp(l.g.gain, now, beat, 0, 0.15);
  } else {
    let from = S.level < 0 ? Math.max(now, S.t0) : null;
    if (S.combat) {
      const C = S.combat, end = Math.max(now, C.t0) + M.combat.bar - ((Math.max(now, C.t0) - C.t0) % M.combat.bar);
      ramp(C.g.gain, now, end, 0, 1); C.s.stop(end + 1.1); S.combat = null;
      from = S.t0 + Math.ceil((end - S.t0) / (4 * M.beat)) * 4 * M.beat;
    }
    S.parts.forEach((l, i) => {
      const to = M.mix[level][i] * M.g, up = to >= l.g.gain.value;
      ramp(l.g.gain, now, from != null ? from : up ? beat : bar, to, from != null ? 2 : up ? 0.5 : 5);
    });
  }
  S.level = level;
  return true;
}
export function sfx(name, x, z, vol?, rate?) {
  if (!AU.ctx || !AU.on) return;
  const set = SFX_SET[name], b = AU.buf[set ? name + '_' + (1 + Math.floor(Math.random() * set[0])) : name]; if (!b) return;   // Math.random: sound must not move the sim's seed
  let att = 1;
  if (x != null) { const d = Math.hypot(x - camT.x, z - camT.z); att = clamp(1 - (d - 12) / 55, 0, 1); }
  if (att < 0.03) return;
  if ((AU.act[name] || 0) >= (set?.[2] ?? 6)) return;
  if (name === 'ui') {
    const t = AU.ctx.currentTime, o = AU.ctx.createOscillator(), g = AU.ctx.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(520 * (rate || 1), t); o.frequency.exponentialRampToValueAtTime(260 * (rate || 1), t + 0.03);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06 * (vol == null ? 1 : vol), t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    o.connect(g); g.connect(AU.sfx); o.start(t); o.stop(t + 0.04); return;
  }
  const s = AU.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = (rate || 1) * (name === 'siren' ? 1 : 0.94 + Math.random() * 0.12);
  const g = AU.ctx.createGain(); g.gain.value = (vol == null ? 1 : vol) * att * (set ? set[1] : 1);
  s.connect(g); g.connect(AU.sfx); s.start();
  AU.act[name] = (AU.act[name] || 0) + 1; s.onended = () => { AU.act[name]--; };
}
export function labSync() {
  $('#vScale').textContent = CFG.scale ? CFG.scale + 'x' : 'auto ' + S + 'x';
  $('#vZoom').textContent = +fieldPPU.toFixed(1) + ' px/m';
}

// A pause holds the mission's own song back behind a lowpass, so its beat never breaks. Stay a while and it sinks under a quiet pad.
const MUSIC = 0.5, HELD = 0.42, SUNK = 0.22, PAD = 0.2, SETTLE = 2.5;
let planning = false, planFilter: BiquadFilterNode | null = null;
export function tacticalAudio(on: boolean) {
  planning = on;
  if (!planFilter) return;
  const t = AU.ctx.currentTime, f = planFilter.frequency, m = AU.music.gain;
  for (const p of [f, m]) { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); }
  f.exponentialRampToValueAtTime(on ? 380 : 20000, t + (on ? 0.45 : 0.3));
  m.linearRampToValueAtTime(on ? HELD : MUSIC, t + 0.3);
  if (AU.tactical) { const { s, g } = AU.tactical; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.15); s.stop(t + 1); AU.tactical = null; }
  if (!on) return;
  m.setTargetAtTime(SUNK, t + SETTLE, 1.5);
  const b = AU.buf['tactical']; if (!b) return;
  const s = AU.ctx.createBufferSource(), g = AU.ctx.createGain();
  s.buffer = b; s.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(PAD, t + SETTLE, 1.5);
  s.connect(g); g.connect(wireFilter); s.start(t + SETTLE);
  AU.tactical = { s, g };
}
let wireFilter: BiquadFilterNode | null = null;
export function wireAudio(on:boolean) {
  if (wireFilter) wireFilter.frequency.setTargetAtTime(on ? 850 : 20000, AU.ctx.currentTime, .09);
}
