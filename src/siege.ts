import { R, Rpick, Rr } from './core';
import { heatTier } from './campaign';
import { WORLD } from './world_head';
import { nearestOpen } from './engine';
import { alertNpc } from './sim';
import { militia, mkPerson, pickups } from './setup';

/* Late contracts are fought against numbers. Each kind asks for something different: a crowd for the minigun, a file of riflemen
   for the laser, and a Warden for anything but bullets. */
const KINDS = {
  grunt:   { gun: 'pistol', hp: 45, color: [.21,.2,.25] },
  trooper: { gun: 'uzi', hp: 55, color: [.19,.18,.26] },
  breacher:{ gun: 'shotgun', hp: 90, pace: 4.4, color: [.3,.15,.1] },
  rifle:   { gun: 'corprifle', hp: 80, color: [.5,.5,.56] },
  medic:   { gun: 'pistol', hp: 75, role: 'medic', scale: 1.04, color: [.73,.72,.66] },
  hunter:  { gun: 'corprifle', hp: 82, role: 'hunter', scale: 1.04, color: [.48,.085,.045], thermal: true },
  heavy:   { gun: 'uzi', hp: 155, role: 'heavy', scale: 1.16, color: [.23,.22,.17] },
  operator:{ gun: 'corprifle', hp: 85, role: 'operator', scale: 1.02, color: [.09,.24,.34] },
  warden:  { gun: 'cannon', hp: 620, role: 'heavy', scale: 1.62, color: [.33,.3,.34], warden: true, pace: 1.9, plate: { bullet: .3, shot: .3, flame: .35 } },
};
export type Kind = keyof typeof KINDS;
/** A guard at a post, who has seen nothing yet. */
export function guard(x: number, z: number, kind: Kind, opts: any = {}) {
  const { gun, ...kit } = { ...KINDS[kind], ...opts };
  return militia(x, z, gun, { tactical: !kit.warden, rim: [1,.22,.35], maxHp: kit.hp, ...kit });
}
/** Sent by the script towards a spot. Nobody on the team has seen the squad, so it neither spoils a quiet job nor reports gunfire. */
export function deploy(x: number, z: number, to: number[], kind: Kind, opts: any = {}) {
  const p = guard(x, z, kind, { sent: true, ...opts });
  alertNpc(p, to[0], to[1], 'called');
  return p;
}
/** A squad in loose file, so it arrives as a column: `trooper 6, heavy 1`. With `stay` it keeps the ground it was sent to. */
export function column(x: number, z: number, to: number[], team: string, opts: any = {}, stay = false) {
  const dx = to[0] - x, dz = to[1] - z, d = Math.hypot(dx, dz) || 1;
  let n = 0;
  const size = () => team.split(', ').reduce((s, part) => s + +part.split(' ')[1], 0);
  if (heatTier() && size() > 3) team += ', trooper ' + heatTier();
  const total = size(), rows = Math.floor((total - 1) / 3);
  for (const part of team.split(', ')) {
    const [kind, count] = part.split(' ');
    for (let i = 0; i < +count; i++, n++) {
      const back = (Math.floor(n / 3) - rows) * 2.2, side = (n % 3 - 1) * 2.4 + (R() - .5) * .8;
      const px = x - dx / d * back + dz / d * side, pz = z - dz / d * back - dx / d * side, at = nearestOpen(px, pz, 4) || [x, z];
      // Each file keeps its own lane, so one rocket can't take a whole team.
      const post = nearestOpen(to[0] + dz / d * side * 1.4 + (stay ? dx / d * back : 0), to[1] - dx / d * side * 1.4 + (stay ? dz / d * back : 0), 3) || to;
      deploy(at[0], at[1], post, kind as Kind, stay ? { ...opts, home: post } : opts);
    }
  }
}
/** Something to shoot or hack once: a power feed, a siren, a stash. */
export function fixture(name: string, x: number, y: number, z: number, bulb, action: string, fx: string, onBreak: (hacked?: boolean) => void) {
  const node: any = { dead: false, type: 'control', level: 'sec', x, y, z, label: name.toUpperCase(), action, fx, duration: '', onHack: () => onBreak(true) };
  WORLD.nodes.push(node);
  const f = { fixture: name, x, y, z, bulb, node, ref: node, hp: 32, maxHp: 32, dead: false, offline: false, silent: false, onBreak };
  WORLD.fixtures.push(f);
  return f;
}
/** The people who work here: they run from gunfire, and a mind-jack can use every one of them. */
export function staff(count: number, stations: number[][], coats: number[][]) {
  for (let i = 0; i < count; i++) {
    const [sx, sz] = stations[i % stations.length], [x, z] = nearestOpen(sx + Rr(-2, 2), sz + Rr(-2, 2), 4) || [sx, sz];
    mkPerson({ x, z, stations, state: 'work', t: Rr(0, 12), speed: Rr(1.1, 1.5), color: Rpick(coats), hp: 40, maxHp: 40, scale: Rr(.93, 1.05), yaw: R() * 6 });
  }
}
/** The level's crates refill guns, cells, deck and medikit for whoever walks up to one, a few times over. */
export function stock(uses = 8) { for (const { x, z, prop } of WORLD.crates || []) pickups.push({ id: 'supplies', x, z, uses, prop, mag: 0, res: 0, spin: 0 }); }
