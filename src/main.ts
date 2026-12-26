import { updateStrikes, callStrike, strikeAim } from './support';
import '@fontsource/vt323/latin-400.css';
// Load order matters: levels and mission scripts register themselves as they evaluate.
import './core';
import './world_head';
import { WATER_Y, anchor, cable, heightAt, pipeRun, powerLine, setKitStrict, solid, solidAt } from './city_fns';
import './world_build';
import './layout';
import './levels';
import './levels2';
import './sites';
import './meridian';
import './models';
import './world_load';
import './engine';
import './campaign';
import './setup';
import './sim';
import './chaos';
import './missions';
import './operations';
import './endgame';
import { advanceArrival } from './arrival';
import { missionMenu } from './missionmenu';
import { $, CFG, Geo, R, REDUCED, U, angDiff, clamp, glCanvas, lerp, renderer, rng, rngState, seed, setRngState } from './core';
import { G, GW, WORLD, barrels, opq, walk } from './world_head';
import { FEATURES, FILLERS, LEVEL, LEVELS, PEDS, RN, ZONES, defineLevel, groundY } from './layout';
import { briefBitmap } from './maps';
import { PMAX, weatherScene, scene } from './models';
import { HK, SCAN, WX, loadWorld, vecScene } from './world_load';
import { AU, SFX_SET, SONGS, bedNow, VIEW, DPR, MG, M_BLUR, M_BR, M_COMP, M_COPY, M_FIN, OFF, PPU, S, SH, SW, advanceZoom, audioInit, camT, findPath, camYaw, camYawTo, computeCams, drawGrids, type PixelGrid, pass, playMusic, playSet, resize, setCamYaw, setCamYawTo, setShake, setSound, sfx, shake, snapCam, toScreen, vecCam } from './engine';
import { MISSIONS, practice, SAVE, WEAPONS, fileInfo, openFile, setSAVE } from './campaign';
import { MS, rockets, advanceWireView, agents, beams, cars, driveTo, flyers, hackJob, hackOn, hackT, heat, missionT, mkCarAt, people, pickups, selected, setBeams, setObj, setTime, setTimeScale, startMission, state, stats, target, time, timeScale, turrets, train, militia, restartMission, setHeatPeak } from './setup';
import { alertNpc, resupplyTick, jackBlocked, sayLog, separatePeople, damageCar, dispatchPolice, explode, hackables, orderJack, spookVarga, startHack, updateAmbient, updateCar, updateDirector, updateParticles, updatePerson, updateRockets, updateTurret } from './sim';
import { drawScanner, fires, scanClick, updateBarrels, updateFires } from './chaos';
import { endMission, fmt, setFastEnd, setupAttract, updateMission } from './flow';
import { aimAt, aimLock, cmdAttack, cmdMove, isJack, selAlive, setAimLock, setHack, setSlot, toggleCar, towerUnder } from './commands';
import { edgeScroll, holdFire, hover, keys, mouse, selectAll, setHover, zoomPivot } from './input';
import { hudTick, targetPos } from './hud';
import { combatApi, setCombatStep } from './combatsim';
import { botApi, setBotHooks } from './missionbot';
import { playCampaign } from './campaignbot';
import { deploy, openPage, planDef, researchArt, showTerminal, skipBoot, term, termShown, termUI } from './pages';
import { drawOverlay, hackList, setHackList, uploadCars, uploadCut, uploadFX, uploadLights, uploadPeople, uploadVec } from './present';
import { noiseTick, paused, setPause, tipTick } from './tactical';
import { tutorialTick } from './tutorial';

import { followLink, pickWire } from './wirepanel';
import { inspectHack, intercept } from './wetwire';

/* ================================================================ frame */
function step(dt) {
  setTime(time + (dt));
  for (const p of people) updatePerson(p, dt);
  separatePeople(dt);
  for (const c of cars) updateCar(c, dt);
  for (const t of turrets) updateTurret(t, dt);
  updateRockets(dt); updateParticles(dt); updateAmbient(dt); updateDirector(dt); updateFires(dt); updateBarrels(dt); updateStrikes(dt);
  resupplyTick();
  if (state === 'play') updateMission(dt);
  if (people.length > PMAX - 20) { const i = people.findIndex((p) => p.dead && p.kind !== 'agent' && p !== target); if (i >= 0) people.splice(i, 1); }
}
function renderFrame() {
  computeCams(MS?.def?.id === 'courier' ? hackT : 0);
  const docks = LEVEL?.style === 'docks';
  const compound = LEVEL?.kind === 'compound';
  U.uCompound.value = compound ? 1 : 0;
  U.uDock.value = docks ? 1 : 0;
  U.uWireTime.value = REDUCED ? 0 : time;
  U.uTime.value = time; U.uRain.value = CFG.rain * WX.rain * (1 - hackT);
  uploadLights(); uploadPeople(); uploadCars(); uploadFX();
  drawGrids(renderGrid);
  HK.value = hackT;
  if (hackT > 0.01) { uploadVec(); renderer.clearDepth(); renderer.render(vecScene, vecCam); }
  drawOverlay();
}
function renderGrid(RT: PixelGrid, opacity: number) {
  const {width: LW, height: LH} = RT.pix;
  const docks = U.uDock.value, compound = U.uCompound.value;
  uploadCut(LW, LH, U.uPPU.value);
  renderer.setRenderTarget(RT.scene); renderer.setClearColor(0x000000, 0); renderer.clear(true, true, false);
  renderer.render(scene, snapCam);
  M_BR.uniforms.tC.value = RT.scene.texture[0]; M_BR.uniforms.uTh.value = docks ? .88 : 1.0; pass(M_BR, RT.b1);
  M_BLUR.uniforms.tI.value = RT.b1.texture; M_BLUR.uniforms.uDir.value.set(1 / RT.b1.width, 0); pass(M_BLUR, RT.b2);
  M_BLUR.uniforms.tI.value = RT.b2.texture; M_BLUR.uniforms.uDir.value.set(0, 1 / RT.b1.height); pass(M_BLUR, RT.b1);
  M_COPY.uniforms.tI.value = RT.b1.texture; pass(M_COPY, RT.b3);
  M_BLUR.uniforms.tI.value = RT.b3.texture; M_BLUR.uniforms.uDir.value.set(1 / RT.b3.width, 0); pass(M_BLUR, RT.b4);
  M_BLUR.uniforms.tI.value = RT.b4.texture; M_BLUR.uniforms.uDir.value.set(0, 1 / RT.b3.height); pass(M_BLUR, RT.b3);
  const cu = M_COMP.uniforms;
  cu.tC.value = RT.scene.texture[0]; cu.tN.value = RT.scene.texture[1]; cu.tD.value = RT.scene.depthTexture;
  cu.uRes.value.set(LW, LH); cu.uFr.value.set(snapCam.left, snapCam.right, snapCam.bottom, snapCam.top);
  cu.uNear.value = snapCam.near; cu.uFar.value = snapCam.far; cu.uVI.value.copy(snapCam.matrixWorld);
  cu.uUpV.value.set(0, 1, 0).transformDirection(snapCam.matrixWorldInverse);
  cu.uSnap.value.copy(U.uSnap.value);
  cu.uOut.value = CFG.outlines ? 1 : 0; cu.uRefl.value = CFG.refl * WX.wet; cu.uDith.value = CFG.dither * (compound ? .32 : docks ? .62 : 1); cu.uQ.value = CFG.quant; cu.uLevels.value = CFG.levels;
  cu.uHack.value = hackT; cu.uExp.value = CFG.exposure * (docks ? 1.08 : 1);
  pass(M_COMP, RT.pix);
  if (U.uRain.value > 0.001) { renderer.setRenderTarget(RT.pix); renderer.render(weatherScene(snapCam, RT.scene.depthTexture), snapCam); }
  const fu = M_FIN.uniforms;
  fu.tP.value = RT.pix.texture; fu.tB1.value = RT.b1.texture; fu.tB2.value = RT.b3.texture;
  fu.uLow.value.set(LW, LH); fu.uS.value = RT.scale; fu.uOpacity.value = opacity; fu.uOff.value.copy(OFF); fu.uM.value = MG; fu.uScreen.value.set(SW, SH);
  fu.uBloom.value = CFG.bloom * (docks ? .56 : 1); fu.uCrt.value = REDUCED ? CFG.crt * 0.5 : CFG.crt; fu.uFlash.value = 0; fu.uHack.value = hackT;
  renderer.setRenderTarget(null); pass(M_FIN, null);
}
let last = performance.now(), fpsAcc = 0, fpsN = 0, hudAcc = 0, prevFrame = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.25, (now - last) / 1000);
  const rdt = Math.min(0.05, real); last = now;
  fpsAcc += (now - (prevFrame || now)) / 1000; prevFrame = now; fpsN++; if (fpsAcc > 0.5) { $('#fps').textContent = Math.round(fpsN / fpsAcc) + ' FPS'; fpsAcc = 0; fpsN = 0; }
  // The modal freezes the viewport and commands as well as simulation.
  if (missionMenu.open) { setTimeScale(0); return; }
  if (MS?.arrival) {
    advanceArrival(real);
    renderFrame();
    return;
  }
  // Move the settled network view without changing its return position.
  const focus = hackOn && hackT === 1 ? MS?.wirePan?.view : undefined;
  advanceZoom(rdt, MS?.def?.id === 'courier' ? hackT : 0, zoomPivot, focus);
  advanceWireView(rdt);
  setTimeScale(paused && state === 'play' ? 0 : performance.now() - (MS?.killT ?? -9e9) < 900 && !REDUCED ? 0.3 : hackOn ? 0.8 : 1);
  const dt = rdt * timeScale;
  if (dt > 0) setBeams([]);
  const playing = state === 'play' || state === 'won' || state === 'lost';
  if (playing) {
    if (dt > 0) { step(dt); noiseTick(dt); }
    tipTick(rdt);
    const sp = 26 * rdt * (10 / VIEW);
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    if (keys.has('w') || keys.has('arrowup')) { camT.x += fx * sp; camT.z += fz * sp; }
    if (keys.has('s') || keys.has('arrowdown')) { camT.x -= fx * sp; camT.z -= fz * sp; }
    if (keys.has('a') || keys.has('arrowleft')) { camT.x -= rx * sp; camT.z -= rz * sp; }
    if (keys.has('d') || keys.has('arrowright')) { camT.x += rx * sp; camT.z += rz * sp; }
    const [ex, ey] = edgeScroll(); camT.x += (rx * ex + fx * ey) * sp; camT.z += (rz * ex + fz * ey) * sp;
    followLink();
    setCamYaw(camYaw + (angDiff(camYaw, camYawTo) * Math.min(1, rdt * 9)));
    if (Math.abs(angDiff(camYaw, camYawTo)) < 0.002) setCamYaw(camYawTo);
  }
  if (LEVEL) { const b = LEVEL.bounds; camT.x = clamp(camT.x, b[0] - 6, b[2] + 6); camT.z = clamp(camT.z, b[1] - 6, b[3] + 6); }
  setShake(Math.max(0, shake - rdt * 2.5));
  if (!holdFire) setAimLock(null);
  if (holdFire && state === 'play' && !hackOn) {
    const g = aimAt(mouse[0], mouse[1]);
    for (const a of selAlive()) { if (a.inCar || a.link || a.jackTo || isJack(a)) continue; a.fpoint = g; a.fpointT = time + 0.12; a.ftarget = null; }
  }
  if (hackOn && playing) {
    setHackList(hackables());
    setHover(pickWire(mouse[0], mouse[1], hackList));
  } else if (!hackOn) setHover(null);
  // the terminal covers the whole window, so it draws instead of the city
  if (termShown()) term.tick(now); else renderFrame();
  hudAcc += rdt; if (hudAcc > 0.12 && playing) { hudAcc = 0; hudTick(); }
  if (state === 'play') { drawScanner(); tutorialTick(); }
}

/* ================================================================ boot */
$('#scanW').addEventListener('pointerdown', scanClick);
// Mobile browser chrome can change the canvas after the orientation event.
function fitViewport() {
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  if (scale === DPR && SW === Math.floor(glCanvas.clientWidth * scale) &&
      SH === Math.floor(glCanvas.clientHeight * scale)) return;
  resize();
  if (missionMenu.open) renderFrame();
}
new ResizeObserver(fitViewport).observe(glCanvas);
window.addEventListener('resize', fitViewport);
setupAttract();
resize();
requestAnimationFrame(frame);
setCombatStep(step);
setBotHooks(step, renderFrame);
window.__wetwire = { pixelScale: () => S, pixelsPerMetre: () => PPU, combat: combatApi, bot: { ...botApi, campaign: playCampaign }, targetPos, AU, SONGS, SFX_SET, bedNow, playMusic, playSet, setSound, term, termUI, researchArt, showTerminal, openPage, deploy, openFile, fileInfo, endIntro: skipBoot,
  get GW() { return GW; }, get walk() { return walk; }, get opq() { return opq; }, defineLevel, briefBitmap, findPath, SCAN, rng, ZONES, FILLERS, FEATURES, get G() { return G; },
  seed, rngState, setRngState, R, setFastEnd, setPause, Geo, renderFrame, hudTick, drawScanner, sayLog, get stats() { return stats; }, get turrets() { return turrets; }, get rockets() { return rockets; },
  step, startMission, endMission, alertNpc, jackBlocked, setObj, mkCarAt, toggleCar, setHack, inspectHack, intercept, cmdMove, cmdAttack, setSlot, orderJack, startHack, hackables, explode, toScreen, resize, CFG, camT, MISSIONS, WEAPONS,
  get SAVE() { return SAVE; }, set SAVE(v) { setSAVE(v); }, get MS() { return MS; }, get WORLD() { return WORLD; }, get time() { return time; }, get missionT() { return missionT; }, get state() { return state; },
  get agents() { return agents; }, get people() { return people; }, get cars() { return cars; }, get pickups() { return pickups; }, get target() { return target; }, get heat() { return heat; }, get hackJob() { return hackJob; },
  WATER_Y, anchor, cable, heightAt, pipeRun, powerLine, setKitStrict, solid, solidAt,
  get RN() { return RN; }, callStrike, setHeatPeak, militia, restartMission, get strikeAim() { return strikeAim; }, get PEDS() { return PEDS; }, get LEVEL() { return LEVEL; }, LEVELS, groundY, aimAt, towerUnder, get fires() { return fires; }, get barrels() { return barrels; }, loadWorld, dispatchPolice, spookVarga, driveTo, damageCar, get flyers() { return flyers; }, get train() { return train; }, get camYawV() { return camYaw; }, get selected() { return selected; }, set camYaw(v) { setCamYaw(setCamYawTo(v)); }, selectAll, get planDef() { return planDef; },
};

if (practice) {
  skipBoot();
  const def = MISSIONS.find(m => m.id === practice);
  if (practice !== 'compound' && practice !== 'courier') setSAVE(botApi.squadFor(practice).save);
  startMission(def, true);
}
