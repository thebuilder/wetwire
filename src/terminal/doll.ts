// The agent figure as real pixels: body data from art/doll/*.px, with the face, hair and cyborg mods drawn
// on top by rule. Every pixel is a brightness level and a hue, so features stay readable on the tube
// and an agent's look is plain data that can be saved and edited.
import type { Hue } from './term';
import femPx from '../../art/doll/f.px?raw';
import malePx from '../../art/doll/m.px?raw';

export type Sex = 'm' | 'f';
export const HAIRS = ['bald', 'crop', 'slick', 'mohawk', 'bob'] as const;
export const BROWS = ['flat', 'angry', 'raised', 'none'] as const;
export const MOUTHS = ['line', 'grim', 'smirk', 'lips'] as const;
export const SKINS = [0, 1, 2] as const;
export const MOD_PARTS = ['arms', 'legs', 'chest', 'eyes', 'heart', 'brain'] as const;
export type ModPart = typeof MOD_PARTS[number];
export interface AgentLook {
  sex: Sex;
  skin: typeof SKINS[number];
  hair: typeof HAIRS[number];
  brow: typeof BROWS[number];
  mouth: typeof MOUTHS[number];
  scar: boolean;
  mods: Record<ModPart, number>;
}

const FRAME = {
  m: { armL: 19, armR: 46, legY: 66, handL: 15, handR: 50 },
  f: { armL: 20, armR: 44, legY: 64, handL: 14, handR: 51 },
};
const HAIRLINE = 6;
// Fixed clusters of highlights survive downscaling much better than single strands.
// Each cut is aligned with the 16-pixel-wide head in the two body sprites.
const HAIR: Record<AgentLook['hair'],string[]> = {
  bald: [],
  crop: [
    '    1221221',
    '  12343333221',
    ' 1343222222210',
    ' 2322111111110',
    ' 12100000000110',
    ' 11        0010',
    ' 01         010',
    ' 01          10',
    ' 0           00',
  ],
  slick: [
    '    12222321',
    '  123444332210',
    ' 13432211232110',
    ' 24211111112210',
    '131000011101110',
    '021    00  0110',
    '01          010',
    '01           10',
    '00           00',
  ],
  mohawk: [
    '      35541',
    '     145541',
    '     155531',
    '     145521',
    '     135421',
    '     124310',
    '      1321',
    '       01',
  ],
  bob: [
    '      12221',
    '    234432211',
    '  134432111221',
    ' 14432111111221',
    '1433211100111210',
    '13211100  011210',
    '121100     01110',
    '1210        0110',
    '110          010',
    '120          010',
    '130          010',
    '130          010',
    '120          010',
    '120          010',
    '1210        0110',
    '1210        0110',
    '1210        0110',
    '1110        0110',
    '110          010',
    '10            10',
    '0              0',
  ],
};
const W = 66, H = 137;
/** Brightness per level. The steps are wide so a one-level difference still shows through the CRT. */
const GLOW = [0.1, 0.24, 0.4, 0.56, 0.76, 1];

const parse = (text: string) => {
  const rows = text.split('\n'), lv = new Int8Array(W * H).fill(-1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = (rows[y] || '')[x]; if (c && c !== ' ') lv[y * W + x] = +c; }
  return lv;
};
const BODY: Record<Sex, Int8Array> = { m: parse(malePx), f: parse(femPx) };

function partAt(sex: Sex, x: number, y: number): ModPart | 'head' {
  const F = FRAME[sex];
  if (y < 22) return 'head';
  if (y < F.legY) return x <= F.armL || x >= F.armR ? 'arms' : 'chest';
  return y <= 84 && (x <= F.handL || x >= F.handR) ? 'arms' : 'legs';
}

/** focus lights one cyborg part in the accent colour, to show where a mod goes. */
export function buildDoll(look: AgentLook, focus?: ModPart) {
  const { sex, mods } = look, base = BODY[sex];
  const lv = new Int8Array(base), hu = new Uint8Array(W * H);
  const at = (x: number, y: number) => y * W + x;
  const set = (x: number, y: number, l: number, hue: Hue = 0) => { if (x < 0 || y < 0 || x >= W || y >= H) return; lv[at(x, y)] = l; hu[at(x, y)] = hue; };
  /** Sets a pixel and its mirror image. k counts outward from the figure's centre line. */
  const both = (k: number, y: number, l: number, hue: Hue = 0) => { set(32 - k, y, l, hue); set(33 + k, y, l, hue); };

  // Preserve the key light on the brow, bridge and cheekbones across skin tones.
  const palette = [[0,1,2,3,4,5],[0,1,2,2,3,5],[0,1,1,2,3,4]][look.skin];
  for (let i=0; i<20*W; i++) if (lv[i]>=0) lv[i]=palette[lv[i]];
  const paint = (x:number,y:number,row:string) => {
    for (let i=0; i<row.length; i++) if (row[i]!==' ') set(x+i,y,Number(row[i]));
  };
  HAIR[look.hair].forEach((row,y)=>paint(25,y,row));

  const eye = 11;
  // Align the gaze with the optical implants.
  paint(28,eye,'1402  2041');
  if (look.brow==='angry') {
    paint(28,eye-2,'110    011');
    paint(28,eye-1,'  10  01');
  } else if (look.brow==='raised') {
    paint(28,eye-3,' 111');
    paint(28,eye-2,'1     1111');
  } else if (look.brow==='flat') paint(28,eye-2,'1111  1111');
  const mouth = sex==='m' ? 16 : 17;
  if (look.mouth==='grim') paint(30,mouth,'100001');
  if (look.mouth==='line') paint(31,mouth,'1001');
  if (look.mouth==='smirk') {
    paint(31,mouth,'1111');
    set(35,mouth-1,1);
  }
  if (look.mouth==='lips') {
    paint(30,mouth,'211112');
    paint(32,mouth+1,'32');
  }
  if (look.scar) {
    for (let i=0; i<7; i++) if (i!==3) set(37-Math.floor(i/3),eye-3+i,i<3 ? 1 : 3);
  }

  /* ---------------------------------------------------------------- cyborg mods */
  const glow: Hue[] = [0, 0, 2, 1];
  for (const part of ['arms', 'legs', 'chest'] as const) {
    const v = mods[part]; if (!v) continue;
    for (let y = 22; y < H; y++) {
      let x = 0;
      while (x < W) {
        if (lv[at(x, y)] < 0 || partAt(sex, x, y) !== part) { x++; continue; }
        let e = x; while (e + 1 < W && lv[at(e + 1, y)] >= 0 && partAt(sex, e + 1, y) === part) e++;
        const len = e - x + 1;
        if (len >= 4) {
          if (v === 1) { if (y % 9 === 4 && len >= 5) { set(x + 1, y, 5); set(e - 1, y, 5); } }
          else if (part === 'chest') { if (y % 2 === 0 && y > 26 && y < 56) { set(x + Math.floor(len * 0.25), y, 5, glow[v]); set(e - Math.floor(len * 0.25), y, 5, glow[v]); } }
          else if (y % 2 === 0 && (part !== 'legs' || y >= FRAME[sex].legY + 10)) set(x + Math.floor(len / 2), y, 5, glow[v]);
        }
        x = e + 1;
      }
    }
  }
  if (mods.eyes === 1) for (const k of [1, 2]) both(k, eye, 5, 1);
  else if (mods.eyes >= 2) {
    const hue: Hue = mods.eyes === 2 ? 2 : 1;
    for (let k = 0; k <= 5; k++) { both(k, eye, 2, hue); both(k, eye + 1, 0); }
    for (const k of [1, 2]) both(k, eye, 5, hue);
  }
  if (mods.brain) { const hue = glow[mods.brain]; for (let k = 0; k < 5; k += 2) both(k, HAIRLINE - 2, 5, hue); if (mods.brain > 1) both(0, HAIRLINE - 3, 5, hue); }
  if (mods.heart) { for (let y = 30; y <= 35; y++) for (let x = 35; x <= 40; x++) set(x, y, x === 35 || x === 40 || y === 30 || y === 35 ? 0 : 2); const hue = glow[Math.max(2, mods.heart)]; for (const [x, y] of [[37, 32], [38, 32], [37, 33], [38, 33]]) set(x, y, mods.heart === 1 ? 4 : 5, mods.heart === 1 ? 0 : hue); }

  if (focus) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = at(x, y); if (lv[i] < 0) continue;
    const hit = focus === 'eyes' ? y >= eye - 1 && y <= eye + 1 && x >= 28 && x <= 37
      : focus === 'brain' ? y <= HAIRLINE + 1
      : focus === 'heart' ? y >= 29 && y <= 36 && x >= 34 && x <= 41
      : partAt(sex, x, y) === focus;
    if (hit) hu[i] = hu[i] || 2;
  }
  return { lv, hu };
}

// Crop the campaign sprite at the shoulders. Keep the saved face and implants,
// with the agent's order colour in the collar and hair highlights.
export function agentPortrait(look: AgentLook, accent: string) {
  const { lv, hu } = buildDoll(look);
  const c = document.createElement('canvas');
  c.width = 34; c.height = 26; c.className = 'portrait';
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d')!;
  const skin = ['#191c2a','#5a3e44','#a36455','#d69576','#ffce9c','#ffead2'];
  const trim = ['#090f1d','#19263b','#35465b','#507187','#86a3ae',accent];
  for (let y=0; y<c.height; y++) for (let x=0; x<c.width; x++) {
    const sx = x + (W-c.width)/2, i = y*W+sx;
    if (lv[i]<0) continue;
    const hair = HAIR[look.hair][y]?.[sx-25]?.trim();
    const palette = hair || y>=20 ? trim : skin;
    g.fillStyle = hu[i]===1 ? '#ff6584' : hu[i]===2 ? '#ffcc61' : palette[lv[i]];
    g.fillRect(x,y,1,1);
  }
  return c;
}

const cache = new Map<string, HTMLCanvasElement>();
/** The look as a bitmap with its brightness in each pixel's hue channel, ready for Term.pixels(). */
export function dollBitmap(look: AgentLook, focus?: ModPart) {
  const key = JSON.stringify(look) + (focus || '');
  const hit = cache.get(key); if (hit) return hit;
  const { lv, hu } = buildDoll(look, focus);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, im = g.createImageData(W, H), o = im.data;
  for (let i = 0; i < W * H; i++) {
    if (lv[i] < 0) continue;
    o[i * 4 + (hu[i] === 1 ? 1 : hu[i] === 2 ? 2 : 0)] = Math.round(GLOW[lv[i]] * 255);
    o[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  if (cache.size > 64) cache.clear();
  cache.set(key, c);
  return c;
}
