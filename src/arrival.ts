import { $, REDUCED, clamp, lerp } from './core';
import { camT, sfx } from './engine';
import { MS, agents, setTime, time } from './setup';

// Campaign deployment only. The van, squad and camera finish at their exact
// gameplay positions. No combat, AI or contract time advances during the shot.
export function beginArrival() {
  if (REDUCED || MS.def.id !== 'compound') return;
  const van = MS.van;
  const drop = agents.map((a, i) => {
    const left = a.x < van.x - 3;
    const x = van.x + (left ? -1.6 : 1.6), z = van.z - (i < 2 ? 1.6 : .1);
    a.inCar = van;
    return { a, x, z, endX:a.x, endZ:a.z, delay:i < 2 ? 0 : .27 };
  });
  MS.arrival = { t:0, endZ:van.z, camera:camT.clone(), drop };
  $('#hud').hidden = true;
  advanceArrival(0);
}

export function endArrival() {
  const shot = MS.arrival;
  MS.van.z = shot.endZ;
  MS.van.speed = 0;
  camT.copy(shot.camera);
  for (const {a,endX,endZ} of shot.drop) {
    a.inCar = null;
    a.x = endX;
    a.z = endZ;
    a.yaw = Math.PI;
    a.walk = 0;
  }
  MS.arrival = null;
  $('#hud').hidden = false;
}

export function advanceArrival(dt: number) {
  const shot = MS.arrival, van = MS.van;
  const t = shot.t += dt;
  setTime(time + dt);
  if (t >= 3.65) return endArrival();
  const brake = Math.max(0, 1 - t / 1.35);
  van.z = shot.endZ + 12 * brake * brake;
  van.speed = 24 / 1.35 * brake;
  const pan = clamp((t - 1.1) / 2.55, 0, 1);
  camT.set(van.x, 0, van.z - 5).lerp(shot.camera, pan * pan * (3 - 2 * pan));
  if (t < 1.32) return;
  if (t - dt < 1.32) sfx('door', van.x, van.z, .65);
  for (const {a,x,z,endX,endZ,delay} of shot.drop) {
    const run = t - 1.38 - delay;
    if (run < 0) continue;
    a.inCar = null;
    const dx = endX - x, dz = endZ - z, length = Math.hypot(dx,dz);
    const u = clamp(run * 5.4 / length, 0, 1);
    a.x = lerp(x,endX,u);
    a.z = lerp(z,endZ,u);
    a.walk = 1.25 * Math.min(1, (1-u)*7);
    a.phase = u * length * 2.4;
    a.yaw = Math.PI + Math.atan2(-dx,-dz) * Math.min(1, (1-u)*5);
  }
}
