import { K } from './core';
import { AB, DARK, G, WORLD, blockCells } from './world_head';
import { addLight, anchor, cable, solid, lampPost } from './city_fns';
import { defineLevel, ZONES } from './layout';
import { SWITCH, amber, bench, camera, freight, glow, ice, pad, panel, prop, red, site, steel, supplies, yardWalls } from './sites';

// The three last contracts. Each is one fight that changes shape: aisles that close, a rescue that grows, a siege.
type Rect = number[];
function floor(w: number, d: number, col: number[]) {
  for (let x = 0; x < w; x += 4) for (let z = 0; z < d; z += 4) G.box(x, 0, z, x + 3.96, .14, z + 3.96, col, AB);
}
function walls(list: Rect[], h: number, trim: number[], body = steel) {
  for (const [x, z, r, b] of list) {
    solid(x, 0, z, r, h, b, body, AB); blockCells(x, z, r, b);
    G.box(x - .06, .14, z - .06, r + .06, .5, b + .06, DARK, AB);
    G.box(x, h, z, r, h + .1, b, DARK, AB);
    G.box(x, h + .07, b - .09, r, h + .13, b, trim, glow);
    for (let i = x + 1; i < r; i += 4) G.box(i, .14, b, i + .16, h - .05, b + .12, DARK, AB);
  }
}
/** One room's floor: big slabs in two tones, or reflective tile. */
function slabs([x0, z0, x1, z1]: Rect, a: number[], b: number[], size = 4, wet = false) {
  for (let x = x0; x < x1; x += size) for (let z = z0; z < z1; z += size)
    G.box(x, 0, z, Math.min(x1, x + size - .05), .14, Math.min(z1, z + size - .05), ((x - x0) / size + (z - z0) / size) % 2 ? b : a, wet ? [K.WALK, 0, 0, 0] : AB);
}
/** Paint on the floor: a ward number, large enough to read from across the room. */
const SEGMENTS = ['', '23', '12457', '12347'];
function stencil(n: number, x: number, z: number, s: number, col: number[]) {
  const bar = (x0: number, z0: number, x1: number, z1: number) => G.box(x + x0 * s, .141, z + z0 * s, x + x1 * s, .155, z + z1 * s, col, AB);
  for (const k of SEGMENTS[n]) {
    if (k === '1') bar(-.5, -1, .5, -.78); if (k === '2') bar(.28, -1, .5, 0); if (k === '3') bar(.28, 0, .5, 1);
    if (k === '4') bar(-.5, .78, .5, 1); if (k === '5') bar(-.5, 0, -.28, 1); if (k === '7') bar(-.5, -.11, .5, .11);
  }
}
/** Black and yellow edging round a hole, a dock or a machine. */
function hazard(x0: number, z0: number, x1: number, z1: number) {
  const along = x1 - x0 > z1 - z0, n = Math.round(along ? x1 - x0 : z1 - z0);
  for (let i = 0; i < n; i++) if (along) G.box(x0 + i, .14, z0, x0 + i + 1, .17, z1, i % 2 ? DARK : [.62, .4, .06], AB); else G.box(x0, .14, z0 + i, x1, .17, z0 + i + 1, i % 2 ? DARK : [.62, .4, .06], AB);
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
/** A reading desk under a green shade. */
function desk(x: number, z: number) {
  for (const s of [-1.7, 1.4]) G.box(x + s, .14, z - .7, x + s + .3, .9, z + .7, [.2, .11, .06], AB);
  G.box(x - 1.9, .9, z - .85, x + 1.9, 1.04, z + .85, [.42, .24, .12], AB); G.box(x - .9, 1.04, z - .3, x - .1, 1.07, z + .5, [.6, .55, .42], AB); G.box(x + .3, 1.04, z - .5, x + .9, 1.16, z, [.32, .12, .1], AB);
  G.box(x + 1.16, 1.04, z - .1, x + 1.26, 1.5, z, [.5, .38, .14], AB); G.box(x + .8, 1.5, z - .3, x + 1.62, 1.68, z + .2, [.2, 1, .5], glow);
  WORLD.cover.push({ x0: x - 2, z0: z - 1, x1: x + 2, z1: z + 1, top: 1.1 }); blockCells(x - 2, z - 1, x + 2, z + 1, true); addLight(x + 1, 1.6, z + .5, 5, [.35, 1.1, .55], 'lamp');
}
/** Boxed files on a pallet, on their way in or to the shredder. */
function pallet(x: number, z: number) {
  G.box(x - 1.5, .14, z - 1, x + 1.5, .3, z + 1, [.3, .2, .11], AB);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) G.box(x - 1.45 + i, .3, z - .95 + j, x - .5 + i, 1.12 - (i * 3 + j * 5 + x) % 3 * .14, z - .05 + j, (i + j + z) % 3 ? [.42, .31, .18] : [.52, .42, .28], AB);
  WORLD.cover.push({ x0: x - 2, z0: z - 1, x1: x + 2, z1: z + 1, top: 1.1 }); blockCells(x - 2, z - 1, x + 2, z + 1, true);
}
ZONES.archive = () => {
  slabs([0, 0, 112, 29], [.4, .45, .5], [.31, .35, .4], 2, true);
  slabs([0, 29, 112, 53], [.11, .27, .2], [.085, .22, .165]);
  slabs([0, 53, 112, 99], [.3, .14, .11], [.24, .11, .09]);
  slabs([0, 99, 112, 132], [.32, .27, .2], [.26, .22, .165], 6);
  walls(vault, 2.85, amber, [.36, .29, .22]);
  for (const x of [11, 29, 47, 65, 83, 101]) for (const z of [36, 42]) desk(x, z);
  for (const x of [20, 56, 92]) G.box(x - 2.4, .14, 30, x + 2.4, .155, 53, [.42, .3, .1], AB);
  // Deposit boxes line the back of the vault.
  for (const x of [20, 56, 92]) for (let i = -7; i < 7; i++) for (let j = 0; j < 4; j++) if (i < -1 || i > 0 || j > 2) G.box(x + i * 2 + .1, .4 + j * .58, 3, x + i * 2 + 1.9, .9 + j * .58, 3.12, (i * 5 + j * 3 + 90) % 7 ? [.34, .38, .43] : [.55, .42, .16], AB);
  for (const [x, z] of [[42, 116], [70, 116], [88, 118], [104, 118], [31, 106], [10, 91], [56, 91], [102, 91]]) pallet(x, z);
  for (const [x, z] of [[8, 40], [38, 34], [74, 34], [104, 40]]) addLight(x, 3, z, 12, [.4, 1.1, .6], 'lamp');
  for (const [x, z] of [[42, 108], [72, 124], [98, 112]]) addLight(x, 3, z, 13, [1.4, .85, .35], 'lamp');
  for (const [b, x] of BAYS.entries()) {
    for (const z of [55, 85.6]) G.box(x - 17, .15, z, x + 17, .2, z + .16, [.42, .44, .48], AB);
    for (const [i, dx] of SHELF.open.entries()) {
      const g = prop('shelf' + b + i, x + dx, .16, 70);
      g.box(-3.5, 0, -16, 3.5, .22, 16, DARK, AB);
      g.box(-3.4, .22, -15.9, 3.4, 2.5, 15.9, [.15, .12, .1], AB);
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
defineLevel('archive', { ...site, indoors: true, air: { fog: [.02, .016, .014], fogDen: .006, sky: [.11, .11, .115], key: [.17, .155, .13] }, name: 'Meridian vault', seed: 422, bounds: [0, 0, 112, 132], zones: [{ type: 'archive', rect: [0, 0, 112, 132] }],
  walls: vault, extract: [56, 121], spots: { start: [56, 120], target: [56, 18] },
  uplinks: [{ x: 42, z: 105, label: 'RECEPTION', r: 60 }, { x: 60, z: 49, label: 'STACK CONTROL', r: 60 }] });

/* ---------------------------------------------------------------- Cold Storage: three wards in a row, each deeper than the last */
export const PODS: [string, number, number][] = [['KITE', 59, 18], ['MOTH', 99, 74], ['ECHO', 144, 46]];
const wards: Rect[] = [...outer(164, 92), [38, 3, 40, 38], [38, 54, 40, 89], [78, 3, 80, 10], [78, 22, 80, 66], [78, 80, 80, 89],
  [118, 3, 120, 38], [118, 54, 120, 89], [52, 44, 72, 46], [90, 44, 110, 46]];
const violet = [1, .34, .95], FROST = [.34, .42, .48], DIM = [K.LAMP, .42, 0, 0];
/** Upright pods, back to back: a wall of sleepers with an aisle on each side. A dead one has a red lamp. */
function podBank(x0: number, z: number, count: number, color: number[]) {
  const x1 = x0 + count * 2;
  G.box(x0, .14, z - 1, x1, .5, z + 1, DARK, AB); G.box(x0, 2.62, z - .8, x1, 2.86, z + .8, FROST, AB); G.box(x0, 2.86, z - .16, x1, 3.05, z + .16, steel, AB);
  for (let i = 0; i < count; i++) {
    const x = x0 + i * 2 + 1, gone = (x * 7 + z * 3) % 11 < 2;
    G.box(x - .92, .5, z - .66, x + .92, 2.62, z + .66, steel, AB);
    for (const s of [-1, 1]) {
      const face = (a: number, y0: number, b: number, y1: number, d: number, col: number[], aux = AB) => G.box(x + a, y0, z + s * d - .03, x + b, y1, z + s * d + .03, col, aux);
      face(-.7, .62, .7, 2.5, .69, gone ? [.05, .06, .08] : color, gone ? AB : DIM);
      face(-.3, .7, .3, 1.75, .74, [.03, .06, .09]); face(-.17, 1.8, .17, 2.16, .74, [.03, .06, .09]);
      for (const e of [-.8, .8]) face(e - .1, .5, e + .1, 2.62, .74, FROST);
      face(-.2, 2.67, .2, 2.8, .84, gone ? red : color, glow);
    }
  }
  blockCells(x0, z - 1, x1, z + 1);
  for (const s of [-1, 1]) addLight((x0 + x1) / 2, 1.6, z + s * 2, count + 3, color.map((c) => c * .9), 'lamp');
}
/** A pod on its back: waist high, so it is cover you can shoot across. */
function coffin(x: number, z: number, color: number[]) {
  G.box(x - 1.9, .14, z - .8, x + 1.9, .72, z + .8, steel, AB); G.box(x - 1.98, .3, z - .88, x + 1.98, .42, z + .88, FROST, AB);
  G.box(x - 1.3, .72, z - .62, x + 1.72, .98, z + .62, color, DIM); G.box(x - .9, .98, z - .22, x + .9, 1.01, z + .22, [.03, .06, .09], AB); G.box(x + 1, .98, z - .17, x + 1.36, 1.01, z + .17, [.03, .06, .09], AB);
  G.box(x - 1.9, .72, z - .8, x - 1.3, 1.16, z + .8, FROST, AB); G.box(x - 1.72, 1.16, z - .3, x - 1.48, 1.2, z + .3, color, glow);
  WORLD.cover.push({ x0: x - 2, z0: z - 1, x1: x + 2, z1: z + 1, top: 1.1 }); blockCells(x - 2, z - 1, x + 2, z + 1, true);
}
/** An operating table with its lamp swung out on an arm, and a tray stand. */
function theatre(x: number, z: number) {
  G.box(x - .5, .14, z - .4, x + .5, .7, z + .4, DARK, AB); G.box(x - 1.8, .7, z - .7, x + 1.8, .95, z + .7, [.62, .66, .7], AB); G.box(x - 1.7, .95, z - .55, x + 1.7, 1.08, z + .55, [.12, .32, .34], AB);
  G.box(x - 1.95, .14, z - .98, x - 1.75, 3.3, z - .78, steel, AB); G.box(x - 1.95, 3.18, z - .98, x + .1, 3.3, z - .78, steel, AB); G.box(x - .06, 3.18, z - .98, x + .1, 3.3, z + .1, steel, AB);
  G.prism(x, z, 3.02, 3.2, 1.7, 1.7, 1.7, 1.7, 8, [.6, .62, .68], AB); G.prism(x, z, 2.94, 3.02, 1.4, 1.4, 1.5, 1.5, 8, [1, .95, 1], glow);
  G.box(x + 2.2, .14, z - .4, x + 2.8, 1.1, z + .4, FROST, AB); G.box(x + 2.24, 1.1, z - .34, x + 2.76, 1.14, z + .34, [.7, .1, .16], AB);
  WORLD.cover.push({ x0: x - 2, z0: z - 1, x1: x + 3, z1: z + 1, top: 1.1 }); blockCells(x - 2, z - 1, x + 3, z + 1, true);
  addLight(x, 2.8, z, 8, [1.5, 1.15, 1.6], 'lamp');
}
/** Glass between two bays: it stops people, not shots. */
function screen(x0: number, z0: number, x1: number, z1: number) {
  G.box(x0, .14, z0, x1, .8, z1, [.5, .53, .58], AB); const long = x1 - x0 > z1 - z0, ix = long ? 0 : .38, iz = long ? .38 : 0;
  G.box(x0 + ix, .8, z0 + iz, x1 - ix, 1.12, z1 - iz, violet, DIM);
  for (const [x, z] of [[x0, z0], [x1 - .3, z1 - .3]]) G.box(x, .92, z, x + .3, 1.5, z + .3, FROST, AB);
  WORLD.cover.push({ x0, z0, x1, z1, top: 1.1 }); blockCells(x0, z0, x1, z1, true);
}
/** Open coolant with a kerb. Shots cross it and people go round. */
function coolant(x0: number, z0: number, x1: number, z1: number) {
  G.box(x0, .1, z0, x1, .17, z1, [.04, .16, .24], [K.WATER, 0, 0, 0]); blockCells(x0, z0, x1, z1, true);
}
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
  slabs([0, 0, 40, 92], [.34, .27, .2], [.27, .22, .165]);
  slabs([40, 0, 80, 92], [.15, .33, .41], [.11, .27, .34], 4, true);
  slabs([80, 0, 120, 92], [.52, .48, .57], [.4, .36, .46], 2, true);
  slabs([120, 0, 164, 92], [.16, .18, .37], [.12, .14, .3], 6, true);
  walls(wards, 2.85, ice, [.3, .35, .41]);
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
    for (const s of [-1, 1]) { if (i < 2) bench(x + s * 9, z + 8); G.box(x + s * 5 - .28, .15, Math.min(z, 46), x + s * 5 + .28, .17, Math.max(z, 46), steel, AB); G.box(x + s * 5 - .04, .17, Math.min(z, 46), x + s * 5 + .04, .19, Math.max(z, 46), [.16, .54, .67], glow); }
  }
  for (const [x, z] of [[47, 9], [71, 78], [87, 12], [111, 14], [128, 12], [128, 80], [152, 12], [152, 80]]) coolingPlant(x, z);
  // Ward 1, the farm: rows of sleepers with an aisle between each pair, and a lane down both sides.
  for (const [x, z, n] of [[50, 9, 3], [62, 9, 3], [48, 31, 4], [62, 31, 4], [48, 53, 5], [62, 60, 4], [48, 67, 5], [48, 81, 5]]) podBank(x, z, n, ice);
  for (const [x, z] of [[52, 38], [58, 38], [66, 38], [64, 53], [69, 53], [50, 60], [56, 60], [64, 68], [69, 68], [50, 74], [56, 74]]) coffin(x, z, ice);
  // Ward 2, where they are taken apart.
  for (const [x, z] of [[90, 29], [90, 37], [106, 29], [106, 37], [90, 53], [106, 53], [100, 14]]) theatre(x, z);
  for (const [x0, z0, x1, z1] of [[97, 26, 98, 40], [84, 32, 95, 33], [102, 32, 112, 33], [97, 49, 98, 58], [88, 60, 94, 61], [104, 60, 110, 61], [86, 20, 94, 21], [104, 20, 114, 21]]) screen(x0, z0, x1, z1);
  for (const [x, z] of [[86, 8], [92, 8], [86, 84], [92, 84], [110, 84]]) coffin(x, z, violet);
  for (const [x, z] of [[84, 44], [114, 48], [100, 66], [84, 74], [114, 74], [84, 20], [113, 12]]) addLight(x, 3, z, 13, [.95, .5, 1.15], 'lamp');
  // Ward 3: ECHO stands on an island in the coolant, with a crossing on each side.
  for (const [x0, z0, x1, z1] of [[133, 35, 141, 39], [147, 35, 155, 39], [133, 53, 141, 57], [147, 53, 155, 57], [133, 39, 137, 43], [133, 49, 137, 53], [151, 39, 155, 43], [151, 49, 155, 53]]) coolant(x0, z0, x1, z1);
  for (const [x0, z0, x1, z1] of [[132, 34, 141, 35], [147, 34, 156, 35], [132, 57, 141, 58], [147, 57, 156, 58], [132, 35, 133, 43], [132, 49, 133, 57], [155, 35, 156, 43], [155, 49, 156, 57]]) hazard(x0, z0, x1, z1);
  for (const [x0, z0, x1, z1] of [[141, 35, 147, 39], [141, 53, 147, 57], [133, 43, 137, 49], [151, 43, 155, 49]]) for (let i = 0; i < 8; i++)
    if (x1 - x0 > z1 - z0) G.box(x0, .14, z0 + i * .5, x1, .19, z0 + i * .5 + .36, steel, AB); else G.box(x0 + i * .5, .14, z0, x0 + i * .5 + .36, .19, z1, steel, AB);
  for (const [x, z] of [[135, 37], [153, 37], [135, 55], [153, 55]]) addLight(x, 1, z, 11, [.1, .55, 1.5], 'lamp');
  for (const [x, z, n] of [[134, 12, 6], [134, 80, 6], [124, 24, 4], [142, 24, 5], [124, 68, 4], [142, 68, 5]]) podBank(x, z, n, red.map((c, i) => [.85, .3, .55][i]));
  for (const [x, z] of [[128, 34], [128, 58]]) bench(x, z);
  coffin(139, 41, ice); coffin(149, 51, ice);
  for (const [x, z] of [[158, 46], [124, 14], [124, 78]]) addLight(x, 3, z, 13, [1.3, .16, .3], 'lamp');
  // The receiving hall: a loading dock, with sleepers waiting on their pallets.
  for (const z of [26, 46, 66]) { G.box(3, .14, z - 5, 3.3, 3.4, z + 5, [.24, .2, .16], AB); for (let i = 0; i < 6; i++) G.box(3.3, .5 + i * .48, z - 4.6, 3.36, .6 + i * .48, z + 4.6, DARK, AB); G.box(3.3, 3.1, z - 5, 3.4, 3.3, z + 5, amber, glow); hazard(3.4, z - 5, 4.4, z + 5); addLight(6, 3, z, 13, [1.5, .85, .3], 'lamp'); }
  for (const z of [26, 66]) for (const x of [9, 15]) coffin(x, z, ice);
  for (const [x, z] of [[21, 25], [21, 67], [10, 33.5], [10, 58.5]]) { freight('dock' + x + z, x, .17, z); blockCells(x - 3, z - 1.3, x + 3, z + 1.3); }
  for (const [x, z] of [[30, 34], [30, 58]]) bench(x, z);
  for (const [x, z] of [[33, 20], [33, 72], [28, 46]]) addLight(x, 3, z, 13, [1.25, .72, .28], 'lamp');
  for (const z of [38.4, 53.2]) G.box(24, .141, z, 38, .155, z + .4, [.62, .4, .06], AB);
  // Every ward has its number on the floor inside the door.
  stencil(1, 45, 46, 3, [.75, .9, .95]); stencil(2, 84.5, 28, 1.8, [.35, .12, .4]); stencil(2, 86, 68, 2.2, [.35, .12, .4]); stencil(3, 126, 46, 3, [.85, .2, .3]);
  // Storage tanks in the receiving hall, off the line from the pad to the door.
  for (const z of [12, 80]) {
    for (const x of [14, 26]) { G.prism(x, z, .15, 3.8, 4, 4, 4, 4, 12, steel, AB); G.prism(x, z, 3.8, 4.2, 4, 4, 3.4, 3.4, 12, DARK, AB); G.prism(x, z, 3.05, 3.2, 4.07, 4.07, 4.07, 4.07, 12, ice, glow); blockCells(x - 2, z - 2, x + 2, z + 2); }
    G.box(14, 3.6, z - .28, 26, 3.9, z + .28, steel, AB); addLight(20, 2, z + 3, 9, ice, 'lamp');
  }
  doorway(39, 46, 8, 'z', ice); doorway(79, 16, 6, 'z', ice); doorway(79, 73, 7, 'z', ice); doorway(119, 46, 8, 'z', ice);
  supplies(34, 46 - 14); supplies(75, 50); supplies(112, 50); supplies(134, 64);
  camera(43, 34, .9); camera(84, 60, .5); camera(124, 62, -.5);
  pad(17, 46);
};
defineLevel('cryo', { ...site, indoors: true, air: { fog: [.01, .02, .035], fogDen: .006, sky: [.105, .125, .17], key: [.14, .165, .21] }, name: 'Kessel cryobank', seed: 423, bounds: [0, 0, 164, 92], zones: [{ type: 'cryo', rect: [0, 0, 164, 92] }],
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
/** A row of breaker cabinets, tall enough to break a line of fire. */
function switchgear(x: number, z: number, color: number[]) {
  G.box(x - 3, .1, z - 1, x + 3, .3, z + 1, DARK, AB); G.box(x - 3, 2.3, z - 1, x + 3, 2.42, z + 1, DARK, AB);
  for (let i = -3; i < 3; i += 2) {
    G.box(x + i + .05, .3, z - .9, x + i + 1.95, 2.3, z + .9, [.3, .32, .35], AB);
    for (const s of [-1, 1]) { G.box(x + i + .3, 1.5, z + s * .92 - .02, x + i + 1.7, 1.9, z + s * .92 + .02, DARK, AB); G.box(x + i + .4, 1.62, z + s * .95 - .02, x + i + .7 + (i + 3) * .2, 1.76, z + s * .95 + .02, color, glow); }
  }
  blockCells(x - 3, z - 1, x + 3, z + 1);
}
ZONES.switchyard = () => {
  G.box(0, 0, 0, 150, .1, 150, [1, 1, 1], [K.DIRT, 0, 0, 0]);
  slabs([3, 46, 46, 104], [.36, .25, .13], [.29, .2, .105]); slabs([46, 3, 104, 46], [.36, .14, .15], [.29, .11, .125]); slabs([104, 46, 147, 104], [.14, .29, .38], [.11, .235, .31]);
  slabs([46, 104, 104, 147], [.27, .28, .31], [.22, .23, .26], 6); slabs([46, 46, 104, 104], [.2, .23, .33], [.16, .185, .27], 4, true);
  walls(yard, 2.4, amber, [.33, .34, .38]);
  // Coolant basins inside the ring: the gates open onto them, and shots cross.
  for (const [x0, z0, x1, z1] of [[50, 57, 57, 65], [93, 57, 100, 65], [50, 84, 57, 92], [93, 84, 100, 92]]) {
    coolant(x0, z0, x1, z1); hazard(x0 - 1, z0 - 1, x1 + 1, z0); hazard(x0 - 1, z1, x1 + 1, z1 + 1); hazard(x0 - 1, z0, x0, z1); hazard(x1, z0, x1 + 1, z1);
    addLight((x0 + x1) / 2, 1, (z0 + z1) / 2, 11, [.1, .55, 1.5], 'lamp');
  }
  anchor(72.4, 4.9, 71.4, 77.6, 5.3, 76.6, steel);
  // Overhead lines from a gantry behind each feed to the head of the core.
  for (const [i, [gx, gz]] of [[15, 72], [75, 13], [135, 72]].entries()) {
    const side = i === 1, at = (d: number): [number, number, number] => side ? [gx + d, 8.6, gz] : [gx, 8.6, gz + d];
    for (const d of [-7, 7]) { const [x, , z] = at(d); G.box(x - .4, .1, z - .4, x + .4, 9.4, z + .4, [.42, .44, .48], AB); G.box(x - .9, .1, z - .9, x + .9, .7, z + .9, DARK, AB); blockCells(x - 1, z - 1, x + 1, z + 1); }
    if (side) G.box(gx - 8, 9, gz - .3, gx + 8, 9.5, gz + .3, [.42, .44, .48], AB); else G.box(gx - .3, 9, gz - 8, gx + .3, 9.5, gz + 8, [.42, .44, .48], AB);
    for (const d of [-4, 0, 4]) { const [x, y, z] = at(d); anchor(x - .3, y - .2, z - .3, x + .3, 9, z + .3, [.47, .245, .14]); cable([x, y - .1, z], [75 + (side ? d * .5 : 0), 5.2, 74 + (side ? 0 : d * .5)], 1.6, [amber, red, ice][i].map((c) => c * .5)); }
  }
  for (const [x, z, c] of [[10, 91, amber], [10, 98, amber], [38, 54, amber], [32, 97, amber], [40, 97, amber], [54, 30, red], [54, 38, red], [96, 30, red], [96, 38, red], [52, 10, red], [98, 10, red],
    [140, 91, ice], [140, 98, ice], [112, 54, ice], [110, 97, ice], [118, 97, ice], [52, 114, ice], [98, 114, ice], [58, 131, ice], [92, 131, ice], [52, 140, ice], [98, 140, ice]] as [number, number, number[]][]) switchgear(x, z, c);
  for (const [x, z, c] of [[36, 60, amber], [36, 90, amber], [58, 32, red], [92, 32, red], [116, 60, ice], [116, 90, ice]] as [number, number, number[]][]) addLight(x, 3, z, 14, c.map((v) => v * 1.4), 'lamp');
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
defineLevel('switchyard', { ...site, air: { fog: [.008, .014, .04], fogDen: .01, sky: [.085, .1, .165], key: [.12, .15, .24] }, name: 'Meridian grid', seed: 424, bounds: [0, 0, 150, 150], zones: [{ type: 'switchyard', rect: [0, 0, 150, 150] }],
  walls: yard, extract: [75, 136], spots: { start: [75, 135], target: [75, 82] },
  uplinks: [{ x: 69, z: 127, label: 'SWITCHYARD', r: 78 }, { x: 58, z: 80, label: 'CORE BUS', r: 78 }] });
