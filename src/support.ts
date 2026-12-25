import { R, Rpick } from './core';
import { heatTier, SAVE, supportFor } from './campaign';
import { WORLD } from './world_head';
import { inPlay } from './layout';
import { nearestOpen, sfx } from './engine';
import { MS, SKINS, agents, militia, people, turrets } from './setup';
import { explode, say } from './sim';

/* What the company brings to a contract besides its agents: the heat it has built up, and the help it paid for. */
export let strikeAim = false;
export function setStrikeAim(v: boolean) { strikeAim = v && !!MS?.hired?.mortar; }
export const STRIKE_RANGE = 34, STRIKE_R = 6;
const SHELLS = 7, FLIGHT = 3.5, SPACING = .32;

/** Runs last in the setup of a contract, once its guards stand where they should. */
export function fieldCompany() {
  strikeAim = false; MS.strikes = [];
  // More heat, more guards: some posts are doubled, never the ones a contract is about.
  const posts = people.filter((p) => p.kind === 'militia' && p.fac === 'corp' && p.state === 'post' && !p.guard && !p.tower && !p.warden && !p.role && !p.sheltered && !p.sleeper);
  for (let n = Math.min(posts.length, heatTier() * 2); n > 0; n--) {
    const p = posts.splice(Math.floor(R() * posts.length), 1)[0], at = nearestOpen(p.x + Math.cos(p.postYaw) * 1.8, p.z - Math.sin(p.postYaw) * 1.8, 3);
    if (at) militia(at[0], at[1], p.weapon, { yaw: p.postYaw, postYaw: p.postYaw, hp: p.maxHp, maxHp: p.maxHp, color: p.color, rim: p.rim, tactical: p.tactical, thermal: p.thermal });
  }
  MS.hired = {};
  if (!SAVE.hired) return;
  // Paid for once: what this contract can use is gone from the account when the squad deploys.
  for (const id of supportFor(MS.def)) if (SAVE.hired[id]) { MS.hired[id] = id === 'mortar' ? 2 : 1; delete SAVE.hired[id]; }
  if (MS.hired.team) for (const side of [-2.4, 2.4]) {
    const a = agents[0], at = nearestOpen(a.x + side, a.z + 2.4, 5) || [a.x, a.z];
    militia(at[0], at[1], 'corprifle', { fac: 'follower', state: 'follow', slot: side > 0 ? 2 : 8, hp: 160, maxHp: 160, color: [.12, .2, .22], rim: [.2, 1, .74], skin: Rpick(SKINS), hired: true });
  }
  if (MS.hired.insider) {
    for (const c of WORLD.cams) c.off = 1e9;
    for (const t of turrets) t.disabledUntil = 1e9;
  }
}
export const strikeReach = (x: number, z: number) => inPlay(x, z) && agents.some((a) => !a.dead && Math.hypot(a.x - x, a.z - z) < STRIKE_RANGE);
export function callStrike(x: number, z: number) {
  if (!MS.hired?.mortar || !strikeReach(x, z)) return false;
  MS.hired.mortar--; strikeAim = false;
  MS.strikes.push({ x, z, t: -FLIGHT, n: 0 });
  say('MORTAR // SHELLS IN THE AIR', 'warn'); sfx('siren', x, z, .5, 1.6);
  return true;
}
/** Shells land on whoever is there, the squad included. */
export function updateStrikes(dt: number) {
  for (const s of MS.strikes || []) {
    s.t += dt;
    while (s.n < SHELLS && s.t >= s.n * SPACING) {
      const a = R() * Math.PI * 2, r = s.n ? Math.sqrt(R()) * STRIKE_R : 0;
      explode(s.x + Math.cos(a) * r, s.z + Math.sin(a) * r, 5, 130, agents.find((q) => !q.dead) || agents[0], !s.n);
      s.n++;
    }
  }
  if (MS.strikes?.length) MS.strikes = MS.strikes.filter((s) => s.n < SHELLS);
}
