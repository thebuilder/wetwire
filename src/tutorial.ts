import { $, clamp, portraitPhone } from './core';
import { SAVE, store } from './campaign';
import { DPR, SH, SW, camT, toScreen } from './engine';
import { squadCenter } from './sim';
import { MS, agents, hackJob, hackOn, missionT, people, selected, stats, target } from './setup';
import { paused, setPause } from './tactical';
import { deckAgent, jeepUnavailable } from './wetwire';

const touch = matchMedia('(pointer:coarse)');
const lesson = $('#lesson');
let marked: HTMLElement | null = null;

const lead = $('#lessonPath');
const terminal = $('#lessonEnd');

// Look for a short, unobstructed lead in the rotated game's coordinate space.
const panels = '#squadP, #contractP, #touchZoom, #bMenu, #scanW, #bPause, #bHack, #recall, #wirePanel, #wireCard, #wireTip, .wirePin';
const onScreen = (p): number[] => toScreen(p.x,1,p.z,[]).map(v=>v/DPR);
// The guard to deal with has to be in view, clear of the HUD.
function showGuard(guard) {
  const [x,y] = onScreen(guard), w = SW/DPR, h = SH/DPR;
  const covered = Array.from(document.querySelectorAll('#squadP, #contractP, #scanW, #missionControls')).map(el=>el.getBoundingClientRect())
    .some(r=>r.width && x>r.left-30 && x<r.right+30 && y>r.top-40 && y<r.bottom+40);
  if (!covered && x>50 && x<w-50 && y>60 && y<h-120) return;
  const [ax,az] = squadCenter();
  camT.set(guard.x+(ax-guard.x)*.25,0,guard.z+(az-guard.z)*.25);
}
function connectLesson(control: HTMLElement) {
  const app = $('#app'), w = app.clientWidth, h = app.clientHeight;
  const rect = (el: Element) => el.getBoundingClientRect();
  const host = control.closest(panels) || control;
  const frame = rect(host), target = rect(control);
  const cx = (target.left+target.right)/2, cy = (target.top+target.bottom)/2;
  const obstacles = Array.from(document.querySelectorAll(panels+', #bCar, .wirePin:is(.named,[data-guide]) span'))
    .filter(el=>el!==host).map(rect).filter(r=>r.right>r.left && r.bottom>r.top);
  const guard = MS.tutorial?.guard;
  if (guard && paused && !hackOn) {
    const [x,y] = onScreen(guard);
    obstacles.push(new DOMRect(x-45,y-50,90,100));
  }
  const siblings = Array.from(host.querySelectorAll('button'))
    .filter(b=>!control.contains(b)).map(rect).filter(r=>r.right>r.left && r.bottom>r.top);
  const width = lesson.offsetWidth, height = lesson.offsetHeight;
  // Leave the street immediately above the squad clear for movement and boarding.
  const gap = portraitPhone.matches && host.id==='squadP' ? Math.round(h*.33) : h<=500 ? 24 : 48;
  const margin = h<=350 ? 6 : 10;
  let best = Infinity, path = '', end = '', left = 0, top = 0;
  // Approach the edge of a grouped panel in line with its highlighted control.
  // Never run the lead through the other buttons or labels inside that panel.
  for (const [sx,sy] of [[1,0],[-1,0],[0,-1],[0,1]]) {
    const tx = sx ? (sx>0 ? frame.right : frame.left)+sx*6 : cx;
    const ty = sy ? (sy>0 ? frame.bottom : frame.top)+sy*6 : cy;
    const inset = Math.hypot(tx-cx,ty-cy) - (sx ? target.right-target.left : target.bottom-target.top)/2;
    for (const shift of [0,-.39,.39]) {
      const x = Math.round(clamp(tx-width/2+sx*(width/2+gap)+shift*width*sy,margin,w-width-margin));
      const y = Math.round(clamp(ty-height/2+sy*(height/2+gap)+shift*height*sx,margin,h-height-margin));
      const u = sx ? (sx>0 ? x : x+width) : clamp(tx,x+12,x+width-12);
      const v = sy ? (sy>0 ? y : y+height) : clamp(ty,y+10,y+height-10);
      if ((u-tx)*sx+(v-ty)*sy<10) continue;
      const line = {left:Math.min(u,tx)-2, right:Math.max(u,tx)+2, top:Math.min(v,ty)-2, bottom:Math.max(v,ty)+2};
      let score = inset+Math.hypot(u-tx,v-ty)+Math.abs(shift)*10;
      // In tight spaces a lead to the far edge can point at a neighbouring
      // button (e.g. Back beside Lock Jeep). Keep just the brackets then.
      let blocked = siblings.some(r=>Math.min(cx,tx)<r.right && Math.max(cx,tx)>r.left &&
        Math.min(cy,ty)<r.bottom && Math.max(cy,ty)>r.top);
      for (const r of obstacles) {
        const overlap = Math.max(0,Math.min(x+width,r.right+6)-Math.max(x,r.left-6)) *
                        Math.max(0,Math.min(y+height,r.bottom+6)-Math.max(y,r.top-6));
        if (overlap) score += 1e4+overlap;
        if (line.left<r.right && line.right>r.left && line.top<r.bottom && line.bottom>r.top) blocked = true;
      }
      if (blocked) score+=1000;
      if (score>=best) continue;
      best=score; left=x; top=y;
      path = blocked ? '' : `M${Math.round(u)} ${Math.round(v)} L${Math.round(tx)} ${Math.round(ty)}`;
      end = `translate(${Math.round(tx)} ${Math.round(ty)})`;
    }
  }
  const position = `translate(${left}px, ${top}px)`;
  if (lesson.style.transform!==position) lesson.style.transform=position;
  if (lead.getAttribute('d')!==path) {
    lead.setAttribute('d',path);
    terminal.style.display=path ? '' : 'none';
    terminal.setAttribute('transform',end);
  }
}

// Keep the actual controls live, including network pins that move with the camera.
function cue(message = '', focus?: string) {
  const el = focus ? $(focus) : null;
  if (marked !== el) {
    marked?.removeAttribute('data-guide');
    el?.setAttribute('data-guide', '');
    marked = el;
  }
  if (!message || (focus && !el)) {
    if (!lesson.hidden) lesson.hidden = true;
    return;
  }
  if (lesson.firstElementChild.textContent !== message) lesson.firstElementChild.textContent = message;
  if (lesson.hidden) lesson.hidden = false;
  lesson.classList.toggle('untargeted', !el);
  if (el) return connectLesson(el);

  // Ground taps have no HUD target. Leave the street and agents unobstructed.
  const bottom = (id: string) => $(id).getBoundingClientRect().bottom;
  const edge = Math.max(bottom('#contractP'), bottom(portraitPhone.matches ? '#scanW' : '#squadP'));
  lesson.style.transform = `translate(-50%, ${Math.round(edge)+12}px)`;
}

function pauseForLesson() {
  if (paused) return;
  setPause(true);
  MS.tutorial.autoPaused = true;
}

export function startTutorial(guided: boolean) {
  cue();
  if (!guided || MS.def.id !== 'compound' || SAVE.tipsOn === false || SAVE.tips?.compound) return;
  if (SAVE.done.compound && !SAVE.tips?.replayCompound) return;
  MS.tutorial = { moved:false, contact:false, wired:false, networkDone:false, autoPaused:false };
}

export function endTutorial(remember: boolean) {
  if (!MS.tutorial) return;
  if (remember) {
    SAVE.tips ??= {};
    SAVE.tips.compound = SAVE.tips.start = 1;
    delete SAVE.tips.replayCompound;
    store();
  }
  MS.tutorial = null;
  cue();
}

$('#skipLesson').onclick = () => {
  const resume = MS.tutorial?.autoPaused;
  endTutorial(true);
  if (resume) setPause(false);
};

function networkLesson() {
  const a = deckAgent();
  if (!a || a.inCar) return cue();
  if (a.jackTo || hackJob) {
    return paused ? cue(hackJob ? 'Resume to upload.' : 'Resume to connect.', '#bPause') : cue();
  }
  if (MS.wirePreview) return $('#wireLink').disabled ? cue() : cue('One agent stays at the uplink.', '#wireLink');
  if (MS.wireNode) {
    if ($('#wireExecute').disabled) return cue();
    return cue('Hacks spend deck charges.', '#wireExecute');
  }
  if (!a.link) return cue('Select an uplink to see its connections.', '[data-wire="uplink"]');
  if (stats.hacks || !a.charges) return cue('Free your agent.', '#wireDrop');
  if (!jeepUnavailable() && $('[data-wire="fleet"]')) return cue('Select Jeep Lock.', '[data-wire="fleet"]');
  return cue('Follow a line to a device.', '.wirePin.source');
}

export function tutorialTick() {
  const guide = MS.tutorial;
  if (!guide) return;
  if (hackOn) {
    guide.wired = true;
    return guide.networkDone ? cue() : networkLesson();
  }
  const live = agents.filter(a => !a.dead);
  const linked = live.some(a => a.link || a.jackTo);
  if (stats.hacks && !linked) guide.networkDone = true;
  if (MS.objs[0].st === 'fail') return cue();
  if (MS.objs[0].st !== 'open') {
    if (linked) return cue('Unlink before heading back.', '#recall');
    return cue('Bring every survivor back to the van.', '#scanW');
  }
  const ordered = live.some(a => a.orders?.length || a.inCar);
  const grouped = selected.size >= live.length;
  const regroup = () => cue(touch.matches ? 'Tap Squad to select everyone.' : 'Press 0 to select everyone.', touch.matches ? '#bAll' : '#squad');
  if (ordered || linked || guide.wired || stats.shots) guide.moved = true;
  // Give the player time to react once, before suspicion becomes an alarm.
  const wise = guide.contact ? null : people.filter(p => !p.dead && p.fac === 'corp' && !p.check && p.sus > .3).sort((p, q) => q.sus - p.sus)[0];
  if (!guide.contact && (MS.firstAlert || wise)) {
    guide.contact = true;
    guide.guard = wise;
    if (!stats.shots && !live.some(a => a.inCar || a.ftarget)) {
      guide.beforeContact = new Map(live.map(a => [a, a.orders?.at(-1)]));
      if (wise) showGuard(wise);
      pauseForLesson();
    }
  }
  if (!guide.moved && !guide.contact) {
    if (!grouped) return regroup();
    if (touch.matches) return cue('Tap the ground to move.');
    return cue('Click to move.\nDouble-click to run.', '#squad');
  }
  if (paused) {
    // Both replacing a route and appending a waypoint count as a response.
    if (guide.autoPaused && guide.beforeContact && live.every(a => a.orders?.at(-1) === guide.beforeContact.get(a))) {
      if (touch.matches) return cue('Tap a guard to attack.');
      return cue('Right-click a guard to attack, or move away.', '#tierName');
    }
    const waypoint = !guide.contact && !touch.matches && live.some(a => a.orders?.length === 1 && a.orders[0].kind === 'move');
    if (!guide.autoPaused && !waypoint) return cue();
    return cue(waypoint ? 'Shift-click to queue.\nResume to move.' : 'Resume to carry out orders.', '#bPause');
  }
  if (linked && !hackJob && !guide.networkDone) return cue('Unlink to free your agent.', '#recall');
  if (guide.contact || target.alerted) return cue();
  if (!grouped && !ordered) return regroup();
  if (!guide.wired && missionT < 12 && deckAgent()?.charges && !jeepUnavailable()) {
    return cue('Wetwire can disable the getaway jeep.', '#bHack');
  }
  cue();
}
