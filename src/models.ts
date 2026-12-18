import * as THREE from 'three';
import { Geo, K, MAT, RAIN_TILE, RAIN_FS, RAIN_VS, SPL_FS, SPL_VS, U, fxLMat, fxPMat } from './core';
import { crowdBody, type Cut } from './crowd';
import { agentBody, type FieldLook } from './agentmodel';
import { AB } from './world_head';

export const scene = new THREE.Scene();
/* ================================================================ dynamic models */
/* Part numbers are read by the rig in the vertex shader (core.ts): 0 chest, 1 head, 2-3 thighs, 4-5 upper arms, 6 gun,
   7-8 umbrella, 9 coat skirt, 10 visor, 11-12 shins (+.25 for feet), 13-14 forearms, 15 pelvis, 16 coat shoulders, 17-19 packs on the back. Facing +z, left is -x. */
function personGeo(look:FieldLook | Cut) {
  const g = new Geo(), GUN = [0.11, 0.11, 0.12];
  const A = (z, part) => [K.BASIC, 0, z, part];
  if (typeof look === 'string') crowdBody(g,look);
  else agentBody(g,look);
  // the gun runs along the right forearm, so it follows the hand into every pose
  g.box(0.26, 0.5, -0.05, 0.34, 0.86, 0.08, GUN, A(0, 6));
  g.box(0.28, 0.3, -0.02, 0.32, 0.5, 0.02, GUN, A(0, 6));
  g.box(0.27, 0.62, 0.08, 0.33, 0.74, 0.16, GUN, A(0, 6));
  // the heavy weapons are other guns on the same forearm, and the rig shows one: 6.1 minigun, 6.2 flamer. Their packs are 17 and 18
  const STEEL = [0.26, 0.27, 0.3], FUEL = [0.5, 0.14, 0.05], OLIVE = [0.2, 0.25, 0.13];
  g.box(0.16, 0.64, -0.13, 0.42, 1.0, 0.13, GUN, A(0, 6.1));
  g.box(0.2, 0.08, -0.09, 0.38, 0.64, 0.09, STEEL, A(0, 6.1));
  g.box(0.17, 0.02, -0.12, 0.41, 0.1, 0.12, STEEL, A(0, 6.1));
  g.box(-0.2, 0.98, -0.4, 0.2, 1.42, -0.18, GUN, A(0, 17));
  g.box(0.25, 0.62, -0.06, 0.33, 0.92, 0.07, GUN, A(0, 6.2));
  g.box(0.27, 0.1, -0.03, 0.31, 0.62, 0.03, STEEL, A(0, 6.2));
  g.box(0.24, 0.0, -0.07, 0.34, 0.1, 0.07, STEEL, A(0, 6.2));
  for (const sx of [-0.12, 0.12]) g.prism(sx, -0.3, 0.92, 1.5, 0.2, 0.2, 0.2, 0.2, 8, FUEL, A(0, 18));
  // the launcher sits on the shoulder rather than the forearm, and the rig brings both hands to its grips
  g.box(0.24, 1.53, -0.62, 0.38, 1.67, 0.76, OLIVE, A(0, 19));
  g.box(0.22, 1.51, 0.74, 0.4, 1.69, 0.86, GUN, A(0, 19));
  g.box(0.28, 1.42, 0.26, 0.34, 1.54, 0.34, GUN, A(0, 19));
  g.box(0.24, 1.45, 0.36, 0.3, 1.54, 0.42, GUN, A(0, 19));
  for (const sx of [-0.16, 0, 0.16]) g.box(sx - 0.06, 0.92, -0.4, sx + 0.06, 1.46, -0.22, OLIVE, A(0, 19));
  return g.geometry();
}
const PAINT = [K.BASIC, 0, 1, 0], GLOW = [K.BASIC, 0, 2, 0], POL = [K.BASIC, 0, 3, 0], GLS = [K.GLASS, 0, 0, 0];
const HEAD = [K.LAMP, 2.3, 0, 0], TAIL = [K.LAMP, 1.65, 0, 0];
// Planes through a chamfered hull. Front is +Z. Varying the ends separately
// lets the windscreen rake back further than the rear glass.
type Section = [height:number, halfWidth:number, rear:number, nose:number, bevel:number];
export function carRoofHeight(type:string) {
  return type==='truck' ? 2.55 : type==='van' ? 1.89 : type==='jeep' ? 1.6 : 1.39;
}
function carGeo(type:string) {
  const g = new Geo(), W = [1,1,1], graphite = [.045,.06,.085], steel = [.29,.36,.44];
  const truck = type === 'truck', van = type === 'van', jeep = type === 'jeep', limo = type === 'limo';
  const length = truck ? 3.36 : van ? 2.32 : limo ? 3.12 : jeep ? 2 : 2.12;
  const width = truck ? 1.15 : van ? .99 : .94;

  function shell(lower:Section, upper:Section, color=W, mat=PAINT) {
    const ring = ([y,w,r,f,b]:Section) => [
      [-w+b,y,r],[w-b,y,r],[w,y,r+b],[w,y,f-b],
      [w-b,y,f],[-w+b,y,f],[-w,y,f-b],[-w,y,r+b],
    ];
    const lo=ring(lower), hi=ring(upper);
    const inside=[0,(lower[0]+upper[0])/2,(lower[2]+lower[3]+upper[2]+upper[3])/4];
    for(let i=0;i<8;i++) {
      const j=(i+1)%8;
      g.poly([lo[i],lo[j],hi[j],hi[i]],color,mat,inside);
    }
    for(const face of [[0,1,2,7],[7,2,3,6],[6,3,4,5]]) g.poly(face.map(i=>hi[i]),color,mat,inside);
  }

  // A dark keel tucked inside the painted belt, with a swept prow.
  const belt:Section=[.66,width,-length,length,.3];
  const deck:Section=[.96,width-.1,.16-length,length-.38,.24];
  shell([.29,width-.32,.38-length,length-.64,.27],belt,graphite,AB);
  shell(belt,deck);
  for(const s of [-1,1]) {
    const x=s*(width-.44);
    g.box(x-.19,.7,length-.17,x+.19,.84,length-.022,[1,.92,.75],HEAD);
    g.box(x-.21,.68,-length,x+.21,.83,.14-length,[1,.055,.065],TAIL);
    // Paired lift pods. A recessed emitter sits below each armoured cap.
    const podX=s*(width-.04), span=truck ? 1.95 : limo ? 1.8 : 1.41;
    for(const end of [-1,1]) {
      const z=end*(length-span*.5-.22);
      g.prism(podX,z,.16,.41,.42,span*.82,.56,span,8,graphite,AB);
      g.prism(podX,z,.41,.59,.58,span,.42,span*.78,8,W,PAINT,-.13);
      const edge=podX+s*.24;
      g.box(edge-.037,.25,z-span*.27,edge+.037,.35,z+span*.27,W,GLOW);
    }
  }

  if (van || truck) {
    // Swept cab and a separate ribbed freight container. The shorter van
    // has a sealed rear hatch and a single identifying stripe on each flank.
    const split=truck ? 1.12 : .43, roof=carRoofHeight(type);
    const lip:Section=[1.21,width-.09,split,length-.27,.24];
    const visor:Section=[roof-.27,width-.22,split+.07,length-1.08,.15];
    shell([.94,width-.06,split,length-.17,.25],lip);
    shell(lip,visor,graphite,GLS);
    shell(visor,[roof-.18,width-.25,split+.09,length-1,.13]);
    const rim:Section=[roof-.26,width-.045,-length+.09,split-.07,van ? .33 : .19];
    shell([.92,width-.045,-length+.09,split-.07,.19],rim);
    shell(rim,[roof,width-.3,-length+.31,split-.24,.12]);
    const back=.08-length;
    g.box(-width+.2,1,back-.045,width-.2,roof-.32,back+.04,graphite,AB);
    for(const s of [-1,1]) {
      const x=s*(width-.27);
      g.box(x-.065,1.08,back-.072,x+.065,van ? 1.48 : 1.68,back,[1,.055,.065],TAIL);
      if(van) {
        const side=s*(width-.04);
        g.box(side-.035,1.26,back+.48,side+.035,1.39,split-.64,W,GLOW);
      }
    }
    if(truck) {
      for(let z=back+.54;z<split-.32;z+=1.05) {
        g.box(-width,1,z,width,roof-.24,z+.1,graphite,AB);
        g.box(-width+.31,roof,z,width-.31,roof+.06,z+.105,steel,AB);
      }
    } else {
      g.box(-.48,roof,-1.7,.48,roof+.06,-.55,graphite,AB);
      for(const z of [-1.52,-1.2,-.88]) g.box(-.41,roof+.06,z,.41,roof+.1,z+.13,steel,AB);
    }
  } else {
    const top=carRoofHeight(type);
    const sill:Section=[.95,.82,-length*(jeep ? .45 : .69),length*(jeep ? .55 : .62),.26];
    const roof:Section=[top,.65,sill[2]+(jeep ? .15 : .69),sill[3]-(jeep ? .38 : .78),.17];
    shell(sill,roof,graphite,GLS);
    shell(roof,[top+.09,.59,roof[2]+.07,roof[3]-.08,.15]);
    if (jeep) {
      // Raised roll cage, open load well and a louvred hood.
      g.box(-.61,.96,-1.7,.61,1.01,-.93,graphite,AB);
      for(const s of [-1,1]) {
        const x=s*.69;
        g.box(x-.06,.96,-1.71,x+.06,1.23,-.76,W,PAINT);
        g.box(x-.055,1.27,-.8,x+.055,1.76,.7,steel,AB);
      }
      for(const z of [1.17,1.39]) g.box(-.48,.96,z,.48,.99,z+.11,graphite,AB);
    }
    if(type==='police') {
      g.box(-.67,1.48,-.35,.67,1.55,.02,graphite,AB);
      for(const x of [-.38,.38]) g.box(x-.25,1.55,-.33,x+.25,1.68,0,W,POL);
    }
    if(limo) for(const x of [-.85,.85]) g.box(x-.035,.86,-2.62,x+.035,.92,2.46,steel,AB);
    if(type==='spinner') for(const x of [-1.12,1.12])
      g.prism(x,-1,.49,.79,.78,1.75,.41,1.37,8,W,PAINT,-.2);
  }
  return g.geometry();
}
function trainGeo() {
  const g = new Geo();
  g.box(-1.25, 0, -5.4, 1.25, 2.6, 5.4, [0.55, 0.57, 0.6], AB);
  g.box(-1.27, 1.3, -4.8, 1.27, 1.9, 4.8, [0.3, 1, 0.85], [K.LAMP, 1.8, 0, 0]);
  g.box(-1.1, 2.6, -4, 1.1, 2.85, 4, [0.3, 0.32, 0.35], AB);
  g.box(-1.0, 0.6, 5.4, 1.0, 1.0, 5.5, [1, 0.95, 0.85], [K.LAMP, 3, 0, 0]);
  g.box(-1.0, 0.6, -5.5, 1.0, 1.0, -5.4, [1, 0.1, 0.1], [K.LAMP, 2.5, 0, 0]);
  return g.geometry();
}
function turretGeo() {
  const g = new Geo();
  g.box(-0.55, 0, -0.55, 0.55, 1.1, 0.55, [0.22, 0.22, 0.25], AB);
  g.box(-0.45, 1.1, -0.5, 0.45, 1.65, 0.5, [1, 1, 1], PAINT);
  g.box(-0.08, 1.28, 0.5, 0.08, 1.42, 1.5, [0.12, 0.12, 0.13], AB);
  g.box(-0.3, 1.38, 0.5, 0.3, 1.5, 0.54, [1, 1, 1], GLOW);
  // faction band round the head and a sensor eye: red while hostile, teal once hacked
  g.box(-0.47, 1.5, -0.52, 0.47, 1.58, 0.52, [1, 1, 1], GLOW);
  g.box(-0.16, 1.22, 0.5, 0.16, 1.36, 0.58, [1, 1, 1], GLOW);
  g.box(-0.04, 1.65, -0.04, 0.04, 2.3, 0.04, [0.12, 0.12, 0.13], AB); g.box(-0.09, 2.3, -0.09, 0.09, 2.42, 0.09, [1, 1, 1], GLOW);
  return g.geometry();
}
function decalGeo() {
  const g = new Geo(); g.quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5], [0, 1, 0], [1, 1, 1], [K.DECAL, 0, 0, 0]);
  for (let i = 0; i < 6; i++) { g.a[i * 4 + 2] = g.p[i * 3]; g.a[i * 4 + 3] = g.p[i * 3 + 2]; }
  return g.geometry();
}
function itemGeo() {
  const g = new Geo(), D = [0.1, 0.1, 0.11];
  g.box(-0.42, 0.05, -0.1, 0.32, 0.2, 0.1, W1, PAINT);
  g.box(-0.16, -0.12, -0.05, -0.04, 0.05, 0.05, D, AB);
  g.box(0.32, 0.1, -0.035, 0.6, 0.16, 0.035, D, AB);
  g.box(-0.4, 0.2, -0.04, 0.2, 0.24, 0.04, [1, 1, 1], GLOW);
  return g.geometry();
}
const W1 = [1, 1, 1];

function instanced(geo, mat, max, attrs) {
  for (const [name, size] of attrs) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); }
  const m = new THREE.InstancedMesh(geo, mat, max); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; scene.add(m); return m;
}
export const PMAX = 340;
const personAttrs = [['iColor', 3], ['iSkin', 3], ['iAnim', 4], ['iRim', 3], ['iMisc', 4], ['iMove', 4]];
// Lazily share each crowd silhouette across missions. Only occupied batches draw.
export const crowdMeshes = new Map<Cut, THREE.InstancedMesh>();
export function crowdMesh(cut:Cut) {
  let mesh = crowdMeshes.get(cut);
  if (!mesh) {
    mesh = instanced(personGeo(cut),MAT.people,PMAX,personAttrs);
    crowdMeshes.set(cut,mesh);
  }
  return mesh;
}
export const squadMeshes: THREE.InstancedMesh[] = [];
export function squadMesh(slot:number, look:FieldLook) {
  const prior = squadMeshes[slot];
  if (prior?.userData.look === look) return prior;
  if (prior) {
    scene.remove(prior);
    prior.geometry.dispose();
    prior.dispose();
  }
  const mesh = instanced(personGeo(look),MAT.people,1,personAttrs);
  mesh.userData.look = look;
  squadMeshes[slot] = mesh;
  return mesh;
}
export const CARM: any = {};
for (const t of ['sedan', 'van', 'police', 'limo', 'spinner', 'jeep', 'truck']) CARM[t] = instanced(carGeo(t), MAT.tinted, t === 'jeep' || t === 'truck' ? 24 : 48, [['iColor', 3], ['iAnim', 4]]);
function vtolGeo() {
  const g = new Geo(), W = [1, 1, 1];
  g.box(-1.3, 1.0, -4.2, 1.3, 3.0, 3.6, W, PAINT);
  g.box(-1.0, 2.2, 3.6, 1.0, 3.0, 5.4, [0.06, 0.09, 0.13], GLS); g.box(-1.0, 1.0, 3.6, 1.0, 2.2, 5.6, W, PAINT);
  g.box(-0.3, 3.0, -4.2, 0.3, 5.2, -2.4, W, PAINT); g.box(-2.4, 4.6, -4.2, 2.4, 4.9, -3.0, W, PAINT);
  g.box(-5.6, 2.4, -0.8, 5.6, 2.7, 1.4, W, PAINT);
  for (const x of [-5.2, 5.2]) for (const z of [-3.2, 3.0]) { g.prism(x, z, 2.0, 3.0, 2.4, 2.4, 2.4, 2.4, 10, [0.2, 0.21, 0.23], AB); g.prism(x, z, 2.2, 2.25, 2.2, 2.2, 2.2, 2.2, 10, [1, 1, 1], GLOW); }
  for (const x of [-5.2, 5.2]) g.box(x - 0.25, 2.4, -3.2, x + 0.25, 2.7, 3.0, [0.2, 0.21, 0.23], AB);
  for (const x of [-1.1, 1.1]) g.box(x - 0.1, 0, -3, x + 0.1, 1.0, 3, [0.15, 0.15, 0.16], AB);
  g.box(-1.32, 1.6, -3.6, -1.3, 1.9, 3.4, [1, 1, 1], GLOW); g.box(1.3, 1.6, -3.6, 1.32, 1.9, 3.4, [1, 1, 1], GLOW);
  return g.geometry();
}
CARM.vtol = instanced(vtolGeo(), MAT.tinted, 2, [['iColor', 3], ['iAnim', 4]]);
export const itemMesh = instanced(itemGeo(), MAT.tinted, 40, [['iColor', 3], ['iAnim', 4]]);
export const shadowMesh = instanced(decalGeo(), MAT.tinted, 96, [['iColor', 3], ['iAnim', 4]]);
export const turretMesh = instanced(turretGeo(), MAT.tinted, 12, [['iColor', 3], ['iAnim', 4]]);
/* fuel drums and tanks that blow up when shot */
function barrelGeo(big) {
  const g = new Geo(), r = big ? 3.4 : 0.42, h = big ? 6.5 : 1.05;
  g.prism(0, 0, 0, h, r * 2, r * 2, r * 2, r * 2, big ? 14 : 10, [1, 1, 1], PAINT);
  for (const y of big ? [1.6, 4.4] : [0.3, 0.75]) g.prism(0, 0, y, y + (big ? 0.18 : 0.07), r * 2.06, r * 2.06, r * 2.06, r * 2.06, big ? 14 : 10, [0.25, 0.25, 0.27], AB);
  g.prism(0, 0, h, h + 0.04, r * 1.9, r * 1.9, r * 1.6, r * 1.6, big ? 14 : 10, [0.3, 0.3, 0.32], AB);
  g.box(-r * 0.5, h * 0.42, r * 0.97, r * 0.5, h * 0.58, r * 1.02, [1, 1, 1], GLOW);
  return g.geometry();
}
export const barrelMesh = instanced(barrelGeo(false), MAT.tinted, 96, [['iColor', 3], ['iAnim', 4]]);
export const tankMesh = instanced(barrelGeo(true), MAT.tinted, 24, [['iColor', 3], ['iAnim', 4]]);
export const decalMesh = instanced(decalGeo(), MAT.tinted, 96, [['iColor', 3], ['iAnim', 4]]);
export const trainCars = [];
{ const tg = trainGeo(); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(tg, MAT.dyn); m.frustumCulled = false; scene.add(m); trainCars.push(m); } }

/* fx: particles, tracers, rain. Rain draws in its own pass after the reflections so puddles never mirror it */
const fxScene = new THREE.Scene();
const rainGeo = new THREE.InstancedBufferGeometry(), splashGeo = new THREE.InstancedBufferGeometry();

// Cover the visible ground and the same footprint at cloud height. Only whole
// offscreen tiles enter or leave the draw, even when the camera rotates.
export function weatherScene(cam: THREE.OrthographicCamera, depth: THREE.DepthTexture) {
  const d = U.uViewDir.value, right = U.uCamR.value;
  const halfW = Math.max(-cam.left,cam.right), halfD = Math.max(cam.top,-cam.bottom)/Math.abs(d.y);
  const x = cam.position.x - cam.position.y*d.x/d.y;
  const z = cam.position.z - cam.position.y*d.z/d.y;
  const dx = 46*d.x/d.y, dz = 46*d.z/d.y;
  const rx = Math.abs(right.x)*halfW + Math.abs(right.z)*halfD + 8;
  const rz = Math.abs(right.z)*halfW + Math.abs(right.x)*halfD + 8;
  const startX = Math.floor((x+Math.min(0,dx)-rx)/RAIN_TILE);
  const startZ = Math.floor((z+Math.min(0,dz)-rz)/RAIN_TILE);
  const cols = Math.ceil((x+Math.max(0,dx)+rx)/RAIN_TILE)-startX;
  const rows = Math.ceil((z+Math.max(0,dz)+rz)/RAIN_TILE)-startZ;
  U.uRainTiles.value.set(startX,startZ,cols);
  U.uWeatherDepth.value = depth;
  rainGeo.instanceCount = splashGeo.instanceCount = cols*rows;
  return fxScene;
}
export const PART_MAX = 3000;
export const partGeo = new THREE.BufferGeometry();
export const partPos = new Float32Array(PART_MAX * 3), partCol = new Float32Array(PART_MAX * 3), partSize = new Float32Array(PART_MAX);
partGeo.setAttribute('position', new THREE.BufferAttribute(partPos, 3).setUsage(THREE.DynamicDrawUsage));
partGeo.setAttribute('aCol', new THREE.BufferAttribute(partCol, 3).setUsage(THREE.DynamicDrawUsage));
partGeo.setAttribute('aSize', new THREE.BufferAttribute(partSize, 1).setUsage(THREE.DynamicDrawUsage));
const partPoints = new THREE.Points(partGeo, fxPMat); partPoints.frustumCulled = false; scene.add(partPoints);
export const parts = [];
export function spawnP(x, y, z, vx, vy, vz, c, size, life, grav?, drag?) {
  if (parts.length >= PART_MAX) return;
  parts.push({ x, y, z, vx, vy, vz, c, size, life, max: life, grav: grav || 0, drag: drag || 0 });
}
export const TR_MAX = 600;
export const trGeo = new THREE.BufferGeometry();
export const trPos = new Float32Array(TR_MAX * 6), trCol = new Float32Array(TR_MAX * 6);
trGeo.setAttribute('position', new THREE.BufferAttribute(trPos, 3).setUsage(THREE.DynamicDrawUsage));
trGeo.setAttribute('aCol', new THREE.BufferAttribute(trCol, 3).setUsage(THREE.DynamicDrawUsage));
const trLines = new THREE.LineSegments(trGeo, fxLMat); trLines.frustumCulled = false; scene.add(trLines);
export const tracers = [];
export function tracer(x0, y0, z0, x1, y1, z1, c, life) { if (tracers.length < TR_MAX) tracers.push({ x0, y0, z0, x1, y1, z1, c, life, max: life }); }
{
  const RN = 1680, seeds = new Float32Array(RN * 2 * 4), pos = new Float32Array(RN * 2 * 3);
  for (let i = 0; i < RN; i++) { const s = [Math.random(), Math.random(), Math.random(), Math.random()]; for (let k = 0; k < 2; k++) seeds.set(s, (i * 2 + k) * 4); }
  const g = rainGeo; g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true });
  const rain = new THREE.LineSegments(g, m); rain.frustumCulled = false; fxScene.add(rain);
  const SN = 700, ss = new Float32Array(SN * 4), sp = new Float32Array(SN * 3);
  for (let i = 0; i < SN * 4; i++) ss[i] = Math.random();
  const g2 = splashGeo; g2.setAttribute('position', new THREE.BufferAttribute(sp, 3)); g2.setAttribute('seed', new THREE.BufferAttribute(ss, 4));
  const m2 = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: SPL_VS, fragmentShader: SPL_FS, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true });
  const spl = new THREE.Points(g2, m2); spl.frustumCulled = false; fxScene.add(spl);
}
