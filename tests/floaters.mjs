// Floater lint: what hangs in the air with nothing under it. Advisory, since it only sees bounding boxes. Run by tests/tour.mjs, and
// `node tests/tour.mjs --lint [levels]` prints the report alone. Hard checks stay per object, like the crane legs in tests/scenarios/levels.mjs.
// A level's parts go through union-find on their bounding boxes. A component with no part at or below 0.3 m is a floater. A long thin member
// with an end that touches nothing is listed too, unless its whole component already is. Big tanks count as standing parts, since they are instanced.
// Parts tagged wire or lantern stay out of the union, because a diagonal's box would join everything it crosses, and get one summary line each.
// A wire part is a ribbon, the poly [a, b, b up, a up], or a box along its longest side: new wire code sets G.tag = 'wire' and draws one of those. Further faces of the same part are tagged wire+.
// Tags come from G.tag, set from the zone and feature dispatch in buildLevel. Fillers read `lot`.

// Runs in the page, once, before the first level to lint loads. The record goes on the level's G.
export function installLint() {
  const w = window.__wetwire, P = w.Geo.prototype;
  if (P.lintOn) return;
  P.lintOn = true;
  let depth = 0;
  const wrap = (name, bbox) => {
    const f = P[name];
    P[name] = function (...a) {
      if (!depth && this === w.G) (this.rec || (this.rec = [])).push({ t: name, tag: this.tag, bb: bbox(a), vs: name === 'poly' ? a[0] : null });
      depth++; try { return f.apply(this, a); } finally { depth--; }
    };
  };
  const hull = (vs) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const v of vs) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], v[k]); b[k + 3] = Math.max(b[k + 3], v[k]); } return b; };
  wrap('box', (a) => [Math.min(a[0], a[3]), Math.min(a[1], a[4]), Math.min(a[2], a[5]), Math.max(a[0], a[3]), Math.max(a[1], a[4]), Math.max(a[2], a[5])]);
  wrap('quad', (a) => hull(a.slice(0, 4)));
  wrap('poly', (a) => hull(a[0]));
  wrap('prism', ([cx, cz, y0, y1, w0, d0, w1, d1, n, , , dz1]) => { const k = 0.5 / Math.cos(Math.PI / n), hw = Math.max(w0, w1) * k, hd = Math.max(d0, d1) * k, s = dz1 || 0; return [cx - hw, y0, cz - hd + Math.min(s, 0), cx + hw, y1, cz + hd + Math.max(s, 0)]; });
}

// Runs in the page, after installLint and startMission. Returns everything found, sorted biggest first within a kind.
export function lintLevel() {
  const E = 0.12, GROUND = 0.3, CELL = 8;
  const w = window.__wetwire, rec = w.G.rec || [];
  const round = (b) => b.map((v) => Math.round(v * 10) / 10), big = (b) => Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
  const hit = (a, b, e) => a[0] <= b[3] + e && b[0] <= a[3] + e && a[1] <= b[4] + e && b[1] <= a[4] + e && a[2] <= b[5] + e && b[2] <= a[5] + e;
  const isWire = (p) => p.tag === 'wire' || p.tag === 'wire+' || p.tag === 'lantern';
  const tanks = w.barrels.filter((b) => b.big).map((b) => ({ t: 'tank', tag: 'tank', bb: [b.x - b.r, 0, b.z - b.r, b.x + b.r, 6.5, b.z + b.r] }));
  // A part too low to reach anything above the ground line is ground itself. The roads alone would fill every cell.
  const parts = [...rec.filter((p) => !isWire(p) && p.bb[4] + E >= GROUND), ...tanks], par = parts.map((_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const grid = new Map(), keys = (b, f) => { for (let z = Math.floor((b[2] - E) / CELL); z <= Math.floor((b[5] + E) / CELL); z++) for (let x = Math.floor((b[0] - E) / CELL); x <= Math.floor((b[3] + E) / CELL); x++) f(x + z * 8192); };
  parts.forEach((p, i) => keys(p.bb, (k) => { const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }));
  for (const l of grid.values()) for (let a = 0; a < l.length; a++) for (let c = a + 1; c < l.length; c++) if (find(l[a]) !== find(l[c]) && hit(parts[l[a]].bb, parts[l[c]].bb, E)) par[find(l[a])] = find(l[c]);
  const touching = (b, self, e) => { let found = false; keys(b, (k) => { for (const i of grid.get(k) || []) if (i !== self && hit(b, parts[i].bb, e)) { found = true; return; } }); return found; };

  const comps = new Map();
  parts.forEach((p, i) => {
    const r = find(i); let c = comps.get(r);
    if (!c) comps.set(r, c = { n: 0, bb: p.bb.slice(), tags: {} });
    c.n++; c.tags[p.tag] = (c.tags[p.tag] || 0) + 1;
    for (let k = 0; k < 3; k++) { c.bb[k] = Math.min(c.bb[k], p.bb[k]); c.bb[k + 3] = Math.max(c.bb[k + 3], p.bb[k + 3]); }
  });
  const main = (tags) => Object.keys(tags).sort((a, b) => tags[b] - tags[a])[0];
  const floaters = [...comps.values()].filter((c) => c.bb[1] > GROUND).map((c) => ({ tag: main(c.tags), n: c.n, bb: round(c.bb) })).sort((a, b) => big(b.bb) - big(a.bb));

  const free = [];
  parts.forEach((p, i) => {
    if (p.t !== 'box' && p.t !== 'prism') return;
    const b = p.bb, s = [b[3] - b[0], b[4] - b[1], b[5] - b[2]], L = Math.max(...s), T = [...s].sort((u, v) => u - v)[1];
    if (L < 2.5 || T > 0.9 || L / T < 5 || comps.get(find(i)).bb[1] > GROUND) return;
    if (b[1] <= GROUND) return; // planted in the ground, or a kerb
    const ax = s[1] === L ? 1 : s[0] === L ? 0 : 2;
    // A tighter gap than the union's: a fence's top rail sits 0.04 over the one below and both end in the air when no post closes the run.
    for (const end of ax === 1 ? [b[1]] : [b[ax], b[ax + 3]]) {
      const cap = b.slice(); cap[ax] = end - 0.05; cap[ax + 3] = end + 0.05;
      if (!touching(cap, i, 0.02)) free.push({ tag: p.tag, bb: round(b), end: round([0, 1, 2].map((k) => k === ax ? end : (b[k] + b[k + 3]) / 2)) });
    }
  });
  free.sort((a, b) => big(b.bb) - big(a.bb));

  // A wire end is free when it is in no part and meets no other wire part: two ribbons sharing a sag point make one wire.
  const ends = (p) => { const b = p.bb, s = [b[3] - b[0], b[4] - b[1], b[5] - b[2]]; if (p.vs && p.vs.length === 4) return [p.vs[0], p.vs[1]]; const ax = s.indexOf(Math.max(...s)); return [0, 1].map((e) => [0, 1, 2].map((k) => k === ax ? b[k + 3 * e] : (b[k] + b[k + 3]) / 2)); };
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= E;
  const width = (p) => p.vs && p.vs.length === 4 ? Math.hypot(p.vs[3][0] - p.vs[0][0], p.vs[3][1] - p.vs[0][1], p.vs[3][2] - p.vs[0][2]) : Math.min(p.bb[3] - p.bb[0], p.bb[4] - p.bb[1], p.bb[5] - p.bb[2]);
  const wireParts = rec.filter((p) => p.tag === 'wire').map((p) => ({ e: ends(p), w: width(p) })), lamps = rec.filter((p) => p.tag === 'lantern');
  const allEnds = wireParts.flatMap((p, i) => p.e.map((pt) => ({ pt, i })));
  const pointIn = (pt) => touching([pt[0], pt[1], pt[2], pt[0], pt[1], pt[2]], -1, E);
  const open = allEnds.filter((a) => !allEnds.some((o) => o.i !== a.i && near(a.pt, o.pt)));
  const freeEnds = open.filter((a) => !pointIn(a.pt));
  const segDist = (q, a, b) => { const d = [0, 1, 2].map((k) => b[k] - a[k]), l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1] + (q[2] - a[2]) * d[2]) / l)); return Math.hypot(q[0] - a[0] - d[0] * t, q[1] - a[1] - d[1] * t, q[2] - a[2] - d[2] * t); };
  const unhung = lamps.filter((p) => { const q = [(p.bb[0] + p.bb[3]) / 2, p.bb[4], (p.bb[2] + p.bb[5]) / 2]; return !wireParts.some((c) => segDist(q, c.e[0], c.e[1]) <= E); });

  const wires = wireParts.length ? { parts: wireParts.length, ends: open.length, free: freeEnds.length, thin: Math.min(...wireParts.map((p) => p.w)), sample: freeEnds.slice(0, 3).map((a) => round(a.pt)) } : null;
  const lanterns = lamps.length ? { lamps: lamps.length, unhung: unhung.length, sample: unhung.slice(0, 3).map((p) => round(p.bb.slice(0, 3))) } : null;
  return { bounds: w.LEVEL.bounds, prims: rec.length, comps: comps.size, floaters, free, wires, lanterns };
}

const span = (b) => 'x ' + b[0] + '..' + b[3] + ' y ' + b[1] + '..' + b[4] + ' z ' + b[2] + '..' + b[5];
const pt = (p) => '[' + p.join(' ') + ']';
function rows(list, maxRows, bounds) {
  const by = new Map(), outside = (b) => b[3] < bounds[0] || b[0] > bounds[2] || b[5] < bounds[1] || b[2] > bounds[3];
  for (const f of list) { const l = by.get(f.tag); if (l) l.push(f); else by.set(f.tag, [f]); }
  const tags = [...by.entries()].sort((a, b) => b[1].length - a[1].length), out = [];
  for (const [tag, all] of tags.slice(0, maxRows)) {
    const l = [...all.filter((f) => !outside(f.bb)), ...all.filter((f) => outside(f.bb))]; // the two samples are ones a player can reach, if any
    out.push('  ' + tag.padEnd(11) + String(l.length).padStart(4) + '  ' + span(l[0].bb) + (l[1] && l[1].bb.join() !== l[0].bb.join() ? '   ' + span(l[1].bb) : ''));
  }
  if (tags.length > maxRows) out.push('  +' + (tags.length - maxRows) + ' more generators');
  return out;
}

// The report for one level, at most 21 lines: a screen, however bad the map.
export function lintLines(id, r) {
  const out = ['lint ' + id + ': ' + r.prims + ' parts, ' + r.comps + ' components, ' + r.floaters.length + ' floaters, ' + r.free.length + ' free ends'];
  if (r.floaters.length) out.push(' floaters', ...rows(r.floaters, 8, r.bounds));
  if (r.free.length) out.push(' free ends of long thin members', ...rows(r.free, 6, r.bounds));
  if (r.wires) out.push(' wires    ' + r.wires.parts + ' parts, ' + r.wires.free + ' of ' + r.wires.ends + ' outer ends free, ' + r.wires.thin.toFixed(2) + ' m thin' + (r.wires.sample.length ? ', at ' + r.wires.sample.map(pt).join(' ') : ''));
  if (r.lanterns) out.push(' lanterns ' + r.lanterns.lamps + ' lamps, ' + r.lanterns.unhung + ' on no wire' + (r.lanterns.sample.length ? ', at ' + r.lanterns.sample.map(pt).join(' ') : ''));
  return out;
}
