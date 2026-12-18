import * as THREE from 'three';
import { $, U, ctx, glCanvas, renderer } from './core';
import { groundY } from './layout';
import { CAMD, DPR, M_COMP, PITCH, PPU, S, camYaw, mkRT, mkSceneRT, pass, qm, vecCam } from './engine';
import { weatherScene, scene } from './models';
import { agents, time, selected, hackOn } from './setup';
import { uploadLights } from './present';
import { SIDEWAYS } from './terminal/term';

/* ================================================================ live agent views
   Each tile in the squad panel is a hole in the HUD, and the agent's view is drawn straight onto the game canvas behind it.
   Only one agent's camera renders per frame: the views share the cost of about one extra scene and each keeps its last picture. */
const VIEW_M = 3.5;   // metres of world from the top of a view to the bottom
const M_VIEW = qm(`uniform sampler2D tI; uniform float uTime; uniform float uDead; uniform float uHit; varying vec2 vUv;
float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)))*43758.5453); }
void main(){
  vec3 c = texture2D(tI, vUv).rgb*1.4;
  c *= 0.84 + 0.16*step(0.5, fract(gl_FragCoord.y/4.));
  c = mix(c, vec3(0.34, 0.46, 0.42)*rnd(floor(gl_FragCoord.xy/3.) + floor(uTime*14.)), uDead);
  c += vec3(0.9, 0.08, 0.2)*uHit;
  gl_FragColor = vec4(c, 1.);
}`, { tI: { value: null }, uTime: { value: 0 }, uDead: { value: 0 }, uHit: { value: 0 } });
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
const off = new THREE.Vector3(), pos = new THREE.Vector3();
let focused = null;
let mrt = null, pix = [], tw = 0, th = 0, rects: any[] = [], frameN = 0, turn = 0, every = 1, lastT = 0, avg = 16, squad = null;

function measure() {
  const rows = $('#squad').children;
  rects = agents.map((a, i) => {
    const v = a === focused && rows[i] && rows[i].querySelector('.view'), r = v && v.getBoundingClientRect();
    if (!r || r.width <= 0) return null;
    return SIDEWAYS.matches ? { left: r.top, top: innerWidth - r.right, width: r.height, height: r.width } : { left: r.left, top: r.top, width: r.width, height: r.height };
  });
}
function ensure(w: number, h: number) {
  if (w === tw && h === th) return;
  if (mrt) { mrt.dispose(); pix.forEach((p) => p.dispose()); }
  tw = w; th = h; mrt = mkSceneRT(w, h); pix = [0, 1, 2, 3].map(() => mkRT(w, h, THREE.NearestFilter));
}
function renderView(a, i: number) {
  const ppu = th / VIEW_M, c = a.inCar || a, y = (a.inCar ? 0 : a.elev || groundY(a.x, a.z)) + 1, r = U.uCamR.value, u = U.uCamU.value;
  off.set(Math.sin(camYaw) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(camYaw) * Math.cos(PITCH)).multiplyScalar(CAMD);
  pos.set(c.x + off.x, y + off.y, c.z + off.z);
  const tr = pos.dot(r), tu = pos.dot(u), sr = Math.round(tr * ppu), su = Math.round(tu * ppu);
  cam.quaternion.copy(vecCam.quaternion);
  cam.position.copy(pos).addScaledVector(r, sr / ppu - tr).addScaledVector(u, su / ppu - tu);
  cam.left = -tw / 2 / ppu; cam.right = tw / 2 / ppu; cam.bottom = -th / 2 / ppu; cam.top = th / 2 / ppu;
  cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  // the frame's next renderFrame sets all of these again, apart from uPPU
  U.uPPU.value = ppu; U.uSnap.value.set(((sr % 4) + 4) % 4, ((su % 4) + 4) % 4);
  U.uCut.value[0].set(tw / 2, th / 2, CAMD, 4.2 * ppu * 0.55 + 10);
  for (let n = 1; n < U.uCut.value.length; n++) U.uCut.value[n].set(0, 0, 0, 0);
  uploadLights();
  renderer.setRenderTarget(mrt); renderer.setClearColor(0x000000, 0); renderer.clear(true, true, false);
  renderer.render(scene, cam);
  const cu = M_COMP.uniforms;
  cu.tC.value = mrt.texture[0]; cu.tN.value = mrt.texture[1]; cu.tD.value = mrt.depthTexture;
  cu.uRes.value.set(tw, th); cu.uFr.value.set(cam.left, cam.right, cam.bottom, cam.top);
  cu.uVI.value.copy(cam.matrixWorld); cu.uUpV.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse); cu.uSnap.value.copy(U.uSnap.value);
  pass(M_COMP, pix[i]);
  if (U.uRain.value > 0.001) { renderer.setRenderTarget(pix[i]); renderer.render(weatherScene(cam, mrt.depthTexture), cam); }
  U.uPPU.value = PPU;
}
/* Called after the world's final pass. A slow machine renders a view every second or third frame. */
export function renderAgentViews() {
  const now = performance.now(); avg += (Math.min(100, now - lastT) - avg) * 0.05; lastT = now;
  every = avg > 28 ? 3 : avg > 20 ? 2 : 1;
  const current = !hackOn && selected.size === 1 ? [...selected][0] : null;
  if (!current) { rects = []; focused = null; return; }
  if (frameN++ % 20 === 0 || focused !== current) { if (focused !== current) squad = null; focused = current; measure(); }
  const first = rects.find(Boolean); if (!first) return;
  // one texel finer than the world where it can be, so a figure in a small view still reads
  const px = Math.max(1, S - 1);
  ensure(Math.max(8, Math.ceil(first.width * DPR / px)), Math.max(8, Math.ceil(first.height * DPR / px)));
  if (squad !== agents) { squad = agents; agents.forEach((a, i) => { if (rects[i]) renderView(a, i); }); }   // a new mission starts with every view filled
  else if (frameN % every === 0) {
    for (let k = 0; k < agents.length; k++) { turn = (turn + 1) % agents.length; if (!agents[turn].dead && rects[turn]) { renderView(agents[turn], turn); break; } }
  }
  const vu = M_VIEW.uniforms; vu.uTime.value = time;
  agents.forEach((a, i) => {
    const r = rects[i]; if (!r) return;
    vu.tI.value = pix[i].texture; vu.uDead.value = a.dead ? 1 : 0; vu.uHit.value = !a.dead && time - a.lastHit < 0.25 ? 0.5 : 0;
    renderer.setRenderTarget(null); renderer.setViewport(r.left, glCanvas.clientHeight - r.top - r.height, r.width, r.height);
    pass(M_VIEW, null);
  });
  renderer.setViewport(0, 0, glCanvas.clientWidth, glCanvas.clientHeight);
}
/* The 2D overlay lies over the canvas, so anything it drew under a tile has to go. */
export function clearViewHoles() {
  for (const r of rects) if (r) ctx.clearRect(r.left * DPR, r.top * DPR, r.width * DPR, r.height * DPR);
}
