// The company terminal: everything between missions, drawn on the CRT grid. Title, save file select, the Kessel
// login, then the pages. Immediate mode: each frame redraws from the save, so handlers only change state.
import { $, REDUCED, clamp, glCanvas } from './core';
import { WEATHER } from './world_load';
import { AU, audioInit, playMusic, setSound, sfx } from './engine';
import { agentStats, practice, CAP, GEAR, MISSIONS, MOD_COST, MOD_NEED, MOD_ORDER, MOD_TXT, RESEARCH, SAVE, SAVE_FILES, WEAPONS, ammoCost, chargeCost, derive, fileInfo, freshSave, fullAmmo, lookOf, mkRec, openFile, recWeight, refill, resDone, researchUnlocked, saveFile, setSAVE, store } from './campaign';
import { beginArrival } from './arrival';
import { startMission, restartMission } from './setup';
import { openCombatSim } from './combatsim';
import { hasIntel, intelCost } from './missions';
import { briefBitmap, plotBrief } from './maps';
import { ICON_IMG } from './icons';
import { fmt, freeName } from './flow';
import { type Luma, drawArt, loadImage, toLuma } from './terminal/art';
import { BROWS, HAIRS, type ModPart, MOUTHS, SKINS, dollBitmap } from './terminal/doll';
import { bigText, bigWidth, drawLogo } from './terminal/logo';
import { INTRO_END, type MarkPlace, circuitBitmap, introGlitch, wordmarkBitmap } from './terminal/wordmark';
import { type Hue, PALETTES, type Rect, type Style, Term } from './terminal/term';

export let planDef = null, DEBRIEF = null;
export function setPlanDef(v: typeof planDef) { return planDef = v; }
export function setDEBRIEF(v: typeof DEBRIEF) { return DEBRIEF = v; }
/* Kept for callers that change game state: the next frame redraws from it anyway. */

const PAGES = ['contracts', 'squad', 'research', 'system'];
const availablePages = () => researchUnlocked() ? PAGES : ['contracts', 'squad', 'system'];
const BOOT = ['KESSEL CO. MU-7 ROM 4.1', 'RAM 640K .......... OK', 'CRYO LINK ......... OK', 'UPLINK HARROW BAY .. OK', 'OPERATOR FILE ...... OK'];
const LOGIN_TIME = 2.8;
const FILE_NAMES = ['NODE 7', 'NODE 3', 'NODE 12'];
const LOOK_ROWS = ['skin', 'hair', 'brow', 'mouth', 'scar'];
const LOOK_OPTS = { skin: SKINS, hair: HAIRS, brow: BROWS, mouth: MOUTHS };
const MANUAL = [
  ['LMB', 'Select or move. Double-click to run. Drag to select.'],
  ['RMB', 'Attack a target. Hold to fire at the ground.'],
  ['SHIFT', 'Queue a move, attack or pickup.'],
  ['BACKSPACE', 'Undo the last order.'],
  ['SPACE', 'Pause and issue orders.'],
  ['1-4 / 0', 'Select agent / squad. Press twice to centre.'],
  ['Z / X', 'Switch weapon.'],
  ['R / G', 'Reload / use medikit.'],
  ['H', 'Wetwire. Connect to an uplink, then pick a device.'],
  ['F', 'Take a stopped vehicle or get out.'],
  ['WASD', 'Pan. Q / E rotate. Mouse wheel zooms.'],
  ['ESC', 'Sound, restart or abort.'],
  ['', ''],
  ['STEALTH', 'Stay in shadow. Searchlights expose you.'],
  ['AMMO', 'Walk over guns for ammo. Click to swap. Refills cost credits.'],
  ['FIRE', 'Shoot fuel drums to ignite nearby targets.'],
  ['TOWERS', 'Click a cleared tower to send two agents up for extra range.'],
];
const PREFS_KEY = 'wetwire.term';
const prefs = (() => { try { return { phosphor: 'teal', crt: 0.3, ...JSON.parse(localStorage.getItem(PREFS_KEY)) }; } catch (e) { return { phosphor: 'teal', crt: 0.3 }; } })();
const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {} };

const UI = {
  screen: 'title', screenT: performance.now(), powerT: performance.now(), page: 'contracts', fileSel: saveFile,
  conSel: null, candidates: [] as ReturnType<typeof mkRec>[], candidate: null as ReturnType<typeof mkRec> | null, armSel: 0, slotSel: 0, shopSel: null, sqTab: 'gear', modSel: 0, lookSel: 0, resSel: 0, wipeArm: 0,
  glide: false, titleAge: 0, leftTitle: 0, cmd: '', msg: 'READY', msgHue: 0 as Hue, msgT: 0, woke: false, scroll: {} as Record<string, number>,
};

/* ---------------------------------------------------------------- small helpers */
const ui = (vol = 0.4, rate = 1) => sfx('ui', null, null, vol, rate);
const deployedAlive = () => SAVE.agents.filter((r) => r.alive && r.deploy);
const aliveIdx = (): number[] => SAVE.agents.map((r, i) => (r.alive ? i : -1)).filter((i) => i >= 0);
const contractUnlocked = (m) => {
  if (m.id === 'deadair' && SAVE.agents.some(a => a.captive)) return true;
  if (SAVE.done[m.id] || (m.id === 'airfield' && SAVE.ops?.legacyAirfield) || (m.id === 'varga' && SAVE.ops?.legacyVarga)) return true;
  return (!m.need || SAVE.done[m.need]) && (!m.also || SAVE.done[m.also]);
};
const visibleContracts = () => MISSIONS.filter(contractUnlocked);
const clock = () => { const d = new Date(); return '2093-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + d.toTimeString().slice(0, 5); };
export function tStatus(msg, cls?) { UI.msg = String(msg); UI.msgHue = cls === 'bad' ? 1 : cls === 'warn' ? 2 : 0; UI.msgT = performance.now(); }

const hex = (c: number[]) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
/* The mission HUD is DOM, so it follows the phosphor through CSS variables. */
function applyPhosphor() {
  const P = PALETTES[prefs.phosphor] || PALETTES.teal, s = document.documentElement.style;
  s.setProperty('--teal', hex(P.phosphor)); s.setProperty('--teal-d', hex(P.phosphor.map((v) => v * 0.55))); s.setProperty('--text', hex(P.phosphor.map((v) => v * 0.85))); s.setProperty('--dim', hex(P.phosphor.map((v) => v * 0.6)));
  s.setProperty('--mute', hex(P.phosphor.map((v) => v * 0.38))); s.setProperty('--hi', hex(P.phosphor.map((v) => v * 0.32))); s.setProperty('--edge', hex(P.phosphor.map((v) => v * 0.45)));
  s.setProperty('--plate2', hex(P.phosphor.map((v) => v * 0.08))); s.setProperty('--pink', hex(P.alert));
  s.setProperty('--amber', hex(P.accent)); s.setProperty('--amber-d', hex(P.accent.map(v => v * .6)));
}

/* The first key or click after load is what browsers require before sound can start. */
// iOS only lets sound start from the end of a touch
addEventListener('touchend', () => { if (AU.ctx && AU.ctx.state !== 'running') AU.ctx.resume(); });
function wake() {
  if (UI.woke) return; UI.woke = true;
  if (!AU.ctx) setSound(true); else audioInit();
  playMusic('theme', 1.5);
}

/* ---------------------------------------------------------------- weapon and gear icons */
const icons: Record<string, Luma> = {};
for (const id of Object.keys(ICON_IMG)) loadImage('data:image/png;base64,' + ICON_IMG[id]).then((im) => { icons[id] = toLuma(im, im.width, im.height); });

/* ---------------------------------------------------------------- lines: wrapped, scrollable, with buttons */
interface Seg { t: string; s?: Style; on?: () => void; id?: string; x?: number }
type Line = Seg[];
const seg = (t: string, b = 0.7, hue: Hue = 0): Seg => ({ t, s: { b, hue } });
function btn(t: string, id: string, on: (() => void) | null, primary = false): Seg {
  return on ? { t: ' ' + t + ' ', id, on, s: { b: primary ? 1 : 0.85, hue: primary ? 2 : 0, inv: primary } } : { t: ' ' + t + ' ', s: { b: 0.32 } };
}
/* Wraps text, drawing *starred* words in the accent colour. */
function wrapMark(text: string, w: number, b = 0.72, indent = ''): Line[] {
  const out: Line[] = []; let line: Line = [], n = 0, hot = false;
  const flush = () => { out.push(line); line = []; n = 0; };
  for (const raw of String(text).split(/\s+/)) {
    if (!raw) continue;
    const parts = raw.split('*'), word = parts.join('');
    if (n && n + 1 + word.length > w) flush();
    if (!n && out.length && indent) { line.push(seg(indent)); n = indent.length; }
    if (n && line.length && !(line.length === 1 && indent && out.length)) { line.push(seg(' ', b)); n++; }
    parts.forEach((p, i) => { if (i) hot = !hot; if (p) { line.push(seg(p, hot ? 1 : b, hot ? 2 : 0)); n += p.length; } });
  }
  if (line.length) flush();
  return out;
}
function drawLineAt(t: Term, x: number, y: number, L: Line) {
  let cx = x;
  for (const s of L) {
    if (s.x != null) cx = x + s.x;
    cx += s.on ? t.button(cx, y, s.t, s.id!, s.on, s.s) : t.put(cx, y, s.t, s.s);
  }
}
function drawLines(t: Term, r: Rect, lines: Line[], key: string) {
  const max = Math.max(0, lines.length - r.h), top = clamp(UI.scroll[key] || 0, 0, max); UI.scroll[key] = top;
  t.clip(r);
  lines.slice(top, top + r.h).forEach((L, i) => drawLineAt(t, r.x, r.y + i, L));
  t.clip(null);
  if (max) {
    t.wheel(r, 'scroll-' + key, (d) => { UI.scroll[key] = clamp(top + d * 2, 0, max); });
    const bar = Math.max(1, Math.round((r.h * r.h) / lines.length)), by = r.y + Math.round((top / max) * (r.h - bar));
    for (let i = 0; i < r.h; i++) t.cell(r.x + r.w, r.y + i, '│', { b: i + r.y >= by && i + r.y < by + bar ? 0.85 : 0.18 });
  }
}
function drawBar(t: Term, x: number, y: number, w: number, v: number, max: number, b = 0.85, hue: Hue = 0) {
  const n = Math.round(clamp(v / max, 0, 1) * w);
  for (let i = 0; i < w; i++) t.cell(x + i, y, '▬', { b: i < n ? b : b * 0.16, hue });
}
/* A row in a selectable list. The whole row is clickable. */
function listRow(t: Term, r: Rect, y: number, id: string, on: boolean, left: string, right: string, dim = false, rightHue: Hue = 0, pick?: () => void) {
  t.region({ x: r.x, y, w: r.w, h: 1 }, id, pick);
  const hot = on || t.hover === id, b = dim ? (hot ? 0.6 : 0.34) : hot ? 1 : 0.65;
  t.put(r.x, y, on ? '>' : ' ', { b: 1, hue: 2 });
  t.clip({ x: r.x, y, w: r.w - [...right].length - 1, h: 1 }); t.put(r.x + 2, y, left, { b, hue: on ? 2 : 0 }); t.clip(null);
  t.right(r.x + r.w, y, right, { b: dim ? 0.3 : 0.55, hue: rightHue });
}

/* ---------------------------------------------------------------- boot, logo, file select */
function go(screen: string) { UI.screen = screen; UI.screenT = performance.now(); }
const FULL = (t: Term): Rect => ({ x: 0, y: 0, w: t.cols, h: t.rows });
/* The wordmark keeps one rectangle size on both screens, so it holds its scale while it glides between them. */
const fileBoxH = () => 2 + SAVE_FILES * 3 + 1;
const markRows = (t: Term) => t.rows - fileBoxH() - 4;
const titleY = (t: Term) => Math.max(1, Math.floor((t.rows - markRows(t)) / 2) - 1);
const easeInOut = (x: number) => { const k = clamp(x, 0, 1); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
function toSelect() { UI.glide = !REDUCED; UI.leftTitle = UI.titleAge; go('select'); }
/* Where the wordmark lands on the title, for the board to route around. Matches what Term.pixels() does with its rectangle. */
function markPlace(t: Term): MarkPlace {
  const screenW = t.cols * t.cw * t.dpr, screenH = t.rows * t.ch * t.dpr, rw = screenW, rh = markRows(t) * t.ch * t.dpr, W = 356, H = 76;
  const scale = Math.max(1, Math.floor(Math.min(rw / W, rh / H)));
  return { screenW, screenH, scale, markX: (rw - W * scale) / 2, markY: titleY(t) * t.ch * t.dpr + (rh - H * scale) / 2 };
}
function advanceTitle() {
  // the first press during the intro only skips it
  if (UI.titleAge < INTRO_END) { UI.screenT -= 60000; ui(0.3, 1.2); } else toSelect();
}
function drawTitle(t: Term, now: number) {
  const y = titleY(t), h = markRows(t), el = (now - UI.screenT) / 1000;
  UI.titleAge = el;
  t.pixels({ x: 0, y, w: t.cols, h }, wordmarkBitmap(now, el));
  t.pixels(FULL(t), circuitBitmap(now, el, markPlace(t)));
  t.glitch = introGlitch(el);
  if (el > INTRO_END && Math.floor(now / 600) % 2 === 0) t.center(FULL(t), y + h, '[ PRESS ANY KEY ]', { b: 0.7 });
  t.region(FULL(t), 'next', advanceTitle);
}
/* Logging in: the file is the player's, the machine it runs on is Kessel's. */
function drawLogin(t: Term, now: number) {
  const el = (now - UI.screenT) / 1000, logoH = t.rows - 11;
  drawLogo(t, { x: 0, y: 0, w: t.cols, h: logoH }, REDUCED ? 0.5 : el * 1.4 + 0.5, 0, REDUCED ? 1 : Math.min(1, el / 0.4));
  bigText(t, 'KESSEL', Math.floor((t.cols - bigWidth('KESSEL')) / 2), logoH, 2, REDUCED ? 1 : Math.min(1, el * 3));
  const y = t.rows - 4, bw = Math.min(46, t.cols - 8), x = Math.floor((t.cols - bw) / 2), pct = clamp(el / LOGIN_TIME, 0, 1), line = BOOT[Math.min(BOOT.length - 1, Math.floor(pct * BOOT.length))];
  t.put(x, y, line, { b: 0.7 });
  drawBar(t, x, y + 1, bw, pct, 1, 0.9, 2);
  t.region(FULL(t), 'skip', finishLogin);
  if (pct >= 1) finishLogin();
}
function finishLogin() {
  tStatus('LOGGED IN // ' + SAVE.agents.filter((r) => r.alive).length + ' AGENTS IN CRYO');
  UI.screen = 'page'; openPage('contracts');
}
function enterFile(i: number) {
  wake(); openFile(i); UI.fileSel = i; planDefReset(); ui(0.6, 1.2);
  if (REDUCED) finishLogin(); else go('login');
}
function planDefReset() { UI.candidate = null; UI.resSel = 0; planDef = null; UI.conSel = null; UI.armSel = 0; UI.slotSel = 0; UI.shopSel = null; UI.wipeArm = 0; }
function drawSelect(t: Term, now: number) {
  // arriving from the title: the wordmark glides up, the box opens from its middle, then the files fade in in turn
  const el = UI.glide ? (now - UI.screenT) / 1000 : 9, w = Math.min(84, t.cols - 8), x = Math.floor((t.cols - w) / 2), boxH = fileBoxH(), markH = markRows(t);
  t.pixels({ x: 0, y: 1, w: t.cols, h: markH }, wordmarkBitmap(now), false, (titleY(t) - 1) * t.ch * (1 - easeInOut(el / 0.75)));
  if (el < 0.5) t.pixels(FULL(t), circuitBitmap(now, UI.leftTitle, markPlace(t), 1 - el / 0.5));
  const open = easeInOut((el - 0.35) / 0.4), mid = markH + 2 + Math.floor(boxH / 2), shownH = Math.max(0, Math.round(boxH * open));
  if (shownH < 2) return;
  const box = { x, y: mid - Math.floor(shownH / 2), w, h: shownH };
  t.box(box, shownH > 3 ? 'OPERATOR FILE' : '');
  t.clip({ x: box.x + 1, y: box.y + 1, w: box.w - 2, h: Math.max(0, box.h - 2) });
  for (let i = 0; i < SAVE_FILES; i++) {
    const s = fileInfo(i), y = markH + 4 + i * 3, sel = UI.fileSel === i, id = 'file' + i, fade = clamp((el - 0.65 - i * 0.1) / 0.3, 0, 1);
    t.region({ x: x + 2, y, w: w - 4, h: 2 }, id, () => enterFile(i));
    const hot = sel || t.hover === id, b = (hot ? 1 : 0.6) * fade;
    t.put(x + 2, y, (hot ? '> ' : '  ') + (i + 1), { b, hue: hot ? 2 : 0 });
    if (s) {
      t.put(x + 7, y, FILE_NAMES[i], { b });
      t.right(x + w - 3, y, fmt(s.cash) + ' CR', { b, hue: 2 });
      t.put(x + 7, y + 1, s.done + ' CONTRACTS // ' + s.agents + ' AGENTS', { b: b * 0.65 });
      if (s.when && w >= 56) t.right(x + w - 3, y + 1, s.when.slice(0, 10).replace(/^\d+/, '2093') + ' ' + s.when.slice(11, 16), { b: b * 0.65 });
    } else t.put(x + 7, y, 'EMPTY // NEW FILE', { b: b * 0.65 });
  }
  t.clip(null);
}

/* ---------------------------------------------------------------- page chrome */
function drawChrome(t: Term, now: number) {
  t.put(2, 0, 'KESSEL CO.', { b: 1, hue: 2 });
  t.put(13, 0, '// ' + FILE_NAMES[saveFile], { b: 0.5 });
  t.right(t.cols - 2, 0, (t.compact ? '' : clock() + '  ') + fmt(SAVE.cash) + ' CR', { b: 0.9, hue: 2 });
  t.hline(0, 1, t.cols, '═', { b: 0.45 });
  let x = 2;
  const locked = UI.page === 'debrief';
  availablePages().forEach((p, i) => {
    const on = p === UI.page, label = ' ' + (i + 1) + ' ' + p.toUpperCase() + ' ';
    x += (locked ? t.put(x, 2, label, { b: 0.25 }) : t.button(x, 2, label, 'page-' + p, () => { ui(0.4, 1.4); openPage(p); }, { inv: on, b: on ? 1 : 0.7 })) + 1;
  });
  if (locked) {
    if (DEBRIEF?.retry) {
      const narrow = t.cols < 80;   // no room for both beside the main button
      t.button(2,t.rows-(narrow && !practice ? 6 : 5),practice ? ' MAIN MENU ' : ' ACCEPT RESULT ', 'continue', continueDebrief, {b:.85});
      if (!practice) t.button(narrow ? 2 : 20,t.rows-(narrow ? 4 : 5),' CHANGE SQUAD ','refit',refitDebrief,{b:.85});
      drawAction(t,'RESTART MISSION','retry',retryDebrief);
    } else drawAction(t, practice ? 'MAIN MENU' : 'CONTINUE', 'continue', continueDebrief);
  } else if (UI.candidate) {
    t.button(2, t.rows - 5, ' ESC  CANCEL ', 'cancel-recruit', cancelRecruit, { b: 0.9 });
    const cost = hireCost(UI.candidate);
    drawAction(t, 'HIRE  ' + fmt(cost) + ' CR', 'hire', SAVE.cash >= cost ? hire : null);
  } else drawDeployBar(t);
  t.hline(0, t.rows - 3, t.cols, '─', { b: 0.3 });
  const n = t.put(2, t.rows - 2, '> ' + UI.cmd, { b: 0.95 });
  if (Math.floor(now / 530) % 2 === 0) t.cell(2 + n, t.rows - 2, '█', { b: 0.9 });
  const shown = REDUCED ? UI.msg.length : Math.min(UI.msg.length, Math.floor((now - UI.msgT) / 12));
  t.clip({ x: 2 + n + 2, y: t.rows - 2, w: t.cols - n - 6, h: 1 });
  t.right(t.cols - 2, t.rows - 2, UI.msg.slice(0, shown).padStart(UI.msg.length), { b: 0.8, hue: UI.msgHue });
  t.clip(null);
}
function deployBlock() {
  const dep = deployedAlive(), max = planDef ? planDef.max : 4;
  if (!planDef) return 'PICK A CONTRACT';
  if (!dep.length) return 'MARK AGENTS IN SQUAD';
  if (dep.length > max) return 'MARK UP TO ' + max + ' AGENTS';
  if (planDef.requires && !dep.slice(0, max).some((r) => r.slots.includes(planDef.requires))) return 'NEEDS A ' + WEAPONS[planDef.requires].name + ' IN THE TEAM';
  return null;
}
export function deploy() {
  if (deployBlock()) { tStatus(deployBlock(), 'bad'); return; }
  store(); sfx('zap', null, null, 0.6, 0.7); tStatus('DEPLOYING TEAM // CONTRACT ' + planDef.code);
  $('#termS').hidden = true; startMission(planDef, true); beginArrival(); glCanvas.focus();
}
/* The one next step, always in the same place. */
function nextStep(): { label: string; id: string; on: (() => void) | null } {
  const m = UI.page === 'contracts' ? currentContract() : null;
  if (m && m !== planDef) return { label: 'SELECT CONTRACT', id: 'pick', on: contractAction(m) };
  if (!planDef) return { label: 'SELECT CONTRACT', id: 'pick', on: m ? null : () => { ui(0.4, 1.4); openPage('contracts'); } };
  if (deployBlock() && UI.page !== 'squad') return { label: 'ASSEMBLE SQUAD', id: 'next', on: () => { ui(0.4, 1.4); openPage('squad'); } };
  return { label: 'DEPLOY', id: 'deploy', on: deployBlock() ? null : deploy };
}
const actionRect = (t: Term): Rect => ({ x: t.cols - 38, y: t.rows - 6, w: 36, h: 3 });
function drawAction(t: Term, label: string, id: string, on: (() => void) | null) {
  const A = actionRect(t);
  t.plate(A, label, id, on);
}
function drawDeployBar(t: Term) {
  const dep = deployedAlive(), max = planDef ? planDef.max : 4, A = actionRect(t), y = A.y + 1;
  const step = nextStep(), block = step.id === 'deploy' && deployBlock();
  const project = step.on === deploy && (UI.page === 'squad' || UI.page === 'contracts') && researchUnlocked() && !SAVE.res?.active
    ? visibleProjects().find(p => !resDone(p.id) && p.cost <= SAVE.cash) : null;
  let bx = A.x;
  if (project) {
    const r = { x: A.x - 20, y: A.y, w: 18, h: A.h };
    const hot = t.hover === 'suggest-research';
    t.box(r, '', { b: hot ? 1 : 0.65 });
    t.center(r, y, ' START RESEARCH ', { b: 1, inv: hot });
    t.region(r, 'suggest-research', () => openProject(project));
    bx = r.x;
  }
  drawAction(t, step.label, step.id, step.on);
  if (t.compact) {
    if (block) {
      wrapMark(block, A.x - 3, 1).forEach((line, i) => drawLineAt(t, 2, A.y + i, line));
    } else if (!project) t.put(2, y, 'TEAM ' + dep.length + '/' + max, { b: 0.7 });
    return;
  }
  let x = 2;
  if (planDef) x += t.put(x, y, planDef.code + ' ' + planDef.title.toUpperCase(), { b: 0.95, hue: 2 }) + 3;
  x += t.put(x, y, 'TEAM ' + Math.min(dep.length, max) + '/' + max + ' ', { b: 0.45 });
  t.clip({ x, y, w: bx - x - (block ? block.length + 3 : 2), h: 1 });
  if (UI.page !== 'squad') t.put(x, y, dep.slice(0, max).map((r) => r.name).join(' ') || '--', { b: 0.7 });
  t.clip(null);
  if (block) t.right(bx - 2, y, block, { b: 0.7, hue: 2 });
}
const contentRect = (t: Term): Rect => ({ x: 1, y: 3, w: t.cols - 2, h: t.rows - 10 });
const inner = (r: Rect): Rect => ({ x: r.x + 2, y: r.y + 1, w: r.w - 4, h: r.h - 2 });

/* ---------------------------------------------------------------- contracts */
// Two-pane pages stack in the narrow terminal, keeping the detail pane below the list.
function panes(t: Term, c: Rect, width: number, height: number): [Rect, Rect] {
  return t.compact
    ? [{ ...c, h: height }, { ...c, y: c.y + height, h: c.h - height }]
    : [{ ...c, w: width }, { ...c, x: c.x + width, w: c.w - width }];
}
function currentContract(contracts = visibleContracts()) {
  if (!contracts.includes(UI.conSel)) {
    UI.conSel = contracts.includes(planDef) ? planDef :
      contracts.find(m => !m.optional && !SAVE.done[m.id]) ||
      contracts.find(m => !SAVE.done[m.id]) || contracts[0];
    UI.scroll.con = 0;
  }
  return UI.conSel;
}
const contractAction = (m) => () => { planDef = m; tStatus('CONTRACT ' + m.code + ' SELECTED'); ui(0.6, 1.2); openPage('squad'); };
let plotted: HTMLCanvasElement | null = null, plotTime = 0;
function drawContracts(t: Term, c: Rect, now: number) {
  const contracts = visibleContracts(), m = currentContract(contracts);
  const [L,D] = panes(t, c, Math.min(40, Math.floor(c.w * .3)), contracts.length * 2 + 2);
  t.box(L, 'CONTRACTS');
  const lr = inner(L);
  contracts.forEach((q, i) => {
    const st = q.id==='deadair' && SAVE.agents.some(a=>a.captive) ? 'RESCUE' : SAVE.done[q.id] ? 'DONE' : q === planDef ? 'SELECTED' : q.optional ? 'SIDE' : 'OPEN';
    listRow(t, lr, lr.y + i * (t.compact ? 2 : 1), 'con-' + q.id, q === m, q.code + ' ' + q.title.toUpperCase(), st, false, st === 'SELECTED' ? 2 : 0, () => { if (UI.conSel !== q) UI.scroll.con = 0; UI.conSel = q; ui(); });
  });
  t.box(D, m.region.toUpperCase());
  const ir = inner(D);
  const mapW = ir.w >= 74 ? Math.floor(ir.w * 0.42) : 0, tw = ir.w - (mapW ? mapW + 3 : 1), lab = 8;
  const captive = m.id==='deadair' && SAVE.agents.find(a=>a.captive);
  const brief = captive ? 'Tap the relay to release *'+captive.name+'*. Extract west.' : m.brief;
  const lines: Line[] = [...wrapMark(brief, tw, 0.95), []];
  const meta = (k: string, v: string) => { const ws = wrapMark(v, tw - lab, 0.8); ws.forEach((l, i) => lines.push([{ ...seg(i ? '' : k, 0.45), x: 0 }, { t: '', x: lab }, ...l])); };
  const repeat = SAVE.done[m.id];
  meta('FEE', '*' + fmt(Math.round(m.reward * (repeat ? 0.25 : 1))) + ' CR*' + (repeat ? ' (repeat)' : ''));
  meta('WEATHER', WEATHER[m.weather].name.toUpperCase());
  meta('SQUAD', m.max + ' max');
  meta('THREAT', m.threat);
  const support = { bridge: SAVE.ops?.dock && '2 allied dock riflemen', archive: SAVE.ops?.pass && 'Halden’s staff pass', airfield: SAVE.ops?.tap && 'TAP 7 online', cryo: SAVE.ops?.manifest && 'Pod codes recovered' }[m.id];
  if (support) meta('ASSET', '*' + support + '*');
  lines.push([], [seg('INTEL', 0.6)]);
  for (const note of hasIntel(m) ? m.intel : m.intel.slice(0, 2)) lines.push(...wrapMark('- ' + note, tw, 0.8, '  '));
  if (!hasIntel(m)) lines.push([], [btn('BUY INTEL + TARGET LOCATION  ' + fmt(intelCost(m)) + ' CR', 'intel', SAVE.cash >= intelCost(m) ? () => { SAVE.cash -= intelCost(m); SAVE.intel = SAVE.intel || {}; SAVE.intel[m.id] = true; store(); tStatus('INTEL PURCHASED // ' + m.code); ui(0.6, 1.3); } : null)]);
  drawLines(t, { x: ir.x, y: ir.y, w: tw, h: ir.h }, lines, 'con');
  const below = ir.h - lines.length - 1;
  if (mapW || (t.compact && below >= 9)) {
    const mr = mapW
      ? { x: ir.x + tw + 2, y: ir.y, w: mapW, h: ir.h }
      : { x: ir.x, y: ir.y + lines.length + 1, w: ir.w, h: below };
    const map = briefBitmap(m, Math.round(mr.w * t.cw * t.dpr), Math.round(mr.h * t.ch * t.dpr));
    if (map !== plotted) { plotted = map; plotTime = now; }
    t.pixels(mr, REDUCED ? map : plotBrief(m, map, now - plotTime));
  }
}

/* ---------------------------------------------------------------- squad */
const selectedRec = () => { const r = SAVE.agents[UI.armSel]; if (r && r.alive) return r; UI.armSel = Math.max(0, SAVE.agents.findIndex((x) => x.alive)); return SAVE.agents[UI.armSel]; };
function toggleDeploy(i: number) {
  const x = SAVE.agents[i], max = planDef ? planDef.max : 4;
  if (!x.deploy && deployedAlive().length >= max) { tStatus('ONLY ' + max + ' AGENTS CAN DEPLOY', 'bad'); return; }
  x.deploy = !x.deploy; store(); ui();
}
function hireCost(n: ReturnType<typeof mkRec>) {
  if (SAVE.reserve?.includes(n)) return 0;
  return 3000 + (n.gear ? GEAR[n.gear].cost : 0) + (n.slots[1] ? WEAPONS[n.slots[1]].cost : 0);
}
function recruit() {
  if (aliveIdx().length >= 8) return;
  const deploy = deployedAlive().length < (planDef?.max ?? 4);
  UI.candidates = ['pistol', 'shotgun', 'deck'].map((kit, i) => {
    const n = mkRec(freeName(i), (SAVE.agents.length + i) % 2 ? 'f' : 'm');
    n.deploy = deploy;
    if (kit === 'deck') { n.gear = kit; n.charges = GEAR.deck.charges; }
    if (kit === 'shotgun') { n.slots[1] = kit; n.ammo[kit] = fullAmmo(kit); }
    return n;
  });
  UI.candidates = [...(SAVE.reserve || []), ...UI.candidates].slice(0,3);
  UI.candidate = UI.candidates[0]; UI.lookSel = 0; tStatus(''); ui();
}
function cancelRecruit() { UI.candidate = null; ui(); }
function hire() {
  const agent = UI.candidate;
  if (!agent || SAVE.cash < hireCost(agent) || aliveIdx().length >= 8) return;
  SAVE.cash -= hireCost(agent);
  if (SAVE.reserve) SAVE.reserve=SAVE.reserve.filter(a=>a!==agent);
  SAVE.agents.push(agent);
  UI.candidate = null; UI.armSel = SAVE.agents.length - 1;
  UI.sqTab = 'gear'; UI.slotSel = 0; UI.shopSel = null;
  store(); ui(0.6, 1.2); tStatus(agent.name + ' RECRUITED');
}
function drawRoster(t: Term, r: Rect) {
  const alive = aliveIdx(), lost = SAVE.agents.filter(a=>!a.alive);
  t.box(r, 'SQUAD');
  const end = r.y+r.h-2;
  if (lost.length) {
    const n = Math.min(lost.length, Math.max(0, end-r.y-1-alive.length*(alive.length<=5 ? 2 : 1)));
    lost.slice(lost.length-n).forEach((a,i)=>{
      t.put(r.x+2,end-n+i,a.name,{b:.65});
      t.right(r.x+r.w-2,end-n+i,a.captive?'HELD':a.fell || 'KIA',{b:.75,hue:a.captive?2:1});
    });
  }
  const two = alive.length <= 5, step = two ? 2 : 1;
  alive.forEach((i, row) => {
    const a = SAVE.agents[i], y = r.y + 1 + row * step, on = UI.armSel === i, id = 'ag' + i;
    t.region({ x: r.x + 1, y, w: r.w - 2, h: step }, id, () => { if (UI.armSel !== i) { UI.armSel = i; UI.shopSel = null; ui(); } });
    const hot = on || t.hover === id;
    t.button(r.x + 2, y, a.deploy ? '[x]' : '[ ]', 'dep' + i, () => toggleDeploy(i), { b: a.deploy ? 0.9 : 0.4 });
    t.clip({ x: r.x + 6, y, w: r.w - 8, h: step });
    t.put(r.x + 6, y, a.name, { b: hot ? 1 : 0.7, inv: on });
    if (two) t.put(r.x + 6, y + 1, a.slots.filter(Boolean).map((s) => WEAPONS[s].name).join(' ') || 'UNARMED', { b: 0.5 });
    t.clip(null);
  });
  if (alive.length < 8) drawLineAt(t, r.x + 2, r.y + r.h - 2, [btn('+ RECRUIT', 'recruit', recruit)]);
}
function drawFigure(t: Term, r: Rect, a: any) {
  t.box(r, a.callsign ? a.name+' // '+a.callsign : a.name);
  t.pixels({ x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 }, dollBitmap(lookOf(a), !UI.candidate && UI.sqTab === 'mods' ? MOD_ORDER[UI.modSel] as ModPart : undefined));
}
function drawStats(t: Term, r: Rect, a: any) {
  t.box(r, 'STATS');
  const d = agentStats(a), ir = inner(r);
  const rows: [string, string, boolean][] = [
    ['CONTRACTS', String(a.missions), false], ['KILLS', String(a.kills), false],
    ['SPEED', Math.round(d.speed * 100) + '%', d.speed > 1], ['ARMOUR', d.armor < 1 ? Math.round((1 - d.armor) * 100) + '%' : 'NONE', d.armor < 1],
    ['HACK', Math.round(d.hack * 100) + '%', d.hack > 1],
  ];
  if (a.traits?.length) {
    rows.splice(0, 2, ['JOBS / KILLS', a.missions + ' / ' + a.kills, false]);
    rows.push([a.traits[0], a.traits[1] || '', true]);
  }
  if (UI.sqTab !== 'gear') rows.push(['CARRY', recWeight(a) + ' / ' + d.cap, d.cap > CAP[0]]);
  rows.forEach(([k, v, up], i) => { if (i < ir.h) { t.put(ir.x, ir.y + i, k, { b: 0.45 }); t.right(ir.x + ir.w, ir.y + i, v, { b: up ? 1 : 0.8, hue: up ? 2 : 0 }); } });
}
const slotName = (r, i) => (i < 2 ? (r.slots[i] ? WEAPONS[r.slots[i]].name : '-- EMPTY --') : r.gear ? GEAR[r.gear].name : '-- EMPTY --');
function slotSub(r, i) {
  if (i < 2) {
    const id = r.slots[i]; if (!id) return '';
    const w = WEAPONS[id]; if (w.energy != null) return 'POWER CELL';
    const am = r.ammo[id] || { mag: 0, res: 0 };
    return Math.min(am.mag + am.res, w.mag * w.mags) + '/' + w.mag * w.mags + ' RDS';
  }
  if (!r.gear) return '';
  return GEAR[r.gear].charges ? r.charges + '/' + GEAR[r.gear].charges + ' CHARGES' : 'ONE USE';
}
const shopIds = () => (UI.slotSel < 2 ? SAVE.avail.filter((id) => WEAPONS[id] && !WEAPONS[id].npc) : Object.keys(GEAR));
function shopItem() {
  const ids = shopIds(), r = selectedRec(), cur = UI.slotSel < 2 ? r.slots[UI.slotSel] : r.gear;
  if (!UI.shopSel || !ids.includes(UI.shopSel)) UI.shopSel = cur && ids.includes(cur) ? cur : ids[0];
  return UI.slotSel < 2 ? WEAPONS[UI.shopSel] : GEAR[UI.shopSel];
}
type SquadAction = { label: string; on: (() => void) | null; project?: string };
function researchLink(id: string): SquadAction {
  if (!researchUnlocked()) return { label: 'AFTER MILITIA COMPOUND', on: null };
  const target = RESEARCH.find(p => p.id === id);
  const next = target.parent && !resDone(target.parent) && researchState().active !== id
    ? RESEARCH.find(p => p.id === target.parent) : target;
  return { label: 'RESEARCH ' + next.name.toUpperCase(), project: next.id, on: () => openProject(next) };
}
/* What the buy button does for the selected item: a label, and a handler unless it can't be done. */
const resale = (r, id) => r.loot?.includes(id) ? 0 : Math.floor((WEAPONS[id] || GEAR[id]).cost * 0.5);
function shopAction(r): SquadAction {
  const it = shopItem(), isW = UI.slotSel < 2, slot = UI.slotSel, id = UI.shopSel, cap = CAP[r.mods.arms];
  const curW = isW ? (r.slots[slot] ? WEAPONS[r.slots[slot]].w : 0) : r.gear ? GEAR[r.gear].w : 0, nw = recWeight(r) - curW + it.w;
  if (!isW && it.need && !resDone(it.need)) return researchLink(it.need);
  if ((isW && r.slots[slot] === id) || (!isW && r.gear === id)) return { label: '', on: null };
  if (isW && r.slots[1 - slot] === id) return { label: 'ALREADY IN SLOT ' + (2 - slot), on: null };
  if (nw > cap) return { label: 'TOO HEAVY // ' + nw + '/' + cap, on: null };
  const label = (it.cost ? 'BUY ' + fmt(it.cost) + ' CR' : 'TAKE') + ' // ' + (isW ? 'SLOT ' + (slot + 1) : 'GEAR');
  if (SAVE.cash < it.cost) return { label, on: null };
  return { label, on: () => {
    if (isW) {
      const old = r.slots[slot];
      SAVE.cash -= it.cost; if (old) { SAVE.cash += resale(r, old); delete r.ammo[old]; }
      r.loot = r.loot?.filter(x => x !== old && x !== id);
      r.slots[slot] = id; const fa = fullAmmo(id); if (fa) r.ammo[id] = fa;
    } else { SAVE.cash -= it.cost; if (r.gear) SAVE.cash += Math.floor(GEAR[r.gear].cost * 0.5); r.gear = id; r.charges = it.charges || 0; }
    store(); sfx('door', null, null, 0.5, 1.4); tStatus(r.name + ' // ' + it.name + (isW ? ' IN SLOT ' + (slot + 1) : ' FITTED'));
  } };
}
function drawGearTab(t: Term, c: Rect, r: any) {
  const cap = CAP[r.mods.arms], wt = recWeight(r), slot = UI.slotSel, sid = slot < 2 ? r.slots[slot] : r.gear;
  for (let i = 0; i < 3; i++) listRow(t, { x: c.x, y: c.y, w: c.w, h: 1 }, c.y + i, 'slot' + i, i === slot, (i < 2 ? 'SLOT ' + (i + 1) : 'GEAR  ').padEnd(8) + slotName(r, i), slotSub(r, i), !(i < 2 ? r.slots[i] : r.gear), 0, () => { UI.slotSel = i; UI.shopSel = null; ui(); });
  let y = c.y + 3;
  t.put(c.x + 2, y, 'CARRY', { b: 0.45 }); drawBar(t, c.x + 8, y, Math.min(22, c.w - 44), wt, cap, 0.85, wt >= cap ? 2 : 0); t.put(c.x + 9 + Math.min(22, c.w - 44), y, wt + '/' + cap, { b: 0.7 });
  const rc = sid ? (slot < 2 ? ammoCost(r, sid) : chargeCost(r)) : 0, sellV = sid ? resale(r, sid) : 0;
  let all = 0; for (const a of deployedAlive()) { for (const id of a.slots) if (id) all += ammoCost(a, id); all += chargeCost(a); }
  const acts: Line = [];
  if (sid && rc > 0) acts.push(btn('REFILL ' + fmt(rc), 'refill', SAVE.cash >= rc ? () => { SAVE.cash -= rc; if (slot < 2) refill(r, sid); else r.charges = GEAR[r.gear].charges; store(); ui(0.5); tStatus(r.name + ' // ' + (slot < 2 ? WEAPONS[sid].name + ' REFILLED' : 'DECK RECHARGED')); } : null), seg(' '));
  if (sid) acts.push(btn('REMOVE' + (sellV ? ' +' + fmt(sellV) : ''), 'sell', () => { SAVE.cash += sellV; if (slot < 2) { delete r.ammo[sid]; r.loot = r.loot?.filter(x => x !== sid); r.slots[slot] = null; } else { r.gear = null; r.charges = 0; } store(); ui(0.5); tStatus(r.name + ' // ITEM REMOVED' + (sellV ? ', ' + fmt(sellV) + ' CR BACK' : '')); }), seg(' '));
  if (all) acts.push(btn('REFILL TEAM ' + fmt(all), 'refillall', SAVE.cash >= all ? () => {
    for (const a of deployedAlive()) { for (const id of a.slots) if (id) { const k = ammoCost(a, id); if (k && SAVE.cash >= k) { SAVE.cash -= k; refill(a, id); } } const cc = chargeCost(a); if (cc && SAVE.cash >= cc) { SAVE.cash -= cc; a.charges = GEAR[a.gear].charges; } }
    store(); ui(0.6); tStatus('TEAM RESTOCKED');
  } : null));
  const aw = acts.reduce((n, s) => n + s.t.length, 0);
  if (aw > c.w - 24) y++;
  drawLineAt(t, c.x + c.w - aw, y, acts);
  y += 2;
  const ids = shopIds(), it = shopItem(), lw = t.compact ? 22 : 28, list = { x: c.x, y, w: lw, h: c.y + c.h - y };
  ids.forEach((id, i) => {
    const x = slot < 2 ? WEAPONS[id] : GEAR[id], lk = slot >= 2 && x.need && !resDone(x.need), eq = slot < 2 ? r.slots.includes(id) : r.gear === id;
    if (i < list.h) listRow(t, list, y + i, 'pick-' + id, id === UI.shopSel, x.name, eq ? 'EQUIPPED' : lk ? 'LOCKED' : x.cost ? fmt(x.cost) : 'FREE', !!lk, eq ? 2 : 0, () => { UI.shopSel = id; ui(); });
  });
  const dx = c.x + lw + 2, dw = c.w - lw - 2, icon = icons[({quietUzi:'uzi',emp:'launcher'})[UI.shopSel] || UI.shopSel], statX = dx + Math.min(26, Math.floor(dw * 0.5), dw - 18);
  if (icon) drawArt(t, icon, { x: dx, y, w: statX - dx - 1, h: 5 }, 2, true);
  const stats: [string, number, number, string][] = slot >= 2 ? [['WEIGHT', it.w, 6, String(it.w)], ...(it.charges ? [['CHARGES', it.charges, 5, String(it.charges)]] as [string, number, number, string][] : [])]
    : it.kind === 'jack' ? [['RANGE', it.range, 28, it.range + 'M'], ['CHANNEL', 1, 2, it.chan + 'S'], ['NOISE', 1, 44, 'NONE'], ['WEIGHT', it.w, 6, String(it.w)]]
    : [['DAMAGE', it.dmg * (it.pellets || 1), 160, it.dmg + (it.pellets ? 'X' + it.pellets : '')], ['RANGE', it.range, 28, it.range + 'M'], ['RATE', it.rof, 15, it.rof + '/S'], ['NOISE', it.noise, 44, it.noise + 'M'], ['WEIGHT', it.w, 6, String(it.w)]];
  const barW = Math.max(4, c.x + c.w - statX - 14);
  stats.forEach(([k, v, m, s], i) => { t.put(statX, y + i, k, { b: 0.45 }); drawBar(t, statX + 8, y + i, barW, v, m, 0.85, 2); t.right(c.x + c.w, y + i, s, { b: 0.75 }); });
  const desc = it === GEAR.deck2 && resDone('ghostDeck') ? 'All two-charge hacks are silent.' : it.desc;
  const lines = [...wrapMark(desc, dw - 1, 0.75)];
  if (slot < 2 && it.kind !== 'jack') lines.push([seg(it.energy != null ? it.energy + '% PER SHOT // RECHARGES' : it.mag + ' RDS x ' + it.mags + (it.ammo ? '   REFILL ' + fmt(it.ammo) + ' CR' : ''), 0.6)]);
  drawLines(t, { x: dx, y: y + 6, w: dw - 1, h: Math.max(1, c.y + c.h - y - 8) }, lines, 'shop');
  const act = shopAction(r);
  if (act.label) drawLineAt(t, dx, c.y + c.h - 1, [btn(act.label, act.project ? 'research-' + act.project : 'buy', act.on, true)]);
}
function buyMod(r: any, k: string) {
  const nv = r.mods[k] + 1;
  if (nv > 3 || (MOD_NEED[nv] && !resDone(MOD_NEED[nv])) || SAVE.cash < MOD_COST[nv]) return;
  SAVE.cash -= MOD_COST[nv]; r.mods[k] = nv; store(); sfx('zap', null, null, 0.6, 1.2); tStatus(r.name + ' // ' + k.toUpperCase() + ' V' + nv + ' INSTALLED');
}
/* What each version of a mod changes, for the detail pane. */
const MOD_STAT: Record<string, [string, (d: any) => string]> = {
  arms: ['CARRY', (d) => String(d.cap)],
  legs: ['SPEED', (d) => Math.round(d.speed * 100) + '%'],
  chest: ['DAMAGE TAKEN', (d) => Math.round(d.armor * 100) + '%'],
  eyes: ['RANGE', (d) => Math.round(d.range * 100) + '%'],
  heart: ['HEALING', (d) => (d.regen ? '+' + (d.regen * 100).toFixed(1) + '%/S' : 'NONE')],
  brain: ['HACK   RELAY', (d) => (Math.round(d.hack * 100) + '%').padEnd(7) + (d.relaySeconds ? d.relaySeconds + 's' : '--')],
};
const modAt = (k: string, v: number) => derive({ arms: 0, legs: 0, chest: 0, eyes: 0, heart: 0, brain: 0, [k]: v });
function modAction(r: any, k: string): SquadAction {
  const nv = r.mods[k] + 1;
  if (nv > 3) return { label: 'FULLY UPGRADED', on: null };
  if (MOD_NEED[nv] && !resDone(MOD_NEED[nv])) return researchLink(MOD_NEED[nv]);
  const label = 'INSTALL V' + nv + ' // ' + fmt(MOD_COST[nv]) + ' CR';
  return { label, on: SAVE.cash >= MOD_COST[nv] ? () => buyMod(r, k) : null };
}
function drawModsTab(t: Term, c: Rect, r: any) {
  const lw = 20, list = { x: c.x, y: c.y, w: lw, h: c.h };
  MOD_ORDER.forEach((k, i) => {
    const v = r.mods[k], y = c.y + i * 2;
    listRow(t, list, y, 'mod-' + k, UI.modSel === i, k.toUpperCase(), '', false, 0, () => { UI.modSel = i; ui(); });
    for (let n = 0; n < 3; n++) t.cell(list.x + lw - 5 + n * 2, y, '▬', n < v ? { b: 1, hue: 2 } : { b: 0.28 });
  });
  const k = MOD_ORDER[UI.modSel], dx = c.x + lw + 3, dw = c.w - lw - 3, [stat, val] = MOD_STAT[k], cur = r.mods[k];
  t.put(dx, c.y, k.toUpperCase(), { b: 1, hue: 2 });
  const blurb = wrapMark(MOD_TXT[k].split('. ')[0] + '.', dw - 1, 0.75);
  blurb.forEach((l, i) => drawLineAt(t, dx, c.y + 1 + i, l));
  const ty = c.y + 2 + blurb.length;
  t.put(dx + 9, ty, stat, { b: 0.45 });
  for (let v = 0; v <= 3; v++) {
    const y = ty + 1 + v, on = v === cur, have = v <= cur, locked = v > 0 && MOD_NEED[v] && !resDone(MOD_NEED[v]);
    const b = on ? 1 : have ? 0.55 : locked ? 0.3 : 0.75, hue: Hue = on ? 2 : 0;
    t.put(dx, y, on ? '>' : ' ', { b: 1, hue: 2 });
    t.put(dx + 2, y, v ? 'V' + v : '--', { b, hue });
    t.put(dx + 9, y, val(modAt(k, v)), { b, hue });
    t.right(dx + dw, y, on ? 'INSTALLED' : have ? '' : locked ? 'LOCKED' : fmt(MOD_COST[v]) + ' CR', { b, hue });
  }
  const a = modAction(r, k);
  drawLineAt(t, dx, c.y + c.h - 1, [btn(a.label, a.project ? 'research-' + a.project : 'install', a.on, true)]);
}
function stepLook(r: any, key: string, d: number) {
  lookOf(r);
  if (key === 'scar') r.look.scar = !r.look.scar;
  else { const a = LOOK_OPTS[key] as readonly (string | number)[]; r.look[key] = a[(a.indexOf(r.look[key]) + d + a.length) % a.length]; }
  if (r !== UI.candidate) store();
  ui(0.3, 1.2);
}
function drawLookTab(t: Term, c: Rect, r: any) {
  lookOf(r);
  LOOK_ROWS.forEach((key, i) => {
    const y = c.y + i, on = UI.lookSel === i, v = key === 'scar' ? (r.look.scar ? 'YES' : 'NO') : String(r.look[key]).toUpperCase();
    t.region({ x: c.x, y, w: c.w, h: 1 }, 'lookrow-' + key, () => { UI.lookSel = i; });
    t.put(c.x, y, on ? '>' : ' ', { b: 1, hue: 2 });
    t.put(c.x + 2, y, key.toUpperCase().padEnd(8), { b: on ? 1 : 0.5 });
    t.button(c.x + 11, y, ' < ', 'look-' + key, () => { UI.lookSel = i; stepLook(r, key, -1); }, { b: 0.75 });
    t.put(c.x + 15, y, v.padEnd(8), { b: 0.95, hue: on ? 2 : 0 });
    t.button(c.x + 24, y, ' > ', 'look+' + key, () => { UI.lookSel = i; stepLook(r, key, 1); }, { b: 0.75 });
  });
}
function drawSquad(t: Term, c: Rect) {
  const rw = 28, fw = t.compact ? c.w - rw : 28, r = selectedRec(), sh = 9;
  const [top, P] = panes(t, c, rw + fw, 22);
  const figure = { x: c.x + rw, y: c.y, w: fw, h: top.h };
  if (UI.candidate) {
    const n = UI.candidate, x = P.x, y = c.y + 2;
    const list = inner({ ...top, w: rw });
    t.box({ ...top, w: rw }, 'RECRUITS');
    UI.candidates.forEach((agent, i) => {
      const row = y + i * 4, active = agent === n;
      const kit = agent.gear || agent.slots[1];
      listRow(t, list, row, 'candidate-' + i, active, agent.name, fmt(hireCost(agent)), false, active ? 2 : 0, () => { UI.candidate = agent; ui(); });
      t.put(list.x + 2, row + 1, kit ? 'PISTOL + ' + kit.toUpperCase() : 'PISTOL', { b: 0.6 });
    });
    drawFigure(t, figure, n);
    t.box(P, 'APPEARANCE');
    drawLookTab(t, { x: x + 3, y: P.y + 2, w: 28, h: 5 }, n);
    const balance = SAVE.cash - hireCost(n);
    t.put(x + 3, c.y + c.h - 5, n.deploy ? 'ACTIVE SQUAD' : 'RESERVE', { b: 0.9, hue: 2 });
    t.put(x + 3, c.y + c.h - 3, balance < 0 ? fmt(-balance) + ' CR SHORT' : fmt(balance) + ' CR LEFT', { b: 0.8, hue: balance < 0 ? 1 : 0 });
    return;
  }
  drawRoster(t, { ...top, w: rw, h: top.h - sh });
  if (!r || !r.alive) return;
  drawStats(t, { x: c.x, y: c.y + top.h - sh, w: rw, h: sh }, r);
  drawFigure(t, figure, r);
  const ir = inner(P);
  t.box(P, 'AGENT FILE');
  let x = ir.x;
  for (const [id, label] of [['gear', 'LOADOUT'], ['mods', 'CYBORG MODS'], ['look', 'LOOK']]) x += t.button(x, ir.y, ' ' + label + ' ', 'tab-' + id, () => { UI.sqTab = id; ui(0.4, 1.2); }, { inv: UI.sqTab === id, b: UI.sqTab === id ? 1 : 0.7 }) + 1;
  const body = { x: ir.x, y: ir.y + 2, w: ir.w, h: ir.h - 2 };
  if (UI.sqTab === 'gear') drawGearTab(t, body, r);
  else if (UI.sqTab === 'mods') drawModsTab(t, body, r);
  else drawLookTab(t, body, r);
}

/* ---------------------------------------------------------------- research */
function openProject(project: typeof RESEARCH[number]) {
  UI.resSel = RESEARCH.indexOf(project);
  openPage('research'); ui();
}
function researchState() { return SAVE.res || (SAVE.res = { done: {}, active: null, left: 0 }); }
function visibleProjects() {
  const active = researchState().active;
  return RESEARCH.filter(x => !x.parent || resDone(x.parent) || resDone(x.id) || active === x.id);
}
function selectedProject() {
  const projects = visibleProjects();
  if (!projects.includes(RESEARCH[UI.resSel])) UI.resSel = 0;
  return RESEARCH[UI.resSel];
}
function researchAction(x: typeof RESEARCH[number]): { label: string; on: (() => void) | null } {
  const lab = researchState();
  if (!researchUnlocked() || lab.done[x.id] || lab.active === x.id) return { label: '', on: null };
  const label = 'FUND ' + fmt(x.cost) + ' CR';
  return { label, on: lab.active || SAVE.cash < x.cost || (x.parent && !resDone(x.parent)) ? null : () => {
    if (lab.active || lab.done[x.id] || SAVE.cash < x.cost) return;
    SAVE.cash -= x.cost; lab.active = x.id; lab.left = x.jobs;
    store(); sfx('zap', null, null, 0.6, 1.2);
  } };
}
function drawResearch(t: Term, c: Rect) {
  const [L,D] = panes(t, c, Math.min(46, Math.floor(c.w * .36)), 23);
  const lab = researchState(), x = selectedProject(), projects = visibleProjects();
  t.box(L, 'RESEARCH');
  const lr = inner(L);
  let y = lr.y;
  for (const [i, project] of projects.entries()) {
    if (i && !project.parent) y++;
    const active = lab.active === project.id;
    const branch = RESEARCH.find(p=>p.id===project.parent);
    const last = !projects.slice(i+1).some(p=>p.parent===project.parent);
    const prefix = !branch ? '' : (branch.parent?'   ':'') + (last?'└─ ':'├─ ');
    const status = resDone(project.id) ? 'DONE' : active ? 'ACTIVE' : fmt(project.cost);
    listRow(t, lr, y++, 'res-' + project.id, project === x, prefix + project.name.toUpperCase(), status, false, active ? 2 : 0, () => {
      UI.resSel = RESEARCH.indexOf(project); ui();
    });
    const hidden = RESEARCH.filter(child => child.parent === project.id && !projects.includes(child));
    if (hidden.length) {
      const kind = project.parent ? 'project' : project.id === 'loaders' ? 'weapon' : project.id === 'firmware' ? 'deck upgrade' : 'augmentation';
      t.put(lr.x + (project.parent?5:2), y++, '└─ ' + hidden.length + ' ' + kind + (hidden.length === 1 ? '' : 's'), { b: 0.5 });
    }
  }
  const active = RESEARCH.find(p => p.id === lab.active);
  const row = lr.y + lr.h - 2;
  if (active && y <= row) {
    t.put(lr.x, row, active.name.toUpperCase(), { b: 0.9, hue: 2 });
    t.right(lr.x + lr.w, row, lab.left + (lab.left === 1 ? ' MISSION LEFT' : ' MISSIONS LEFT'), { b: 0.7 });
    if (active.jobs > 1) drawBar(t, lr.x, row + 1, lr.w, active.jobs - lab.left, active.jobs, 0.85, 2);
  }
  t.box(D, x.name.toUpperCase());
  const ir = inner(D), icon = icons[x.icon];
  if (icon) drawArt(t, icon, { x: ir.x, y: ir.y, w: Math.min(40, ir.w), h: 9 }, 2, true);
  const lines = wrapMark(x.desc, ir.w - 1, 0.85);
  if (!resDone(x.id) && active !== x) lines.push([], [seg(x.jobs + (x.jobs === 1 ? ' MISSION' : ' MISSIONS'), 0.65)]);
  drawLines(t, { x: ir.x, y: ir.y + 10, w: ir.w - 1, h: ir.h - 12 }, lines, 'res');
  const a = researchAction(x);
  if (a.label) drawLineAt(t, ir.x, ir.y + ir.h - 1, [btn(a.label, 'fund', a.on, true)]);
}

/* ---------------------------------------------------------------- system */
function logOut() { store(); ui(); UI.fileSel = saveFile; UI.glide = false; go('select'); }
function wipeCampaign() {
  if (!UI.wipeArm) { UI.wipeArm = 1; return; }
  setSAVE(freshSave()); store(); planDefReset(); tStatus('NEW CAMPAIGN STARTED', 'warn'); openPage('contracts');
}
function drawSystem(t: Term, c: Rect) {
  const [L,D] = panes(t, c, Math.min(46, Math.floor(c.w * .36)), 15);
  t.box(L, 'SETTINGS');
  const ir = inner(L), PH = Object.keys(PALETTES);
  const row = (i: number, label: string, value: string, on: () => void, id: string) => { t.put(ir.x, ir.y + i, label, { b: 0.5 }); t.button(ir.x + 13, ir.y + i, ' ' + value + ' ', id, on, { b: 0.85 }); };
  row(0, 'SOUND', AU.on ? 'ON' : 'OFF', () => { setSound(!AU.on); if (AU.on) playMusic('theme', 1.5); }, 'set-sound');
  row(1, 'PHOSPHOR', prefs.phosphor.toUpperCase(), () => { prefs.phosphor = PH[(PH.indexOf(prefs.phosphor) + 1) % PH.length]; applyPhosphor(); savePrefs(); ui(); }, 'set-phosphor');
  row(2, 'CRT', Math.round(prefs.crt * 100) + '%', () => { prefs.crt = prefs.crt >= 0.6 ? 0 : Math.round((prefs.crt + 0.15) * 100) / 100; savePrefs(); ui(); }, 'set-crt');
  row(3, 'FIELD TIPS', SAVE.tipsOn === false ? 'OFF' : 'ON', () => { SAVE.tipsOn = SAVE.tipsOn === false; store(); ui(); }, 'set-tips');
  drawLineAt(t, ir.x, ir.y + 5, [btn('REPLAY TIPS', 'set-tipr', () => { SAVE.tips = { replayCompound: true }; SAVE.tipsOn = true; store(); tStatus('FIELD TIPS WILL SHOW AGAIN'); })]);
  drawLineAt(t, ir.x, ir.y + 6, [btn('COMBAT SIMULATOR', 'set-sim', openCombatSim)]);
  drawLineAt(t, ir.x, ir.y + ir.h - 3, [btn('LOG OUT', 'logout', logOut)]);
  drawLineAt(t, ir.x, ir.y + ir.h - 1, [UI.wipeArm ? { ...btn('CLICK AGAIN TO WIPE ' + FILE_NAMES[saveFile], 'wipe', wipeCampaign), s: { b: 1, hue: 1, inv: true } } : btn('NEW CAMPAIGN', 'wipe', wipeCampaign)]);
  t.box(D, 'FIELD MANUAL');
  const mr = inner(D), lines: Line[] = [];
  for (const [k, v] of MANUAL) {
    if (!k) lines.push([]);
    else wrapMark(v, mr.w - 12, 0.8).forEach((l, i) => lines.push([{ ...seg(i ? '' : k, 0.95, 2), x: 0 }, { t: '', x: 11 }, ...l]));
  }
  drawLines(t, { x: mr.x, y: mr.y, w: mr.w - 1, h: mr.h }, lines, 'man');
}

/* ---------------------------------------------------------------- debrief */
function drawDebrief(t: Term, c: Rect) {
  const D = DEBRIEF; if (!D) { openPage('contracts'); return; }
  const win = D.res === 'win', [A,B] = panes(t, c, Math.floor(c.w / 2), D.rows.length + 4);
  t.box(A, D.title.toUpperCase(), { b: 0.6, hue: win ? 2 : 1 });
  const a = inner(A);
  t.put(a.x, a.y, D.sub.toUpperCase(), { b: 0.5 });
  D.rows.forEach((x, i) => { t.put(a.x, a.y + 2 + i, String(x[0]).toUpperCase(), { b: 0.5 }); t.right(a.x + a.w, a.y + 2 + i, String(x[1]), { b: 0.9 }); });
  t.box(B, 'LEDGER');
  const b = inner(B), lines: Line[] = [];
  const amt = (v: number, unit = '') => (v > 0 ? '+' : '') + fmt(v) + unit;
  const row = (k: string, v: string, neg = false, br = 0.85) => { const room = b.w - v.length - 1, ws = wrapMark(k.toUpperCase(), room, 0.6); ws.forEach((l, i) => lines.push(i === ws.length - 1 ? [...l, { ...seg(v, br, neg ? 1 : 0), x: b.w - v.length - 1 }] : l)); };
  for (const x of D.ledger) row(String(x[0]), x[1] ? amt(x[1]) : x[2] ? fmt(x[2]) : '', x[1] < 0, x[1] ? .85 : .3);
  lines.push([]);
  row('NET', amt(D.total, ' CR'), D.total < 0, 1);
  row('ACCOUNT', fmt(SAVE.cash) + ' CR', false, 1);
  lines.push([], ...wrapMark(D.text, b.w - 1, 0.75));
  drawLines(t, { x: b.x, y: b.y, w: b.w - 1, h: b.h }, lines, 'deb');
}
function retryDebrief() {
  if (!DEBRIEF?.retry) return;
  const checkpoint = DEBRIEF.retry;
  DEBRIEF = null;
  planDef = checkpoint.def;
  UI.page = 'contracts';
  restartMission(checkpoint);
  glCanvas.focus();
}
// Back to the company as it was before the contract, with the contract still picked.
function refitDebrief() {
  const { company, def } = DEBRIEF.retry;
  setSAVE(structuredClone(company)); store();
  DEBRIEF = null; planDef = def; ui(); openPage('squad');
}
function continueDebrief() {
  if (practice) { location.replace(location.pathname); return; }
  if (DEBRIEF?.retry) store();
  if (DEBRIEF?.res==='win') { UI.conSel=null; UI.scroll.con=0; }
  DEBRIEF = null; ui(); openPage('contracts'); }

/* ---------------------------------------------------------------- the frame */
function draw(t: Term, now: number) {
  t.palette = PALETTES[prefs.phosphor] || PALETTES.teal; t.crt = prefs.crt; t.glitch = 0;
  t.power = REDUCED ? 1 : Math.min(1, (now - UI.powerT) / 450);
  if (UI.screen === 'title') return drawTitle(t, now);
  if (UI.screen === 'login') return drawLogin(t, now);
  if (UI.screen === 'select') return drawSelect(t, now);
  drawChrome(t, now);
  const c = contentRect(t);
  ({ contracts: drawContracts, squad: drawSquad, research: drawResearch, system: drawSystem, debrief: drawDebrief })[UI.page](t, c, now);
}
export const term = new Term($('#glass'), $('#crt'), draw);
term.onPress = wake;
applyPhosphor();

export function showTerminal(p) {
  $('#hud').hidden = true;
  const was = $('#termS').hidden;
  $('#termS').hidden = false;
  if (was) { term.resize(); UI.powerT = performance.now(); }
  UI.screen = 'page';
  if (planDef && !contractUnlocked(planDef)) planDef = null;
  openPage(p || UI.page);
  playMusic('theme', 1.5);
}
export function openPage(p) {
  if (p === 'research' && !researchUnlocked()) {
    tStatus('COMPLETE MILITIA COMPOUND TO UNLOCK RESEARCH', 'warn');
    return;
  }
  UI.candidate = null;
  if (UI.page !== p) UI.wipeArm = 0;
  if (p === 'contracts') plotted = null;
  UI.page = p; UI.cmd = '';
}
/* Skips straight to the file select. */
export function skipBoot() { UI.glide = false; go('select'); }
export const termShown = () => !$('#termS').hidden;
export { UI as termUI };

/* ---------------------------------------------------------------- keyboard and commands */
function primaryAction() {
  if (UI.candidate) { hire(); return; }
  if (UI.page === 'debrief') return DEBRIEF?.retry ? retryDebrief() : continueDebrief();
  if (UI.page === 'contracts') { const a = nextStep().on; if (a) a(); return; }
  if (UI.page === 'research') { const a = researchAction(selectedProject()); if (a.on) a.on(); return; }
  if (UI.page === 'squad') {
    const r = selectedRec(); if (!r) return;
    if (UI.sqTab === 'gear') { const a = shopAction(r); if (a.on) a.on(); }
    else if (UI.sqTab === 'mods') { const a = modAction(r, MOD_ORDER[UI.modSel]); if (a.on) a.on(); }
  }
}
function moveList(d: number) {
  if (UI.candidate) { UI.lookSel = clamp(UI.lookSel + d, 0, LOOK_ROWS.length - 1); return; }
  if (UI.page === 'contracts') {
    const contracts = visibleContracts(), i = contracts.indexOf(currentContract(contracts));
    UI.conSel = contracts[clamp(i + d, 0, contracts.length - 1)];
    UI.scroll.con = 0;
  }
  else if (UI.page === 'research') {
    const projects = visibleProjects(), i = projects.indexOf(selectedProject());
    UI.resSel = RESEARCH.indexOf(projects[clamp(i + d, 0, projects.length - 1)]);
  }
  else if (UI.page === 'squad') {
    if (UI.sqTab === 'gear') { const ids = shopIds(); shopItem(); UI.shopSel = ids[clamp(ids.indexOf(UI.shopSel) + d, 0, ids.length - 1)]; }
    else if (UI.sqTab === 'mods') UI.modSel = clamp(UI.modSel + d, 0, MOD_ORDER.length - 1);
    else UI.lookSel = clamp(UI.lookSel + d, 0, LOOK_ROWS.length - 1);
  }
}
function moveSide(d: number) {
  if (UI.candidate) { stepLook(UI.candidate, LOOK_ROWS[UI.lookSel], d); return; }
  if (UI.page !== 'squad') return;
  if (UI.sqTab === 'look') { const r = selectedRec(); if (r) stepLook(r, LOOK_ROWS[UI.lookSel], d); return; }
  const a = aliveIdx(); if (!a.length) return;
  UI.armSel = a[(a.indexOf(UI.armSel) + d + a.length) % a.length]; UI.shopSel = null;
}
function runCommand(raw: string) {
  const [c, arg] = raw.trim().toLowerCase().split(/\s+/);
  if (!c) return;
  if (UI.candidate) { if (c === 'hire') hire(); else if (c === 'cancel') cancelRecruit(); else if (PAGES.includes(c)) openPage(c); return; }
  UI.msg = ''; UI.msgHue = 0;
  if (UI.page === 'debrief') { if (c === 'continue') continueDebrief(); else if (c === 'restart') retryDebrief(); return; }
  const agent = SAVE.agents.findIndex((a) => a.alive && a.name.toLowerCase() === (c === 'mark' ? arg : c));
  if (PAGES.includes(c)) { ui(0.4, 1.4); openPage(c); }
  else if (c === 'mark' && agent >= 0) { toggleDeploy(agent); openPage('squad'); }
  else if (agent >= 0) { UI.armSel = agent; UI.shopSel = null; openPage('squad'); }
  else if (c === 'deploy') deploy();
  else if (c === 'select' || c === 'pick' || c === 'buy' || c === 'fund') primaryAction();
  else if (c === 'gear' || c === 'loadout' || c === 'mods' || c === 'look') { UI.sqTab = c === 'loadout' ? 'gear' : c; openPage('squad'); }
  else if (c === 'refill') term.click('refillall');
  else if (c === 'recruit') { openPage('squad'); recruit(); }
  else if (c === 'sound') { setSound(!AU.on); if (AU.on) playMusic('theme', 1.5); tStatus('SOUND ' + (AU.on ? 'ON' : 'OFF')); }
  else if (c === 'phosphor' && PALETTES[arg]) { prefs.phosphor = arg; applyPhosphor(); savePrefs(); }
  else if (c === 'logout') logOut();
  else if (c === 'sim') openCombatSim();
  else if (c === 'help') tStatus(availablePages().join(' ').toUpperCase() + ' // SELECT DEPLOY MARK BUY GEAR MODS LOOK REFILL SOUND LOGOUT');
  else tStatus('UNKNOWN COMMAND: ' + c.toUpperCase() + ' // TRY HELP', 'bad');
}
window.addEventListener('keydown', (e) => {
  if (!termShown() || e.metaKey || e.ctrlKey || e.altKey) return;
  if ($('#simTool') && !$('#simTool').hidden) return;
  wake();
  if (UI.screen === 'title') { advanceTitle(); return; }
  if (UI.screen === 'login') { finishLogin(); return; }
  if (UI.screen === 'select') {
    if (/^[1-3]$/.test(e.key)) enterFile(+e.key - 1);
    else if (e.key === 'ArrowDown') UI.fileSel = Math.min(SAVE_FILES - 1, UI.fileSel + 1);
    else if (e.key === 'ArrowUp') UI.fileSel = Math.max(0, UI.fileSel - 1);
    else if (e.key === 'Enter') enterFile(UI.fileSel);
    return;
  }
  const locked = UI.page === 'debrief', scrollKey = { contracts: 'con', squad: 'shop', research: 'res', system: 'man', debrief: 'deb' }[UI.page];
  if (e.key === 'Enter') { if (e.repeat) return; const c = UI.cmd; UI.cmd = ''; if (c.trim()) runCommand(c); else primaryAction(); return; }
  if (e.key === 'Backspace') { UI.cmd = UI.cmd.slice(0, -1); return; }
  if (e.key === 'Escape') { UI.cmd = ''; if (UI.candidate) cancelRecruit(); return; }
  if (e.key === 'PageDown' || e.key === 'PageUp') { UI.scroll[scrollKey] = Math.max(0, (UI.scroll[scrollKey] || 0) + (e.key === 'PageDown' ? 6 : -6)); return; }
  if (e.key === 'Tab') { e.preventDefault(); if (UI.candidate) { UI.candidate = UI.candidates[(UI.candidates.indexOf(UI.candidate) + 1) % UI.candidates.length]; ui(); return; } if (UI.page === 'squad') { const tabs = ['gear', 'mods', 'look']; UI.sqTab = tabs[(tabs.indexOf(UI.sqTab) + (e.shiftKey ? 2 : 1)) % 3]; ui(0.4, 1.2); } return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); moveList(e.key === 'ArrowDown' ? 1 : -1); return; }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { moveSide(e.key === 'ArrowRight' ? 1 : -1); return; }
  if (locked) return;
  const page = availablePages()[Number(e.key) - 1];
  if (!UI.cmd && page) { ui(0.4, 1.4); openPage(page); return; }
  if (e.key === ' ' && !UI.cmd) { e.preventDefault(); if (UI.page === 'squad' && !UI.candidate && selectedRec()) toggleDeploy(UI.armSel); return; }
  if (e.key.length === 1 && UI.cmd.length < 60) UI.cmd += e.key;
});
