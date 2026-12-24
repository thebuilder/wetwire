import { $ } from './core';
import { AU, setSound } from './engine';
import { endMission } from './flow';
import { MS, restartMission, state } from './setup';
import { setPause } from './tactical';

export const missionMenu: HTMLDialogElement = $('#missionMenu');
type Action = 'restart' | 'abort';
let pending: Action | null = null;

function confirmAction(action: Action | null) {
  pending = action;
  $('#missionOptions').hidden = !!action;
  $('#missionConfirm').hidden = !action;
  if (action) {
    $('#confirmTitle').textContent = action === 'restart' ? 'Restart mission?' : 'Abort mission?';
    $('#confirmNote').textContent = action === 'restart' ? 'Current progress will be lost.' : 'Casualties and costs still count.';
    $('#confirmAction').textContent = action === 'restart' ? 'Restart' : 'Abort';
    $('#cancelAction').focus();
  } else if (missionMenu.open) $('#closeMenu').focus();
}

export function openMenu() {
  confirmAction(null);
  $('#menuMission').textContent = MS.def.title;
  syncSound();
  missionMenu.showModal();
}

missionMenu.addEventListener('cancel', e => {
  if (pending) { e.preventDefault(); confirmAction(null); }
});
$('#closeMenu').onclick = () => missionMenu.close();
function syncSound() {
  const level = AU.on ? Math.round(AU.volume * 100) : 0;
  $('#volume').value = level;
  $('#soundLevel').textContent = level ? level + '%' : 'Off';
  $('#volume').style.setProperty('--level',level + '%');
  $('#bSnd').setAttribute('aria-pressed',String(AU.on));
}
// A lost objective offers the restart right where it was lost.
$('#objs').addEventListener('click', e => {
  if (e.target.id !== 'bRetry' || state !== 'play') return;
  restartMission(MS.checkpoint);
});
$('#bSnd').onclick = () => {
  setSound(!AU.on);
  syncSound();
};
$('#volume').oninput = e => {
  const volume = Number(e.target.value) / 100;
  if (volume) AU.volume = volume;
  setSound(volume > 0);
  syncSound();
};
$('#bRestart').onclick = () => confirmAction('restart');
$('#bAbort').onclick = () => confirmAction('abort');
$('#cancelAction').onclick = () => confirmAction(null);
$('#confirmAction').onclick = () => {
  missionMenu.close();
  if (pending === 'abort') endMission('abort');
  if (pending === 'restart') {
    setPause(false);
    restartMission(MS.checkpoint);
  }
  pending = null;
};
