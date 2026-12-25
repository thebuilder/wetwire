import { setStrikeAim, strikeAim } from './support';
import { wireTick } from './wirepanel';
import { deckAgent } from './wetwire';
import { $, CFG, clamp, portraitPhone } from './core';
import { WORLD } from './world_head';
import { LEVEL } from './layout';
import { DPR, SW, labSync, resize, toScreen } from './engine';
import { orderColor } from './fieldorders';
import { GEAR, SAVE, WEAPONS, lookOf, store } from './campaign';
import { agentPortrait } from './terminal/doll';
import { ICON_IMG } from './icons';
import { MS, agents, fireMode, hackOn, heat, lastLoud, missionT, people, pickups, selected, setFireMode, setLastLoud, state, target, time } from './setup';
import { addHeat, raiseAlarm, squadCenter } from './sim';
import { cmdMedikit, cmdReload, selAlive, setHack, setSlot, toggleDiscipline, toggleCar, towerUnder, vehicleAction } from './commands';
import { hover, mouse, selectAgent, selectAll, zoom } from './input';
import { paused, setPause } from './tactical';

/* ================================================================ HUD */
export function buildSquadRows() {
  const box = $('#squad'); box.innerHTML = '';
  agents.forEach((a, i) => {
    const b = document.createElement('button'); b.className = 'agent'; b.dataset.i = String(i);
    b.style.setProperty('--route-color', orderColor(a));
    b.innerHTML = '<span class="view"><span class="tag"><b>' + (i + 1) + '</b>' + a.name + '</span><em hidden></em></span><span class="hp"><u></u><i></i>'
      + '<svg class="ecg" aria-hidden="true" viewBox="0 0 52 14"><path d="M0 8.5h8l2-2 2 2h5l2 3 3-11 3 13 3-5h6l3-3 3 3h12"/></svg></span>'
      + '<span class="wp"><img alt=""><span class="wa num"></span></span>';
    b.prepend(agentPortrait(lookOf(a.rec), orderColor(a)));
    b.addEventListener('click', (e) => selectAgent(i, e.shiftKey));
    box.appendChild(b);
  });
  hudSquad();
}
/* What the view alone can't show. */
function agentStatus(a) {
  const short = portraitPhone.matches;
  if (a.dead) return a.captured ? 'CAPTURED' : 'FLATLINED';
  if (a.inCar) return short ? 'RIDING' : 'IN VEHICLE';
  if (a.link) return short ? 'LINKED' : 'UPLINK // ' + a.link.label;
  if (a.jackTo) return short ? 'LINK' : a.linkT > 0 ? 'CONNECTING ' + Math.round(a.linkT / 3 * 100) + '%' : 'TO ' + a.jackTo.label;
  if (a.crash > 0) return short ? 'CRASH' : 'NEURAL CRASH';
  if (a.reloadT > 0) return short ? 'RELOAD' : 'RELOADING';
  return '';
}
function weaponArt(r, id) {
  if (r.dataset.w === (id || '')) return;
  r.dataset.w = id || '';
  const img = r.querySelector('img'), icon = ({quietUzi:'uzi',emp:'launcher'})[id] || id;
  img.hidden = !ICON_IMG[icon];
  if (ICON_IMG[icon]) img.src = 'data:image/png;base64,' + ICON_IMG[icon];
}
function showAmmo(wa, a, id) {
  const w = id && WEAPONS[id];
  const am = w && w.energy == null ? a.ammo[id] || { mag: 0, res: 0 } : null;
  const value = w ? (am ? am.mag + '/' + am.res : Math.floor(a.cell) + '%') : '';
  if (wa.textContent !== value) {
    wa.textContent = am ? String(am.mag) : value;
    if (am) {
      const reserve = document.createElement('small');
      reserve.textContent = '/' + am.res;
      wa.append(reserve);
    }
  }
  wa.className = 'wa num' + (am && am.mag === 0 ? (am.res === 0 ? ' out' : ' dry') : '');
}
function hudWeapon(r, a) {
  const id = a.dead ? null : a.slots[a.cur];
  weaponArt(r, id);
  r.querySelector('.wp').title = a.dead ? '' : id ? WEAPONS[id].name : 'Unarmed';
  showAmmo(r.querySelector('.wa'), a, id);
}
const carButton = $('#bCar');
let promptCar = null;
let promptTop = 0, promptBottom = 0, promptHalf = 0;

// Measure only on HUD ticks. Follow the vehicle at the camera's frame rate.
export function placeVehiclePrompt() {
  if (!promptCar || !portraitPhone.matches) return;
  const [px,py] = toScreen(promptCar.x, .8, promptCar.z, []);
  const x = Math.round(px/DPR), y = Math.round(py/DPR), width = SW/DPR;
  const outside = x<0 || x>width || y<promptTop || y>promptBottom+12;
  carButton.classList.toggle('outside', outside);
  if (outside) return;
  const gap = 24, height = 44;
  let center = clamp(x, promptHalf+6, width-promptHalf-6);
  let top = y + gap;
  let side = 'below';
  // Prefer below the car, then move out of the way of the squad.
  const blocked = agents.some(a => {
    if (a.dead || a.inCar) return false;
    const [ax,ay] = toScreen(a.x, 1, a.z, []);
    return Math.abs(ax/DPR-center)<promptHalf+15 && Math.abs(ay/DPR-top-height/2)<height/2+20;
  });
  if (blocked || top+height>promptBottom) {
    const dir = x<width/2 ? 1 : -1;
    if (Math.max(x,width-x)>2*promptHalf+66) {
      side = dir===1 ? 'right' : 'left';
      center = x + dir*(promptHalf+60);
      top = clamp(y-height/2,promptTop,promptBottom-height);
    } else if (y-gap-height>=promptTop) {
      side = 'above';
      top = y-gap-height;
    }
  }
  if (carButton.dataset.side !== side) carButton.dataset.side = side;
  carButton.style.setProperty('--car-x', center+'px');
  carButton.style.setProperty('--car-y', top+'px');
  carButton.style.setProperty('--arrow-x', clamp(x-center, 8-promptHalf, promptHalf-8)+'px');
}
export function hudSquad() {
  const rows = $('#squad').children;
  agents.forEach((a, i) => {
    const r = rows[i]; if (!r) return;
    r.setAttribute('aria-pressed',String(selected.has(a) && !a.dead));
    r.classList.toggle('ordered', !a.dead && !hackOn && !!(a.inCar ?? a).orders?.length);
    r.classList.toggle('sel', selected.has(a) && !a.dead); r.classList.toggle('dead', a.dead); r.classList.toggle('hit', !a.dead && time - a.lastHit < 0.5);
    const hp = a.dead ? 0 : clamp(a.hp / a.maxHp, 0, 1), st = agentStatus(a), em = r.querySelector('em');
    r.querySelector('.hp i').style.width = r.querySelector('.hp u').style.width = (hp * 100).toFixed(1) + '%';
    r.classList.toggle('mid', hp <= 0.5 && hp > 0.25); r.classList.toggle('low', hp <= 0.25 && !a.dead);
    em.hidden = !st; if (st) em.textContent = st;
    hudWeapon(r, a);
  });
  const sel = selAlive(), lead = sel[0];
  $('#bAll').setAttribute('aria-pressed',String(!!lead && agents.every(a=>a.dead || selected.has(a))));
  const holding = sel.every(a=>a.hold);
  for (const i of [0, 1]) {
    const b = $(i ? '#ws2' : '#ws1');
    const id = lead?.slots[i];
    weaponArt(b, id);
    showAmmo(b.querySelector('.wa'),lead,id);
    const active = id && lead.cur===i;
    b.title = active ? WEAPONS[id].name+' · '+(holding ? 'Return fire' : 'Hold fire')+' (V)' : id ? WEAPONS[id].name : 'Empty';
    b.querySelector('span').textContent = active && holding ? 'HOLD' : id === 'silenced' ? 'SILENCED' : id ? WEAPONS[id].name : 'EMPTY';
    b.classList.toggle('on', !!lead && lead.cur === i && !!lead.slots[i]);
    b.classList.toggle('holding', !!active && holding);
    b.disabled = !lead || !lead.slots[i];
  }
  const med = sel.some((a) => a.gear === 'medikit' && !a.gearUsed);
  $('#wMed').disabled = !med; $('#wMed').style.opacity = med ? '' : '0.4';
  $('#deckM').classList.toggle('net', hackOn);
  $('#cryo').textContent = agents.filter(a => !a.dead).length + '/' + agents.length;
  const car = !hackOn && !(portraitPhone.matches && fireMode) && vehicleAction(sel);
  carButton.hidden = !car;
  promptCar = car ? car.car : null;
  if (car) {
    const label = (car.exit ? 'Exit ' : car.car.driver === 'none' ? 'Enter ' : 'Steal ') +
      (car.car.model === 'police' ? 'patrol car' : car.car.model);
    if (carButton.lastElementChild.textContent !== label) carButton.lastElementChild.textContent = label;
    if (portraitPhone.matches) {
      promptTop = $('#contractP').getBoundingClientRect().bottom + 4;
      promptBottom = $('#squadP').getBoundingClientRect().top - 4;
      promptHalf = Math.ceil(carButton.offsetWidth/2);
      placeVehiclePrompt();
    }
  }
}
export function hudTick() {
  if (!MS || !MS.def) return;
  hudSquad();
  const k = MS.objs[0];
  const escaping = MS.def.id === 'compound' && k.st === 'open' && target.state === 'flee' && !MS.jeepLocked;
  const tn = $('#tierName');
  if (WORLD.kind === 'city' && LEVEL.police === false) {
    let sus = 0, al = 0, lost = true; for (const p of people) if (!p.dead && p.fac === 'corp') { if (p.alerted) { al++; lost &&= !!p.searchT; } else sus = Math.max(sus, p.sus); }
    const tier = al > 3 && !lost ? 3 : al ? 2 : sus > 0.2 ? 1 : 0;
    $('#heatBar').style.width = 'calc(' + (al ? Math.min(100, 55 + al * 8) : sus * 45).toFixed(1) + '% - 2px)';
    tn.textContent = al && lost ? 'SEARCHING' : ['QUIET', 'SUSPICIOUS', 'CONTACT', 'ALL OUT'][tier]; tn.className = 't' + tier;
  } else if (WORLD.kind === 'city') {
    const tier = heat < 20 ? 0 : heat < 50 ? 1 : heat < 85 ? 2 : 3;
    $('#heatBar').style.width = 'calc(' + heat.toFixed(1) + '% - 2px)';
    tn.textContent = ['CALM', 'POLICE ALERT', 'LOCKDOWN', 'PURGE'][tier]; tn.className = 't' + tier;
  } else {
    let sus = 0; for (const p of people) if (!p.dead && p.fac === 'corp' && !p.alerted) sus = Math.max(sus, p.sus);
    const v = MS.alarm >= 2 ? 100 : MS.alarm >= 1 ? 70 : sus * 45;
    $('#heatBar').style.width = 'calc(' + v.toFixed(1) + '% - 2px)';
    const tier = MS.alarm >= 2 ? 3 : MS.alarm >= 1 ? 2 : sus > 0.2 ? 1 : 0;
    let txt = tier === 2 && people.every(p => p.dead || !p.alerted || p.fac !== 'corp' || p.searchT) ? 'SEARCHING' : ['QUIET', 'SUSPICIOUS', 'CONTACT', 'ALARM'][tier];
    if (MS.radioJam > 0) txt += ' // JAMMED';
    else if (MS.reinfT > 0 && !escaping) txt += ' // TRUCK ' + Math.ceil(MS.reinfT) + 'S';
    tn.textContent = txt; tn.className = 't' + tier;
  }
  const da = deckAgent();
  $('#deckM').hidden = !da;
  if (da) {
    const max = GEAR[da.gear].charges;
    const stock = $('#deckStock');
    const count = da.charges + '/' + max;
    if (stock.dataset.count !== count) {
      stock.dataset.count = count;
      stock.classList.toggle('empty', da.charges === 0);
      $('#deckLeft').textContent = String(da.charges);
      $('#deckCapacity').textContent = '/' + max;
      $('#deckUnit').textContent = da.charges === 1 ? 'charge' : 'charges';
      $('#deckPips').innerHTML = Array.from({length:max}, (_,i)=>i < da.charges ? '<i class="on"></i>' : '<i></i>').join('');
    }
  }
  const m = Math.floor(missionT / 60), s = Math.floor(missionT % 60); $('#clock').textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  const sc = squadCenter();
  const od1 = $('#od-kill'), od2 = $('#od-out');
  const tp = targetPos();
  if (od1) od1.textContent = k.st === 'open' && tp ? Math.round(Math.hypot(tp[0] - sc[0], tp[1] - sc[1])) + 'M' : '';
  if (od1 && MS.def.id === 'compound' && k.st === 'open') {
    const seconds = escaping && !target.inCar ? Math.ceil(MS.departAt - time) : 0;
    od1.previousElementSibling.textContent = seconds > 0 ? 'Rusk leaves in' : escaping ? 'Rusk escaping' : k.text;
    od1.parentElement.classList.toggle('escape', escaping);
    if (seconds > 0) od1.textContent = seconds + 's';
  }
  const ex = extractPos();
  if (od2) od2.textContent = k.st !== 'open' ? Math.round(Math.hypot(ex[0] - sc[0], ex[1] - sc[1])) + 'M' : '';
  let hint = '';
  wireTick();
  if (hackOn) {
    if (hover?.uplink) hint = hover.uplink.label + ' / ' + hover.uplink.r + 'M';
  } else if (strikeAim) hint = 'MORTAR // PICK A SPOT';
  else if (fireMode) hint = 'FIRE MODE // TAP A TARGET';
  else if (WORLD.towers.length && state === 'play') {
    const t = towerUnder(mouse[0], mouse[1]);
    if (t) hint = agents.some((a) => a.onTower === t) ? 'WATCHTOWER // CLICK ELSEWHERE TO CLIMB DOWN' : people.some((p) => p.tower === t && !p.dead) ? 'WATCHTOWER // STILL MANNED' : 'WATCHTOWER // CLICK TO CLIMB, ROOM FOR TWO // RANGE UP';
  }
  $('#hint').textContent = hint; $('#hint').hidden = !hint;
  $('#bStrike').hidden = hackOn || !MS.hired?.mortar;
  $('#bStrike b').textContent = String(MS.hired?.mortar || '');
  $('#bStrike').classList.toggle('on', strikeAim);
  $('#bFire').classList.toggle('on', fireMode);
  $('#bFire').setAttribute('aria-pressed',String(fireMode));
}
export function targetPos() {
  if (MS.def && MS.def.id === 'courier') {
    const cs = pickups.find((p) => p.id === 'case'); if (cs) return [cs.x, cs.z];
    if (MS.courierOut && !MS.courierOut.dead) return [MS.courierOut.x, MS.courierOut.z];
  }
  if (MS.vargaP && !MS.vargaP.inCar && !MS.vargaP.dead) return [MS.vargaP.x, MS.vargaP.z];
  if (!target) return null;
  if (target.inCar) return [target.inCar.x, target.inCar.z];
  return [target.x, target.z];
}
export function locatorPos() {
  if (!MS.def || !MS.objs[0]) return null;
  const k = MS.objs[0];
  if (k.st === 'open') { const tp = targetPos(); return tp ? { p: tp, col: [255, 91, 130] } : null; }
  const ex = extractPos(); return ex ? { p: ex, col: k.st === 'done' ? [180, 240, 106] : [255, 196, 107] } : null;
}
export function extractPos() { return WORLD.kind === 'city' ? WORLD.padC : MS.van && !MS.van.wreck ? [MS.van.x, MS.van.z] : WORLD.van; }
for (const i of [0,1]) {
  $(i ? '#ws2' : '#ws1').addEventListener('click', () => {
    const team = selAlive().filter(a=>a.slots[i]);
    if (team.length && team.every(a=>a.cur===i)) toggleDiscipline();
    else setSlot(i);
  });
}
$('#wRel').addEventListener('click', cmdReload);
$('#wMed').addEventListener('click', cmdMedikit);
document.querySelectorAll<HTMLElement>('.dose').forEach((el) => {
  const set = (e) => { const r = el.getBoundingClientRect(); const v = clamp(1 - (e.clientY - r.top) / r.height, 0, 1); for (const a of selAlive()) { if (a.crash > 0) continue; a.dose[el.dataset.d] = Math.round(v * 20) / 20; } hudSquad(); };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); set(e); el.onpointermove = set; });
  el.addEventListener('pointerup', () => { el.onpointermove = null; });
  el.addEventListener('keydown', (e) => { if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return; e.preventDefault(); e.stopPropagation(); for (const a of selAlive()) { if (a.crash > 0) continue; a.dose[el.dataset.d] = clamp(a.dose[el.dataset.d] + (e.key === 'ArrowUp' ? 0.1 : -0.1), 0, 1); } hudSquad(); });
});
$('#bHack').addEventListener('click', () => setHack(!hackOn));
$('#bStrike').addEventListener('click', () => setStrikeAim(!strikeAim));
$('#bCar').addEventListener('click', toggleCar);
$('#bAll').addEventListener('click', selectAll);
$('#bPause').addEventListener('click', () => setPause(!paused));
$('#squadP .ph').addEventListener('click', selectAll);
$('#bFire').addEventListener('click', () => { setFireMode(!fireMode); });
$('#bZin').addEventListener('click', () => zoom(1));
$('#bZout').addEventListener('click', () => zoom(-1));

/* lab */
export function toggleLab(force?) {
  const l = $('#lab');
  l.hidden = force != null ? !force : !l.hidden;
  if (!l.hidden) labSync();
}
const bindR = (id, out, fn, fmtf?) => { const el = $(id); el.addEventListener('input', () => { const v = +el.value; fn(v); if (out) $(out).textContent = fmtf ? fmtf(v) : v.toFixed(2); }); };
bindR('#lScale', null, (v) => { CFG.scale = v === 1 ? 2 : v; resize(); });
bindR('#lZoom', null, (v) => zoom(v - CFG.zoom));
bindR('#lDither', '#vDither', (v) => { CFG.dither = v; });
bindR('#lRefl', '#vRefl', (v) => { CFG.refl = v; });
bindR('#lBloom', '#vBloom', (v) => { CFG.bloom = v; });
bindR('#lRain', '#vRain', (v) => { CFG.rain = v; });
bindR('#lCrt', '#vCrt', (v) => { CFG.crt = v; });
bindR('#lExp', '#vExp', (v) => { CFG.exposure = v; });
$('#lQuant').addEventListener('change', (e) => { CFG.quant = +e.target.value; });
$('#lOut').addEventListener('change', (e) => { CFG.outlines = e.target.checked; });
$('#lCut').addEventListener('change', (e) => { CFG.cut = e.target.checked; });
$('#dHeat').addEventListener('click', () => { if (state !== 'play') return; if (WORLD.kind === 'city') { addHeat(25); setLastLoud(time); } else raiseAlarm(); });
$('#dHeal').addEventListener('click', () => { for (const a of agents) if (!a.dead) a.hp = a.maxHp; });
$('#dCash').addEventListener('click', () => { SAVE.cash += 5000; store(); });
