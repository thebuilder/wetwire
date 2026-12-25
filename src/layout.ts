import { K, R, Rpick, SEED, clamp, hashSeed, lerp, setSEED } from './core';
import { AB, G, GW, WORLD, barrels, blockCells, growGrid, walk } from './world_head';
import { DISTRICT, pole, setDISTRICT } from './city_fns';

/* ================================================================ level framework
   A level is data: a road network (polylines with widths), zones (rects handed to named zone
   generators), features (named set pieces), spots (named points missions refer to) and a lot
   filler (fills every leftover lot between roads). The engine turns that into geometry, a car
   graph, a sidewalk graph for pedestrians, a ground height raster and the walk grid.
   To add a level: defineLevel('id', { ... }) in levels.js, reusing or registering generators. */
export const LEVELS: any = {}, ZONES: any = {}, FILLERS: any = {}, FEATURES: any = {};
export const AIR = { runway: 1, taxi: 1 };   // paved for aircraft: no traffic, no pavements, no street lamps
export function defineLevel(id, def) { def.id = id; LEVELS[id] = def; growGrid(Math.ceil(Math.max(def.bounds[2], def.bounds[3]))); }
export const LE = 56;               // the raster extends LE metres beyond the play area on every side
export const C_LOT = 0, C_ROAD = 1, C_WALK = 2, C_ZONE = 3, C_VOID = 4, C_USED = 5;
let RW = 0, RH = 0;                  // raster size in cells, from the level being built
export let CTX = new Uint8Array(0), GHX = new Float32Array(0);
export let RN = null, PEDS = null, LEVEL = null;
export function setRN(v: typeof RN) { return RN = v; }
export function setPEDS(v: typeof PEDS) { return PEDS = v; }
export function setLEVEL(v: typeof LEVEL) { return LEVEL = v; }
export const lci = (x, z) => { const ix = Math.floor(x) + LE, iz = Math.floor(z) + LE; return ix < 0 || iz < 0 || ix >= RW || iz >= RH ? -1 : iz * RW + ix; };
function ghAt(x, z) { const i = lci(x, z); return i < 0 ? 0 : GHX[i]; }
export function groundY(x, z) { return WORLD.kind === 'city' ? ghAt(x, z) : 0; }
export function setGround(x0, z0, x1, z1, h) { for (let z = Math.floor(z0); z < Math.ceil(z1); z++) for (let x = Math.floor(x0); x < Math.ceil(x1); x++) { const i = lci(x + 0.5, z + 0.5); if (i >= 0) GHX[i] = h; } }
export function inPlay(x, z, m?) { const b = LEVEL.bounds; m = m || 0; return x >= b[0] + m && z >= b[1] + m && x <= b[2] - m && z <= b[3] - m; }
/* tilted quad helper: centre, length along dir, width, angle */
export function rquad(cx, cz, len, wid, th, y, col, aux) {
  const dx = Math.cos(th), dz = Math.sin(th), nx = -dz, nz = dx, hl = len / 2, hw = wid / 2;
  const p = (a, b) => [cx + dx * a + nx * b, y, cz + dz * a + nz * b];
  G.quad(p(-hl, hw), p(hl, hw), p(hl, -hw), p(-hl, -hw), [0, 1, 0], col, aux);
}

/* ---------------------------------------------------------------- road network */
function segHit(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-6) return null;
  const qp = [c[0] - a[0], c[1] - a[1]], t = (qp[0] * s[1] - qp[1] * s[0]) / den, u = (qp[0] * r[1] - qp[1] * r[0]) / den;
  const e = 1e-4; if (t < -e || t > 1 + e || u < -e || u > 1 + e) return null;
  return { t: clamp(t, 0, 1), u: clamp(u, 0, 1), p: [a[0] + r[0] * t, a[1] + r[1] * t] };
}
export function buildRoadNet(roads) {
  const segs = [];
  for (const r of roads) for (let i = 0; i < r.pts.length - 1; i++) segs.push({ a: r.pts[i], b: r.pts[i + 1], w: r.w, kind: r.kind || 'street', cuts: [0, 1] });
  // snap endpoints that stop just short of (or just past) another road onto it, so authors can be sloppy
  for (const s of segs) for (const k of ['a', 'b']) {
    const p = s[k]; let best = null, bd = 2.5;
    for (const o of segs) {
      if (o === s) continue;
      const dx = o.b[0] - o.a[0], dz = o.b[1] - o.a[1], l2 = dx * dx + dz * dz, t = ((p[0] - o.a[0]) * dx + (p[1] - o.a[1]) * dz) / l2;
      if (t < 0.02 || t > 0.98) continue;
      const q = [o.a[0] + dx * t, o.a[1] + dz * t], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < bd) { bd = d; best = q; }
    }
    if (best) { const q = [best[0], best[1]]; if (k === 'a') s.a = q; else s.b = q; }
  }
  // split at crossings and T-junctions (an endpoint lying on another segment)
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const h = segHit(segs[i].a, segs[i].b, segs[j].a, segs[j].b); if (!h) continue;
    segs[i].cuts.push(h.t); segs[j].cuts.push(h.u);
  }
  const nodes = [], findNode = (p) => { for (let k = 0; k < nodes.length; k++) if (Math.hypot(nodes[k].x - p[0], nodes[k].z - p[1]) < 1.2) return k; nodes.push({ x: p[0], z: p[1], adj: [], padj: [], r: 0, edges: [] }); return nodes.length - 1; };
  const edges = [];
  for (const s of segs) {
    const cuts = [...new Set<number>(s.cuts.map((t) => Math.round(t * 1e4) / 1e4))].sort((x, y) => x - y);
    for (let k = 0; k < cuts.length - 1; k++) {
      const pa = [lerp(s.a[0], s.b[0], cuts[k]), lerp(s.a[1], s.b[1], cuts[k])], pb = [lerp(s.a[0], s.b[0], cuts[k + 1]), lerp(s.a[1], s.b[1], cuts[k + 1])];
      if (Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) < 1) continue;
      const a = findNode(pa), b = findNode(pb); if (a === b) continue;
      if (edges.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a))) continue;
      const len = Math.hypot(nodes[b].x - nodes[a].x, nodes[b].z - nodes[a].z), th = Math.atan2(nodes[b].z - nodes[a].z, nodes[b].x - nodes[a].x);
      const e = { a, b, w: s.w, kind: s.kind, len, th, id: edges.length }; edges.push(e);
      for (const [n, o] of [[a, b], [b, a]]) { nodes[n].padj.push(o); nodes[n].edges.push(e); if (!AIR[s.kind] && s.kind !== 'alley' && s.kind !== 'path') nodes[n].adj.push(o); nodes[n].r = Math.max(nodes[n].r, s.w / 2); }
    }
  }
  for (const n of nodes) n.deg = n.padj.length;
  // how far each edge stops short of a junction: enough to clear the crossing road at its real angle
  const street = (e) => e.kind !== 'alley' && e.kind !== 'path' && !AIR[e.kind], SWO = (e) => e.kind === 'path' ? 0 : e.kind === 'alley' ? 0.5 : AIR[e.kind] ? e.w / 2 : e.w / 2 + 1.5;
  for (const e of edges) { e.trim = [0, 0]; e.ptrim = [0, 0]; }
  nodes.forEach((n, ni) => {
    if (n.deg < 3) return;
    for (const e of n.edges) {
      const end = e.a === ni ? 0 : 1, u = end ? [-Math.cos(e.th), -Math.sin(e.th)] : [Math.cos(e.th), Math.sin(e.th)];
      let tr = 0, tp = 0;
      for (const f of n.edges) {
        if (f === e) continue;
        const v = f.a === ni ? [Math.cos(f.th), Math.sin(f.th)] : [-Math.cos(f.th), -Math.sin(f.th)];
        const c = Math.abs(u[0] * v[0] + u[1] * v[1]), sn = Math.abs(u[0] * v[1] - u[1] * v[0]);
        if (sn < 0.3) continue;
        if (f.kind !== 'path' && (street(f) || !street(e))) tr = Math.max(tr, (f.w / 2) / sn + (e.w / 2) * c / sn + 0.3);
        tp = Math.max(tp, SWO(f) / sn + SWO(e) * c / sn);
      }
      e.trim[end] = Math.min(tr, e.len / 2 - 0.5); e.ptrim[end] = Math.min(tp, e.len / 2 - 0.5);
    }
    n.streets = n.edges.filter(street).length;
  });
  const exits = nodes.map((n, i) => i).filter((i) => nodes[i].adj.length === 1 && !inPlay(nodes[i].x, nodes[i].z, -4));
  // Trim dead-end branches from roaming traffic only. Dispatch and player
  // routes still use the complete road graph, including access to the pier.
  const through = nodes.map(n => n.adj.slice());
  const ends = through.map((_, i) => i).filter(i => through[i].length === 1 && !exits.includes(i));
  while (ends.length) {
    const tip = ends.pop(), parent = through[tip].pop();
    if (parent == null) continue;
    through[parent] = through[parent].filter(i => i !== tip);
    if (through[parent].length === 1 && !exits.includes(parent)) ends.push(parent);
  }
  return { nodes, edges, exits, through };
}
export const edgeOf = (a, b) => RN.nodes[a].edges.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));

/* ---------------------------------------------------------------- rasterize roads, sidewalks, zones, voids */
function rasterize(L) {
  RW = Math.ceil(L.bounds[2]) + 2 * LE; RH = Math.ceil(L.bounds[3]) + 2 * LE;
  if (CTX.length < RW * RH) { CTX = new Uint8Array(RW * RH); GHX = new Float32Array(RW * RH); }
  CTX.fill(C_LOT); GHX.fill(0.15);
  const SWW = (e) => e.kind === 'alley' ? 0.8 : e.kind === 'path' || AIR[e.kind] ? 0 : 3;
  for (const e of RN.edges) {
    const A = RN.nodes[e.a], Bn = RN.nodes[e.b], pad = e.w / 2 + SWW(e) + 1;
    const x0 = Math.floor(Math.min(A.x, Bn.x) - pad), x1 = Math.ceil(Math.max(A.x, Bn.x) + pad), z0 = Math.floor(Math.min(A.z, Bn.z) - pad), z1 = Math.ceil(Math.max(A.z, Bn.z) + pad);
    const dx = Bn.x - A.x, dz = Bn.z - A.z, l2 = dx * dx + dz * dz;
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const i = lci(x + 0.5, z + 0.5); if (i < 0) continue;
      const tu = ((x + 0.5 - A.x) * dx + (z + 0.5 - A.z) * dz) / l2;
      if ((tu < 0 && A.deg > 2) || (tu > 1 && Bn.deg > 2)) continue;   // flat ends into junctions, round ends at bends and dead ends
      const t = clamp(tu, 0, 1), d = Math.hypot(A.x + dx * t - x - 0.5, A.z + dz * t - z - 0.5);
      if (e.kind === 'path') { if (d <= e.w / 2 && CTX[i] !== C_ROAD) CTX[i] = C_WALK; continue; }
      if (d <= e.w / 2) CTX[i] = C_ROAD; else if (d <= e.w / 2 + SWW(e) && CTX[i] !== C_ROAD) CTX[i] = C_WALK;
    }
  }
  for (const n of RN.nodes) {
    if (!(n.deg === 1 && n.adj.length && inPlay(n.x, n.z, 4))) continue;
    const R = n.r + 2.5; n.cul = R;
    for (let z = Math.floor(n.z - R - 3); z < n.z + R + 3; z++) for (let x = Math.floor(n.x - R - 3); x < n.x + R + 3; x++) {
      const i = lci(x + 0.5, z + 0.5); if (i < 0) continue; const d = Math.hypot(x + 0.5 - n.x, z + 0.5 - n.z);
      if (d <= R) CTX[i] = C_ROAD; else if (d <= R + 3 && CTX[i] === C_LOT) CTX[i] = C_WALK;
    }
  }
  for (const v of L.voids || []) for (let z = Math.floor(v[1]); z < v[3]; z++) for (let x = Math.floor(v[0]); x < v[2]; x++) { const i = lci(x + 0.5, z + 0.5); if (i >= 0 && CTX[i] === C_LOT) CTX[i] = C_VOID; }
  for (const zn of L.zones || []) { const r = zn.rect; for (let z = Math.floor(r[1]); z < r[3]; z++) for (let x = Math.floor(r[0]); x < r[2]; x++) { const i = lci(x + 0.5, z + 0.5); if (i >= 0 && CTX[i] === C_LOT) CTX[i] = C_ZONE; } }
  for (let i = 0; i < RW * RH; i++) if (CTX[i] === C_ROAD || CTX[i] === C_VOID) GHX[i] = 0;
  if (L.raster) L.raster();
}
/* greedy rectangle cover of cells matching a test, optionally only inside a box in world metres; calls fn(x0,z0,x1,z1) in world metres */
export function coverRects(test, maxW, maxH, fn, mark?, box?: number[]) {
  const used = new Uint8Array(RW * RH), ax = box ? box[0] + LE : 0, az = box ? box[1] + LE : 0, bx = box ? box[2] + LE : RW, bz = box ? box[3] + LE : RH;
  for (let iz = az; iz < bz; iz++) for (let ix = ax; ix < bx; ix++) {
    const i = iz * RW + ix; if (used[i] || !test(i)) continue;
    let w = 1; while (ix + w < bx && w < maxW && !used[i + w] && test(i + w)) w++;
    let h = 1; grow: while (iz + h < bz && h < maxH) { for (let k = 0; k < w; k++) { const j = (iz + h) * RW + ix + k; if (used[j] || !test(j)) break grow; } h++; }
    for (let a = 0; a < h; a++) for (let k = 0; k < w; k++) used[(iz + a) * RW + ix + k] = 1;
    if (mark) for (let a = 0; a < h; a++) for (let k = 0; k < w; k++) CTX[(iz + a) * RW + ix + k] = mark;
    fn(ix - LE, iz - LE, ix - LE + w, iz - LE + h);
  }
}

/* ---------------------------------------------------------------- sidewalk graph for pedestrians */
function buildPeds() {
  const segs = [], ends = [];
  for (const e of RN.edges) {
    const A = RN.nodes[e.a], Bn = RN.nodes[e.b], d = [Math.cos(e.th), Math.sin(e.th)], n = [-d[1], d[0]];
    const ta = e.ptrim[0], tb = e.len - e.ptrim[1]; if (tb - ta < 2) continue;
    if (AIR[e.kind]) continue;
    const offs = e.kind === 'alley' || e.kind === 'path' ? [0] : [e.w / 2 + 1.5, -(e.w / 2 + 1.5)];
    for (const o of offs) {
      const p0 = [A.x + d[0] * ta + n[0] * o, A.z + d[1] * ta + n[1] * o], p1 = [A.x + d[0] * tb + n[0] * o, A.z + d[1] * tb + n[1] * o];
      const s = { p0, p1, len: Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), links: [[], []], na: e.a, nb: e.b, side: o, inside: inPlay(p0[0], p0[1], 2) && inPlay(p1[0], p1[1], 2) };
      segs.push(s); ends.push({ s: segs.length - 1, end: 0, node: e.a, p: p0 }, { s: segs.length - 1, end: 1, node: e.b, p: p1 });
    }
  }
  const byNode: any = {};
  for (const en of ends) (byNode[en.node] = byNode[en.node] || []).push(en);
  for (const k in byNode) {
    const g = byNode[k];
    for (const en of g) {
      const cand = g.filter((o) => o.s !== en.s).map((o) => ({ o, d: Math.hypot(o.p[0] - en.p[0], o.p[1] - en.p[1]) })).sort((x, y) => x.d - y.d).slice(0, 3);
      for (const c of cand) segs[en.s].links[en.end].push([c.o.s, c.o.end]);
      if (!cand.length) { const twin = segs.findIndex((s, i) => i !== en.s && s.na === segs[en.s].na && s.nb === segs[en.s].nb); if (twin >= 0) segs[en.s].links[en.end].push([twin, en.end]); }
    }
  }
  return segs;
}
export function pedPos(seg, s) { const g = PEDS[seg], f = clamp(s / g.len, 0, 1); return [lerp(g.p0[0], g.p1[0], f), lerp(g.p0[1], g.p1[1], f), (g.p1[0] - g.p0[0]) / g.len, (g.p1[1] - g.p0[1]) / g.len]; }
export function nearestPed(x, z, insideOnly) {
  let best = -1, bd = 1e9, bs = 0;
  PEDS.forEach((g, i) => {
    if (insideOnly && !g.inside) return;
    const dx = g.p1[0] - g.p0[0], dz = g.p1[1] - g.p0[1], t = clamp(((x - g.p0[0]) * dx + (z - g.p0[1]) * dz) / (g.len * g.len), 0, 1);
    const d = Math.hypot(g.p0[0] + dx * t - x, g.p0[1] + dz * t - z); if (d < bd) { bd = d; best = i; bs = t * g.len; }
  });
  return [best, bs];
}
export function randomPed() { const ins = PEDS.map((g, i) => i).filter((i) => PEDS[i].inside); const i = Rpick(ins); return [i, R() * PEDS[i].len]; }

/* ---------------------------------------------------------------- geometry for roads */
// Both sides of a bend share the same diagonal cut. Extend the outside
// curb and shorten the inside one by the same amount along the street.
export function roadCorners(e, y: number, half = e.w / 2) {
  const dx = Math.cos(e.th), dz = Math.sin(e.th);
  const end = (i: number) => {
    const id = i ? e.b : e.a, node = RN.nodes[id], inward = i ? -1 : 1;
    const x = node.x + inward * dx * e.trim[i], z = node.z + inward * dz * e.trim[i];
    let shift = 0;
    if (node.deg === 2 && e.kind === 'street') {
      const other = node.edges.find(o => o !== e);
      if (other.kind === 'street' && other.w === e.w) {
        const sign = inward * (other.a === id ? -1 : 1);
        const ux = sign * Math.cos(other.th), uz = sign * Math.sin(other.th);
        const dot = dx * ux + dz * uz;
        if (dot >= -1e-6) {
          const offset = half * (dx * uz - dz * ux) / (1 + dot);
          const room = edge => edge.len - edge.trim[0] - edge.trim[1];
          if (2 * Math.abs(offset) < Math.min(room(e), room(other))) shift = -offset;
        }
      }
    }
    const mx = -dz * half + dx * shift, mz = dx * half + dz * shift;
    return [[x + mx, y, z + mz], [x - mx, y, z - mz]];
  };
  const [a,d] = end(0), [b,c] = end(1);
  return [a,b,c,d];
}
const bent = (e) => e.kind === 'street' && Math.abs(Math.sin(e.th * 2)) > 0.02;
/** The cells that turn to grass because kerbs() paves over them. The walk grid never hears of it. */
function verges(L) {
  const grass = new Uint8Array(RW * RH);
  for (let i = 0; i < grass.length; i++) {
    if (CTX[i] === C_LOT || CTX[i] === C_ZONE) grass[i] = 1; if (CTX[i] !== C_WALK) continue;
    const x = i % RW - LE + 0.5, z = Math.floor(i / RW) - LE + 0.5; let best = 1e9, near = null, at = 0;
    for (const e of RN.edges) {
      const A = RN.nodes[e.a], c = Math.cos(e.th), s = Math.sin(e.th), t = (x - A.x) * c + (z - A.z) * s, q = Math.max(0, Math.min(e.len, t));
      const d = Math.hypot(x - A.x - c * q, z - A.z - s * q) - e.w / 2;
      if (d < best) { best = d; near = e; at = t; }
    }
    if (near && bent(near) && (at > near.trim[0] || RN.nodes[near.a].deg === 2) && (at < near.len - near.trim[1] || RN.nodes[near.b].deg === 2)) grass[i] = 1;
  }
  return grass;
}
/** Slide a corner of a kerb strip on towards its junction, until it meets the street that crosses there. */
function reach(e, p: number[], end: 0 | 1) {
  const node = RN.nodes[end ? e.b : e.a]; if (node.deg === 2) return;
  const s = end ? 1 : -1, dx = Math.cos(e.th) * s * 0.2, dz = Math.sin(e.th) * s * 0.2;
  const asphalt = (x: number, z: number) => node.edges.some((o) => {
    if (o === e || o.kind !== 'street' || Math.abs(Math.sin(o.th - e.th)) < 0.05) return false;
    const A = RN.nodes[o.a], c = Math.cos(o.th), n = Math.sin(o.th), t = (x - A.x) * c + (z - A.z) * n;
    return t > -o.w && t < o.len + o.w && Math.abs((z - A.z) * c - (x - A.x) * n) < o.w / 2 + 0.1;
  });
  for (let g = 0; g < e.trim[end] && !asphalt(p[0] + dx, p[2] + dz); g += 0.2) { p[0] += dx; p[2] += dz; }
}
/** Pavement laid by the cell has teeth along a slanted street, so those get one smooth strip each side. */
function kerbs(L) {
  const pave = L.pave || [0.12, 0.12, 0.14], aux = [K.WALK, 0, 0, 0], up = [0, 1, 0];
  for (const e of RN.edges) {
    if (!bent(e) || e.len - e.trim[1] <= e.trim[0]) continue;
    const inner = roadCorners(e, 0.18, e.w / 2 - 0.5), outer = roadCorners(e, 0.18, e.w / 2 + 3.3);
    for (const q of [inner, outer]) q.forEach((p, i) => reach(e, p, i === 1 || i === 2 ? 1 : 0));
    const [a, b, c, d] = inner, [A, B, C, D] = outer, low = (p: number[]) => [p[0], 0, p[2]], mid = [(a[0] + c[0]) / 2, 0.1, (a[2] + c[2]) / 2];
    G.quad(A, B, b, a, up, pave, aux); G.quad(d, c, C, D, up, pave, aux);
    // the kerb faces the street, so its hidden side is under the pavement
    for (const [p, q] of [[a, b], [d, c]]) G.poly([p, q, low(q), low(p)], pave.map((v) => v * 1.3), AB, [p[0] + q[0] - mid[0], 0.1, p[2] + q[2] - mid[2]]);
  }
}
function drawRoads(L) {
  const PA = [K.RROAD, 0, 0, -1], a0 = -LE, ax = RW - LE, az = RH - LE, F = 500;
  coverRects((i) => CTX[i] === C_ROAD, 60, 60, (x0, z0, x1, z1) => G.quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], [0, 1, 0], [1, 1, 1], PA));
  for (const [x0, z0, x1, z1] of [[-F, -F, ax + F, a0], [-F, az, ax + F, az + F], [-F, a0, a0, az], [ax, a0, ax + F, az]]) G.quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], [0, 1, 0], [1, 1, 1], PA);
  for (const n of RN.nodes) if (n.cul) G.prism(n.x, n.z, 0.006, 0.012, n.cul * 2, n.cul * 2, n.cul * 2, n.cul * 2, 12, [1, 1, 1], PA);
  for (const e of RN.edges) {
    if (e.kind === 'path') continue;
    const A = RN.nodes[e.a], Bn = RN.nodes[e.b], d = [Math.cos(e.th), Math.sin(e.th)], n = [-d[1], d[0]];
    const ta = e.trim[0], tb = e.len - e.trim[1]; if (tb <= ta) continue;
    const thr = ((e.th % Math.PI) + Math.PI) % Math.PI, c = -A.x * Math.sin(thr) + A.z * Math.cos(thr);
    const [p0,p1,p2,p3] = roadCorners(e, 0.012);
    G.quad(p0,p1,p2,p3, [0,1,0], [1, 1, 1], [K.RROAD, e.kind === 'alley' ? 0.01 : e.w / 2, c, 2 + thr]);
    if (e.kind === 'alley' || AIR[e.kind]) continue;
    for (const [nd, t, s] of [[A, ta, 1], [Bn, tb, -1]]) {
      if ((nd.streets || 0) < 3 || !inPlay(nd.x, nd.z, -10)) continue;
      for (let k = -e.w / 2 + 0.7; k < e.w / 2 - 0.5; k += 1.1) rquad(A.x + d[0] * (t + s * 1.2) + n[0] * k, A.z + d[1] * (t + s * 1.2) + n[1] * k, 1.8, 0.5, e.th, 0.02, [0.55, 0.56, 0.58], AB);
    }
  }
  // walkable ground: sidewalks, lots and zones as merged boxes
  // A site lays its own floor, and pavement on top of it would hide it.
  const grass = L.verge === 'grass' ? verges(L) : null; if (L.verge) kerbs(L);
  if (grass) coverRects((i) => grass[i] === 1, 40, 40, (x0, z0, x1, z1) => G.box(x0, 0, z0, x1, 0.15, z1, [1, 1, 1], [K.DIRT, 0, 0, 1]));
  coverRects((i) => !grass?.[i] && (CTX[i] === C_WALK || CTX[i] === C_LOT || CTX[i] === C_ZONE && !L.ownFloor), 40, 40, (x0, z0, x1, z1) => G.box(x0, 0, z0, x1, 0.15, z1, L.pave || [0.12, 0.12, 0.14], [K.WALK, 0, 0, 0]));
  // street lamps along roads, alternating sides
  for (const e of RN.edges) {
    if (e.kind === 'alley' || e.kind === 'path' || AIR[e.kind] || e.len < 14) continue;
    const A = RN.nodes[e.a], d = [Math.cos(e.th), Math.sin(e.th)], n = [-d[1], d[0]];
    let side = 1;
    for (let t = Math.max(8, e.trim[0] + 3); t < e.len - Math.max(6, e.trim[1] + 3); t += L.lampGap || 18) {
      const o = (e.w / 2 + 0.7) * side, x = A.x + d[0] * t + n[0] * o, z = A.z + d[1] * t + n[1] * o;
      const i = lci(x, z); if (i >= 0 && CTX[i] === C_WALK) pole(x, z, -n[0] * side, -n[1] * side);
      side = -side;
    }
  }
}
function placeUplinks(L) {
  let k = 0;
  const cand = RN.nodes.map((n, i) => i).filter((i) => RN.nodes[i].deg >= 3 && inPlay(RN.nodes[i].x, RN.nodes[i].z, 8));
  cand.forEach((ni, idx) => {
    if (idx % 2) return;
    const g = PEDS.find((s) => s.na === ni || s.nb === ni); if (!g) return;
    const p = g.na === ni ? g.p0 : g.p1, n = RN.nodes[ni], dd = Math.hypot(p[0] - n.x, p[1] - n.z) || 1, ox = (p[0] - n.x) / dd, oz = (p[1] - n.z) / dd;
    const x = p[0] + ox * 1.2, z = p[1] + oz * 1.2;
    G.box(x - 0.25, 0.15, z - 0.25, x + 0.25, 1.9, z + 0.25, [0.18, 0.19, 0.22], AB);
    G.box(x - 0.18, 1.2, z - 0.27, x + 0.18, 1.6, z + 0.27, [0.3, 1, 0.85], [K.LAMP, 1.6, 0, 0]);
    blockCells(x - 0.25, z - 0.25, x + 0.25, z + 0.25);
    WORLD.uplinks.push({ x: x - ox * 0.9, z: z - oz * 0.9, r: 42, label: (L.uplinkName || 'PAYPHONE') + ' ' + (110 + k++), agent: null });
  });
  for (const tap of L.uplinks || []) {
    const {x,z} = tap;
    G.box(x-.28,.12,z-1.08,x+.28,1.7,z-.7,[.16,.22,.24],AB);
    G.box(x-.2,1.1,z-.71,x+.2,1.5,z-.68,[.2,1,.8],[K.LAMP,2,0,0]);
    blockCells(x-.28,z-1.08,x+.28,z-.7);
    WORLD.uplinks.push({ ...tap, agent: null });
  }
  cand.forEach((ni, i) => { const n = RN.nodes[ni]; WORLD.nodes.push({ type: 'grid', level: 'civil', x: n.x, y: 5.5, z: n.z, label: 'GRID LUM-' + (10 + i) }); });
}

/* ---------------------------------------------------------------- build */
export function buildLevel(L) {
  LEVEL = L; setDISTRICT(L.style || 'downtown'); setSEED(L.seed || 1);
  RN = buildRoadNet(L.roads);
  rasterize(L);
  PEDS = buildPeds();
  // Every piece draws from its own stream and records what it added (the walkgrid test reads WORLD.gen), so editing one can't re-roll another.
  const tally = () => [G.p.length, WORLD.lights.length, WORLD.cams.length, WORLD.boards.length, barrels.length, WORLD.solids.length];
  const gen = (kind: string, key: string, rect: number[] | null, f: () => void, chunk?: number[], tag = kind) => { setSEED(hashSeed(L.seed || 1, kind + ' ' + key)); G.tag = tag; const from = tally(); f(); WORLD.gen.push({ kind, key, rect, chunk, from, to: tally() }); };
  gen('roads', '', null, () => drawRoads(L));
  // which sides of a rect face a street or sidewalk
  const openOf = (x0, z0, x1, z1) => {
    const hit = (x, z) => { const i = lci(x, z); return i >= 0 && (CTX[i] === C_WALK || CTX[i] === C_ROAD); };
    const any = (f, n) => { for (let k = 0; k < n; k++) if (f(k + 0.5)) return true; return false; };
    return { w: any((k) => hit(x0 - 0.5, z0 + k), z1 - z0), e: any((k) => hit(x1 + 0.5, z0 + k), z1 - z0), n: any((k) => hit(x0 + k, z0 - 0.5), x1 - x0), s: any((k) => hit(x0 + k, z1 + 0.5), x1 - x0) };
  };
  for (const zn of L.zones || []) { const r = zn.rect, f = ZONES[zn.type]; zn.open = Object.assign(openOf(r[0], r[1], r[2], r[3]), zn.open || {}); if (f) gen('zone', zn.type + ' ' + r, r, () => { if (L.verge === 'grass') G.box(r[0], 0.1, r[1], r[2], 0.156, r[3], L.pave, [K.WALK, 0, 0, 0]); f(r[0], r[1], r[2], r[3], zn); }, undefined, zn.type); }
  const fill = FILLERS[L.fill] || FILLERS.downtown, b = L.bounds;
  const core = L.core || [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  let chunk: number[];
  const lotMax = L.lotMax || 22, lot = (x0, z0, x1, z1) => {
    const inside = x1 > b[0] && x0 < b[2] && z1 > b[1] && z0 < b[3], r = [x0, z0, x1, z1];
    gen('lot', '' + r, r, () => fill(x0, z0, x1, z1, { inside, dist: Math.hypot((x0 + x1) / 2 - core[0], (z0 + z1) / 2 - core[1]), w: x1 - x0, d: z1 - z0, open: openOf(x0, z0, x1, z1) }), chunk);
  };
  // Chunk lots as if no zone existed, then cut each by the zones on it: a zone then disturbs only the lots it overlaps, where chunking round it would shift every lot after it.
  coverRects((i) => CTX[i] === C_LOT || CTX[i] === C_ZONE, lotMax, lotMax, (x0, z0, x1, z1) => { chunk = [x0, z0, x1, z1]; coverRects((i) => CTX[i] === C_LOT, lotMax, lotMax, lot, C_USED, chunk); });
  for (const ft of L.features || []) { const f = FEATURES[ft.type]; if (f) gen('feature', JSON.stringify(ft), null, () => f(ft), undefined, ft.type); }
  // copy ground and void cells into the play grid; everything outside the bounds is out of reach
  for (let z = 0; z < GW; z++) for (let x = 0; x < GW; x++) {
    const i = lci(x + 0.5, z + 0.5), g = z * GW + x;
    if (CTX[i] === C_VOID || !inPlay(x + 0.5, z + 0.5)) { walk[g] = 0; }
  }
  gen('uplinks', '', null, () => placeUplinks(L));
  for (const b of WORLD.boards) WORLD.nodes.push({ type: 'board', level: 'civil', x: b.x, y: b.y, z: b.z, ref: b, label: 'ADNET ' + Math.floor(b.seed * 900 + 100) });
  WORLD.cams.forEach((c, i) => WORLD.nodes.push({ type: 'cam', level: 'sec', x: c.x, y: c.y, z: c.z, ref: c, label: 'CCTV-' + (i + 10) }));
}
