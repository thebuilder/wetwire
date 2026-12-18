import { $ } from './core';
import { camT, DPR, overviewPan, sfx, toScreen, SW, SH } from './engine';
import { WORLD } from './world_head';
import { MS, hackJob, hackOn, hackT, state, target, time } from './setup';
import { hackables, orderJack, say, startHack, uplinkAgent } from './sim';
import { paused } from './tactical';
import { deckAgent, device, mobile, deviceName, rangePreview, routeTo, effectPreview, hackEstimate, inspectHack, intercept, type Program, programName, programs, distance, MANIFEST_TTL, RELAY_RANGE, RELAY_TTL, TRACE } from './wetwire';
import { freeAgent, setHack } from './commands';


export function pickWire(x: number, y: number, nodes, touch = false) {
  let best = null, radius = (touch ? 26 : 17) * DPR;
  const check = (n) => {
    const [sx,sy] = toScreen(n.x,n.y,n.z,[]);
    const d = Math.hypot(sx-x, sy-y);
    if (d < radius) { radius = d; best = n; }
  };
  for (const u of WORLD.uplinks) check({uplink:u, x:u.x,y:1.2,z:u.z});
  for (const node of nodes) check(node);
  return best;
}

// A tap inspects a circuit. Only Connect moves an agent, and only the
// program action spends charges. Preview uses the same routes as the upload.
export function networkSource() {
  const agent = deckAgent();
  return MS.wirePreview || agent?.jackTo || agent?.link;
}

function previewUplink(n) {
  if (MS.wirePreview && routeTo(n, MS.wirePreview)) return MS.wirePreview;
  return WORLD.uplinks.filter(u=>!(u.burn > 0) && routeTo(n,u))
    .sort((a,b)=>distance(a,device(n))-distance(b,device(n)))[0];
}

function sentence(label:string) {
  return label.slice(0,1) + label.slice(1).toLowerCase().replace(/\b(iff|vtol)\b/g, s=>s.toUpperCase());
}

function hoverEffect(n, hub:boolean, program:Program) {
  if (hub) return [sentence(n.label), n.r+'m range'];
  if (program==='splice') return ['Extend range '+RELAY_RANGE+'m for', RELAY_TTL+'s'];
  if (n.type==='crane') return ['Unload case within', MANIFEST_TTL+'s'];
  const [effect,value] = effectPreview(n,program);
  return [n.type==='grid' ? 'Stop traffic for' : sentence(effect), value];
}

function showCost(el:HTMLElement, amount:number, status = '') {
  const cells = String(amount);
  if (el.dataset.cells !== cells) el.dataset.cells = cells;
  text(el,status || amount + (amount === 1 ? ' charge' : ' charges'));
}

export function describePin(n, hub:boolean) {
  const a = deckAgent();
  const u = hub ? n : (a?.link || a?.jackTo) ? networkSource() : previewUplink(n);
  const runner = u && (u.agent || (a?.jackTo === u ? a : uplinkAgent(u)));
  let cost = '', cells = 0, short = false, trace = '', danger = false;
  const program = programs(n)[0];
  const [effect,value] = hoverEffect(n,hub,program);
  if (u?.burn > 0) cost = 'Offline '+Math.ceil(u.burn)+'s';
  else if (!u || !hub && !routeTo(n,u)) cost = 'Out of range';
  else if (!runner) cost = a ? 'Exit vehicle' : 'No deck';
  else if (hub) cost = u.agent ? 'Connected' : sentence(runner.name)+' · '+Math.ceil(distance(runner,u))+'m';
  else {
    const stats = hackEstimate(n,program,runner,u);
    if (stats.error) {
      cost = sentence(stats.error);
      short = runner.charges < stats.cost;
    } else {
      cells = stats.cost;
      danger = stats.peak >= TRACE.alert;
      trace = stats.peak >= TRACE.burn ? 'Link burns' : '+'+Math.round(stats.rate*stats.dur)+'% trace';
    }
  }
  text($('#wireTipEffect'),effect);
  text($('#wireTipValue'),value);
  showCost($('#wireTipCost'),cells,cost);
  $('#wireTipCost').classList.toggle('short',short);
  text($('#wireTipTrace'),trace);
  $('#wireTipTrace').classList.toggle('danger',danger);
}

function frameNode(n) {
  const at = device(n), [x,y] = toScreen(at.x,n.y ?? 1.2,at.z,[]);
  if (n.type === 'crane' || x < 128*DPR || x > SW-150*DPR || y < 110*DPR || y > SH-155*DPR)
    camT.set(at.x,0,at.z);
}

export function selectWire(n) {
  if (state !== 'play' || !hackOn || hackJob) return;
  const a = deckAgent();
  MS.morePrograms = false;
  MS.wireNode = MS.pendingDevice = MS.wireAnchor = null;
  if (n?.uplink) {
    const u = n.uplink;
    if (u.agent) MS.wireSource = u;
    MS.wirePreview = u.agent || a?.jackTo === u ? null : u;
    frameNode(u);
  } else if (n && a?.jackTo && routeTo(n,a.jackTo)) {
    MS.wirePreview = null;
    MS.pendingDevice = n;
  } else if (n && !a?.link && !a?.jackTo) {
    const u = previewUplink(n);
    MS.wirePreview = u;
    if (u) {
      MS.pendingDevice = n;
      frameNode(u);
    } else {
      MS.wireNode = n;
      MS.program = programs(n)[0];
    }
  } else {
    MS.wirePreview = null;
    MS.wireNode = n;
    MS.program = n ? programs(n)[0] : 'run';
    if (n) {
      frameNode(n);
      // A moving car must not pull the confirm button away from a click.
      if (mobile(n)) MS.wireAnchor = {x:n.ref.x, y:n.y, z:n.ref.z};
    }
  }
  if (n) sfx('ui', null, null, .4);
  wireTick();
}

export function plan() {
  if (hackJob) return hackJob;
  const n = MS.wireNode;
  if (!n) return null;
  return inspectHack(n, MS.program, deckAgent()?.link);
}

function release() {
  const a = deckAgent();
  if (!a?.link && !a?.jackTo) return;
  freeAgent(a); a.path = null; a.linkT = 0;
  MS.wireNode = MS.wirePreview = MS.pendingDevice = MS.followLink = null;
  say(a.name + ' // DISCONNECTED', '');
  wireTick();
}
export function executeWire() {
  if (!hackOn || state !== 'play') return;
  if (hackJob) { release(); return; }
  if (MS.wirePreview) { connect(); return; }
  if (MS.wireNode) startHack(MS.wireNode, MS.program, deckAgent()?.link);
  wireTick();
}
$('#wireBack').onclick = () => selectWire(null);
$('#wireMore').onclick = () => { MS.morePrograms = !MS.morePrograms; wireTick(); };
$('#wireExecute').onclick = executeWire;
function handoff() {
  if (MS.def.id === 'compound') return MS.jeepLocked;
  return MS.def.id === 'courier' && (MS.manifest || MS.transfer || MS.caseDropped || MS.courierOut);
}
$('#wireDrop').onclick = () => {
  const leave = handoff() && !!deckAgent()?.link;
  release();
  if (leave) setHack(false);
};
function connect() {
  const u = MS.wirePreview;
  if (!u || hackJob || u.burn > 0) return;
  orderJack(u);
  const a = deckAgent();
  if (a?.jackTo !== u) return;
  MS.wirePreview = MS.wirePan = null;
  if (MS.def.id === 'courier' || MS.def.id === 'compound') a.run = true;
  MS.followLink = camT.clone();
  wireTick();
}
$('#wireLink').onclick = connect;

export function followLink() {
  if (!MS || (!hackOn && !MS.wirePan)) return;
  // A drag, keyboard pan or explicit focus takes control immediately.
  if (MS.wirePan && !camT.equals(MS.wirePan.last)) MS.wirePan = null;
  const a = deckAgent();
  if (MS.wireOpening) {
    MS.wireOpening = false;
    const compound = MS.def.id === 'compound' && !MS.jeepLocked && MS.objs[0]?.st === 'open';
    if ((compound || MS.def.id === 'courier' && !handoff()) && a && !a.link && !a.jackTo) {
      const hub = WORLD.uplinks.find(u=>u.label===(compound ? 'ROADSIDE JUNCTION' : 'QUAY RD'));
      if (hub && (!compound || distance(a,hub)<40)) {
        MS.wirePreview = hub;
        const view = camT.clone().set(hub.x+(compound ? 6 : -5),0,hub.z+(compound ? -13 : 6));
        MS.wirePan ??= { origin:camT.clone(), view, last:camT.clone() };
      }
    }
    wireTick();
  }
  const pan = MS.wirePan;
  if (pan) {
    const t = MS.def.id === 'courier' ? overviewPan(hackT) : hackT;
    camT.lerpVectors(pan.origin, pan.view, t);
    pan.last.copy(camT);
    if (!hackOn && hackT === 0) MS.wirePan = null;
  }
  if (!hackOn) return;
  if (a?.link && MS.pendingDevice && !MS.wirePreview) {
    MS.followLink = null;
    selectWire(MS.pendingDevice);
    return;
  }
  const last = MS.followLink;
  if (!last) return;
  if (!a || !camT.equals(last)) { MS.followLink = null; return; }
  const u = a.jackTo || a.link;
  if (u) {
    // Keep the destination and the runner together until the link opens.
    camT.set((a.x+u.x)/2,0,(a.z+u.z)/2);
    last.copy(camT);
  }
  if (!a.jackTo) MS.followLink = null;
}

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-program]')) b.onclick = () => {
  if (!MS.wireNode || hackJob) return;
  MS.program = b.dataset.program; MS.morePrograms = false; wireTick();
};

function nextConsequence(u, peak:number) {
  if (!u) return '';
  // Once located, a cooling uplink cannot alert security again until below 50%.
  const [limit, effect] = u.trace < TRACE.lock ? [TRACE.lock, 'Extend locked']
    : !u.hunted && u.trace < TRACE.alert ? [TRACE.alert, 'Security alerted']
    : [TRACE.burn, 'Link burns'];
  return u.trace >= limit-10 || peak >= limit ? limit+'% · '+effect : '';
}

function text(el, str) { if (el.textContent !== str) el.textContent = str; }
export function wireTick() {
  const a = deckAgent(), u = a?.link, courier = MS.def.id === 'courier';
  const live = courier && !MS.transfer && !MS.courierOut && !MS.caseDropped && !target.wreck;
  if (courier) {
    if (!live && (MS.wireNode?.ref === target || MS.wireNode?.type === 'crane')) MS.wireNode = null;
    const title = MS.hasCase ? 'Reach the NE plaza' : MS.caseDropped ? 'Collect the data case' :
      MS.transfer ? 'Handoff • ' + Math.max(0,Math.ceil(6-time+MS.transfer)) + 's' :
      MS.courierOut ? 'Intercept the courier' : MS.spooked ? 'Stop the fleeing van' :
      MS.manifest > time ? 'Crane 02 • ' + Math.ceil(MS.manifest-time) + 's' : 'Intercept the van';
    const obj = $('#objs li:not(.done,.hot) span:nth-child(2)');
    if (obj && MS.objs[0]?.st !== 'fail') text(obj,title);
  }
  const recall = $('#recall');
  recall.hidden = hackOn || !a || (!u && !a.jackTo);
  if (!recall.hidden) text(recall, 'UNLINK ' + a.name);
  if (!hackOn) return;
  const j = plan(), n = j?.n, program = j?.program;
  const source = a?.jackTo || u, trace = Math.round(u?.trace || 0);
  const preview = MS.wirePreview;
  const label = !a ? 'NO DECK' : a.jackTo ? (paused ? 'PAUSED · ' : '') + a.name + ' → ' + source.label + ' · ' +
    (a.linkT > 0 ? 'CONNECTING '+Math.floor(a.linkT/3*100)+'%' : Math.ceil(distance(a,source))+'M') :
    !u && !preview ? 'SELECT AN UPLINK' : '';
  const status = $('#wireStatus');
  status.hidden = !!n || !label || !!MS.manifest;
  text(status,label);
  $('#wireDrop').hidden = !source || !!n;
  const done = !!u && !!handoff();
  text($('#wireDrop'),a?.jackTo ? 'CANCEL' : done ? 'BACK TO SQUAD' : 'UNLINK');
  $('#wireDrop').classList.toggle('done',done);
  const link = $('#wireLink');
  link.hidden = !preview;
  if (preview) {
    const runner = uplinkAgent(preview);
    link.disabled = !runner || preview.burn > 0;
    text(link.querySelector('span'), MS.pendingDevice ? 'Connect → '+deviceName(MS.pendingDevice) : 'Connect');
    const name = preview.label === 'QUAY RD' ? 'Quay Rd' : preview.label;
    const walk = runner && Math.ceil(distance(runner,preview))+'m';
    text(link.querySelector('small'), preview.burn > 0 ? 'Offline · '+Math.ceil(preview.burn)+'s' :
      !runner ? (a ? 'Exit the vehicle first' : 'No deck') :
      'Send '+runner.name+' · '+walk);
    if (link.disabled) link.removeAttribute('aria-label');
    else link.setAttribute('aria-label', 'Connect at '+name+', send '+runner.name+' '+walk+
      (MS.pendingDevice ? ' to reach '+deviceName(MS.pendingDevice) : ''));
  }
  $('#wireRack').hidden = !n;
  $('#wireCard').hidden = !n && !preview;
  $('#wirePanel').hidden = status.hidden && $('#wireDrop').hidden;
  const peak = j && !j.error ? j.peak : 0;
  const risk = peak >= TRACE.burn || (!u?.hunted && peak >= TRACE.alert);
  $('#traceM').hidden = courier && (!u || (!trace && !j));
  $('#traceM').classList.toggle('danger', risk || trace>=TRACE.alert);
  const projected = peak ? '→' + Math.min(TRACE.burn,Math.round(peak)) : '';
  text($('#traceNum'), !u ? '--' : trace + projected + '%');
  text($('#traceNext'), nextConsequence(u,peak));
  if (!n) return;
  const modes = programs(n), more = !hackJob && modes.length>1;
  $('#wireMore').hidden = !more;
  $('#wireMore').setAttribute('aria-expanded',String(!!MS.morePrograms));
  $('#wireModes').hidden = !more || !MS.morePrograms;
  if (more && MS.morePrograms) for (const b of document.querySelectorAll<HTMLButtonElement>('[data-program]')) {
    const k = b.dataset.program as Program;
    b.hidden = !modes.includes(k);
    if (!b.hidden) text(b,programName(n,k));
    b.setAttribute('aria-pressed',String(k === program));
  }
  const run = $('#wireExecute');
  $('#wireBack').hidden = !!hackJob;
  run.disabled = !!j.error && !hackJob;
  text(run, hackJob ? 'ABORT' : j.peak >= TRACE.burn ? 'BURN LINK' : programName(n, program));
  const hit = live && intercept(j);
  const eta = hit && n.ref !== target && (!hit.open || hit.eta > j.dur - (j.t || 0))
    ? (hit.open ? 'VAN ~' : 'WAIT · VAN ~') + Math.ceil(hit.eta) + 's' : '';
  const warning = j.error || (risk ? peak >= TRACE.burn ? 'LINK BURNS' : 'ALERTS SECURITY' : '');
  let [outcome, duration] = effectPreview(n,program,!!hit?.open);
  if (program==='splice' && !j.error) {
    const additions=rangePreview(j,hackables());
    const next=additions.find(d=>d.ref===target) || additions.find(d=>d.type==='crane') || additions[0];
    outcome = next ? 'REACH '+deviceName(next) : 'NO NEW DEVICES';
  }
  text($('#wireOutcome'),outcome);
  text($('#wireDuration'),duration);
  $('#wireTiming').hidden = !!j.error;
  text($('#wireUpload'),hackJob ? 'Uploading' : 'Upload');
  text($('#wireTime'),hackJob ? Math.floor(j.t/j.dur*100)+'%' : +j.dur.toFixed(1)+'s');
  $('#wireCost').hidden = !!hackJob || !!j.error;
  showCost($('#wireCost'), j.cost);
  const relay = j.relaySeconds && program !== 'splice' ? '+ RANGE ' + j.relaySeconds + 's' : '';
  text($('#wireRisk'),warning || eta || relay);
  $('#wireCard').classList.toggle('danger', !!warning);
  $('#wireProgress').style.width = (hackJob ? j.t/j.dur*100 : 0)+'%';
}
$('#recall').onclick = release;
