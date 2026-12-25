import { K } from './core';
import { AB, DARK, G, WORLD, blockCells } from './world_head';
import { addLight, solid, lampPost } from './city_fns';
import { defineLevel, ZONES } from './layout';
import { SWITCH, amber, bench, camera, freight, glow, ice, pad, panel, prop, red, site, steel, supplies, yardWalls } from './sites';

// The three last contracts. Each is one fight that changes shape: aisles that close, a rescue that grows, a siege.
type Rect = number[];
function floor(w: number, d: number, col: number[]) {
  for (let x = 0; x < w; x += 4) for (let z = 0; z < d; z += 4) G.box(x, 0, z, x + 3.96, .14, z + 3.96, col, AB);
}
function walls(list: Rect[], h: number, trim: number[]) {
  for (const [x, z, r, b] of list) {
    solid(x, 0, z, r, h, b, steel, AB); blockCells(x, z, r, b);
    G.box(x, h, z, r, h + .1, b, DARK, AB);
    G.box(x, h + .07, b - .09, r, h + .13, b, trim, glow);
    for (let i = x + 1; i < r; i += 4) G.box(i, .14, b, i + .16, h - .05, b + .12, DARK, AB);
  }
}
/** Lit posts either side of a doorway, so an opening reads from across the hall. */
function doorway(x: number, z: number, half: number, along: 'x' | 'z', color: number[]) {
  for (const s of [-1, 1]) {
    const px = along === 'x' ? x + s * half : x, pz = along === 'z' ? z + s * half : z;
    G.box(px - .16, .16, pz - .16, px + .16, 2.7, pz + .16, color, glow);
  }
  addLight(x, 2.5, z, 8, color, 'lamp');
}
const outer = (w: number, d: number): Rect[] => [[1, 1, w - 1, 3], [1, 1, 3, d - 1], [w - 3, 1, w - 1, d - 1], [1, d - 3, w - 1, d - 1]];

/* ---------------------------------------------------------------- Hard Copy: the records vault
   Shelving on rails fills the hall between the dock and the vault. Each bay is one aisle, open or shut. */
export const BAYS = [20, 56, 92], AISLE = [54, 86];
export const SHELF = { open: [-13.5, -6.5, 6.5, 13.5], shut: [-12.3, -4.1, 4.1, 12.3] };
const vault: Rect[] = [...outer(112, 132), [37, 3, 39, 28], [73, 3, 75, 28], [37, 54, 39, 86], [73, 54, 75, 86],
  [3, 98, 15, 100], [25, 98, 49, 100], [63, 98, 87, 100], [97, 98, 109, 100]];
ZONES.archive = () => {
  floor(112, 132, [.16, .14, .15]);
  walls(vault, 2.85, amber);
  for (const [b, x] of BAYS.entries()) {
    for (const z of [55, 85.6]) G.box(x - 17, .15, z, x + 17, .2, z + .16, [.42, .44, .48], AB);
    for (const [i, dx] of SHELF.open.entries()) {
      const g = prop('shelf' + b + i, x + dx, .16, 70);
      g.box(-3.5, 0, -16, 3.5, .22, 16, DARK, AB);
      g.box(-3.4, .22, -15.9, 3.4, 2.5, 15.9, [.08, .09, .13], AB);
      g.box(-3.5, 2.5, -16, 3.5, 2.6, 16, steel, AB);
      for (const s of [-1, 1]) for (let z = -15; z < 15; z += 3) {
        for (let j = 0; j < 4; j++) g.box(s * 3.4 - .05, .4 + j * .52, z, s * 3.4 + .05, .78 + j * .52, z + 2.7, j % 2 ? steel : [.2, .2, .25], AB);
        g.box(s * 3.46 - .02, .5 + (z + 15) / 3 % 4 * .52, z + 2.2, s * 3.46 + .02, .6 + (z + 15) / 3 % 4 * .52, z + 2.5, amber, glow);
      }
      for (const s of [-1, 1]) { g.box(-2.2, .7, s * 16 - .04, 2.2, 1.8, s * 16 + .04, steel, AB); g.box(-.3, 1.05, s * 16.06 - .03, .3, 1.45, s * 16.06 + .03, amber, glow); }
      // Open tops, so it reads as shelving from above: two rows of file boxes either side of a spine.
      g.box(-.12, 2.6, -15.8, .12, 2.9, 15.8, steel, AB);
      for (const s of [-1, 1]) for (let j = 0; j < 20; j++) {
        const q = (i * 7 + j * 5 + (s > 0 ? 3 : 0)) % 9; if (q === 4) continue;
        g.box(s * 1.75 - 1.3, 2.6, -15.6 + j * 1.56, s * 1.75 + 1.3, 2.72 + q % 3 * .09, -14.3 + j * 1.56, q < 3 ? [.33, .24, .15] : q < 6 ? [.2, .22, .28] : [.42, .35, .24], AB);
      }
    }
    // Lit rails in the aisle floor, under the shelving when it is shut.
    for (const s of [-1, 1]) for (let z = 54.6; z < 85; z += 2) G.box(x + s * 2.7 - .05, .15, z, x + s * 2.7 + .05, .18, z + 1.2, amber, glow);
    G.box(x + 14, .1, 52.4, x + 15.6, 1.7, 53.2, steel, AB); G.box(x + 14.2, 1, 53.2, x + 15.4, 1.5, 53.26, amber, glow);
    blockCells(x + 14, 52, x + 16, 54);
    addLight(x, 3, 92, 11, amber, 'lamp'); addLight(x, 3, 48, 11, amber, 'lamp');
    // The vault: a case on a plinth, and stands of drives to work round.
    const c = prop('case' + [1, 0, 2][b], x, .2, 18);
    c.box(-.54, 0, -.34, .54, .62, .34, DARK, AB); c.box(-.56, .36, -.36, .56, .47, .36, amber, glow); c.box(-.2, .62, -.06, .2, .77, .06, steel, AB);
    for (const s of [-1, 1]) for (const z of [9, 21]) {
      solid(x + s * 10 - 3, .14, z - 1.2, x + s * 10 + 3, 2.3, z + 1.2, [.08, .09, .13], AB); blockCells(x + s * 10 - 3, z - 1.2, x + s * 10 + 3, z + 1.2);
      for (let i = -2; i <= 2; i++) G.box(x + s * 10 + i * 1.1 - .3, .5, z + 1.2, x + s * 10 + i * 1.1 + .3, 1.9, z + 1.24, i % 2 ? amber : ice, glow);
    }
    addLight(x, 2.6, 16, 10, ice, 'lamp'); bench(x, 31);
  }
  panel(56, 15.6, amber);
  for (const x of [38, 74]) { bench(x, 47); bench(x, 91); }
  supplies(62, 47.6); supplies(98, 106); supplies(66, 106);
  WORLD.gates.push({ x0: 15, x1: 25, z: 99, open: 0 });
  doorway(20, 100.4, 5.6, 'x', red); doorway(56, 100.4, 7, 'x', amber); doorway(92, 100.4, 5, 'x', amber);
  camera(66, 96, .24); camera(44, 51, -.4);
  for (const x of [34, 80, 96]) for (const z of [112, 124]) { freight('rack' + x + '-' + z, x, .17, z); blockCells(x - 3, z - 1.3, x + 3, z + 1.3); }
  for (const x of [48, 64]) bench(x, 108);
  for (const x of [16, 24]) G.box(x, .15, 102, x + .16, .17, 128, amber, AB);
  addLight(20, 3, 107, 15, amber, 'lamp');
  pad(56, 121);
};
defineLevel('archive', { ...site, name: 'Meridian vault', seed: 422, bounds: [0, 0, 112, 132], zones: [{ type: 'archive', rect: [0, 0, 112, 132] }],
  walls: vault, extract: [56, 121], spots: { start: [56, 120], target: [56, 18] },
  uplinks: [{ x: 42, z: 105, label: 'RECEPTION', r: 60 }, { x: 60, z: 49, label: 'STACK CONTROL', r: 60 }] });

/* ---------------------------------------------------------------- Cold Storage: three wards in a row, each deeper than the last */
export const PODS: [string, number, number][] = [['KITE', 59, 18], ['MOTH', 99, 74], ['ECHO', 144, 46]];
const wards: Rect[] = [...outer(164, 92), [38, 3, 40, 38], [38, 54, 40, 89], [78, 3, 80, 10], [78, 22, 80, 66], [78, 80, 80, 89],
  [118, 3, 120, 38], [118, 54, 120, 89], [48, 44, 66, 46], [92, 44, 108, 46]];
function coolingPlant(x,z) {
  const aluminium=[.28,.37,.45];
  for(const s of [-1,1]) {
    const a=x+s*1.6;
    G.prism(a,z,.15,3.8,2.7,2.7,2.7,2.7,12,aluminium,AB);
    G.prism(a,z,3.8,4.2,2.7,2.7,1.8,1.8,12,steel,AB);
    for(const y of [.5,2.7,3.4]) G.prism(a,z,y,y+.16,2.85,2.85,2.85,2.85,12,DARK,AB);
    G.prism(a,z,3,3.13,2.8,2.8,2.8,2.8,12,ice,glow);
    G.box(a-.18,3.9,z-.18,a+.18,4.85,z+.18,steel,AB);
  }
  G.box(x-1.8,4.6,z-.18,x+1.8,4.9,z+.18,steel,AB);
  blockCells(x-3,z-1.5,x+3,z+1.5);
  addLight(x,2,z+2,9,[.16,.52,1.6],'lamp');
}
ZONES.cryo = () => {
  floor(164, 92, [.12, .17, .22]);
  walls(wards, 2.85, ice);
  for (const [i, [, x, z]] of PODS.entries()) {
    G.prism(x, z, .15, .19, 9, 9, 9, 9, 16, [.06, .21, .27], AB); G.prism(x, z, .19, .2, 7, 7, 7, 7, 16, steel, AB);
    const g = prop('pod' + i, x, .2, z);
    g.prism(0, 0, 0, .52, 3.1, 3.1, 2.65, 2.65, 10, steel, AB); g.prism(0, 0, .52, 3.65, 2.21, 2.21, 2.21, 2.21, 10, [.05, .27, .39], AB);
    g.prism(0, 0, 3.65, 4.15, 2.85, 2.85, 2.3, 2.3, 10, steel, AB);
    for (const s of [-1, 1]) {
      g.box(s * 1.14 - .13, .45, -.18, s * 1.14 + .13, 3.8, .18, steel, AB); g.box(s * .84 - .05, .45, .82, s * .84 + .05, 3.8, .93, ice, glow);
      g.box(s * .18 - .13, .66, .85, s * .18 + .13, 1.68, 1.09, DARK, AB);
    }
    g.box(-.38, 1.68, .74, .38, 2.68, 1.16, DARK, AB); g.prism(0, .92, 2.68, 3.22, .55, .55, .49, .5, 8, steel, AB); g.prism(0, 0, 3.46, 3.58, 2.34, 2.34, 2.34, 2.34, 10, ice, glow);
    blockCells(x - 1, z - 1, x + 1, z + 1); addLight(x, 2, z + 2, 9, ice, 'lamp');
    for (const s of [-1, 1]) { bench(x + s * 9, z + 8); G.box(x + s * 5 - .28, .15, Math.min(z, 46), x + s * 5 + .28, .17, Math.max(z, 46), steel, AB); G.box(x + s * 5 - .04, .17, Math.min(z, 46), x + s * 5 + .04, .19, Math.max(z, 46), [.16, .54, .67], glow); }
  }
  for (const [x, z] of [[47, 9], [71, 78], [87, 12], [111, 14], [128, 12], [128, 80], [152, 12], [152, 80]]) coolingPlant(x, z);
  for (const [x, z] of [[52, 60], [66, 62], [90, 34], [108, 56], [126, 34], [126, 58], [47, 30], [104, 28], [30, 34], [30, 58]]) bench(x, z);
  // Storage tanks in the receiving hall, off the line from the pad to the door.
  for (const z of [12, 80]) {
    for (const x of [14, 26]) { G.prism(x, z, .15, 3.8, 4, 4, 4, 4, 12, steel, AB); G.prism(x, z, 3.8, 4.2, 4, 4, 3.4, 3.4, 12, DARK, AB); G.prism(x, z, 3.05, 3.2, 4.07, 4.07, 4.07, 4.07, 12, ice, glow); blockCells(x - 2, z - 2, x + 2, z + 2); }
    G.box(14, 3.6, z - .28, 26, 3.9, z + .28, steel, AB); addLight(20, 2, z + 3, 9, ice, 'lamp');
  }
  doorway(39, 46, 8, 'z', ice); doorway(79, 16, 6, 'z', ice); doorway(79, 73, 7, 'z', ice); doorway(119, 46, 8, 'z', ice);
  supplies(34, 46 - 14); supplies(72, 50); supplies(112, 50); supplies(134, 64);
  camera(43, 34, .9); camera(84, 60, .5); camera(124, 62, -.5);
  pad(17, 46);
};
defineLevel('cryo', { ...site, name: 'Kessel cryobank', seed: 423, bounds: [0, 0, 164, 92], zones: [{ type: 'cryo', rect: [0, 0, 164, 92] }],
  walls: wards, extract: [17, 46], spots: { start: [18, 46], target: [59, 20] },
  uplinks: [{ x: 32, z: 52, label: 'RECEPTION', r: 54 }, { x: 74, z: 42, label: 'WARD BUS', r: 56 }, { x: 114, z: 42, label: 'DEEP WARD', r: 56 }] });

/* ---------------------------------------------------------------- Severance: three feeds on the rim, one core in the middle */
export const FEEDS: [string, number, number][] = [['West feed', 24, 72], ['North feed', 75, 22], ['East feed', 126, 72]];
export const GATES: Record<string, number[]> = { W: [7, 72], N: [75, 7], E: [143, 72], S: [75, 104] };
const yard: Rect[] = [...outer(150, 150), [46, 46, 66, 48], [84, 46, 104, 48], [46, 102, 66, 104], [84, 102, 104, 104],
  [46, 48, 48, 64], [46, 86, 48, 102], [102, 48, 104, 64], [102, 86, 104, 102], [18, 104, 40, 106], [110, 104, 132, 106], [40, 18, 42, 36], [108, 18, 110, 36]];
/* Bridge Out starts here: the substation that feeds the quay's winch and cranes */
function transformer(x: number, z: number) {
  G.prism(x, z, .15, 4, 3.8, 3.8, 3.8, 3.8, 12, DARK, AB);
  for (let j = 0; j < 7; j++) G.prism(x, z, .6 + j * .5, .83 + j * .5, 4.2, 4.2, 4.2, 4.2, 12, [.47, .245, .14], AB);
  G.prism(x, z, 3.96, 5, 1.6, 1.6, 1.1, 1.1, 10, steel, AB); blockCells(x - 2, z - 2, x + 2, z + 2);
}
ZONES.poweryard = () => {
  G.box(108, .15, 0, 200, .17, 46, [.04, .12, .18], [K.WATER, 0, 0, 0]); blockCells(108, 0, 200, 46, true);
  for (let x = 108; x < 200; x += 4) for (let z = 46; z < 102; z += 4) G.box(x, 0, z, x + 3.96, .14, Math.min(z + 3.96, 102), [.11, .125, .15], AB);
  G.box(108, .1, 45.6, 200, .5, 46.2, steel, AB);
  walls(yardWalls, 2.4, amber);
  const [sx, sz] = SWITCH;
  for (const d of [-12, -6, 6]) transformer(sx + d, sz - 7);
  G.box(sx - 14, 4.9, sz - 7.1, sx + 8, 5.05, sz - 6.9, steel, AB);
  panel(sx, sz, amber); lampPost(sx + 5, sz + 3, amber);
  // Two lines run from the switch to the quay.
  for (const d of [-.6, .6]) { G.box(112, .15, 72 + d - .14, sx, .2, 72 + d + .14, ice, AB); G.box(sx + d - .14, .15, sz, sx + d + .14, .2, 72, ice, AB); }
  transformer(172, 54); transformer(182, 54); transformer(120, 92); transformer(130, 92);
  for (const [x, z] of [[178, 76], [167, 64], [152, 70], [137, 66], [128, 74], [119, 64], [140, 84], [150, 90], [172, 92]]) bench(x, z);
  for (const [x, z] of [[184, 66], [166, 84], [142, 94], [124, 54], [118, 82]]) { freight('yard' + x, x, .17, z); blockCells(x - 3, z - 1.3, x + 3, z + 1.3); }
  for (const [x, z, c] of [[190, 80, ice], [164, 74, amber], [134, 80, ice], [116, 60, ice]] as [number, number, number[]][]) lampPost(x, z, c);
  supplies(122, 71);
  const g = prop('yardgate', 110, .14, 68); g.box(-.3, 0, 0, .3, 2.5, 8, steel, AB);
  for (let i = 0; i < 8; i += 2) for (const s of [-1, 1]) g.box(s * .32 - .02, 1.1, i + .3, s * .32 + .02, 1.5, i + 1.4, amber, glow);
  blockCells(109, 68, 111, 76);
  doorway(158, 64, 5, 'z', amber); doorway(110, 72, 4.4, 'z', ice);
};
ZONES.switchyard = () => {
  floor(150, 150, [.095, .12, .17]);
  for (let x = 4; x < 148; x += 4) G.box(x, .143, 3, x + .06, .15, 147, steel, AB);
  walls(yard, 2.4, amber);
  WORLD.feedBulbs = [];
  for (const [i, [, x, z]] of FEEDS.entries()) {
    const color = [amber, red, ice][i];
    // Ceramic insulators and stacked windings behind each feed box.
    for (const s of [-1, 1]) for (const [dx, dz] of i === 1 ? [[7, -10], [14, -4]] : [[4, -14], [4, -22]]) {
      const cx = x + s * dx, cz = z + dz;
      G.prism(cx, cz, .15, 4, 3.8, 3.8, 3.8, 3.8, 12, DARK, AB);
      for (let j = 0; j < 7; j++) G.prism(cx, cz, .6 + j * .5, .83 + j * .5, 4.2, 4.2, 4.2, 4.2, 12, [.47, .245, .14], AB);
      G.prism(cx, cz, 3.96, 5, 1.6, 1.6, 1.1, 1.1, 10, steel, AB); blockCells(cx - 2, cz - 2, cx + 2, cz + 2);
    }
    // Twin conduits run from the feed to the core, and go dark with it.
    for (const d of [-.6, .6]) if (i === 1) G.box(x + d - .14, .15, z, x + d + .14, .2, 70, color, AB); else G.box(Math.min(x, 75), .15, z + d - .14, Math.max(x, 75), .2, z + d + .14, color, AB);
    G.box(x - 1.6, .15, z - 1, x + 1.6, 2.3, z + 1, steel, AB); blockCells(x - 1, z - 1, x + 1, z + 1, true);
    WORLD.feedBulbs[i] = G.bulb(x - 1.3, 1.6, z - 1.05, x + 1.3, 2.12, z + 1.05, color, glow);
    addLight(x, 2, z + 2, 11, color, 'lamp'); lampPost(x - 8, z + 12, color); camera(x + 8, z + 13, i ? 0 : .4);
    bench(x - 7, z + 7); bench(x + 7, z + 7); bench(x, z + 16);
  }
  for (const [x, z] of [[22, 24], [128, 24], [20, 122], [130, 122]]) { coolingPlant(x, z); freight('yard' + x + z, x, .17, z + 7); blockCells(x - 3, z + 5.7, x + 3, z + 8.3); lampPost(x + 6, z - 5, ice); }
  // The core sits in a ring of blast walls, with a gate on every side.
  G.prism(75, 74, .1, 5, 8, 8, 6, 6, 12, steel, AB); for (const y of [1, 2.5, 4]) G.prism(75, 74, y, y + .28, 8, 8, 7.8, 7.8, 12, ice, glow);
  blockCells(71, 70, 79, 78); panel(75, 80, ice, true); addLight(75, 4, 75, 16, ice, 'lamp');
  for (const [x, z] of [[62, 64], [88, 64], [62, 88], [88, 88], [75, 95], [75, 55]]) bench(x, z);
  for (const [x, z] of [[56, 72], [94, 72]]) bench(x, z);
  WORLD.turretSpots.push([52, 52], [98, 98]);
  supplies(54, 96); supplies(96, 54); supplies(66, 118);
  G.box(74.7, .1, 107.7, 75.3, 3, 108.3, steel, AB); WORLD.sirenBulb = G.bulb(74.5, 2.7, 107.5, 75.5, 3.4, 108.5, red, glow);
  for (const x of [62, 88]) { lampPost(x, 112); bench(x, 122); }
  doorway(75, 104.3, 8, 'x', amber); doorway(75, 45.7, 8, 'x', red); doorway(45.7, 75, 10, 'z', amber); doorway(104.3, 75, 10, 'z', ice);
  pad(75, 136);
};
defineLevel('switchyard', { ...site, name: 'Meridian grid', seed: 424, bounds: [0, 0, 150, 150], zones: [{ type: 'switchyard', rect: [0, 0, 150, 150] }],
  walls: yard, extract: [75, 136], spots: { start: [75, 135], target: [75, 82] },
  uplinks: [{ x: 69, z: 127, label: 'SWITCHYARD', r: 78 }, { x: 58, z: 80, label: 'CORE BUS', r: 78 }] });
