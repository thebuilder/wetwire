import * as THREE from 'three';
import { NETWORK_FS } from './networkshader';

export const $ = (s: string): any => document.querySelector(s);
export function fatal(msg) { $('#termS').hidden = true; const e = $('#fatal'); e.textContent = msg; e.hidden = false; }

/* ================================================================ utils */
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;
export let SEED = 41017;
export function setSEED(v: typeof SEED) { return SEED = v; }
const mix = (s: number) => { let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export function rng() { SEED |= 0; SEED = SEED + 0x6D2B79F5 | 0; return mix(SEED); }
// A stream of its own for one piece of a level: FNV over the level seed and the piece's own key.
export function hashSeed(seed: number, key: string) { let h = seed | 0; for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619); return h; }
export const rr = (a, b) => a + (b - a) * rng();
export const ri = (a, b) => Math.floor(a + (b - a + 1) * rng());
export const pick = (a) => a[Math.floor(rng() * a.length)];
// rng() builds the world, R runs the simulation, Cr is for drawing and never moves either stream.
let RS = Math.random() * 4294967296 | 0;
export const R = () => { RS = RS + 0x6D2B79F5 | 0; return mix(RS); };
export const Cr = (a: number, b: number) => a + (b - a) * Math.random();
export function seed(n: number) { RS = n | 0; }
export const rngState = () => RS;
export function setRngState(s: number) { RS = s; }
export const Rr = (a, b) => a + (b - a) * R();
export const Rpick = (a) => a[Math.floor(R() * a.length)];
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const hex3 = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
export const touch = matchMedia('(pointer:coarse)');
export const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const portraitPhone = matchMedia('(max-width:640px) and (orientation:portrait)');

/* ================================================================ config */
export const CFG = { scale: 0, zoom: 2, dither: 0.55, quant: 1, levels: 6, outlines: true, refl: 0.85, bloom: 0.85, rain: 1, crt: 0.5, exposure: 1, cut: true };
export const ZOOMS = [6, 8, 10, 12, 16];
export const PAL = ['#05090a','#0b1016','#121a24','#1b2533','#263345','#3a4a5e','#5a6b80','#8c9bb0','#c9d3df','#ffffff',
  '#1a0f22','#2d1838','#4a2350','#6e3a78','#2a160c','#4f2a12','#8a4a16','#d0842e','#ffc46b','#fff0c2',
  '#4a1028','#8f1f48','#ff5b82','#ffb0c4','#0b2e2c','#145650','#2f9a8a','#86fadd','#d6fff3',
  '#1b3a12','#5aa83a','#b4f06a','#7a1414','#e0402c','#16307a','#3e7cf0','#9cc4ff',
  '#0c140c','#132012','#1c2b16','#1d1810'];
export const K = { BASIC: 0, BLDG: 1, ROAD: 2, WALK: 3, NEON: 4, BOARD: 5, GLASS: 6, PAD: 7, LAMP: 8, RROAD: 9, DIRT: 10, FENCE: 11, DECAL: 12, WATER: 13 };

/* ================================================================ geometry builder */
export class Geo {
  p: number[]; n: number[]; c: number[]; a: number[];
  tag = ''; // which generator is drawing: the floater lint reads it, since the test build is minified
  constructor() { this.p = []; this.n = []; this.c = []; this.a = []; }
  quad(v0, v1, v2, v3, n, c, a) {
    for (const v of [v0, v1, v2, v0, v2, v3]) { this.p.push(v[0], v[1], v[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]); this.a.push(a[0], a[1], a[2], a[3]); }
  }
  box(x0, y0, z0, x1, y1, z1, c, a, bottom?) {
    this.quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[1,0,0],c,a);
    this.quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],[-1,0,0],c,a);
    this.quad([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],[0,1,0],c,a);
    if (bottom) this.quad([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[0,-1,0],c,a);
    this.quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],[0,0,1],c,a);
    this.quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[0,0,-1],c,a);
  }
  bulb(x0,y0,z0,x1,y1,z1,c,a) {
    const start=this.p.length/3;
    this.box(x0,y0,z0,x1,y1,z1,c,a);
    // Vertex offsets are local to the current mesh and do not describe the level.
    const end=this.p.length/3;
    return {x:(x0+x1)/2,y:(y0+y1)/2,z:(z0+z1)/2,c,a,getRange:()=>[start,end]};
  }
  poly(vs, c, a, inside) {
    const e1 = [vs[1][0] - vs[0][0], vs[1][1] - vs[0][1], vs[1][2] - vs[0][2]], e2 = [vs[2][0] - vs[0][0], vs[2][1] - vs[0][1], vs[2][2] - vs[0][2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map((v) => v / l);
    const m = [0, 1, 2].map((k) => vs.reduce((s, v) => s + v[k], 0) / vs.length);
    if ((m[0] - inside[0]) * n[0] + (m[1] - inside[1]) * n[1] + (m[2] - inside[2]) * n[2] < 0) { vs = vs.slice().reverse(); n = n.map((v) => -v); }
    const tris = vs.length === 4 ? [vs[0], vs[1], vs[2], vs[0], vs[2], vs[3]] : vs;
    for (const v of tris) { this.p.push(v[0], v[1], v[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]); this.a.push(a[0], a[1], a[2], a[3]); }
  }
  /* tapered prism: n sides, bottom w0 x d0, top w1 x d1, optional z shift of the top */
  prism(cx, cz, y0, y1, w0, d0, w1, d1, n, c, a, dz1?) {
    const k = 1 / Math.cos(Math.PI / n), off = Math.PI / n, sz = dz1 || 0;
    const ring = (y, w, d, oz) => Array.from({ length: n }, (_, i) => { const t = off + i / n * Math.PI * 2; return [cx + Math.cos(t) * w / 2 * k, y, cz + oz + Math.sin(t) * d / 2 * k]; });
    const B = ring(y0, w0, d0, 0), T = ring(y1, w1, d1, sz), mid = [cx, (y0 + y1) / 2, cz + sz / 2];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.poly([B[i], B[j], T[j], T[i]], c, a, mid); }
    const top = [cx, y1, cz + sz];
    for (let i = 0; i < n; i++) this.poly([top, T[i], T[(i + 1) % n]], c, a, [cx, y1 - 1, cz + sz]);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aux', new THREE.Float32BufferAttribute(this.a, 4));
    g.computeBoundingSphere();
    return g;
  }
}

/* ================================================================ shaders */
export const LIGHT_TILE = 16;
const WVS = `
attribute vec3 aCol;
attribute vec4 aux;
#if defined(PEOPLE)
attribute vec3 iColor; attribute vec3 iSkin; attribute vec3 iRim;
#ifdef HOLOGRAM
// Keep the agent's rig, but preview a settled pose independent of the live animation.
uniform vec4 iMisc;
const vec4 iAnim = vec4(0.,0.,.35,0.), iMove = vec4(0.);
#else
attribute vec4 iAnim; attribute vec4 iMisc; attribute vec4 iMove;
#endif
#elif defined(TINTED)
attribute vec3 iColor; attribute vec4 iAnim;
#endif
uniform float uTime; uniform float uPPU; uniform vec3 uCamR; uniform vec3 uCamU;
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying vec4 vA; varying vec3 vE; varying vec3 vR; varying float vVZ;
mat3 rx(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
mat3 ry(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 rz(float a){ float c = cos(a), s = sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
#define JOINT(M, O) { mat3 jm = (M); vec3 jo = (O); p = jm*(p-jo)+jo; n = jm*n; }
void main(){
  vec3 p = position; vec3 n = normal; vec3 c = aCol; vec3 e = vec3(0.); vec4 a = aux; vR = vec3(0.);
#ifdef PEOPLE
  float part = a.w;
  // Builds 0–4 are shared crowd postures (crowd.ts). Styles 5–8 are squad outfits.
  float build = abs(iMisc.z);
  bool heavy = build == 1., hunched = build == 2., upright = build == 3., quick = build == 4.;
  bool specialist = iMisc.z < 0.;
  bool agent = iMisc.z > 4.5;
  bool munk = iMisc.z == 5., oda = iMisc.z == 6., brandt = iMisc.z == 7., saint = iMisc.z == 8.;
  if (a.z > 0.5 && a.z < 1.5) c = iColor; else if (a.z > 1.5 && a.z < 2.5) c = iSkin;
  float hide = 0.;
  if (part > 5.5 && part < 6.5) hide = step(0.5, abs(iMisc.y - 1. - (part - 6.)*10.));   // iMisc.y: 0 no gun, 1 a gun, 2 minigun, 3 flamer, 4 launcher
  if (part > 6.5 && part < 8.5) hide = 1. - iMisc.x;
  if (part > 16.5) hide = step(0.5, abs(iMisc.y - part + 15.));
  if (a.z == 3.) c = iColor * .65;
  // Keep the squad's cloth visible in shadow, with lighter shoulder panels.
  if (agent && (a.z == 1. || a.z == 3.)) e = c*.13;
  if (a.z == 4.) {
    c = agent ? mix(iColor,iRim,.5) : iRim*.48;
    e = agent ? c*.13 : iRim*.095;
  }
  // Preserve the dyed panels in deep shadow, below the squad's cloth lift.
  if (specialist) e += c*.095;
  // Rain canopies catch light on the piping only.
  if (part == 7. && a.z == 3.) c = mix(iColor,iRim,.28);
  if (part > 9.5 && part < 10.5) {
    c = iRim * .28;
    e = iRim * (agent ? .18 : .26);
  }
  // The rig. Angles about x: positive swings a hanging limb backwards. It runs from the ends of the limbs inwards:
  // knee, hip, then elbow, shoulder, then the upper body over the hips, then the whole body.
  // Keep the cadence tied to distance. The smaller runner takes quicker
  // steps, the heavy frame uses a longer stride.
  float cadence = oda ? 1.36 : brandt ? 1.13 : saint ? 1.29 : 1.25;
  if (!agent) cadence = (heavy ? .98 : quick ? 1.18 : 1.08) + .09*(iMove.w-.5);
  float ph = iAnim.x*cadence, wk = iAnim.y, aim = iAnim.z, dead = iAnim.w;
  float kick = iMove.x, hit = iMove.y, fall = iMove.z, seed = iMove.w;
  float alive = 1. - dead, pose = iMisc.w;
  float duck = smoothstep(.03,.97,-pose)*alive;
  float sink = duck*(.44 - .045*aim);
  float brace = duck*(.42 - .17*aim);
  float gait = clamp(agent ? wk : 1.25*wk, 0., 1.)*alive*(1.-duck);
  float run = smoothstep(1.02, 1.25, wk)*alive, still = 1. - gait;
  float armed = min(iMisc.y, 1.), big = step(1.5, iMisc.y), tube = step(3.5, iMisc.y), s = sin(ph), buckle = sin(dead*3.14159);
  float rest = still * alive * (1.-aim);
  float clock = ${REDUCED ? '0.' : 'uTime'};
  float breath = sin(clock*(oda ? 2.4 : brandt ? 1.47 : 1.88) + seed*6.28);
  float weight = brandt ? .036 : oda ? -.038 : saint ? .062 : -.012;
  float stature = brandt ? 1.035 : oda ? .94 : 1.;
  if (!agent) {
    weight = (seed-.5)*.084;
    stature = heavy ? 1.034 : hunched ? .943 : quick ? .978 : 1.;
  }
  float dip = mix(.022, .041, run) + s*s*mix(.09,.113,run);
  bool isLeft = (part > 1.5 && part < 2.5) || (part > 3.5 && part < 4.5) || (part > 10.5 && part < 11.5) || (part > 12.5 && part < 13.5);
  bool isThigh = part > 1.5 && part < 3.5, isShin = part > 10.5 && part < 12.5;
  bool isArm = (part > 3.5 && part < 6.5) || (part > 12.5 && part < 14.5), isFore = (part > 12.5 && part < 14.5) || (part > 5.5 && part < 6.5);
  bool isHead = (part > 0.5 && part < 1.5) || (part > 9.5 && part < 10.5);
  if (isThigh || isShin) {
    float ls = isLeft ? ph : ph + 3.14159;
    // Sweep the planted ankle back at ground speed and solve the two leg
    // segments to that ankle. Lift the toe on the return stroke.
    float support = mix(.475,.36,run);
    float cycle = fract(ls/6.2831853 + .5*support);
    float swing = max(0.,(cycle-support)/(1.-support));
    // Phase advances per metre at different rates on pavements and in pursuit.
    float pace = agent ? mix(3.,2.2,run) : mix(wk<.9 ? 4. : 3.,2.4,run);
    float reach = 0.;
#ifdef USE_INSTANCING
    reach = 3.141593*support / (pace*cadence*stature*length(instanceMatrix[1].xyz));
#endif
    float travel = cycle < support ? 1.-2.*cycle/support : -cos(3.141593*swing);
    float lift = sin(3.141593*swing);
    // Plant the lead boot ahead and tuck the other shin under the coat.
    float forward = reach*travel*gait + duck*(isLeft ? .43 : -.47);
    float down = .788 - sink - gait*(dip + mix(.12,.29,run)*lift*lift);
    float bend = acos(clamp((down*down + forward*forward - .38*.38 - .41*.41)/(.76*.41),-1.,1.));
    float hip = -atan(forward,down) - atan(.41*sin(bend),.38+.41*cos(bend)) - buckle*.6;
    float knee = bend + buckle*(isLeft ? 1.3 : .9);
    float stagger = oda ? .17 : brandt ? .105 : saint ? -.18 : .08;
    if (!agent) stagger = (seed < .5 ? -1. : 1.) * (quick ? .17 : heavy ? .09 : .118);
    hip += (isLeft ? stagger : -stagger)*rest*(1.-duck);
    if (part == 11.25 || part == 12.25) {
      float toe = -(hip+knee) + lift*gait*mix(.36,.8,run)*(1.-swing);
      JOINT(rx(toe), vec3(0.,.09,0.))
    }
    // a shooting stance: one foot forward, knees bent
    float set = aim*still*(1.-duck);
    hip += set*(isLeft ? -0.3 : 0.24); knee += set*0.22;
    if (isShin) JOINT(rx(knee), vec3(0., 0.5, 0.))
    JOINT(rx(hip), vec3(0., 0.88, 0.))
  }
  if (isArm) {
    float side = isLeft ? -1. : 1., inward = -side;
    // loose arms hang and swing a little, elbows bent more the faster they go
    float sh, el, ad;
    if (!agent) {
      sh = side*s*mix(heavy ? .17 : .27, .57, run)*gait - .06;
      el = -mix(hunched ? .56 : .215,1.18,run);
      ad = side*(heavy ? .126 : .042);
    } else {
      float swing = brandt ? .78 : oda ? 1.13 : 1.;
      sh = side*s*mix(.292,.57,run)*swing*gait - .08;
      el = -mix(.205,1.16,run) - .12*gait*cos(ph)*side;
      ad = side*(brandt ? .087 : .047);
      // Offset the resting arms slightly on the lighter coats.
      if (saint && isLeft) { sh += .27*rest; el -= .49*rest; ad -= .048*rest; }
      if (oda && !isLeft) { sh += .19*rest; el -= .59*rest; }
      if (munk && isLeft) el -= .34*rest;
    }
    // a carried weapon stays up across the body: the arms don't swing with it
    float csh = isLeft ? -0.42 : -0.22 + 0.05*s*gait, cel = isLeft ? -1.05 : -0.72, cad = isLeft ? 0.5 : -0.14;
    csh = mix(csh, isLeft ? -0.65 : -0.4, big); cel = mix(cel, isLeft ? -0.8 : -1.05, big);
    if (specialist) {
      // Heavy braces low. The hunter trails the free hand and the medic
      // keeps the pistol down by the case until they acquire a target.
      if (heavy) { csh += .14; cel -= .21; cad += side*.19; }
      if (quick && isLeft) { csh = .46-.28*s*gait; cel = -.39; cad = -.17; }
      if (upright) { csh = .075+side*.21*s*gait; cel = -.34; cad = side*.205; }
      if (hunched && isLeft) { csh = -.18; cel = -1.88; cad = .21; }
    }
    sh = mix(sh, csh, armed); el = mix(el, cel, armed); ad = mix(ad, cad, armed);
    // both hands on it when firing, the shoulder taking the recoil. A big gun fires from the hip
    float ash = isLeft ? -1.32 : -1.52 + kick*0.3, ael = isLeft ? -0.38 : -0.03, aad = isLeft ? 0.6 : -0.14;
    ash = mix(ash, isLeft ? -0.85 : -0.55 + kick*0.15, big); ael = mix(ael, isLeft ? -0.75 : -1.0, big);
    sh = mix(sh, ash, aim); el = mix(el, ael, aim); ad = mix(ad, aad, aim);
    // a launcher never leaves the shoulder: right hand on the grip under it, left arm across the chest to the one in front
    sh = mix(sh, isLeft ? -1.5 : -0.52, tube); el = mix(el, isLeft ? -0.1 : -2.1, tube); ad = mix(ad, isLeft ? 0.95 : 0., tube);
    if (isLeft && iMisc.x > 0.5) { sh = -1.0; el = -1.15; ad = 0.1; }
    if (isLeft && pose>2.) {
      sh = pose==4. ? -.76 : -.61;
      el = pose==4. ? -1.94 : pose==5. ? -1.55 : -1.04+breath*.18;
      ad = .52;
    }
    // Tuck the elbows in at rest, keep the barrel level when aiming.
    float guard = duck*(1.-aim)*(1.-tube);
    sh = mix(sh,isLeft ? -.48 : -.30,guard) - brace*aim;
    el = mix(el,mix(-.92,isLeft ? -1.40 : -1.60,armed),guard);
    ad = mix(ad,isLeft ? .48 : -.24,guard);
    // arms go slack and fall open in death
    sh = mix(sh, -0.3 + seed*0.5*side, dead); el = mix(el, -0.4 - seed*0.5, dead); ad = mix(ad, -inward*(0.9 + seed*0.7), dead);
    float pivot = brandt ? .31 : oda ? .232 : agent ? .265 : .29;
    if (part > 5.5 && part < 6.5) p.x += pivot-.29;
    if (isFore) JOINT(rx(el), vec3(side*pivot, 1.16, 0.))
    JOINT(rx(sh)*rz(ad), vec3(side*pivot, 1.46, 0.))
  }
  bool isUpper = part < 0.5 || isHead || isArm || (part > 6.5 && part < 8.5) || part > 15.5;
  // Pin the high corners of the hunter's cloak to the shoulders while
  // leaving the free end on the coat rig below.
  if (specialist && quick && part == 9. && position.y > 1.3) isUpper = true;
  if (isUpper) {
    float lean = 0.03 + brace + mix(0.04, 0.26, run)*gait + aim*0.07 - hit*0.32 - kick*0.12 + buckle*0.5;
    // shoulders turn against the hips as the legs swing; a shooter turns the gun side forward
    float twist = s*mix(0.09, 0.16, run)*gait*(1. - armed*0.6)*(1. - aim) + aim*0.34*(1. - tube);
    if (!agent) {
      lean += (hunched ? .17 : upright ? -.036 : quick ? .105 : heavy ? .071 : .02)*alive;
      twist += (seed-.5)*.24*rest;
      if (specialist && quick) {
        lean += .195*(1.-aim)*alive*(1.-duck);
        twist += .32*rest;
      }
      if (isHead) {
        if (pose>2. && pose<3.5) JOINT(ry((pose-3.)*2.)*rx(.1*sin(clock*6.)),vec3(0.,1.56,0.))
        if (pose>=5.) JOINT(rx(pose==5. ? .49 : .24),vec3(0.,1.56,0.))
        float glance = sin(clock*.81+seed*17.);
        JOINT(ry(glance*.26*smoothstep(.5,.96,abs(glance))*rest),vec3(0.,1.56,0.))
      }
    } else {
      lean += (brandt ? .10 : oda ? .07 : saint ? -.064 : -.02)*rest + breath*.017*rest;
      twist += (saint ? -.21 : oda ? .13 : -.04)*rest;
      if (isHead) {
        float scan = sin(clock*.94+seed*11.);
        float glance = smoothstep(.48,.9,abs(scan))*scan*rest;
        JOINT(ry(glance*(brandt ? .13 : .34))*rz(-weight*rest), vec3(0.,1.56,0.))
      }
    }
    if (isHead) JOINT(rx(-lean*0.8)*ry(-twist*0.7), vec3(0., 1.56, 0.))
    JOINT(rx(lean)*ry(twist), vec3(0., 0.97, 0.))
    p.y += breath*(agent ? .013 : .007)*still*alive;
  }
  if (part > 8.5 && part < 9.5) {
    // the coat skirt trails behind and flaps with the stride
    float drop = max(0., 0.98 - p.y);
    p.z -= drop*(0.12*gait + 0.14*run + sin(ph*2. + p.y*3.)*0.05*gait);
    p.x += drop*s*0.05*gait;
    if (agent) {
      float side = sign(position.x);
      p.z += drop*(side*s*.148 - .09)*gait;
      // Spread the tails over the rear boot as the hips lower.
      p.z -= drop*.29*duck;
      p.x += side*drop*(.035+.042*gait+.15*duck);
      p.y += drop*(.08+.07*run)*gait + max(0.,.76-p.y)*.60*duck;
    } else {
      p.z += drop*s*position.x*.37*gait;
      p.y += drop*(.06+.12*run)*gait;
      if (specialist) {
        p.y += drop*.63*duck;
        p.z -= drop*.32*duck;
      }
    }
  }
  p.x += weight*rest*smoothstep(.03,1.,p.y) - .034*cos(ph)*gait*smoothstep(.05,.87,p.y);
  p.z -= .1*duck;
  p.y = (p.y-dip*gait-sink)*stature;
  if (!agent) p.x *= (heavy ? 1.11 : quick ? .85 : upright ? .927 : 1.) + .087*(seed-.5);
  // the whole body: lowest with the feet apart, highest passing over the planted foot, rolling with each step
  JOINT(rz(s*0.016*gait), vec3(0., 0., 0.))
  p.x += s*0.01*gait;
  p.y -= .03*aim*still;
  if (dead > 0.) {
    float d = smoothstep(.08,.83,dead);
    float settle = sin(3.14159*smoothstep(.83,1.,dead));
    float ang = -fall*(d*1.5708-.085*settle);
    JOINT(rz((seed-.5)*.8*buckle),vec3(0.,.85,0.))
    JOINT(ry(seed*d*0.5 - 0.25*d), vec3(0.))
    JOINT(rx(ang), vec3(0.))
    p.y += .16*d+.045*settle;
    if ((part > 5.5 && part < 6.5) || part > 18.5) hide = 1.;
  }
  e += vec3(1.,0.85,0.85) * (hit*1.6);
  vR = iRim * (iMisc.x > .5 ? .15 : 1.);
  // Cool edge light separates dark sleeves and trousers from wet asphalt.
  if (!agent) vR = max(vR,vec3(.17,.21,.27));
  if (hide > 0.5) p = vec3(0.);
#endif
#ifdef TINTED
  if (a.x > 11.5 && a.x < 12.5) { c = iColor; vR = vec3(0., iAnim.x, iAnim.y); }
  else {
    float wr = step(0.5, iAnim.w), burn = clamp(iAnim.w - 1., 0., 1.);
    if (a.z > 0.5 && a.z < 1.5) c *= iColor;
    if (a.z > 1.5 && a.z < 2.5) { c = iAnim.xyz; e = iAnim.xyz * 2.6 * (1. - wr); }
    if (a.z > 2.5) { float f = step(0.5, fract(uTime*2.5 + (p.x > 0. ? 0.5 : 0.))); c = mix(vec3(1.,0.1,0.15), vec3(0.15,0.35,1.), f); e = c*3.2*(1.-wr); }
    if (wr > 0.5) {
      vec3 hp = fract(sin(vec3(dot(p, vec3(12.99,78.23,37.72)), dot(p, vec3(39.35,11.13,83.15)), dot(p, vec3(73.16,52.23,9.41))))*43758.55);
      p += (hp - 0.5) * vec3(0.16, 0.12, 0.16);
      if (p.y > 0.95) p.y -= (p.y - 0.95) * 0.45;
      p.y -= smoothstep(1.3, 2.6, abs(p.z)) * 0.18;
      p.x *= 1. + 0.05*sin(p.z*2.3);
    }
    vR = vec3(wr, burn, min(iAnim.w,0.));
  }
#endif
#ifdef STATIC
  // Pine crowns carry their wind phase in aux.z. The trunk stays rooted.
  if (a.x == 0. && a.w == -2.) {
    float wave = sin(${REDUCED ? '0.' : 'uTime'}*1.35 + a.z);
    p.xz += vec2(.25,-.12)*p.y*wave;
  }
  if (a.x == 0. && a.w == -3.) {
    float t = fract(${REDUCED ? '0.' : 'uTime*.084'}+a.z);
    float arc=sin(t*3.14159);
    p.xz+=vec2(t*6.,-.9*t+.42*arc*sin(t*16.));
    p.y+=-.025+arc*(.55+.28*sin(23.*t+a.z));
  }
  if (a.x == 0. && a.w == -1.) {
    float t = ${REDUCED ? '0.' : 'uTime'} + a.z;
    float wind = .085*sin(t*1.35) + .032*sin(t*2.1 + a.z);
    p.xz += vec2(1.,-.36)*wind*smoothstep(1.,8.,p.y);
  }
#endif
  vec4 wp = vec4(p, 1.);
#ifdef USE_INSTANCING
  wp = instanceMatrix * wp; n = mat3(instanceMatrix) * n;
#endif
  wp = modelMatrix * wp; n = normalize(mat3(modelMatrix) * n);
#if (defined(PEOPLE) || defined(TINTED)) && defined(USE_INSTANCING)
  // moving things land on whole pixels, like sprites: otherwise their outlines crawl as they cross pixel boundaries
  vec3 org = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
  vec2 rc = vec2(dot(org, uCamR), dot(org, uCamU))*uPPU, sn = (floor(rc + 0.5) - rc)/uPPU;
  // Decals must stay coplanar with the road. Snapping up the camera axis
  // would alternately bury them and float them above the surface.
  if (a.x != 12.) wp.xyz += uCamR*sn.x + uCamU*sn.y;
#endif
  vW = wp.xyz; vN = n; vC = c; vA = a; vE = e;
  vec4 mv = viewMatrix * wp; vVZ = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const WFS = `
precision highp float;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oNormal;
uniform highp sampler2D uLights;
uniform vec2 uSnap; uniform float uTime; uniform vec3 uViewDir; uniform vec3 uFog; uniform float uFogDen;
uniform float uCompound; uniform float uDock; uniform float uFine; uniform vec3 uSky; uniform vec3 uKey; uniform vec4 uCut[5]; uniform float uP; uniform float uRW; uniform float uPad; uniform vec2 uPadC; uniform vec4 uBlack[4]; uniform vec4 uBounds;
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying vec4 vA; varying vec3 vE; varying vec3 vR; varying float vVZ;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float bayer4(vec2 p){ int x = int(mod(p.x,4.)), y = int(mod(p.y,4.)); int i = x + y*4;
  float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.); return (m[i]+0.5)/16.; }
float vn2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  return mix(mix(h21(i), h21(i+vec2(1.,0.)), f.x), mix(h21(i+vec2(0.,1.)), h21(i+vec2(1.,1.)), f.x), f.y); }
void main(){
#ifdef STATIC
  for (int i = 0; i < 5; i++) {
    vec4 cu = uCut[i]; if (cu.w < 0.5) continue;
    float d = length(gl_FragCoord.xy - cu.xy);
    bool cuttable = uDock>.5 || (uFine>.5 && vW.y>1.3) || (vA.x > 0.5 && vA.x < 1.5) || (vA.x > 3.5 && vA.x < 6.5);
    if (cuttable && d < cu.w && vVZ < cu.z - 1.2 && vW.y > 0.45) {
      float f = smoothstep(cu.w, cu.w*0.55, d);
      if (bayer4(gl_FragCoord.xy + uSnap) < f*0.92) discard;
    }
  }
#endif
  vec3 N = normalize(vN);
  vec3 alb = vC; float k = vA.x; vec3 emis = vE + vC*vA.y; float wet = 0.;
  float black = 0.;
  for (int i = 0; i < 4; i++) { vec4 b = uBlack[i]; if (b.w <= 0.) continue; float d = length(vW.xz - b.xy); black = max(black, b.w * smoothstep(b.z, b.z*0.8, d)); }
  if (k > 0.5 && k < 1.5) {
    if (abs(N.y) < 0.5) {
      vec2 f = abs(N.x) > 0.5 ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y);
      float st = mod(vA.w, 4.), sd = vA.z;   // 4 and up: the same facades with more people home
      vec2 cs = st < 0.5 ? vec2(1.5,1.7) : st < 1.5 ? vec2(1.0,2.4) : st < 2.5 ? vec2(3.0,1.5) : vec2(2.2,3.2);
      vec2 g = f / cs; vec2 cell = floor(g); vec2 fr = fract(g);
      float faceId = N.x*13.1 + N.z*7.7;
      float hh = h21(cell + vec2(sd*91.7 + faceId, sd*13.3));
      if (vW.y < 2.8) {
        float u = fract(f.x/4.); float inS = step(0.1,u)*step(u,0.9)*step(0.25,vW.y)*step(vW.y,2.45);
        float sh = h21(vec2(floor(f.x/4.), sd*17. + faceId));
        alb = mix(alb*0.75, vec3(0.025,0.03,0.045), inS);
        emis += inS * step(0.45, sh) * mix(vec3(1.0,0.7,0.4), vec3(0.45,0.85,1.0), step(0.82, sh)) * 0.9;
      } else {
        float inW = step(0.18,fr.x)*step(fr.x,0.82)*step(0.22,fr.y)*step(fr.y,0.78);
        if (st > 2.5) inW *= step(0.5, h21(cell*0.37 + sd));
        alb *= 1. - step(fr.y, 0.07)*0.35;
        alb = mix(alb, vec3(0.022,0.026,0.04), inW);
        float lit = step(hh, (vA.w > 3.5 ? 0.27 : 0.13) + 0.09*sin(sd*40.));
        float tint = h21(cell + 7.7 + sd);
        vec3 wc = tint < 0.55 ? vec3(1.0,0.7,0.4) : tint < 0.8 ? vec3(0.45,0.8,1.0) : tint < 0.92 ? vec3(1.0,0.4,0.7) : vec3(0.55,1.0,0.5);
        float flick = h21(cell + floor(uTime*3.)) > 0.992 ? 0.25 : 1.0;
        emis += inW * lit * wc * (0.4 + 0.5*hh) * flick;
      }
    } else { wet = 0.45; alb *= 0.85; }
    emis *= 1. - black*0.95;
  } else if (k > 1.5 && k < 2.5) {
    float lx = mod(vW.x, uP), lz = mod(vW.z, uP);
    bool hx = lz < uRW, vz2 = lx < uRW;
    alb = vec3(0.05,0.05,0.06) * (0.8 + 0.35*h21(floor(vW.xz*2.)));
    float mk = 0.; vec3 mc = vec3(0.7);
    if (hx && !vz2) {
      if (abs(lz - uRW*0.5) < 0.1 && fract(vW.x/4.) < 0.55) { mk = 1.; mc = vec3(0.9,0.55,0.12); }
      if (abs(lz - 0.6) < 0.08 || abs(lz - uRW + 0.6) < 0.08) mk = 0.6;
      if (((lx > uRW+0.4 && lx < uRW+2.6) || (lx > uP-2.6 && lx < uP-0.4)) && fract(lz/1.1) < 0.5 && lz > 1. && lz < uRW-1.) mk = 0.8;
    } else if (vz2 && !hx) {
      if (abs(lx - uRW*0.5) < 0.1 && fract(vW.z/4.) < 0.55) { mk = 1.; mc = vec3(0.9,0.55,0.12); }
      if (abs(lx - 0.6) < 0.08 || abs(lx - uRW + 0.6) < 0.08) mk = 0.6;
      if (((lz > uRW+0.4 && lz < uRW+2.6) || (lz > uP-2.6 && lz < uP-0.4)) && fract(lx/1.1) < 0.5 && lx > 1. && lx < uRW-1.) mk = 0.8;
    }
    alb = mix(alb, mc*0.55, mk*0.8);
    wet = 0.9;
  } else if (k > 2.5 && k < 3.5) {
    vec2 t = fract(vW.xz); float ln = max(step(t.x, 0.05), step(t.y, 0.05));
    alb *= (1. - ln*0.35) * (0.9 + 0.2*h21(floor(vW.xz)));
    wet = 0.55 * step(0.5, N.y);
  } else if (k > 3.5 && k < 4.5) {
    vec2 f = abs(N.x) > 0.5 ? vec2(vW.z, vW.y) : abs(N.z) > 0.5 ? vec2(vW.x, vW.y) : vW.xz;
    float on = 1.;
    if (vA.w > 0.5 && abs(N.y) < 0.5) {
      vec2 g = floor(f / 0.2); vec2 cc = mod(g, vec2(4.,6.));
      on = step(0.42, h21(g*0.731 + vA.z*31.)) * step(cc.x, 2.5) * step(cc.y, 4.5);
    }
    float fl = 0.88 + 0.12*sin(uTime*31. + vA.z*50.);
    if (h21(vec2(floor(uTime*7.), vA.z*99.)) > 0.975) fl *= 0.15;
    emis = vC * vA.y * fl * mix(0.1, 1.0, on) * (1. - black*0.97);
    alb = vC * 0.12;
  } else if (k > 4.5 && k < 5.5) {
    vec2 f = abs(N.x) > 0.5 ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y);
    float t = uTime*0.7 + vA.z*10.;
    float ph = floor(mod(t*0.25, 3.0));
    vec3 c1 = vA.z < 0.33 ? vec3(1.,0.25,0.5) : vA.z < 0.66 ? vec3(0.3,1.,0.85) : vec3(1.,0.6,0.15);
    vec3 c2 = vA.z < 0.33 ? vec3(0.35,0.5,1.) : vA.z < 0.66 ? vec3(1.,0.3,0.6) : vec3(0.5,1.,0.4);
    float st = step(0.5, fract(f.x*0.45 - t*0.9 + f.y*0.25));
    vec2 g = floor(f*3.5); float on = step(0.55, h21(g + floor(t*2.)));
    vec3 pat = ph < 0.5 ? mix(c1, c2, st)*(0.7 + 0.6*on) : ph < 1.5 ? c1*on*1.6 + c2*0.15 : mix(c2, c1, step(0.5, fract(f.y*0.6 + t)))*(0.6+0.7*on);
    emis = pat * 1.9 * step(abs(N.y), 0.5) * (1. - black*0.97);
    alb = vec3(0.04);
  } else if (k > 5.5 && k < 6.5) {
    alb = vec3(0.02,0.03,0.05); wet = 0.35 * step(0.5, N.y);
  } else if (k > 6.5 && k < 7.5) {
    float d = length(vW.xz - uPadC);
    float ring = step(abs(fract(d/1.6 - uTime*0.6*uPad) - 0.5), 0.07) * step(d, 4.6);
    float edge = step(4.6, max(abs(vW.x-uPadC.x), abs(vW.z-uPadC.y)));
    alb = vec3(0.08,0.09,0.1);
    emis = vec3(0.3,1.,0.85) * (ring + edge*0.6) * (0.25 + 1.8*uPad);
    wet = 0.5;
  } else if (k > 7.5 && k < 8.5) {
    emis = vC * vA.y * (1. - black*0.99);
    if (uDock>.5) alb *= .045;
  } else if (k > 8.5 && k < 9.5) {
    emis = vE;
    float n = vn2(vW.xz*0.35);
    alb = vec3(0.045,0.047,0.052) * (0.8 + 0.3*n) * (0.9 + 0.2*h21(floor(vW.xz*3.)));
    wet = mix(0.5, 1.0, smoothstep(0.5, 0.68, n));
    if (vA.w > -0.5) {
      float hw = vA.w < 1.5 ? 4. : vA.y, l, al;
      if (vA.w < 0.5) { l = vW.x - vA.z; al = vW.z; } else if (vA.w < 1.5) { l = vW.z - vA.z; al = vW.x; }
      else { float th = vA.w - 2.; vec2 d = vec2(cos(th), sin(th)); l = dot(vW.xz, vec2(-d.y, d.x)) - vA.z; al = dot(vW.xz, d); }
      float al2 = abs(l);
      if (hw > 0.5) {
        if (hw > 2.6 && al2 < 0.1 && fract(al/5.) < 0.45) { alb = vec3(0.62,0.46,0.12); emis += vec3(0.05,0.035,0.008); }
        if (hw > 5.5 && abs(al2 - hw*0.5) < 0.08 && fract(al/3.) < 0.4) { alb = vec3(0.4,0.41,0.43); emis += vec3(0.015); }
        if (al2 > hw - 0.75 && al2 < hw - 0.55 && h21(floor(vec2(al*4., 2.))) > 0.12) { alb = vec3(0.42,0.43,0.45); emis += vec3(0.022,0.024,0.026); }
        if (al2 > hw - 0.5) { alb = vec3(0.075,0.07,0.062) * (0.75 + 0.5*h21(floor(vW.xz*5.))); wet = 0.25; }
      }
    }
  } else if (k > 9.5 && k < 10.5) {
    float n = vn2(vW.xz*0.12)*0.6 + vn2(vW.xz*0.55)*0.4;
    vec3 grass = vec3(0.05,0.085,0.035), mud = vec3(0.07,0.055,0.04);
    if (uCompound>.5) { grass = vec3(.06,.16,.055); mud = vec3(.15,.115,.06); }
    alb = mix(grass, mud, smoothstep(0.45, 0.68, n));
    float sp = h21(floor(vW.xz*4.) + 1.7);
    if (sp > 0.82) alb = vec3(0.085,0.14,0.05);
    else if (sp < 0.22) alb *= 0.45;
    wet = 0.85 * smoothstep(0.72, 0.78, n);
    if (vA.z < .5 && vA.w > .5) {
      // Mown in stripes: 1 is a watered lawn, 2 the dry grass beside a runway.
      float cut = step(.5, fract((vA.w > 1.5 ? vW.z : vW.x + vW.z)/(vA.w > 1.5 ? 9. : 5.)));
      alb = vA.w > 1.5 ? mix(vec3(.125,.12,.05), vec3(.095,.11,.045), cut) : mix(vec3(.05,.15,.06), vec3(.07,.19,.07), cut);
      alb *= sp > .82 ? 1.35 : sp < .22 ? .72 : 1.;
      alb = mix(alb, mud*1.3, .5*smoothstep(.62,.8,n)); wet = 0.;
    }
    if (vA.z > .5) {
      // Worn earth and small pockets of rain in the low spots.
      float pits = vn2(vW.xz*1.35);
      float wear = 1. - smoothstep(.34,.97,abs(vA.w)+.44*(pits-.5)+.28*(sp-.5));
      float pool = smoothstep(.68,.77,pits)*wear;
      vec3 soil = mix(vec3(.26,.17,.098)*(.66+.57*sp),vec3(.04,.068,.084),pool);
      alb = mix(alb,soil,wear);
      wet = mix(wet,.26+.7*pool,wear);
    }
  } else if (k > 10.5 && k < 11.5) {
    vec2 f = abs(N.y) > 0.5 ? vW.xz : abs(N.x) > 0.5 ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y);
    vec2 g = vec2(f.x + f.y, f.x - f.y) * 2.2; vec2 fr = abs(fract(g) - 0.5);
    if (max(fr.x, fr.y) < 0.36 && vA.y < 0.5) discard;
    alb = vec3(0.3,0.31,0.33);
  } else if (k > 12.5) {
    float n = vn2(vW.xz*0.22 + vec2(uTime*0.12, uTime*0.07)), r = vn2(vW.xz*1.4 - vec2(uTime*0.35, uTime*0.2));
    alb = vec3(0.012,0.028,0.034) * (0.75 + 0.5*n) + vec3(0.025,0.05,0.055) * step(0.72, r);
    wet = 1.0; emis = vec3(0.);
  } else if (k > 11.5 && vR.y > 1.5) {
    // Road vehicle footprint. Four soft pools sit beneath the lift pods.
    vec2 q = abs(vA.zw * 2.);
    float edge = dot(q,q);
    if (edge > .96) discard;
    vec2 gap = (q - vec2(.65,.56))*vec2(4.,3.);
    alb = vec3(.006,.009,.016) + .045*smoothstep(.32,.96,edge);
    emis = vC * (.14*max(0.,1.-dot(gap,gap)));
    wet = .16;
  } else if (k > 11.5) {
    vec2 q = vA.zw * 2.; float ang = atan(q.y, q.x); float r = length(q); float sd = vR.z; float ty = vR.y;
    float e = 0.74 + 0.12*sin(ang*3. + sd*20.) + 0.08*sin(ang*7. + sd*41.) + (h21(vec2(floor(ang*5.), sd*13.)) - 0.5)*(ty > 0.5 ? 0.22 : 0.36);
    if (r > e) {
      if (ty < 0.5 && h21(floor(q*5.) + sd*7.) > 0.86 && r < 1.0) {} else discard;
    }
    float t = r / e;
    if (bayer4(gl_FragCoord.xy + uSnap) < smoothstep(0.62, 1.0, t)*0.9) discard;
    if (ty > 0.5) {
      alb = mix(vec3(0.008,0.007,0.008), vec3(0.05,0.04,0.032), smoothstep(0.25, 1.0, t));
      alb *= 0.75 + 0.5*h21(vec2(floor(ang*11. + sd), sd));
      wet = 0.;
    } else { alb = vC * (0.8 + 0.4*h21(floor(q*4.) + sd)); wet = 0.75; }
    emis = vec3(0.);
  }
#ifdef TINTED
  if (vR.x > 0.5) {
    vec3 cell = floor(vW*5.);
    float n1 = h21(cell.xz + cell.y*7.31);
    alb = n1 > 0.78 ? vec3(0.16,0.07,0.025) : n1 > 0.55 && N.y > 0.5 ? vec3(0.13,0.12,0.11) : n1 > 0.42 ? vC*0.25 + vec3(0.03) : vec3(0.028,0.025,0.024);
    if (abs(N.y) < 0.5 && fract(vW.y*3.1 + n1) < 0.12) alb = vec3(0.2,0.19,0.18);
    if (k > 5.5 && k < 6.5) { if (h21(floor(vW.xz*8.) + floor(vW.y*8.)*3.7) > 0.4) discard; alb = vec3(0.01); }
    float em = step(0.88, h21(cell.xz + cell.y*3.3 + floor(uTime*4. + n1*9.)*0.17)) * vR.y;
    emis = vec3(2.4,0.75,0.12) * em * (0.6 + 0.4*n1);
    wet = 0.;
  }
#endif
  // Glossy painted steel and a cold specular sky on the port's wet streets.
  float slick = (uDock + uCompound*.74)*wet*step(.85,N.y);
  if (uDock>.5 && k<.5 && abs(N.y)<.2 && vW.y>.22) {
    float seam = fract((abs(N.x)>.5 ? vW.z : vW.x)*2.5);
    alb *= .86+.14*smoothstep(.04,.45,seam);
  }
  vec3 sheen = vec3(0.);
  vec3 L = mix(vec3(0.016,0.013,0.028), uSky, N.y*0.5 + 0.5);
  L += uKey * max(dot(N, normalize(vec3(-0.4,0.8,-0.3))), 0.) * 0.55;
  // One texture row per world tile: count, then pairs of position/radius and colour.
  ivec2 grid = ivec2(ceil((uBounds.zw-uBounds.xy)/${LIGHT_TILE}.));
  ivec2 tile = clamp(ivec2(floor((vW.xz-uBounds.xy)/${LIGHT_TILE}.)),ivec2(0),grid-1);
  int row = tile.y*grid.x+tile.x;
  int count = int(texelFetch(uLights,ivec2(0,row),0).r);
  for (int i = 0; i < count; i++) {
    vec4 lp = texelFetch(uLights,ivec2(1+2*i,row),0);
    vec3 d = lp.xyz - vW; float dist = length(d);
    float at = clamp(1. - dist/lp.w, 0., 1.); at *= at;
    if (at <= 0.) continue;
    float nd = max(dot(N, d/max(dist,1e-3)), 0.)*0.82 + 0.18;
    vec4 lamp = texelFetch(uLights,ivec2(2+2*i,row),0);
    vec3 colour = lamp.rgb;
    if (lamp.w>0.) {
      float yaw=lamp.w-4.;
      float reach=dot(-d.xz,vec2(sin(yaw),cos(yaw)));
      float lateral=abs(dot(d.xz,vec2(cos(yaw),-sin(yaw))));
      float edge=.95+reach*.31;
      at*=smoothstep(0.,1.,reach)*(1.-smoothstep(edge*.52,edge,lateral))*
          (1.-smoothstep(1.,2.8,-d.y));
    }
    L += colour * at * nd * (uDock>.5 ? .68 : 1.);
    if (slick>.01) {
      // Broaden the reflected lights along the camera axis on rain-soaked surfaces.
      vec2 v = normalize(uViewDir.xz);
      float along = dot(d.xz,v);
      float crosswise = abs(d.x*v.y - d.z*v.x);
      float spread = .66 + abs(along)*.19;
      float spec = max(0.,1. - crosswise/spread);
      sheen += colour*at*spec*spec*(.08+.36*smoothstep(-1.,3.,along));
    }
  }
  if (slick>.01) {
    float ripple = vn2(vW.xz*vec2(2.5,4.)+uTime*.36);
    emis += slick*sheen*(.15+1.6*ripple*ripple)*(1.-black);
  }
  vec3 col = alb * L + emis;
#ifdef STATIC
  float ob = max(max(uBounds.x - vW.x, vW.x - uBounds.z), max(uBounds.y - vW.z, vW.z - uBounds.w));
  if (ob > -0.6) {
    float gl = dot(col, vec3(0.3, 0.5, 0.2));
    col = mix(col, vec3(gl*0.55, gl*0.6, gl*0.75), smoothstep(-0.6, 8., ob) * 0.88);
    if (k < 12.5 && vW.y < 0.5 && N.y > 0.5 && abs(ob + 0.3) < 0.14 && fract((vW.x + vW.z)*0.33) < 0.55) col += vec3(0.5, 0.12, 0.2);
  }
#endif
#ifdef PEOPLE
  float rim = pow(1. - max(dot(N, -uViewDir), 0.), 2.);
  // Diffuse fill preserves the coat colour away from lamps. Narrow grazing
  // highlights on a rotating facet used to flash white for a single frame.
  col += alb * vec3(.105,.12,.15) + vR * (.025 + .17*rim);
#endif
  // In an orthographic view, panning changes view depth even on a flat street.
  // Anchor the haze to the neighbourhood and let roofs rise above it.
  float hazeDepth = 8. + 2.5 * sin(vW.x*.055 + vW.z*.081);
  float fog = 1. - exp(-max(hazeDepth - vW.y*.5,0.)*uFogDen);
  float mist = exp(-max(vW.y, 0.)*0.35) * 0.3;
  if (uCompound>.5) {
    vec2 drift = vW.xz*vec2(.078,.158) + vec2(-.105,.036)*${REDUCED ? '0.' : 'uTime'};
    float wisp = smoothstep(.47,.89,vn2(drift)+.12*vn2(drift*2.7));
    col=mix(col,vec3(.075,.14,.145),wisp*mist*.4);
  }
  if (uDock>.5) {
    vec3 haze = mix(uFog,vec3(.078,.008,.148),.5+.5*sin(vW.x*.18+vW.z*.04));
    col = mix(col,haze,clamp(fog*.78 + mist*.22,0.,.78));
  } else col = mix(col, uFog, clamp(fog + mist*0.45, 0., 0.85));
  oColor = vec4(col, 1.);
  vec3 vn = normalize((viewMatrix * vec4(N, 0.)).xyz);
// The top alpha code is reserved for people. Fully wet pavement still reflects.
#ifdef PEOPLE
  wet = 1.;
#else
  wet = min(.96,wet);
#endif
#ifdef TINTED
  // Negative alpha is an objective mask in the half-float normal buffer.
  if (vR.z < 0.) wet = -1.;
#endif
  oNormal = vec4(vn*0.5 + 0.5, wet);
}`;

const FXP_VS = `attribute vec3 aCol; attribute float aSize; uniform float uPPU; varying vec3 vC;
void main(){ vC = aCol; vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; gl_PointSize = max(1., aSize*uPPU); }`;
const FXP_FS = `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; varying vec3 vC;
void main(){ vec2 q = gl_PointCoord - 0.5; if (dot(q,q) > 0.25) discard; oColor = vec4(vC, 1.); oNormal = vec4(0.); }`;
const FXL_VS = `attribute vec3 aCol; varying vec3 vC; void main(){ vC = aCol; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const FXL_FS = `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; varying vec3 vC;
void main(){ oColor = vec4(vC, 1.); oNormal = vec4(0.); }`;
export const RAIN_TILE = 80;
const WEATHER_VS = `attribute vec4 seed; uniform float uTime; uniform float uRain; uniform vec3 uRainTiles; varying float vA;
vec2 tile() {
  int cols = int(uRainTiles.z);
  return uRainTiles.xy + vec2(gl_InstanceID % cols, gl_InstanceID / cols);
}
vec2 weatherPoint(vec2 uv) {
  vec2 cell = tile();
  return (cell + fract(uv + cell.yx*vec2(.317,.569))) * ${RAIN_TILE}.;
}`;
export const RAIN_VS = WEATHER_VS + `
void main(){
  float sp = 34. * (0.85 + 0.3*seed.w);
  float y = mod(seed.y*46. - uTime*sp, 46.) - 2.;
  vec2 xz = weatherPoint(seed.xz) + y*vec2(.12,.05);
  vec3 p = vec3(xz.x,y,xz.y);
  if (gl_VertexID % 2 == 1) p += vec3(0.12, 1.25, 0.05);
  vA = step(seed.w, uRain);
  gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
}`;
export const SPL_VS = WEATHER_VS + `uniform float uPPU;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main(){
  float t = uTime*1.7 + seed.w*7.;
  float slot = floor(t); float life = fract(t);
  vec2 xz = weatherPoint(vec2(h(seed.xy + slot), h(seed.zx + slot*1.3)));
  vec3 p = vec3(xz.x,0.18,xz.y);
  vA = step(life, 0.16) * step(seed.y, uRain);
  gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
  gl_PointSize = max(1., uPPU*0.16);
}`;
const weatherFragment = (colour:string) => `precision highp float;
uniform highp sampler2D uWeatherDepth;
layout(location=0) out vec4 oColor; varying float vA;
void main(){
  if (vA<.5 || gl_FragCoord.z > texelFetch(uWeatherDepth,ivec2(gl_FragCoord.xy),0).r) discard;
  oColor = vec4(${colour},1.);
}`;
export const RAIN_FS = weatherFragment('vec3(.32,.4,.58)*.42');
export const SPL_FS = weatherFragment('vec3(.5,.6,.8)*.5');

export const QUAD_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
export const BRIGHT_FS = `uniform sampler2D tC; uniform float uTh;
vec3 bright(ivec2 p) {
  vec3 c = texelFetch(tC,p,0).rgb;
  return c * smoothstep(uTh,uTh+1.2,max(c.r,max(c.g,c.b)));
}
void main(){
  // Keep thin lamps in the bloom pass on both odd and even pixel offsets.
  ivec2 p = ivec2(gl_FragCoord.xy)*2;
  gl_FragColor = vec4(.25*(bright(p)+bright(p+ivec2(1,0))+bright(p+ivec2(0,1))+bright(p+ivec2(1))),1.);
}`;
export const BLUR_FS = `uniform sampler2D tI; uniform vec2 uDir; varying vec2 vUv;
void main(){ vec3 s = texture2D(tI, vUv).rgb*0.227;
  s += (texture2D(tI, vUv + uDir*1.385).rgb + texture2D(tI, vUv - uDir*1.385).rgb)*0.316;
  s += (texture2D(tI, vUv + uDir*3.231).rgb + texture2D(tI, vUv - uDir*3.231).rgb)*0.07;
  gl_FragColor = vec4(s, 1.); }`;
export const COPY_FS = `uniform sampler2D tI; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tI, vUv).rgb, 1.); }`;
export const COMP_FS = `
uniform sampler2D tC; uniform sampler2D tN; uniform sampler2D tD;
uniform vec2 uRes; uniform vec4 uFr; uniform float uNear; uniform float uFar; uniform mat4 uVI;
uniform vec2 uSnap; uniform float uTime; uniform float uOut; uniform float uRefl; uniform float uDith; uniform float uQ; uniform float uLevels; uniform float uHack; uniform float uExp;
${NETWORK_FS}
uniform float uCompound; uniform float uDock; uniform float uFine;
uniform vec3 uPal[48]; uniform int uPalN; uniform vec3 uFog; uniform vec3 uUpV;
varying vec2 vUv;
float lin(vec2 uv){ return uNear + texture2D(tD, uv).r*(uFar - uNear); }
float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  return mix(mix(hh(i), hh(i+vec2(1.,0.)), f.x), mix(hh(i+vec2(0.,1.)), hh(i+vec2(1.,1.)), f.x), f.y); }
float bayer4(vec2 p){ int x = int(mod(p.x,4.)), y = int(mod(p.y,4.)); int i = x + y*4;
  float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.); return (m[i]+0.5)/16.; }
void main(){
  vec2 px = 1./uRes; vec2 uv = vUv;
  float dRaw = texture2D(tD, uv).r;
  vec3 col = texture2D(tC, uv).rgb;
  vec4 nw = texture2D(tN, uv);
  vec3 n = normalize(nw.xyz*2. - 1.); float wet = nw.a; bool chr = wet > 0.98;
  bool bg = dRaw > 0.99999;
  float dc = uNear + dRaw*(uFar - uNear);
  if (bg) col = uFog;
  if (uHack<.99 && !bg && !chr && wet > 0.01 && uRefl > 0. && dot(n, uUpV) > 0.85) {
    vec3 P = vec3(mix(uFr.x, uFr.y, uv.x), mix(uFr.z, uFr.w, uv.y), -dc);
    vec3 W = (uVI * vec4(P, 1.)).xyz;
    float puddle = smoothstep(0.38, 0.62, vn(W.xz*0.22));
    float amt = wet * mix(0.35, 1.0, puddle) * uRefl;
    vec2 rip = vec2(vn(W.xz*2.5 + uTime*2.3), vn(W.zx*2.5 - uTime*2.1)) - 0.5;
    vec3 Rv = reflect(vec3(0.,0.,-1.), n);
    float t = 0.35; vec3 hit = vec3(0.); float found = 0.;
    for (int i = 0; i < 40; i++) {
      vec3 q = P + Rv*t;
      vec2 quv = vec2((q.x - uFr.x)/(uFr.y - uFr.x), (q.y - uFr.z)/(uFr.w - uFr.z));
      if (quv.x < 0. || quv.x > 1. || quv.y < 0. || quv.y > 1.) break;
      float sd = lin(quv); float rd = -q.z;
      if (rd > sd + 0.05 && rd < sd + 1.4 + t*0.08) {
        // Keep small reflected actors out of the animated ripple displacement.
        vec2 sampleUV = quv + rip*px*(1.0 + 2.5*puddle);
        bool actor = texture2D(tN,quv).a > .98;
        hit = actor ? texture2D(tC,quv).rgb*.42 : texture2D(tC,sampleUV).rgb;
        if (!actor && texture2D(tN,sampleUV).a > .98) hit = texture2D(tC,quv).rgb;
        float margin = (1.-quv.y)*(uFr.w-uFr.z);
        found = (1. - smoothstep(18., 44., t))*smoothstep(0.,4.,margin);
        break;
      }
      t += 0.25 + t*0.07;
    }
    col += hit * found * amt * mix(.8,1.06,uDock);
  }
  // At overview zoom one pixel of flat pavement can span more than
  // half a metre of view depth. Only outline discontinuities beyond it.
  float pixelHeight = (uFr.w-uFr.z) / uRes.y;
  float floorSlope = length(uUpV.xy) / max(.01,abs(uUpV.z));
  float threshold = max(.55, pixelHeight*floorSlope + .09);
  float de = 0., ne = 0., oc = 0.;
  if (!bg) {
    vec2 offs[4] = vec2[4](vec2(1.,0.), vec2(-1.,0.), vec2(0.,1.), vec2(0.,-1.));
    for (int i = 0; i < 4; i++) {
      vec2 o = uv + offs[i]*px;
      float dr = texture2D(tD, o).r;
      float dd = (dr > 0.99999 ? 1e4 : uNear + dr*(uFar - uNear)) - dc;
      if (dd > threshold) de += 1.;
      if (!chr && dd < -threshold && texture2D(tN, o).a > 0.98) oc += 1.;
      if (abs(dd) < threshold) {
        vec3 nn = normalize(texture2D(tN, o).xyz*2. - 1.);
        if (1. - dot(n, nn) > 0.2 && dot(n - nn, vec3(0.35,0.85,0.4)) > 0.05) ne += 1.;
      }
    }
  }
  float lum = max(col.r, max(col.g, col.b));
  if (uOut > 0.5) {
    if (oc > 0.) col = col*0.18 + vec3(0.003,0.,0.008);
    else if (de > 0. && lum < 1.4) col = col*(chr ? 0.6 : 0.32) + vec3(0.004,0.,0.012);
    else if (!chr && ne > 0.) col = col*1.45 + vec3(0.012,0.016,0.024);
  }
  if (uDock>.5 && !chr) {
    // Keep colored light in the shadows instead of lifting them to grey.
    col = max(vec3(0.),col - vec3(.0015,.002,.001));
    float low = min(col.x,min(col.y,col.z));
    col -= low*vec3(.28,.29,.02);
    col *= vec3(1.04,.95,1.06);
  }
  col *= uExp;
  float m = max(col.r, max(col.g, col.b));
  col = col / (1. + m*0.5) * 1.3;
  col = pow(clamp(col, 0., 1.), vec3(1./2.2));
  float edgeAny = clamp(de + ne, 0., 1.);

  // the dither pattern is pinned to the world: pinned to the screen, it shimmers through everything when the camera moves
  float b = chr ? 0. : bayer4(gl_FragCoord.xy + uSnap) - 0.5;
  vec3 qc = col;
  if (uQ > 1.5) {
    qc = floor(clamp(col, 0., 1.)*uLevels + 0.5 + b*uDith) / uLevels;
  } else if (uQ>.5 && (chr || uDock>.5 || uCompound>.5 || uFine>.5)) {
    qc = floor(col*31.+.5+b*uDith)/31.;
  } else if (uQ > 0.5) {
    vec3 c2 = col + b*uDith*0.1;
    float best = 1e9; vec3 bc = c2;
    for (int i = 0; i < 48; i++) {
      if (i >= uPalN) break;
      vec3 d = c2 - uPal[i]; float dd = dot(d*d, vec3(0.32,0.48,0.2));
      if (dd < best) { best = dd; bc = uPal[i]; }
    }
    qc = bc;
  }
  if (uHack>.001) {
    vec3 view = vec3(mix(uFr.x,uFr.y,uv.x),mix(uFr.z,uFr.w,uv.y),-dc);
    vec3 world = (uVI*vec4(view,1.)).xyz;
    vec3 normal = mat3(uVI)*n;
    vec3 data = bg ? vec3(.0,.015,.013) : network(world,normal,edgeAny,min(lum,1.),chr,pixelHeight);
    if (wet<0.) data = vec3(.54,.034,.15) + vec3(.46,.29,.45)*(edgeAny+.25*normal.y);
    float scan = smoothstep(0.,.52,uHack*1.52-(1.-uv.y));
    qc = mix(qc,data,scan) + vec3(.10,.52,.39)*scan*(1.-scan);
  }
  gl_FragColor = vec4(qc, 1.);
}`;
export const FINAL_FS = `
uniform sampler2D tP; uniform sampler2D tB1; uniform sampler2D tB2;
uniform vec2 uLow; uniform float uS; uniform vec2 uOff; uniform float uM; uniform vec2 uScreen;
uniform float uOpacity; uniform float uBloom; uniform float uCrt; uniform float uFlash; uniform float uHack;
void main(){
  vec2 lp = gl_FragCoord.xy / uS + vec2(uM) + uOff;
  vec2 uv = (floor(lp) + 0.5) / uLow;
  vec3 c = texture2D(tP, uv).rgb;
  vec2 buv = lp / uLow;
  vec3 b = texture2D(tB1, buv).rgb*0.55 + texture2D(tB2, buv).rgb*0.95;
  c += b * uBloom * (1. - uHack);
  if (uHack>.001) {
    vec2 d = 1./uLow;
    vec3 bleed = texture2D(tP,buv+d*vec2(1.,0.)).rgb + texture2D(tP,buv-d*vec2(1.,0.)).rgb
               + texture2D(tP,buv+d*vec2(0.,1.)).rgb + texture2D(tP,buv-d*vec2(0.,1.)).rgb;
    c += bleed * .065 * uHack * uBloom;
    c *= 1.-.085*uHack*step(.56,fract(gl_FragCoord.y*.3333));
  }
  if (uCrt > 0.) {
    float fy = fract(lp.y);
    c *= 1. - uCrt*0.2*smoothstep(0.6, 1.0, fy);
    vec2 q = gl_FragCoord.xy/uScreen - 0.5;
    c *= 1. - uCrt*dot(q, q)*0.85;
  }
  c += uFlash * vec3(1., 0.92, 0.85);
  gl_FragColor = vec4(c, uOpacity);
}`;

/* ================================================================ renderer */
export const glCanvas = $('#gl'), ov = $('#ov'), ctx = ov.getContext('2d');
export let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false, powerPreference: 'high-performance' }); }
catch (e) { fatal('This browser could not start WebGL. Turn on hardware acceleration and reload.'); throw e; }
if (!renderer.capabilities.isWebGL2) { const msg = 'This prototype needs WebGL 2. Try a current Chrome, Edge, Firefox or Safari.'; fatal(msg); throw new Error(msg); }
renderer.autoClear = false;

export const U = {
  uCompound: { value: 0 }, uDock: { value: 0 }, uFine: { value: 0 }, uWireTime: { value: 0 },
  uTime: { value: 0 }, uViewDir: { value: new THREE.Vector3() },
  uFog: { value: new THREE.Vector3(0.032, 0.028, 0.065) }, uFogDen: { value: 0.022 },
  uLights: { value: null as THREE.DataTexture | null },
  uCut: { value: Array.from({ length: 5 }, () => new THREE.Vector4()) },
  uBlack: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  uP: { value: 36 }, uRW: { value: 10 }, uPad: { value: 0 }, uPadC: { value: new THREE.Vector2() }, uBounds: { value: new THREE.Vector4() },
  uPPU: { value: 10 }, uCamR: { value: new THREE.Vector3(1, 0, 0) }, uCamU: { value: new THREE.Vector3(0, 1, 0) }, uSnap: { value: new THREE.Vector2() },
  uRainTiles: { value: new THREE.Vector3() }, uRain: { value: 1 }, uWeatherDepth: { value: null as THREE.DepthTexture | null },
  uSky: { value: new THREE.Vector3(0.045, 0.055, 0.1) }, uKey: { value: new THREE.Vector3(0.09, 0.11, 0.19) },
};
const wMat = (defines) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: WVS, fragmentShader: WFS, defines: defines || {} });
export const MAT = { stat: wMat({ STATIC: 1 }), dyn: wMat({}), people: wMat({ PEOPLE: 1 }), tinted: wMat({ TINTED: 1 }) };
export const fxPMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: FXP_VS, fragmentShader: FXP_FS, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
export const fxLMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: FXL_VS, fragmentShader: FXL_FS, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });

