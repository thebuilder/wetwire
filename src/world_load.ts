import * as THREE from 'three';
import { Geo, K, MAT, U } from './core';
import { AB, G, GW, WORLD, blockCells, newWorld, openCells, opq, setG, setWORLD, walk } from './world_head';
import { DISTRICT, setDISTRICT } from './city_fns';
import { CX0, CX1, CZ0, CZ1, ROADX } from './world_build';
import { LEVEL, LEVELS, PEDS, RN, buildLevel, inPlay, roadCorners, setLEVEL, setPEDS, setRN } from './layout';
import { scene, trainCars } from './models';

/* ================================================================ world loading */
let cityMesh = null, worldObjs = [], vecStatic = [];
export const HK = { value: 0 };
export const SCAN = { img: null, R: 52, last: 0 };
export const vecScene = new THREE.Scene();
const vLineMat = (col, a) => new THREE.ShaderMaterial({ uniforms: { uHack: HK, uCol: { value: new THREE.Color(col) }, uA: { value: a } },
  vertexShader: 'void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'uniform vec3 uCol; uniform float uA; uniform float uHack; void main(){ gl_FragColor = vec4(uCol, uA*uHack); }', transparent: true, depthWrite: false });
const vPulseMat = (r, g, b) => new THREE.ShaderMaterial({ uniforms: { uHack: HK, uTime: U.uTime },
  vertexShader: 'attribute float aDist; varying float vD; void main(){ vD = aDist; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'uniform float uHack; uniform float uTime; varying float vD; void main(){ float p = fract(vD*0.035 - uTime*0.7); float a = 0.18 + smoothstep(0.86, 1.0, p)*0.95; gl_FragColor = vec4(' + r + ',' + g + ',' + b + ', a*uHack); }',
  transparent: true, depthWrite: false });
function buildVecStatic() {
  for (const o of vecStatic) { vecScene.remove(o); o.geometry.dispose(); }
  vecStatic = [];
  const add = (o, order) => { o.renderOrder = order; o.frustumCulled = false; vecScene.add(o); vecStatic.push(o); };
  const sp = [];
  for (const b of WORLD.solids) { const g = new Geo(); g.box(b[0], b[1], b[2], b[3], b[4], b[5], [0, 0, 0], AB); for (let i = 0; i < g.p.length; i++) sp.push(g.p[i]); }
  if (sp.length) { const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 })), 0); }
  const ep = [];
  for (const [x0, y0, z0, x1, y1, z1] of WORLD.edges) {
    const c = [[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]];
    for (const [a, bb] of [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]]) ep.push(...c[a], ...c[bb]);
  }
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3)); add(new THREE.LineSegments(eg, vLineMat(0x72ffb2, 0.45)), 2);
  const gp = [], bp = [], bd = [], ext = 120;
  if (RN) {
    // curb lines along every street and data pulses running node to node
    for (const e of RN.edges) {
      if (e.kind === 'path') continue;
      if (e.len <= e.trim[0] + e.trim[1]) continue;
      const A = RN.nodes[e.a], Bn = RN.nodes[e.b];
      const [a,b,c,d] = roadCorners(e, 0.02);
      gp.push(...a, ...b, ...c, ...d);
      if (e.kind !== 'alley') { bp.push(A.x, 0.05, A.z, Bn.x, 0.05, Bn.z); bd.push(0, e.len); }
    }
  } else {
    for (const xx of [ROADX - 4, ROADX + 4]) gp.push(xx, 0.02, -ext, xx, 0.02, LEVEL.bounds[3] + ext);
    for (let i = 0; i <= 10; i++) { const x = CX0 + (CX1 - CX0) * i / 10; gp.push(x, 0.02, CZ0, x, 0.02, CZ1); }
    for (let i = 0; i <= 10; i++) { const z = CZ0 + (CZ1 - CZ0) * i / 10; gp.push(CX0, 0.02, z, CX1, 0.02, z); }
  }
  // Active uplink paths are projected by the Wetwire overlay.
  if (gp.length) { const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); add(new THREE.LineSegments(gg, vLineMat(0x62ffc4, 0.68)), 1); }
  if (bp.length) { const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('aDist', new THREE.Float32BufferAttribute(bd, 1)); add(new THREE.LineSegments(bg, vPulseMat('0.22', '1.0', '0.58')), 3); }
}
function gateGeo(w) {
  const g = new Geo();
  g.box(0, 0, -0.05, w, 2.6, 0.05, [1, 1, 1], [K.FENCE, 0, 0, 0]);
  g.box(0, 0, -0.08, 0.12, 2.7, 0.08, [0.3, 0.3, 0.32], AB); g.box(w - 0.12, 0, -0.08, w, 2.7, 0.08, [0.3, 0.3, 0.32], AB);
  g.box(0, 2.55, -0.08, w, 2.7, 0.08, [0.3, 0.3, 0.32], AB); g.box(0, 1.25, -0.06, w, 1.35, 0.06, [0.3, 0.3, 0.32], AB);
  g.box(w * 0.5 - 0.6, 1.4, 0.05, w * 0.5 + 0.6, 1.8, 0.08, [1, 0.25, 0.2], [K.NEON, 1.2, 0.5, 0]);
  return g.geometry();
}
export function setGateCells(gt) {
  if (gt.open > 0.5) openCells(gt.x0, gt.z - 0.5, gt.x1, gt.z + 0.5);
  else blockCells(gt.x0, gt.z - 0.5, gt.x1, gt.z + 0.5, true);
}
export const WEATHER = {
  rain: { name: 'Night // heavy rain', rain: 0.5, wet: 1, fog: [0.022, 0.03, 0.04], fogDen: 0.03, sky: [0.045, 0.055, 0.1], key: [0.09, 0.11, 0.19] },
  storm: { name: 'Night // rain', rain: 0.46, wet: 1, fog: [0.006, 0.038, 0.117], fogDen: 0.022, sky: [0.032, 0.042, 0.14], key: [0.075, 0.13, 0.31] },
  clear: { name: 'Night // dry, clear', rain: 0, wet: 0.15, fog: [0.03, 0.035, 0.06], fogDen: 0.016, sky: [0.05, 0.06, 0.1], key: [0.11, 0.12, 0.18] },
  smog: { name: 'Night // dry, smog', rain: 0, wet: 0.28, fog: [0.07, 0.042, 0.06], fogDen: 0.024, sky: [0.062, 0.052, 0.08], key: [0.13, 0.1, 0.12] },
};
export let WX: any = WEATHER.smog;
export const placeBed = () => LEVEL.indoors ? 'vault' : WX.rain > 0 ? 'rain' : 'city';
// Only the lamp head is switched. The support, collision and building remain.
function prepareFixtures() {
  const add = (fixture,ref,x,y,z,hp,bulb,node=null) => {
    WORLD.fixtures.push({fixture,ref,x,y,z,hp,maxHp:hp,bulb,node,dead:false});
  };
  for (const l of WORLD.lights) if (l.bulb!=null)
    add('Light',l,l.bulb.x,l.bulb.y,l.bulb.z,10,l.bulb);
  for (const n of WORLD.nodes) {
    if (n.type==='gen') add('Generator',n,77.1,1.9,60.8,56,n.bulb,n);
    if (n.type==='search') add('Searchlight',n.ref,...n.ref.lamp as [number,number,number],14,n.ref.bulb,n);
    if (n.type==='cam') {
      const {x,y,z}=n;
      const bulb=G.bulb(x-.39,y-.18,z-.33,x+.39,y-.09,z+.33,[.9,.05,.1],[K.LAMP,1.4,0,0]);
      add('Camera',n.ref,x,y,z,12,bulb,n);
    }
  }
}

// Update the baked emitter only on a power transition, including recovery after a hack.
export function syncFixture(f,off:boolean) {
  if (!!f.dim===off) return;
  f.dim=off;
  const {aCol,aux}=cityMesh.geometry.attributes;
  const {c,a}=f.bulb, [start,end]=f.bulb.getRange();
  for (let i=start;i<end;i++) {
    if (off) {
      aCol.setXYZ(i,.045,.045,.05);
      aux.setXYZW(i,K.BASIC,0,0,0);
    } else {
      aCol.setXYZ(i,c[0],c[1],c[2]);
      aux.setXYZW(i,a[0],a[1],a[2],a[3]);
    }
  }
  aCol.needsUpdate=aux.needsUpdate=true;
}

export function loadWorld(id, wx) {
  const L = LEVELS[id] || LEVELS.downtown;
  WX = WEATHER[wx] || WEATHER.smog;
  if (L.kind==='compound' && wx==='rain') {
    WX = { ...WX, rain:.4, fog:[.008,.036,.055], fogDen:.016, sky:[.075,.115,.165], key:[.12,.17,.22] };
  }
  // Some sites have air of their own, and colours finer than the street palette.
  if (L.air) WX = { ...WX, ...L.air };
  const b = L.bounds;
  walk.fill(0); opq.fill(0);
  for (let z = b[1]; z < b[3]; z++) walk.fill(1, z * GW + b[0], z * GW + b[2]);
  setWORLD(newWorld(L.kind)); setG(new Geo()); setLEVEL(L); setRN(null); setPEDS(null);
  if (L.custom) { setDISTRICT(L.style || L.kind); G.tag = L.kind; L.custom(L); for (let z = 0; z < GW; z++) for (let x = 0; x < GW; x++) if (!inPlay(x + 0.5, z + 0.5)) walk[z * GW + x] = 0; }
  else buildLevel(L);
  prepareFixtures();
  U.uBounds.value.set(b[0], b[1], b[2], b[3]);
  SCAN.img = null;
  if (cityMesh) { scene.remove(cityMesh); cityMesh.geometry.dispose(); }
  cityMesh = new THREE.Mesh(G.geometry(), MAT.stat); cityMesh.frustumCulled = false; scene.add(cityMesh);
  for (const o of worldObjs) { scene.remove(o); if (o.geometry) o.geometry.dispose(); }
  worldObjs = [];
  for (const gt of WORLD.gates) {
    const m = new THREE.Mesh(gateGeo(gt.x1 - gt.x0), MAT.dyn); m.frustumCulled = false; scene.add(m); worldObjs.push(m); gt.mesh = m;
    setGateCells(gt);
  }
  for (const prop of Object.values<any>(WORLD.props || {})) {
    const mesh = prop.mesh = new THREE.Mesh(prop.geo.geometry(), MAT.dyn);
    mesh.position.set(prop.x,prop.y,prop.z);
    scene.add(mesh); worldObjs.push(mesh);
  }
  const crane = WORLD.nodes.find(n => n.type === 'crane');
  if (crane) {
    const mesh = (g: Geo) => {
      const m = new THREE.Mesh(g.geometry(), MAT.dyn);
      scene.add(m); worldObjs.push(m); return m;
    };
    const rig = new Geo(), cable = new Geo(), cargo = new Geo();
    rig.box(-1.6,-.6,-.85,1.6,0,.85,[.85,.44,.05],AB);
    for (const x of [-1,1]) {
      cable.box(x-.075,-1,-.08,x+.075,0,.08,[.28,.29,.32],AB);
      rig.box(x-.17,-.45,.85,x+.17,-.2,.9,[1,.24,.05],[K.LAMP,2,0,0]);
    }
    cargo.box(-1.4,0,-.8,1.4,.45,.8,[.96,.5,.08],AB);
    cargo.box(-.65,-.65,-.46,.65,0,.46,[.1,.2,.26],AB);
    cargo.box(-.55,-.4,.46,.55,-.23,.49,[.23,1,.9],[K.LAMP,2,0,0]);
    WORLD.hoist = { rig:mesh(rig), cable:mesh(cable), cargo:mesh(cargo) };
  }
  for (const t of trainCars) t.visible = !!WORLD.rail;
  U.uPadC.value.set(WORLD.padC[0], WORLD.padC[1]);
  U.uFine.value = L.air ? 1 : 0;
  U.uFog.value.fromArray(WX.fog); U.uFogDen.value = WX.fogDen; U.uSky.value.fromArray(WX.sky); U.uKey.value.fromArray(WX.key);
  buildVecStatic();
}
