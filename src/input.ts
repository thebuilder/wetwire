import { $, CFG, ZOOMS, clamp, glCanvas } from './core';
import { AU, DPR, PITCH, PPU, S, camT, camYaw, camYawTo, groundAt, setCamYawTo, setSound, sfx, toScreen } from './engine';
import { agents, fireMode, hackOn, lastKey, lastKeyT, selected, setLastKey, setLastKeyT, setSelected, state } from './setup';
import { hackables } from './sim';
import { executeWire, pickWire, selectWire } from './wirepanel';
import { cmdAttack, cmdMedikit, cmdMove, cmdReload, fieldTeam, cmdPickup, undoOrder, pickAgent, pickEntity, pickPickup, selAlive, setHack, setSlot, toggleDiscipline, toggleCar, vehicleAction, towerUnder } from './commands';
import { hudSquad, toggleLab } from './hud';
import { missionMenu, openMenu } from './missionmenu';
import { SIDEWAYS } from './terminal/term';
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
glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
glCanvas.addEventListener('pointerdown', (e) => {
  if (state !== 'play' && state !== 'won' && state !== 'lost') return;
  glCanvas.setPointerCapture(e.pointerId);
  const x = e.offsetX * DPR, y = e.offsetY * DPR;
  ptr = { id: e.pointerId, b: e.button, x0: x, y0: y, x, y, drag: false, touch: isTouch(e), cam0: camT.clone() };
  mouse = [x, y];
  if (e.button === 2 && state === 'play' && !hackOn) {
    const ent = pickEntity(x, y, 14);
    if (paused || e.shiftKey || ent && ent.kind !== 'agent') { cmdAttack(x, y, e.shiftKey); ptr.done = true; }
    else { holdFire = true; ptr.done = true; }
  }
});
glCanvas.addEventListener('pointerleave', () => { fieldPointer = false; });
glCanvas.addEventListener('pointermove', (e) => {
  fieldPointer = e.pointerType === 'mouse';
  const x = e.offsetX * DPR, y = e.offsetY * DPR; mouse = [x, y];
  if (!ptr || ptr.id !== e.pointerId) return;
  ptr.x = x; ptr.y = y;
  if (Math.hypot(x - ptr.x0, y - ptr.y0) > 8 * DPR) ptr.drag = true;
  if (ptr.drag && (ptr.touch || ptr.b === 1 || (hackOn && ptr.b === 0))) {
    const k = 1 / (S * PPU), dx = (x - ptr.x0) * k, dy = (y - ptr.y0) * k / Math.sin(PITCH);
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    camT.x = ptr.cam0.x - rx * dx + fx * dy; camT.z = ptr.cam0.z - rz * dx + fz * dy;
  }
});
glCanvas.addEventListener('pointerup', (e) => {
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
  if (hackOn) {
    if (p.b === 2) { setHack(false); return; }
    selectWire(pickWire(p.x,p.y,hackables(),p.touch));
    return;
  }
  if (p.b === 2 || (p.touch && fireMode)) { cmdAttack(p.x, p.y); return; }
  if (p.b !== 0) return;
  const e2 = pickAgent(p.x, p.y, p.touch ? 20 : 9);
  if (e2) { if (!e.shiftKey) selected.clear(); selected.add(e2); sfx('ui', null, null, 0.4, 1.2); hudSquad(); return; }
  const it = pickPickup(p.x, p.y, 14);
  if (it) {
    const sel = fieldTeam().filter((a) => !a.inCar);
    if (sel.length) {
      sel.sort((a, b) => Math.hypot(a.x - it.x, a.z - it.z) - Math.hypot(b.x - it.x, b.z - it.z));
      cmdPickup(sel[0], it, e.shiftKey); return;
    }
  }
  if (!e.shiftKey && !p.touch) {
    const vehicle=pickEntity(p.x,p.y,14);
    if (vehicle?.model && vehicleAction()?.car===vehicle) { toggleCar(); return; }
  }
  const now = performance.now(), dbl = now - lastClick.t < 330 && Math.hypot(p.x - lastClick.x, p.y - lastClick.y) < 16 * DPR;
  lastClick = dbl ? { t: 0, x: 0, y: 0 } : { t: now, x: p.x, y: p.y };
  const tw = towerUnder(p.x, p.y), g = tw ? [tw.x, tw.z] : groundAt(p.x, p.y); cmdMove(g[0], g[1], dbl, e.shiftKey, [p.x,p.y]);
});
glCanvas.addEventListener('pointercancel', () => { ptr = null; holdFire = false; });
window.addEventListener('blur', () => { fieldPointer = false; holdFire = false; keys.clear(); cursor = null; });
function wheelZoom(e: WheelEvent) {
  e.preventDefault();
  // Pixel deltas include fine trackpad movement. Line/page wheels use detents.
  const steps = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY / 100 : Math.sign(e.deltaY);
  if (steps) zoom(clamp(-steps, -1, 1), [e.clientX, e.clientY]);
}
glCanvas.addEventListener('wheel', wheelZoom, { passive: false });
$('#wirePins').addEventListener('wheel', wheelZoom, { passive: false });
export let zoomPivot: [number, number] | null = null;
export function zoom(d: number, at: [number, number] | null = null) {
  CFG.zoom = clamp(CFG.zoom + d, 0, ZOOMS.length - 1);
  $('#lZoom').value = CFG.zoom;
  zoomPivot = null;
  if (!at) return;
  // Wheel events can originate on a network pin. Always use the game
  // canvas as the reference, including its rotated phone layout.
  const r = glCanvas.getBoundingClientRect();
  const u = (at[0] - r.left) / r.width - .5, v = (at[1] - r.top) / r.height - .5;
  zoomPivot = SIDEWAYS.matches ? [v, -u] : [u, v];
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
  ptr = null; holdFire = false; cursor = null; keys.clear();
  openMenu();
}
$('#bMenu').onclick = $('#clock').onclick = showOptions;
window.addEventListener('keydown', (e) => {
  if (missionMenu.open) return;
  if (e.target && ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT')) return;
  if (!$('#termS').hidden) return;
  const k = e.key.toLowerCase();
  if (k === 'm') { setSound(!AU.on); return; }
  if (k === 'p') { toggleLab(); return; }
  if (state !== 'play') return;
  if (k === 'enter' && hackOn && !(e.target instanceof HTMLButtonElement)) { if (!e.repeat) executeWire(); return; }
  if (k === 'escape') {
    e.preventDefault();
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
  else if (k === 'f' && !hackOn && !e.repeat) toggleCar();
  else if (k === 'q') { setCamYawTo(camYawTo + (Math.PI / 2)); } else if (k === 'e') { setCamYawTo(camYawTo - (Math.PI / 2)); }
  else if (k === '+' || k === '=' || k === '-') {
    const overMap = cursor && document.elementFromPoint(...cursor)?.closest('#gl, #wirePins');
    zoom(k === '-' ? -1 : 1, overMap ? cursor : null);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
