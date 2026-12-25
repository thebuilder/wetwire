import { callStrike, setStrikeAim, strikeAim } from './support';
import { $, CFG, clamp, glCanvas, portraitPhone } from './core';
import { AU, DPR, PITCH, PPU, S, SH, SW, camT, camYaw, camYawTo, groundAt, manualView, pinchView, setCamYawTo, setSound, setZoomStop, sfx, toScreen } from './engine';
import { endArrival } from './arrival';
import { MS, agents, fireMode, hackOn, lastKey, lastKeyT, selected, setFireMode, setLastKey, setLastKeyT, setSelected, state } from './setup';
import { hackables } from './sim';
import { executeWire, pickWire, selectWire } from './wirepanel';
import { cmdAttack, cmdMedikit, cmdMove, cmdReload, fieldTeam, cmdPickup, undoOrder, pickAgent, pickEntity, pickPickup, selAlive, setHack, setSlot, tapTarget, toggleDiscipline, toggleCar, vehicleAction, towerUnder } from './commands';
import { hudSquad, toggleLab } from './hud';
import { missionMenu, openMenu } from './missionmenu';
import { paused, setPause } from './tactical';

/* ================================================================ input */
export let ptr = null, hover = null, mouse = [0, 0], keys = new Set<any>(), holdFire = false, lastClick = { t: 0, x: 0, y: 0 };
export function setHover(v: typeof hover) { return hover = v; }
export function setHoldFire(v: typeof holdFire) { return holdFire = v; }
export let fieldPointer = false;
const isTouch = (e) => e.pointerType === 'touch';
/* The cursor at a screen edge scrolls, as in Syndicate. It's tracked over the whole window, as `mouse` stops at the panels, and let go when it leaves. */
let cursor: [number, number] | null = null;
const trackCursor = (e: PointerEvent) => { cursor = e.pointerType === 'mouse' && !e.buttons ? [e.clientX, e.clientY] : null; };
for (const t of ['pointermove', 'pointerdown', 'pointerup'] as const) window.addEventListener(t, trackCursor, true);
document.documentElement.addEventListener('mouseleave', () => { cursor = null; });
export function edgeScroll(): [number, number] {
  if (!cursor || ptr) return [0, 0];
  const [x, y] = cursor, M = 6;
  return [x < M ? -1 : x >= innerWidth - M ? 1 : 0, y < M ? 1 : y >= innerHeight - M ? -1 : 0];
}
type Finger = { id: number; x: number; y: number };
function startPinch(a: Finger, b: Finger) {
  const span = Math.max(1, Math.hypot(a.x-b.x, a.y-b.y));
  const cx = (a.x+b.x-SW)/2, cy = (a.y+b.y-SH)/2;
  const origin = camT.clone(), scale = S * PPU, startView = manualView;
  pinchView(startView);
  zoomPivot = null;
  lastClick.t = 0;
  return { a, b, move(id: number, x: number, y: number) {
    const finger = id === a.id ? a : id === b.id ? b : null;
    if (!finger) return;
    finger.x = x; finger.y = y;
    const view = pinchView(startView * Math.hypot(a.x-b.x, a.y-b.y) / span);
    // Keep the ground under the initial midpoint beneath the moving midpoint,
    // including when the zoom limit has been reached and only pan remains.
    const ratio = startView / view;
    const dx = (cx - (a.x+b.x-SW)/2 * ratio) / scale;
    const dy = (cy - (a.y+b.y-SH)/2 * ratio) / (scale * Math.sin(PITCH));
    const cos = Math.cos(camYaw), sin = Math.sin(camYaw);
    camT.x = origin.x + cos*dx + sin*dy;
    camT.z = origin.z + cos*dy - sin*dx;
  }};
}
let pinch: ReturnType<typeof startPinch> | null = null;
glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
function pointerDown(e: PointerEvent) {
  if (MS?.arrival) { e.preventDefault(); endArrival(); return; }
  if (state !== 'play' && state !== 'won' && state !== 'lost') return;
  // A new primary touch starts with no other fingers down. A Wetwire pin may
  // have kept the last release before canvas capture took effect.
  if (isTouch(e) && e.isPrimary && (ptr?.touch || pinch)) cancelPointers();
  if (pinch) return;
  glCanvas.setPointerCapture(e.pointerId);
  const rect = glCanvas.getBoundingClientRect();
  const x = (e.clientX-rect.left) * DPR, y = (e.clientY-rect.top) * DPR;
  if (isTouch(e) && ptr?.touch) {
    pinch = startPinch(ptr, {id:e.pointerId,x,y});
    ptr = null;
    return;
  }
  const pin = (e.target as Element).closest('.wirePin');
  const vehicle = (e.target as Element).closest('#bCar') ? vehicleAction()?.car : null;
  ptr = { id: e.pointerId, b: e.button, x0: x, y0: y, x, y, drag: false, touch: isTouch(e), cam0: camT.clone(), pin, vehicle };
  mouse = [x, y];
  if (e.button === 2 && state === 'play' && !hackOn && !strikeAim) {
    const ent = pickEntity(x, y, 14);
    if (paused || e.shiftKey || ent && ent.kind !== 'agent') { cmdAttack(x, y, e.shiftKey); ptr.done = true; }
    else { holdFire = true; ptr.done = true; }
  }
}
glCanvas.addEventListener('pointerdown', pointerDown);
// The vehicle prompt is part of the street. Dragging across it still pans.
$('#bCar').addEventListener('pointerdown', (e: PointerEvent) => {
  if (portraitPhone.matches && isTouch(e)) pointerDown(e);
});
// Pointer release already handles the action. Suppress the synthetic second tap.
$('#bCar').addEventListener('touchstart', (e: TouchEvent) => {
  if (portraitPhone.matches) e.preventDefault();
}, { passive:false });
$('#wirePins').addEventListener('pointerdown', (e: PointerEvent) => { if (isTouch(e)) pointerDown(e); });
glCanvas.addEventListener('pointerleave', () => { fieldPointer = false; });
glCanvas.addEventListener('pointermove', (e) => {
  fieldPointer = e.pointerType === 'mouse';
  const x = e.offsetX * DPR, y = e.offsetY * DPR; mouse = [x, y];
  if (pinch) { pinch.move(e.pointerId,x,y); return; }
  if (!ptr || ptr.id !== e.pointerId) return;
  ptr.x = x; ptr.y = y;
  if (Math.hypot(x - ptr.x0, y - ptr.y0) > 8 * DPR) ptr.drag = true;
  if (ptr.drag && (ptr.touch || ptr.b === 1 || (hackOn && ptr.b === 0))) {
    const k = 1 / (S * PPU), dx = (x - ptr.x0) * k, dy = (y - ptr.y0) * k / Math.sin(PITCH);
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    camT.x = ptr.cam0.x - rx * dx + fx * dy; camT.z = ptr.cam0.z - rz * dx + fz * dy;
  }
});
// WebKit can release a quick tap on the button label before canvas capture.
glCanvas.addEventListener('pointerup', pointerUp);
$('#bCar').addEventListener('pointerup', pointerUp);
function pointerUp(e: PointerEvent) {
  if (pinch) {
    const {a,b} = pinch;
    if (e.pointerId !== a.id && e.pointerId !== b.id) return;
    const finger = e.pointerId === a.id ? b : a;
    // Continue panning with the remaining finger. Neither release is a tap.
    ptr = { ...finger, x0:finger.x, y0:finger.y, cam0:camT.clone(), touch:true, drag:true, done:true };
    pinch = null;
    return;
  }
  if (!ptr || ptr.id !== e.pointerId) return;
  const p = ptr; ptr = null;
  if (p.b === 2) holdFire = false;
  if (state !== 'play' || p.done) return;
  if (p.drag) {
    if (!p.touch && p.b === 0 && !hackOn) {
      const x0 = Math.min(p.x0, p.x), x1 = Math.max(p.x0, p.x), y0 = Math.min(p.y0, p.y), y1 = Math.max(p.y0, p.y); const s = [0, 0, 0];
      const inBox = agents.filter((a) => { if (a.dead) return false; toScreen(a.inCar ? a.inCar.x : a.x, 1, a.inCar ? a.inCar.z : a.z, s); return s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1; });
      if (inBox.length) { if (!e.shiftKey) selected.clear(); inBox.forEach((a) => selected.add(a)); hudSquad(); }
    }
    return;
  }
  if (p.vehicle) {
    if (!hackOn && vehicleAction()?.car === p.vehicle) toggleCar();
    return;
  }
  if (hackOn) {
    if (p.b === 2) { setHack(false); return; }
    if (p.pin) { p.pin.click(); return; }
    selectWire(pickWire(p.x,p.y,hackables(),p.touch));
    return;
  }
  if (strikeAim) { if (p.b === 0) { if (!callStrike(...groundAt(p.x, p.y) as [number, number])) sfx('ui', null, null, .4, .6); } else setStrikeAim(false); return; }
  if (p.b === 2 || (p.b === 0 && fireMode)) {
    if (fireMode) setFireMode(false);
    cmdAttack(p.x, p.y);
    return;
  }
  if (p.b !== 0) return;
  if (p.touch && tapTarget(p.x, p.y)) return;
  const e2 = pickAgent(p.x, p.y, p.touch ? 20 : 9);
  if (e2) { if (!e.shiftKey) selected.clear(); selected.add(e2); sfx('ui', null, null, 0.4, 1.2); hudSquad(); return; }
  const it = pickPickup(p.x, p.y, 14);
  if (it) {
    const sel = fieldTeam().filter((a) => !a.inCar);
    if (sel.length) {
      sel.sort((a, b) => Math.hypot(a.x - it.x, a.z - it.z) - Math.hypot(b.x - it.x, b.z - it.z));
      for (const a of it.uses ? sel : sel.slice(0, 1)) cmdPickup(a, it, e.shiftKey);
      return;
    }
  }
  if (!e.shiftKey && !p.touch) {
    const vehicle=pickEntity(p.x,p.y,14);
    if (vehicle?.model && vehicleAction()?.car===vehicle) { toggleCar(); return; }
  }
  const now = performance.now(), dbl = now - lastClick.t < 330 && Math.hypot(p.x - lastClick.x, p.y - lastClick.y) < 16 * DPR;
  lastClick = dbl ? { t: 0, x: 0, y: 0 } : { t: now, x: p.x, y: p.y };
  const tw = towerUnder(p.x, p.y), g = tw ? [tw.x, tw.z] : groundAt(p.x, p.y); cmdMove(g[0], g[1], dbl, e.shiftKey, [p.x,p.y]);
}
function cancelPointers() { ptr = null; pinch = null; holdFire = false; }
function cancelPointer(e: PointerEvent) {
  if (ptr?.id === e.pointerId || pinch?.a.id === e.pointerId || pinch?.b.id === e.pointerId) cancelPointers();
}
glCanvas.addEventListener('lostpointercapture', cancelPointer);
window.addEventListener('pointercancel', cancelPointer, true);
window.addEventListener('blur', () => { cancelPointers(); fieldPointer = false; keys.clear(); cursor = null; });
function wheelZoom(e: WheelEvent) {
  e.preventDefault();
  if (MS?.arrival) return;
  // Pixel deltas include fine trackpad movement. Line/page wheels use detents.
  const steps = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY / 100 : Math.sign(e.deltaY);
  if (steps) zoom(clamp(-steps, -1, 1), [e.clientX, e.clientY]);
}
glCanvas.addEventListener('wheel', wheelZoom, { passive: false });
$('#wirePins').addEventListener('wheel', wheelZoom, { passive: false });
export let zoomPivot: [number, number] | null = null;
export function zoom(d: number, at: [number, number] | null = null) {
  setZoomStop(CFG.zoom + d);
  zoomPivot = null;
  if (!at) return;
  // Wheel events can originate on a network pin. Always use the game
  // canvas as the reference.
  const r = glCanvas.getBoundingClientRect();
  const u = (at[0] - r.left) / r.width - .5, v = (at[1] - r.top) / r.height - .5;
  zoomPivot = [u, v];
}
export function selectAgent(i, add) {
  const a = agents[i]; if (!a || a.dead) return;
  const now = performance.now();
  if (lastKey === 'a' + i && now - lastKeyT < 400) centerOn([a]);
  setLastKey('a' + i); setLastKeyT(now);
  if (!add) selected.clear(); selected.add(a); hudSquad();
}
export function selectAll() {
  const now = performance.now();
  if (lastKey === 'all' && now - lastKeyT < 400) centerOn(agents.filter((a) => !a.dead));
  setLastKey('all'); setLastKeyT(now);
  setSelected(new Set(agents.filter((a) => !a.dead))); hudSquad();
}
function centerOn(list) { if (!list.length) return; let x = 0, z = 0; for (const a of list) { x += a.inCar ? a.inCar.x : a.x; z += a.inCar ? a.inCar.z : a.z; } camT.x = x / list.length; camT.z = z / list.length; }
function showOptions() {
  if (state !== 'play') return;
  cancelPointers(); cursor = null; keys.clear();
  openMenu();
}
$('#bMenu').onclick = $('#clock').onclick = showOptions;
// Capture before the terminal handles Enter so the deploy key can't also skip.
window.addEventListener('keydown', e => {
  if (!MS?.arrival) return;
  e.stopImmediatePropagation();
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  e.preventDefault();
  endArrival();
}, true);
window.addEventListener('keydown', (e) => {
  if (missionMenu.open) return;
  if (e.target && ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT')) return;
  if (!$('#termS').hidden) return;
  const k = e.key.toLowerCase();
  if (k === 'm') { setSound(!AU.on); return; }
  if (k === 'p' && import.meta.env.DEV) { toggleLab(); return; }
  if (state !== 'play') return;
  if (k === 'a' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    if (!e.repeat) selectAll();
    return;
  }
  if (k === 'enter' && hackOn && !(e.target instanceof HTMLButtonElement)) { if (!e.repeat) executeWire(); return; }
  if (k === 'escape') {
    e.preventDefault();
    if (strikeAim) { setStrikeAim(false); return; }
    if (!e.repeat) showOptions();
    return;
  }
  if (k === 'backspace' && !hackOn) { e.preventDefault(); if (!e.repeat) undoOrder(); return; }
  keys.add(k);
  if (k >= '1' && k <= '4') selectAgent(+k - 1, e.shiftKey);
  else if (k === ' ') { e.preventDefault(); setPause(!paused); }
  else if (k === '0' || k === '`') selectAll();
  else if (k === 'z') setSlot(0); else if (k === 'x') setSlot(1);
  else if (k === 'r') cmdReload(); else if (k === 'g') cmdMedikit();
  else if (k === 'v' && !hackOn && !e.repeat) toggleDiscipline();
  else if (k === 'h' && !e.repeat) setHack(!hackOn);
  else if (k === 't' && !hackOn && !e.repeat) setStrikeAim(!strikeAim);
  else if (k === 'f' && !hackOn && !e.repeat) toggleCar();
  else if (k === 'q') { setCamYawTo(camYawTo + (Math.PI / 2)); } else if (k === 'e') { setCamYawTo(camYawTo - (Math.PI / 2)); }
  else if (k === '+' || k === '=' || k === '-') {
    const overMap = cursor && document.elementFromPoint(...cursor)?.closest('#gl, #wirePins');
    zoom(k === '-' ? -1 : 1, overMap ? cursor : null);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
