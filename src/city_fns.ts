import { K, pick, ri, rng, rr } from './core';
import { AB, BCOLS, DARK, G, NEONS, WORLD, barrels, blockCells } from './world_head';
import { floodPole, tree } from './world_build';
import { CTX, C_VOID, groundY, lci, setGround } from './layout';

export let DISTRICT = 'downtown';
export function setDISTRICT(v: typeof DISTRICT) { return DISTRICT = v; }
export function addLight(x, y, z, r, c, kind, bulb=null) { const L = { x, y, z, r, c, kind, off: 0, bulb }; WORLD.lights.push(L); return L; }
export function solid(x0, y0, z0, x1, y1, z1, col, aux) { G.box(x0, y0, z0, x1, y1, z1, col, aux); WORLD.edges.push([x0, y0, z0, x1, y1, z1]); WORLD.solids.push([x0, y0, z0, x1, y1, z1]); }

/* ---------------------------------------------------------------- connection kit
   What hangs or spans reads what it attaches to instead of a literal. An anchor is a box in WORLD.solids or a big fuel tank.
   Parts draw no rng(), so adding one never re-rolls the rest of a zone. */
export const WATER_Y = 0.04; // the surface of the sea and the canals
type V2 = [number, number];
type V3 = [number, number, number];
const TANK_H = 6.5, CABLE = [0.5, 0.53, 0.58], PIPE = [0.36, 0.38, 0.41], WOOD = [0.3, 0.22, 0.14];
let kitStrict: boolean = import.meta.env.DEV;
export function setKitStrict(v: boolean) { kitStrict = v; }
/* in dev and under test a connection that meets nothing throws; in the shipped game the piece is left out */
function kitFault(msg: string) { if (kitStrict) throw new Error(msg); console.warn(msg); }
const within = (v: number, a: number, b: number, e: number) => v >= Math.min(a, b) - e && v <= Math.max(a, b) + e;
const isWater = (x: number, z: number) => WORLD.kind === 'city' && CTX[lci(x, z)] === C_VOID;
/* is this point in an anchor? e matches the floater lint's gap */
export function solidAt(p: V3, e = 0.12) {
  for (const s of WORLD.solids) if (within(p[0], s[0], s[3], e) && within(p[1], s[1], s[4], e) && within(p[2], s[2], s[5], e)) return true;
  return barrels.some((b) => b.big && Math.hypot(p[0] - b.x, p[2] - b.z) <= b.r + e && within(p[1], 0, TANK_H, e));
}
/* the top of whatever stands here: the highest anchor, or the ground or water. With `below`, only what is under that height. */
export function heightAt(x: number, z: number, below = Infinity) {
  let h = isWater(x, z) ? WATER_Y : groundY(x, z);
  for (const s of WORLD.solids) if (s[4] > h && s[4] <= below && within(x, s[0], s[3], 0) && within(z, s[2], s[5], 0)) h = s[4];
  for (const b of barrels) if (b.big && TANK_H > h && TANK_H <= below && Math.hypot(x - b.x, z - b.z) <= b.r) h = TANK_H;
  return h;
}
/* where a post stands: a post in water is a pile, and carries on down */
const footAt = (x: number, z: number, below?: number) => { const h = heightAt(x, z, below); return h === WATER_Y && isWater(x, z) ? h - 1 : h; };
/* a thin member others can attach to: an anchor, without a hack-view outline of its own */
export function anchor(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number[], aux = AB) { G.box(x0, y0, z0, x1, y1, z1, col, aux); WORLD.solids.push([x0, y0, z0, x1, y1, z1]); }
/* One length of cable, a bar 0.25 m tall: faces are culled, so a single ribbon shows from half the yaws only. The lint reads the first face as the wire and skips the rest. */
function cableBar(p: V3, q: V3, col: number[]) {
  const L = Math.hypot(q[0] - p[0], q[2] - p[2]), lx = -(q[2] - p[2]) / L * 0.08, lz = (q[0] - p[0]) / L * 0.08, T = 0.25;
  const at = (v: V3, s: number, up: number): V3 => [v[0] + lx * s, v[1] + up, v[2] + lz * s], mid: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + T / 2, (p[2] + q[2]) / 2];
  G.tag = 'wire'; G.poly([at(p, -1, 0), at(q, -1, 0), at(q, -1, T), at(p, -1, T)], col, AB, mid);
  G.tag = 'wire+'; G.poly([at(p, 1, 0), at(q, 1, 0), at(q, 1, T), at(p, 1, T)], col, AB, mid);
  G.poly([at(p, -1, T), at(q, -1, T), at(q, 1, T), at(p, 1, T)], col, AB, mid);
}
/* a cable between two anchors; sag in metres at the middle */
export function cable(a: V3, b: V3, sag = 0, col = CABLE) {
  if (!solidAt(a) || !solidAt(b)) return kitFault('cable end on nothing: [' + a + '] to [' + b + ']');
  const tag = G.tag, n = sag ? 6 : 1, pt = (k: number): V3 => { const t = k / n; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; };
  if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 0.01) { G.tag = 'wire'; G.box(a[0] - 0.1, Math.min(a[1], b[1]), a[2] - 0.1, a[0] + 0.1, Math.max(a[1], b[1]), a[2] + 0.1, col, AB); }
  else for (let k = 0; k < n; k++) cableBar(pt(k), pt(k + 1), col);
  G.tag = tag;
}
/* A pipe at height y along x and z, both ends inside anchors, on posts 8 m apart at most and at every free bend, standing on whatever is under them. Returns the posts as [x, foot, z]. */
export function pipeRun(pts: V2[], y: number, r: number, col = PIPE): V3[] {
  if (pts.length < 2 || r < 0.1) { kitFault('pipeRun needs two points and r of 0.1 or more'); return []; }
  if (pts.some((p, i) => i > 0 && p[0] !== pts[i - 1][0] && p[1] !== pts[i - 1][1])) { kitFault('pipeRun runs along x or z: ' + pts.join(' ')); return []; }
  for (const e of [pts[0], pts[pts.length - 1]]) if (!solidAt([e[0], y, e[1]], 0)) { kitFault('pipeRun end in nothing: [' + e + '] at y ' + y); return []; }
  const stands: V2[] = [], SPAN = 7.5, C = r + 0.05, COL = col.map((v) => v * 0.75); // SPAN leaves room for the 0.25 m the sampling can miss at each face
  const collars: number[][] = [], lengths: number[][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!len) continue;
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, last = i + 2 === pts.length, at = (t: number): V2 => [a[0] + ux * t, a[1] + uz * t];
    const collar = (t: number) => { const [x, z] = at(t), hx = ux ? 0.15 : C, hz = uz ? 0.15 : C; collars.push([x - hx, y - C, z - hz, x + hx, y + C, z + hz]); };
    if (!i) collar(0);
    if (last) collar(len);
    const [p0x, p0z] = at(i ? -r : 0), [p1x, p1z] = at(last ? len : len + r); // past a bend, so the lengths overlap
    lengths.push([Math.min(p0x, p1x) - (ux ? 0 : r), y - r, Math.min(p0z, p1z) - (uz ? 0 : r), Math.max(p0x, p1x) + (ux ? 0 : r), y + r, Math.max(p0z, p1z) + (uz ? 0 : r)]);
    const N = Math.ceil(len / 0.25); let s = -1;
    for (let k = 0; k <= N; k++) {
      const t = k * len / N, [x, z] = at(t), free = !solidAt([x, y, z], 0);
      if (free && s < 0) { s = t; if (t > 0) collar(t - 0.12); }
      if (s < 0 || (free && k < N)) continue;
      const n = Math.ceil((t - s) / SPAN);
      for (let j = 1; j < n; j++) stands.push(at(s + (t - s) * j / n));
      if (!free) collar(t - 0.12); else if (!last) stands.push(at(len));
      s = -1;
    }
  }
  const posts = stands.map(([x, z]): V3 => [x, footAt(x, z, y - r), z]);
  for (const c of collars) G.box(c[0], c[1], c[2], c[3], c[4], c[5], COL, AB);
  for (const l of lengths) { anchor(l[0], l[1], l[2], l[3], l[4], l[5], col); if (y - r < 2.1) blockCells(l[0], l[2], l[3], l[5], true); }
  for (const [x, foot, z] of posts) { anchor(x - 0.1, foot, z - 0.1, x + 0.1, y, z + 0.1, DARK); blockCells(x - 0.2, z - 0.2, x + 0.2, z + 0.2, true); }
  return posts;
}
/* Poles h metres tall at each [x, z], on whatever is there, with an arm and two wires. At an [x, y, z] both wires land on an anchor with no pole, which is also how a branch leaves a pole. Returns the pole tops. */
export function powerLine(pts: (V2 | V3)[], h: number, col = CABLE): V3[] {
  const W = 0.7, plan = (p: V2 | V3): V2 => p.length === 3 ? [p[0], p[2]] : p, tops: V3[] = [];
  const heads = pts.map((p, i): [V3, V3] => {
    if (p.length === 3) return [p, p];
    const [x, z] = p, q = plan(pts[Math.max(i - 1, 0)]), s = plan(pts[Math.min(i + 1, pts.length - 1)]), ax = Math.abs(s[0] - q[0]) < Math.abs(s[1] - q[1]) ? W : 0, az = W - ax;
    const foot = footAt(x, z), top = Math.max(foot, 0) + h, y = top - 0.2, hx = ax ? W + 0.15 : 0.1, hz = az ? W + 0.15 : 0.1;
    anchor(x - 0.1, foot, z - 0.1, x + 0.1, top, z + 0.1, WOOD); anchor(x - hx, y, z - hz, x + hx, top, z + hz, WOOD);
    blockCells(x - 0.2, z - 0.2, x + 0.2, z + 0.2, true);
    tops.push([x, top, z]);
    return [[x - ax, y, z - az], [x + ax, y, z + az]];
  });
  const far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  for (let i = 0; i + 1 < heads.length; i++) {
    const [a0, a1] = heads[i], [b0, b1] = heads[i + 1], flip = far(a0, b0) + far(a1, b1) > far(a0, b1) + far(a1, b0), sag = far(a0, b0) * 0.03; // the pairing that does not cross at a corner
    cable(a0, flip ? b1 : b0, sag, col); cable(a1, flip ? b0 : b1, sag, col);
  }
  return tops;
}

function sbox(sd, a0, a1, o0, o1, y0, y1, col, aux) {
  if (sd.ax === 'x') { const xa = sd.s > 0 ? sd.c + o0 : sd.c - o1, xb = sd.s > 0 ? sd.c + o1 : sd.c - o0; G.box(xa, y0, a0, xb, y1, a1, col, aux); }
  else { const za = sd.s > 0 ? sd.c + o0 : sd.c - o1, zb = sd.s > 0 ? sd.c + o1 : sd.c - o0; G.box(a0, y0, za, a1, y1, zb, col, aux); }
}
const sidePt = (sd, a, o, y) => sd.ax === 'x' ? [sd.c + sd.s * o, y, a] : [a, y, sd.c + sd.s * o];

// Four quarters of Sector 9, told apart by their walls, signs and street lamps: brick old town west of West St, the plum neon strip in the
// middle, blue glass round the tower, and stained concrete down by Gutter Ln.
type Quarter = { walls: number[][], signs: number[][], bulb: number[], lamp: number[] };
const PINK = [1, 0.2, 0.55], CYAN = [0.25, 0.95, 1], AMBER = [1, 0.6, 0.15], RED = [1, 0.18, 0.12], VIOLET = [0.62, 0.3, 1], LIME = [0.5, 1, 0.3], ICE = [0.5, 0.75, 1];
const SECTOR: Record<string, Quarter> = {
  old: { walls: [[0.36, 0.16, 0.11], [0.3, 0.17, 0.13], [0.38, 0.23, 0.13], [0.26, 0.15, 0.16]], signs: [AMBER, RED, AMBER, LIME, RED], bulb: [1, 0.7, 0.32], lamp: [1.4, 0.68, 0.24] },
  neon: { walls: [[0.28, 0.13, 0.3], [0.2, 0.13, 0.34], [0.33, 0.13, 0.24], [0.17, 0.15, 0.3]], signs: [PINK, CYAN, VIOLET, PINK, VIOLET], bulb: [1, 0.5, 0.8], lamp: [1.25, 0.42, 0.85] },
  glass: { walls: [[0.11, 0.19, 0.34], [0.13, 0.24, 0.36], [0.15, 0.18, 0.31], [0.1, 0.22, 0.31]], signs: [CYAN, ICE, CYAN, PINK], bulb: [0.75, 0.88, 1], lamp: [0.62, 0.84, 1.2] },
  gutter: { walls: [[0.19, 0.25, 0.22], [0.24, 0.25, 0.21], [0.15, 0.24, 0.24], [0.26, 0.21, 0.18]], signs: [LIME, AMBER, CYAN, RED, LIME], bulb: [0.8, 1, 0.55], lamp: [0.8, 1.05, 0.42] },
};
const quarterOf = (x: number, z: number): Quarter | null => DISTRICT !== 'downtown' ? null : x < 62 ? SECTOR.old : z > 150 ? SECTOR.gutter : x > 134 && z > 84 ? SECTOR.glass : SECTOR.neon;
function landingPad(cx: number, cz: number, y: number) {
  G.prism(cx, cz, y + 0.04, y + 0.4, 7.6, 7.6, 7.6, 7.6, 12, [0.24, 0.25, 0.3], AB); G.prism(cx, cz, y + 0.4, y + 0.43, 6.6, 6.6, 6.6, 6.6, 12, AMBER.map((v) => v * 0.6), AB); G.prism(cx, cz, y + 0.43, y + 0.46, 5.8, 5.8, 5.8, 5.8, 12, [0.17, 0.18, 0.23], AB);
  for (const s of [-1, 1]) G.box(cx + s * 1.1 - 0.25, y + 0.46, cz - 1.5, cx + s * 1.1 + 0.25, y + 0.49, cz + 1.5, [0.75, 0.75, 0.8], AB); G.box(cx - 0.9, y + 0.46, cz - 0.25, cx + 0.9, y + 0.49, cz + 0.25, [0.75, 0.75, 0.8], AB);
}
/** Roofs over Sector 9: plant, water tanks, landing pads on the tall ones, and a lit rim here and there. Picked by position, like roofDeck. */
function roofTop(x0: number, z0: number, x1: number, z1: number, y: number, base: number[], q: Quarter) {
  const w = x1 - x0, d = z1 - z0; if (w < 4 || d < 4) return;
  const n = Math.abs(Math.round(x0 * 31 + z0 * 17 + x1 * 5 + y * 3)), lit = n % 7 < 2 && y > 9, sign = q.signs[n % q.signs.length], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, metal = [0.34, 0.35, 0.4];
  G.box(x0 + 0.3, y, z0 + 0.3, x1 - 0.3, y + 0.04, z1 - 0.3, base.map((v) => v * 0.45 + 0.07), AB);
  for (const [a, b, c, e] of [[x0, z0, x1, z0 + 0.3], [x0, z1 - 0.3, x1, z1], [x0, z0, x0 + 0.3, z1], [x1 - 0.3, z0, x1, z1]]) {
    G.box(a, y, b, c, y + 0.45, e, base.map((v) => v * 1.2), AB);
    if (lit) G.box(a, y + 0.45, b, c, y + 0.6, e, sign, [K.NEON, 1.7, 0.3, 0]);
  }
  const use = n % 5;
  if (use === 0 && w > 10 && d > 10) {
    landingPad(cx, cz, y);
  } else if (use < 3) {
    const along = w > d, a0 = (along ? x0 : z0) + 1.4, a1 = (along ? x1 : z1) - 1.4, m = (along ? z0 : x0) + 2;
    for (let a = a0; a + 1.7 < a1; a += 2.3) { const X = along ? a : m - 0.8, Z = along ? m - 0.8 : a; G.box(X, y + 0.04, Z, X + 1.7, y + 1, Z + 1.7, metal, AB); G.prism(X + 0.85, Z + 0.85, y + 1, y + 1.06, 1.3, 1.3, 1.3, 1.3, 8, DARK, AB); }
    G.box(along ? a0 : m + 1.4, y + 0.04, along ? m + 1.4 : a0, along ? a1 : m + 1.8, y + 0.4, along ? m + 1.8 : a1, metal.map((v) => v * 0.7), AB);
  } else if (use === 3) {
    const X = x0 + 2.6, Z = z1 - 2.6;
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) G.box(X + i * 0.9 - 0.1, y + 0.04, Z + j * 0.9 - 0.1, X + i * 0.9 + 0.1, y + 1.3, Z + j * 0.9 + 0.1, DARK, AB);
    G.prism(X, Z, y + 1.3, y + 3.5, 2.8, 2.8, 2.8, 2.8, 9, [0.38, 0.23, 0.14], AB); G.prism(X, Z, y + 3.5, y + 4.2, 3, 3, 0.2, 0.2, 9, [0.24, 0.16, 0.13], AB);
  } else for (let a = x0 + 2; a + 1.4 < x1 - 1; a += 4) {
    G.box(a - 0.15, y + 0.04, cz - 0.85, a + 1.55, y + 0.4, cz + 0.85, DARK, AB); G.box(a, y + 0.4, cz - 0.7, a + 1.4, y + 0.46, cz + 0.7, (n + Math.round(a)) % 3 ? [1, 0.72, 0.42] : [0.5, 0.75, 1], [K.LAMP, 0.45, 0, 0]);
  }
}
export function genBuilding(x0, z0, x1, z1, bx0, bz0, bx1, bz1, outer, hOver) {
  const q = quarterOf((x0 + x1) / 2, (z0 + z1) / 2), signs = q ? q.signs : NEONS;
  let h = hOver || (outer ? rr(12, 34) : (rng() < 0.45 ? rr(5, 9) : rng() < 0.85 ? rr(10, 16) : rr(18, 28)));
  h = Math.round(h);
  const br = rr(0.8, 1.2), base = pick(DISTRICT === 'campus' ? campusCols((x0 + x1) / 2, (z0 + z1) / 2) : q ? q.walls : BCOLS).map((v) => v * br);
  const style = ri(0, 3) + (q ? 4 : 0), sd = rng();
  let h1 = (h > 16 && rng() < 0.6) ? Math.max(8, Math.round(h * rr(0.5, 0.72))) : h;
  solid(x0, 0, z0, x1, h1, z1, base, [K.BLDG, 0, sd, style]);
  if (!outer) blockCells(x0, z0, x1, z1);
  const roofs = [[x0, z0, x1, z1, h1]];
  if (h1 < h) {
    const ins = rr(1, 2.5), ux0 = x0 + ins, uz0 = z0 + ins, ux1 = x1 - ins, uz1 = z1 - ins;
    if (ux1 - ux0 > 3 && uz1 - uz0 > 3) { solid(ux0, h1, uz0, ux1, h, uz1, base.map((v) => v * 0.92), [K.BLDG, 0, (sd + 0.37) % 1, style]); roofs.push([ux0, uz0, ux1, uz1, h]); }
  }
  for (const [rx0, rz0, rx1, rz1, ry] of roofs) {
    if (DISTRICT === 'campus' || DISTRICT === 'airfield') roofDeck(rx0, rz0, rx1, rz1, ry, base); else if (q) roofTop(rx0, rz0, rx1, rz1, ry, base, q);
    const n = ri(1, 3);
    for (let i = 0; i < n; i++) {
      const w = rr(0.8, 1.8), d = rr(0.8, 1.8), hh = rr(0.5, 1.3);
      if (rx1 - rx0 < w * 2 + 0.5 || rz1 - rz0 < d * 2 + 0.5) continue;
      const cx = rr(rx0 + w, rx1 - w), cz = rr(rz0 + d, rz1 - d);
      G.box(cx - w / 2, ry, cz - d / 2, cx + w / 2, ry + hh, cz + d / 2, [0.19, 0.2, 0.22], AB);
    }
  }
  const top = roofs[roofs.length - 1];
  if (rng() < 0.45) {
    const ax = (top[0] + top[2]) / 2 + rr(-1, 1), az = (top[1] + top[3]) / 2 + rr(-1, 1), ah = rr(3, 8);
    G.box(ax - 0.08, top[4], az - 0.08, ax + 0.08, top[4] + ah, az + 0.08, [0.22, 0.22, 0.24], AB);
    G.box(ax - 0.16, top[4] + ah, az - 0.16, ax + 0.16, top[4] + ah + 0.28, az + 0.16, [1, 0.1, 0.08], [K.NEON, 3, rng(), 0]);
  }
  if (outer) return;
  const sides = [];
  if (x0 <= bx0 + 0.01) sides.push({ ax: 'x', c: x0, s: -1, a0: z0, a1: z1 });
  if (x1 >= bx1 - 0.01) sides.push({ ax: 'x', c: x1, s: 1, a0: z0, a1: z1 });
  if (z0 <= bz0 + 0.01) sides.push({ ax: 'z', c: z0, s: -1, a0: x0, a1: x1 });
  if (z1 >= bz1 - 0.01) sides.push({ ax: 'z', c: z1, s: 1, a0: x0, a1: x1 });
  for (const s of sides) {
    const len = s.a1 - s.a0;
    if (rng() < 0.45 && len > 5) {
      const a = rr(s.a0 + 0.5, s.a1 - 4.5), l = Math.min(rr(3, 6), s.a1 - 0.5 - a), nc = pick(signs);
      sbox(s, a, a + l, 0, 1.5, 2.7, 2.85, [0.07, 0.07, 0.09], AB);
      sbox(s, a, a + l, 1.42, 1.56, 2.55, 2.85, nc, [K.NEON, 1.8, rng(), 0]);
      const p = sidePt(s, a + l / 2, 1.9, 2.3); addLight(p[0], p[1], p[2], 6.5, nc.map((v) => v * 1.25), 'neon');
    }
    if (rng() < 0.62 && len > 3 && h1 > 6) {
      const nc = pick(signs), seed = rng();
      if (rng() < 0.55) {
        const a = rr(s.a0 + 0.8, s.a1 - 0.8), y0 = rr(3.2, 4.6), sl = Math.min(rr(3, 8), h1 - y0 - 0.5);
        if (sl > 1.5) {
          sbox(s, a - 0.13, a + 0.13, 0.1, 1.3, y0, y0 + sl, nc, [K.NEON, 2.8, seed, 1]);
          const p = sidePt(s, a, 1.7, y0 + sl / 2); addLight(p[0], p[1], p[2], 8.5, nc.map((v) => v * 1.7), 'neon');
        }
      } else {
        const w = rr(2, Math.min(6, len - 1)), a = rr(s.a0 + 0.5, s.a1 - 0.5 - w), y0 = rr(3.4, 6), hh = Math.min(rr(1, 2.2), h1 - y0 - 0.5);
        if (hh > 0.6) {
          sbox(s, a, a + w, 0, 0.22, y0, y0 + hh, nc, [K.NEON, 2.6, seed, 1]);
          const p = sidePt(s, a + w / 2, 1.5, y0 + hh / 2); addLight(p[0], p[1], p[2], 8.5, nc.map((v) => v * 1.6), 'neon');
        }
      }
    }
    if (rng() < 0.1 && h1 > 6) {
      const a = rng() < 0.5 ? s.a0 + 0.3 : s.a1 - 0.3, p = sidePt(s, a, 0.35, 4.6);
      sbox(s, a - 0.2, a + 0.2, 0, 0.5, 4.4, 4.75, [0.25, 0.25, 0.28], AB);
      const yaw = s.ax === 'x' ? (s.s > 0 ? Math.PI / 2 : -Math.PI / 2) : (s.s > 0 ? 0 : Math.PI);
      WORLD.cams.push({ x: p[0], y: 4.6, z: p[2], base: yaw, yaw, off: 0, ph: rng() * 6, spot: 0 });
    }
  }
  if (sides.length && h1 < 26 && rng() < 0.24) {
    const s = sides[0], len = s.a1 - s.a0;
    if (len > 6.5) {
      const w = Math.min(rr(5, 8), len - 1), a = (s.a0 + s.a1) / 2 - w / 2, y0 = h1 + 1.2, bh = rr(2.6, 3.6);
      sbox(s, a + 0.6, a + 0.9, -1.2, -0.9, h1, y0, DARK, AB);
      sbox(s, a + w - 0.9, a + w - 0.6, -1.2, -0.9, h1, y0, DARK, AB);
      const seed = rng(); sbox(s, a, a + w, -1.25, -0.85, y0, y0 + bh, [1, 1, 1], [K.BOARD, 0, seed, 0]);
      const p = sidePt(s, a + w / 2, 1.6, y0 + bh / 2);
      const L = addLight(p[0], p[1], p[2], 13, seed < 0.33 ? [1.4, 0.4, 0.8] : seed < 0.66 ? [0.4, 1.3, 1.1] : [1.4, 0.8, 0.3], 'board');
      WORLD.boards.push({ x: p[0], y: p[1], z: p[2], light: L, seed });
    }
  }
}
export function genPlaza(x0, z0, x1, z1) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2 + 2; WORLD.padC = [cx, cz];
  G.box(cx - 5, 0.15, cz - 5, cx + 5, 0.22, cz + 5, [0.1, 0.11, 0.12], [K.PAD, 0, 0, 0]);
  for (const [dx, dz] of [[-6.5, -6.5], [6.5, -6.5], [-6.5, 6.5], [6.5, 6.5]]) {
    G.box(cx + dx - 0.1, 0.15, cz + dz - 0.1, cx + dx + 0.1, 3.5, cz + dz + 0.1, DARK, AB);
    G.box(cx + dx - 0.22, 3.5, cz + dz - 0.22, cx + dx + 0.22, 3.8, cz + dz + 0.22, [0.4, 1, 0.85], [K.LAMP, 3, 0, 0]);
    addLight(cx + dx, 3.3, cz + dz, 9, [0.3, 1.0, 0.85], 'pad'); blockCells(cx + dx - 0.2, cz + dz - 0.2, cx + dx + 0.2, cz + dz + 0.2);
  }
  genBuilding(x0 + 3, z0 + 3, x0 + 10, z0 + 7, x0 + 3, z0 + 3, x1 - 3, z1 - 3, false, 7);
  genBuilding(x1 - 10, z0 + 3, x1 - 3, z0 + 7, x0 + 3, z0 + 3, x1 - 3, z1 - 3, false, 10);
}
export function genCorp(x0, z0, x1, z1) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2 - 2; WORLD.corpC = [cx, cz];
  let y = 0; const col = DISTRICT === 'campus' ? [0.16, 0.2, 0.24] : DISTRICT === 'docks' ? [0.09, 0.1, 0.13] : [0.1, 0.16, 0.3];
  const tiers = DISTRICT === 'docks' ? [[6.5, 11], [5.2, 19]] : DISTRICT === 'campus' ? [[6.5, 18], [5.2, 32], [4.2, 44]] : [[6.5, 30], [5.2, 52], [4.2, 72]];
  for (const [hw, top] of tiers) { solid(cx - hw, y, cz - hw, cx + hw, top, cz + hw, col, [K.BLDG, 0, 0.77, 2]); y = top; }
  if (DISTRICT === 'docks') landingPad(cx, cz, y);
  blockCells(cx - 6.5, cz - 6.5, cx + 6.5, cz + 6.5);
  tiers.forEach(([hw, top], i) => { const nc = i === 0 ? [0.3, 1, 0.85] : [1, 0.3, 0.55], na = [K.NEON, 2.2 + i, 0.2 + i * 0.3, 0], o = hw + 0.2, y0 = top - 0.7;
    G.box(cx - o, y0, cz - o, cx + o, top, cz - o + 0.3, nc, na); G.box(cx - o, y0, cz + o - 0.3, cx + o, top, cz + o, nc, na);
    G.box(cx - o, y0, cz - o, cx - o + 0.3, top, cz + o, nc, na); G.box(cx + o - 0.3, y0, cz - o, cx + o, top, cz + o, nc, na); });
  G.box(cx - 3, 13, cz + 6.5, cx + 3, 21, cz + 6.75, [1, 0.3, 0.55], [K.NEON, 3, 0.9, 1]);
  addLight(cx, 17, cz + 9, 15, [1.7, 0.5, 0.85], 'neon');
  G.box(cx - 2, 0.15, cz + 6.5, cx + 2, 3.2, cz + 6.6, [0.6, 0.9, 1], [K.LAMP, 1.4, 0, 0]);
  addLight(cx, 2.5, cz + 8.5, 9, [0.6, 0.9, 1.1], 'neon');
  for (const [dx, dz] of [[-9, 9], [9, 9], [-9, -9], [9, -9]]) {
    G.box(cx + dx - 1.2, 0.15, cz + dz - 1.2, cx + dx + 1.2, 0.9, cz + dz + 1.2, [0.14, 0.15, 0.16], AB);
    G.box(cx + dx - 1, 0.9, cz + dz - 1, cx + dx + 1, 1.0, cz + dz + 1, [0.25, 1, 0.5], [K.NEON, 0.8, 0.3, 0]);
    blockCells(cx + dx - 1.2, cz + dz - 1.2, cx + dx + 1.2, cz + dz + 1.2);
  }
  WORLD.turretSpots.push([cx - 5, cz + 10], [cx + 5, cz + 10]);
  WORLD.door = { x: cx, z: cz + 6.5, n: [0, 1] };
  for (const [dx, dz, yaw] of [[-6.6, 6.6, -Math.PI / 4], [6.6, 6.6, Math.PI / 4]]) {
    WORLD.cams.push({ x: cx + dx, y: 5, z: cz + dz, base: yaw, yaw, off: 0, ph: rng() * 6, spot: 0 });
    G.box(cx + dx - 0.25, 4.8, cz + dz - 0.25, cx + dx + 0.25, 5.2, cz + dz + 0.25, [0.25, 0.25, 0.28], AB);
  }
}
export function genMarket(x0, z0) {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (i === 1 && j === 1) continue;
    const sx = x0 + 4 + i * 7, sz = z0 + 4 + j * 7, nc = pick(quarterOf(x0, z0)?.signs || NEONS);
    G.box(sx + 0.6, 0.15, sz + 0.6, sx + 3.4, 1.1, sz + 3.4, [0.2, 0.16, 0.12], AB);
    for (const [px, pz] of [[0, 0], [4, 0], [0, 4], [4, 4]]) G.box(sx + px - 0.06, 0.15, sz + pz - 0.06, sx + px + 0.06, 2.4, sz + pz + 0.06, DARK, AB);
    G.box(sx - 0.2, 2.4, sz - 0.2, sx + 4.2, 2.55, sz + 4.2, nc.map((v) => v * 0.3 + 0.04), [K.NEON, 0.3, rng(), 0]);
    G.box(sx + 1.2, 1.1, sz + 1.2, sx + 2.8, 1.5, sz + 2.8, nc, [K.NEON, 1.6, rng(), 1]);
    addLight(sx + 2, 2.1, sz + 2, 6.5, nc.map((v) => v * 1.4), 'neon');
    blockCells(sx + 0.6, sz + 0.6, sx + 3.4, sz + 3.4, true);
  }
  const cx = x0 + 13, cz = z0 + 13;
  G.box(cx - 1.5, 0.15, cz - 1.5, cx + 1.5, 5, cz + 1.5, [0.12, 0.12, 0.14], AB);
  G.box(cx - 1.55, 3.5, cz - 1.55, cx + 1.55, 4.8, cz + 1.55, [1, 1, 1], [K.BOARD, 0, 0.71, 0]);
  addLight(cx, 4, cz, 10, [1.2, 0.5, 1], 'board');
  WORLD.boards.push({ x: cx, y: 4.2, z: cz, light: WORLD.lights[WORLD.lights.length - 1], seed: 0.71 });
  blockCells(cx - 1.5, cz - 1.5, cx + 1.5, cz + 1.5);
}
// Brick dorms in the west, white and teal labs in the middle, sandstone in the east, blue offices along the north.
const CAMPUS = {
  dorms: [[0.44, 0.2, 0.14], [0.38, 0.19, 0.15], [0.48, 0.27, 0.18], [0.34, 0.22, 0.2]],
  offices: [[0.2, 0.28, 0.4], [0.24, 0.32, 0.42], [0.3, 0.35, 0.42], [0.17, 0.25, 0.36]],
  labs: [[0.46, 0.5, 0.5], [0.34, 0.46, 0.45], [0.5, 0.5, 0.47], [0.22, 0.4, 0.4]],
  stone: [[0.48, 0.4, 0.27], [0.42, 0.34, 0.24], [0.5, 0.43, 0.32], [0.38, 0.33, 0.27]],
};
const campusCols = (x: number, z: number) => z < 88 ? CAMPUS.offices : x < 70 ? CAMPUS.dorms : x > 156 ? CAMPUS.stone : CAMPUS.labs;
/** What a flat roof is used for: a garden, solar panels, skylights or gravel. Picked by position, so it costs the level's stream nothing. */
export function roofDeck(x0: number, z0: number, x1: number, z1: number, y: number, base: number[]) {
  const w = x1 - x0, d = z1 - z0; if (w < 4 || d < 4) return;
  const trim = base.map((v) => v * 1.25), use = Math.abs(Math.round(x0 * 7 + z0 * 13 + y * 5)) % 4;
  for (const [a, b, c, e] of [[x0, z0, x1, z0 + 0.3], [x0, z1 - 0.3, x1, z1], [x0, z0, x0 + 0.3, z1], [x1 - 0.3, z0, x1, z1]]) G.box(a, y, b, c, y + 0.35, e, trim, AB);
  const ix0 = x0 + 1, iz0 = z0 + 1, ix1 = x1 - 1, iz1 = z1 - 1;
  if (use === 0) {
    G.box(ix0, y, iz0, ix1, y + 0.14, iz1, [0.1, 0.23, 0.09], AB);
    const along = w > d; G.box(along ? ix0 : (x0 + x1) / 2 - 0.5, y + 0.14, along ? (z0 + z1) / 2 - 0.5 : iz0, along ? ix1 : (x0 + x1) / 2 + 0.5, y + 0.17, along ? (z0 + z1) / 2 + 0.5 : iz1, [0.42, 0.37, 0.29], AB);
  } else if (use === 1) {
    for (let z = iz0 + 0.3; z + 1.3 < iz1; z += 2.1) for (let x = ix0 + 0.3; x + 2 < ix1; x += 2.3) { G.box(x, y + 0.12, z, x + 2, y + 0.3, z + 1.3, [0.07, 0.14, 0.34], AB); G.box(x + 0.95, y + 0.3, z, x + 1.05, y + 0.32, z + 1.3, [0.4, 0.46, 0.55], AB); }
  } else if (use === 2) {
    const along = w > d, a0 = along ? ix0 : iz0, a1 = along ? ix1 : iz1, m = along ? (z0 + z1) / 2 : (x0 + x1) / 2;
    for (let a = a0 + 0.4; a + 1.6 < a1; a += 3) G.box(along ? a : m - 1, y, along ? m - 1 : a, along ? a + 1.6 : m + 1, y + 0.4, along ? m + 1 : a + 1.6, [0.62, 0.85, 0.95], [K.LAMP, 0.55, 0, 0]);
  } else G.box(ix0, y, iz0, ix1, y + 0.05, iz1, base.map((v) => v * 0.55 + 0.1), AB);
}
const GLYPHS: Record<string, string> = {
  M: '1000111011101011000110001', E: '1111110000111101000011111', R: '1111010001111101001010001', I: '1111100100001000010011111', D: '1111010001100011000111110',
  A: '0111010001111111000110001', N: '1000111001101011001110001',
};
// Three by five, for shed numbers.
export const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
/** Letters five cells square, painted flat and read along x. Seen from the air. */
export function paint(text: string, x: number, z: number, y: number, s: number, col: number[]) {
  [...text].forEach((ch, k) => { for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (GLYPHS[ch][r * 5 + c] === '1') G.box(x + (k * 6 + c) * s, y, z + r * s, x + (k * 6 + c + 1) * s, y + 0.03, z + (r + 1) * s, col, AB); });
}
export const CONT_COLS = [[0.32, 0.12, 0.08], [0.12, 0.22, 0.24], [0.26, 0.26, 0.24], [0.3, 0.24, 0.1], [0.1, 0.16, 0.1], [0.08, 0.14, 0.28], [0.3, 0.16, 0.05]];
// Harbour paint, in the order of CONT_COLS: the storm light over the docks is so blue that the plain colours all come out slate.
const SHIPPING = [[0.85, 0.13, 0.05], [0.07, 0.46, 0.44], [0.62, 0.56, 0.42], [0.9, 0.48, 0.04], [0.16, 0.44, 0.13], [0.09, 0.22, 0.62], [0.95, 0.3, 0.03]];
export const shipping = (col: number[]) => DISTRICT === 'docks' && SHIPPING[CONT_COLS.indexOf(col)] || col;
export function cbox(x, z, w, d, col, y0?) {
  const h = 2.6; y0 = y0 || 0.15; col = shipping(col);
  solid(x - w / 2, y0, z - d / 2, x + w / 2, y0 + h, z + d / 2, col, AB);
  G.box(x - w / 2 - 0.02, y0 + 0.25, z - d / 2 + 0.25, x + w / 2 + 0.02, y0 + h - 0.25, z + d / 2 - 0.25, col.map((v) => v * 0.78), AB);
}
export function floodTall(x, z, h, col) {
  G.box(x - 0.12, 0.15, z - 0.12, x + 0.12, h, z + 0.12, DARK, AB);
  const bulb=G.bulb(x - 0.6, h, z - 0.3, x + 0.6, h + 0.35, z + 0.3, col, [K.LAMP, 3, 0, 0]);
  addLight(x, h - 0.5, z, 18, col.map((v) => v * 1.3), 'flood',bulb); blockCells(x - 0.2, z - 0.2, x + 0.2, z + 0.2, true);
}
export function genYard(x0, z0, x1, z1) {
  for (let z = z0 + 4; z + 2.4 < z1 - 3; z += 5.6) for (let x = x0 + 3; x + 6 < x1 - 2; x += 6.8) {
    if (rng() < 0.24) continue;
    cbox(x + 3, z + 1.2, 6, 2.4, pick(CONT_COLS)); blockCells(x, z, x + 6, z + 2.4);
    if (rng() < 0.45) cbox(x + 3, z + 1.2, 6, 2.4, pick(CONT_COLS), 2.78);
  }
  floodTall(x0 + 1.5, z0 + 1.5, 9, [1, 0.62, 0.25]);
}
export function pole(x, z, dx, dz) {
  G.box(x - 0.09, 0.15, z - 0.09, x + 0.09, 5.6, z + 0.09, DARK, AB);
  const ax = x + dx * 1.3, az = z + dz * 1.3;
  G.box(Math.min(x, ax) - 0.06, 5.5, Math.min(z, az) - 0.06, Math.max(x, ax) + 0.06, 5.62, Math.max(z, az) + 0.06, DARK, AB);
  const docks = DISTRICT === 'docks', q = quarterOf(x, z);
  const neon = x>177 || z>180 ? [.012,.54,1] : x>90 ? [1,.025,.21] : z<96 ? [1,.3,.03] : [.42,.08,1];
  const bulb=G.bulb(ax - 0.22, 5.3, az - 0.22, ax + 0.22, 5.5, az + 0.22, docks ? neon : q ? q.bulb : [1, 0.72, 0.38], [K.LAMP, 3.2, 0, 0]);
  addLight(ax, 5.0, az, docks ? 17 : 12.5, docks ? neon.map(v=>v*3.2) : q ? q.lamp : [1.3, 0.64, 0.27], 'street',bulb);
  blockCells(x - 0.2, z - 0.2, x + 0.2, z + 0.2, true);
}

/* ---------------------------------------------------------------- research campus (hand-planned block layout) */
export function lawn(x0, z0, x1, z1) { G.box(x0, 0.15, z0, x1, 0.17, z1, [1, 1, 1], [K.DIRT, 0, 0, DISTRICT === 'campus' ? 1 : DISTRICT === 'airfield' ? 2 : 0]); setGround(x0, z0, x1, z1, 0.18); }
export function path(x0, z0, x1, z1) { G.box(x0, 0.15, z0, x1, 0.19, z1, DISTRICT === 'campus' ? [0.42, 0.39, 0.33] : [0.15, 0.15, 0.16], [K.WALK, 0, 0, 0]); setGround(x0, z0, x1, z1, 0.195); }
export function lampPost(x, z, col?) { G.box(x - 0.08, 0.15, z - 0.08, x + 0.08, 3.4, z + 0.08, DARK, AB); const bulb=G.bulb(x - 0.22, 3.4, z - 0.22, x + 0.22, 3.6, z + 0.22, col || [0.85, 0.95, 1], [K.LAMP, 2.4, 0, 0]); addLight(x, 3.1, z, 8, (col || [0.85, 0.95, 1]).map((v) => v * 1.1), 'street',bulb); blockCells(x - 0.15, z - 0.15, x + 0.15, z + 0.15, true); }
export function bench(x, z, ax) { if (ax) G.box(x - 0.9, 0.15, z - 0.25, x + 0.9, 0.6, z + 0.25, [0.22, 0.16, 0.1], AB); else G.box(x - 0.25, 0.15, z - 0.9, x + 0.25, 0.6, z + 0.9, [0.22, 0.16, 0.1], AB); }
export function genPark(x0, z0, x1, z1, bi, bj) {
  lawn(x0 + 1, z0 + 1, x1 - 1, z1 - 1);
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  path(x0 + 1, mz - 0.9, x1 - 1, mz + 0.9); path(mx - 0.9, z0 + 1, mx + 0.9, z1 - 1);
  if ((bi + bj) % 2 === 0) {
    const r = 5.2; G.box(mx - r, 0.15, mz - r, mx + r, 0.2, mz + r, [0.18, 0.18, 0.19], AB);
    G.box(mx - r + 0.6, 0.2, mz - r + 0.6, mx + r - 0.6, 0.21, mz + r - 0.6, [1, 1, 1], [K.WATER, 0, 0, 0]);
    G.box(mx - 0.4, 0.2, mz - 0.4, mx + 0.4, 1.4, mz + 0.4, [0.5, 0.52, 0.55], AB); G.box(mx - 0.15, 1.4, mz - 0.15, mx + 0.15, 1.7, mz + 0.15, [0.4, 0.9, 1], [K.LAMP, 1.6, 0, 0]);
    addLight(mx, 1.5, mz, 7, [0.4, 0.9, 1.1], 'neon');
    blockCells(mx - r, mz - r, mx + r, mz + r, true);
  }
  for (const [qx, qz] of [[x0 + 4, z0 + 4], [x1 - 4, z0 + 4], [x0 + 4, z1 - 4], [x1 - 4, z1 - 4]]) for (let k = 0; k < 2; k++) tree(qx + rr(-2, 2), qz + rr(-2, 2), rr(0.7, 1.05));
  bench(mx - 4, mz - 1.6, true); bench(mx + 4, mz + 1.6, true);
  lampPost(mx - 2.2, z0 + 3); lampPost(mx + 2.2, z1 - 3);
}
export function genGreen(x0, z0, x1, z1) {
  lawn(x0 + 1, z0 + 1, x1 - 1, z1 - 1);
  path(x0 + 1, z0 + 1, x1 - 1, z0 + 2.6); path(x0 + 1, z1 - 2.6, x1 - 1, z1 - 1);
  for (let i = 0; i < 9; i++) tree(rr(x0 + 3, x1 - 3), rr(z0 + 4, z1 - 4), rr(0.75, 1.15));
  lampPost((x0 + x1) / 2, (z0 + z1) / 2);
}
export function genCampusLab(x0, z0, x1, z1) {
  const ix0 = x0 + 3, iz0 = z0 + 3, ix1 = x1 - 3, iz1 = z1 - 3, h = Math.round(rr(8, 13)), w = 6.5, col = pick(campusCols((x0 + x1) / 2, (z0 + z1) / 2)), sd = rng();
  const open = Math.floor(rng() * 4);
  lawn(ix0 + w, iz0 + w, ix1 - w, iz1 - w); tree((ix0 + ix1) / 2, (iz0 + iz1) / 2, 0.9);
  const wings = [[ix0, iz0, ix1, iz0 + w], [ix0, iz1 - w, ix1, iz1], [ix0, iz0 + w, ix0 + w, iz1 - w], [ix1 - w, iz0 + w, ix1, iz1 - w]];
  wings.forEach((b, i) => { if (i === open) return; const hh = i < 2 ? h : h - 2; solid(b[0], 0, b[1], b[2], hh, b[3], col, [K.BLDG, 0, (sd + i * 0.13) % 1, 1]); blockCells(b[0], b[1], b[2], b[3]); G.box(b[0], hh, b[1], b[2], hh + 0.35, b[3], col.map((v) => v * 0.7), AB); roofDeck(b[0], b[1], b[2], b[3], hh + 0.35, col); });
  const sx = open === 2 ? ix0 - 0.05 : open === 3 ? ix1 + 0.05 : (ix0 + ix1) / 2, sz = open === 0 ? iz0 - 0.05 : open === 1 ? iz1 + 0.05 : (iz0 + iz1) / 2;
  if (open < 2) G.box(ix0 + 1, 2.4, sz - 0.08, ix1 - 1, 2.8, sz + 0.08, [0.85, 0.95, 1], [K.NEON, 1.4, sd, 0]); else G.box(sx - 0.08, 2.4, iz0 + 1, sx + 0.08, 2.8, iz1 - 1, [0.85, 0.95, 1], [K.NEON, 1.4, sd, 0]);
  addLight((ix0 + ix1) / 2, 3, (iz0 + iz1) / 2, 12, [0.8, 0.95, 1.1], 'neon');
}
export function genDorm(x0, z0, x1, z1) {
  lawn(x0 + 1, z0 + 1, x1 - 1, z1 - 1);
  const mx = (x0 + x1) / 2;
  genBuilding(x0 + 3, z0 + 3, mx - 1.5, z1 - 3, x0 + 3, z0 + 3, x1 - 3, z1 - 3, false, rr(18, 26));
  genBuilding(mx + 1.5, z0 + 3, x1 - 3, z1 - 3, x0 + 3, z0 + 3, x1 - 3, z1 - 3, false, rr(14, 22));
}
export function genParking(x0, z0, x1, z1) {
  const ix0 = x0 + 3, iz0 = z0 + 3, ix1 = x1 - 3, iz1 = z1 - 3, col = [0.22, 0.22, 0.24];
  for (let lv = 1; lv <= 3; lv++) { const y = lv * 3; G.box(ix0, y - 0.3, iz0, ix1, y, iz1, col, AB); G.box(ix0, y, iz0, ix1, y + 0.9, iz0 + 0.2, col, AB); G.box(ix0, y, iz1 - 0.2, ix1, y + 0.9, iz1, col, AB); G.box(ix0 + 0.2, y - 0.45, iz0 + 0.3, ix1 - 0.2, y - 0.3, iz0 + 0.45, [1, 0.62, 0.18], [K.NEON, 0.9, 0.3, 0]); }
  for (let x = ix0; x <= ix1 + 0.01; x += (ix1 - ix0) / 4) for (let z = iz0; z <= iz1 + 0.01; z += (iz1 - iz0) / 3) { G.box(x - 0.3, 0, z - 0.3, x + 0.3, 9, z + 0.3, col.map((v) => v * 0.8), AB); blockCells(x - 0.35, z - 0.35, x + 0.35, z + 0.35); }
  for (let lv = 0; lv <= 3; lv++) for (let i = 0; i < 5; i++) { if (rng() < 0.4) continue; const x = ix0 + 2 + i * (ix1 - ix0 - 4) / 4, z = rng() < 0.5 ? iz0 + 3 : iz1 - 3, y = lv * 3 + (lv ? 0 : 0.15); G.box(x - 0.9, y + 0.3, z - 2, x + 0.9, y + 1.1, z + 2, pick(CAR_COLS_S), AB); G.box(x - 0.8, y + 1.1, z - 1, x + 0.8, y + 1.5, z + 1, [0.08, 0.1, 0.13], AB); }
  WORLD.edges.push([ix0, 0, iz0, ix1, 9, iz1]); WORLD.solids.push([ix0, 2.7, iz0, ix1, 9, iz1]);
  addLight((ix0 + ix1) / 2, 2.4, (iz0 + iz1) / 2, 12, [1.2, 0.85, 0.45], 'flood');
}
const CAR_COLS_S = [[0.6, 0.6, 0.62], [0.14, 0.14, 0.16], [0.45, 0.08, 0.08], [0.1, 0.2, 0.38], [0.18, 0.3, 0.26]];
export function genField(x0, z0, x1, z1) {
  lawn(x0 + 1, z0 + 1, x1 - 1, z1 - 1);
  const W = [0.8, 0.82, 0.84], a = x0 + 4, b = x1 - 4, c = z0 + 4, d = z1 - 4, mz = (z0 + z1) / 2;
  for (const [p, q, r, s] of [[a, c, b, c + 0.12], [a, d - 0.12, b, d], [a, c, a + 0.12, d], [b - 0.12, c, b, d], [a, mz - 0.06, b, mz + 0.06]]) G.box(p, 0.17, q, r, 0.18, s, W, AB);
  for (const [x, z] of [[a - 1.5, c - 1.5], [b + 1.5, c - 1.5], [a - 1.5, d + 1.5], [b + 1.5, d + 1.5]]) floodPole(x, z, 9, [0.9, 0.95, 1]);
  G.box((a + b) / 2 - 1.8, 0.17, c, (a + b) / 2 + 1.8, 2.2, c + 0.1, [0.85, 0.85, 0.88], AB); G.box((a + b) / 2 - 1.8, 0.17, d - 0.1, (a + b) / 2 + 1.8, 2.2, d, [0.85, 0.85, 0.88], AB);
}
